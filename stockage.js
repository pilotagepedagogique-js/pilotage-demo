/* STOCKAGE — seul fichier qui connaît IndexedDB. Une base par espace, plus un registre.
   Les noms « pp_mini_… » sont conservés : ce sont ceux des données déjà présentes sur l'appareil. */
"use strict";
const Stockage = (() => {
  const V = self.PP_VERSION, REGISTRE = "pp_mini_registre", nomBase = id => "pp_mini_espace_" + id;
  const INDEX = {
    observation: { unique_activite_inscription: [["activite_id", "inscription_id"], true], par_activite: ["activite_id", false] }, observation_revision: { par_observation: ["observation_id", false] },
    activite: { par_seance: ["seance_id", false], par_modele: ["activite_modele_id", false] }, seance: { par_date: ["date_locale", false] },
    appel: { unique_seance_inscription: [["seance_id", "inscription_id"], true], par_seance: ["seance_id", false] }, correction_appel: { par_appel: ["appel_id", false] },
    progression_classe: { unique_classe_partie: [["classe_id", "partie_id"], true] }, preparation: { unique_partie: ["partie_id", true] }, preparation_version: { unique_numero: [["preparation_id", "numero_version"], true] }
  };
  const ouvertes = new Map();
  function ouvrir(nom, version, evoluer) {
    if (ouvertes.has(nom)) return ouvertes.get(nom);
    const p = new Promise((ok, ko) => {
      const q = indexedDB.open(nom, version); let cause;
      q.onupgradeneeded = e => { try { evoluer(q.result, q.transaction, e.oldVersion, x => { cause = x; q.transaction.abort(); }); } catch (x) { cause = x; q.transaction.abort(); } };
      q.onblocked = () => ko(new Error("Fermer les autres fenêtres de l'application, puis réessayer."));
      q.onerror = () => ko(cause || (q.error && q.error.name === "VersionError" ? new Error("Les données viennent d'une version plus récente de l'application. Rien n'a été modifié.") : q.error));
      q.onsuccess = () => { const d = q.result; d.onversionchange = () => { d.close(); ouvertes.delete(nom); }; d.onclose = () => ouvertes.delete(nom); ok(d); };
    });
    ouvertes.set(nom, p); p.catch(() => ouvertes.delete(nom)); return p;
  }
  const registre = () => ouvrir(REGISTRE, 1, d => { d.createObjectStore("espace", { keyPath: "id" }); d.createObjectStore("reglage", { keyPath: "cle" }); });
  /* Mise à niveau dans une seule transaction : si un contrôle échoue, la base reste telle qu'elle était. */
  const espace = id => ouvrir(nomBase(id), V.schema, (d, tx, ancienne, echouer) => {
    const lireAvant = ancienne ? Metier.tablesDe(ancienne) : [], t = {};
    for (const n of Metier.tablesDe(V.schema)) {
      const s = d.objectStoreNames.contains(n) ? tx.objectStore(n) : d.createObjectStore(n, { keyPath: n === "meta" ? "cle" : "id" });
      for (const [i, [cle, unique]] of Object.entries(INDEX[n] || {})) if (!s.indexNames.contains(i)) s.createIndex(i, cle, { unique });
    }
    if (!ancienne) return; let reste = lireAvant.length;
    for (const n of lireAvant) tx.objectStore(n).getAll().onsuccess = e => {
      t[n] = e.target.result; if (--reste) return;
      try {
        const avant = Metier.anomalies(t, ancienne); if (avant.length) throw new Error("Mise à niveau impossible, données laissées intactes : " + avant[0] + ".");
        Metier.migrer(t, ancienne, V.schema); t.meta.push({ cle: "migration_" + V.schema, de: ancienne, vers: V.schema, date: Metier.maintenant() });
        const apres = Metier.anomalies(t, V.schema); if (apres.length) throw new Error("Mise à niveau impossible, données laissées intactes : " + apres[0] + ".");
        for (const x of Object.keys(t)) for (const l of t[x]) tx.objectStore(x).put(l);
      } catch (x) { echouer(x); }
    };
  });
  /* Transaction : la promesse n'aboutit qu'après confirmation d'écriture (oncomplete). */
  function transaction(d, tables, mode, action) {
    return new Promise((ok, ko) => {
      const tx = d.transaction(tables, mode, { durability: "strict" }); let res;
      tx.oncomplete = () => ok(res); tx.onabort = tx.onerror = () => ko(tx.cause_echec || tx.error || new Error("Écriture interrompue."));
      try { action(tx, v => res = v); } catch (e) { tx.cause_echec = e; try { tx.abort(); } catch { ko(e); } }
    });
  }
  const demande = (r, f) => { r.onsuccess = () => { try { f(r.result); } catch (e) { r.transaction.cause_echec = e; r.transaction.abort(); } }; };
  /* Exécute plusieurs lectures, puis f quand toutes sont arrivées, dans la même transaction. */
  function toutes(lectures, f) { let n = lectures.length; if (!n) return f(); for (const [r, g] of lectures) demande(r, v => { g(v); if (!--n) f(); }); }
  const lireTout = async (d, tables) => transaction(d, tables, "readonly", (tx, rendre) => { const t = {}; rendre(t); for (const n of tables) demande(tx.objectStore(n).getAll(), v => t[n] = v); });
  const reglage = async cle => transaction(await registre(), ["reglage"], "readonly", (tx, r) => demande(tx.objectStore("reglage").get(cle), v => r(v ? v.valeur : null)));
  const regler = async (cle, valeur) => transaction(await registre(), ["reglage"], "readwrite", tx => tx.objectStore("reglage").put({ cle, valeur }));
  const espaces = async () => (await lireTout(await registre(), ["espace"])).espace.sort((a, b) => a.cree_le < b.cree_le ? -1 : 1);

  /* Remplit une base neuve, la contrôle, puis seulement l'inscrit au registre. */
  async function creerEspace(libelle, tables, manifeste = null) {
    const e = { id: Metier.id(), libelle, cree_le: Metier.maintenant(), paquet_id: manifeste && manifeste.paquet_id, empreinte: manifeste && manifeste.empreinte_sha256 };
    const avant = Metier.anomalies(tables, V.schema); if (avant.length) throw new Error("Contenu refusé avant écriture : " + avant[0]);
    try {
      const d = await espace(e.id);
      await transaction(d, Metier.TABLES, "readwrite", tx => { for (const n of Metier.TABLES) for (const l of tables[n]) tx.objectStore(n).add(l); });
      const relu = await lireTout(d, Metier.TABLES), pb = Metier.anomalies(relu, V.schema); for (const n of Metier.TABLES) if (relu[n].length !== tables[n].length) pb.push("Quantité différente : " + n);
      if (pb.length) throw new Error("Contrôle après écriture : " + pb[0]);
      await transaction(await registre(), ["espace"], "readwrite", tx => tx.objectStore("espace").add(e)); return e;
    } catch (err) {
      const d = await (ouvertes.get(nomBase(e.id)) || Promise.resolve()).catch(() => {}); if (d) d.close();
      ouvertes.delete(nomBase(e.id)); indexedDB.deleteDatabase(nomBase(e.id)); throw err;
    }
  }
  const contenu = async id => lireTout(await espace(id), Metier.TABLES);
  /* Configuration, plus la liste des séances (sans leur détail). */
  const lireBase = async id => lireTout(await espace(id), [...Metier.CONFIG, "seance"]);
  const DETAIL = ["seance", "appel", "correction_appel", "activite", "observation"];
  /* Charge le détail d'une seule séance dans t, puis appelle f. */
  function chargerSeance(tx, t, seance_id, f) {
    toutes([[tx.objectStore("seance").get(seance_id), v => t.seance = v ? [v] : []], [tx.objectStore("appel").index("par_seance").getAll(seance_id), v => t.appel = v], [tx.objectStore("activite").index("par_seance").getAll(seance_id), v => t.activite = v]], () => {
      t.observation = []; t.correction_appel = [];
      toutes([...t.activite.map(a => [tx.objectStore("observation").index("par_activite").getAll(a.id), v => t.observation.push(...v)]), ...t.appel.filter(a => a.revision > 1).map(a => [tx.objectStore("correction_appel").index("par_appel").getAll(a.id), v => t.correction_appel.push(...v)])], () => f && f());
    });
  }
  const lireSeance = async (id, seance_id) => transaction(await espace(id), DETAIL, "readonly", (tx, rendre) => { const t = {}; rendre(t); chargerSeance(tx, t, seance_id); });

  /* Exécute un geste métier : lecture, règle, contrôle et écriture dans UNE transaction. Tout ou rien. */
  async function executer(id, geste, args = {}) {
    const f = Metier.gestes[geste]; if (!f) throw new Error("Geste inconnu.");
    const tables = [...new Set([...Metier.CONFIG, ...DETAIL, "observation_revision", "evenement_progression"])];
    return transaction(await espace(id), tables, "readwrite", (tx, rendre) => {
      const t = {}, lectures = Metier.CONFIG.map(n => [tx.objectStore(n).getAll(), v => t[n] = v]);
      const agir = () => {
        for (const n of ["seance", "activite", "appel", "correction_appel", "observation"]) t[n] = t[n] || []; t.observation_revision = []; t.evenement_progression = [];
        const lot = new Metier.Lot(t); rendre(f(lot, args));
        const pb = Metier.anomalies(partiel(t), V.schema, false); if (pb.length) throw new Error(pb[0] + ".");
        for (const [n, i] of lot.retires) tx.objectStore(n).delete(i); for (const [n, l] of lot.changes.values()) tx.objectStore(n).put(l);
      };
      toutes(lectures, () => {
        if (args.seance_id) chargerSeance(tx, t, args.seance_id, agir);
        else if (geste === "ouvrirSeance") toutes([[tx.objectStore("seance").index("par_date").getAll(args.jour), v => t.seance = v]], agir);
        else if (geste === "enregistrerPreparation") { const m = Metier.modeles(t, Metier.versionCourante(t, args.partie_id).id); t.activite = []; toutes(m.map(x => [tx.objectStore("activite").index("par_modele").getAll(x.id), v => t.activite.push(...v)]), agir); }
        else agir();
      });
    });
  }
  /* Les tables chargées en partie ne servent pas à juger des liens absents. */
  function partiel(t) { const { observation_revision, evenement_progression, correction_appel, ...r } = t; if (!r.seance.length) for (const n of ["seance", "activite", "appel", "observation"]) delete r[n]; return r; }
  return { reglage, regler, espaces, creerEspace, contenu, lireBase, lireSeance, executer };
})();
