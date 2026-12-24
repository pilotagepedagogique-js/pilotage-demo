/* MAINTENANCE — opérations sur TOUS les espaces : sauvegarde groupée, relevé des codes avant une mise à jour, mise à niveau contrôlée, rapport unique.
   Aucun espace d'origine n'est retiré. Une mise à niveau n'a lieu qu'après une copie de précaution relue et vérifiée.
   creerMaintenance reçoit l'instance de stockage : l'autocontrôle éprouve donc exactement ce code, sur des bases d'essai.
   cette : identité de la version qui agit. L'autocontrôle en donne une autre pour jouer le rôle de la version précédente. */
"use strict";
const creerMaintenance = (stock, cette = self.PP_VERSION.app + "-" + self.PP_VERSION.code) => {
  const V = self.PP_VERSION, M = Metier, erreur = M.erreurCodee, FORMAT = "pilotage-pedagogique/backup_groupe", MAX_PAQUETS = 500, MAX_ENTETE = 2000000, FIN = "\n";
  /* Depuis le schéma 4, une mise à niveau ne change plus les codes. Avant, elle complétait les données : la comparaison se fait ligne à ligne. */
  const A_VERIFIER = "a_verifier|", CODES_STABLES = 4, court = e => e ? e.slice(0, 6).toUpperCase() : null, versions = schema => ({ app: V.app, schema });
  const lireEspace = e => Assistance.controler(e, stock), rien = () => {};
  /* Deux fenêtres ne font pas cette opération en même temps. */
  const seul = f => navigator.locks ? navigator.locks.request(stock.racine + "maintenance", f) : f();
  const completer = t => ({ ...Object.fromEntries(M.TABLES.map(n => [n, []])), ...t });
  async function codes(t, schema) { const x = completer(t); return { resultats: await M.codeResultats(x), complet: schema >= CODES_STABLES ? await M.empreinteComplete(x) : null, brut: schema >= CODES_STABLES ? null : await M.sha256(JSON.stringify(t)) }; }
  /* Une date à venir (horloge déréglée) ne prouve pas une saisie récente. La table technique « meta » n'est pas comptée : une mise à niveau y ajoute une ligne. */
  const derniere = t => { const ici = M.maintenant(); return Object.values(t).flat().reduce((m, l) => { const d = l.modifie_le || l.cree_le || ""; return d > m && d <= ici ? d : m; }, ""); };
  const compter = t => Object.entries(t).reduce((n, [k, l]) => k === "meta" ? n : n + l.length, 0);

  /* ---------- Relevé des codes : la seule mémoire des comparaisons ----------
     Une ligne par espace. par : version qui l'a écrite. acquis : résultat d'une comparaison antérieure qui n'a pas encore figuré dans un rapport terminé.
     Une ligne n'est retirée qu'avec l'écriture d'un résultat définitif. Un mauvais résultat n'est jamais remplacé par un meilleur : il est reporté. */
  const GRAVITE = ["identique", "premiere", "sans_releve", "releve_incomplet", "horloge", "modifie_ensuite", "different"], pire = (...l) => l.filter(k => GRAVITE.includes(k)).sort((a, b) => GRAVITE.indexOf(b) - GRAVITE.indexOf(a))[0] || null;
  const ligneDe = (releve, id) => (releve && releve.espaces.find(x => x.id === id)) || null, enAttente = (releve, id) => { const x = ligneDe(releve, id); return x && x.par !== cette ? x : null; };
  /* Contrôle commencé par une version et jamais terminé : ses résultats défavorables passent dans le relevé. */
  function reporter(releve, garde) {
    if (!garde) return releve; const l = releve ? [...releve.espaces] : [];
    for (const f of garde.espaces) { const k = pire(f.comparaison); if (!k || k === "identique" || k === "premiere") continue; const i = l.findIndex(x => x.id === f.id); if (i < 0) l.push({ id: f.id, version: garde.version, par: garde.version, date: M.maintenant(), etat: f.etat, lignes: null, resultats: null, complet: null, brut: null, acquis: k }); else l[i] = { ...l[i], acquis: pire(k, l[i].acquis) }; }
    return l.length ? { ...(releve || { date: M.maintenant(), version: garde.version }), espaces: l } : releve;
  }
  async function relever(dire = rien) {
    return seul(async () => {
      const l = await stock.espaces(), ancien = reporter(await stock.reglage("releve_maj"), await stock.reglage("maj_en_cours")), r = [];
      for (const [i, e] of l.entries()) {
        /* La date est prise avant la lecture : une saisie faite pendant celle-ci est postérieure au relevé. */
        dire(i + 1, l.length); const date = M.maintenant(), c = await lireEspace(e), x = ligneDe(ancien, e.id), ligne = { id: e.id, version: V.app, par: cette, date, etat: c.etat, schema: c.version, lignes: null, resultats: null, complet: null, brut: null };
        /* Illisible maintenant : une ligne déjà complète, ou encore à comparer, vaut mieux qu'une ligne vide. */
        if (c.etat !== "sain") { r.push(x && (x.par !== cette || x.resultats !== null) ? x : ligne); continue; }
        const t = c.lecture.tables, ici = { lignes: compter(t), ...await codes(t, c.version) }, k = x && comparer({ avant: { ...ici, derniere: derniere(t) } }, { ...x, par: null }, false), acquis = x && (x.par !== cette ? k : pire(k === "different" ? k : null, x.acquis)); r.push({ ...ligne, ...ici, ...(acquis ? { acquis } : {}) });
      }
      const releve = { date: M.maintenant(), version: V.app, espaces: [...r, ...(ancien ? ancien.espaces.filter(x => x.par !== cette && !l.some(e => e.id === x.id)) : [])] }, g = await stock.reglage("rapport_maj");
      const vu = g && { ...g, espaces: g.espaces.map(x => { const y = ligneDe(releve, x.id); return y && y.acquis && x.comparaison === "attendue" ? { ...x, comparaison: y.acquis } : x; }) }; await stock.reglerTout({ releve_maj: releve, ...(vu ? { rapport_maj: vu } : {}), ...(await stock.reglage(DEBUT) ? {} : { [DEBUT]: cette }) }); return releve;
    });
  }
  /* Première version qui a su relever les codes sur cet appareil. Écrit une fois pour toutes. */
  const DEBUT = "releve_possible_depuis";
  /* Installation neuve : rien à comparer, aucun rapport. Une liste vide avec des traces d'un contrôle n'est pas une installation neuve. */
  const installer = async () => { for (const c of ["releve_maj", "rapport_maj", "version_verifiee", "maj_en_cours"]) if (await stock.reglage(c)) return; await stock.reglerTout({ version_verifiee: cette, [DEBUT]: cette }); };

  /* ---------- Mise à niveau contrôlée d'un espace ---------- */
  async function placePour(octets) {
    let p = {}; try { p = await navigator.storage.estimate(); } catch { return; }
    if (p.quota && p.quota - (p.usage || 0) < octets * 3) throw erreur("place_insuffisante", "Place insuffisante pour la copie de précaution. Libérer de la place sur l'appareil, puis rouvrir l'application. Rien n'a été modifié.");
  }
  /* Texte d'une copie, seulement s'il est entier : une copie abîmée compte comme absente. */
  const texteDe = async id => { const f = (await stock.lireCopies()).find(c => c.id === id), t = f && await stock.lireCopie(id); return typeof t === "string" && await M.sha256(t) === f.empreinte ? t : null; };
  /* La copie est une sauvegarde ordinaire, dans le schéma d'origine : elle peut être restaurée ou exportée comme les autres. */
  async function copier(e, c) {
    /* Nouvel essai sur des données inchangées : la copie déjà faite et relue suffit. */
    const contenu = await M.sha256(JSON.stringify(c.lecture.tables)); for (const f of await stock.lireCopies()) if (f.espace === e.id && f.schema === c.version && f.contenu === contenu) { const t = await texteDe(f.id); if (t) return { fiche: f, texte: t }; }
    const texte = await M.creerPaquet(c.lecture.tables, versions(c.version), e.libelle), empreinte = await M.sha256(texte); await placePour(texte.length * 2);
    const fiche = { id: M.id(), espace: e.id, libelle: e.libelle, schema: c.version, lignes: c.lignes, date: M.maintenant(), version: V.app, taille: texte.length, empreinte, contenu }; await stock.poserCopie(fiche, texte);
    const relu = await stock.lireCopie(fiche.id); if (typeof relu !== "string" || await M.sha256(relu) !== empreinte) throw erreur("copie_invalide", "La copie de précaution n'a pas pu être vérifiée. L'espace n'a pas été modifié.");
    try { await M.lirePaquet(relu, V, Infinity); } catch (x) { console.error(x); throw erreur("copie_invalide", "La copie de précaution ne pourrait pas être restaurée. L'espace n'a pas été modifié."); } return { fiche, texte };
  }
  /* Même contenu que la copie convertie en mémoire, codes identiques, aucune anomalie. Sinon l'espace est fermé, et sa copie conservée.
     Copie introuvable : seuls les codes d'avant, enregistrés à part, peuvent prouver l'égalité ; à défaut, l'espace est fermé. */
  async function verifier(e, base, texte, t) {
    const apres = await codes(t, V.schema); let bon = apres.resultats === base.avant.resultats && (base.avant.complet ? base.avant.complet === apres.complet : !!texte) && !M.anomalies(t, V.schema).length;
    if (bon && texte) { const c = JSON.parse(texte).contenu; bon = await M.memeContenu({ manifeste: { version_schema: base.de }, origine: JSON.parse(c), tables: M.migrer(JSON.parse(c), base.de, V.schema) }, t); }
    return bon ? { ...base, apres, etat: "reussi" } : fermer(e, { ...base, apres }, !!texte);
  }
  async function fermer(e, r, copie) { if (!copie) r.copie = null; await stock.suspendre(e.id, { date: M.maintenant(), copie: r.copie }); return { ...r, etat: "suspendu" }; }
  /* Rend le résultat, sans jamais lancer d'erreur : un espace en difficulté n'arrête pas les autres.
     Le témoin « à vérifier » est posé avant la mise à niveau. Il n'est retiré qu'avec l'enregistrement du résultat, dans la même écriture (voir conclure). */
  async function traiter(e, encore = 1) {
    const base = { id: e.id, de: 0, vers: V.schema, avant: null, apres: null, copie: null };
    try {
      const c = await lireEspace(e); base.de = c.version;
      if (["occupe", "absent", "plus_recent", "suspendu"].includes(c.etat)) return { ...base, etat: c.etat };
      const attente = await stock.reglage(A_VERIFIER + e.id);
      /* Lecture incomplète à la reprise : elle peut être passagère. Le témoin et le verrou restent, rien n'est décidé. */
      if (attente && c.version === V.schema && ["illisible", "partiel"].includes(c.etat)) return { ...base, etat: "non_verifie", cause: "lecture_incomplete", message: "Lecture incomplète : nouvel essai à la prochaine ouverture. Rien n'a été modifié." };
      /* Incohérence apparue pendant la mise à niveau, vue seulement à la reprise. */
      if (attente && c.version === V.schema && !["sain", "a_verifier"].includes(c.etat)) return await fermer(e, { ...base, de: attente.de, avant: attente.avant, copie: attente.copie }, !!await texteDe(attente.copie));
      if (!["sain", "a_verifier"].includes(c.etat)) return { ...base, etat: ["illisible", "partiel"].includes(c.etat) ? "illisible" : "anomalies", ...(c.version < V.schema ? { cause: "anomalie_avant_migration", message: "Mise à niveau impossible, données laissées intactes : " + (c.anomalies[0] || "lecture incomplète") + "." } : {}) };
      const t = c.lecture.tables, avant = base.avant = { ...await codes(t, c.version), lignes: compter(t), derniere: derniere(t) };
      if (c.version === V.schema) {
        if (!attente) return { ...base, apres: avant, etat: "inchange" };
        /* Mise à niveau écrite, puis application fermée avant la vérification : elle est faite maintenant. */
        Object.assign(base, { de: attente.de, avant: attente.avant, copie: attente.copie }); return await verifier(e, base, await texteDe(attente.copie), t);
      }
      const { fiche, texte } = await copier(e, c); base.copie = fiche.id; let n; await stock.regler(A_VERIFIER + e.id, { copie: fiche.id, de: c.version, avant });
      try { n = await stock.mettreANiveau(e.id, t, c.version); } catch (x) { if (x && x.code_technique === "copie_depassee" && encore) return traiter(e, encore - 1); throw x; }
      return await verifier(e, base, texte, n);
    } catch (x) {
      console.error(x); const r = { ...base, cause: x && x.code_technique || "autre", message: x && x.message || String(x) }; if (x && x.code_technique === "base_bloquee") return { ...r, etat: "occupe" };
      /* La panne a pu survenir après l'écriture : ne pas annoncer « intactes » dans ce cas. */
      let ecrite = false; try { ecrite = base.de < V.schema && await stock.versionDe(e.id) === V.schema || !!base.avant && !!await stock.reglage(A_VERIFIER + e.id) && base.de === V.schema; } catch (y) { console.error(y); } return { ...r, etat: ecrite ? "non_verifie" : "refuse" };
    }
  }
  /* Résultat définitif : le témoin et la ligne de relevé comparée partent dans la même écriture que lui. Sinon ils restent, et l'espace sera repris.
     Le verrou est ôté ensuite. Arrêt entre les deux : plus de témoin, espace non fermé, donc mise à niveau déjà vérifiée ; assurer l'ôte alors. */
  async function conclure(r, reglages) {
    const fini = ["reussi", "inchange", "suspendu"].includes(r.etat), releve = await stock.reglage("releve_maj"), reste = fini && releve && r.comparaison !== "attendue" && enAttente(releve, r.id) ? releve.espaces.filter(x => x.id !== r.id) : null;
    await stock.reglerTout({ ...reglages, ...(fini ? { [A_VERIFIER + r.id]: undefined } : {}), ...(reste ? { releve_maj: reste.length ? { ...releve, espaces: reste } : undefined } : {}) });
    /* Un échec ici n'arrête pas les autres espaces : assurer ôtera ce verrou à l'ouverture. */
    if (["reussi", "inchange"].includes(r.etat)) try { if (await stock.verrou(r.id)) await stock.oterVerrou(r.id); } catch (x) { console.error(x); }
  }
  const ETATS = { inchange: "aucune mise à niveau nécessaire", reussi: "mise à niveau vérifiée", suspendu: "MISE À NIVEAU NON VÉRIFIÉE : espace fermé, copie conservée", refuse: "MISE À NIVEAU REFUSÉE : données d'origine intactes", non_verifie: "mise à niveau écrite, vérification à refaire à la prochaine ouverture ; écriture bloquée d'ici là", disparu: "ESPACE DU RELEVÉ ABSENT DE LA LISTE", anomalies: "ANOMALIES PRÉSENTES : espace laissé tel quel", occupe: "occupé par une autre fenêtre : repris à la prochaine ouverture", illisible: "LECTURE INCOMPLÈTE : rien n'a été modifié, nouvel essai à la prochaine ouverture", absent: "BASE ABSENTE", plus_recent: "données d'une version plus récente" };
  const BONS = ["inchange", "reussi"], A_REPRENDRE = ["occupe", "illisible", "refuse", "non_verifie"];
  /* Comparaison avec la ligne de relevé x. L'absence de preuve a toujours son propre nom : elle n'est jamais une réussite. */
  function comparer(r, x, premiere) {
    if (!x) return premiere ? "premiere" : "sans_releve"; if (x.par === cette) return x.acquis || (premiere ? "premiere" : "sans_releve"); if (!r.avant) return "attendue"; if (x.resultats === null) return x.acquis || "releve_incomplet";
    const a = r.avant, memes = x.resultats === a.resultats && x.lignes === a.lignes, preuve = x.complet && a.complet ? x.complet === a.complet : x.brut && a.brut ? x.brut === a.brut : null;
    const k = memes && preuve ? "identique" : memes && preuve === null ? "releve_incomplet" : x.date > M.maintenant() ? "horloge" : a.derniere > x.date ? "modifie_ensuite" : "different"; return pire(k, x.acquis);
  }
  const COMPARAISONS = { identique: "conservation confirmée, codes identiques au relevé", different: "CODES DIFFÉRENTS DU RELEVÉ, sans saisie qui l'explique", modifie_ensuite: "conservation non démontrée, des données ont été modifiées après le relevé", horloge: "conservation non démontrée, date du relevé postérieure à l'heure de l'appareil", sans_releve: "conservation non démontrée, aucun relevé de cet espace", releve_incomplet: "conservation non démontrée, relevé incomplet de cet espace", premiere: "première mise à jour contrôlée, aucun relevé antérieur n'existe", attendue: "comparaison à faire dès que l'espace sera lisible, relevé conservé", disparu: "comparaison impossible" };
  /* Conservation confirmée ; intégrité vérifiée sans relevé possible ; conservation non démontrée ; vérification incomplète ; anomalie. */
  function niveau(x) {
    if (x.comparaison === "different") return "anomalie"; if (["occupe", "non_verifie"].includes(x.etat)) return "attente"; if (!BONS.includes(x.etat)) return "anomalie";
    return x.comparaison === "identique" ? "conservee" : x.comparaison === "premiere" ? "integre" : x.comparaison === "attendue" ? "attente" : "non_demontree";
  }
  const NIVEAUX = { anomalie: "ANOMALIE CONSTATÉE", attente: "VÉRIFICATION INCOMPLÈTE", non_demontree: "CONSERVATION NON DÉMONTRÉE", integre: "INTÉGRITÉ VÉRIFIÉE", conservee: "CONSERVATION CONFIRMÉE" };
  const verdict = r => Object.keys(NIVEAUX).find(k => r.espaces.some(x => niveau(x) === k)) || "attente", favorable = r => !!r && verdict(r) === "conservee";

  /* À l'ouverture qui suit une mise à jour, et seulement alors : tous les espaces, l'un après l'autre. Une interruption reprend où elle s'est arrêtée. */
  async function apresMiseAJour(dire = rien) {
    const faite = async () => await stock.reglage("version_verifiee") === cette, restants = async () => { const g = await stock.reglage("rapport_maj"); return g ? g.espaces.filter(x => A_REPRENDRE.includes(x.etat)) : []; };
    if (await faite() && !(await restants()).length) return null;
    dire(0, 0); return seul(async () => {
      const l = await stock.espaces(), avant = await stock.reglage("rapport_maj");
      if (await faite()) {
        /* Ouvertures suivantes : seulement les espaces restés en attente. La comparaison est recalculée avec le relevé d'origine. */
        const reprises = await restants(); if (!reprises.length) return null; let g = avant;
        for (const [i, x] of reprises.entries()) { const e = l.find(y => y.id === x.id); dire(i + 1, reprises.length); g = (await reprendre(e, x, g)).g; } return g;
      }
      let garde = await stock.reglage("maj_en_cours"), releve = await stock.reglage("releve_maj");
      if (garde && garde.version !== cette) { releve = reporter(releve, garde); garde = null; await stock.reglerTout({ releve_maj: releve || undefined, maj_en_cours: undefined }); }
      if (!garde) { garde = await commencer(releve); await stock.reglerTout({ maj_en_cours: garde, ...(await stock.reglage(DEBUT) ? {} : { [DEBUT]: cette }) }); }
      const faits = garde.espaces;
      for (const [i, e] of l.entries()) {
        if (faits.some(x => x.id === e.id)) continue; dire(i + 1, l.length); const r = await traiter(e); r.comparaison = comparer(r, ligneDe(releve, e.id), garde.premiere); if (!r.avant && r.comparaison === "premiere") r.premiere = true; faits.push(r); await conclure(r, { maj_en_cours: { ...garde, espaces: faits } });
      }
      const fin = await stock.reglage("releve_maj"), disparus = (fin ? fin.espaces : []).filter(x => x.par !== cette && !l.some(e => e.id === x.id)), reste = fin ? fin.espaces.filter(x => !disparus.includes(x)) : [];
      const rapport = { date: M.maintenant(), version: V.app, schema: V.schema, depuis: garde.depuis, espaces: [...l.map(e => faits.find(x => x.id === e.id)), ...disparus.map(x => ({ id: x.id, etat: "disparu", comparaison: "disparu" }))] };
      await stock.reglerTout({ rapport_maj: rapport, version_verifiee: cette, releve_maj: reste.length ? { ...fin, espaces: reste } : undefined, maj_en_cours: undefined }); return rapport;
    });
  }
  /* Première transition depuis une version sans relevé automatique (0.4.4 ou avant) : ce n'est pas une anomalie. Ce statut n'existe qu'une fois par appareil. */
  async function commencer(releve) { const d = await stock.reglage(DEBUT), premiere = !releve && (!d || d === cette) && !await stock.reglage("version_verifiee"); return { version: cette, premiere, depuis: releve ? releve.version : null, espaces: [] }; }
  /* Nouvel essai d'un espace en attente : mise à niveau, vérification ET comparaison. Le résultat va dans le rapport terminé g ou, si le contrôle de cette version ne l'est pas encore, dans le contrôle en cours. */
  async function reprendre(e, x, g) {
    let cours = null; if (!g) { cours = await stock.reglage("maj_en_cours"); if (!cours || cours.version !== cette) { const rel = reporter(await stock.reglage("releve_maj"), cours); cours = await commencer(rel); await stock.reglerTout({ releve_maj: rel || undefined, maj_en_cours: cours, ...(await stock.reglage(DEBUT) ? {} : { [DEBUT]: cette }) }); } x = cours.espaces.find(y => y.id === e.id); }
    const r = e ? await traiter(e) : { ...x, etat: "disparu", comparaison: "disparu" }; if (e) { const ligne = ligneDe(await stock.reglage("releve_maj"), e.id); r.comparaison = ligne || !x || x.comparaison === "attendue" ? comparer(r, ligne, cours ? cours.premiere : !!(x && (x.comparaison === "premiere" || x.premiere))) : x.comparaison; }
    if (r.comparaison === "premiere" && !r.avant) r.premiere = true; const avec = l => l.some(y => y.id === r.id) ? l.map(y => y.id === r.id ? r : y) : [...l, r];
    const n = g ? { ...g, espaces: avec(g.espaces) } : null; await conclure(r, n ? { rapport_maj: n } : { maj_en_cours: { ...cours, espaces: avec(cours.espaces) } }); return { r, g: n };
  }
  /* Avant d'ouvrir un espace : s'il attend encore sa mise à niveau, sa vérification ou sa comparaison, elle a lieu ici, donc avant toute nouvelle saisie. */
  async function assurer(e) {
    const v = await stock.versionDe(e.id); if (!v || v > V.schema) return; const temoin = await stock.reglage(A_VERIFIER + e.id), niveler = v < V.schema || !!temoin;
    if (!niveler && !enAttente(await stock.reglage("releve_maj"), e.id)) { if (!await stock.reglage("suspendu|" + e.id) && await stock.verrou(e.id)) await stock.oterVerrou(e.id); return; }
    const r = await seul(async () => { const g = await stock.reglage("version_verifiee") === cette ? await stock.reglage("rapport_maj") : null; return (await reprendre(e, g && g.espaces.find(y => y.id === e.id), g)).r; });
    if (niveler && !BONS.includes(r.etat) && r.etat !== "suspendu") throw erreur(r.cause && r.cause !== "autre" ? r.cause : "mise_a_niveau_refusee", r.message || "Mise à niveau impossible.");
  }
  /* Le dernier rapport, et s'il porte bien sur la version en cours. */
  const dernier = async () => ({ rapport: await stock.reglage("rapport_maj"), termine: await stock.reglage("version_verifiee") === cette });
  /* La copie d'un espace fermé, ou en attente de vérification, n'est jamais effacée : c'est peut-être la seule preuve de ses données. */
  const effacerCopies = () => seul(async () => {
    const l = await stock.lireCopies(), garder = []; for (const c of l) if (await stock.reglage("suspendu|" + c.espace) || await stock.reglage(A_VERIFIER + c.espace)) garder.push(c.id);
    await stock.oterCopies(l.map(c => c.id).filter(i => !garder.includes(i))); return { effacees: l.length - garder.length, gardees: garder.length };
  });
  async function lireCopie(id) { const t = await texteDe(id); if (!t) throw new Error("Cette copie n'existe plus ou n'est plus lisible."); return t; }
  /* Texte transmissible : ni nom d'espace, ni donnée. Les espaces sont numérotés dans l'ordre de la liste. */
  function rediger(r) {
    if (!r) return ["Contrôle après mise à jour : aucun."]; const n = f => r.espaces.filter(f).length;
    return ["Contrôle après mise à jour vers " + r.version + (r.depuis ? ", depuis " + r.depuis : "") + ", le " + new Date(r.date).toLocaleString("fr-FR") + " : " + NIVEAUX[verdict(r)], r.espaces.length + " espaces, " + n(x => x.etat === "reussi") + " mis à niveau, " + n(x => x.etat === "inchange") + " sans mise à niveau, " + n(x => !BONS.includes(x.etat)) + " en difficulté", "Niveaux : " + Object.keys(NIVEAUX).reverse().map(k => NIVEAUX[k].toLowerCase() + " = " + n(x => niveau(x) === k)).join(" ; "),
      ...r.espaces.map((x, i) => "  Espace " + (i + 1) + " : " + (x.etat === "suspendu" && x.vers && !x.copie ? "ESPACE FERMÉ" + (x.de && x.de < x.vers ? ", mise à niveau non vérifiée, copie introuvable" : "") : ETATS[x.etat]) + (x.de && x.de !== x.vers ? " (schéma " + x.de + " vers " + x.vers + ")" : "") + " ; " + COMPARAISONS[x.comparaison] + (x.apres ? " ; codes " + x.apres.resultats + " / " + court(x.apres.complet) : "") + (x.cause ? " ; cause : " + x.cause : ""))];
  }

  /* ---------- Sauvegarde groupée ----------
     Première ligne : sommaire (identité, taille et empreinte de chaque paquet). Lignes suivantes : une sauvegarde ordinaire par espace.
     Chaque paquet est lu séparément : le fichier entier n'est jamais tenu en mémoire sous forme de texte. */
  const octets = t => new TextEncoder().encode(t).length;
  async function creerGroupe(dire = rien) {
    const l = await stock.espaces(), paquets = [], absents = [], morceaux = [];
    for (const [i, e] of l.entries()) {
      dire(i + 1, l.length * 2); const c = await lireEspace(e); if (c.etat !== "sain") { absents.push({ espace: e.libelle, etat: c.etat }); continue; }
      const texte = await M.creerPaquet(c.lecture.tables, versions(c.version), e.libelle); if (texte.length > M.TAILLE_MAX) { absents.push({ espace: e.libelle, etat: "trop_volumineux" }); continue; }
      paquets.push({ espace: e.libelle, schema: c.version, octets: octets(texte), empreinte: await M.sha256(texte) }); morceaux.push(new Blob([texte, FIN]));
    }
    if (!paquets.length) throw new Error("Aucun espace ne peut être sauvegardé.");
    const o = { format: FORMAT, version_format: 1, groupe_id: M.id(), cree_le: M.maintenant(), version_application: V.app, mode: "demo", chiffre: false, paquets, absents }, blob = new Blob([JSON.stringify({ ...o, empreinte_sommaire: await M.sha256(JSON.stringify(o)) }), FIN, ...morceaux], { type: "application/json" });
    /* Relecture complète du fichier fabriqué, avant de le proposer. */
    const g = await lireGroupe(blob); for (let i = 0; i < g.paquets.length; i++) { dire(l.length + i + 1, l.length * 2); await g.lire(i); } return { blob, nombre: paquets.length, absents };
  }
  const estTexte = (v, max) => typeof v === "string" && v.length > 0 && v.length <= max, memesCles = (o, l) => o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).sort().join() === [...l].sort().join(), estEmpreinte = v => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
  const estGroupe = async blob => (await blob.slice(0, 60).text()).startsWith('{"format":"' + FORMAT + '"');
  async function lireGroupe(blob) {
    /* Tout est contrôlé sur les octets du fichier, avant décodage : chaque octet appartient au sommaire, à un paquet ou à un séparateur. */
    const debut = await blob.slice(0, MAX_ENTETE).text(), n = debut.indexOf(FIN), brut = async (a, b) => new Uint8Array(await blob.slice(a, b).arrayBuffer()); let o; if (n < 0) throw new Error("Sauvegarde groupée incomplète."); try { o = JSON.parse(debut.slice(0, n)); } catch { throw new Error("Sommaire de la sauvegarde groupée illisible."); }
    if (o && o.version_format !== 1) throw new Error("Format de sauvegarde groupée non reconnu : mettre l'application à jour.");
    if (!memesCles(o, ["format", "version_format", "groupe_id", "cree_le", "version_application", "mode", "chiffre", "paquets", "absents", "empreinte_sommaire"]) || o.format !== FORMAT || o.mode !== "demo" || o.chiffre !== false || !M.estDate(o.cree_le) || !estTexte(o.version_application, 20) || !Array.isArray(o.paquets) || !o.paquets.length || o.paquets.length > MAX_PAQUETS || !Array.isArray(o.absents) || o.absents.length > MAX_PAQUETS
      || !o.paquets.every(p => memesCles(p, ["espace", "schema", "octets", "empreinte"]) && estTexte(p.espace, 100) && Number.isSafeInteger(p.schema) && Number.isSafeInteger(p.octets) && p.octets > 0 && estEmpreinte(p.empreinte)) || !o.absents.every(p => memesCles(p, ["espace", "etat"]) && estTexte(p.espace, 100) && estTexte(p.etat, 40))) throw new Error("Sommaire de la sauvegarde groupée invalide.");
    const { empreinte_sommaire, ...reste } = o; if (await M.sha256(JSON.stringify(reste)) !== empreinte_sommaire) throw new Error("Sauvegarde groupée modifiée : le sommaire ne correspond pas.");
    const ecrit = new TextEncoder().encode(JSON.stringify(o) + FIN), lu = await brut(0, ecrit.length); if (lu.length !== ecrit.length || lu.some((x, i) => x !== ecrit[i])) throw new Error("Sauvegarde groupée modifiée : le sommaire a été réécrit.");
    let k = ecrit.length; const debuts = o.paquets.map(p => { const d = k; k += p.octets + 1; return d; }); if (k !== blob.size) throw new Error("Sauvegarde groupée incomplète : la taille ne correspond pas.");
    for (const [i, p] of o.paquets.entries()) if ((await brut(debuts[i] + p.octets, debuts[i] + p.octets + 1))[0] !== 10) throw new Error("Sauvegarde groupée modifiée : séparateur incorrect après « " + p.espace + " ».");
    return { cree_le: o.cree_le, version: o.version_application, paquets: o.paquets, absents: o.absents, lire: async i => {
      const p = o.paquets[i], oct = await brut(debuts[i], debuts[i] + p.octets); if (await M.sha256(oct) !== p.empreinte) throw new Error("« " + p.espace + " » : partie abîmée.");
      const lu = await M.lirePaquet(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(oct), V), m = lu.manifeste; if (m.espace !== p.espace || m.version_schema !== p.schema) throw new Error("« " + p.espace + " » : le sommaire et la sauvegarde ne concordent pas."); return lu;
    } };
  }
  return { installer, relever, apresMiseAJour, assurer, rediger, verdict, niveau, NIVEAUX, favorable, dernier, effacerCopies, lireCopie, creerGroupe, lireGroupe, estGroupe };
};
const Maintenance = creerMaintenance(Stockage);
