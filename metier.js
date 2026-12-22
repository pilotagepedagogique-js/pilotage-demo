/* RÈGLES MÉTIER — aucune lecture d'écran ni de base ici. */
"use strict";
const Metier = (() => {
  const FORMAT = "pilotage-pedagogique/backup_complet", VERSION_FORMAT = 2;
  const RESULTATS = ["+", "±", "−", "NT"];
  const TABLES = ["meta", "classe", "eleve", "inscription", "chapitre", "partie", "activite", "seance", "observation", "observation_revision"];
  const LIENS = {
    inscription: { eleve_id: "eleve", classe_id: "classe" }, partie: { chapitre_id: "chapitre" },
    activite: { partie_id: "partie", seance_id: "seance" }, seance: { classe_id: "classe" },
    observation: { activite_id: "activite", inscription_id: "inscription" }, observation_revision: { observation_id: "observation" }
  };
  const id = () => crypto.randomUUID();
  const maintenant = () => new Date().toISOString();
  const base = o => ({ id: id(), cree_le: maintenant(), modifie_le: maintenant(), revision: 1, archive_le: null, ...o });
  const dateLocale = (d = new Date()) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-");

  function jeuFictif() {
    const t = Object.fromEntries(TABLES.map(n => [n, []]));
    const classe = base({ nom: "3E-DEMO" }), chapitre = base({ titre: "Chapitre de démonstration" });
    const seance = base({ classe_id: classe.id, date_locale: dateLocale(), statut: "en_cours" });
    t.classe.push(classe); t.chapitre.push(chapitre); t.seance.push(seance);
    for (let i = 1; i <= 6; i++) {
      const e = base({ nom: "Démo " + String(i).padStart(2, "0"), prenom: "Élève" });
      t.eleve.push(e); t.inscription.push(base({ eleve_id: e.id, classe_id: classe.id, ordre: i, statut: "active" }));
    }
    for (let i = 1; i <= 2; i++) {
      const p = base({ chapitre_id: chapitre.id, titre: "Partie " + i, ordre: i });
      t.partie.push(p); t.activite.push(base({ partie_id: p.id, seance_id: seance.id, type: "introduction", titre: "Introduction", ordre: i }));
    }
    return t;
  }
  function verifierResultat(r) { if (r !== null && !RESULTATS.includes(r)) throw new Error("Résultat inconnu : " + r); }

  /* STRUCTURE ATTENDUE — toute sauvegarde qui s'en écarte est refusée avant la moindre écriture. */
  const texteEntre = (min, max) => v => typeof v === "string" && v.length >= min && v.length <= max;
  const estUuid = v => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
  const estDate = v => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString() === v;
  const estJour = v => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && estDate(v + "T00:00:00.000Z");
  const estEntier = v => Number.isSafeInteger(v) && v >= 1;
  const estEmpreinte = v => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
  const parmi = (...l) => v => l.includes(v);
  const estObjet = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const estResultat = v => v === null || RESULTATS.includes(v);
  const COMMUNS = { id: estUuid, cree_le: estDate, modifie_le: estDate, revision: estEntier, archive_le: v => v === null || estDate(v) };
  const CHAMPS = {
    classe: { nom: texteEntre(1, 100) }, eleve: { nom: texteEntre(1, 100), prenom: texteEntre(1, 100) },
    inscription: { eleve_id: estUuid, classe_id: estUuid, ordre: estEntier, statut: parmi("active", "inactive") },
    chapitre: { titre: texteEntre(1, 200) }, partie: { chapitre_id: estUuid, titre: texteEntre(1, 200), ordre: estEntier },
    activite: { partie_id: estUuid, seance_id: estUuid, type: parmi("introduction"), titre: texteEntre(1, 200), ordre: estEntier },
    seance: { classe_id: estUuid, date_locale: estJour, statut: parmi("en_cours", "cloturee") },
    observation: { activite_id: estUuid, inscription_id: estUuid, resultat: estResultat, observe_le: estDate },
    observation_revision: { observation_id: estUuid, ancienne_valeur: estResultat, nouvelle_valeur: estResultat }
  };
  const champsDe = (n, schema) => n === "meta" ? { cle: v => /^migration_\d+$/.test(v), de: estEntier, vers: estEntier, date: estDate }
    : { ...COMMUNS, ...CHAMPS[n], ...(n === "observation" && schema >= 2 ? { origine: parmi("saisie") } : {}) };
  /* Mêmes champs, ni plus ni moins, chacun du bon type. Renvoie le premier écart. */
  function ecart(objet, regles) {
    if (!estObjet(objet)) return "objet attendu";
    for (const c of Object.keys(objet)) if (!Object.hasOwn(regles, c)) return "champ inattendu";
    for (const [c, regle] of Object.entries(regles)) { if (!Object.hasOwn(objet, c)) return "champ manquant : " + c; if (!regle(objet[c])) return "valeur invalide : " + c; }
    return null;
  }

  /* Contrôle complet d'un contenu pour un schéma donné. Renvoie la liste des anomalies. */
  function anomalies(t, schema) {
    const pb = [];
    if (!estObjet(t)) return ["Contenu absent"];
    for (const n of Object.keys(t)) if (!TABLES.includes(n)) pb.push("Table inattendue");
    for (const n of TABLES) if (!Object.hasOwn(t, n) || !Array.isArray(t[n])) pb.push("Table absente : " + n);
    if (pb.length) return pb;
    for (const n of TABLES) for (const l of t[n]) { const e = ecart(l, champsDe(n, schema)); if (e) pb.push(n + ", " + e); }
    for (const n of ["classe", "eleve", "inscription", "chapitre", "partie", "activite", "seance"]) if (!t[n].length) pb.push("Table vide : " + n);
    if (pb.length) return pb;
    const index = {}, tous = new Set();
    for (const n of TABLES) {
      index[n] = new Map();
      for (const l of t[n]) { const c = n === "meta" ? l.cle : l.id; if (tous.has(c)) pb.push("Identifiant en double : " + n); tous.add(c); index[n].set(c, l); }
    }
    for (const [n, liens] of Object.entries(LIENS)) for (const l of t[n]) for (const [champ, cible] of Object.entries(liens))
      if (!index[cible].has(l[champ])) pb.push("Lien rompu : " + n + "." + champ);
    for (const m of t.meta) if (m.cle !== "migration_" + m.vers || m.de >= m.vers || m.vers > schema) pb.push("Migration incohérente");
    if (pb.length) return pb;
    const unique = (n, champs) => { const vus = new Set(); for (const l of t[n]) { const c = champs.map(x => l[x]).join("|"); if (vus.has(c)) pb.push("Doublon : " + n); vus.add(c); } };
    unique("inscription", ["eleve_id", "classe_id"]); unique("inscription", ["classe_id", "ordre"]); unique("partie", ["chapitre_id", "ordre"]);
    unique("activite", ["seance_id", "ordre"]); unique("observation", ["activite_id", "inscription_id"]);
    const historique = new Map(t.observation.map(o => [o.id, []]));
    for (const r of t.observation_revision) historique.get(r.observation_id).push(r);
    for (const o of t.observation) {
      if (index.seance.get(index.activite.get(o.activite_id).seance_id).classe_id !== index.inscription.get(o.inscription_id).classe_id) pb.push("Élève et séance de classes différentes");
      /* L'historique doit mener de « non observé » au résultat actuel, avec une ligne par révision. */
      const h = historique.get(o.id), solde = v => h.filter(r => r.nouvelle_valeur === v).length - h.filter(r => r.ancienne_valeur === v).length;
      if (h.length !== o.revision || h.some(r => r.ancienne_valeur === r.nouvelle_valeur) || [null, ...RESULTATS].some(v => solde(v) !== (v === o.resultat) - (v === null))) pb.push("Historique incohérent avec le résultat");
    }
    return pb;
  }
  /* Migration du contenu. Toute nouvelle version du schéma ajoute une étape, sans rien retirer. */
  const MIGRATIONS = { 2: t => { for (const o of t.observation) if (!("origine" in o)) o.origine = "saisie"; } };
  function migrer(t, de, vers) { for (let v = de + 1; v <= vers; v++) { if (!MIGRATIONS[v]) throw new Error("Étape de migration absente : " + v); MIGRATIONS[v](t); } return t; }

  async function sha256(texte) {
    const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
  }
  /* Code court à comparer à l'œil : dépend uniquement des observations, de leurs élèves et parties. */
  async function codeControle(t) {
    const l = t.observation.filter(o => o.resultat).map(o => [o.id, o.activite_id, o.inscription_id, o.resultat].join("|")).sort();
    return l.length ? (await sha256(l.join("\n"))).slice(0, 6).toUpperCase() : "VIDE";
  }
  /* Format 2 : l'empreinte du manifeste relie l'identité, la date, les quantités et le contenu.
     Une empreinte détecte une altération ; ce n'est pas une signature prouvant l'auteur. */
  const texteManifeste = m => JSON.stringify(Object.keys(m).filter(c => c !== "empreinte_manifeste").sort().map(c =>
    [c, c === "decompte" ? TABLES.map(n => [n, m.decompte[n]]) : m[c]]));
  async function sceller(manifeste, contenu) {
    const m = { ...manifeste, empreinte_sha256: await sha256(contenu) }; delete m.empreinte_manifeste;
    if (m.version_format >= 2) m.empreinte_manifeste = await sha256(texteManifeste(m));
    return JSON.stringify({ manifeste: m, contenu });
  }
  async function creerPaquet(t, version, libelle) {
    return sceller({ format: FORMAT, version_format: VERSION_FORMAT, paquet_id: id(), cree_le: maintenant(), version_application: version.app, version_schema: version.schema,
      espace: libelle, mode: "demo", decompte: Object.fromEntries(TABLES.map(n => [n, t[n].length])), chiffre: false }, JSON.stringify(t));
  }
  const REGLES_MANIFESTE = { format: parmi(FORMAT), version_format: parmi(1, 2), paquet_id: estUuid, cree_le: estDate, version_application: v => typeof v === "string" && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(v),
    version_schema: estEntier, espace: texteEntre(1, 100), mode: parmi("demo"), decompte: v => !ecart(v, Object.fromEntries(TABLES.map(n => [n, x => Number.isSafeInteger(x) && x >= 0]))), empreinte_sha256: estEmpreinte, chiffre: parmi(false) };
  const TAILLE_MAX = 5000000;
  /* Lit et valide entièrement un paquet AVANT toute écriture. */
  async function lirePaquet(texte, version) {
    if (typeof texte !== "string" || texte.length > TAILLE_MAX) throw new Error("Fichier trop volumineux.");
    let p, t; try { p = JSON.parse(texte); } catch { throw new Error("Fichier illisible ou incomplet."); }
    const m = p && p.manifeste;
    if (!estObjet(p) || !estObjet(m) || m.format !== FORMAT || ecart(p, { manifeste: estObjet, contenu: v => typeof v === "string" })) throw new Error("Ce fichier n'est pas une sauvegarde de l'application.");
    if (m.version_format !== 1 && m.version_format !== 2) throw new Error("Format de sauvegarde non reconnu.");
    if (m.mode !== "demo") throw new Error("Cette version n'accepte que des données de démonstration.");
    const e = ecart(m, m.version_format === 2 ? { ...REGLES_MANIFESTE, empreinte_manifeste: estEmpreinte } : REGLES_MANIFESTE);
    if (e) throw new Error("Informations de la sauvegarde invalides (" + e + ").");
    /* Le format 1 n'a été écrit que par les versions 0.1.0 et 0.1.1. */
    if (m.version_format === 1 && !["0.1.0", "0.1.1"].includes(m.version_application)) throw new Error("Informations de la sauvegarde invalides (format et version incompatibles).");
    if (await sha256(p.contenu) !== m.empreinte_sha256) throw new Error("Fichier abîmé ou modifié : l'empreinte ne correspond pas.");
    if (m.version_format === 2 && await sha256(texteManifeste(m)) !== m.empreinte_manifeste) throw new Error("Fichier modifié : l'identité ne correspond pas au contenu.");
    if (m.version_schema > version.schema) throw new Error("Sauvegarde créée par une version plus récente : mettre l'application à jour.");
    try { t = JSON.parse(p.contenu); } catch { throw new Error("Contenu illisible."); }
    const pb = anomalies(t, m.version_schema);
    if (!pb.length) for (const n of TABLES) if (t[n].length !== m.decompte[n]) pb.push("Quantité différente : " + n);
    if (pb.length) throw new Error("Contenu incohérent : " + pb[0] + ".");
    migrer(t, m.version_schema, version.schema);
    const apres = anomalies(t, version.schema); if (apres.length) throw new Error("Contenu incohérent après conversion : " + apres[0] + ".");
    return { manifeste: m, tables: t };
  }
  /* Espace issu de cette sauvegarde ? Format 1 : identité non protégée, on compare donc le contenu. */
  function dejaRestauree(m, espaces) {
    const meme = espaces.find(e => e.paquet_id === m.paquet_id);
    if (meme && meme.empreinte && meme.empreinte !== m.empreinte_sha256) throw new Error("Une autre sauvegarde portant le même identifiant, mais un contenu différent, a déjà été restaurée.");
    return meme || (m.version_format === 1 ? espaces.find(e => e.empreinte === m.empreinte_sha256) : undefined) || null;
  }
  return { TABLES, RESULTATS, TAILLE_MAX, id, maintenant, base, jeuFictif, verifierResultat, anomalies, codeControle, sceller, creerPaquet, lirePaquet, dejaRestauree };
})();
