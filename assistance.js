/* ASSISTANCE — contrôle d'intégrité, journal technique, rapport de diagnostic et export de secours.
   Le rapport peut être transmis : il ne contient que les champs de CHAMPS, chacun vérifié.
   L'export de secours est privé : il contient les données de l'espace. Rien ici ne modifie un espace. */
"use strict";
const Assistance = (() => {
  const V = self.PP_VERSION, M = Metier;
  /* Seules ces valeurs peuvent entrer dans le journal. Tout le reste devient « autre ». */
  const OPERATIONS = [...Object.keys(M.gestes), "affichage", "seance", "sauvegarde", "restauration", "espace", "fichier", "autocontrole", "codes", "sauvegarde_groupee", "restauration_groupee", "releve", "mise_a_niveau", "copies", "autocontrole_complet", "essai", "rapport", "export_secours", "controle", "demarrage", "service", "page"];
  const PHASES = ["action", "affichage"], TYPES = ["Error", "TypeError", "RangeError", "ReferenceError", "SyntaxError", "QuotaExceededError", "InvalidStateError", "UnknownError", "AbortError", "NotFoundError", "DataError", "ConstraintError", "VersionError", "TransactionInactiveError", "NotReadableError", "NotAllowedError", "SecurityError", "TimeoutError"];
  const CODES = ["aucun", "base_bloquee", "base_plus_recente", "anomalie_avant_migration", "anomalie_apres_migration", "base_absente", "historique_incoherent", "historique_appel_incoherent", "historique_progression_incoherent", "historique_decision_incoherent", "seance_disparue", "copie_manquante", "copie_depassee", "copie_invalide", "place_insuffisante", "espace_suspendu", "espace_verrouille", "lecture_incomplete", "mise_a_niveau_refusee"], SOURCES = ["aucune", ...Object.keys(V.fichiers), "sw.js", "version.js"];
  const parmi = (l, v, defaut) => l.includes(v) ? v : defaut;

  function ligneJournal(operation, phase, e, source, ligne) {
    return { date: M.maintenant(), version: V.app, operation: parmi(OPERATIONS, operation, "autre"), phase: parmi(PHASES, phase, "autre"), type: parmi(TYPES, e && e.name, "autre"), code: parmi(CODES, e && e.code_technique, "aucun"), source: parmi(SOURCES, source, "aucune"), ligne: Number.isSafeInteger(ligne) && ligne > 0 ? ligne : 0 };
  }
  /* Ne garde que les lignes conformes : une ligne modifiée ou étrangère n'est ni affichée ni transmise. */
  const ligneSure = l => l && typeof l === "object" && M.estDate(l.date) && estVersion(l.version) && [...OPERATIONS, "autre"].includes(l.operation) && [...PHASES, "autre"].includes(l.phase) && [...TYPES, "autre"].includes(l.type) && CODES.includes(l.code) && SOURCES.includes(l.source) && estNombre(l.ligne);
  const estNombre = v => Number.isSafeInteger(v) && v >= 0, estVersion = v => typeof v === "string" && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(v), ouiNon = v => typeof v === "boolean";
  async function noter(operation, phase, e, source, ligne) { try { await Stockage.noterErreur(ligneJournal(operation, phase, e, source, ligne)); } catch (x) { console.error(x); } }
  const journal = async () => ((await Stockage.reglage("journal_technique")) || []).filter(ligneSure);
  const texteLigne = l => [l.date, l.version, l.operation, l.phase, l.type, l.code, l.source + (l.ligne ? ":" + l.ligne : "")].join(" · ");

  /* ---------- Contrôle d'intégrité, en lecture seule ---------- */
  const tableDe = texte => M.TABLES.find(n => texte.startsWith(n + ",") || texte.endsWith(" : " + n) || texte.includes(" : " + n + ".")) || "coherence";
  async function controler(e, stock = Stockage) {
    const r = { espace: e, etat: "illisible", version: 0, lignes: 0, illisibles: 0, inconnu: false, tables: {}, anomalies: [], parTable: {}, lecture: null };
    let l; try { l = await stock.lireTelQuel(e.id); } catch (x) { console.error(x); return x && x.code_technique === "base_bloquee" ? { ...r, etat: "occupe" } : r; }
    if (l.absente) return { ...r, etat: "absent" };
    r.lecture = l; r.version = l.version;
    for (const n of M.TABLES) if (l.tables[n]) { r.tables[n] = l.tables[n].length; r.lignes += l.tables[n].length; }
    for (const v of Object.values(l.illisibles)) if (v === null) r.inconnu = true; else r.illisibles += v;
    if (l.version > V.schema) return { ...r, etat: "plus_recent" };
    try { r.anomalies = M.anomalies(l.tables, l.version); } catch (x) { console.error(x); r.anomalies = ["Contrôle interrompu"]; }
    for (const a of r.anomalies) { const n = tableDe(a); r.parTable[n] = (r.parTable[n] || 0) + 1; }
    r.etat = r.illisibles || r.inconnu ? "partiel" : r.anomalies.length ? "anomalies" : "sain";
    /* Contenu cohérent, mais mise à niveau non vérifiée : l'espace est fermé et ne passe jamais pour sain. */
    if (r.etat === "sain" && await stock.reglage("suspendu|" + e.id)) r.etat = "suspendu"; if (r.etat === "sain" && r.version === V.schema && await stock.reglage("a_verifier|" + e.id)) r.etat = "a_verifier"; return r;
  }
  const ETATS = { sain: "aucune anomalie", anomalies: "anomalies trouvées", partiel: "lecture incomplète", illisible: "illisible", occupe: "occupé par une autre fenêtre", absent: "base absente", a_verifier: "mise à niveau écrite, vérification à terminer", suspendu: "fermé, mise à niveau non vérifiée", plus_recent: "données d'une version plus récente" };

  /* ---------- Rapport de diagnostic : liste fermée ---------- */
  const CHAMPS = [["Version de l'application", "version", estVersion], ["Empreinte du code", "code", v => /^[0-9a-f]{8}$/.test(v)], ["Schéma attendu", "schema", estNombre], ["Date du rapport", "date", M.estDate], ["Ouvertures", "ouvertures", estNombre], ["Android", "android", estNombre], ["Chrome", "chrome", estNombre],
    ["Ouverte comme application", "installee", ouiNon], ["Prête hors connexion", "hors", ouiNon], ["Stockage protégé", "persistant", ouiNon], ["Espace utilisé, en Mo", "utilise", estNombre], ["Espace disponible, en Mo", "quota", estNombre], ["Registre lisible", "registre", ouiNon], ["Nombre d'espaces", "espaces", estNombre], ["Numéro de l'espace ouvert (0 : aucun)", "ouvert", estNombre]];
  function rediger(faits, controles, lignes) {
    const t = ["RAPPORT DE DIAGNOSTIC — PEUT ÊTRE TRANSMIS", "Aucun nom, aucun texte saisi, aucun résultat individuel.", ""];
    for (const [libelle, c, valide] of CHAMPS) { const v = faits[c]; t.push(libelle + " : " + (v !== undefined && v !== null && valide(v) ? v === true ? "oui" : v === false ? "non" : v : "non disponible")); }
    controles.forEach((r, i) => {
      t.push("", "Espace " + (i + 1) + " : " + ETATS[r.etat] + ", schéma " + r.version + ", " + r.lignes + " lignes, " + (r.inconnu ? "nombre inconnu de" : r.illisibles) + " lignes illisibles, " + r.anomalies.length + " anomalies");
      const q = Object.entries(r.tables).filter(([n]) => M.TABLES.includes(n)).map(([n, v]) => n + "=" + v), a = Object.entries(r.parTable).map(([n, v]) => n + "=" + v);
      if (q.length) t.push("  Quantités : " + q.join(", ")); if (a.length) t.push("  Anomalies : " + a.join(", "));
    });
    t.push("", "Erreurs techniques enregistrées : " + lignes.length, ...lignes.slice(-20).map(l => "  " + texteLigne(l))); return t.join("\n");
  }
  async function rapport(faits, ouvert) {
    let l = [], controles = [], j = [], registre = true;
    try { l = await Stockage.espaces(); for (const e of l) controles.push(await controler(e)); j = await journal(); faits.ouvertures = await Stockage.reglage("ouvertures"); } catch (e) { console.error(e); registre = false; }
    const numero = m => { const x = m.exec(navigator.userAgent); return x ? Number(x[1]) : null; }; let place = {}; try { place = await navigator.storage.estimate(); } catch { /* non disponible */ }
    const mo = v => typeof v === "number" ? Math.round(v / 1048576) : null;
    return rediger({ ...faits, version: V.app, code: V.code, schema: V.schema, date: M.maintenant(), android: numero(/Android (\d+)/), chrome: numero(/Chrome\/(\d+)/), utilise: mo(place.usage), quota: mo(place.quota), registre, espaces: l.length, ouvert: l.findIndex(e => e.id === ouvert) + 1 }, controles, j);
  }

  /* ---------- Export de secours : privé, jamais restaurable ---------- */
  async function exporter(e) {
    const r = await controler(e); if (!r.lecture) throw new Error(r.etat === "absent" ? "La base de cet espace n'existe plus sur l'appareil." : r.etat === "occupe" ? "Cet espace est occupé par une autre fenêtre : la fermer, puis réessayer." : "La base de cet espace ne peut pas être lue.");
    const manque = Object.fromEntries(Object.entries(r.lecture.illisibles).map(([n, v]) => [n, v === null ? "nombre inconnu" : v])), absentes = r.version <= V.schema ? M.tablesDe(r.version).filter(n => !r.lecture.tables[n]) : [], complet = !Object.keys(manque).length && !absentes.length, contenu = JSON.stringify(r.lecture.tables);
    const o = { format: M.FORMAT_SECOURS, version_format: 1, avertissement: "PRIVÉ. Contient les données de l'espace. Ce n'est pas une sauvegarde : l'application ne peut pas le restaurer.", cree_le: M.maintenant(), version_application: V.app, version_schema: r.version, espace: e.libelle,
      lecture_complete: complet, instant_unique: r.lecture.instant_unique, contenu_coherent: r.etat === "sain", lignes_lues: r.lignes, lignes_illisibles: manque, tables_absentes: absentes, anomalies: r.anomalies.slice(0, 100), empreinte_sha256: await M.sha256(contenu), contenu };
    return { texte: JSON.stringify(o), complet, instant: r.lecture.instant_unique, lignes: r.lignes, manque, absentes, anomalies: r.anomalies.length };
  }
  return { noter, journal, texteLigne, controler, ETATS, rapport, exporter };
})();
