/* RÈGLES MÉTIER — aucune lecture d'écran ni de base ici.
   Correspondance avec le dossier B2 : activite = activite_seance, observation = observation_ecrite. */
"use strict";
const Metier = (() => {
  const SCHEMA = 5;
  const FORMAT = "pilotage-pedagogique/backup_complet", FORMAT_SECOURS = "pilotage-pedagogique/export_secours", VERSION_FORMAT = 2, TAILLE_MAX = 50000000;
  const RESULTATS = ["+", "±", "−", "NT"];
  const PRESENCES = { a_verifier: "À vérifier", present: "Présent", absent: "Absent", retard: "Retard" };
  const PROGRESSIONS = { non_commence: "Non commencé", en_cours: "En cours", termine: "Terminé", a_reprendre: "À reprendre" };
  const REPERES = { date: "Date", evenement: "Événement", personnage: "Personnage", notion: "Notion", lieu: "Lieu" };
  const NATURES = { source: "Source", illustration: "Illustration" }, USAGES = { partageable: "Partageable avec les élèves", enseignante: "Réservé à l'enseignant" };
  const TYPES_DOCUMENT = { texte: "Texte", loi: "Loi ou règlement", photographie: "Photographie", affiche: "Affiche", caricature: "Caricature", oeuvre: "Œuvre", carte: "Carte", graphique: "Graphique", tableau: "Tableau", infographie: "Infographie", video: "Vidéo ou son", autre: "Autre" };
  const JOURS = ["", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

  /* ---------- Valeurs élémentaires ---------- */
  const id = () => crypto.randomUUID();
  const maintenant = () => new Date().toISOString();
  const deux = n => String(n).padStart(2, "0");
  const dateLocale = (d = new Date()) => d.getFullYear() + "-" + deux(d.getMonth() + 1) + "-" + deux(d.getDate());
  const jourSemaine = jour => { const [a, m, j] = jour.split("-").map(Number); return new Date(a, m - 1, j).getDay() || 7; };
  const base = o => ({ id: id(), cree_le: maintenant(), modifie_le: maintenant(), revision: 1, archive_le: null, ...o });
  const pareil = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  /* ---------- Structure attendue : tout écart est refusé avant écriture ---------- */
  const texteEntre = (min, max) => v => typeof v === "string" && v.length >= min && v.length <= max;
  const estUuid = v => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
  const estDate = v => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString() === v;
  const estJour = v => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && estDate(v + "T00:00:00.000Z");
  const estHeure = v => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  const estEntier = v => Number.isSafeInteger(v) && v >= 1;
  const estMinutes = v => estEntier(v) && v <= 240;
  const estEmpreinte = v => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
  const estBooleen = v => typeof v === "boolean";
  const parmi = (...l) => v => l.includes(v);
  const nul = f => v => v === null || f(v);
  const estObjet = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const estResultat = nul(parmi(...RESULTATS));
  const estPresence = parmi(...Object.keys(PRESENCES)), estProgression = parmi(...Object.keys(PROGRESSIONS));
  const estCle = v => typeof v === "string" && /^(introduction|problematique|idee:[1-9]\d{0,2})$/.test(v), estCle5 = v => estCle(v) || (typeof v === "string" && /^(conclusion|arguments:[1-9]\d{0,2})$/.test(v));
  const listeDe = (f, max) => v => Array.isArray(v) && v.length <= max && v.every(f) && new Set(v).size === v.length;
  /* Mots-clés saisis sur une ligne. Séparateurs : virgule, point-virgule, retour à la ligne. Une virgule suivie d'un chiffre reste dans le mot : « 1,5 million ». */
  const SEPARATEUR = /[;\n]|,(?!\d)/, motsCles = texte => [...new Set(String(texte).split(SEPARATEUR).map(m => m.replace(/\s+/g, " ").trim()).filter(Boolean))];
  const estMot = v => typeof v === "string" && v.length <= 200 && pareil(motsCles(v), [v]), estMots = listeDe(estMot, 40), estDocuments = listeDe(estUuid, 20);
  const estAdresse = v => typeof v === "string" && v.length <= 1000 && (v === "" || /^https:\/\/[^\s<>"]+$/.test(v));

  const ETAT = { statut: estPresence, retard_min: nul(estMinutes), heure_arrivee_connue: nul(estHeure), motif: nul(texteEntre(1, 200)), arrivee_constatee: estBooleen };
  const COMMUNS = { id: estUuid, cree_le: estDate, modifie_le: estDate, revision: estEntier, archive_le: nul(estDate) };
  const INTRO = ["intro_quoi", "intro_quand", "intro_qui", "intro_ou", "intro_pourquoi"];
  const TABLES_1 = ["meta", "classe", "eleve", "inscription", "chapitre", "partie", "activite", "seance", "observation", "observation_revision"];
  const TABLES_3 = [...TABLES_1, "profil_enseignant", "annee_scolaire", "periode", "niveau", "matiere", "creneau", "preparation", "preparation_version", "idee_generale", "activite_modele", "progression_classe", "evenement_progression", "appel", "correction_appel"];
  const TABLES = [...TABLES_3, "argument", "repere", "document", "document_version", "decision_classe", "evenement_decision", "reglage_support"];
  const tablesDe = schema => schema >= 5 ? TABLES : schema >= 3 ? TABLES_3 : TABLES_1;
  /* Contenu détaillé des cours : lu seulement par les écrans et les gestes qui en ont besoin. */
  const CONNAISSANCES = ["argument", "repere", "document", "document_version"], RUBRIQUES = [...INTRO, "problematique", "conclusion"];
  /* Tables légères, lues à chaque écran. Les autres sont lues séance par séance. */
  const CONFIG = ["profil_enseignant", "annee_scolaire", "periode", "niveau", "matiere", "classe", "eleve", "inscription", "creneau", "chapitre", "partie", "preparation", "preparation_version", "idee_generale", "activite_modele", "progression_classe", "decision_classe", "evenement_decision"];
  const CHAMPS_1 = {
    classe: { nom: texteEntre(1, 100) }, eleve: { nom: texteEntre(1, 100), prenom: texteEntre(1, 100) },
    inscription: { eleve_id: estUuid, classe_id: estUuid, ordre: estEntier, statut: parmi("active", "inactive") },
    chapitre: { titre: texteEntre(1, 200) }, partie: { chapitre_id: estUuid, titre: texteEntre(1, 200), ordre: estEntier },
    activite: { partie_id: estUuid, seance_id: estUuid, type: parmi("introduction"), titre: texteEntre(1, 200), ordre: estEntier },
    seance: { classe_id: estUuid, date_locale: estJour, statut: parmi("en_cours", "cloturee") },
    observation: { activite_id: estUuid, inscription_id: estUuid, resultat: estResultat, observe_le: estDate },
    observation_revision: { observation_id: estUuid, ancienne_valeur: estResultat, nouvelle_valeur: estResultat }
  };
  const TYPE_ACTIVITE = parmi("introduction", "problematique", "idee_generale");
  const CHAMPS = {
    ...CHAMPS_1,
    profil_enseignant: { nom: texteEntre(0, 100), prenom: texteEntre(0, 100), etablissement: texteEntre(0, 150), annee_id: estUuid, periode_id: nul(estUuid) },
    annee_scolaire: { libelle: texteEntre(1, 50), debut: estJour, fin: estJour, statut: parmi("active", "archivee") },
    periode: { annee_id: estUuid, libelle: texteEntre(1, 100), ordre: estEntier, debut: nul(estJour), fin: nul(estJour) },
    niveau: { code: texteEntre(1, 40), libelle: texteEntre(1, 100), ordre: estEntier, actif: estBooleen },
    matiere: { code: texteEntre(1, 40), libelle: texteEntre(1, 100), ordre: estEntier, actif: estBooleen },
    classe: { ...CHAMPS_1.classe, annee_id: estUuid, niveau_id: estUuid },
    inscription: { ...CHAMPS_1.inscription, date_entree: nul(estJour), date_sortie: nul(estJour) },
    chapitre: { ...CHAMPS_1.chapitre, niveau_id: estUuid, matiere_id: estUuid, ordre: estEntier },
    creneau: { annee_id: estUuid, classe_id: estUuid, matiere_id: estUuid, jour: v => estEntier(v) && v <= 7, debut: estHeure, fin: estHeure, recurrence: parmi("toutes") },
    seance: { ...CHAMPS_1.seance, matiere_id: estUuid, creneau_id: nul(estUuid), debut_prevu: nul(estHeure), fin_prevue: nul(estHeure), ouverte_le: estDate, cloturee_le: nul(estDate), partie_id: nul(estUuid), cle_activite: estCle },
    activite: { ...CHAMPS_1.activite, type: TYPE_ACTIVITE, activite_modele_id: estUuid, cle: estCle },
    preparation: { partie_id: estUuid },
    preparation_version: { preparation_id: estUuid, numero_version: estEntier, ...Object.fromEntries(INTRO.map(c => [c, texteEntre(0, 500)])), problematique: texteEntre(0, 1000) },
    idee_generale: { preparation_version_id: estUuid, ordre: estEntier, phrase_complete: texteEntre(0, 1000) },
    activite_modele: { preparation_version_id: estUuid, cle: estCle, type: TYPE_ACTIVITE, titre: texteEntre(1, 200), ordre: estEntier },
    progression_classe: { classe_id: estUuid, partie_id: estUuid, statut: estProgression, origine: parmi("initialisation", "saisie") },
    evenement_progression: { progression_id: estUuid, seance_id: nul(estUuid), rang: estEntier, statut_avant: estProgression, statut_apres: estProgression },
    appel: { seance_id: estUuid, inscription_id: estUuid, statut_initial: nul(estPresence), ...ETAT },
    correction_appel: { appel_id: estUuid, rang: estEntier, nature: parmi("saisie", "regularisation", "arrivee", "annulation"), avant: v => !ecart(v, ETAT), apres: v => !ecart(v, ETAT) }
  };
  /* Schéma 4 : numéro fixe de chaque inscription, et nature de chaque ligne de l'historique du travail écrit. */
  const CHAMPS_4 = {
    ...CHAMPS, inscription: { ...CHAMPS.inscription, numero: estEntier },
    observation_revision: { ...CHAMPS_1.observation_revision, nature: parmi("indeterminee", "observation", "retrait", "annulation"), rang: nul(estEntier), annule_id: nul(estUuid) }
  };
  /* Schéma 5 : base des connaissances et décisions de programmation. Uniquement des ajouts.
     Champs prévus pour les livraisons suivantes, vides pour l'instant : cle_externe et provenance (import), developpement (texte de référence retouché), table reglage_support (réglages des supports). */
  const TYPE_ACTIVITE_5 = parmi("introduction", "problematique", "idee_generale", "arguments", "conclusion"), estCleExterne = nul(texteEntre(1, 200));
  const estReglage = v => estObjet(v) && Object.keys(v).length <= 50 && Object.values(v).every(x => typeof x === "boolean" || Number.isFinite(x) || texteEntre(0, 1000)(x) || listeDe(texteEntre(1, 200), 500)(x));
  const CHAMPS_5 = {
    ...CHAMPS_4, chapitre: { ...CHAMPS.chapitre, cle_externe: estCleExterne }, partie: { ...CHAMPS.partie, cle_externe: estCleExterne },
    seance: { ...CHAMPS.seance, cle_activite: estCle5 }, activite: { ...CHAMPS.activite, type: TYPE_ACTIVITE_5, cle: estCle5 }, activite_modele: { ...CHAMPS.activite_modele, type: TYPE_ACTIVITE_5, cle: estCle5 },
    preparation_version: { ...CHAMPS.preparation_version, titre: texteEntre(1, 200), conclusion: texteEntre(0, 2000), mots_cles: v => !ecart(v, Object.fromEntries(RUBRIQUES.map(c => [c, estMots]))), developpement: nul(texteEntre(0, 30000)), provenance: nul(texteEntre(1, 300)) },
    idee_generale: { ...CHAMPS.idee_generale, identite: estUuid, mots_cles: estMots, mot_liaison: texteEntre(0, 100), documents: estDocuments },
    /* identite : la même idée, le même argument ou le même repère, d'une version à l'autre et quel que soit son ordre. */
    argument: { idee_generale_id: estUuid, identite: estUuid, ordre: estEntier, phrase: texteEntre(0, 1000), mots_cles: estMots, mot_liaison: texteEntre(0, 100), documents: estDocuments },
    repere: { preparation_version_id: estUuid, identite: estUuid, ordre: estEntier, type: parmi(...Object.keys(REPERES)), libelle: texteEntre(1, 200), quand: texteEntre(0, 100), explication: texteEntre(0, 1000), mots_cles: estMots, documents: estDocuments },
    /* Un document garde son identité ; son contenu est dans ses versions. Les préparations citent une version, jamais le document lui-même. */
    document: { chapitre_id: estUuid, cle_externe: estCleExterne },
    document_version: { document_id: estUuid, numero_version: estEntier, titre: texteEntre(1, 200), type: parmi(...Object.keys(TYPES_DOCUMENT)), nature: parmi(...Object.keys(NATURES)), ia: estBooleen, auteur: texteEntre(0, 200), date_document: texteEntre(0, 100), source: texteEntre(0, 500), droits: texteEntre(0, 300), adresse: estAdresse, legende: texteEntre(0, 1000), extrait: texteEntre(0, 10000), usage: parmi(...Object.keys(USAGES)) },
    decision_classe: { classe_id: estUuid, partie_id: estUuid, retenue: estBooleen },
    evenement_decision: { decision_id: estUuid, classe_id: estUuid, partie_id: estUuid, rang: estEntier, retenue_avant: estBooleen, retenue_apres: estBooleen },
    /* Chaque ligne d'historique dit où elle se situe : si l'élément qu'elle décrit disparaît, l'anomalie reste localisée. */
    correction_appel: { ...CHAMPS.correction_appel, seance_id: estUuid }, observation_revision: { ...CHAMPS_4.observation_revision, activite_id: estUuid }, evenement_progression: { ...CHAMPS.evenement_progression, classe_id: estUuid, partie_id: estUuid },
    reglage_support: { partie_id: nul(estUuid), support: parmi("canevas", "texte_a_trous", "fiche"), reglages: estReglage }
  };
  /* Ce que la mise à niveau vers le schéma 5 ajoute aux lignes existantes. */
  const SANS_MOTS = () => Object.fromEntries(RUBRIQUES.map(c => [c, []]));
  const AJOUTS_5 = { chapitre: () => ({ cle_externe: null }), partie: () => ({ cle_externe: null }), preparation_version: () => ({ conclusion: "", mots_cles: SANS_MOTS(), developpement: null, provenance: null }), idee_generale: () => ({ mots_cles: [], mot_liaison: "", documents: [] }) };
  /* Valeurs que la mise à niveau vers le schéma 5 déduit d'un lien déjà vérifié : rien n'est inventé. Une ligne dont le lien est rompu fait refuser la mise à niveau.
     Titre de version : celui de la partie à ce moment-là, car le précédent n'était pas conservé. Identité : l'identifiant de la ligne d'origine. */
  function deduits(t) {
    const index = n => new Map((t[n] || []).map(x => [x.id, x])), partie = index("partie"), preparation = index("preparation"), appel = index("appel"), observation = index("observation"), progression = index("progression_classe"), lire = (m, i, c) => { const x = m.get(i); return x ? x[c] : undefined; };
    return {
      preparation_version: x => ({ titre: lire(partie, lire(preparation, x.preparation_id, "partie_id"), "titre") }), idee_generale: x => ({ identite: x.id }), argument: x => ({ identite: x.id }), repere: x => ({ identite: x.id }),
      correction_appel: x => ({ seance_id: lire(appel, x.appel_id, "seance_id") }), observation_revision: x => ({ activite_id: lire(observation, x.observation_id, "activite_id") }), evenement_progression: x => ({ classe_id: lire(progression, x.progression_id, "classe_id"), partie_id: lire(progression, x.progression_id, "partie_id") })
    };
  }
  const LIENS_1 = {
    inscription: { eleve_id: "eleve", classe_id: "classe" }, partie: { chapitre_id: "chapitre" }, activite: { partie_id: "partie", seance_id: "seance" },
    seance: { classe_id: "classe" }, observation: { activite_id: "activite", inscription_id: "inscription" }, observation_revision: { observation_id: "observation" }
  };
  const LIENS = {
    ...LIENS_1, profil_enseignant: { annee_id: "annee_scolaire", periode_id: "periode" }, periode: { annee_id: "annee_scolaire" }, classe: { annee_id: "annee_scolaire", niveau_id: "niveau" },
    chapitre: { niveau_id: "niveau", matiere_id: "matiere" }, creneau: { annee_id: "annee_scolaire", classe_id: "classe", matiere_id: "matiere" },
    seance: { classe_id: "classe", matiere_id: "matiere", creneau_id: "creneau", partie_id: "partie" }, activite: { ...LIENS_1.activite, activite_modele_id: "activite_modele" },
    preparation: { partie_id: "partie" }, preparation_version: { preparation_id: "preparation" }, idee_generale: { preparation_version_id: "preparation_version" }, activite_modele: { preparation_version_id: "preparation_version" },
    progression_classe: { classe_id: "classe", partie_id: "partie" }, evenement_progression: { progression_id: "progression_classe", seance_id: "seance" },
    appel: { seance_id: "seance", inscription_id: "inscription" }, correction_appel: { appel_id: "appel" }
  };
  const LIENS_4 = { ...LIENS, observation_revision: { ...LIENS_1.observation_revision, annule_id: "observation_revision" } };
  const LIENS_5 = { ...LIENS_4, correction_appel: { appel_id: "appel", seance_id: "seance" }, observation_revision: { ...LIENS_4.observation_revision, activite_id: "activite" }, evenement_progression: { progression_id: "progression_classe", seance_id: "seance", classe_id: "classe", partie_id: "partie" }, argument: { idee_generale_id: "idee_generale" }, repere: { preparation_version_id: "preparation_version" }, document: { chapitre_id: "chapitre" }, document_version: { document_id: "document" }, decision_classe: { classe_id: "classe", partie_id: "partie" }, evenement_decision: { decision_id: "decision_classe", classe_id: "classe", partie_id: "partie" }, reglage_support: { partie_id: "partie" } };
  const UNIQUES_1 = [["inscription", "eleve_id", "classe_id"], ["inscription", "classe_id", "ordre"], ["partie", "chapitre_id", "ordre"], ["observation", "activite_id", "inscription_id"]];
  const UNIQUES = [...UNIQUES_1, ["annee_scolaire", "libelle"], ["periode", "annee_id", "ordre"], ["niveau", "code"], ["matiere", "code"], ["classe", "annee_id", "nom"], ["preparation", "partie_id"],
    ["preparation_version", "preparation_id", "numero_version"], ["idee_generale", "preparation_version_id", "ordre"], ["activite_modele", "preparation_version_id", "cle"], ["activite", "seance_id", "partie_id", "cle"],
    ["progression_classe", "classe_id", "partie_id"], ["evenement_progression", "progression_id", "rang"], ["appel", "seance_id", "inscription_id"], ["correction_appel", "appel_id", "rang"]];
  const UNIQUES_4 = [...UNIQUES, ["inscription", "classe_id", "numero"]];
  const UNIQUES_5 = [...UNIQUES_4, ["idee_generale", "preparation_version_id", "identite"], ["argument", "idee_generale_id", "identite"], ["repere", "preparation_version_id", "identite"], ["argument", "idee_generale_id", "ordre"], ["repere", "preparation_version_id", "ordre"], ["document_version", "document_id", "numero_version"], ["decision_classe", "classe_id", "partie_id"], ["evenement_decision", "decision_id", "rang"], ["reglage_support", "partie_id", "support"]];
  const selon = (schema, un, trois, quatre, cinq) => schema >= 5 ? cinq : schema >= 4 ? quatre : schema >= 3 ? trois : un;
  const NOMS = { classe: "une classe", niveau: "un niveau", matiere: "une matière", annee_scolaire: "une année", periode: "une période" };

  const champsDe = (n, schema) => n === "meta" ? { cle: v => /^migration_\d+$/.test(v), de: estEntier, vers: estEntier, date: estDate }
    : { ...COMMUNS, ...selon(schema, CHAMPS_1, CHAMPS, CHAMPS_4, CHAMPS_5)[n], ...(n === "observation" && schema >= 2 ? { origine: parmi("saisie") } : {}) };
  /* Mêmes champs, ni plus ni moins, chacun du bon type. Renvoie le premier écart. */
  function ecart(objet, regles) {
    if (!estObjet(objet)) return "objet attendu";
    for (const c of Object.keys(objet)) if (!Object.hasOwn(regles, c)) return "champ inattendu";
    for (const [c, regle] of Object.entries(regles)) { if (!Object.hasOwn(objet, c)) return "champ manquant : " + c; if (!regle(objet[c])) return "valeur invalide : " + c; }
    return null;
  }

  /* Relit l'historique d'une observation. Seules les lignes « observation » non retirées forment le parcours.
     Les changements antérieurs au schéma 4 sont de nature indéterminée : on n'en garde que le dernier résultat (base). */
  function parcours(o, lignes, schema = SCHEMA) {
    /* Chaque ligne doit d'abord respecter les règles du schéma 4, être rattachée à cette observation et n'apparaître qu'une fois. */
    const regles = champsDe("observation_revision", schema);
    if (ecart(o, champsDe("observation", schema)) || lignes.some(r => ecart(r, regles) || r.observation_id !== o.id || (schema >= 5 && r.activite_id !== o.activite_id)) || new Set(lignes.map(r => r.id)).size !== lignes.length) return { depart: null, base: null, anciennes: [], nouvelles: [], valides: [], erreur: true };
    const anciennes = lignes.filter(r => r.nature === "indeterminee").sort((a, b) => a.cree_le < b.cree_le ? -1 : 1), nouvelles = lignes.filter(r => r.nature !== "indeterminee").sort((a, b) => a.rang - b.rang);
    const solde = v => anciennes.filter(r => r.nouvelle_valeur === v).length - anciennes.filter(r => r.ancienne_valeur === v).length, valeurs = [null, ...RESULTATS];
    const depart = valeurs.find(b => valeurs.every(v => solde(v) === (v === b) - (v === null))), valides = []; let base = depart, etat = depart;
    let erreur = depart === undefined || lignes.length !== o.revision || anciennes.some(r => r.ancienne_valeur === r.nouvelle_valeur || r.rang !== null || r.annule_id !== null);
    nouvelles.forEach((r, k) => {
      if (r.rang !== anciennes.length + k + 1 || r.ancienne_valeur !== etat) erreur = true;
      if (r.nature === "observation") { if (r.nouvelle_valeur === null || r.annule_id !== null) erreur = true; valides.push(r); }
      else { if (etat === null) erreur = true; const retiree = valides.pop(); if (r.annule_id !== (retiree ? retiree.id : null)) erreur = true; if (!retiree) base = null; if (r.nouvelle_valeur !== (valides.length ? valides.at(-1).nouvelle_valeur : base)) erreur = true; }
      etat = r.nouvelle_valeur;
    });
    if (etat !== o.resultat) erreur = true;
    return { depart, base, anciennes, nouvelles, valides, erreur: !!erreur };
  }

  /* Règles communes : chaque ligne respecte le schéma, est rattachée au bon élément et n'apparaît qu'une fois ; les rangs se suivent. */
  function lignesSaines(table, element, tableLignes, lien, lignes, schema = SCHEMA) {
    const regles = champsDe(tableLignes, schema);
    if (ecart(element, champsDe(table, schema)) || lignes.some(r => ecart(r, regles) || r[lien] !== element.id) || new Set(lignes.map(r => r.id)).size !== lignes.length) return null;
    const l = [...lignes].sort((a, b) => a.rang - b.rang); return l.length === element.revision - 1 && l.every((r, k) => r.rang === k + 1) ? l : null;
  }
  /* Un état d'appel se suffit-il ? Durée seulement et toujours pour un retard ; heure et motif seulement pour un retard ; arrivée seulement pour un absent. */
  const retardCoherent = e => (e.statut === "retard") === (e.retard_min !== null) && (e.statut === "retard" || (e.heure_arrivee_connue === null && e.motif === null));
  const arriveeCoherente = e => !e.arrivee_constatee || e.statut === "absent";
  const etatCoherent = e => retardCoherent(e) && arriveeCoherente(e);
  /* La nature d'une correction doit correspondre au geste qui l'a produite. precedente : correction de rang inférieur, ou undefined. */
  function transitionCoherente(nature, avant, apres, precedente) {
    const sansRetard = pareil(apres, { ...ETAT_VIDE, statut: apres.statut });
    if (nature === "saisie") return apres.statut !== "retard" && sansRetard;
    if (nature === "arrivee") return avant.statut === "absent" && !avant.arrivee_constatee && pareil(apres, { ...avant, arrivee_constatee: true });
    if (nature === "regularisation") return ["absent", "retard"].includes(avant.statut) && (apres.statut === "retard" || (apres.statut === "absent" && sansRetard));
    return nature === "annulation" && !!precedente && pareil(apres, ordonner(precedente.avant));
  }
  /* Appel : la suite des corrections doit mener de « à vérifier » à l'état actuel, par des états et des transitions tous cohérents. */
  function historiqueAppel(a, lignes, schema = SCHEMA) {
    const l = lignesSaines("appel", a, "correction_appel", "appel_id", lignes, schema); if (!l || (schema >= 5 && l.some(c => c.seance_id !== a.seance_id))) return { lignes: [], erreur: true }; let etat = ETAT_VIDE;
    const suite = l.every((c, k) => { const avant = ordonner(c.avant), apres = ordonner(c.apres), ok = pareil(avant, etat) && !pareil(avant, apres) && etatCoherent(avant) && etatCoherent(apres) && transitionCoherente(c.nature, avant, apres, l[k - 1]); etat = apres; return ok; });
    return { lignes: l, erreur: !suite || !etatCoherent(etatDe(a)) || !pareil(etat, etatDe(a)) || a.statut_initial !== (l.length ? l[0].apres.statut : null) };
  }
  /* Progression : même principe. L'état de départ n'est connu que pour une progression commencée par une saisie.
     t : contenu avec seance, partie et chapitre. Chaque séance citée doit exister et concerner la même classe et la même matière. */
  const matiereDe = (t, partie_id) => { const p = t.partie.find(x => x.id === partie_id), c = p && t.chapitre.find(x => x.id === p.chapitre_id); return c ? c.matiere_id : null; };
  const seanceConcernee = (s, classe_id, matiere_id) => !!s && matiere_id !== null && s.classe_id === classe_id && s.matiere_id === matiere_id;
  function historiqueProgression(p, lignes, t, schema = SCHEMA) {
    const l = lignesSaines("progression_classe", p, "evenement_progression", "progression_id", lignes, schema); if (!l || (schema >= 5 && l.some(e => e.classe_id !== p.classe_id || e.partie_id !== p.partie_id))) return { lignes: [], erreur: true };
    const matiere_id = matiereDe(t, p.partie_id), suite = l.every((e, k) => e.statut_avant !== e.statut_apres && (k ? e.statut_avant === l[k - 1].statut_apres : p.origine === "initialisation" || e.statut_avant === "non_commence") && (e.seance_id === null || seanceConcernee(t.seance.find(s => s.id === e.seance_id), p.classe_id, matiere_id)));
    return { lignes: l, erreur: !suite || (l.length ? l.at(-1).statut_apres !== p.statut : p.origine === "saisie" && p.statut !== "non_commence") };
  }

  /* Décision « non retenue » : toute partie est retenue au départ ; chaque ligne inverse la décision précédente. */
  function historiqueDecision(d, lignes) {
    const l = lignesSaines("decision_classe", d, "evenement_decision", "decision_id", lignes); if (!l) return { lignes: [], erreur: true };
    return { lignes: l, erreur: !l.every((e, k) => e.classe_id === d.classe_id && e.partie_id === d.partie_id && e.retenue_avant === (k % 2 === 0) && e.retenue_apres === !e.retenue_avant) || d.retenue !== (l.length % 2 === 0) };
  }

  /* Contrôle d'un contenu. complet = toute la base ; sinon seules les tables chargées sont contrôlées. */
  function anomalies(t, schema, complet = true) {
    const pb = [], attendues = tablesDe(schema);
    if (!estObjet(t)) return ["Contenu absent"];
    for (const n of Object.keys(t)) if (!attendues.includes(n)) pb.push("Table inattendue"); else if (!Array.isArray(t[n])) pb.push("Table absente : " + n);
    if (complet) for (const n of attendues) if (!Object.hasOwn(t, n)) pb.push("Table absente : " + n);
    if (pb.length) return pb;
    const presentes = attendues.filter(n => Object.hasOwn(t, n));
    for (const n of presentes) { const regles = champsDe(n, schema); for (const l of t[n]) { const e = ecart(l, regles); if (e) pb.push(n + ", " + e); } }
    if (complet) for (const n of schema >= 3 ? ["annee_scolaire"] : TABLES_1.slice(1, 8)) if (!t[n].length) pb.push("Table vide : " + n);
    if (complet && schema >= 3 && t.profil_enseignant.length !== 1) pb.push("Un seul profil enseignant attendu");
    if (pb.length) return pb;
    const index = {}, tous = new Set();
    for (const n of presentes) { index[n] = new Map(); for (const l of t[n]) { const c = n === "meta" ? l.cle : l.id; if (tous.has(c)) pb.push("Identifiant en double : " + n); tous.add(c); index[n].set(c, l); } }
    for (const [n, liens] of Object.entries(selon(schema, LIENS_1, LIENS, LIENS_4, LIENS_5))) if (index[n]) for (const [champ, cible] of Object.entries(liens)) if (index[cible]) for (const l of t[n])
      if (l[champ] !== null && !index[cible].has(l[champ])) pb.push("Lien rompu : " + n + "." + champ);
    for (const m of t.meta || []) if (m.cle !== "migration_" + m.vers || m.de >= m.vers || m.vers > schema) pb.push("Migration incohérente");
    if (pb.length) return pb;
    for (const [n, ...champs] of selon(schema, UNIQUES_1, UNIQUES, UNIQUES_4, UNIQUES_5)) if (index[n]) {
      const vus = new Set(); for (const l of t[n]) { const c = champs.map(x => l[x]).join("|"); if (vus.has(c)) pb.push(NOMS[n] ? "Il existe déjà " + NOMS[n] + " avec ce nom" : "Doublon : " + n); vus.add(c); }
    }
    const lire = (n, i) => index[n] && index[n].get(i);
    if (schema >= 5) {
      if (index.document_version) for (const n of ["idee_generale", "argument", "repere"]) for (const l of t[n] || []) if (l.documents.some(d => !index.document_version.has(d))) pb.push("Lien rompu : " + n + ".documents");
      for (const n of ["chapitre", "partie", "document"]) { const c = (t[n] || []).map(l => l.cle_externe).filter(v => v !== null); if (new Set(c).size !== c.length) pb.push("Doublon : " + n); }
    }
    for (const o of t.observation || []) {
      const a = lire("activite", o.activite_id), s = a && lire("seance", a.seance_id), i = lire("inscription", o.inscription_id);
      if (s && i && s.classe_id !== i.classe_id) pb.push("Élève et séance de classes différentes");
    }
    if (complet) {
      /* L'historique doit mener de « non observé » au résultat actuel, avec une ligne par révision. */
      const h = new Map(t.observation.map(o => [o.id, []])); for (const r of t.observation_revision) h.get(r.observation_id).push(r);
      for (const o of t.observation) {
        if (schema >= 4) { if (parcours(o, h.get(o.id), schema).erreur) pb.push("Historique incohérent avec le résultat"); continue; }
        const l = h.get(o.id), solde = v => l.filter(r => r.nouvelle_valeur === v).length - l.filter(r => r.ancienne_valeur === v).length;
        if (l.length !== o.revision || l.some(r => r.ancienne_valeur === r.nouvelle_valeur) || [null, ...RESULTATS].some(v => solde(v) !== (v === o.resultat) - (v === null))) pb.push("Historique incohérent avec le résultat");
      }
    }
    if (schema >= 3) {
      for (const n of ["annee_scolaire", "periode"]) for (const l of t[n] || []) if (l.debut && l.fin && l.debut > l.fin) pb.push("La date de fin précède la date de début");
      for (const c of t.creneau || []) if (c.debut >= c.fin) pb.push("L'heure de fin doit suivre l'heure de début");
      for (const i of t.inscription || []) if (i.date_entree && i.date_sortie && i.date_sortie < i.date_entree) pb.push("La sortie précède l'entrée de l'élève");
      for (const s of t.seance || []) if ((s.statut === "cloturee") !== (s.cloturee_le !== null)) pb.push("Clôture incohérente");
      for (const p of t.profil_enseignant || []) { const q = p.periode_id && lire("periode", p.periode_id); if (q && q.annee_id !== p.annee_id) pb.push("Période d'une autre année"); }
      for (const a of t.appel || []) {
        const s = lire("seance", a.seance_id), i = lire("inscription", a.inscription_id);
        if (s && i && s.classe_id !== i.classe_id) pb.push("Appel d'un élève d'une autre classe");
        if (!retardCoherent(a)) pb.push("Retard incohérent");
        if (!arriveeCoherente(a)) pb.push("Arrivée incohérente");
      }
      for (const m of t.activite_modele || []) if (m.cle.split(":")[0] !== (m.type === "idee_generale" ? "idee" : m.type)) pb.push("Activité incohérente");
      for (const a of t.activite || []) {
        const m = lire("activite_modele", a.activite_modele_id), v = m && lire("preparation_version", m.preparation_version_id), p = v && lire("preparation", v.preparation_id);
        if (m && (m.cle !== a.cle || m.type !== a.type)) pb.push("Activité et préparation différentes"); if (p && p.partie_id !== a.partie_id) pb.push("Activité rattachée à une autre partie");
      }
      if (complet) {
        const appels = new Set(t.appel.map(a => a.seance_id + a.inscription_id)), ca = new Map(t.appel.map(a => [a.id, []])), ep = new Map(t.progression_classe.map(p => [p.id, []]));
        for (const o of t.observation) if (!appels.has(lire("activite", o.activite_id).seance_id + o.inscription_id)) pb.push("Observation sans élève dans l'appel");
        for (const c of t.correction_appel) ca.get(c.appel_id).push(c); for (const e of t.evenement_progression) ep.get(e.progression_id).push(e);
        for (const a of t.appel) if (historiqueAppel(a, ca.get(a.id), schema).erreur) pb.push("Historique d'appel incohérent");
        for (const p of t.progression_classe) if (historiqueProgression(p, ep.get(p.id), t, schema).erreur) pb.push("Historique de progression incohérent");
        if (schema >= 5) { const ed = new Map(t.decision_classe.map(d => [d.id, []])); for (const e of t.evenement_decision) ed.get(e.decision_id).push(e); for (const d of t.decision_classe) if (historiqueDecision(d, ed.get(d.id)).erreur) pb.push("Historique de décision incohérent"); }
        if (schema >= 5) for (const d of t.document) if (!t.document_version.some(v => v.document_id === d.id)) pb.push("Document sans version");
        for (const p of t.partie) if (!t.preparation.some(x => x.partie_id === p.id)) pb.push("Partie sans préparation");
        for (const p of t.preparation) if (!t.preparation_version.some(v => v.preparation_id === p.id)) pb.push("Préparation sans version");
      }
    }
    return pb;
  }
  const ligneValide = (table, ligne) => !ecart(ligne, champsDe(table, SCHEMA));
  const ordonner = e => Object.fromEntries(Object.keys(ETAT).map(c => [c, e[c]])), etatDe = ordonner;
  const ETAT_VIDE = { statut: "a_verifier", retard_min: null, heure_arrivee_connue: null, motif: null, arrivee_constatee: false };

  /* Erreur portant un code technique court, seul repris dans le journal. */
  const erreurCodee = (code, texte) => Object.assign(new Error(texte), { code_technique: code });
  const refuserHistorique = () => { throw erreurCodee("historique_incoherent", "L'historique de cet élève est incohérent : rien n'a été modifié. Ouvrir Paramètres, puis Assistance et diagnostic."); };
  /* Référence de ce qu'un formulaire affichait. Donnée au moment d'enregistrer, elle empêche d'écraser une modification faite entre-temps. */
  const referenceDe = (...lignes) => lignes.map(l => l.id + ":" + l.revision).join("|");
  function verifierReference(depuis, ...lignes) { if (depuis !== undefined && depuis !== null && depuis !== referenceDe(...lignes)) throw new Error("Ces données ont été modifiées depuis l'ouverture du formulaire. Votre saisie est conservée : comparer, puis enregistrer de nouveau."); }
  const RENVOI = " Ouvrir Paramètres, puis Assistance et diagnostic.";
  /* Champs qu'aucune règle ne peut changer après la création. Changer la classe d'une inscription libérerait son numéro. */
  const IMMUABLES = ["id", "cree_le"], IMMUABLES_INSCRIPTION = [...IMMUABLES, "numero", "classe_id", "eleve_id"];
  function proteger(n, l, v) { for (const c of n === "inscription" ? IMMUABLES_INSCRIPTION : IMMUABLES) if (Object.hasOwn(v, c) && v[c] !== l[c]) throw new Error(c === "numero" ? "Le numéro interne d'un élève ne peut pas être modifié." : "Cette information ne peut pas être modifiée."); }
  /* Second contrôle, juste avant l'écriture : les inscriptions existantes sont intactes, les nouvelles ont un numéro jamais utilisé. */
  const releverNumeros = t => new Map(t.inscription.map(i => [i.id, [i.classe_id, i.eleve_id, i.numero]]));
  function verifierNumeros(avant, t) {
    const apres = new Map(t.inscription.map(i => [i.id, i])), maxi = {}; for (const [c, , n] of avant.values()) maxi[c] = Math.max(maxi[c] || 0, n);
    for (const [i, [c, e, n]] of avant) { const x = apres.get(i); if (!x || x.classe_id !== c || x.eleve_id !== e || x.numero !== n) throw new Error("Le numéro interne d'un élève ne peut pas être modifié."); }
    for (const x of t.inscription) if (!avant.has(x.id) && !(x.numero > (maxi[x.classe_id] || 0))) throw new Error("Ce numéro interne a déjà été attribué.");
  }

  /* ---------- Lot de modifications : rien n'est écrit tant que tout n'est pas valide ---------- */
  class Lot {
    constructor(t) { this.t = t; this.changes = new Map(); this.retires = []; }
    lire(n, i) { const l = this.t[n].find(x => x.id === i); if (!l) throw new Error("Élément introuvable."); return l; }
    ajouter(n, o) {
      /* Le numéro d'une inscription est toujours attribué ici, jamais choisi. */
      if (n === "inscription") { if (Object.hasOwn(o, "numero")) throw new Error("Le numéro interne est attribué par l'application."); o = { ...o, numero: numeroSuivant(this.t, o.classe_id) }; }
      const l = base(o); this.t[n].push(l); this.changes.set(l.id, [n, l]); return l; }
    modifier(n, i, v) {
      const l = this.lire(n, i); proteger(n, l, v); if (Object.keys(v).every(c => pareil(l[c], v[c]))) return false;
      Object.assign(l, v, { revision: l.revision + 1, modifie_le: maintenant() }); this.changes.set(i, [n, l]); return true;
    }
    /* Compte une révision même si la valeur est identique : une nouvelle observation peut donner le même résultat. */
    reviser(n, i, v) { const l = this.lire(n, i); proteger(n, l, v); Object.assign(l, v, { revision: l.revision + 1, modifie_le: maintenant() }); this.changes.set(i, [n, l]); return l.revision; }
    retirer(n, i) { if (n === "inscription") throw new Error("Une inscription ne peut pas être supprimée."); this.t[n] = this.t[n].filter(x => x.id !== i); this.changes.delete(i); this.retires.push([n, i]); }
  }
  const suivant = l => l.reduce((m, x) => Math.max(m, x.ordre), 0) + 1;
  /* Numéro interne fixe. Aucune inscription n'est jamais supprimée : un numéro n'est donc jamais réattribué. */
  const numeroSuivant = (t, classe_id) => t.inscription.reduce((m, x) => x.classe_id === classe_id ? Math.max(m, x.numero) : m, 0) + 1;
  const vivants = l => l.filter(x => !x.archive_le);
  const inscrits = (t, classe_id, jour) => t.inscription.filter(i => i.classe_id === classe_id && i.statut === "active" && !i.archive_le && (!i.date_entree || i.date_entree <= jour) && (!i.date_sortie || i.date_sortie >= jour)).sort((a, b) => a.ordre - b.ordre);
  const parties = (t, chapitre_id) => vivants(t.partie).filter(p => p.chapitre_id === chapitre_id).sort((a, b) => a.ordre - b.ordre);
  const chapitres = (t, niveau_id, matiere_id) => vivants(t.chapitre).filter(c => c.niveau_id === niveau_id && c.matiere_id === matiere_id).sort((a, b) => a.ordre - b.ordre);
  function versionCourante(t, partie_id) { const p = t.preparation.find(x => x.partie_id === partie_id); return t.preparation_version.filter(v => v.preparation_id === p.id).sort((a, b) => b.numero_version - a.numero_version)[0]; }
  const modeles = (t, version_id) => t.activite_modele.filter(m => m.preparation_version_id === version_id).sort((a, b) => a.ordre - b.ordre);
  const idees = (t, version_id) => t.idee_generale.filter(i => i.preparation_version_id === version_id).sort((a, b) => a.ordre - b.ordre);
  /* Absent à l'appel mais arrivée constatée ou travail observé : à compléter en fin de séance. */
  const aRegulariser = (appel, observe) => appel.statut === "absent" && (appel.arrivee_constatee || observe);
  const statutProgression = (t, classe_id, partie_id) => (t.progression_classe.find(p => p.classe_id === classe_id && p.partie_id === partie_id) || { statut: "non_commence" }).statut;

  const argumentsDe = (t, idee_id) => t.argument.filter(a => a.idee_generale_id === idee_id).sort((a, b) => a.ordre - b.ordre), reperesDe = (t, version_id) => t.repere.filter(r => r.preparation_version_id === version_id).sort((a, b) => a.ordre - b.ordre);
  /* Contenu pédagogique d'une version, sans identifiants : sert à l'affichage, à la comparaison et à la copie. t : contenu avec argument et repere. */
  const CHAMPS_ARGUMENT = ["identite", "phrase", "mots_cles", "mot_liaison", "documents"], CHAMPS_REPERE = ["identite", "type", "libelle", "quand", "explication", "mots_cles", "documents"], prendre = (o, champs) => Object.fromEntries(champs.map(c => [c, o[c]]));
  function contenuPreparation(t, v) {
    return { champs: prendre(v, RUBRIQUES), mots_cles: prendre(v.mots_cles, RUBRIQUES), idees: idees(t, v.id).map(i => ({ identite: i.identite, phrase: i.phrase_complete, mots_cles: i.mots_cles, mot_liaison: i.mot_liaison, documents: i.documents, arguments: argumentsDe(t, i.id).map(a => prendre(a, CHAMPS_ARGUMENT)) })), reperes: reperesDe(t, v.id).map(r => prendre(r, CHAMPS_REPERE)) };
  }
  /* Met un contenu saisi en forme : mots-clés en texte ou en liste, argument et repère entièrement vides écartés. Le reste est jugé par les règles du schéma. */
  function normaliserPreparation(c) {
    const mots = v => Array.isArray(v) ? v : motsCles(v || ""), txt = v => v || "", docs = v => v || [], vide = o => Object.entries(o).every(([k, v]) => k === "type" || k === "identite" || !v.length);
    const arg = a => ({ identite: a.identite || id(), phrase: txt(a.phrase), mots_cles: mots(a.mots_cles), mot_liaison: txt(a.mot_liaison), documents: docs(a.documents) }), m = c.mots_cles || {};
    const reperes = (c.reperes || []).map(r => ({ identite: r.identite || id(), type: r.type, libelle: txt(r.libelle), quand: txt(r.quand), explication: txt(r.explication), mots_cles: mots(r.mots_cles), documents: docs(r.documents) })).filter(r => !vide(r));
    if (reperes.some(r => !r.libelle)) throw new Error("Un repère n'a pas de nom : le compléter ou le retirer.");
    return { champs: Object.fromEntries(RUBRIQUES.map(k => [k, txt(c.champs[k])])), mots_cles: Object.fromEntries(RUBRIQUES.map(k => [k, mots(m[k])])), idees: c.idees.map(i => ({ ...arg(i), arguments: (i.arguments || []).map(arg).filter(a => !vide(a)) })), reperes };
  }
  /* Rubriques encore vides, pour l'indiquer sans jamais bloquer. Le pourquoi, les mots-clés, la conclusion et les repères sont facultatifs. */
  function manques(t, v) {
    const n = { intro_quoi: "Quoi", intro_quand: "Quand", intro_qui: "Qui", intro_ou: "Où", problematique: "Problématique" }, l = idees(t, v.id);
    return [...Object.keys(n).filter(c => !v[c]).map(c => n[c]), ...(l.length ? l.filter(i => !i.phrase_complete).map(i => "Idée " + i.ordre) : ["Idées générales"])];
  }
  /* Une activité observable par élément à rédiger : arguments d'une idée et conclusion seulement s'ils sont préparés. */
  function poserModeles(l, version_id, liste, conclusion) {
    const voulus = [["introduction", "introduction", "Introduction"], ["problematique", "problematique", "Problématique"], ...liste.flatMap((x, i) => [["idee:" + (i + 1), "idee_generale", "Idée générale " + (i + 1)], ...(x.arguments.length ? [["arguments:" + (i + 1), "arguments", "Arguments de l'idée " + (i + 1)]] : [])]), ...(conclusion ? [["conclusion", "conclusion", "Conclusion"]] : [])];
    const ex = modeles(l.t, version_id); for (const m of ex) if (!voulus.some(v => v[0] === m.cle)) l.retirer("activite_modele", m.id);
    voulus.forEach(([cle, type, titre], i) => { const m = ex.find(x => x.cle === cle); if (m) l.modifier("activite_modele", m.id, { ordre: i + 1 }); else l.ajouter("activite_modele", { preparation_version_id: version_id, cle, type, titre, ordre: i + 1 }); });
  }
  /* Écrit les idées, arguments et repères d'une version neuve ou jamais utilisée en séance. */
  /* La correspondance se fait par identité, jamais par position : déplacer un argument ne change ni ses mots-clés, ni ses documents. */
  function poserListe(l, table, lien, parent, voulus) {
    const ex = new Map((l.t[table] || []).filter(x => x[lien] === parent).map(x => [x.identite, x])), gardes = new Set(voulus.map(v => v.identite)); for (const x of ex.values()) if (!gardes.has(x.identite)) l.retirer(table, x.id);
    return voulus.map((v, k) => { const x = ex.get(v.identite); if (x) { l.modifier(table, x.id, { ...v, ordre: k + 1 }); return x; } return l.ajouter(table, { [lien]: parent, ordre: k + 1, ...v }); });
  }
  function poserContenu(l, v, c) {
    const gardes = new Set(c.idees.map(i => i.identite)); for (const i of idees(l.t, v.id)) if (!gardes.has(i.identite)) for (const a of l.t.argument ? argumentsDe(l.t, i.id) : []) l.retirer("argument", a.id);
    const li = poserListe(l, "idee_generale", "preparation_version_id", v.id, c.idees.map(i => ({ identite: i.identite, phrase_complete: i.phrase, mots_cles: i.mots_cles, mot_liaison: i.mot_liaison, documents: i.documents })));
    if (l.t.argument) li.forEach((i, k) => poserListe(l, "argument", "idee_generale_id", i.id, c.idees[k].arguments)); if (l.t.repere) poserListe(l, "repere", "preparation_version_id", v.id, c.reperes);
    poserModeles(l, v.id, c.idees, c.champs.conclusion);
  }
  /* Une version est utilisée dès qu'une activité de séance s'y rattache. t : contenu avec les activités concernées. */
  const versionUtilisee = (t, version_id) => { const ids = new Set(modeles(t, version_id).map(m => m.id)); return t.activite.some(a => ids.has(a.activite_modele_id)); };
  const CHAMPS_DOCUMENT = Object.keys(CHAMPS_5.document_version).filter(c => !["document_id", "numero_version"].includes(c));
  const versionsDocument = (t, document_id) => t.document_version.filter(v => v.document_id === document_id).sort((a, b) => b.numero_version - a.numero_version), versionDocument = (t, document_id) => versionsDocument(t, document_id)[0];
  /* Idées, arguments et repères qui citent une version de document, avec la version de préparation où ils se trouvent. */
  function citations(t, i) {
    const idee = new Map(t.idee_generale.map(x => [x.id, x.preparation_version_id])), c = (table, de) => t[table].filter(x => x.documents.includes(i)).map(ligne => ({ table, ligne, version_id: de(ligne) }));
    return [...c("idee_generale", x => x.preparation_version_id), ...c("argument", x => idee.get(x.idee_generale_id)), ...c("repere", x => x.preparation_version_id)];
  }
  /* Ce qui est préparé, compté à partir du contenu. t : contenu avec argument et repere. Rien n'est jugé suffisant : ce sont des quantités. */
  function etatPreparation(t, v) {
    const c = contenuPreparation(t, v), args = c.idees.flatMap(i => i.arguments), tout = [...c.idees, ...args, ...c.reperes], m = manques(t, v);
    return { structure: !m.length, manques: m, idees: c.idees.length, argumentees: c.idees.filter(i => i.arguments.length).length, arguments: args.length, mots: new Set([...Object.values(c.mots_cles).flat(), ...tout.flatMap(x => x.mots_cles)]).size, reperes: c.reperes.length, documents: new Set(tout.flatMap(x => x.documents)).size, conclusion: !!c.champs.conclusion };
  }
  function poserVersion(l, preparation_id, numero_version, c, titre) {
    const v = l.ajouter("preparation_version", { preparation_id, numero_version, titre, ...c.champs, mots_cles: c.mots_cles, developpement: null, provenance: null }); poserContenu(l, v, c); return v;
  }
  function poserPartie(l, chapitre_id, titre, champs = {}, phrases = ["", "", ""]) {
    const p = l.ajouter("partie", { chapitre_id, titre, cle_externe: null, ordre: suivant(l.t.partie.filter(x => x.chapitre_id === chapitre_id)) });
    poserVersion(l, l.ajouter("preparation", { partie_id: p.id }).id, 1, normaliserPreparation({ champs, idees: phrases.map(phrase => ({ phrase })) }), titre); return p;
  }
  function seanceOuverte(l, i) { const s = l.lire("seance", i); if (s.statut !== "en_cours") throw new Error("Séance clôturée : la rouvrir pour la modifier."); return s; }
  function changerAppel(l, a, etat, nature) {
    const avant = etatDe(a), apres = ordonner({ ...avant, ...etat }); if (pareil(avant, apres)) return false;
    l.ajouter("correction_appel", { appel_id: a.id, seance_id: a.seance_id, rang: a.revision, nature, avant, apres });
    return l.modifier("appel", a.id, { ...apres, ...(a.revision === 1 ? { statut_initial: apres.statut } : {}) });
  }
  const SANS_RETARD = { retard_min: null, heure_arrivee_connue: null, motif: null, arrivee_constatee: false };
  const appelDe = (l, seance_id, inscription_id) => { const a = l.t.appel.find(x => x.seance_id === seance_id && x.inscription_id === inscription_id); if (!a) throw new Error("Élève absent de la liste d'appel."); return a; };
  /* Une ligne n'est rattachée que si son inscription existe et appartient à la classe de la séance. t : contenu avec inscription et seance. */
  const rattacheeALaClasse = (t, inscription_id, seance_id) => { const s = t.seance.find(x => x.id === seance_id); return !!s && t.inscription.some(i => i.id === inscription_id && i.classe_id === s.classe_id); };
  /* Une ligne d'appel sûre est rattachée et son historique est cohérent. Même règle pour les gestes et pour l'affichage. */
  const appelSur = (t, a) => rattacheeALaClasse(t, a.inscription_id, a.seance_id) && !historiqueAppel(a, t.correction_appel.filter(c => c.appel_id === a.id)).erreur;
  /* À utiliser avant toute modification de l'appel. */
  const appelEnErreur = (l, a) => !appelSur(l.t, a);
  /* Progression d'une partie dans une classe. erreur : historique incohérent, ou ligne non rattachable qui pourrait être celle-ci.
     t : contenu avec classe, partie, chapitre, progression_classe, evenement_progression et les séances citées. */
  function progressionDe(t, classe_id, partie_id) {
    const connue = x => t.classe.some(c => c.id === x.classe_id), situee = x => t.partie.some(y => y.id === x.partie_id), peutEtre = x => (x.classe_id === classe_id || !connue(x)) && (x.partie_id === partie_id || !situee(x));
    /* Un changement dont la progression a disparu rend cette partie incohérente dans cette classe : elle n'est jamais recommencée en silence. */
    const ids = new Set(t.progression_classe.map(x => x.id)), orphelin = t.evenement_progression.some(e => !ids.has(e.progression_id) && peutEtre(e));
    const p = t.progression_classe.find(x => x.classe_id === classe_id && x.partie_id === partie_id); if (p) return { p, erreur: orphelin || historiqueProgression(p, t.evenement_progression.filter(e => e.progression_id === p.id), t).erreur };
    return { p: undefined, erreur: orphelin || t.progression_classe.some(x => !(connue(x) && situee(x)) && peutEtre(x)) };
  }
  /* Traces d'un élève dont la ligne d'appel a disparu : corrections sans ligne, ou observation sans ligne. L'élève n'est connu avec certitude que par l'observation ; aucune ligne n'est recréée. */
  const appelPerdu = (t, seance_id) => { const l = t.appel.filter(a => a.seance_id === seance_id), ids = new Set(l.map(a => a.id)), eleves = new Set(l.map(a => a.inscription_id)), actes = new Set(t.activite.filter(a => a.seance_id === seance_id).map(a => a.id)); return t.correction_appel.some(c => c.seance_id === seance_id && !ids.has(c.appel_id)) || t.observation.some(o => actes.has(o.activite_id) && !eleves.has(o.inscription_id)); };
  /* Historique d'une activité dont l'observation a disparu. L'élève n'est pas identifiable : seuls ceux qui n'ont pas d'observation ici sont concernés. */
  const observationPerdue = (t, activite_id, lignes) => { const ids = new Set(t.observation.map(o => o.id)); return lignes.some(r => r.activite_id === activite_id && !ids.has(r.observation_id)); };
  /* Partie retenue ou non dans une classe. L'absence de décision vaut « retenue ». Une décision incohérente n'est ni appliquée ni modifiable. t : contenu avec classe, partie, decision_classe et evenement_decision.
     Un événement dont la décision a disparu rend la partie concernée incohérente. S'il ne permet plus de savoir quelle partie, il concerne toutes celles qui pourraient l'être. */
  function decisionDe(t, classe_id, partie_id) {
    const connue = x => t.classe.some(c => c.id === x.classe_id), situee = x => t.partie.some(y => y.id === x.partie_id), peutEtre = x => (x.classe_id === classe_id || !connue(x)) && (x.partie_id === partie_id || !situee(x));
    const d = t.decision_classe.find(x => x.classe_id === classe_id && x.partie_id === partie_id), ids = new Set(t.decision_classe.map(x => x.id)), orphelin = t.evenement_decision.some(e => !ids.has(e.decision_id) && peutEtre(e));
    if (d) { const h = historiqueDecision(d, t.evenement_decision.filter(e => e.decision_id === d.id)), erreur = h.erreur || orphelin; return { d, erreur, retenue: erreur || d.retenue, lignes: h.lignes }; }
    return { d: undefined, retenue: true, lignes: [], erreur: orphelin || t.decision_classe.some(x => !(connue(x) && situee(x)) && peutEtre(x)) };
  }
  const refuserDecision = () => { throw erreurCodee("historique_decision_incoherent", "La décision « non retenue » de cette partie est incohérente : rien n'a été modifié." + RENVOI); };
  const appelModifiable = (l, seance_id, inscription_id) => { const a = appelDe(l, seance_id, inscription_id); if (appelEnErreur(l, a)) throw erreurCodee("historique_appel_incoherent", "L'historique d'appel de cet élève est incohérent : rien n'a été modifié." + RENVOI); return a; };

  const CONFIGURABLES = ["profil_enseignant", "annee_scolaire", "periode", "niveau", "matiere", "classe", "creneau", "chapitre", "eleve", "inscription"];
  const observationDe = (t, seance_id, partie_id, cle, inscription_id) => { const a = t.activite.find(x => x.seance_id === seance_id && x.partie_id === partie_id && x.cle === cle); return { a, o: a && t.observation.find(x => x.activite_id === a.id && x.inscription_id === inscription_id) }; };

  /* ---------- Gestes ---------- */
  const gestes = {
    ouvrirSeance(l, { classe_id, matiere_id, creneau_id = null, jour, confirme = false }, { seancesPerdues = [] } = {}) {
      const c = creneau_id && l.lire("creneau", creneau_id), classe = l.lire("classe", classe_id); if (classe.archive_le) throw new Error("Classe archivée.");
      const existe = l.t.seance.find(s => s.date_locale === jour && (creneau_id ? s.creneau_id === creneau_id : !s.creneau_id && s.classe_id === classe_id && s.matiere_id === matiere_id && s.statut === "en_cours"));
      if (existe) return existe.id;
      /* Un appel dont la séance a disparu : la classe est connue, pas la date. La nouvelle séance n'est jamais ouverte sans décision explicite. */
      if (!confirme && seancesPerdues.some(c => c === null || c === classe_id)) throw erreurCodee("seance_disparue", "Une séance a disparu, mais il en reste l'appel. Aucune nouvelle séance n'a été ouverte." + RENVOI + " Pour ouvrir quand même une nouvelle séance, sans rien effacer, recommencer.");
      /* Contexte proposé : première partie en cours ou à reprendre de la classe, sinon la première. Une partie non retenue n'est jamais proposée. Une progression incohérente n'est pas utilisée. */
      const possibles = chapitres(l.t, classe.niveau_id, matiere_id).flatMap(x => parties(l.t, x.id)).filter(x => decisionDe(l.t, classe_id, x.id).retenue), p = possibles.find(x => { const e = progressionDe(l.t, classe_id, x.id); return !e.erreur && !!e.p && ["en_cours", "a_reprendre"].includes(e.p.statut); }) || possibles[0];
      const s = l.ajouter("seance", { classe_id, matiere_id, creneau_id, date_locale: jour, debut_prevu: c ? c.debut : null, fin_prevue: c ? c.fin : null, ouverte_le: maintenant(), cloturee_le: null, statut: "en_cours", partie_id: p ? p.id : null, cle_activite: "introduction" });
      gestes.completerAppel(l, { seance_id: s.id }); return s.id;
    },
    /* La liste d'appel est figée dans la séance ; seuls de nouveaux inscrits peuvent s'y ajouter. */
    completerAppel(l, { seance_id }) {
      const s = seanceOuverte(l, seance_id);
      /* Une ligne d'appel qu'on ne peut rattacher à aucun élève de la classe : impossible de savoir qui manque à la liste. */
      if (l.t.appel.some(a => a.seance_id === s.id && !rattacheeALaClasse(l.t, a.inscription_id, s.id))) throw erreurCodee("historique_appel_incoherent", "Une ligne de cet appel n'est rattachée à aucun élève de la classe : la liste n'a pas été complétée." + RENVOI);
      if (appelPerdu(l.t, s.id)) throw erreurCodee("historique_appel_incoherent", "Des traces d'un appel dont la ligne a disparu existent dans cette séance : la liste n'a pas été complétée, pour ne pas recréer cet élève à tort." + RENVOI);
      const deja = new Set(l.t.appel.filter(a => a.seance_id === s.id).map(a => a.inscription_id));
      const n = inscrits(l.t, s.classe_id, s.date_locale).filter(i => !deja.has(i.id)); for (const i of n) l.ajouter("appel", { seance_id: s.id, inscription_id: i.id, statut_initial: null, ...ETAT_VIDE }); return n.length;
    },
    pointer(l, { seance_id, inscription_id, statut }) { seanceOuverte(l, seance_id); if (!["present", "absent", "a_verifier"].includes(statut)) throw new Error("Statut d'appel inconnu."); return changerAppel(l, appelModifiable(l, seance_id, inscription_id), { statut, ...SANS_RETARD }, "saisie"); },
    /* Tous les élèves concernés sont contrôlés avant la première modification : tout ou rien. */
    tousPresents(l, { seance_id }) {
      seanceOuverte(l, seance_id); const concernes = l.t.appel.filter(a => a.seance_id === seance_id && a.statut === "a_verifier");
      if (concernes.some(a => appelEnErreur(l, a))) throw erreurCodee("historique_appel_incoherent", "L'appel d'un élève à vérifier est incohérent : aucun élève n'a été marqué présent. Les autres élèves peuvent être notés un par un." + RENVOI);
      return concernes.filter(a => changerAppel(l, a, { statut: "present" }, "saisie")).length;
    },
    constaterArrivee(l, { seance_id, inscription_id }) { seanceOuverte(l, seance_id); const a = appelModifiable(l, seance_id, inscription_id); if (a.statut !== "absent") throw new Error("Cet élève n'est pas noté absent."); return changerAppel(l, a, { arrivee_constatee: true }, "arrivee"); },
    /* minutes = null : absence confirmée. L'heure d'arrivée n'est jamais déduite. */
    regulariser(l, { seance_id, inscription_id, minutes, heure = null, motif = null, depuis }) {
      seanceOuverte(l, seance_id); const a = appelModifiable(l, seance_id, inscription_id); verifierReference(depuis, a);
      if (!["absent", "retard"].includes(a.statut)) throw new Error("Cet élève n'est noté ni absent ni en retard.");
      if (minutes === null) return changerAppel(l, a, { statut: "absent", ...SANS_RETARD }, "regularisation");
      if (!estMinutes(minutes)) throw new Error("Durée attendue : de 1 à 240 minutes."); if (heure !== null && !estHeure(heure)) throw new Error("Heure d'arrivée invalide.");
      return changerAppel(l, a, { statut: "retard", retard_min: minutes, heure_arrivee_connue: heure, motif, arrivee_constatee: false }, "regularisation");
    },
    annulerAppel(l, { seance_id, inscription_id }) {
      seanceOuverte(l, seance_id); const a = appelModifiable(l, seance_id, inscription_id), d = l.t.correction_appel.filter(c => c.appel_id === a.id).sort((x, y) => y.rang - x.rang)[0];
      if (!d) throw new Error("Aucune modification à annuler."); return changerAppel(l, a, d.avant, "annulation");
    },
    /* Autre valeur : nouvelle observation. Même valeur : ignorée, sauf demande explicite (nouvelle).
       depuis = révision affichée au moment de l'appui : un double appui ne compte qu'une fois. Renvoie la révision écrite. */
    observer(l, { seance_id, partie_id, cle, inscription_id, resultat, nouvelle = false, depuis = null }, { activitesPerdues = [] } = {}) {
      if (!RESULTATS.includes(resultat)) throw new Error("Résultat inconnu."); seanceOuverte(l, seance_id);
      /* Une partie non retenue garde ses observations, mais n'en reçoit pas de nouvelle sans réintégration. Retirer ou annuler reste possible. */
      const dec = decisionDe(l.t, l.lire("seance", seance_id).classe_id, partie_id); if (dec.erreur) refuserDecision(); if (!dec.retenue) throw new Error("Partie non retenue pour cette classe : la réintégrer d'abord pour ajouter une observation.");
      /* L'observation dépend de l'appel de cet élève : il est contrôlé, même s'il n'est pas modifié. */
      const p = appelModifiable(l, seance_id, inscription_id); let { a, o } = observationDe(l.t, seance_id, partie_id, cle, inscription_id);
      if (o && parcours(o, l.t.observation_revision.filter(r => r.observation_id === o.id)).erreur) refuserHistorique();
      /* Une observation de cette activité qu'on ne peut rattacher à aucun élève pourrait être la sienne : ne pas en créer une seconde. */
      if (a && !o && l.t.observation.some(x => x.activite_id === a.id && !rattacheeALaClasse(l.t, x.inscription_id, seance_id))) refuserHistorique();
      if (a && !o && observationPerdue(l.t, a.id, l.t.observation_revision)) refuserHistorique();
      if (nouvelle ? (o ? o.revision : 0) !== depuis : o && o.resultat === resultat) return false;
      if (p.statut === "absent" && !p.arrivee_constatee) throw new Error("Élève absent : toucher d'abord « Arrivé ».");
      /* Observations d'une activité disparue : elle pourrait être celle-ci. Le blocage se limite à la classe de ces observations ; sans classe connue, il concerne toutes les classes. */
      if (!a && activitesPerdues.some(c => c === null || c === l.lire("seance", seance_id).classe_id)) throw erreurCodee("historique_incoherent", "Des observations de cette classe ont perdu leur activité : aucune nouvelle activité n'a été créée. Les activités déjà commencées restent utilisables." + RENVOI);
      if (!a) { const m = modeles(l.t, versionCourante(l.t, partie_id).id).find(x => x.cle === cle); if (!m) throw new Error("Activité introuvable."); a = l.ajouter("activite", { partie_id, seance_id, activite_modele_id: m.id, cle, type: m.type, titre: m.titre, ordre: m.ordre }); }
      const avant = o ? o.resultat : null; if (o) l.reviser("observation", o.id, { resultat }); else o = l.ajouter("observation", { activite_id: a.id, inscription_id, resultat, observe_le: maintenant(), origine: "saisie" });
      l.ajouter("observation_revision", { observation_id: o.id, activite_id: o.activite_id, ancienne_valeur: avant, nouvelle_valeur: resultat, nature: "observation", rang: o.revision, annule_id: null }); return o.revision;
    },
    /* Retire la dernière observation valide et rend la précédente. Rien n'est effacé : une ligne « retrait » ou « annulation » s'ajoute. */
    retirerObservation(l, { seance_id, partie_id, cle, inscription_id, nature, depuis }) {
      if (!["retrait", "annulation"].includes(nature)) throw new Error("Nature inconnue."); seanceOuverte(l, seance_id); appelModifiable(l, seance_id, inscription_id);
      const { o } = observationDe(l.t, seance_id, partie_id, cle, inscription_id); if (!o) return false;
      const h = parcours(o, l.t.observation_revision.filter(r => r.observation_id === o.id)); if (h.erreur) refuserHistorique(); if (o.revision !== depuis || o.resultat === null) return false;
      const cible = h.valides.at(-1), avant = o.resultat, resultat = !cible ? null : h.valides.length > 1 ? h.valides.at(-2).nouvelle_valeur : h.base;
      l.reviser("observation", o.id, { resultat }); l.ajouter("observation_revision", { observation_id: o.id, activite_id: o.activite_id, ancienne_valeur: avant, nouvelle_valeur: resultat, nature, rang: o.revision, annule_id: cible ? cible.id : null }); return { resultat };
    },
    contexte(l, { seance_id, partie_id, cle }) { l.lire("partie", partie_id); return l.modifier("seance", seance_id, { partie_id, cle_activite: cle }); },
    cloturer(l, { seance_id }) { seanceOuverte(l, seance_id); return l.modifier("seance", seance_id, { statut: "cloturee", cloturee_le: maintenant() }); },
    rouvrir(l, { seance_id }) { return l.modifier("seance", seance_id, { statut: "en_cours", cloturee_le: null }); },
    progresser(l, { classe_id, partie_id, statut, seance_id = null }) {
      if (!estProgression(statut)) throw new Error("Statut inconnu.");
      /* Depuis une séance, elle doit être ouverte. Depuis Mes classes, aucune séance n'est concernée. */
      if (seance_id && !seanceConcernee(seanceOuverte(l, seance_id), classe_id, matiereDe(l.t, partie_id))) throw new Error("Cette séance concerne une autre classe ou une autre matière : la progression n'a pas été modifiée."); const etat = progressionDe(l.t, classe_id, partie_id); let p = etat.p; const avant = p ? p.statut : "non_commence";
      if (etat.erreur) throw erreurCodee("historique_progression_incoherent", "L'historique de cette progression est incohérent : rien n'a été modifié." + RENVOI);
      const d = decisionDe(l.t, classe_id, partie_id); if (d.erreur) refuserDecision(); if (!d.retenue) throw new Error("Partie non retenue pour cette classe : la réintégrer d'abord.");
      if (avant === statut) return false; if (!p) p = l.ajouter("progression_classe", { classe_id, partie_id, statut: "non_commence", origine: "saisie" });
      l.ajouter("evenement_progression", { progression_id: p.id, classe_id, partie_id, seance_id, rang: p.revision, statut_avant: avant, statut_apres: statut }); return l.modifier("progression_classe", p.id, { statut });
    },
    /* « Non retenue pour cette classe » : décision séparée du statut, qui reste tel quel. Plusieurs parties : tout ou rien. */
    decider(l, { classe_id, parties: liste, retenue }) {
      const c = l.lire("classe", classe_id); if (!estBooleen(retenue) || !Array.isArray(liste) || !liste.length) throw new Error("Décision inconnue.");
      if (liste.some(i => l.lire("chapitre", l.lire("partie", i).chapitre_id).niveau_id !== c.niveau_id)) throw new Error("Cette partie concerne un autre niveau.");
      const etats = liste.map(i => [i, decisionDe(l.t, classe_id, i)]); if (etats.some(([, e]) => e.erreur)) refuserDecision(); let n = 0;
      for (const [partie_id, e] of etats) if (e.retenue !== retenue) { const d = e.d || l.ajouter("decision_classe", { classe_id, partie_id, retenue: true }); l.ajouter("evenement_decision", { decision_id: d.id, classe_id, partie_id, rang: d.revision, retenue_avant: !retenue, retenue_apres: retenue }); l.modifier("decision_classe", d.id, { retenue }); n++; }
      return n;
    },
    /* ----- Configuration : les libellés changent, jamais les identifiants ----- */
    configurer(l, { table, id: i, valeurs, depuis }) {
      if (!CONFIGURABLES.includes(table)) throw new Error("Cette règle ne concerne que la configuration.");
      if (i) { verifierReference(depuis, l.lire(table, i)); l.modifier(table, i, valeurs); return i; } const o = { ...valeurs };
      if (["niveau", "matiere"].includes(table)) { o.code = "p-" + id().slice(0, 13); o.actif = true; }
      if (["niveau", "matiere", "periode"].includes(table)) o.ordre = suivant(l.t[table]);
      if (table === "creneau") o.recurrence = "toutes"; if (["creneau", "periode", "classe"].includes(table)) o.annee_id = l.t.profil_enseignant[0].annee_id;
      if (table === "chapitre") o.cle_externe = null;
      return l.ajouter(table, o).id;
    },
    archiver(l, { table, id: i, oui }) {
      if (![...CONFIGURABLES, "partie", "document"].includes(table)) throw new Error("Cette règle ne concerne que la configuration.");
      if (oui && table === "partie" && parties(l.t, l.lire("partie", i).chapitre_id).length < 2) throw new Error("Un chapitre garde au moins une partie.");
      if (oui && table === "periode" && l.t.profil_enseignant[0].periode_id === i) throw new Error("Choisir d'abord une autre période en cours dans le profil.");
      return l.modifier(table, i, { archive_le: oui ? maintenant() : null });
    },
    /* Lot 1 : noms générés, aucun nom réel ne peut être saisi. */
    ajouterEleveFictif(l, { classe_id, jour }) {
      const n = l.t.eleve.reduce((m, e) => Math.max(m, Number((/^Démo (\d+)$/.exec(e.nom) || [0, 0])[1])), 0) + 1, e = l.ajouter("eleve", { nom: "Démo " + deux(n), prenom: "Élève" });
      return l.ajouter("inscription", { eleve_id: e.id, classe_id, ordre: suivant(l.t.inscription.filter(x => x.classe_id === classe_id)), statut: "active", date_entree: jour, date_sortie: null }).id;
    },
    basculerInscription(l, { id: i, active, jour }) { return l.modifier("inscription", i, active ? { statut: "active", date_sortie: null } : { statut: "inactive", date_sortie: jour }); },
    ajouterChapitre(l, { titre, niveau_id, matiere_id, nombre }) {
      if (!estEntier(nombre) || nombre > 20) throw new Error("Nombre de parties attendu : de 1 à 20.");
      const c = l.ajouter("chapitre", { titre, niveau_id, matiere_id, cle_externe: null, ordre: suivant(l.t.chapitre) }); for (let i = 1; i <= nombre; i++) poserPartie(l, c.id, "Partie " + i); return c.id;
    },
    ajouterPartie(l, { chapitre_id, titre }) { l.lire("chapitre", chapitre_id); return poserPartie(l, chapitre_id, titre).id; },
    deplacerPartie(l, { id: i, sens }) {
      const p = l.lire("partie", i), f = parties(l.t, p.chapitre_id), v = f[f.indexOf(p) + sens]; if (!v) return false; const a = p.ordre, b = v.ordre; l.modifier("partie", p.id, { ordre: b }); return l.modifier("partie", v.id, { ordre: a });
    },
    /* Une version déjà utilisée en séance n'est jamais modifiée : une nouvelle version est créée. */
    enregistrerPreparation(l, { partie_id, titre, contenu, depuis }) {
      const v = versionCourante(l.t, partie_id); verifierReference(depuis, v, l.lire("partie", partie_id));
      const c = normaliserPreparation(contenu), docs = new Set([...c.idees, ...c.idees.flatMap(i => i.arguments), ...c.reperes].flatMap(x => x.documents)); for (const d of docs) l.lire("document_version", d);
      if (v.titre === titre && pareil(contenuPreparation(l.t, v), c)) { l.modifier("partie", partie_id, { titre }); return v.numero_version; }
      l.modifier("partie", partie_id, { titre });
      if (versionUtilisee(l.t, v.id)) return poserVersion(l, v.preparation_id, v.numero_version + 1, c, titre).numero_version;
      l.reviser("preparation_version", v.id, { titre, ...c.champs, mots_cles: c.mots_cles }); poserContenu(l, v, c); return v.numero_version;
    },
    /* Remplace, dans la préparation actuelle, chaque version de document citée par la version actuelle du même document. Aucune ressaisie. */
    actualiserDocuments(l, { partie_id }) {
      const v = versionCourante(l.t, partie_id), c = contenuPreparation(l.t, v), a = x => ({ ...x, documents: [...new Set(x.documents.map(i => versionDocument(l.t, l.lire("document_version", i).document_id).id))] });
      return gestes.enregistrerPreparation(l, { partie_id, titre: v.titre, contenu: { ...c, idees: c.idees.map(i => ({ ...a(i), arguments: i.arguments.map(a) })), reperes: c.reperes.map(a) } });
    },
    /* Une version de document citée par une préparation déjà utilisée, ou par une ancienne version, n'est jamais modifiée : une nouvelle version est créée.
       Les préparations actuelles pas encore utilisées suivent d'elles-mêmes ; les autres gardent la version utilisée jusqu'à « actualiserDocuments ». */
    enregistrerDocument(l, { id: i, chapitre_id, valeurs, depuis }) {
      if (!i) { const d = l.ajouter("document", { chapitre_id, cle_externe: null }); l.ajouter("document_version", { document_id: d.id, numero_version: 1, ...valeurs }); return { id: d.id, numero: 1 }; }
      const d = l.lire("document", i), v = versionDocument(l.t, d.id); verifierReference(depuis, v); if (Object.keys(valeurs).every(c => pareil(v[c], valeurs[c]))) return { id: d.id, numero: v.numero_version };
      const lignes = citations(l.t, v.id), actuelles = new Set(l.t.preparation.map(p => versionCourante(l.t, p.partie_id).id)), figee = x => !actuelles.has(x.version_id) || versionUtilisee(l.t, x.version_id);
      if (!lignes.some(figee)) { l.modifier("document_version", v.id, valeurs); return { id: d.id, numero: v.numero_version }; }
      const n = l.ajouter("document_version", { document_id: d.id, numero_version: v.numero_version + 1, ...Object.fromEntries(CHAMPS_DOCUMENT.map(c => [c, Object.hasOwn(valeurs, c) ? valeurs[c] : v[c]])) }), suivies = new Set();
      for (const x of lignes) if (!figee(x)) { l.modifier(x.table, x.ligne.id, { documents: x.ligne.documents.map(q => q === v.id ? n.id : q) }); suivies.add(x.version_id); }
      for (const q of suivies) l.reviser("preparation_version", q, {}); return { id: d.id, numero: n.numero_version };
    }
  };

  /* ---------- Jeux de départ, tous fictifs ---------- */
  const vide = () => Object.fromEntries(TABLES.map(n => [n, []]));
  function anneeDe(jour) { const [a, m] = jour.split("-").map(Number), d = m >= 8 ? a : a - 1; return { libelle: d + "-" + (d + 1), debut: d + "-08-01", fin: d + 1 + "-07-31", statut: "active" }; }
  function socle(l, jour, profil = {}, niveauxActifs = ["3e"], matieresActives = null) {
    const a = l.ajouter("annee_scolaire", anneeDe(jour)), p = l.ajouter("periode", { annee_id: a.id, libelle: "Période 1", ordre: 1, debut: null, fin: null });
    ["6e", "5e", "4e", "3e"].forEach((c, i) => l.ajouter("niveau", { code: c, libelle: c, ordre: i + 1, actif: niveauxActifs.includes(c) }));
    [["histoire", "Histoire"], ["geographie", "Géographie"], ["emc", "EMC"]].forEach(([code, libelle], i) => l.ajouter("matiere", { code, libelle, ordre: i + 1, actif: !matieresActives || matieresActives.includes(code) }));
    l.ajouter("profil_enseignant", { nom: "", prenom: "", etablissement: "", ...profil, annee_id: a.id, periode_id: p.id }); return a;
  }
  const par = (l, n, code) => l.t[n].find(x => x.code === code);
  function inscrire(l, classe_id, nom, reste = {}) { const e = l.ajouter("eleve", { nom, prenom: "Élève" }); return l.ajouter("inscription", { eleve_id: e.id, classe_id, ordre: suivant(l.t.inscription.filter(x => x.classe_id === classe_id)), statut: "active", date_entree: null, date_sortie: null, ...reste }); }
  const exemple = n => [{ intro_quoi: "Thème fictif " + n, intro_quand: "Période fictive", intro_qui: "Acteurs fictifs", intro_ou: "Lieu fictif", problematique: "Comment le thème fictif " + n + " évolue-t-il ?" }, [1, 2, 3].map(i => "Idée générale fictive " + i + " de la partie " + n + ".")];
  function classeDemo(l, a, jour, { niveau, matiere, nom, nbParties }) {
    const c = l.ajouter("classe", { annee_id: a.id, niveau_id: par(l, "niveau", niveau).id, nom }), m = par(l, "matiere", matiere).id, h = l.ajouter("chapitre", { niveau_id: c.niveau_id, matiere_id: m, titre: "Chapitre de démonstration", cle_externe: null, ordre: 1 });
    const ps = Array.from({ length: nbParties }, (_, i) => poserPartie(l, h.id, "Partie " + (i + 1), ...exemple(i + 1)));
    l.ajouter("progression_classe", { classe_id: c.id, partie_id: ps[0].id, statut: "termine", origine: "initialisation" }); if (ps[1]) l.ajouter("progression_classe", { classe_id: c.id, partie_id: ps[1].id, statut: "en_cours", origine: "initialisation" });
    const j = jourSemaine(jour); l.ajouter("creneau", { annee_id: a.id, classe_id: c.id, matiere_id: m, jour: j, debut: "08:00", fin: "08:45", recurrence: "toutes" }); l.ajouter("creneau", { annee_id: a.id, classe_id: c.id, matiere_id: m, jour: j % 7 + 1, debut: "09:00", fin: "09:45", recurrence: "toutes" });
    return c;
  }
  const JEUX = {
    demo: ["Démonstration", (l, jour) => { const a = socle(l, jour, { prenom: "Professeur", nom: "Démo" }), c = classeDemo(l, a, jour, { niveau: "3e", matiere: "histoire", nom: "3E-DEMO", nbParties: 2 }); for (let i = 1; i <= 6; i++) inscrire(l, c.id, "Démo " + deux(i), i === 6 ? { date_entree: jour } : {}); }],
    homonymes: ["Test homonymes", (l, jour) => { const a = socle(l, jour, { prenom: "Professeur", nom: "Démo" }), c = classeDemo(l, a, jour, { niveau: "3e", matiere: "histoire", nom: "3E-HOMONYMES", nbParties: 2 }); inscrire(l, c.id, "Démo 01"); inscrire(l, c.id, "Démo 01"); inscrire(l, c.id, "Démo 02"); inscrire(l, c.id, "Démo 03", { statut: "inactive", date_sortie: jour }); }],
    profil2: ["Deuxième profil", (l, jour) => { const a = socle(l, jour, { prenom: "Collègue", nom: "Exemple", etablissement: "Collège fictif" }, ["4e", "5e"], ["geographie"]), c = classeDemo(l, a, jour, { niveau: "4e", matiere: "geographie", nom: "4E-TEST", nbParties: 3 }); for (let i = 1; i <= 4; i++) inscrire(l, c.id, "Démo " + deux(i)); }],
    vierge: ["Espace vierge", (l, jour) => { socle(l, jour); }]
  };
  function jeu(nom, jour = dateLocale()) { const l = new Lot(vide()); JEUX[nom][1](l, jour); return l.t; }

  /* ---------- Migrations : chaque étape complète le contenu, sans rien retirer ---------- */
  const MIGRATIONS = {
    2: t => { for (const o of t.observation) if (!("origine" in o)) o.origine = "saisie"; },
    3: t => {
      for (const n of TABLES) if (!t[n]) t[n] = [];
      const l = new Lot(t), jour = t.seance.map(s => s.date_locale).sort()[0] || dateLocale(), a = socle(l, jour), n3 = par(l, "niveau", "3e").id, his = par(l, "matiere", "histoire").id;
      for (const c of t.classe) Object.assign(c, { annee_id: a.id, niveau_id: n3 });
      for (const i of t.inscription) Object.assign(i, { date_entree: null, date_sortie: null });
      t.chapitre.forEach((c, i) => Object.assign(c, { niveau_id: n3, matiere_id: his, ordre: i + 1 }));
      /* Aucun contenu inventé : les préparations sont créées vides. */
      for (const p of t.partie) poserVersion(l, l.ajouter("preparation", { partie_id: p.id }).id, 1, normaliserPreparation({ champs: {}, idees: [] }), p.titre);
      for (const s of t.seance) Object.assign(s, { matiere_id: his, creneau_id: null, debut_prevu: null, fin_prevue: null, ouverte_le: s.cree_le, cloturee_le: s.statut === "cloturee" ? s.modifie_le : null, partie_id: null, cle_activite: "introduction" });
      for (const x of t.activite) Object.assign(x, { activite_modele_id: modeles(t, versionCourante(t, x.partie_id).id).find(m => m.cle === "introduction").id, cle: "introduction" });
      /* Liste d'appel de l'époque, à vérifier : aucune présence supposée. */
      for (const s of t.seance) for (const i of t.inscription) if (i.classe_id === s.classe_id && (i.statut === "active" || t.observation.some(o => o.inscription_id === i.id))) l.ajouter("appel", { seance_id: s.id, inscription_id: i.id, statut_initial: null, ...ETAT_VIDE });
    },
    /* Numéro fixe repris de la position actuelle. Anciens changements : conservés tels quels, de nature indéterminée. */
    4: t => { for (const i of t.inscription) i.numero = i.ordre; for (const r of t.observation_revision) Object.assign(r, { nature: "indeterminee", rang: null, annule_id: null }); },
    /* Base des connaissances : champs vides et tables vides. Aucune ligne existante n'est modifiée autrement. */
    5: t => { for (const n of TABLES) if (!t[n]) t[n] = []; for (const [n, f] of Object.entries(AJOUTS_5)) for (const l of t[n]) for (const [c, v] of Object.entries(f())) if (!Object.hasOwn(l, c)) l[c] = v;
      for (const [n, f] of Object.entries(deduits(t))) for (const l of t[n]) for (const [c, v] of Object.entries(f(l))) if (!Object.hasOwn(l, c)) l[c] = v; }
  };
  function migrer(t, de, vers) { for (let v = de + 1; v <= vers; v++) { if (!MIGRATIONS[v]) throw new Error("Étape de migration absente : " + v); MIGRATIONS[v](t); } return t; }

  /* ---------- Sauvegarde ---------- */
  async function sha256(donnees) {
    const b = await crypto.subtle.digest("SHA-256", typeof donnees === "string" ? new TextEncoder().encode(donnees) : donnees);
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
  }
  /* Même calcul que le mini-prototype : ce code ne change pas lors de la mise à jour. */
  async function codeResultats(t) {
    const l = t.observation.filter(o => o.resultat).map(o => [o.id, o.activite_id, o.inscription_id, o.resultat].join("|")).sort();
    return l.length ? (await sha256(l.join("\n"))).slice(0, 6).toUpperCase() : "VIDE";
  }
  /* Empreinte SHA-256 entière de toutes les données, sauf la position d'affichage mémorisée dans la séance.
     C'est elle qui sert aux comparaisons faites par l'application. */
  /* Un champ ajouté au schéma 5 et resté vide, ou égal à la valeur qui se déduit d'un autre champ, n'est pas compté : l'empreinte et le code sont donc les mêmes avant et après cette mise à niveau. */
  async function empreinteComplete(t) {
    const neufs = Object.fromEntries(Object.entries(AJOUTS_5).map(([n, f]) => [n, f()])), calcul = deduits(t);
    const net = (n, x) => { const o = Object.fromEntries(Object.keys(x).sort().map(c => [c, (c === "avant" || c === "apres") && estObjet(x[c]) ? ordonner(x[c]) : x[c]])); if (n === "seance") for (const c of ["partie_id", "cle_activite", "modifie_le", "revision"]) delete o[c]; for (const [c, v] of Object.entries(neufs[n] || {})) if (Object.hasOwn(o, c) && pareil(o[c], v)) delete o[c]; if (calcul[n]) for (const [c, v] of Object.entries(calcul[n](x))) if (v !== undefined && o[c] === v) delete o[c]; return JSON.stringify(o); };
    return sha256(TABLES.filter(n => n !== "meta").flatMap(n => t[n].map(x => n + net(n, x))).sort().join("\n"));
  }
  /* Six signes à comparer à l'œil par l'enseignant. Ne jamais l'utiliser pour décider : deux contenus peuvent avoir le même. */
  const codeComplet = async t => (await empreinteComplete(t)).slice(0, 6).toUpperCase();
  /* L'empreinte du manifeste relie identité, date, quantités et contenu. Elle détecte une altération ; ce n'est pas une signature. */
  const texteManifeste = m => JSON.stringify(Object.keys(m).filter(c => c !== "empreinte_manifeste").sort().map(c => [c, c === "decompte" ? tablesDe(m.version_schema).map(n => [n, m.decompte[n]]) : m[c]]));
  async function sceller(manifeste, contenu) {
    const m = { ...manifeste, empreinte_sha256: await sha256(contenu) }; delete m.empreinte_manifeste;
    if (m.version_format >= 2) m.empreinte_manifeste = await sha256(texteManifeste(m)); return JSON.stringify({ manifeste: m, contenu });
  }
  async function creerPaquet(t, version, libelle) {
    return sceller({ format: FORMAT, version_format: VERSION_FORMAT, paquet_id: id(), cree_le: maintenant(), version_application: version.app, version_schema: version.schema,
      espace: libelle, mode: "demo", decompte: Object.fromEntries(tablesDe(version.schema).map(n => [n, t[n].length])), chiffre: false }, JSON.stringify(t));
  }
  const reglesManifeste = schema => ({ format: parmi(FORMAT), version_format: parmi(1, 2), paquet_id: estUuid, cree_le: estDate, version_application: v => typeof v === "string" && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(v),
    version_schema: estEntier, espace: texteEntre(1, 100), mode: parmi("demo"), decompte: v => !ecart(v, Object.fromEntries(tablesDe(schema).map(n => [n, x => Number.isSafeInteger(x) && x >= 0]))), empreinte_sha256: estEmpreinte, chiffre: parmi(false) });
  /* Lit et valide entièrement un paquet AVANT toute écriture. */
  async function lirePaquet(texte, version, max = TAILLE_MAX) {
    if (typeof texte !== "string" || texte.length > max) throw new Error("Fichier trop volumineux.");
    let p, t, origine = null; try { p = JSON.parse(texte); } catch { throw new Error(texte.trim() ? "Fichier illisible ou incomplet." : "Fichier vide : il n'est peut-être pas encore téléchargé sur l'appareil."); }
    const m = p && p.manifeste;
    if (estObjet(p) && p.format === FORMAT_SECOURS) throw new Error("Ce fichier est un export de secours, pas une sauvegarde. Il ne peut pas être restauré : le conserver en privé et choisir une sauvegarde.");
    if (!estObjet(p) || !estObjet(m) || m.format !== FORMAT || ecart(p, { manifeste: estObjet, contenu: v => typeof v === "string" })) throw new Error("Ce fichier n'est pas une sauvegarde de l'application.");
    if (m.version_format !== 1 && m.version_format !== 2) throw new Error("Format de sauvegarde non reconnu.");
    if (m.mode !== "demo") throw new Error("Cette version n'accepte que des données de démonstration.");
    if (estEntier(m.version_schema) && m.version_schema > version.schema) throw new Error("Sauvegarde créée par une version plus récente : mettre l'application à jour.");
    const regles = reglesManifeste(m.version_schema), e = ecart(m, m.version_format === 2 ? { ...regles, empreinte_manifeste: estEmpreinte } : regles);
    if (e) throw new Error("Informations de la sauvegarde invalides (" + e + ").");
    /* Le format 1 n'a été écrit que par les versions 0.1.0 et 0.1.1. */
    if (m.version_format === 1 && !["0.1.0", "0.1.1"].includes(m.version_application)) throw new Error("Informations de la sauvegarde invalides (format et version incompatibles).");
    if (await sha256(p.contenu) !== m.empreinte_sha256) throw new Error("Fichier abîmé ou modifié : l'empreinte ne correspond pas.");
    if (m.version_format === 2 && await sha256(texteManifeste(m)) !== m.empreinte_manifeste) throw new Error("Fichier modifié : l'identité ne correspond pas au contenu.");
    try { t = JSON.parse(p.contenu); } catch { throw new Error("Contenu illisible."); }
    const pb = anomalies(t, m.version_schema); if (!pb.length) for (const n of tablesDe(m.version_schema)) if (t[n].length !== m.decompte[n]) pb.push("Quantité différente : " + n);
    if (pb.length) throw new Error("Contenu incohérent : " + pb[0] + ".");
    if (m.version_schema < version.schema) origine = JSON.parse(p.contenu); migrer(t, m.version_schema, version.schema); const apres = anomalies(t, version.schema); if (apres.length) throw new Error("Contenu incohérent après conversion : " + apres[0] + ".");
    return { manifeste: m, tables: t, origine };
  }
  /* L'espace contient-il encore exactement ce que contient la sauvegarde ? La position d'affichage de la séance ne compte pas. */
  async function memeContenu(paquet, t) {
    /* À partir du schéma 3, la mise à niveau n'ajoute que des valeurs déterminées : l'empreinte entière suffit. */
    if (!paquet.origine || paquet.manifeste.version_schema >= 3) return await empreinteComplete(paquet.tables) === await empreinteComplete(t);
    /* Sauvegarde d'un ancien schéma : ses lignes doivent être inchangées, et le reste tel que la migration l'a créé. */
    const o = paquet.origine, anciennes = tablesDe(paquet.manifeste.version_schema).filter(n => n !== "meta"), ignores = ["modifie_le", "revision"];
    for (const n of anciennes) {
      const l = new Map(t[n].map(x => [x.id, x])); if (l.size !== o[n].length) return false;
      for (const x of o[n]) { const y = l.get(x.id); if (!y || Object.keys(x).some(c => !(n === "seance" && ignores.includes(c)) && !pareil(x[c], y[c]))) return false; }
    }
    const crees = new Set(["annee_scolaire", "periode", "niveau", "matiere", "profil_enseignant", "preparation", "preparation_version", "activite_modele", "appel"]), attendu = { annee_scolaire: 1, periode: 1, niveau: 4, matiere: 3, profil_enseignant: 1, preparation: o.partie.length, preparation_version: o.partie.length };
    return TABLES.filter(n => n !== "meta" && !anciennes.includes(n)).every(n => crees.has(n) ? t[n].every(x => x.revision === 1 && !x.archive_le) && (attendu[n] === undefined || t[n].length === attendu[n]) : !t[n].length);
  }
  /* Espace issu de cette sauvegarde ? Format 1 : identité non protégée, on compare donc le contenu. */
  function dejaRestauree(m, espaces) {
    const meme = espaces.find(e => e.paquet_id === m.paquet_id);
    if (meme && meme.empreinte && meme.empreinte !== m.empreinte_sha256) throw new Error("Une autre sauvegarde portant le même identifiant, mais un contenu différent, a déjà été restaurée.");
    return meme || (m.version_format === 1 ? espaces.find(e => e.empreinte === m.empreinte_sha256) : undefined) || null;
  }
  return { SCHEMA, TABLES, tablesDe, CONFIG, CONNAISSANCES, RUBRIQUES, REPERES, NATURES, USAGES, TYPES_DOCUMENT, motsCles, argumentsDe, reperesDe, contenuPreparation, normaliserPreparation, manques, etatPreparation, versionUtilisee, versionsDocument, versionDocument, citations, CHAMPS_DOCUMENT, referenceDe, decisionDe, historiqueDecision, RESULTATS, PRESENCES, PROGRESSIONS, JOURS, INTRO, JEUX, TAILLE_MAX, Lot, gestes, id, maintenant, dateLocale, jourSemaine, vivants, parcours, historiqueAppel, historiqueProgression, ligneValide, rattacheeALaClasse, appelSur, progressionDe, appelPerdu, observationPerdue, FORMAT_SECOURS, estDate, erreurCodee, releverNumeros, verifierNumeros, observationDe, inscrits, parties, chapitres, versionCourante, modeles, idees, aRegulariser, statutProgression,
    jeu, anomalies, migrer, codeResultats, empreinteComplete, codeComplet, sceller, creerPaquet, lirePaquet, sha256, memeContenu, dejaRestauree };
})();
