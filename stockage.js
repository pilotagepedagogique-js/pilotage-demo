/* STOCKAGE — seul fichier qui connaît IndexedDB. Une base par espace, plus un registre. */
"use strict";
const Stockage = (() => {
  const V = self.PP_VERSION, REGISTRE = "pp_mini_registre", nomBase = id => "pp_mini_espace_" + id;
  const ouvertes = new Map();
  function ouvrir(nom, version, evoluer) {
    if (ouvertes.has(nom)) return ouvertes.get(nom);
    const p = new Promise((ok, ko) => {
      const q = indexedDB.open(nom, version);
      q.onupgradeneeded = e => evoluer(q.result, q.transaction, e.oldVersion);
      q.onblocked = () => ko(new Error("Fermer les autres fenêtres de l'application, puis réessayer."));
      q.onerror = () => ko(q.error && q.error.name === "VersionError" ? new Error("Les données viennent d'une version plus récente de l'application. Rien n'a été modifié.") : q.error);
      q.onsuccess = () => { const d = q.result; d.onversionchange = () => { d.close(); ouvertes.delete(nom); }; d.onclose = () => ouvertes.delete(nom); ok(d); };
    });
    ouvertes.set(nom, p); p.catch(() => ouvertes.delete(nom)); return p;
  }
  const registre = () => ouvrir(REGISTRE, 1, d => { d.createObjectStore("espace", { keyPath: "id" }); d.createObjectStore("reglage", { keyPath: "cle" }); });
  const espace = id => ouvrir(nomBase(id), V.schema, (d, tx, ancienne) => {
    if (ancienne < 1) {
      for (const n of Metier.TABLES) d.createObjectStore(n, { keyPath: n === "meta" ? "cle" : "id" });
      tx.objectStore("observation").createIndex("unique_activite_inscription", ["activite_id", "inscription_id"], { unique: true });
    }
    if (ancienne < 2 && V.schema >= 2) {
      const s = tx.objectStore("observation"); s.createIndex("par_origine", "origine");
      s.openCursor().onsuccess = e => { const c = e.target.result; if (c) { if (!("origine" in c.value)) c.update({ ...c.value, origine: "saisie" }); c.continue(); } };
      if (ancienne) tx.objectStore("meta").put({ cle: "migration_" + V.schema, de: ancienne, vers: V.schema, date: Metier.maintenant() });
    }
  });
  /* Transaction : la promesse n'aboutit qu'après confirmation d'écriture (oncomplete). */
  function transaction(d, tables, mode, action) {
    return new Promise((ok, ko) => {
      const tx = d.transaction(tables, mode, { durability: "strict" }); let res, err;
      tx.oncomplete = () => ok(res);
      tx.onabort = tx.onerror = () => ko(err || tx.cause_echec || tx.error || new Error("Écriture interrompue."));
      try { action(tx, v => res = v, e => { err = e; tx.abort(); }); } catch (e) { err = e; try { tx.abort(); } catch { ko(e); } }
    });
  }
  const demande = (r, f) => { r.onsuccess = () => { try { f(r.result); } catch (e) { r.transaction.cause_echec = e; r.transaction.abort(); } }; };
  const lireTout = async (d, tables) => transaction(d, tables, "readonly", (tx, rendre) => {
    const t = {}; rendre(t); for (const n of tables) demande(tx.objectStore(n).getAll(), v => t[n] = v); });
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
      const relu = await lireTout(d, Metier.TABLES), pb = Metier.anomalies(relu, V.schema);
      for (const n of Metier.TABLES) if (relu[n].length !== tables[n].length) pb.push("Quantité différente : " + n);
      if (pb.length) throw new Error("Contrôle après écriture : " + pb[0]);
      await transaction(await registre(), ["espace"], "readwrite", tx => tx.objectStore("espace").add(e));
      return e;
    } catch (err) {
      const d = await (ouvertes.get(nomBase(e.id)) || Promise.resolve()).catch(() => {}); if (d) d.close();
      ouvertes.delete(nomBase(e.id)); indexedDB.deleteDatabase(nomBase(e.id)); throw err;
    }
  }
  const contenu = async id => lireTout(await espace(id), Metier.TABLES);
  /* Une observation par élève et activité. Relancer la même commande ne crée rien de plus. */
  async function observer(espaceId, activite_id, inscription_id, resultat) {
    Metier.verifierResultat(resultat);
    return transaction(await espace(espaceId), ["observation", "observation_revision"], "readwrite", (tx, rendre) => {
      const s = tx.objectStore("observation");
      demande(s.index("unique_activite_inscription").get([activite_id, inscription_id]), o => {
        if (o ? o.resultat === resultat : resultat === null) return rendre(false);
        const m = Metier.maintenant(), n = o ? { ...o, resultat, modifie_le: m, revision: o.revision + 1 }
          : Metier.base({ activite_id, inscription_id, resultat, observe_le: m, ...(V.schema >= 2 ? { origine: "saisie" } : {}) });
        s.put(n); tx.objectStore("observation_revision").add(Metier.base({ observation_id: n.id, ancienne_valeur: o ? o.resultat : null, nouvelle_valeur: resultat }));
        rendre(true);
      });
    });
  }
  return { reglage, regler, espaces, creerEspace, contenu, observer };
})();
