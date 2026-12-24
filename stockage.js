/* STOCKAGE — seul fichier qui connaît IndexedDB. Une base par espace, plus un registre.
   Les noms « pp_mini_… » sont conservés : ce sont ceux des données déjà présentes sur l'appareil. */
"use strict";
/* racine : début du nom de toutes les bases qu'une instance peut atteindre. Une instance d'essai (« pp_essai_… ») n'a donc aucun moyen de nommer une base de travail (« pp_mini_… »), et inversement. */
const creerStockage = racine => {
  const ESSAI = /^pp_essai_[0-9a-f]{8}_$/.test(racine); if (!ESSAI && racine !== "pp_mini_") throw new Error("Racine de stockage refusée.");
  const V = self.PP_VERSION, REGISTRE = racine + "registre", COPIES = racine + "copies", nomBase = id => racine + "espace_" + id;
  const INDEX = {
    observation: { unique_activite_inscription: [["activite_id", "inscription_id"], true], par_activite: ["activite_id", false] }, observation_revision: { par_observation: ["observation_id", false], par_activite: ["activite_id", false] },
    inscription: { unique_classe_numero: [["classe_id", "numero"], true] }, activite: { par_seance: ["seance_id", false], par_modele: ["activite_modele_id", false] }, seance: { par_date: ["date_locale", false] },
    appel: { unique_seance_inscription: [["seance_id", "inscription_id"], true], par_seance: ["seance_id", false] }, correction_appel: { par_appel: ["appel_id", false], par_seance: ["seance_id", false] },
    progression_classe: { unique_classe_partie: [["classe_id", "partie_id"], true] }, preparation: { unique_partie: ["partie_id", true] }, preparation_version: { unique_numero: [["preparation_id", "numero_version"], true] },
    argument: { par_idee: ["idee_generale_id", false] }, repere: { par_version: ["preparation_version_id", false] }, document_version: { unique_numero: [["document_id", "numero_version"], true] }, decision_classe: { unique_classe_partie: [["classe_id", "partie_id"], true] }, evenement_decision: { par_decision: ["decision_id", false] }
  };
  const ouvertes = new Map(), bloquees = new Set();
  /* Tant qu'une demande abandonnée attend encore, le navigateur ferait attendre les suivantes sans réponse : on les refuse tout de suite. */
  const refuserSiBloquee = nom => { if (bloquees.has(nom)) throw erreur("base_bloquee", OCCUPEE); };
  const OCCUPEE = "Fermer les autres fenêtres de l'application, puis réessayer.";
  const erreur = Metier.erreurCodee, DELAI = 8000;
  /* Une autre fenêtre figée peut faire attendre une ouverture sans aucune réponse du navigateur. Passé ce délai, la demande est abandonnée comme un blocage annoncé. */
  function ouvrir(nom, version, evoluer) {
    if (ouvertes.has(nom)) return ouvertes.get(nom);
    const p = new Promise((ok, ko) => {
      refuserSiBloquee(nom); const q = indexedDB.open(nom, version); let cause, abandonnee = false;
      /* Après un blocage annoncé, la demande est abandonnée : si le navigateur la sert plus tard, elle ne migre rien et se referme. */
      const garde = setTimeout(() => q.onblocked(), DELAI);
      q.onupgradeneeded = e => { clearTimeout(garde); if (abandonnee) return q.transaction.abort(); try { evoluer(q.result, q.transaction, e.oldVersion, x => { cause = x; q.transaction.abort(); }); } catch (x) { cause = x; q.transaction.abort(); } };
      q.onblocked = () => { clearTimeout(garde); abandonnee = true; bloquees.add(nom); ko(erreur("base_bloquee", OCCUPEE)); };
      q.onerror = () => { clearTimeout(garde); bloquees.delete(nom); ko(cause || (q.error && q.error.name === "VersionError" ? erreur("base_plus_recente", "Les données viennent d'une version plus récente de l'application. Rien n'a été modifié.") : q.error)); };
      q.onsuccess = () => { clearTimeout(garde); const d = q.result; if (abandonnee) { bloquees.delete(nom); return d.close(); } d.onversionchange = () => { d.close(); ouvertes.delete(nom); }; d.onclose = () => ouvertes.delete(nom); ok(d); };
    });
    ouvertes.set(nom, p); p.catch(() => ouvertes.delete(nom)); return p;
  }
  const registre = () => ouvrir(REGISTRE, 1, d => { d.createObjectStore("espace", { keyPath: "id" }); d.createObjectStore("reglage", { keyPath: "cle" }); });
  /* Reçus : la preuve qu'un formulaire envoyé a bien été enregistré, écrite dans la même transaction que les données. Table technique : ni dans les sauvegardes, ni dans les codes, ni dans les contrôles. */
  const RECUS = "recu_envoi";
  /* Verrou d'écriture : une ligne de cette même table technique, donc DANS la base de l'espace. Il est lu au début de chaque transaction d'écriture : une connexion déjà ouverte dans une autre fenêtre ne peut pas l'ignorer. */
  const VERROU = "verrou", verrouille = v => v && erreur("espace_verrouille", v.etat === "suspendu" ? "Cet espace est fermé : sa mise à niveau n'a pas pu être vérifiée. Rien n'a été enregistré." : "La mise à niveau de cet espace n'est pas encore vérifiée. Rien n'a été enregistré. Fermer puis rouvrir l'application.");
  const verrou = async id => transaction(await espace(id), [RECUS], "readonly", (tx, rendre) => demande(tx.objectStore(RECUS).get(VERROU), v => rendre(v ? v.etat : null)));
  const oterVerrou = async id => transaction(await espace(id), [RECUS], "readwrite", tx => tx.objectStore(RECUS).delete(VERROU));
  /* Mise à niveau dans une seule transaction : si un contrôle échoue, la base reste telle qu'elle était. */
  /* Migrations autorisées : identifiant de l'espace → contenu exact de sa copie de précaution. Sans copie, aucune mise à niveau. */
  const autorisees = new Map(), brut = (t, schema) => Metier.tablesDe(schema).map(n => n + JSON.stringify(t[n])).join("\n");
  const espace = async (id, neuf = false) => {
    const s = !neuf && !ouvertes.has(nomBase(id)) && await reglage("suspendu|" + id); if (s) throw erreur("espace_suspendu", "La mise à niveau de cet espace n'a pas pu être vérifiée. Il est conservé et fermé. " + (s.copie ? "Sa copie de précaution est dans Sauvegarde et espaces." : "Sa copie de précaution est introuvable : utiliser l'export de secours, dans Assistance et diagnostic."));
    return ouvrirBase(id, neuf);
  };
  const ouvrirBase = (id, neuf) => ouvrir(nomBase(id), V.schema, (d, tx, ancienne, echouer) => {
    /* Base disparue : ne pas en recréer une vide sous le même identifiant. */
    if (!ancienne && !neuf) return echouer(erreur("base_absente", "Les données de cet espace n'existent plus sur l'appareil. Rien n'a été créé à leur place : restaurer une sauvegarde."));
    if (ancienne && !autorisees.has(id)) return echouer(erreur("copie_manquante", "Cet espace attend sa mise à niveau. Fermer puis rouvrir l'application."));
    const lireAvant = ancienne ? Metier.tablesDe(ancienne) : [], t = {};
    for (const n of Metier.tablesDe(V.schema)) {
      const s = d.objectStoreNames.contains(n) ? tx.objectStore(n) : d.createObjectStore(n, { keyPath: n === "meta" ? "cle" : "id" });
      for (const [i, [cle, unique]] of Object.entries(INDEX[n] || {})) if (!s.indexNames.contains(i)) s.createIndex(i, cle, { unique });
    }
    if (!d.objectStoreNames.contains(RECUS)) d.createObjectStore(RECUS, { keyPath: "id" });
    if (!ancienne) return; let reste = lireAvant.length;
    for (const n of lireAvant) tx.objectStore(n).getAll().onsuccess = e => {
      t[n] = e.target.result; if (--reste) return;
      try {
        /* Les données lues ici, dans la transaction de mise à niveau, doivent être exactement celles de la copie. */
        if (brut(t, ancienne) !== autorisees.get(id)) throw erreur("copie_depassee", "Les données ont changé pendant la copie de précaution. Rien n'a été modifié.");
        const avant = Metier.anomalies(t, ancienne); if (avant.length) throw erreur("anomalie_avant_migration", "Mise à niveau impossible, données laissées intactes : " + avant[0] + ".");
        Metier.migrer(t, ancienne, V.schema); t.meta.push({ cle: "migration_" + V.schema, de: ancienne, vers: V.schema, date: Metier.maintenant() });
        const apres = Metier.anomalies(t, V.schema); if (apres.length) throw erreur("anomalie_apres_migration", "Mise à niveau impossible, données laissées intactes : " + apres[0] + ".");
        for (const x of Object.keys(t)) for (const l of t[x]) tx.objectStore(x).put(l);
        /* Posé dans la même transaction que la mise à niveau : aucune fenêtre ne peut écrire tant qu'elle n'est pas vérifiée. */
        tx.objectStore(RECUS).put({ id: VERROU, etat: "a_verifier" });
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
  /* Plusieurs réglages d'un coup : tous écrits, ou aucun. undefined : réglage retiré. */
  const reglerTout = async o => transaction(await registre(), ["reglage"], "readwrite", tx => { const s = tx.objectStore("reglage"); for (const [cle, valeur] of Object.entries(o)) if (valeur === undefined) s.delete(cle); else s.put({ cle, valeur }); });
  const espaces = async () => (await lireTout(await registre(), ["espace"])).espace.sort((a, b) => a.cree_le < b.cree_le ? -1 : 1);

  /* Remplit une base neuve, la contrôle, puis seulement l'inscrit au registre. */
  async function creerEspace(libelle, tables, manifeste = null) {
    const e = { id: Metier.id(), libelle, cree_le: Metier.maintenant(), paquet_id: manifeste && manifeste.paquet_id, empreinte: manifeste && manifeste.empreinte_sha256 };
    const avant = Metier.anomalies(tables, V.schema); if (avant.length) throw new Error("Contenu refusé avant écriture : " + avant[0]);
    try {
      const d = await espace(e.id, true);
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
    toutes([[tx.objectStore("seance").get(seance_id), v => t.seance = v ? [v] : []], [tx.objectStore("appel").index("par_seance").getAll(seance_id), v => t.appel = v], [tx.objectStore("activite").index("par_seance").getAll(seance_id), v => t.activite = v], [tx.objectStore("correction_appel").index("par_seance").getAll(seance_id), v => t.correction_appel = v]], () => {
      /* Les corrections sont lues par séance : celles dont la ligne d'appel a disparu sont donc vues. */
      t.observation = []; toutes(t.activite.map(a => [tx.objectStore("observation").index("par_activite").getAll(a.id), v => t.observation.push(...v)]), () => f && f());
    });
  }
  const lireSeance = async (id, seance_id) => transaction(await espace(id), DETAIL, "readonly", (tx, rendre) => { const t = {}; rendre(t); chargerSeance(tx, t, seance_id); });

  /* Avant d'ouvrir une séance : classes des appels dont la séance n'existe plus ; null si la classe est inconnue. */
  function chercherSeancesPerdues(tx, t, f) {
    const citees = new Set(), i = tx.objectStore("appel").index("par_seance");
    demande(tx.objectStore("seance").getAllKeys(), l => { const connues = new Set(l), r = [], suite = () => toutes([...citees].map(k => [i.get(k), a => { const x = t.inscription.find(y => y.id === a.inscription_id); r.push(x ? x.classe_id : null); }]), () => f(r)); demande(i.openKeyCursor(null, "nextunique"), c => { if (!c) return suite(); if (!connues.has(c.key)) citees.add(c.key); c.continue(); }); });
  }
  /* Avant de créer une activité : classes des observations dont l'activité n'existe plus ; null si la classe est inconnue. Lecture des seules clés, une par activité. */
  function chercherActivitesPerdues(tx, t, f) {
    const connues = new Set(), citees = new Set(), cles = (n, suite) => { const q = tx.objectStore(n).index("par_activite").openKeyCursor(null, "nextunique"); demande(q, c => { if (!c) return suite(); citees.add(c.key); c.continue(); }); };
    demande(tx.objectStore("activite").getAllKeys(), l => { for (const i of l) connues.add(i); cles("observation", () => cles("observation_revision", () => {
      const r = []; toutes([...citees].filter(i => !connues.has(i)).map(i => [tx.objectStore("observation").index("par_activite").get(i), o => { const x = o && t.inscription.find(y => y.id === o.inscription_id); r.push(x ? x.classe_id : null); }]), () => f(r));
    })); });
  }
  /* Exécute un geste métier : lecture, règle, contrôle et écriture dans UNE transaction. Tout ou rien. */
  async function executer(id, geste, args = {}, recu = null) {
    const f = Metier.gestes[geste]; if (!f) throw new Error("Geste inconnu.");
    const tables = [...new Set([...Metier.CONFIG, ...DETAIL, "observation_revision", "evenement_progression", ...Metier.CONNAISSANCES, RECUS])];
    let applique = false; const r = await transaction(await espace(id), tables, "readwrite", (tx, rendre) => {
      let historique = [], evenements = [], activitesPerdues = [], seancesPerdues = []; const citees = new Set(); const t = {}, lectures = Metier.CONFIG.map(n => [tx.objectStore(n).getAll(), v => t[n] = v]);
      /* Séances d'autres jours citées par des changements de progression : lues pour contrôler l'historique, jamais modifiées. */
      const avecCitees = f => { const l = [...new Set(evenements.map(e => e.seance_id))].filter(i => typeof i === "string" && !t.seance.some(s => s.id === i)); toutes(l.map(i => [tx.objectStore("seance").get(i), v => { if (v) { t.seance.push(v); citees.add(v.id); } }]), f); };
      const agir = () => {
        for (const n of ["seance", "activite", "appel", "correction_appel", "observation"]) t[n] = t[n] || []; t.observation_revision = historique; t.evenement_progression = evenements;
        const numeros = Metier.releverNumeros(t), lot = new Metier.Lot(t); rendre(f(lot, args, { activitesPerdues, seancesPerdues })); Metier.verifierNumeros(numeros, t);
        const pb = Metier.anomalies(partiel(t, lot, citees), V.schema, false); if (pb.length) throw new Error(pb[0] + ".");
        for (const [n, i] of lot.retires) tx.objectStore(n).delete(i); for (const [n, l] of lot.changes.values()) tx.objectStore(n).put(l);
        if (recu) tx.objectStore(RECUS).put({ id: recu, date: Metier.maintenant() }); applique = true;
      };
      const preparation = ["enregistrerPreparation", "actualiserDocuments"].includes(geste);
      if (preparation || geste === "enregistrerDocument" || args.table === "document") for (const n of ["document", "document_version"]) lectures.push([tx.objectStore(n).getAll(), v => t[n] = v]);
      /* Modifier un document demande de savoir quelles préparations le citent, et lesquelles ont servi en séance. */
      if (geste === "enregistrerDocument") for (const n of ["argument", "repere", "activite"]) lectures.push([tx.objectStore(n).getAll(), v => t[n] = v]);
      /* Verrou posé : la transaction est annulée avant toute écriture. */
      lectures.push([tx.objectStore(RECUS).get(VERROU), v => { const e = verrouille(v); if (e) throw e; }]);
      toutes(lectures, () => {
        /* Première observation d'un élève : historique de toute l'activité, pour voir aussi les lignes dont l'observation a disparu. */
        if (["observer", "retirerObservation"].includes(geste)) chargerSeance(tx, t, args.seance_id, () => {
          const { a, o } = Metier.observationDe(t, args.seance_id, args.partie_id, args.cle, args.inscription_id), lire = v => { historique = v; agir(); };
          /* Élève déjà observé : son historique suffit. */
          if (o) return demande(tx.objectStore("observation_revision").index("par_observation").getAll(o.id), lire); if (a) return demande(tx.objectStore("observation_revision").index("par_activite").getAll(a.id), lire);
          chercherActivitesPerdues(tx, t, l => { activitesPerdues = l; agir(); });
        });
        /* Progression : changements déjà enregistrés pour cette partie, et séances qu'ils citent. */
        else if (geste === "progresser") {
          const suite = () => { t.seance = t.seance || []; demande(tx.objectStore("evenement_progression").getAll(), l => {
            const p = t.progression_classe.find(x => x.classe_id === args.classe_id && x.partie_id === args.partie_id); const ids = new Set(t.progression_classe.map(x => x.id)); evenements = l.filter(e => (p && e.progression_id === p.id) || !ids.has(e.progression_id)); avecCitees(agir);
          }); };
          if (args.seance_id) chargerSeance(tx, t, args.seance_id, suite); else suite();
        }
        else if (args.seance_id) chargerSeance(tx, t, args.seance_id, agir);
        /* Ouverture : la partie proposée dépend des progressions de la classe, donc de leur historique. */
        else if (geste === "ouvrirSeance") toutes([[tx.objectStore("seance").index("par_date").getAll(args.jour), v => t.seance = v], [tx.objectStore("evenement_progression").getAll(), v => evenements = v]], () => { const p = new Set(t.progression_classe.filter(x => x.classe_id === args.classe_id).map(x => x.id)); const ids = new Set(t.progression_classe.map(x => x.id)); evenements = evenements.filter(e => p.has(e.progression_id) || !ids.has(e.progression_id)); chercherSeancesPerdues(tx, t, l => { seancesPerdues = l; avecCitees(agir); }); });
        /* Préparation : arguments et repères de la version actuelle seulement, et activités qui l'utilisent déjà. */
        else if (preparation) {
          const v = Metier.versionCourante(t, args.partie_id); t.activite = []; t.argument = []; t.repere = [];
          toutes([...Metier.modeles(t, v.id).map(x => [tx.objectStore("activite").index("par_modele").getAll(x.id), l => t.activite.push(...l)]), ...Metier.idees(t, v.id).map(x => [tx.objectStore("argument").index("par_idee").getAll(x.id), l => t.argument.push(...l)]), [tx.objectStore("repere").index("par_version").getAll(v.id), l => t.repere = l]], agir);
        }
        else agir();
      });
    });
    /* Une transaction terminée sans que la règle ait été appliquée n'est jamais annoncée comme un succès. */
    if (!applique) throw new Error("Rien n'a été enregistré : recommencer."); return r;
  }
  /* Les tables chargées en partie ne servent pas à juger des liens absents. */
  /* Une ligne déjà abîmée, ni modifiée ni utilisée par ce geste, ne bloque ni les autres élèves, ni les autres classes : le contrôle d'intégrité la signale.
     Les lignes utilisées sans être modifiées (l'appel d'un élève observé, par exemple) sont contrôlées par le geste lui-même, dans metier.js. */
  function partiel(t, lot, citees) {
    const { observation_revision, evenement_progression, evenement_decision, correction_appel, ...r } = t, garder = (n, saine) => { if (r[n]) r[n] = r[n].filter(l => lot.changes.has(l.id) || saine(l)); };
    const connu = (n, i) => t[n].some(x => x.id === i);
    garder("seance", l => !citees.has(l.id) || (Metier.ligneValide("seance", l) && connu("classe", l.classe_id) && connu("matiere", l.matiere_id) && (!l.partie_id || connu("partie", l.partie_id)) && (!l.creneau_id || connu("creneau", l.creneau_id))));
    garder("observation", l => Metier.ligneValide("observation", l) && t.appel.some(a => a.inscription_id === l.inscription_id && Metier.rattacheeALaClasse(t, a.inscription_id, a.seance_id)));
    garder("progression_classe", l => Metier.ligneValide("progression_classe", l) && connu("classe", l.classe_id) && connu("partie", l.partie_id));
    garder("decision_classe", l => Metier.ligneValide("decision_classe", l) && connu("classe", l.classe_id) && connu("partie", l.partie_id));
    garder("appel", l => Metier.appelSur(t, l));
    if (!r.seance.length) for (const n of ["seance", "activite", "appel", "observation"]) delete r[n]; return r;
  }
  /* Parmi ces envois, ceux qui ont réellement été enregistrés. */
  const recus = async (id, envois) => transaction(await espace(id), [RECUS], "readonly", (tx, rendre) => { const r = new Set(); rendre(r); for (const i of envois) demande(tx.objectStore(RECUS).get(i), v => { if (v) r.add(i); }); });
  const oterRecus = async (id, envois) => transaction(await espace(id), [RECUS], "readwrite", tx => { for (const i of envois) tx.objectStore(RECUS).delete(i); });
  /* Historique d'une activité, pour l'affichage des parcours et le repérage des lignes orphelines. */
  const lireHistorique = async (id, activite_id) => transaction(await espace(id), ["observation_revision"], "readonly", (tx, rendre) => demande(tx.objectStore("observation_revision").index("par_activite").getAll(activite_id), v => rendre(v)));

  const lireEvenements = async id => (await lireTout(await espace(id), ["evenement_progression"])).evenement_progression;
  const lireConnaissances = async id => lireTout(await espace(id), Metier.CONNAISSANCES);

  /* Brouillons : saisies non enregistrées. Gardées dans le registre, hors des espaces : jamais dans une sauvegarde, un code de contrôle ou un rapport.
     b.id est propre à chaque ouverture de l'application : deux fenêtres n'écrasent pas leurs saisies. remplace : brouillon repris, retiré dans la même écriture. */
  const prefixe = id => "brouillon|" + id + "|";
  const poserBrouillon = async (id, b, remplace = null) => transaction(await registre(), ["reglage"], "readwrite", tx => { const s = tx.objectStore("reglage"); s.put({ cle: prefixe(id) + b.id, valeur: b }); if (remplace && remplace !== b.id) s.delete(prefixe(id) + remplace); });
  const oterBrouillon = async (id, brouillon) => transaction(await registre(), ["reglage"], "readwrite", tx => tx.objectStore("reglage").delete(prefixe(id) + brouillon));
  const brouillons = async id => transaction(await registre(), ["reglage"], "readonly", (tx, rendre) => demande(tx.objectStore("reglage").getAll(IDBKeyRange.bound(prefixe(id), prefixe(id) + "\uffff")), l => rendre(l.map(x => x.valeur))));

  /* ---------- Copies de précaution : dans une base à part, jamais retirées sans accord ---------- */
  const copies = () => ouvrir(COPIES, 1, d => { d.createObjectStore("copie", { keyPath: "id" }); d.createObjectStore("texte", { keyPath: "id" }); });
  const poserCopie = async (fiche, texte) => transaction(await copies(), ["copie", "texte"], "readwrite", tx => { tx.objectStore("copie").put(fiche); tx.objectStore("texte").put({ id: fiche.id, texte }); });
  const lireCopies = async () => (await lireTout(await copies(), ["copie"])).copie.sort((a, b) => a.date < b.date ? -1 : 1);
  const lireCopie = async id => transaction(await copies(), ["texte"], "readonly", (tx, rendre) => demande(tx.objectStore("texte").get(id), v => rendre(v ? v.texte : null)));
  const oterCopies = async ids => transaction(await copies(), ["copie", "texte"], "readwrite", tx => { for (const i of ids) { tx.objectStore("copie").delete(i); tx.objectStore("texte").delete(i); } });
  /* Met un espace à niveau. t : tables copiées juste avant. La mise à niveau échoue si la base ne contient plus exactement cela. */
  async function mettreANiveau(id, t, schema) { autorisees.set(id, brut(t, schema)); try { return await contenu(id); } finally { autorisees.delete(id); } }
  /* Le verrou est posé dans la base avant le réglage : une autre fenêtre déjà ouverte est arrêtée, elle aussi. Base impossible à écrire : le réglage suffit à empêcher toute nouvelle ouverture. */
  const suspendre = async (id, motif) => { try { await transaction(await ouvrirBase(id, false), [RECUS], "readwrite", tx => tx.objectStore(RECUS).put({ id: VERROU, etat: "suspendu" })); } catch (e) { console.error(e); } await regler("suspendu|" + id, motif); const p = ouvertes.get(nomBase(id)); if (p) { ouvertes.delete(nomBase(id)); (await p).close(); } };

  /* ---------- Assistance : lecture seule, sans mise à niveau ---------- */
  /* Ouvre une base dans sa version actuelle. Une base absente n'est pas créée. */
  const ouvrirTelleQuelle = nom => new Promise((ok, ko) => {
    refuserSiBloquee(nom); const q = indexedDB.open(nom); let absente = false, abandonnee = false; const garde = setTimeout(() => q.onblocked(), DELAI);
    q.onupgradeneeded = () => { clearTimeout(garde); absente = !abandonnee; q.transaction.abort(); }; q.onblocked = () => { clearTimeout(garde); abandonnee = true; bloquees.add(nom); ko(erreur("base_bloquee", OCCUPEE)); }; q.onerror = () => { clearTimeout(garde); bloquees.delete(nom); if (absente) ok(null); else ko(q.error); };
    q.onsuccess = () => { clearTimeout(garde); if (abandonnee) { bloquees.delete(nom); return q.result.close(); } q.result.onversionchange = () => q.result.close(); ok(q.result); };
  });
  const lireUn = (d, n, f) => new Promise((ok, ko) => { try { const q = f(d.transaction(n, "readonly").objectStore(n)); q.onsuccess = () => ok(q.result); q.onerror = e => { e.preventDefault(); ko(q.error); }; } catch (e) { ko(e); } });
  const versionDe = async id => { const d = await ouvrirTelleQuelle(nomBase(id)); if (!d) return 0; const v = d.version; d.close(); return v; };
  /* Lit tout ce qui peut l'être. illisibles : nombre de lignes perdues par table, ou null si leur nombre est inconnu. */
  async function lireTelQuel(id) {
    const d = await ouvrirTelleQuelle(nomBase(id)); if (!d) return { absente: true, instant_unique: true, version: 0, tables: {}, illisibles: {} };
    const r = { absente: false, instant_unique: false, version: d.version, tables: {}, illisibles: {} };
    try {
      /* D'abord toutes les tables dans une seule transaction : l'état lu est celui d'un instant unique. */
      try { const noms = [...d.objectStoreNames].filter(n => n !== RECUS), t = await lireTout(d, noms); return { ...r, instant_unique: true, tables: t }; } catch (e) { console.error(e); }
      /* Sinon, table par table, puis ligne par ligne, dans des transactions séparées. */
      for (const n of [...d.objectStoreNames].filter(x => x !== RECUS)) {
        let cles = null; try { cles = await lireUn(d, n, s => s.getAllKeys()); } catch (e) { console.error(e); }
        try { r.tables[n] = await lireUn(d, n, s => s.getAll()); if (cles && r.tables[n].length < cles.length) r.illisibles[n] = cles.length - r.tables[n].length; }
        catch (e) {
          console.error(e); r.tables[n] = []; if (!cles) { r.illisibles[n] = null; continue; }
          for (const c of cles) try { const v = await lireUn(d, n, s => s.get(c)); if (v === undefined) throw new Error("vide"); r.tables[n].push(v); } catch { r.illisibles[n] = (r.illisibles[n] || 0) + 1; }
        }
      }
    } finally { d.close(); }
    return r;
  }
  /* ---------- Réservé aux instances d'essai ---------- */
  /* Écrit un espace dans un ancien schéma, comme l'aurait laissé une ancienne version. */
  async function poserAncienne(libelle, tables, schema) {
    const e = { id: Metier.id(), libelle, cree_le: Metier.maintenant() };
    const d = await ouvrir(nomBase(e.id), schema, d => { for (const n of Metier.tablesDe(schema)) d.createObjectStore(n, { keyPath: n === "meta" ? "cle" : "id" }); });
    await transaction(d, Metier.tablesDe(schema), "readwrite", tx => { for (const n of Metier.tablesDe(schema)) for (const l of tables[n] || []) tx.objectStore(n).add(l); }); ouvertes.delete(nomBase(e.id)); d.close();
    await transaction(await registre(), ["espace"], "readwrite", tx => tx.objectStore("espace").add(e)); return e;
  }
  async function detruire() { for (const p of ouvertes.values()) try { (await p).close(); } catch { /* jamais ouverte */ } ouvertes.clear(); }
  /* Journal technique : dans le registre, hors des espaces. Les plus anciennes lignes disparaissent au-delà de 50. */
  const noterErreur = async ligne => transaction(await registre(), ["reglage"], "readwrite", tx => { const s = tx.objectStore("reglage"); demande(s.get("journal_technique"), v => s.put({ cle: "journal_technique", valeur: [...(v ? v.valeur : []), ligne].slice(-50) })); });
  return { reglage, regler, reglerTout, espaces, creerEspace, contenu, lireBase, lireSeance, lireHistorique, lireEvenements, lireConnaissances, recus, oterRecus, brouillons, poserBrouillon, oterBrouillon, lireTelQuel, noterErreur, executer,
    racine, verrou, oterVerrou, versionDe, mettreANiveau, suspendre, poserCopie, lireCopies, lireCopie, oterCopies, ...(ESSAI ? { poserAncienne, detruire } : {}) };
};
/* Efface les bases laissées par un autocontrôle interrompu. Seuls les noms « pp_essai_… » sont concernés. */
creerStockage.nettoyer = async () => {
  if (!indexedDB.databases) return; for (const { name } of await indexedDB.databases()) if (/^pp_essai_[0-9a-f]{8}_/.test(name || "")) await new Promise(r => { const q = indexedDB.deleteDatabase(name); q.onsuccess = q.onerror = r; q.onblocked = () => setTimeout(r, 1000); });
};
/* Dans un cadre, l'application ne travaille QUE sur des bases d'essai : sans adresse d'essai valide, elle ne démarre pas. Ouverte seule, elle ne travaille que sur les bases normales, quelle que soit l'adresse. */
const Stockage = creerStockage((() => { if (window.parent === window) return "pp_mini_"; const m = /^\?essai=([0-9a-f]{8})$/.exec(location.search); if (!m) throw new Error("Application ouverte dans un cadre sans adresse d'essai."); return "pp_essai_" + m[1] + "_"; })());
