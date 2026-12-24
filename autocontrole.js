/* AUTOCONTRÔLE COMPLET — essaie les règles, le stockage, les sauvegardes, les mises à niveau et les écrans, sur l'appareil, sans réseau.
   Isolement : chaque essai utilise sa propre instance de stockage, dont toutes les bases commencent par « pp_essai_ ». Elle ne peut pas nommer une base de travail.
   Preuve : l'empreinte de chaque espace de travail est calculée avant et après. Un seul autocontrôle à la fois ; les bases d'essai sont effacées à la fin, et au lancement suivant si l'application a été fermée. */
"use strict";
const Autocontrole = (() => {
  const V = self.PP_VERSION, M = Metier, JOUR = "2026-12-01", pause = ms => new Promise(r => setTimeout(r, ms)), tirer = () => M.id().slice(0, 8), RACINE_TRAVAIL = "pp_mini_";
  const refus = async p => { try { await (typeof p === "function" ? p() : p); return null; } catch (e) { return e && e.message || String(e); } };

  /* Contenu brut de tous les espaces de travail, lu sans mise à niveau. */
  async function empreintes(stock) {
    const r = []; for (const e of await stock.espaces()) { const l = await stock.lireTelQuel(e.id); r.push([e.id, e.libelle, l.version, await M.sha256(JSON.stringify(l.tables))].join("|")); } return r;
  }
  /* Une séance ouverte, avec ses identifiants utiles. */
  async function preparer(s, eleves = 6) {
    const e = await s.creerEspace("Essai", M.jeu("demo", JOUR)), i = e.id, x = (g, a, recu) => s.executer(i, g, a, recu); let t = await s.contenu(i); const c = t.classe[0].id;
    for (let k = 6; k < eleves; k++) await x("ajouterEleveFictif", { classe_id: c, jour: JOUR });
    t = await s.contenu(i); const P = t.partie.sort((a, b) => a.ordre - b.ordre).map(p => p.id), I = t.inscription.sort((a, b) => a.ordre - b.ordre).map(p => p.id), m = t.creneau[0].matiere_id;
    const seance = await x("ouvrirSeance", { classe_id: c, matiere_id: m, jour: JOUR }); return { i, x, c, m, P, I, S: { seance_id: seance }, lire: () => s.contenu(i), chapitre: t.chapitre[0].id };
  }
  const obs = (t, i) => t.observation.find(o => o.inscription_id === i), preparationDe = (t, p) => { const v = M.versionCourante(t, p); return [v, M.contenuPreparation(t, v)]; };
  const nouvelArgument = (phrase, n = 1) => ({ identite: M.id(), phrase, mots_cles: ["mot " + n], mot_liaison: "De plus", documents: [] });

  const THEMES = [
    ["Séance", async (ok, s) => {
      const d = await preparer(s), { x, S, P, I, lire } = d; let t;
      ok("séance retrouvée, non doublée", await x("ouvrirSeance", { classe_id: d.c, matiere_id: d.m, jour: JOUR }) === S.seance_id && (await lire()).seance.length === 1);
      await x("tousPresents", S); await x("pointer", { ...S, inscription_id: I[1], statut: "absent" }); t = await lire(); ok("appel enregistré", t.appel.length === 6 && t.appel.every(a => a.statut === (a.inscription_id === I[1] ? "absent" : "present")));
      await x("constaterArrivee", { ...S, inscription_id: I[1] }); await x("regulariser", { ...S, inscription_id: I[1], minutes: 10 }); t = await lire(); ok("retard régularisé, historique gardé", t.appel.find(a => a.inscription_id === I[1]).retard_min === 10 && t.correction_appel.filter(a => a.seance_id === S.seance_id).length >= 3);
      const o = { ...S, partie_id: P[0], cle: "introduction" }; await x("observer", { ...o, inscription_id: I[0], resultat: "+" }); await x("observer", { ...o, inscription_id: I[0], resultat: "−" }); t = await lire(); ok("observation modifiée, parcours gardé", obs(t, I[0]).resultat === "−" && t.observation_revision.length === 2);
      await x("retirerObservation", { ...o, inscription_id: I[0], nature: "annulation", depuis: obs(t, I[0]).revision }); ok("annulation : résultat précédent rendu", obs(await lire(), I[0]).resultat === "+");
      ok("élève absent : observation notée comme à vérifier", M.aRegulariser({ statut: "absent", arrivee_constatee: false }, true));
      await x("progresser", { classe_id: d.c, partie_id: P[1], statut: "a_reprendre", ...S }); ok("progression enregistrée", M.statutProgression(await lire(), d.c, P[1]) === "a_reprendre");
      await x("cloturer", S); const avant = JSON.stringify(await lire()); ok("séance clôturée : saisie refusée, rien d'écrit", !!await refus(x("observer", { ...o, inscription_id: I[2], resultat: "+" })) && JSON.stringify(await lire()) === avant);
      await x("rouvrir", S); ok("données cohérentes", !M.anomalies(await lire(), V.schema).length);
    }],
    ["Préparation et documents", async (ok, s) => {
      const d = await preparer(s), { x, S, P, I, lire } = d; let t = await lire(), [v, c] = preparationDe(t, P[0]);
      const doc = await x("enregistrerDocument", { chapitre_id: d.chapitre, valeurs: { titre: "Document fictif", type: Object.keys(M.TYPES_DOCUMENT)[0], nature: Object.keys(M.NATURES)[0], ia: false, auteur: "Auteur fictif", date_document: "", source: "", droits: "", adresse: "", legende: "Première légende", extrait: "", usage: Object.keys(M.USAGES)[0] } });
      t = await lire(); const dv = t.document_version[0].id, a1 = nouvelArgument("Premier argument fictif."), a2 = nouvelArgument("Deuxième argument fictif.", 2); a1.documents = [dv]; c.idees[0].arguments = [a1, a2]; c.champs.conclusion = "Conclusion fictive.";
      const n = await x("enregistrerPreparation", { partie_id: P[0], titre: v.titre, contenu: c, depuis: undefined }); t = await lire(); [v, c] = preparationDe(t, P[0]); ok("arguments, mots-clés, document et conclusion retrouvés", n === 1 && c.idees[0].arguments.length === 2 && c.idees[0].arguments[0].documents[0] === dv && c.idees[0].arguments[1].mots_cles[0] === "mot 2" && c.champs.conclusion === "Conclusion fictive.");
      await x("tousPresents", S); await x("observer", { ...S, partie_id: P[0], cle: "arguments:1", inscription_id: I[0], resultat: "+" }); const ancienne = v.id, avant = JSON.stringify(c);
      c.idees[0].arguments.reverse(); c.champs.problematique = "Question fictive modifiée ?"; ok("préparation utilisée : nouvelle version", await x("enregistrerPreparation", { partie_id: P[0], titre: v.titre, contenu: c }) === 2);
      t = await lire(); ok("ancienne version intacte", JSON.stringify(M.contenuPreparation(t, t.preparation_version.find(y => y.id === ancienne))) === avant); ok("ordre des arguments suivi par identité", preparationDe(t, P[0])[1].idees[0].arguments[1].mots_cles[0] === "mot 1");
      const dd = t.document_version[0]; await x("enregistrerDocument", { id: doc.id, valeurs: { ...Object.fromEntries(M.CHAMPS_DOCUMENT.map(k => [k, dd[k]])), legende: "Légende corrigée" } }); t = await lire(); ok("document déjà utilisé : ancienne version gardée", t.document_version.length === 2 && t.document_version.find(y => y.id === dv).legende === "Première légende");
      ok("la préparation actuelle suit la nouvelle version du document", M.versionDocument(t, doc.id).id === preparationDe(t, P[0])[1].idees[0].arguments[1].documents[0]);
      const m = JSON.stringify(t); ok("adresse dangereuse refusée, rien d'écrit", !!await refus(x("enregistrerDocument", { id: doc.id, valeurs: { ...Object.fromEntries(M.CHAMPS_DOCUMENT.map(k => [k, dd[k]])), adresse: "javascript:alert(1)" } })) && JSON.stringify(await lire()) === m); ok("données cohérentes", !M.anomalies(await lire(), V.schema).length);
    }],
    ["Partie non retenue", async (ok, s) => {
      const d = await preparer(s), { x, S, P, I, lire } = d; await x("tousPresents", S); const st = M.statutProgression(await lire(), d.c, P[1]);
      await x("decider", { classe_id: d.c, parties: [P[1]], retenue: false }); const m = JSON.stringify(await lire()); ok("observation refusée sur une partie exclue", !!await refus(x("observer", { ...S, partie_id: P[1], cle: "introduction", inscription_id: I[0], resultat: "+" })) && JSON.stringify(await lire()) === m);
      await x("decider", { classe_id: d.c, parties: [P[1]], retenue: true }); ok("réintégrée avec le même statut", M.statutProgression(await lire(), d.c, P[1]) === st); ok("observation de nouveau possible", !await refus(x("observer", { ...S, partie_id: P[1], cle: "introduction", inscription_id: I[0], resultat: "+" })));
    }],
    ["Saisies et enregistrements simultanés", async (ok, s) => {
      const d = await preparer(s, 20), { x, S, P, I, lire } = d, autre = creerStockage(s.racine); await x("tousPresents", S);
      try {
        await Promise.all(I.map((i, k) => (k % 2 ? s : autre).executer(d.i, "observer", { ...S, partie_id: P[0], cle: "introduction", inscription_id: i, resultat: "+" }))); const t = await lire(); ok("20 appuis simultanés depuis deux fenêtres : aucun perdu, aucun doublé", t.observation.length === 20 && t.activite.length === 1);
        const [v, c] = preparationDe(t, P[1]), depuis = M.referenceDe(v, t.partie.find(p => p.id === P[1])); c.champs.problematique = "Depuis l'autre fenêtre ?"; await autre.executer(d.i, "enregistrerPreparation", { partie_id: P[1], titre: v.titre, contenu: c, depuis }); c.champs.problematique = "Saisie dépassée ?"; ok("formulaire dépassé : refusé, rien d'écrasé", !!await refus(x("enregistrerPreparation", { partie_id: P[1], titre: v.titre, contenu: c, depuis })) && preparationDe(await lire(), P[1])[1].champs.problematique === "Depuis l'autre fenêtre ?");
      } finally { await autre.detruire(); }
      const recu = M.id(), raté = M.id(); await x("progresser", { classe_id: d.c, partie_id: P[0], statut: "termine" }, recu); await refus(x("progresser", { classe_id: d.c, partie_id: P[0], statut: "inconnu" }, raté)); const r = await s.recus(d.i, [recu, raté]); ok("reçu seulement si l'enregistrement a abouti", r.has(recu) && !r.has(raté));
      await s.poserBrouillon(d.i, { id: "a#1", cle: "a" }); await s.poserBrouillon(d.i, { id: "a#2", cle: "a" }); await s.oterBrouillon(d.i, "a#1"); ok("saisie d'une autre fenêtre conservée", (await s.brouillons(d.i)).map(b => b.id).join() === "a#2");
      const o = { un: "x", deux: "y" }, r1 = Brouillons.reunir(o, { un: "ailleurs", deux: "y" }, { un: "x", deux: "ici" }, {}), r2 = Brouillons.reunir(o, { un: "ailleurs", deux: "y" }, { un: "ici", deux: "y" }, {}); ok("valeurs différentes réunies, conflit montré", r1.valeur.un === "ailleurs" && r1.valeur.deux === "ici" && !r1.conflits.length && r2.conflits.length === 1);
    }],
    ["Sauvegarde et restauration", async (ok, s, m) => {
      const d = await preparer(s), t = await d.lire(), h = await M.empreinteComplete(t), bon = await M.creerPaquet(t, V, "Essai"), p = JSON.parse(bon), lu = await M.lirePaquet(bon, V), e = await s.creerEspace("Copie", lu.tables, lu.manifeste); ok("espace restauré identique", await M.empreinteComplete(await s.contenu(e.id)) === h && (await s.contenu(d.i)).seance.length === 1);
      const mauvais = JSON.parse(p.contenu); mauvais.annee_scolaire[0].id = 'x" onclick="'; const n = (await s.espaces()).length;
      for (const [nom, texte] of [["fichier abîmé", JSON.stringify({ ...p, contenu: p.contenu + " " })], ["fichier coupé", bon.slice(0, 200)], ["version trop récente", await M.sceller({ ...p.manifeste, version_schema: 99 }, p.contenu).catch(() => "")], ["identité modifiée", JSON.stringify({ ...p, manifeste: { ...p.manifeste, paquet_id: M.id() } })], ["identifiant incorrect", await M.sceller(p.manifeste, JSON.stringify(mauvais))]]) ok(nom + " : refusé", !!await refus(M.lirePaquet(texte, V)));
      const g = await m.creerGroupe(), lire = await m.lireGroupe(g.blob); let pareils = lire.paquets.length === n; for (let k = 0; k < lire.paquets.length; k++) pareils = pareils && await M.empreinteComplete((await lire.lire(k)).tables) === h; ok("sauvegarde groupée relue, tous les espaces présents", pareils);
      const o = new Uint8Array(await g.blob.arrayBuffer()), abime = o.slice(); abime[abime.length - 200] ^= 1; const a = await m.lireGroupe(new Blob([abime])); ok("un espace abîmé dans le fichier : lui seul est refusé", !!await refus(a.lire(n - 1)) && !await refus(a.lire(0))); ok("fichier groupé coupé : refusé", !!await refus(m.lireGroupe(new Blob([o.slice(0, o.length - 50)]))));
      const s3 = o.slice(); s3[s3.length - 1] = 32; ok("dernier séparateur modifié : refusé", !!await refus(m.lireGroupe(new Blob([s3])))); const s2 = o.slice(); s2[80] ^= 1; ok("sommaire modifié : refusé", !!await refus(m.lireGroupe(new Blob([s2])))); ok("aucun espace créé par un fichier refusé", (await s.espaces()).length === n);
    }],
    ["Mise à jour contrôlée", async (ok, s, m) => {
      const l = []; for (const a of ANCIENS) l.push(await s.poserAncienne("Version " + a.app, JSON.parse(JSON.stringify(a.tables)), a.schema)); const casse = JSON.parse(JSON.stringify(ANCIENS[2].tables)); casse.partie[0].chapitre_id = M.id(); const abime = await s.poserAncienne("Abîmé", casse, 4), brut = JSON.stringify((await s.lireTelQuel(abime.id)).tables);
      ok("sans copie de précaution, aucune mise à niveau", !!await refus(s.contenu(l[2].id)) && await s.versionDe(l[2].id) === 4);
      await creerMaintenance(s, "version-precedente").relever(); const r = await m.apresMiseAJour(), par = i => r.espaces.find(x => x.id === i);
      for (const [k, a] of ANCIENS.entries()) { const x = par(l[k].id); ok("données de la " + a.app + " : mise à niveau vérifiée, codes attendus", x.etat === "reussi" && m.niveau(x) === "conservee" && x.apres.resultats === a.resultats && (a.schema < 4 || x.apres.complet === a.complet)); }
      ok("espace abîmé : refusé, laissé intact", par(abime.id).etat === "anomalies" && await s.versionDe(abime.id) === 4 && JSON.stringify((await s.lireTelQuel(abime.id)).tables) === brut); ok("le rapport le signale", !m.favorable(r));
      const c = await s.lireCopies(); ok("une copie de précaution par espace mis à niveau, relue", c.length === 3 && (await Promise.all(c.map(async y => await M.sha256(await s.lireCopie(y.id)) === y.empreinte))).every(Boolean));
      const p = await M.lirePaquet(await s.lireCopie(c.find(y => y.espace === l[2].id).id), V), e = await s.creerEspace("Copie rendue", p.tables, p.manifeste); ok("copie restaurable", await M.empreinteComplete(await s.contenu(e.id)) === ANCIENS[2].complet); ok("première mise à jour, sans relevé : dite telle quelle, jamais « confirmée »", await (async () => { const b = creerStockage(s.racine.replace(/[0-9a-f]{8}/, M.id().slice(0, 8))); try { await b.creerEspace("Un", M.jeu("demo", JOUR)); const x = creerMaintenance(b), y = await x.apresMiseAJour(); return x.verdict(y) === "integre" && !x.favorable(y); } finally { await b.detruire(); } })()); ok("contrôle fait une seule fois par version", await m.apresMiseAJour() === null);
      await s.suspendre(e.id, { date: M.maintenant() }); const deja = creerStockage(s.racine), mat = (await deja.contenu(l[2].id)).chapitre[0]; await s.suspendre(l[2].id, { date: M.maintenant() }); ok("espace fermé : écriture refusée même par une fenêtre déjà ouverte", !!await refus(deja.executer(l[2].id, "configurer", { table: "chapitre", id: mat.id, valeurs: { titre: "Non" } }))); await deja.detruire(); ok("espace non vérifié : fermé", !!await refus(s.contenu(e.id)) && !(await s.lireTelQuel(e.id)).absente);
    }],
    ["Vitesse", async (ok, s, m, temps) => {
      const d = await preparer(s, 40), { x, S, P, I } = d, mesurer = async f => { const a = performance.now(); await f(); return Math.round(performance.now() - a); }, l = []; temps.push(["Appel, tous présents, 40 élèves", await mesurer(() => x("tousPresents", S))]);
      for (const i of I) l.push(await mesurer(() => x("observer", { ...S, partie_id: P[0], cle: "introduction", inscription_id: i, resultat: "+" }))); temps.push(["Premier symbole d'une activité", l[0]], ["Symbole suivant, valeur du milieu", l.slice(1).sort((a, b) => a - b)[19]], ["Symbole suivant, le plus lent", Math.max(...l.slice(1))]);
      temps.push(["Lecture de l'espace", await mesurer(() => d.lire())]); ok("40 élèves : 40 observations", (await d.lire()).observation.length === 40); ok("aucun geste au-dessus de 2 secondes", Math.max(...l) < 2000);
    }]
  ];

  /* ---------- Écrans : l'application elle-même, dans un cadre, sur des bases d'essai ---------- */
  async function ecrans(ok) {
    const cle = tirer(), f = document.createElement("iframe"); f.id = "cadreEssai"; f.title = "Autocontrôle des écrans"; f.inert = true; f.src = "?essai=" + cle; const boite = document.getElementById("carteAutocontrole"); (boite || document.body).append(f);
    /* Toute lecture ou action vérifie d'abord que le cadre est bien sur ses bases d'essai. */
    const doc = () => { if (f.contentWindow.location.search !== "?essai=" + cle) throw new Error("cadre hors de l'essai"); return f.contentDocument; }, aLAdresse = r => f.contentWindow.location.pathname + "?essai=" + cle + "#" + r, attendre = async (g, ms = 15000) => { const fin = Date.now() + ms; while (Date.now() < fin) { try { const v = g(); if (v) return v; } catch { /* page en cours de chargement */ } await pause(40); } return null; };
    const pret = () => attendre(() => doc().body.dataset.pret === "1" && f.contentWindow.location.search), exiger = async (g, quoi) => { const v = await attendre(g); if (!v) throw new Error("Attendu, non trouvé : " + quoi); return v; };
    const bouton = (t, dans = "#ecran") => [...doc().querySelectorAll(dans + " button")].find(b => !b.disabled && (b.getAttribute("aria-label") === t || b.textContent === t)), clic = async t => (await exiger(() => bouton(t), t)).click();
    const texte = () => doc().getElementById("ecran").textContent, aller = async (r, titre) => { doc(), f.contentWindow.location.replace(aLAdresse(r)); await exiger(() => doc().querySelector("#ecran h1").textContent === titre && lieu() === r.split(".")[0], titre); }, lieu = () => doc().getElementById("ecran").dataset.cle.split("|")[1];
    const appuye = async t => !!await attendre(() => bouton(t).getAttribute("aria-pressed") === "true"), remplir = async (n, v) => { const c = await exiger(() => doc().querySelector("#ecran [name=" + n + "]"), n); c.value = v; c.dispatchEvent(new (f.contentWindow.Event)("input", { bubbles: true })); }, champ = n => doc().querySelector("#ecran [name=" + n + "]").value;
    const recharger = async () => { const d = doc(); f.contentWindow.location.reload(); await exiger(() => doc() !== d, "nouvelle ouverture"); await exiger(pret, "application rouverte"); };
    const tenter = async (nom, g) => { try { ok(nom, await g()); } catch (e) { ok(nom + " (" + (e && e.message || e) + ")", false); } };
    try {
      const o = await pret(); ok("application ouverte sur des bases d'essai", !!o && o === "?essai=" + cle); if (!o) return;
      await clic("Commencer"); await exiger(() => lieu() === "seance", "séance ouverte"); await aller("appel", "Appel");
      await tenter("appel : l'appui se voit et reste", async () => { await clic("Élève Démo 02 : absent"); await clic("Élève Démo 03 : présent"); return await appuye("Élève Démo 02 : absent") && await appuye("Élève Démo 03 : présent"); });
      await tenter("travail écrit : l'appui se voit et reste", async () => { await aller("ecrit", "Travail écrit"); await clic("Élève Démo 01 : +"); return appuye("Élève Démo 01 : +"); });
      await tenter("régularisation d'un retard", async () => { await aller("retards", "Régulariser les retards"); await clic("Élève Démo 02 : retard de 5 minutes"); return appuye("Élève Démo 02 : retard de 5 minutes"); });
      await aller("chapitres", "Chapitres et parties"); await clic("Ouvrir"); await clic("Préparer"); await exiger(() => lieu() === "preparation", "préparation"); const page = f.contentWindow.location.hash.slice(1), partie = page.split(".")[1];
      await tenter("préparation enregistrée puis relue", async () => { await remplir("conclusion", "Conclusion d'essai."); await clic("Enregistrer la préparation"); await exiger(() => /version 1/.test(doc().getElementById("message").textContent) || /version 2/.test(doc().getElementById("message").textContent), "enregistrement"); f.contentWindow.location.replace(aLAdresse("ensemble." + partie)); return !!await attendre(() => lieu() === "ensemble" && texte().includes("Conclusion d'essai.")); });
      await aller(page, "Préparation"); await remplir("problematique", "Saisie non enregistrée ?"); await pause(700); await recharger();
      await tenter("application rouverte : la saisie non enregistrée est proposée", async () => { await exiger(() => texte().includes("Saisie non enregistrée"), "proposition"); await clic("Reprendre"); return !!await attendre(() => champ("problematique") === "Saisie non enregistrée ?" && !doc().querySelector("form[inert]")); });
      await pause(300); await recharger(); await tenter("abandon : les données enregistrées reviennent", async () => { await clic("Abandonner"); return !!await attendre(() => !texte().includes("Saisie non enregistrée") && champ("problematique") !== "Saisie non enregistrée ?" && champ("conclusion") === "Conclusion d'essai."); });
      await tenter("vue de l'année", async () => { await aller("annee", "Vue de l'année"); return texte().includes("Comment le thème fictif 1") && texte().includes("Idée générale fictive 1"); });
      await tenter("guide disponible", async () => { await aller("guide", "Guide d'utilisation"); return doc().querySelectorAll("#ecran button").length > 10; });
      await tenter("clôture de la séance", async () => { await aller("cloture", "Clôturer la séance"); await clic("Clôturer la séance"); return !!await attendre(() => bouton("Rouvrir la séance")); });
      await tenter("aucun message d'erreur, aucune erreur technique", async () => { await aller("assistance", "Assistance et diagnostic"); return doc().getElementById("alerte").hidden && texte().includes("Aucune erreur enregistrée."); });
    } catch (e) { console.error(e); ok("parcours complet (" + (e && e.message || e) + ")", false); } finally { f.remove(); }
  }

  async function executer(dire) {
    const debut = Date.now(), lignes = [], temps = [], nonVerifies = []; await creerStockage.nettoyer(); if (Stockage.racine !== RACINE_TRAVAIL) throw new Error("Déjà dans un autocontrôle."); const avant = await empreintes(Stockage);
    for (const [k, [theme, f]] of THEMES.entries()) {
      dire(theme + " (" + (k + 1) + " sur " + (THEMES.length + 1) + ")"); const s = creerStockage("pp_essai_" + tirer() + "_"), ok = (nom, v) => lignes.push({ theme, nom, ok: !!v });
      try { await f(ok, s, creerMaintenance(s), temps); } catch (e) { console.error(e); ok("parcours complet (" + (e && e.message || e) + ")", false); } finally { await s.detruire(); } await pause(0);
    }
    dire("Écrans (" + (THEMES.length + 1) + " sur " + (THEMES.length + 1) + ")"); await ecrans((nom, v) => lignes.push({ theme: "Écrans", nom, ok: !!v }));
    await creerStockage.nettoyer(); const apres = await empreintes(Stockage); lignes.push({ theme: "Isolement", nom: "espaces de travail identiques avant et après (" + avant.length + ")", ok: JSON.stringify(avant) === JSON.stringify(apres) });
    if (indexedDB.databases) lignes.push({ theme: "Isolement", nom: "bases d'essai effacées", ok: !(await indexedDB.databases()).some(b => /^pp_essai_/.test(b.name || "")) });
    else nonVerifies.push("effacement des bases d'essai : ce navigateur ne donne pas la liste des bases"); if (!navigator.locks) nonVerifies.push("exclusion entre deux fenêtres : fonction absente de ce navigateur");
    return { date: M.maintenant(), version: V.app, code: V.code, nonVerifies, reseau: navigator.onLine, duree: Math.round((Date.now() - debut) / 1000), total: lignes.length, echecs: lignes.filter(l => !l.ok).length, lignes, temps };
  }
  /* Un seul autocontrôle à la fois, toutes fenêtres confondues : le nettoyage de l'un effacerait les bases de l'autre. */
  const lancer = dire => navigator.locks ? navigator.locks.request("pp_autocontrole", { ifAvailable: true }, v => { if (!v) throw new Error("Un autocontrôle est déjà en cours dans une autre fenêtre."); return executer(dire); }) : executer(dire);
  /* À l'ouverture de l'application : efface les restes d'un autocontrôle interrompu, sauf si un autre est en cours. */
  const nettoyer = async () => { if (navigator.locks) return navigator.locks.request("pp_autocontrole", { ifAvailable: true }, v => v ? creerStockage.nettoyer() : null); };
  function rediger(r) {
    if (!r) return ["Autocontrôle complet : non fait."]; return ["Autocontrôle complet, version " + r.version + " (" + r.code + "), le " + new Date(r.date).toLocaleString("fr-FR") + ", " + (r.reseau ? "avec réseau" : "sans réseau") + ", " + r.duree + " s : " + (r.total - r.echecs) + " réussis, " + r.echecs + " échoués",
      ...r.lignes.filter(l => !l.ok).map(l => "  ÉCHEC " + l.theme + " : " + l.nom), ...[...new Set(r.lignes.map(l => l.theme))].map(t => { const l = r.lignes.filter(x => x.theme === t); return "  " + t + " : " + l.filter(x => x.ok).length + " sur " + l.length; }), "  Temps, en millisecondes : " + r.temps.map(([t, v]) => t + " = " + v).join(" ; "), ...r.nonVerifies.map(t => "  NON VÉRIFIÉ : " + t), "  Non automatisable : voir « À la main » ci-dessous."];
  }
  return { lancer, nettoyer, rediger };
})();
