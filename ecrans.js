/* ÉCRANS — affichage de chaque espace et gestes associés. Aucune règle métier ni accès direct à la base. */
"use strict";
(() => {
  const V = self.PP_VERSION, M = Metier, { $, noeud: h, accorder, message, alerter, commande, service, chercherMaj, pret, etatMaj, definirAffichage } = Interface;
  /* Les résultats d'essais appartiennent à une version : ceux des versions précédentes ne sont jamais repris. */
  const CLE_ESSAIS = "essais_" + V.app;
  let espace, B, S = null, reference = {}, essais = {}, paquet = null, invite = null, ui = {}, tech = {};
  const parId = (n, i) => B[n].find(x => x.id === i), nomSeul = i => { const e = parId("eleve", parId("inscription", i).eleve_id); return e.prenom + " " + e.nom; };
  /* Le numéro fixe n'est montré que si deux élèves de la classe portent le même nom, sans tenir compte des accents ni des majuscules. */
  const net = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const repere = i => { const x = parId("inscription", i), n = net(nomSeul(i)); return B.inscription.some(y => y.id !== i && y.classe_id === x.classe_id && net(nomSeul(y.id)) === n) ? "n° " + x.numero : null; };
  const nomEleve = i => { const n = repere(i); return nomSeul(i) + (n ? ", " + n : ""); }, qui = i => [h("strong", {}, nomSeul(i)), repere(i) && h("span", { className: "repere" }, repere(i))];
  const dateLongue = j => { const [a, m, d] = j.split("-").map(Number); return new Date(a, m - 1, d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }); };
  const heureDe = iso => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const pluriel = (n, mot) => n + " " + mot + (n > 1 ? "s" : ""), aujourdhui = () => M.dateLocale();
  const route = () => (location.hash.slice(1) || "accueil").split("."), aller = r => { if (location.hash === "#" + r) return rafraichir(); location.hash = r; };

  /* ---------- Éléments d'écran ---------- */
  const bouton = (texte, act, data = {}, classe = "", props = {}) => h("button", { type: "button", className: classe, data: { act, ...data }, ...props }, texte);
  const lien = (texte, r, classe = "") => bouton(texte, "aller", { r }, classe);
  /* Repère « ? » : facultatif, jamais ouvert automatiquement. L'aide reste dans le bloc du titre, pour ne déplacer aucun formulaire en cours de saisie. */
  let lieu = ["accueil"];
  function titre(t, sous, retour) {
    const k = Aide.pour(...lieu), ouvert = !!k && ui.aide === k;
    return h("div", { className: "titre" }, retour && lien("‹ " + (retour[1] || "Retour"), retour[0], "retour"), h("div", { className: "tete" }, h("h1", {}, t), k && h("button", { type: "button", className: "repereAide", id: "aideEcran", data: { act: "aide", page: k }, attrs: { "aria-expanded": String(ouvert), "aria-label": "Aide de cet écran" } }, "?")), sous && h("p", { className: "aide" }, sous), ouvert && panneauAide(k));
  }
  const panneauAide = k => { const p = Aide.PAGES[k]; return h("section", { className: "panneauAide", id: "panneauAide", data: { cle: "aide" }, attrs: { "aria-label": "Aide" } }, h("strong", {}, p.titre), h("ul", {}, p.bref.map(x => h("li", {}, x))), h("div", { className: "choix" }, Aide.FORMULAIRES.includes(lieu[0]) ? h("small", {}, "Étapes détaillées : Paramètres, puis Guide d'utilisation. Terminer d'abord votre saisie : changer d'écran l'efface.") : lien("Voir les étapes", "guide." + k, "petit"), bouton("Fermer l'aide", "aide", { page: k }, "petit"))); };
  const carte = (...e) => h("section", { className: "carte" }, ...e);
  const badge = (t, c = "") => h("span", { className: "badge " + c }, t);
  const vide = t => h("p", { className: "vide" }, t);
  const tuile = (r, t, sous, c = "") => r ? bouton([h("strong", {}, t), sous && h("small", {}, sous)], "aller", { r }, "tuile " + c) : h("div", { className: "tuile avenir" }, h("strong", {}, t), h("small", {}, "À venir"));
  const liste = (id, valeur, options, change, props = {}) => h("select", { id, name: props.name || "", data: { change, valeur }, attrs: { "aria-label": props.label } }, options.map(o => o.groupe ? h("optgroup", { label: o.groupe }, o.options.map(x => opt(x, valeur))) : opt(o, valeur)));
  const opt = ([v, t], choisi) => h("option", { value: v, attrs: v === choisi ? { selected: "" } : {} }, t);
  const ligne = (gauche, sous, ...droite) => h("div", { className: "ligne" }, h("div", { className: "qui" }, Array.isArray(gauche) ? gauche : h("strong", {}, gauche), sous && h("small", {}, sous)), h("div", { className: "choix" }, ...droite));
  const ligneHaute = (...a) => { const l = ligne(...a); l.className = "ligne haute"; return l; };
  const choix = (texte, act, data, enfonce, c, label) => h("button", { type: "button", className: c, data: { act, ...data }, attrs: { "aria-pressed": String(!!enfonce), "aria-label": label } }, texte);

  /* ---------- Lecture de l'état ---------- */
  const seance = () => S && S.seance[0], observe = i => S.observation.some(o => o.inscription_id === i && o.resultat !== null);
  /* Seules les lignes rattachées à un élève de la classe ont un nom. Les autres sont signalées à part, sans identité supposée. */
  const contenuAppel = () => ({ inscription: B.inscription, seance: S.seance, correction_appel: S.correction_appel });
  const dansLaClasse = i => M.rattacheeALaClasse(contenuAppel(), i, seance().id), appelEnErreur = a => !M.appelSur(contenuAppel(), a);
  const orphelins = () => S.appel.filter(a => !dansLaClasse(a.inscription_id)), appelsSurs = () => S.appel.filter(a => !appelEnErreur(a)), aControler = () => S.appel.length - appelsSurs().length;
  const appels = () => S.appel.filter(a => dansLaClasse(a.inscription_id)).sort((a, b) => parId("inscription", a.inscription_id).ordre - parId("inscription", b.inscription_id).ordre);
  const compteRegul = () => appelsSurs().filter(a => M.aRegulariser(a, observe(a.inscription_id))).length, compteAVerifier = () => appelsSurs().filter(a => a.statut === "a_verifier").length;
  function partiesDe(classe, matiere_id) { return M.chapitres(B, classe.niveau_id, matiere_id).map(c => ({ c, p: M.parties(B, c.id) })); }
  function partieCourante() {
    const s = seance(), l = partiesDe(parId("classe", s.classe_id), s.matiere_id).flatMap(x => x.p); return (s.partie_id && parId("partie", s.partie_id)) || l[0] || null;
  }
  /* Les compteurs ne portent que sur les lignes sûres : le dire dès qu'une ligne est à contrôler. */
  function noteAppel() {
    const n = orphelins().length, e = aControler() - n; if (!n && !e) return null;
    return h("div", { className: "note", id: "appelAControler" }, h("strong", {}, "Appel incomplet : à contrôler"),
      n ? h("p", {}, n > 1 ? n + " lignes de cet appel ne sont rattachées à aucun élève de la classe." : "1 ligne de cet appel n'est rattachée à aucun élève de la classe.") : null, e ? h("p", {}, pluriel(e, "élève") + " avec un historique d'appel incohérent.") : null,
      h("p", {}, "Les compteurs n'en tiennent pas compte. Les autres élèves restent utilisables."), lien("Assistance et diagnostic", "assistance", "large"));
  }
  /* Une séance abîmée ne doit pas empêcher d'afficher les autres. */
  const seanceLisible = s => M.ligneValide("seance", s) && !!parId("classe", s.classe_id) && !!parId("matiere", s.matiere_id);
  const seancesLisibles = () => B.seance.filter(seanceLisible);
  function noteSeances() { const n = B.seance.length - seancesLisibles().length; return n ? h("div", { className: "note", id: "seancesAControler" }, h("p", {}, n > 1 ? n + " séances abîmées ne peuvent pas être affichées." : "1 séance abîmée ne peut pas être affichée."), lien("Assistance et diagnostic", "assistance", "large")) : null; }
  /* Activités proposées pour une partie : version actuelle de la préparation, plus celles déjà utilisées dans la séance. */
  function activitesDe(partie) {
    const m = M.modeles(B, M.versionCourante(B, partie.id).id).map(x => ({ cle: x.cle, titre: x.titre, ordre: x.ordre, version: x.preparation_version_id }));
    for (const a of S.activite.filter(x => x.partie_id === partie.id)) { const v = parId("activite_modele", a.activite_modele_id).preparation_version_id, e = m.find(x => x.cle === a.cle); if (e) e.version = v; else m.push({ cle: a.cle, titre: a.titre, ordre: a.ordre, version: v }); }
    return m.sort((a, b) => a.ordre - b.ordre);
  }
  function consigne(a) {
    const v = parId("preparation_version", a.version); if (a.cle === "problematique") return v.problematique; if (a.cle.startsWith("idee:")) return (M.idees(B, v.id)[a.cle.slice(5) - 1] || {}).phrase_complete;
    return M.INTRO.map(c => v[c]).filter(Boolean).join(" · ");
  }
  const actifs = (n, garde) => M.vivants(B[n]).filter(x => x.actif !== false || x.id === garde).sort((a, b) => a.ordre - b.ordre).map(x => [x.id, x.libelle]);
  const classesVivantes = () => M.vivants(B.classe).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  const horaire = s => s.debut_prevu ? s.debut_prevu + " – " + s.fin_prevue : "hors emploi du temps";

  function contexte() {
    const s = seance(), p = partieCourante();
    return h("div", { className: "contexte" }, h("div", {}, h("strong", {}, parId("classe", s.classe_id).nom + " · " + parId("matiere", s.matiere_id).libelle), h("small", {}, dateLongue(s.date_locale) + ", " + horaire(s)),
      h("small", {}, p ? parId("chapitre", p.chapitre_id).titre + " · " + p.titre : "Aucun chapitre pour ce niveau et cette matière")), s.statut === "cloturee" && badge("Clôturée", "ocre"));
  }
  const ferme = () => seance().statut === "cloturee" && h("p", { className: "note" }, "Séance clôturée : consultation seule. ", lien("Rouvrir la séance", "cloture", "texte"));

  /* ---------- Écrans ---------- */
  const E = {
    accueil() {
      const p = B.profil_enseignant[0], j = aujourdhui(), cr = M.vivants(B.creneau).filter(c => c.jour === M.jourSemaine(j) && !parId("classe", c.classe_id).archive_le).sort((a, b) => a.debut < b.debut ? -1 : 1), now = new Date(), hm = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
      const prochain = cr.find(c => c.fin > hm), du = seancesLisibles().filter(s => s.date_locale === j), ouvertes = seancesLisibles().filter(s => s.statut === "en_cours" && s.date_locale < j).sort((a, b) => a.date_locale < b.date_locale ? 1 : -1);
      const rang = s => ligne(parId("classe", s.classe_id).nom + " · " + parId("matiere", s.matiere_id).libelle, (s.date_locale === j ? "" : dateLongue(s.date_locale) + ", ") + horaire(s), bouton(s.statut === "cloturee" ? "Revoir" : "Reprendre", "reprendre", { seance: s.id }, s.statut === "cloturee" ? "" : "principal"));
      let suivant = null; if (!cr.length) for (let i = 1; i < 8 && !suivant; i++) { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i), n = d.getDay() || 7, c = M.vivants(B.creneau).filter(x => x.jour === n).sort((a, b) => a.debut < b.debut ? -1 : 1)[0]; if (c) suivant = dateLongue(M.dateLocale(d)) + ", " + c.debut + " : " + parId("classe", c.classe_id).nom; }
      const nom = [p.prenom, p.nom].filter(Boolean).join(" "), cl = classesVivantes(), mat = actifs("matiere");
      return [titre(nom ? "Bonjour, " + nom : "Bonjour", parId("annee_scolaire", p.annee_id).libelle + (p.periode_id ? " · " + parId("periode", p.periode_id).libelle : "") + (p.etablissement ? " · " + p.etablissement : "")),
        noteSeances(), !nom || !cl.length ? carte(h("h2", {}, "Premier réglage"), h("p", {}, "Complétez votre profil, vos classes et votre emploi du temps. Tout reste modifiable."), lien("Ouvrir les paramètres", "parametres", "principal large")) : null,
        carte(h("h2", {}, "Ma journée"), h("p", { className: "aide" }, dateLongue(j)),
          cr.map(c => { const s = du.find(x => x.creneau_id === c.id); return s ? rang(s) : ligne(parId("classe", c.classe_id).nom + " · " + parId("matiere", c.matiere_id).libelle, c.debut + " – " + c.fin + (c === prochain ? (c.debut <= hm ? " · cours actuel" : " · prochain cours") : ""), bouton("Commencer", "commencer", { creneau: c.id }, "principal")); }),
          du.filter(s => !s.creneau_id || !cr.some(c => c.id === s.creneau_id)).map(rang), !cr.length && !du.length ? vide("Aucun cours prévu aujourd'hui." + (suivant ? " Prochain cours : " + suivant + "." : "")) : null,
          cl.length && mat.length ? h("details", { data: { cle: "autre" } }, h("summary", {}, "Ouvrir une autre séance"), h("form", { data: { form: "autreSeance", brouillon: "1", cle: espace.id + cl.map(c => c.id + c.nom).join() + mat.join() } }, champ("Classe", liste("autreClasse", cl[0].id, cl.map(c => [c.id, c.nom]), "", { name: "classe_id" })), champ("Matière", liste("autreMatiere", mat[0][0], mat, "", { name: "matiere_id" })), h("button", { className: "principal large" }, "Ouvrir la séance"))) : null),
        ouvertes.length ? carte(h("h2", {}, "Séances non clôturées"), ouvertes.slice(0, 5).map(rang)) : null,
        h("h2", { className: "section" }, "Mes espaces"), h("div", { className: "grille" }, tuile("seance", "Ma séance", "Enseigner et observer", "bleu"), tuile("analyses", "Mes analyses", "Comprendre", "violet"), tuile("interventions", "Mes interventions", "Agir et vérifier", "vert"), tuile("traiter", "À traiter", "Ne rien oublier", "ocre"), tuile("classes", "Mes classes", "Accompagner les élèves", "sarcelle"), tuile("ressources", "Mes ressources", "Préparer et réutiliser", "gris")),
        h("h2", { className: "section" }, "Organisation"), h("div", { className: "grille" }, tuile("config.creneau", "Mon emploi du temps", "Créneaux de la semaine"), tuile("parametres", "Paramètres", "Configuration et sauvegardes"))];
    },
    seance() {
      if (!seance()) { const l = seancesLisibles().sort((a, b) => a.ouverte_le < b.ouverte_le ? 1 : -1).slice(0, 10); return [titre("Ma séance", "Aucune séance ouverte."), noteSeances(), carte(h("h2", {}, "Séances récentes"), l.length ? l.map(s => ligne(parId("classe", s.classe_id).nom + " · " + parId("matiere", s.matiere_id).libelle, dateLongue(s.date_locale) + ", " + horaire(s), bouton(s.statut === "cloturee" ? "Revoir" : "Reprendre", "reprendre", { seance: s.id }))) : vide("Ouvrir une séance depuis Ma journée."), lien("Aller à Ma journée", "accueil", "principal large"))]; }
      const av = compteAVerifier(), r = compteRegul(), fam = (cle, t, c, ouvert, ...x) => h("details", { className: "famille " + c, open: ouvert, data: { cle } }, h("summary", {}, t), h("div", { className: "grille" }, ...x));
      return [titre("Ma séance"), contexte(), ferme(), noteAppel(), noteProgression(),
        fam("f1", "Gestion de classe", "bleu", true, tuile("appel", "Appel / Retards", aControler() ? "Appel incomplet : à contrôler" : av ? pluriel(av, "élève") + " à vérifier" : "Appel complet"), tuile(null, "Incidents / Carnets"), tuile(null, "Valorisation / Bonus-Malus"), tuile(null, "Matériel / Cahiers")),
        fam("f2", "Apprentissages", "vert", true, tuile(null, "Questions flash"), tuile(null, "Participation orale"), tuile("ecrit", "Travail écrit", "Une activité, un geste par élève"), tuile(null, "Évaluation")),
        fam("f3", "Suivi pédagogique", "violet", false, tuile("progression", "Progression du cours", "Statut de chaque partie"), tuile(null, "Remédiation"), tuile(null, "Besoins particuliers"), tuile(null, "Mémo")),
        fam("f4", "Fin de séance", "ocre", true, tuile("retards", "Régulariser les retards", r ? pluriel(r, "situation") + " à compléter" : pluriel(appelsSurs().filter(a => a.statut === "absent").length, "absent")), tuile(null, "Carnets / Entretiens"), tuile(null, "Bilan PACTE"), tuile("cloture", seance().statut === "cloturee" ? "Rouvrir la séance" : "Clôturer la séance")),
        bouton("Changer de séance", "quitterSeance", {}, "large")];
    },
    appel() {
      const n = s => appelsSurs().filter(a => a.statut === s).length, s = seance(), manque = M.inscrits(B, s.classe_id, s.date_locale).filter(i => !S.appel.some(a => a.inscription_id === i.id)).length;
      return [titre("Appel", null, ["seance", "Ma séance"]), contexte(), ferme(), noteAppel(), h("div", { className: "compteurs" }, ["present", "absent", "retard", "a_verifier"].map(k => h("div", {}, h("strong", {}, String(n(k))), h("small", {}, M.PRESENCES[k])))),
        carte(manque && orphelins().length ? h("p", { className: "aide" }, pluriel(manque, "élève") + (manque > 1 ? " inscrits n'ont" : " inscrit n'a") + " pas de ligne d'appel. Ajout impossible tant que l'appel est à contrôler.") : manque && s.statut === "en_cours" ? bouton("Ajouter " + pluriel(manque, "nouvel inscrit").replace("nouvel inscrits", "nouveaux inscrits"), "completer", {}, "large") : null, n("a_verifier") ? bouton("Marquer présents les élèves à vérifier", "tousPresents", {}, "large") : null,
          appels().length ? appels().map(a => { const nom = nomEleve(a.inscription_id), d = { ins: a.inscription_id, nom }; return ligne(qui(a.inscription_id), etatSur(a), choix("P", "pointer", { ...d, statut: "present" }, a.statut === "present", "r0", nom + " : présent"), choix("A", "pointer", { ...d, statut: "absent" }, a.statut === "absent", "r2", nom + " : absent"), bouton("Annuler", "annulerAppel", d, "petit", { disabled: a.revision < 2 && !appelEnErreur(a), ariaLabel: nom + " : annuler la dernière modification" })); }) : vide(S.appel.length ? "Aucun élève identifiable dans cet appel." : "Aucun élève inscrit dans cette classe.")),
        lien("Régulariser les retards", "retards", "large")];
    },
    retards() {
      const l = appels().filter(a => ["absent", "retard"].includes(a.statut)), flag = a => !appelEnErreur(a) && M.aRegulariser(a, observe(a.inscription_id)); l.sort((a, b) => flag(b) - flag(a));
      return [titre("Régulariser les retards", "À la fin du cours, d'après les carnets.", ["seance", "Ma séance"]), contexte(), ferme(), noteAppel(), carte(l.length ? l.map(a => {
        const nom = nomEleve(a.inscription_id), d = { ins: a.inscription_id, nom }, autre = a.statut === "retard" && ![5, 10].includes(a.retard_min);
        return h("div", { data: { cle: a.inscription_id } }, flag(a) ? badge(a.arrivee_constatee ? "Arrivé : retard à préciser" : "Absent, mais travail observé : à vérifier", "ocre") : null, ligneHaute(qui(a.inscription_id), etatSur(a), choix("Absent", "retard", { ...d, min: "" }, a.statut === "absent" && !a.arrivee_constatee, "r2", nom + " : absent"), choix("5 min", "retard", { ...d, min: 5 }, a.retard_min === 5, "r1", nom + " : retard de 5 minutes"), choix("10 min", "retard", { ...d, min: 10 }, a.retard_min === 10, "r1", nom + " : retard de 10 minutes"), choix("Autre", "ouvrirAutre", d, autre, "r1", nom + " : autre durée")),
          ui.autre === a.inscription_id ? h("form", { className: "apercu", data: { form: "autreRetard", ins: a.inscription_id, nom, brouillon: "1", cle: a.inscription_id + a.revision } }, champ("Durée du retard, en minutes", h("input", { name: "minutes", type: "number", min: "1", max: "240", required: true, inputMode: "numeric", attrs: { value: a.retard_min || "" } })), champ("Heure d'arrivée, si elle est connue (facultatif)", h("input", { name: "heure", type: "time", attrs: { value: a.heure_arrivee_connue || "" } })), champ("Motif (facultatif)", h("input", { name: "motif", maxLength: 200, attrs: { value: a.motif || "" } })), h("button", { className: "principal large" }, "Enregistrer le retard"), bouton("Fermer", "ouvrirAutre", d, "large")) : null);
      }) : vide("Aucun absent ni retardataire dans l'appel.")), h("p", { className: "aide" }, "La durée est notée sans déduire d'heure d'arrivée. L'heure affichée après « saisi à » est celle de votre saisie.")];
    },
    ecrit() {
      const s = seance(), classe = parId("classe", s.classe_id), tout = partiesDe(classe, s.matiere_id), p = partieCourante();
      if (!p) return [titre("Travail écrit", null, ["seance", "Ma séance"]), contexte(), carte(vide("Créer d'abord un chapitre pour " + parId("niveau", classe.niveau_id).libelle + " en " + parId("matiere", s.matiere_id).libelle + "."), lien("Ouvrir les chapitres", "chapitres", "principal large"))];
      const acts = activitesDe(p), act = acts.find(a => a.cle === s.cle_activite) || acts[0], reelle = S.activite.find(a => a.partie_id === p.id && a.cle === act.cle), res = i => { const o = reelle && S.observation.find(x => x.activite_id === reelle.id && x.inscription_id === i); return o ? o.resultat : null; };
      const obsDe = i => reelle && S.observation.find(x => x.activite_id === reelle.id && x.inscription_id === i), suite = i => { const o = obsDe(i); return o ? M.parcours(o, S.historique.filter(x => x.observation_id === o.id)) : null; };
      const der = ui.derniere, od = der && der.partie === p.id && der.cle === act.cle && obsDe(der.ins), annulable = !!od && od.revision === der.revision;
      /* Une observation non rattachable pourrait être celle de tout élève sans observation ici. */
      const orpheline = !!reelle && S.observation.some(x => x.activite_id === reelle.id && !dansLaClasse(x.inscription_id)), douteux = i => orpheline && !obsDe(i);
      const ap = appels(), surs = ap.filter(a => { const st = suite(a.inscription_id); return !appelEnErreur(a) && !(st && st.erreur) && !douteux(a.inscription_id); }), doutes = ap.length - surs.length, nbObs = surs.filter(a => res(a.inscription_id)).length, nbAbs = surs.filter(a => !res(a.inscription_id) && a.statut === "absent" && !a.arrivee_constatee).length, texte = consigne(act), groupes = tout.map(x => ({ groupe: x.c.titre, options: x.p.map(y => [y.id, y.titre]) })); if (!tout.some(x => x.p.includes(p))) groupes.push({ groupe: "Partie archivée", options: [[p.id, p.titre]] });
      return [titre("Travail écrit", null, ["seance", "Ma séance"]), contexte(), ferme(), noteAppel(), orpheline ? h("div", { className: "note", id: "observationAControler" }, h("p", {}, "Une observation de cette activité n'est rattachée à aucun élève de la classe. Les élèves sans observation ici ne peuvent pas être notés."), lien("Assistance et diagnostic", "assistance", "large")) : null, carte(champ("Partie du chapitre", liste("partie", p.id, groupes, "partie")), champ("Activité observée", liste("activite", act.cle, acts.map(a => [a.cle, a.titre]), "activite")), texte ? h("p", { className: "aide" }, texte) : null),
        carte(h("div", { className: "barre" }, h("p", { className: "bilan" }, pluriel(nbObs, "observé") + " · " + (surs.length - nbObs - nbAbs) + " non observé" + (surs.length - nbObs - nbAbs > 1 ? "s" : "") + " · " + nbAbs + " ABS" + (doutes ? " · " + doutes + " à contrôler" : "")), h("small", { id: "derniere" }, annulable ? "Dernière saisie : " + der.valeur + ", " + der.nom : "Aucune saisie à annuler"), bouton("Annuler", "annulerSaisie", {}, "petit", { id: "annulerSaisie", disabled: !annulable, ariaLabel: "Annuler la dernière saisie" })), ap.length ? ap.map(a => {
          const nom = nomEleve(a.inscription_id), r = res(a.inscription_id), o = obsDe(a.inscription_id), d = { ins: a.inscription_id, nom, partie: p.id, cle: act.cle, depuis: o ? o.revision : 0 }, st = suite(a.inscription_id), ouvert = ui.parcours === a.inscription_id;
          const detail = (appelEnErreur(a) ? "Appel incohérent, saisie impossible" : st && st.erreur ? "Historique incohérent" : douteux(a.inscription_id) ? "Observation à contrôler, saisie impossible" : st && st.valides.length > 1 ? st.valides.map(x => x.nouvelle_valeur).join(" → ") : r ? "Observé" : "Non observé"), nomB = sous => h("button", { type: "button", className: "nomEleve", data: { act: "parcours", ins: a.inscription_id }, attrs: { "aria-expanded": String(ouvert) } }, qui(a.inscription_id), h("small", {}, sous));
          const avec = l => h("div", { data: { cle: a.inscription_id } }, l, ouvert ? panneau(d, st, s) : null);
          if (a.statut === "absent" && !a.arrivee_constatee) return avec(ligne([nomB(r ? "Absent, mais observé : " + r : appelEnErreur(a) ? detail : "Absent à l'appel")], null, badge("ABS", "rouge"), bouton("Arrivé", "arrivee", d, "petit", { ariaLabel: nom + " est arrivé" })));
          return avec(ligne([nomB(detail + (appelEnErreur(a) ? "" : a.arrivee_constatee ? " · retard à régulariser" : a.statut === "retard" ? " · retard " + a.retard_min + " min" : ""))], null, M.RESULTATS.map((v, k) => choix(v, "observer", { ...d, valeur: v }, r === v, "r" + k, nom + " : " + v))));
        }) : vide(S.appel.length ? "Aucun élève identifiable dans cet appel." : "Aucun élève dans l'appel.")), h("p", { className: "aide", id: "legende" }, Aide.PAGES.ecrit.bref[0])];
    },
    progression(classe_id) {
      const s = seance(), c = parId("classe", classe_id || (s && s.classe_id)); if (!c) return [titre("Progression du cours"), carte(vide("Choisir une classe."), lien("Mes classes", "classes", "principal large"))];
      const mats = classe_id || !s ? M.vivants(B.matiere) : [parId("matiere", s.matiere_id)], blocs = mats.flatMap(m => partiesDe(c, m.id).map(x => ({ m, ...x })));
      return [titre("Progression du cours", c.nom, classe_id ? ["classe." + classe_id, c.nom] : ["seance", "Ma séance"]), !classe_id && contexte(), !classe_id && ferme(), blocs.length ? blocs.map(x => carte(h("h2", {}, x.c.titre), h("p", { className: "aide" }, x.m.libelle), x.p.map((p, i) => h("div", { className: "champ" }, h("label", { htmlFor: "pg" + i + x.c.id }, p.titre), h("select", { id: "pg" + i + x.c.id, disabled: (!classe_id && !!s && s.statut === "cloturee") || progressionEnErreur(c.id, p.id), data: { change: "progression", classe: c.id, partie: p.id, valeur: M.statutProgression(B, c.id, p.id), seance: !classe_id && s ? s.id : null } }, Object.entries(M.PROGRESSIONS).map(o => opt(o, M.statutProgression(B, c.id, p.id)))), progressionEnErreur(c.id, p.id) ? h("small", { className: "erreur" }, "Historique incohérent : modification impossible. Voir Paramètres, puis Assistance et diagnostic.") : null)))) : carte(vide("Aucun chapitre pour ce niveau."), lien("Ouvrir les chapitres", "chapitres", "principal large")), h("p", { className: "aide" }, "La progression est propre à cette classe. Elle ne dépend pas de la préparation du cours.")];
    },
    cloture() {
      const s = seance(), f = s.statut === "cloturee", av = compteAVerifier(), r = compteRegul(), p = partieCourante();
      return [titre(f ? "Séance clôturée" : "Clôturer la séance", f ? "Clôturée à " + heureDe(s.cloturee_le) + "." : "Possible même si des éléments restent à compléter : ils sont conservés.", ["seance", "Ma séance"]), contexte(), noteAppel(),
        carte(ligne("Appel", aControler() ? "Incomplet : à contrôler" : av ? pluriel(av, "élève") + " à vérifier" : "Complet", lien("Ouvrir", "appel")), ligne("Retards", r ? pluriel(r, "situation") + " à compléter" : "Rien à compléter", lien("Ouvrir", "retards")), ligne("Progression", p ? p.titre + " : " + (progressionEnErreur(s.classe_id, p.id) ? "à contrôler" : M.PROGRESSIONS[M.statutProgression(B, s.classe_id, p.id)] || "à contrôler") : "Aucun chapitre", lien("Ouvrir", "progression"))),
        f ? bouton("Rouvrir la séance", "rouvrir", {}, "principal large") : bouton("Clôturer la séance", "cloturer", {}, "principal large")];
    },
    analyses: () => avenir("Mes analyses", "Comprendre les résultats", ["Bilans individuels et collectifs", "Compétences et épreuves", "Mémorisation", "PACTE", "Équité et couverture", "Progression par classe"]),
    interventions: () => avenir("Mes interventions", "Agir puis vérifier", ["Remédiation", "Groupes", "Adaptations", "Suivi éducatif"]),
    traiter: () => avenir("À traiter", "Ne rien oublier", ["Saisies Pronote", "Retenues", "Rattrapages", "Corrections", "Réunions et rappels"]),
    classes: () => [titre("Mes classes"), carte(classesVivantes().length ? classesVivantes().map(c => ligne(c.nom, parId("niveau", c.niveau_id).libelle + " · " + pluriel(M.inscrits(B, c.id, aujourdhui()).length, "élève") + " inscrit" + (M.inscrits(B, c.id, aujourdhui()).length > 1 ? "s" : ""), lien("Ouvrir", "classe." + c.id))) : vide("Aucune classe."), lien("Gérer les classes", "config.classe", "large")), h("div", { className: "grille" }, ["Fiches individuelles", "Plans de classe", "Bilans et conseils", "Import des listes"].map(t => tuile(null, t)))],
    classe(i) {
      const c = parId("classe", i); if (!c) return E.classes(); const l = B.inscription.filter(x => x.classe_id === i).sort((a, b) => a.ordre - b.ordre);
      return [titre(c.nom, parId("niveau", c.niveau_id).libelle, ["classes", "Mes classes"]), carte(h("h2", {}, "Élèves fictifs"), l.map(x => ligne([h("strong", {}, nomSeul(x.id))], "N° interne " + x.numero + (x.date_entree ? " · entrée le " + x.date_entree.split("-").reverse().join("/") : "") + (x.statut === "inactive" ? " · inscription inactive" + (x.date_sortie ? " depuis le " + x.date_sortie.split("-").reverse().join("/") : "") : ""), bouton(x.statut === "active" ? "Désactiver" : "Réactiver", "inscription", { ins: x.id, active: x.statut === "active" ? "" : "1" }, "petit"))), l.length ? null : vide("Aucun élève."), bouton("Ajouter un élève fictif", "ajouterEleve", { classe: i }, "large"), h("p", { className: "aide" }, "Le nom est créé automatiquement. Cette version n'accepte aucun nom réel. Une inscription inactive n'apparaît pas dans un nouvel appel ; les anciennes séances sont conservées. Le numéro interne ne change jamais et n'est pas le numéro de Pronote.")), lien("Progression du cours", "progression." + i, "large")];
    },
    ressources: () => [titre("Mes ressources"), h("div", { className: "grille" }, tuile("chapitres", "Chapitres et parties", "Introduction, problématique, idées"), ["Programmes officiels", "Programmations", "Banque de documents", "Méthodologie", "Fiches de révision", "Questions flash", "Évaluations et barèmes", "Dossier d'inspection"].map(t => tuile(null, t)))],
    chapitres() {
      const l = M.vivants(B.chapitre).sort((a, b) => a.ordre - b.ordre), niv = actifs("niveau"), mat = actifs("matiere"), arch = B.chapitre.filter(c => c.archive_le);
      return [titre("Chapitres et parties", null, ["ressources", "Mes ressources"]), carte(l.length ? l.map(c => ligne(c.titre, parId("niveau", c.niveau_id).libelle + " · " + parId("matiere", c.matiere_id).libelle + " · " + pluriel(M.parties(B, c.id).length, "partie"), lien("Ouvrir", "chapitre." + c.id))) : vide("Aucun chapitre.")),
        carte(h("h2", {}, "Nouveau chapitre"), niv.length && mat.length ? h("form", { data: { form: "chapitre", brouillon: "1", cle: "n" + l.length + niv.join() + mat.join() } }, champ("Titre", h("input", { name: "titre", required: true, maxLength: 200 })), champ("Niveau", liste("chNiveau", niv.at(-1)[0], niv, "", { name: "niveau_id" })), champ("Matière", liste("chMatiere", mat[0][0], mat, "", { name: "matiere_id" })), champ("Nombre de parties", h("input", { name: "nombre", type: "number", min: "1", max: "20", required: true, inputMode: "numeric", attrs: { value: "3" } })), h("button", { className: "principal large" }, "Créer le chapitre")) : vide("Activer d'abord un niveau et une matière dans les paramètres.")),
        arch.length ? carte(h("h2", {}, "Chapitres archivés"), arch.map(c => ligne(c.titre, null, bouton("Restaurer", "archiver", { table: "chapitre", id: c.id, oui: "" }, "petit")))) : null];
    },
    chapitre(i) {
      const c = parId("chapitre", i); if (!c) return E.chapitres(); const l = M.parties(B, i), arch = B.partie.filter(p => p.chapitre_id === i && p.archive_le);
      return [titre(c.titre, parId("niveau", c.niveau_id).libelle + " · " + parId("matiere", c.matiere_id).libelle, ["chapitres", "Chapitres"]), carte(h("h2", {}, pluriel(l.length, "partie")), l.map((p, k) => { const v = M.versionCourante(B, p.id); return h("div", { className: "bloc", data: { cle: p.id } }, h("strong", {}, p.titre), h("small", {}, (v.problematique ? "Problématique renseignée" : "Problématique à renseigner") + " · " + pluriel(M.idees(B, v.id).length, "idée") + " · version " + v.numero_version), h("div", { className: "choix" }, lien("Préparer", "preparation." + p.id, "petit"), bouton("↑", "deplacer", { partie: p.id, sens: -1 }, "petit", { disabled: !k, ariaLabel: "Monter " + p.titre }), bouton("↓", "deplacer", { partie: p.id, sens: 1 }, "petit", { disabled: k === l.length - 1, ariaLabel: "Descendre " + p.titre }), bouton("Archiver", "archiver", { table: "partie", id: p.id, oui: "1" }, "petit", { disabled: l.length < 2 }))); }),
        h("form", { data: { form: "partie", chapitre: i, brouillon: "1", cle: "p" + B.partie.length } }, champ("Ajouter une partie", h("input", { name: "titre", required: true, maxLength: 200, attrs: { value: "Partie " + (l.length + 1) } })), h("button", { className: "large" }, "Ajouter la partie"))),
        arch.length ? carte(h("h2", {}, "Parties archivées"), arch.map(p => ligne(p.titre, null, bouton("Restaurer", "archiver", { table: "partie", id: p.id, oui: "" }, "petit")))) : null,
        carte(h("form", { data: { form: "config", table: "chapitre", id: i, brouillon: "1", cle: "t" + c.revision } }, champ("Titre du chapitre", h("input", { name: "titre", required: true, maxLength: 200, attrs: { value: c.titre } })), h("button", { className: "large" }, "Renommer le chapitre")), bouton("Archiver le chapitre", "archiver", { table: "chapitre", id: i, oui: "1", vers: "chapitres" }, "large"))];
    },
    preparation(i) {
      const p = parId("partie", i); if (!p) return E.chapitres(); const v = M.versionCourante(B, i), l = M.idees(B, v.id), noms = { intro_quoi: "Quoi ?", intro_quand: "Quand ?", intro_qui: "Qui ?", intro_ou: "Où ?", intro_pourquoi: "Pourquoi ? (facultatif)" };
      return [titre("Préparation", parId("chapitre", p.chapitre_id).titre + " · version " + v.numero_version, ["chapitre." + p.chapitre_id, "Chapitre"]), h("form", { data: { form: "preparation", partie: i, brouillon: "1", cle: v.id + v.revision + "." + p.revision } },
        carte(champ("Titre de la partie", h("input", { name: "titre", required: true, maxLength: 200, attrs: { value: p.titre } }))), carte(h("h2", {}, "Introduction"), M.INTRO.map(c => champ(noms[c], h("input", { name: c, maxLength: 500, attrs: { value: v[c] } })))), carte(champ("Problématique", h("textarea", { name: "problematique", rows: 3, maxLength: 1000 }, v.problematique))),
        carte(h("h2", {}, "Idées générales"), h("div", { id: "idees" }, l.map((x, k) => idee(x.phrase_complete, k + 1))), bouton("Ajouter une idée", "ajouterIdee", {}, "large"), bouton("Retirer la dernière idée", "retirerIdee", {}, "large")), h("button", { className: "principal large" }, "Enregistrer la préparation")), h("p", { className: "aide" }, "Si cette préparation a déjà servi en séance, une nouvelle version est créée. Les observations passées gardent l'ancienne.")];
    },
    parametres: () => [titre("Paramètres"), h("div", { className: "grille" }, tuile("profil", "Profil enseignant", [B.profil_enseignant[0].prenom, B.profil_enseignant[0].nom].filter(Boolean).join(" ") || "À compléter"), tuile("config.annee_scolaire", "Année scolaire", parId("annee_scolaire", B.profil_enseignant[0].annee_id).libelle), Object.entries(CONF).filter(([k]) => k !== "annee_scolaire").map(([k, c]) => tuile("config." + k, c.titre, pluriel(M.vivants(B[k]).filter(x => x.actif !== false).length, "actif").replace(/^(\d+) actif(s?)$/, (_, n, s) => n + " " + (c.f ? "active" : "actif") + s))), tuile("guide", "Guide d'utilisation", "Une page courte par tâche"), tuile("sauvegarde", "Sauvegarde et espaces", espace.libelle), tuile("essais", "Essais et version", "Version " + V.app), tuile("assistance", "Assistance et diagnostic", "Contrôle, rapport, récupération"), tuile(null, "Verrouillage et protection"))],
    profil() {
      const p = B.profil_enseignant[0], per = M.vivants(B.periode).filter(x => x.annee_id === p.annee_id).sort((a, b) => a.ordre - b.ordre);
      return [titre("Profil enseignant", "Aucun nom réel n'est nécessaire pour les essais.", ["parametres", "Paramètres"]), carte(h("form", { data: { form: "config", table: "profil_enseignant", id: p.id, brouillon: "1", cle: "" + p.revision + per.map(x => x.libelle) } }, ["prenom:Prénom", "nom:Nom", "etablissement:Établissement (facultatif)"].map(x => { const [c, t] = x.split(":"); return champ(t, h("input", { name: c, maxLength: 100, autocomplete: "off", attrs: { value: p[c] } })); }), champ("Période en cours", liste("prPeriode", p.periode_id || "", [["", "Non précisée"], ...per.map(x => [x.id, x.libelle])], "", { name: "periode_id" })), h("button", { className: "principal large" }, "Enregistrer")))];
    },
    config(table) {
      const c = CONF[table]; if (!c) return E.parametres(); const l = B[table].filter(x => !x.archive_le).sort(c.tri || ((a, b) => a.ordre - b.ordre)), arch = B[table].filter(x => x.archive_le), ed = ui.edition && ui.edition.table === table ? ui.edition : null;
      const formulaire = o => h("form", { className: "apercu", data: { form: "config", table, id: o ? o.id : "", brouillon: "1", cle: (o ? o.id + o.revision : "n" + B[table].length) } }, c.champs(o || {}).map(([n, t, type, opts, req = true]) => champ(t, type === "liste" ? liste("cf_" + n, (o && String(o[n])) || opts[0][0], opts, "", { name: n }) : h("input", { name: n, type, required: req, maxLength: 100, attrs: { value: (o && o[n]) || "" } }))), h("button", { className: "principal large" }, "Enregistrer"), bouton("Fermer", "editer", { table, id: "" , fermer: "1" }, "large"));
      const pret = !c.besoin || c.besoin();
      return [titre(c.titre, c.aide, ["parametres", "Paramètres"]), carte(l.map(x => h("div", { data: { cle: x.id } }, ligne(c.nom(x), c.sous && c.sous(x), "actif" in x ? choix(x.actif ? (c.f ? "Active" : "Actif") : (c.f ? "Inactive" : "Inactif"), "activer", { table, id: x.id, oui: x.actif ? "" : "1" }, x.actif, "r0 petit", c.nom(x) + " : " + (x.actif ? "désactiver" : "activer")) : null, bouton("Modifier", "editer", { table, id: x.id }, "petit"), c.archive ? bouton("Archiver", "archiver", { table, id: x.id, oui: "1" }, "petit") : null), ed && ed.id === x.id ? formulaire(x) : null)), l.length ? null : vide("Aucun élément."),
        c.fixe ? null : ed && !ed.id ? formulaire(null) : pret ? bouton(c.ajout, "editer", { table, id: "" }, "large") : vide(c.manque)), arch.length ? carte(h("h2", {}, "Archives"), arch.map(x => ligne(c.nom(x), null, bouton("Restaurer", "archiver", { table, id: x.id, oui: "" }, "petit")))) : null];
    },
    guide(k) {
      const p = Object.hasOwn(Aide.PAGES, k || "") ? Aide.PAGES[k] : null;
      if (!p) return [titre("Guide d'utilisation", "Version " + V.app + ". Disponible hors connexion.", ["parametres", "Paramètres"]), Aide.GROUPES.map(([g, l]) => carte(h("h2", {}, g), l.map(x => lien(Aide.PAGES[x].titre, "guide." + x, "large gauche")))), h("p", { className: "aide" }, "Le guide décrit uniquement les fonctions de cette version. Dans un écran, le repère « ? » ouvre une aide courte.")];
      return [titre(p.titre, null, ["guide", "Guide"]), carte(h("h2", {}, "Étapes"), h("ol", { className: "etapes" }, p.etapes.map(x => h("li", {}, x)))), carte(h("h2", {}, "Exemple"), h("p", {}, p.exemple)), carte(h("h2", {}, "À savoir"), h("ul", { className: "savoir" }, p.bref.map(x => h("li", {}, x)))), p.seance ? h("p", { className: "aide", id: "seanceRequise" }, "Une séance doit être ouverte : la commencer ou la reprendre depuis l'accueil.") : null, lien(p.bouton, p.ecran, "principal large"), k !== "probleme" ? lien("Que faire en cas de problème", "guide.probleme", "large") : null];
    },
    sauvegarde() {
      return [titre("Sauvegarde et espaces", "Chaque espace a ses propres données.", ["parametres", "Paramètres"]), carte(champ("Espace ouvert", liste("espace", espace.id, ui.espaces.map(e => [e.id, e.libelle]), "espace")), h("p", { className: "bilan" }, "Code de toutes les données : ", h("strong", { id: "codeComplet" }, tech.complet)), bouton("Sauvegarder cet espace", "sauver", {}, "principal large", { id: "sauver" }), h("p", { className: "aide" }, "Fichier non chiffré : données fictives uniquement. Vérifier qu'il se trouve bien dans Téléchargements.")),
        carte(h("h2", {}, "Restaurer"), choixFichier()), carteCreer()];
    },
    assistance() {
      const c = ui.controles, j = ui.journal || [];
      return [titre("Assistance et diagnostic", "Contrôler ne modifie aucune donnée.", ["parametres", "Paramètres"]), carte(h("h2", {}, "Version"), h("p", {}, "Application " + V.app + ", schéma des données " + V.schema + ", code " + V.code)),
        carte(h("h2", {}, "Intégrité des données"), bouton("Contrôler tous les espaces", "controler", {}, "principal large", { id: "controler" }), c ? h("div", { id: "controles" }, c.map(etatEspace)) : null),
        carteRapport(), carteSecours(ui.espaces || []),
        carte(h("h2", {}, "Erreurs techniques"), j.length ? h("ul", { id: "journal" }, j.slice(-10).reverse().map(l => h("li", {}, new Date(l.date).toLocaleString("fr-FR") + " · " + [l.operation, l.type, l.code !== "aucun" && l.code].filter(Boolean).join(" · ")))) : vide("Aucune erreur enregistrée."), h("p", { className: "aide" }, "Conservées sur cet appareil, 50 au plus, sans nom ni texte saisi.")),
        carte(h("h2", {}, "Récupérer des données"), h("p", {}, "Restaurer une sauvegarde crée un nouvel espace. Les espaces existants sont conservés."), lien("Sauvegarde et espaces", "sauvegarde", "large"), h("p", { className: "note" }, "Effacer les données ou désinstaller l'application n'est jamais une première solution."))];
    },
    /* Affiché quand aucun espace n'est ouvert : tout reste possible sans rien effacer. */
    recuperation() {
      return [carte(h("h2", {}, "Restaurer une sauvegarde"), h("p", {}, "Un nouvel espace est créé. L'espace qui ne s'ouvre pas est conservé."), choixFichier()), carteCreer(), carteSecours(ui.espaces || []), carteRapport()];
    },
    essais() {
      const l = [[tech.installee, "Ouverte comme application", "Ouverte dans le navigateur"], [tech.hors, "Prête hors connexion", "Pas encore prête hors connexion"], [tech.persistant, "Stockage protégé par Chrome", "Stockage non protégé par Chrome"]];
      const cmp = (r, c) => !r ? "Aucun code mémorisé" : r === c ? "✓ Identique au code mémorisé (" + r + ")" : "Différent du code mémorisé (" + r + ")", cl = (r, c) => "comparaison " + (!r ? "" : r === c ? "bon" : "attention");
      return [titre("Essais et version", "Version " + V.app + " · schéma " + V.schema, ["parametres", "Paramètres"]), carte(h("h2", {}, "Mise à jour"), h("p", { id: "etatMaj", attrs: { role: "status" } }, etatMaj.texte || "Aucune recherche effectuée."), bouton("Rechercher une mise à jour", "chercher", {}, "large", { id: "chercher" }), invite && !tech.installee ? bouton("Installer l'application", "installer", {}, "principal large") : null, h("ul", {}, l.map(([ok, a, b]) => h("li", { className: ok ? "bon" : "attention" }, ok ? "✓ " + a : "○ " + b)))),
        carte(h("h2", {}, "Codes de contrôle"), h("p", {}, "Résultats du travail écrit"), h("div", { className: "code", id: "code" }, tech.resultats), h("p", { className: cl(reference.resultats, tech.resultats), id: "comparaison" }, cmp(reference.resultats, tech.resultats)), h("p", {}, "Toutes les données"), h("div", { className: "code" }, tech.complet), h("p", { className: cl(reference.complet, tech.complet) }, cmp(reference.complet, tech.complet)), bouton("Mémoriser ces codes", "memoriser", {}, "principal large", { id: "memoriser" })),
        carte(h("h2", {}, "Essais sur l'appareil"), ESSAIS.map(([c, t, d], i) => h("div", { className: "bloc" }, h("strong", {}, i + 1 + ". " + t), h("small", {}, d), h("div", { className: "choix" }, ["Réussi", "Échec"].map((r, k) => choix(r, "essai", { essai: c, res: r }, essais[c] === r, k ? "r2 petit" : "r0 petit"))))), bouton("Essayer l'écran de récupération", "simuler", {}, "large", { id: "simuler" }), bouton("Autocontrôle des fichiers abîmés", "auto", {}, "large", { id: "auto" }), h("ul", { id: "autoResultat" }, (ui.auto || []).map(([t, ok]) => h("li", { className: ok ? "bon" : "erreur" }, (ok ? "✓ " : "✗ ") + t))), bouton("Copier le rapport", "copier", {}, "principal large", { id: "copier" }), ui.rapport ? h("textarea", { id: "rapport", rows: 14, readOnly: true, attrs: { "aria-label": "Rapport" } }, ui.rapport) : null, ui.rapport ? bouton("Sélectionner tout le texte", "selectionner", { cible: "rapport" }, "large") : null)];
    }
  };
  const choixFichier = () => [h("label", { className: "bouton" }, "Choisir une sauvegarde", h("input", { id: "fichier", type: "file", data: { change: "fichier" } })), paquet ? h("div", { className: "apercu", id: "apercu" }, paquet.lignes.map((l, i) => h("p", {}, i ? l : h("strong", {}, l))), bouton(paquet.deja ? "Ouvrir cet espace" : "Restaurer dans un nouvel espace", "restaurer", {}, "principal large", { id: "restaurer" })) : null];
  const carteCreer = () => carte(h("h2", {}, "Créer un espace d'essai"), h("div", { className: "champ" }, Object.entries(M.JEUX).map(([k, j]) => bouton(j[0], "creerEspace", { jeu: k }, "large"))));
  const etatEspace = r => h("div", { className: "bloc" }, h("strong", {}, r.espace.libelle), h("p", { className: r.etat === "sain" ? "bon" : "erreur" }, (r.etat === "sain" ? "✓ " : "✗ ") + pluriel(r.lignes, "ligne") + ", " + Assistance.ETATS[r.etat]), r.etat === "sain" && r.version < V.schema ? h("small", {}, "Schéma " + r.version + " : mise à niveau à la prochaine ouverture.") : null,
    r.illisibles || r.inconnu ? h("small", {}, r.inconnu ? "Des lignes sont illisibles, leur nombre est inconnu." : pluriel(r.illisibles, "ligne") + " illisible" + (r.illisibles > 1 ? "s" : "") + ".") : null, r.anomalies.length ? h("ul", {}, [...new Set(r.anomalies)].slice(0, 5).map(a => h("li", {}, a))) : null);
  const carteRapport = () => carte(h("h2", {}, "Rapport de diagnostic"), h("p", {}, "Peut être transmis pour assistance. Il ne contient aucun nom, aucun texte saisi et aucun résultat individuel."), bouton("Copier le rapport de diagnostic", "diagnostic", {}, "large", { id: "diagnostic" }), ui.diagnostic ? h("textarea", { id: "texteDiagnostic", rows: 12, readOnly: true, attrs: { "aria-label": "Rapport de diagnostic" } }, ui.diagnostic) : null, ui.diagnostic ? bouton("Sélectionner tout le texte", "selectionner", { cible: "texteDiagnostic" }, "large") : null);
  const carteSecours = l => h("section", { className: "carte prive" }, h("h2", {}, "Export de secours — privé"), h("p", {}, "Pour un espace qui ne s'ouvre plus. Fermer d'abord les autres fenêtres de l'application. Le fichier contient les données de l'espace : ne jamais l'envoyer pour un diagnostic."), l.map(e => bouton("Exporter « " + e.libelle + " »", "secours", { espace: e.id }, "large")), ui.secours ? h("div", { className: "apercu", id: "resumeSecours" }, ui.secours.map(t => h("p", {}, t))) : null, h("p", { className: "aide" }, "L'espace n'est pas modifié. Ce n'est pas une sauvegarde : l'application ne peut pas restaurer ce fichier."));
  const champ = (t, el) => { if (!el.id) el.id = "c_" + (el.name || "x"); return h("div", { className: "champ" }, h("label", { htmlFor: el.id }, t), el); };
  /* Parcours d'un élève dans l'activité : suite effective, puis tout l'historique. Aucune conclusion n'en est tirée. */
  const quand = (iso, s) => (M.dateLocale(new Date(iso)) === s.date_locale ? "" : new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + ", ") + heureDe(iso);
  const dire = v => v === null ? "non observé" : v;
  function panneau(d, st, s) {
    if (st && st.erreur) return h("div", { className: "apercu parcours" }, h("strong", {}, "Historique incohérent"), h("p", {}, "Le parcours ne peut pas être affiché et aucune saisie n'est possible pour cet élève dans cette activité. Rien n'a été modifié."), lien("Assistance et diagnostic", "assistance", "large"), bouton("Fermer", "parcours", { ins: d.ins }, "large"));
    const l = []; if (st) {
      for (const x of st.nouvelles.filter(y => y.nature === "observation")) { const f = st.nouvelles.find(y => y.annule_id === x.id), t = quand(x.cree_le, s) + " · " + x.nouvelle_valeur; l.push(h("li", {}, f ? [h("s", {}, t), " " + (f.nature === "retrait" ? "retirée" : "annulée") + " à " + quand(f.cree_le, s)] : t)); }
      if (st.anciennes.length) { const f = st.nouvelles.find(y => y.nature !== "observation" && !y.annule_id); l.unshift(h("li", {}, "Avant la version 0.3.0 : résultat ", f ? h("s", {}, dire(st.depart)) : dire(st.depart), f ? ", retiré à " + quand(f.cree_le, s) : "", h("details", {}, h("summary", {}, pluriel(st.anciennes.length, "saisie") + " de nature indéterminée"), h("ul", {}, st.anciennes.map(x => h("li", {}, quand(x.cree_le, s) + " · " + dire(x.ancienne_valeur) + " puis " + dire(x.nouvelle_valeur))))))); }
    }
    return h("div", { className: "apercu parcours" }, h("strong", {}, "Parcours : " + (st && st.valides.length ? st.valides.map(x => x.nouvelle_valeur).join(" → ") : "aucune observation")), l.length ? h("ul", {}, l) : null,
      h("p", {}, "Ajouter une observation, même identique"), h("div", { className: "choix quatre" }, M.RESULTATS.map(v => bouton(v, "observer", { ...d, valeur: v, nouvelle: "1" }, "", { ariaLabel: d.nom + " : nouvelle observation " + v }))), h("p", { className: "aide" }, "Cette suite ne prouve pas à elle seule un progrès."), bouton("Fermer le parcours", "parcours", { ins: d.ins }, "large"));
  }
  const idee = (t, k) => h("div", { className: "champ" }, h("label", { htmlFor: "idee" + k }, "Idée générale " + k), h("textarea", { id: "idee" + k, rows: 2, maxLength: 1000, data: { idee: "1" } }, t));
  const avenir = (t, s, l) => [titre(t, s), h("p", { className: "note" }, "Cet espace sera développé dans un prochain lot."), h("div", { className: "grille" }, l.map(x => tuile(null, x)))];
  const etatAppel = a => a.statut === "retard" ? "Retard de " + a.retard_min + " min" + (a.heure_arrivee_connue ? ", arrivée à " + a.heure_arrivee_connue : "") + " · saisi à " + heureDe(a.modifie_le) + (a.statut_initial === "absent" ? " · absent à l'appel" : "") : a.arrivee_constatee ? "Absent à l'appel, arrivé depuis" : M.PRESENCES[a.statut] + (a.statut_initial && a.statut_initial !== a.statut ? " · d'abord noté " + M.PRESENCES[a.statut_initial].toLowerCase() : "");
  /* Un historique incohérent n'est jamais présenté comme valide : seul l'état enregistré est rappelé. */
  const etatSur = a => appelEnErreur(a) ? (M.PRESENCES[a.statut] || "État inconnu") + " · historique incohérent, modification impossible" : etatAppel(a);
  const progressionEnErreur = (classe_id, partie_id) => M.progressionDe({ ...B, evenement_progression: ui.evenements || [] }, classe_id, partie_id).erreur;
  /* La partie proposée à l'ouverture ignore les progressions incohérentes : demander de la vérifier. */
  const noteProgression = () => { const s = seance(), l = partiesDe(parId("classe", s.classe_id), s.matiere_id).flatMap(x => x.p).filter(p => progressionEnErreur(s.classe_id, p.id)); return l.length ? h("div", { className: "note", id: "progressionAControler" }, h("p", {}, "Progression incohérente : " + l.map(p => p.titre).join(", ") + ". Elle n'est pas utilisée pour proposer la partie du cours : vérifier la partie affichée."), lien("Assistance et diagnostic", "assistance", "large")) : null; };
  const dateOuVide = v => v ? v.split("-").reverse().join("/") : "date libre", alpha = c => (a, b) => a[c].localeCompare(b[c], "fr");
  const CONF = {
    annee_scolaire: { titre: "Année scolaire", fixe: true, nom: x => x.libelle, sous: x => dateOuVide(x.debut) + " au " + dateOuVide(x.fin), tri: alpha("libelle"), champs: () => [["libelle", "Nom de l'année", "text"], ["debut", "Début", "date"], ["fin", "Fin", "date"]] },
    periode: { titre: "Périodes", f: true, nom: x => x.libelle, sous: x => dateOuVide(x.debut) + " – " + dateOuVide(x.fin), ajout: "Ajouter une période", archive: true, champs: () => [["libelle", "Nom de la période", "text"], ["debut", "Début (facultatif)", "date", null, false], ["fin", "Fin (facultatif)", "date", null, false]] },
    matiere: { titre: "Matières", f: true, nom: x => x.libelle, ajout: "Ajouter une matière", champs: () => [["libelle", "Nom de la matière", "text"]] },
    niveau: { titre: "Niveaux", nom: x => x.libelle, ajout: "Ajouter un niveau", champs: () => [["libelle", "Nom du niveau", "text"]] },
    classe: { titre: "Classes", f: true, nom: x => x.nom, sous: x => parId("niveau", x.niveau_id).libelle, tri: alpha("nom"), ajout: "Ajouter une classe", archive: true, besoin: () => actifs("niveau").length, manque: "Activer d'abord un niveau.", champs: o => [["nom", "Nom de la classe", "text"], ["niveau_id", "Niveau", "liste", actifs("niveau", o.niveau_id)]] },
    creneau: { titre: "Emploi du temps", aide: "Toutes les semaines. Les semaines A/B et les exceptions viendront plus tard.", nom: x => M.JOURS[x.jour] + ", " + x.debut + " – " + x.fin, sous: x => parId("classe", x.classe_id).nom + " · " + parId("matiere", x.matiere_id).libelle, tri: (a, b) => a.jour - b.jour || (a.debut < b.debut ? -1 : 1), ajout: "Ajouter un créneau", archive: true, besoin: () => classesVivantes().length && actifs("matiere").length, manque: "Créer d'abord une classe et activer une matière.",
      champs: o => [["jour", "Jour", "liste", M.JOURS.slice(1).map((j, i) => [String(i + 1), j])], ["debut", "Début", "time"], ["fin", "Fin", "time"], ["classe_id", "Classe", "liste", classesVivantes().map(c => [c.id, c.nom])], ["matiere_id", "Matière", "liste", actifs("matiere", o.matiere_id)]] }
  };
  /* Essais ciblés sur ce qui est nouveau ou modifié, plus un contrôle des données. */
  const ESSAIS = [["l2b2_maj", "Mise à jour depuis 0.3.5", "Version " + V.app + ", mêmes espaces, mêmes codes."], ["l2b2_guide", "Guide d'utilisation", "Ouvrir deux ou trois pages ; le bouton du bas ouvre le bon écran."], ["l2b2_aide", "Repère « ? »", "S'ouvre et se ferme d'un appui ; jamais ouvert tout seul."], ["l2b2_brouillon", "Saisie en cours protégée", "Dans un retard « Autre », ouvrir puis fermer l'aide : la durée saisie reste."],
    ["l2b2_ecrit", "Travail écrit", "Légende visible ; saisir, corriger, annuler : aussi rapide qu'avant."], ["l2b2_hors", "Mode avion", "Guide et aide disponibles, mêmes codes."]];

  /* ---------- Affichage ---------- */
  const NAV = [["accueil", "⌂", "Accueil"], ["seance", "▣", "Ma séance"], ["analyses", "▥", "Mes analyses"], ["interventions", "◎", "Mes interventions"], ["traiter", "✓", "À traiter"], ["classes", "♟", "Mes classes"], ["ressources", "▤", "Mes ressources"], ["parametres", "⚙", "Paramètres"]];
  const PARENT = { appel: "seance", retards: "seance", ecrit: "seance", progression: "seance", cloture: "seance", classe: "classes", chapitres: "ressources", chapitre: "ressources", preparation: "ressources", profil: "parametres", config: "parametres", sauvegarde: "parametres", essais: "parametres", assistance: "parametres", guide: "parametres" };
  const AVEC_SEANCE = ["appel", "retards", "ecrit", "cloture"];
  let dernier = "";
  async function lireAppareil() { Object.assign(tech, { installee: matchMedia("(display-mode: standalone)").matches, hors: await pret().catch(() => false), persistant: !!(navigator.storage && navigator.storage.persisted && await navigator.storage.persisted()) }); }
  /* Aucun espace ouvert : l'écran de récupération remplace tous les autres. */
  function bloquer(texte, autres) {
    espace = null; paquet = null; delete document.body.dataset.pret; document.body.dataset.bloque = "1"; $("blocage").hidden = false; $("blocageTexte").textContent = texte;
    $("blocageTitre").textContent = ui.simulation ? "Essai de l'écran de récupération" : "Les données ne peuvent pas être ouvertes"; $("essai").hidden = !ui.simulation; $("blocageConseil").hidden = !!ui.simulation;
    $("version").textContent = "Démo · aucun espace ouvert"; dernier = "recuperation";
    $("blocageEspaces").replaceChildren(...(ui.simulation ? [] : autres.map(x => ["Ouvrir « " + x.libelle + " »", x.id])).map(([t, i]) => { const b = h("button", { type: "button", className: "large" }, t); b.onclick = async () => { await Stockage.regler("espace_courant", i); location.reload(); }; return b; }));
  }
  async function afficher() {
    if (!espace) { accorder($("ecran"), h("div", { id: "ecran", data: { cle: "recuperation" } }, E.recuperation())); return; }
    $("blocage").hidden = $("essai").hidden = true; delete document.body.dataset.bloque;
    let [r, arg] = route(); if (!E[r]) r = "accueil"; B = await Stockage.lireBase(espace.id);
    const i = ui.seance === undefined ? ui.seance = await Stockage.reglage("seance_" + espace.id) : ui.seance; S = i && B.seance.some(s => s.id === i && seanceLisible(s)) ? await Stockage.lireSeance(espace.id, i) : null;
    if (AVEC_SEANCE.includes(r) && !seance()) r = "seance";
    if (r === "ecrit" && partieCourante()) { const p = partieCourante(), a = S.activite.find(x => x.partie_id === p.id && x.cle === seance().cle_activite) || S.activite.find(x => x.partie_id === p.id && x.cle === "introduction"); S.historique = a ? await Stockage.lireHistorique(espace.id, S.observation.filter(o => o.activite_id === a.id).map(o => o.id)) : []; }
    if (["progression", "seance", "cloture"].includes(r)) ui.evenements = await Stockage.lireEvenements(espace.id);
    if (r === "assistance") { ui.journal = await Assistance.journal(); ui.espaces = await Stockage.espaces(); }
    if (r === "sauvegarde" || r === "essais") { const t = await Stockage.contenu(espace.id); await lireAppareil(); Object.assign(tech, { resultats: await M.codeResultats(t), complet: await M.codeComplet(t) }); ui.espaces = await Stockage.espaces(); }
    lieu = [r, arg]; const cle = espace.id + "|" + r + "|" + (arg || ""), n = h("div", { id: "ecran", data: { cle } }, E[r](arg)); $("version").textContent = "Démo · " + espace.libelle; accorder($("ecran"), n);
    const actif = PARENT[r] || r, nav = ([k, g, t], court) => h("button", { type: "button", data: { act: "aller", r: k }, attrs: k === actif ? { "aria-current": "page" } : {} }, h("span", { attrs: { "aria-hidden": "true" } }, g), court || t);
    accorder($("cote"), h("nav", { id: "cote", attrs: { "aria-label": "Espaces" } }, NAV.map(x => nav(x)))); accorder($("bas"), h("nav", { id: "bas", attrs: { "aria-label": "Navigation rapide" } }, nav(NAV[0]), nav(NAV[1], "Séance"), nav(NAV[2], "Analyses"), nav(NAV[4])));
    document.body.dataset.pret = "1";
    if (dernier !== cle) { if (dernier) scrollTo(0, 0); dernier = cle; }
  }
  const rafraichir = () => commande({ nom: "Affichage", operation: "affichage", echec: "non actualisé.", faire: async () => {} });
  definirAffichage(afficher);

  /* ---------- Gestes ---------- */
  const geste = (nom, g, args, succes, apres) => { const cible = espace.id; message("Enregistrement…"); return commande({ nom, operation: g, faire: async () => { const r = await Stockage.executer(cible, g, args); if (apres) await apres(r); return r; }, succes: r => { proteger(); return typeof succes === "function" ? succes(r) : succes || "Enregistré."; } }); };
  const proteger = () => { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(console.error); };
  const choisirSeance = async i => { ui.seance = i; ui.autre = null; ui.parcours = null; ui.derniere = null; await Stockage.regler("seance_" + espace.id, i); };
  /* Le presse-papiers n'est jamais attendu par la file des gestes. Sans réponse après 3 secondes, on renvoie à la copie manuelle.
     Une réponse tardive, ou reçue sur un autre écran, est ignorée. */
  let copie = 0;
  function copierTexte(texte) {
    const n = ++copie, lieu = dernier; let fini = false;
    const dire = ok => { if (fini) return; fini = true; if (n === copie && lieu === dernier) message(ok ? "Rapport copié." : "Copie automatique impossible : utiliser « Sélectionner tout le texte ».", ok ? "ok" : ""); };
    setTimeout(() => dire(false), 3000); try { navigator.clipboard.writeText(texte).then(() => dire(true), () => dire(false)); } catch { dire(false); }
  }
  const dernierRetrait = r => r ? r.resultat ? "Retiré. Résultat précédent : " + r.resultat : "Retiré. Élève non observé." : "Déjà pris en compte.";
  const enS = () => ({ seance_id: seance().id });
  const A = {
    aller: d => aller(d.r), aide: d => { ui.aide = ui.aide === d.page ? null : d.page; rafraichir(); },
    commencer: d => { const c = parId("creneau", d.creneau); geste("Séance", "ouvrirSeance", { classe_id: c.classe_id, matiere_id: c.matiere_id, creneau_id: c.id, jour: aujourdhui() }, "Séance ouverte.", async i => { await choisirSeance(i); location.hash = "seance"; }); },
    reprendre: d => commande({ nom: "Séance", operation: "seance", echec: "non ouverte.", faire: async () => { await choisirSeance(d.seance); location.hash = "seance"; } }),
    quitterSeance: () => commande({ nom: "Séance", operation: "seance", echec: "non quittée.", faire: () => choisirSeance(null) }),
    /* L'intention est fixée au moment de l'appui, selon ce que l'écran montrait. */
    pointer: (d, b) => geste(d.nom, "pointer", { ...enS(), inscription_id: d.ins, statut: b.getAttribute("aria-pressed") === "true" ? "a_verifier" : d.statut }),
    tousPresents: () => geste("Appel", "tousPresents", enS()), completer: () => geste("Appel", "completerAppel", enS(), "Liste d'appel complétée."),
    annulerAppel: d => geste(d.nom, "annulerAppel", { ...enS(), inscription_id: d.ins }, "Dernière modification annulée."),
    arrivee: d => geste(d.nom, "constaterArrivee", { ...enS(), inscription_id: d.ins }, "Arrivée notée. Le retard reste à préciser en fin de séance."),
    retard: d => geste(d.nom, "regulariser", { ...enS(), inscription_id: d.ins, minutes: d.min ? +d.min : null }, null, () => { ui.autre = null; }),
    ouvrirAutre: d => { ui.autre = ui.autre === d.ins ? null : d.ins; rafraichir(); },
    observer: (d, b) => {
      const args = { ...enS(), partie_id: d.partie, cle: d.cle, inscription_id: d.ins }, depuis = +d.depuis, noterDerniere = r => { if (r) ui.derniere = { ins: d.ins, nom: d.nom, partie: d.partie, cle: d.cle, valeur: d.valeur, revision: r }; };
      if (d.nouvelle) return geste(d.nom + ", " + d.valeur, "observer", { ...args, resultat: d.valeur, nouvelle: true, depuis }, r => r ? "Nouvelle observation enregistrée." : "Déjà prise en compte.", noterDerniere);
      if (b.getAttribute("aria-pressed") === "true") return geste(d.nom + ", retrait", "retirerObservation", { ...args, nature: "retrait", depuis }, dernierRetrait, () => { ui.derniere = null; });
      geste(d.nom + ", " + d.valeur, "observer", { ...args, resultat: d.valeur }, "Enregistré.", noterDerniere);
    },
    annulerSaisie: () => { const x = ui.derniere; if (x) geste(x.nom + ", annulation", "retirerObservation", { ...enS(), partie_id: x.partie, cle: x.cle, inscription_id: x.ins, nature: "annulation", depuis: x.revision }, dernierRetrait, () => { ui.derniere = null; }); },
    parcours: d => { ui.parcours = ui.parcours === d.ins ? null : d.ins; rafraichir(); },
    cloturer: () => geste("Clôture", "cloturer", enS(), "Séance clôturée."), rouvrir: () => geste("Réouverture", "rouvrir", enS(), "Séance rouverte."),
    inscription: d => geste("Inscription", "basculerInscription", { id: d.ins, active: !!d.active, jour: aujourdhui() }), ajouterEleve: d => geste("Élève fictif", "ajouterEleveFictif", { classe_id: d.classe, jour: aujourdhui() }),
    deplacer: d => geste("Partie", "deplacerPartie", { id: d.partie, sens: +d.sens }), archiver: d => geste("Archivage", "archiver", { table: d.table, id: d.id, oui: !!d.oui }, d.oui ? "Archivé. Rien n'est supprimé." : "Restauré.", async () => { if (d.vers) location.hash = d.vers; }),
    activer: d => geste("Configuration", "configurer", { table: d.table, id: d.id, valeurs: { actif: !!d.oui } }), editer: d => { ui.edition = d.fermer ? null : { table: d.table, id: d.id }; rafraichir(); },
    ajouterIdee: () => { const n = $("idees"); if (n.children.length < 20) n.append(idee("", n.children.length + 1)); }, retirerIdee: () => { const n = $("idees").lastElementChild; if (n) n.remove(); },
    sauver: () => commande({ nom: "Sauvegarde", operation: "sauvegarde", echec: "fichier non créé.", faire: sauvegarder, affichage: false, succes: n => "Fichier envoyé au téléchargement : " + n }),
    restaurer: () => commande({ nom: "Restauration", operation: "restauration", echec: "non effectuée, données existantes conservées.", faire: restaurer, succes: e => e && "Espace « " + e.libelle + " » ouvert. L'espace d'origine est conservé." }),
    creerEspace: d => commande({ nom: "Espace d'essai", operation: "espace", echec: "non créé.", faire: async () => { const l = await Stockage.espaces(), nom = M.JEUX[d.jeu][0], n = l.filter(e => e.libelle.startsWith(nom)).length; await ouvrirEspace(await Stockage.creerEspace(nom + (n ? " " + (n + 1) : ""), M.jeu(d.jeu))); location.hash = "accueil"; }, succes: () => "Espace « " + espace.libelle + " » créé et ouvert." }),
    controler: () => commande({ nom: "Contrôle", operation: "controle", echec: "non terminé.", faire: async () => { const l = []; for (const e of await Stockage.espaces()) l.push(await Assistance.controler(e)); ui.controles = l; }, succes: () => "Contrôle terminé." }),
    diagnostic: () => commande({ nom: "Rapport de diagnostic", operation: "rapport", echec: "non créé.", faire: async () => { await lireAppareil(); ui.diagnostic = await Assistance.rapport({ installee: tech.installee, hors: tech.hors, persistant: tech.persistant }, espace && espace.id); return ui.diagnostic; }, succes: t => { copierTexte(t); return "Rapport affiché. Copie en cours…"; } }),
    selectionner: d => { const x = $(d.cible); if (x) { x.focus(); x.select(); x.setSelectionRange(0, x.value.length); } },
    secours: d => commande({ nom: "Export de secours", operation: "export_secours", echec: "fichier non créé.", faire: async () => {
      const e = (await Stockage.espaces()).find(x => x.id === d.espace), r = await Assistance.exporter(e), nom = telecharger(r.texte, "PRIVE-export-de-secours-");
      ui.secours = [(r.complet ? "Lecture complète : " : "Lecture INCOMPLÈTE : ") + pluriel(r.lignes, "ligne") + " de « " + e.libelle + " ».", ...Object.entries(r.manque).map(([n, v]) => "Illisible dans « " + n + " » : " + v + "."), r.absentes.length ? "Tables absentes : " + r.absentes.join(", ") + "." : "", r.anomalies ? "Anomalies trouvées : " + r.anomalies + "." : "", r.instant ? "" : "Lecture en plusieurs fois : fermer les autres fenêtres et recommencer si une saisie était en cours.", "Une donnée illisible ne peut pas toujours être récupérée."].filter(Boolean); return nom;
    }, succes: n => "Export privé envoyé au téléchargement : " + n }),
    simuler: () => commande({ nom: "Écran de récupération", operation: "essai", faire: async () => { ui.simulation = true; ui.espaces = await Stockage.espaces(); bloquer("Ceci est un essai : vos espaces sont intacts et s'ouvrent normalement. Voici ce que l'application proposerait si aucun espace ne s'ouvrait.", ui.espaces); scrollTo(0, 0); }, succes: () => null }),
    chercher: () => chercherMaj(), installer: async () => { if (invite) { await invite.prompt(); invite = null; rafraichir(); } },
    memoriser: () => commande({ nom: "Codes", operation: "codes", echec: "non mémorisés.", faire: async () => { const t = await Stockage.contenu(espace.id), n = { resultats: await M.codeResultats(t), complet: await M.codeComplet(t) }; await Stockage.regler("reference", n); reference = n; }, succes: () => "Codes mémorisés. Notez-les aussi sur papier." }),
    essai: (d, b) => { const v = b.getAttribute("aria-pressed") === "true" ? undefined : d.res; commande({ nom: "Résultat d'essai", operation: "essai", faire: () => noterEssais({ [d.essai]: v }) }); },
    auto: () => commande({ nom: "Autocontrôle", operation: "autocontrole", echec: "non terminé.", faire: autocontrole }),
    copier: () => commande({ nom: "Rapport", operation: "rapport", echec: "non créé.", faire: async () => { ui.rapport = await rapport(); return ui.rapport; }, succes: t => { copierTexte(t); return "Rapport affiché. Copie en cours…"; } })
  };
  const val = f => Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));
  const F = {
    autreSeance: (d, v) => geste("Séance", "ouvrirSeance", { ...v, jour: aujourdhui() }, "Séance ouverte.", async i => { await choisirSeance(i); location.hash = "seance"; }),
    autreRetard: (d, v) => geste(d.nom, "regulariser", { ...enS(), inscription_id: d.ins, minutes: Number(v.minutes), heure: v.heure || null, motif: v.motif || null }, null, () => { ui.autre = null; }),
    chapitre: (d, v) => geste("Chapitre", "ajouterChapitre", { ...v, nombre: Number(v.nombre) }, "Chapitre créé.", async i => { location.hash = "chapitre." + i; }),
    partie: (d, v) => geste("Partie", "ajouterPartie", { chapitre_id: d.chapitre, titre: v.titre }, "Partie ajoutée."),
    preparation: (d, v, f) => { const { titre: t, ...champs } = v; geste("Préparation", "enregistrerPreparation", { partie_id: d.partie, titre: t, champs, phrases: [...f.querySelectorAll("[data-idee]")].map(x => x.value.trim()) }, n => "Préparation enregistrée, version " + n + "."); },
    config: (d, v) => { const o = { ...v }; for (const c of ["debut", "fin", "periode_id"]) if (o[c] === "") o[c] = null; if (o.jour) o.jour = Number(o.jour); geste("Configuration", "configurer", { table: d.table, id: d.id || null, valeurs: o }, null, () => { ui.edition = null; }); }
  };
  const C = {
    partie: v => { ui.parcours = null; geste("Partie", "contexte", { ...enS(), partie_id: v, cle: "introduction" }, " "); }, activite: v => { ui.parcours = null; geste("Activité", "contexte", { ...enS(), partie_id: partieCourante().id, cle: v }, " "); },
    progression: (v, d) => geste("Progression", "progresser", { classe_id: d.classe, partie_id: d.partie, statut: v, ...(d.seance ? { seance_id: d.seance } : {}) }),
    espace: v => commande({ nom: "Changement d'espace", operation: "espace", echec: "non effectué.", faire: async () => { const x = (await Stockage.espaces()).find(y => y.id === v); if (!x) throw new Error("Espace introuvable."); await ouvrirEspace(x); }, succes: () => "Espace « " + espace.libelle + " » ouvert." }),
    fichier: (v, d, el) => { const f = el.files[0]; el.value = ""; if (f) { message("Lecture du fichier…"); commande({ nom: "Fichier refusé", operation: "fichier", echec: "aucune donnée modifiée.", faire: () => choisirFichier(f), succes: () => "Sauvegarde lue. Vérifiez l'aperçu." }); } }
  };
  document.addEventListener("click", ev => { const b = ev.target.closest("[data-act]"); if (b && !b.disabled) A[b.dataset.act]({ ...b.dataset }, b); });
  document.addEventListener("change", ev => { const e = ev.target, c = e.dataset && e.dataset.change; if (c) C[c](e.value, { ...e.dataset }, e); });
  document.addEventListener("submit", ev => { ev.preventDefault(); const f = ev.target; if (f.dataset.form) F[f.dataset.form]({ ...f.dataset }, val(f), f); });
  document.addEventListener("keydown", ev => { if (ev.key === "Escape" && ui.aide) { ui.aide = null; rafraichir(); } });
  addEventListener("hashchange", () => { ui.aide = null; ui.autre = null; ui.edition = null; ui.parcours = null; rafraichir(); });

  /* ---------- Espaces, sauvegarde, essais ---------- */
  async function ouvrirEspace(e) {
    await Stockage.lireBase(e.id); espace = e; ui = { espaces: ui.espaces }; paquet = null;
    /* L'espace est déjà ouvert : un échec ici ne remet pas en cause ses données. */
    try { await Stockage.regler("espace_courant", e.id); } catch (x) { console.error(x); alerter("Espace ouvert, mais ce choix ne sera pas retenu à la prochaine ouverture."); }
  }
  async function sauvegarder() {
    const t = await Stockage.contenu(espace.id), pb = M.anomalies(t, V.schema); if (pb.length) throw new Error(pb[0]); const texte = await M.creerPaquet(t, V, espace.libelle); await M.lirePaquet(texte, V);
    return telecharger(texte, "sauvegarde-demo-");
  }
  function telecharger(texte, debut) {
    const a = document.createElement("a"), d = new Date(), z = n => String(n).padStart(2, "0"); a.href = URL.createObjectURL(new Blob([texte], { type: "application/json" })); a.download = debut + M.dateLocale(d) + "-" + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds()) + ".json";
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return a.download;
  }
  /* Un espace déjà issu de cette sauvegarde n'est présenté comme tel que s'il s'ouvre ET contient encore la même chose. */
  async function chercherRestauration(p) {
    let l = await Stockage.espaces(), illisible = null, modifie = null;
    for (;;) {
      const e = M.dejaRestauree(p.manifeste, l); if (!e) return { deja: null, illisible, modifie };
      let t = null; try { t = await Stockage.contenu(e.id); } catch (x) { console.error(x); illisible = e; }
      if (t && await M.memeContenu(p, t)) return { deja: e, illisible, modifie }; if (t) modifie = modifie || e; l = l.filter(x => x.id !== e.id);
    }
  }
  async function choisirFichier(f) {
    paquet = null;
    try {
      if (f.size > M.TAILLE_MAX) throw new Error("Fichier trop volumineux.");
      let texte; try { texte = await f.text(); } catch { throw new Error("Le fichier n'a pas pu être lu. S'il est dans un espace en ligne, le télécharger d'abord sur l'appareil."); }
      const p = await M.lirePaquet(texte, V), m = p.manifeste, { deja, illisible, modifie } = await chercherRestauration(p);
      const lignes = ["Sauvegarde valide", "Créée le " + new Date(m.cree_le).toLocaleString("fr-FR") + ", version " + m.version_application, pluriel(p.tables.classe.length, "classe") + ", " + pluriel(p.tables.eleve.length, "élève") + ", " + pluriel(p.tables.seance.length, "séance") + ", " + pluriel(p.tables.observation.filter(o => o.resultat).length, "résultat"), "Code des résultats : " + await M.codeResultats(p.tables)];
      if (m.version_schema === V.schema) lignes.push("Code de toutes les données : " + await M.codeComplet(p.tables)); else lignes.push("Ancienne version : les données seront complétées, sans rien retirer.");
      if (m.version_format === 1) lignes.push("Ancien format : la date et l'identité ne sont pas protégées par l'empreinte."); if (deja) lignes.push("Déjà restaurée dans « " + deja.libelle + " », contenu identique."); else if (modifie) lignes.push("Déjà restaurée dans « " + modifie.libelle + " », mais cet espace a été modifié depuis : il ne correspond plus à la sauvegarde. Il sera conservé et une nouvelle copie sera créée."); if (illisible) lignes.push("L'espace « " + illisible.libelle + " » issu de cette sauvegarde ne s'ouvre plus. Il sera conservé et une nouvelle copie sera créée."); paquet = { ...p, lignes, deja };
    } catch (e) {
      const cause = "« " + f.name + " » (" + f.size + " octets). " + e.message; try { await Stockage.regler("dernier_refus", new Date().toLocaleString("fr-FR") + " : " + cause); } catch (x) { console.error(x); } throw new Error(cause);
    }
  }
  async function restaurer() {
    if (!paquet) return null; const l = await Stockage.espaces(), e = (await chercherRestauration(paquet)).deja || await Stockage.creerEspace("Restauration " + l.length, paquet.tables, paquet.manifeste); await ouvrirEspace(e); return e;
  }
  /* Vérifie sur l'appareil que les mauvais fichiers sont refusés et que la base n'a pas bougé. */
  async function autocontrole() {
    const avant = JSON.stringify(await Stockage.contenu(espace.id)), nb = (await Stockage.espaces()).length, bon = await M.creerPaquet(JSON.parse(avant), V, "essai"), p = JSON.parse(bon), m = p.manifeste, sansRien = Object.fromEntries(M.TABLES.map(n => [n, []])), mauvais = JSON.parse(avant); mauvais.annee_scolaire[0].id = 'x" onclick="';
    const refuse = async t => { try { await M.lirePaquet(t, V); return false; } catch { return true; } };
    const r = [["Fichier abîmé refusé", await refuse(JSON.stringify({ ...p, contenu: p.contenu + " " }))], ["Fichier coupé refusé", await refuse(bon.slice(0, 200))], ["Version trop récente refusée", await refuse(await M.sceller({ ...m, version_schema: 99 }, p.contenu).catch(() => ""))],
      ["Sauvegarde vide refusée", await refuse(await M.sceller({ ...m, decompte: Object.fromEntries(M.TABLES.map(n => [n, 0])) }, JSON.stringify(sansRien)))], ["Identifiant incorrect refusé", await refuse(await M.sceller(m, JSON.stringify(mauvais)))], ["Identité modifiée refusée", await refuse(JSON.stringify({ ...p, manifeste: { ...m, paquet_id: M.id() } }))],
      ["Fichier correct accepté", !await refuse(bon)], ["Données inchangées", JSON.stringify(await Stockage.contenu(espace.id)) === avant && (await Stockage.espaces()).length === nb], ["Données actuelles cohérentes", !M.anomalies(JSON.parse(avant), V.schema).length]];
    ui.auto = r; await noterEssais({ autocontrole: r.every(x => x[1]) ? "Réussi" : "Échec : " + r.filter(x => !x[1]).map(x => x[0]).join(", ") });
  }
  async function noterEssais(ajout) { const n = { ...essais, ...ajout }; await Stockage.regler(CLE_ESSAIS, n); essais = n; }
  async function rapport() {
    const t = await Stockage.contenu(espace.id), l = await Stockage.espaces();
    return ["RAPPORT D'ESSAI — LOT 2B-2, VERSION " + V.app, "Date : " + new Date().toLocaleString("fr-FR"), "Version : " + V.app + " (schéma " + V.schema + ")", "Migration : " + (t.meta.map(x => x.de + "→" + x.vers).join(", ") || "aucune"), "Ouverte comme application : " + (tech.installee ? "oui" : "non"), "Prête hors connexion : " + (tech.hors ? "oui" : "non"), "Stockage protégé : " + (tech.persistant ? "oui" : "non"), "Ouvertures : " + await Stockage.reglage("ouvertures"),
      "Espace : " + espace.libelle + " (" + l.length + " au total : " + l.map(e => e.libelle).join(", ") + ")", "Contenu : " + t.classe.length + " classes, " + t.eleve.length + " élèves, " + t.partie.length + " parties, " + t.seance.length + " séances, " + t.observation.filter(o => o.resultat).length + " résultats", "Code des résultats : " + await M.codeResultats(t) + " / mémorisé : " + (reference.resultats || "aucun"), "Code de toutes les données : " + await M.codeComplet(t) + " / mémorisé : " + (reference.complet || "aucun"),
      ...ESSAIS.map(([c, x], i) => i + 1 + ". " + x + " : " + (essais[c] || "non fait")), "Autocontrôle de la version " + V.app + " : " + (essais.autocontrole || "non fait"), "Dernier fichier refusé : " + (await Stockage.reglage("dernier_refus") || "aucun"), "Navigateur : " + navigator.userAgent].join("\n");
  }
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); invite = e; if (espace) rafraichir(); }); addEventListener("appinstalled", () => { invite = null; rafraichir(); });

  $("essaiFin").onclick = () => location.reload();

  /* ---------- Démarrage ---------- */
  (async () => {
    let l = [];
    try {
      l = await Stockage.espaces(); if (!l.length) l = [await Stockage.creerEspace(M.JEUX.demo[0], M.jeu("demo"))]; ui.espaces = l;
      const r = await Stockage.reglage("reference"); reference = typeof r === "string" ? { resultats: r } : r || {}; essais = await Stockage.reglage(CLE_ESSAIS) || {}; await Stockage.regler("ouvertures", (await Stockage.reglage("ouvertures") || 0) + 1);
      const c = await Stockage.reglage("espace_courant"); espace = l.find(e => e.id === c) || l[0]; await afficher();
    } catch (e) {
      console.error(e); await Assistance.noter("demarrage", "action", e); const fautif = espace; bloquer(e && e.message || String(e), l.filter(x => !fautif || x.id !== fautif.id)); try { await afficher(); } catch (x) { console.error(x); }
    }
    service(rafraichir).catch(e => { console.error(e); Assistance.noter("service", "action", e); alerter("Mode hors connexion indisponible : " + e.message); });
  })();
})();
