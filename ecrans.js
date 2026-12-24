/* ÉCRANS — affichage de chaque espace et gestes associés. Aucune règle métier ni accès direct à la base. */
"use strict";
(() => {
  const V = self.PP_VERSION, M = Metier, { $, noeud: h, accorder, message, alerter, commande, service, chercherMaj, pret, etatMaj, definirAvantMaj, definirAffichage } = Interface;
  /* Les résultats d'essais appartiennent à une version : ceux des versions précédentes ne sont jamais repris. */
  const CLE_ESSAIS = "essais_" + V.app;
  let espace, B, S = null, reference = {}, essais = {}, paquet = null, invite = null, ui = {}, tech = {}, groupe = null;
  const parId = (n, i) => B[n].find(x => x.id === i), nomSeul = i => { const e = parId("eleve", parId("inscription", i).eleve_id); return e.prenom + " " + e.nom; };
  /* Le numéro fixe n'est montré que si deux élèves de la classe portent le même nom, sans tenir compte des accents ni des majuscules. */
  const net = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const repere = i => { const x = parId("inscription", i), n = net(nomSeul(i)); return B.inscription.some(y => y.id !== i && y.classe_id === x.classe_id && net(nomSeul(y.id)) === n) ? "n° " + x.numero : null; };
  const nomEleve = i => { const n = repere(i); return nomSeul(i) + (n ? ", " + n : ""); }, qui = i => [h("strong", {}, nomSeul(i)), repere(i) && h("span", { className: "repere" }, repere(i))];
  const dateLongue = j => { const [a, m, d] = j.split("-").map(Number); return new Date(a, m - 1, d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }); };
  const heureDe = iso => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const pluriel = (n, mot) => n + " " + mot + (n > 1 ? "s" : ""), aujourdhui = () => M.dateLocale();
  const route = () => (location.hash.slice(1) || "accueil").split("."), /* Dans le cadre de l'autocontrôle, aucune étape n'est ajoutée à l'historique : le bouton Retour du téléphone garde son effet. */
    naviguer = r => { if (Stockage.racine === "pp_mini_") location.hash = r; else location.replace("#" + r); }, aller = r => { if (location.hash === "#" + r) return rafraichir(); naviguer(r); };

  /* ---------- Éléments d'écran ---------- */
  const bouton = (texte, act, data = {}, classe = "", props = {}) => h("button", { type: "button", className: classe, data: { act, ...data }, ...props }, texte);
  const lien = (texte, r, classe = "") => bouton(texte, "aller", { r }, classe);
  /* Repère « ? » : facultatif, jamais ouvert automatiquement. L'aide reste dans le bloc du titre, pour ne déplacer aucun formulaire en cours de saisie. */
  let lieu = ["accueil"];
  function titre(t, sous, retour) {
    const k = Aide.pour(...lieu), ouvert = !!k && ui.aide === k;
    return h("div", { className: "titre" }, retour && lien("‹ " + (retour[1] || "Retour"), retour[0], "retour"), h("div", { className: "tete" }, h("h1", {}, t), k && h("button", { type: "button", className: "repereAide", id: "aideEcran", data: { act: "aide", page: k }, attrs: { "aria-expanded": String(ouvert), "aria-label": "Aide de cet écran" } }, "?")), sous && h("p", { className: "aide" }, sous), ouvert && panneauAide(k));
  }
  const panneauAide = k => { const p = Aide.PAGES[k]; return h("section", { className: "panneauAide", id: "panneauAide", data: { cle: "aide" }, attrs: { "aria-label": "Aide" } }, h("strong", {}, p.titre), h("ul", {}, p.bref.map(x => h("li", {}, x))), h("div", { className: "choix" }, Aide.FORMULAIRES.includes(lieu[0]) ? h("small", {}, "Étapes détaillées : Paramètres, puis Guide d'utilisation." + (lieu[0] === "accueil" ? "" : " Une saisie non enregistrée vous est proposée au retour.")) : lien("Voir les étapes", "guide." + k, "petit"), bouton("Fermer l'aide", "aide", { page: k }, "petit"))); };
  const carte = (...e) => h("section", { className: "carte" }, ...e);
  const badge = (t, c = "") => h("span", { className: "badge " + c }, t);
  const vide = t => h("p", { className: "vide" }, t);
  const tuile = (r, t, sous, c = "") => r ? bouton([h("strong", {}, t), sous && h("small", {}, sous)], "aller", { r }, "tuile " + c) : h("div", { className: "tuile avenir" }, h("strong", {}, t), h("small", {}, "À venir"));
  const liste = (id, valeur, options, change, props = {}) => h("select", { id, name: props.name || "", data: { change, valeur }, attrs: { "aria-label": props.label } }, options.map(o => o.groupe ? h("optgroup", { label: o.groupe }, o.options.map(x => opt(x, valeur))) : opt(o, valeur)));
  const opt = ([v, t], choisi) => h("option", { value: v, attrs: v === choisi ? { selected: "" } : {} }, t);
  const ligne = (gauche, sous, ...droite) => h("div", { className: "ligne" }, h("div", { className: "qui" }, Array.isArray(gauche) ? gauche : h("strong", {}, gauche), sous && h("small", {}, sous)), h("div", { className: "choix" }, ...droite));
  const ligneHaute = (...a) => { const l = ligne(...a); l.className = "ligne haute"; return l; };
  const choix = (texte, act, data, enfonce, c, label) => h("button", { type: "button", className: c, data: { act, ...data }, attrs: { "aria-pressed": String(!!enfonce), "aria-label": label } }, texte);

  /* Formulaire dont la saisie est conservée. extra : ce qui distingue deux formulaires du même écran. */
  const suivi = (libelle, former, extra = "", plus = {}) => { const route = lieu.filter(Boolean).join("."); return Brouillons.suivre({ cle: route + "|" + extra, espace: espace.id, libelle, route, former, ...plus }); };
  const pli = (cle, t, ...x) => h("details", { className: "pli", open: ui.plis && ui.plis.has(cle), data: { pli: cle, cle: "pli" + cle } }, h("summary", {}, t), ...x);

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
    const s = seance(), l = partiesDe(parId("classe", s.classe_id), s.matiere_id).flatMap(x => x.p), p = s.partie_id && parId("partie", s.partie_id);
    /* Une partie non retenue n'est affichée que si elle a servi dans cette séance ou si elle vient d'être choisie. Elle n'est jamais proposée. */
    if (p && (retenue(s.classe_id, p.id) || ui.partieChoisie === p.id || S.activite.some(a => a.partie_id === p.id))) return p;
    return l.find(x => retenue(s.classe_id, x.id)) || null;
  }
  const decision = (classe_id, partie_id) => M.decisionDe(B, classe_id, partie_id), retenue = (c, p) => decision(c, p).retenue;
  /* Les compteurs ne portent que sur les lignes sûres : le dire dès qu'une ligne est à contrôler. */
  function noteAppel() {
    const n = orphelins().length, e = aControler() - n, perdu = M.appelPerdu(S, seance().id); if (!n && !e && !perdu) return null;
    return h("div", { className: "note", id: "appelAControler" }, h("strong", {}, "Appel incomplet : à contrôler"),
      n ? h("p", {}, n > 1 ? n + " lignes de cet appel ne sont rattachées à aucun élève de la classe." : "1 ligne de cet appel n'est rattachée à aucun élève de la classe.") : null, e ? h("p", {}, pluriel(e, "élève") + " avec un historique d'appel incohérent.") : null, perdu ? h("p", {}, "La ligne d'appel d'un élève a disparu, mais il en reste des traces. Rien n'est recréé.") : null,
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
    if (a.cle === "conclusion") return v.conclusion; if (a.cle.startsWith("arguments:")) return (M.idees(B, v.id)[a.cle.slice(10) - 1] || {}).phrase_complete;
    return M.INTRO.map(c => v[c]).filter(Boolean).join(" · ");
  }
  const actifs = (n, garde) => M.vivants(B[n]).filter(x => x.actif !== false || x.id === garde).sort((a, b) => a.ordre - b.ordre).map(x => [x.id, x.libelle]);
  const classesVivantes = () => M.vivants(B.classe).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  const horaire = s => s.debut_prevu ? s.debut_prevu + " – " + s.fin_prevue : "hors emploi du temps";

  function contexte() {
    const s = seance(), p = partieCourante();
    return h("div", { className: "contexte" }, h("div", {}, h("strong", {}, parId("classe", s.classe_id).nom + " · " + parId("matiere", s.matiere_id).libelle), h("small", {}, dateLongue(s.date_locale) + ", " + horaire(s)),
      h("small", {}, p ? parId("chapitre", p.chapitre_id).titre + " · " + p.titre : partiesDe(parId("classe", s.classe_id), s.matiere_id).length ? "Aucune partie retenue pour cette classe" : "Aucun chapitre pour ce niveau et cette matière"), p && !retenue(s.classe_id, p.id) ? badge("Partie non retenue pour cette classe", "ocre") : null), s.statut === "cloturee" && badge("Clôturée", "ocre"));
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
        noteBrouillons(), noteSeances(), !nom || !cl.length ? carte(h("h2", {}, "Premier réglage"), h("p", {}, "Complétez votre profil, vos classes et votre emploi du temps. Tout reste modifiable."), lien("Ouvrir les paramètres", "parametres", "principal large")) : null,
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
      return [titre("Ma séance"), contexte(), ferme(), noteAppel(), noteProgression(), noteDecision(seance().classe_id),
        fam("f1", "Gestion de classe", "bleu", true, tuile("appel", "Appel / Retards", aControler() ? "Appel incomplet : à contrôler" : av ? pluriel(av, "élève") + " à vérifier" : "Appel complet"), tuile(null, "Incidents / Carnets"), tuile(null, "Valorisation / Bonus-Malus"), tuile(null, "Matériel / Cahiers")),
        fam("f2", "Apprentissages", "vert", true, tuile(null, "Questions flash"), tuile(null, "Participation orale"), tuile("ecrit", "Travail écrit", "Une activité, un geste par élève"), tuile(null, "Évaluation")),
        fam("f3", "Suivi pédagogique", "violet", false, tuile("progression", "Progression du cours", "Statut de chaque partie"), tuile(null, "Remédiation"), tuile(null, "Besoins particuliers"), tuile(null, "Mémo")),
        fam("f4", "Fin de séance", "ocre", true, tuile("retards", "Régulariser les retards", r ? pluriel(r, "situation") + " à compléter" : pluriel(appelsSurs().filter(a => a.statut === "absent").length, "absent")), tuile(null, "Carnets / Entretiens"), tuile(null, "Bilan PACTE"), tuile("cloture", seance().statut === "cloturee" ? "Rouvrir la séance" : "Clôturer la séance")),
        bouton("Changer de séance", "quitterSeance", {}, "large")];
    },
    appel() {
      const n = s => appelsSurs().filter(a => a.statut === s).length, s = seance(), manque = M.inscrits(B, s.classe_id, s.date_locale).filter(i => !S.appel.some(a => a.inscription_id === i.id)).length;
      return [titre("Appel", null, ["seance", "Ma séance"]), contexte(), ferme(), noteAppel(), h("div", { className: "compteurs" }, ["present", "absent", "retard", "a_verifier"].map(k => h("div", {}, h("strong", {}, String(n(k))), h("small", {}, M.PRESENCES[k])))),
        carte(manque && (orphelins().length || M.appelPerdu(S, s.id)) ? h("p", { className: "aide" }, pluriel(manque, "élève") + (manque > 1 ? " inscrits n'ont" : " inscrit n'a") + " pas de ligne d'appel. Ajout impossible tant que l'appel est à contrôler.") : manque && s.statut === "en_cours" ? bouton("Ajouter " + pluriel(manque, "nouvel inscrit").replace("nouvel inscrits", "nouveaux inscrits"), "completer", {}, "large") : null, n("a_verifier") ? bouton("Marquer présents les élèves à vérifier", "tousPresents", {}, "large") : null,
          appels().length ? appels().map(a => { const nom = nomEleve(a.inscription_id), d = { ins: a.inscription_id, nom }; return ligne(qui(a.inscription_id), etatSur(a), choix("P", "pointer", { ...d, statut: "present" }, a.statut === "present", "r0", nom + " : présent"), choix("A", "pointer", { ...d, statut: "absent" }, a.statut === "absent", "r2", nom + " : absent"), bouton("Annuler", "annulerAppel", d, "petit", { disabled: a.revision < 2 && !appelEnErreur(a), ariaLabel: nom + " : annuler la dernière modification" })); }) : vide(S.appel.length ? "Aucun élève identifiable dans cet appel." : "Aucun élève inscrit dans cette classe.")),
        lien("Régulariser les retards", "retards", "large")];
    },
    retards() {
      const l = appels().filter(a => ["absent", "retard"].includes(a.statut)), flag = a => !appelEnErreur(a) && M.aRegulariser(a, observe(a.inscription_id)); l.sort((a, b) => flag(b) - flag(a));
      return [titre("Régulariser les retards", "À la fin du cours, d'après les carnets.", ["seance", "Ma séance"]), contexte(), ferme(), noteAppel(), carte(l.length ? l.map(a => {
        const nom = nomEleve(a.inscription_id), d = { ins: a.inscription_id, nom }, autre = a.statut === "retard" && ![5, 10].includes(a.retard_min);
        return h("div", { data: { cle: a.inscription_id } }, flag(a) ? badge(a.arrivee_constatee ? "Arrivé : retard à préciser" : "Absent, mais travail observé : à vérifier", "ocre") : null, ligneHaute(qui(a.inscription_id), etatSur(a), choix("Absent", "retard", { ...d, min: "" }, a.statut === "absent" && !a.arrivee_constatee, "r2", nom + " : absent"), choix("5 min", "retard", { ...d, min: 5 }, a.retard_min === 5, "r1", nom + " : retard de 5 minutes"), choix("10 min", "retard", { ...d, min: 10 }, a.retard_min === 10, "r1", nom + " : retard de 10 minutes"), choix("Autre", "ouvrirAutre", d, autre, "r1", nom + " : autre durée")),
          ui.autre === a.inscription_id ? suivi("Retard : " + nom, () => h("form", { className: "apercu", data: { form: "autreRetard", ref: M.referenceDe(a), ins: a.inscription_id, nom, brouillon: "1", cle: a.inscription_id + a.revision } }, champ("Durée du retard, en minutes", h("input", { name: "minutes", type: "number", min: "1", max: "240", required: true, inputMode: "numeric", attrs: { value: a.retard_min || "" } })), champ("Heure d'arrivée, si elle est connue (facultatif)", h("input", { name: "heure", type: "time", attrs: { value: a.heure_arrivee_connue || "" } })), champ("Motif (facultatif)", h("input", { name: "motif", maxLength: 200, attrs: { value: a.motif || "" } })), h("button", { className: "principal large" }, "Enregistrer le retard"), bouton("Fermer", "ouvrirAutre", d, "large")), cleRetard(a.inscription_id), { vise: JSON.stringify({ seance: seance().id, autre: a.inscription_id }) }) : null);
      }) : vide("Aucun absent ni retardataire dans l'appel.")), h("p", { className: "aide" }, "La durée est notée sans déduire d'heure d'arrivée. L'heure affichée après « saisi à » est celle de votre saisie.")];
    },
    ecrit() {
      const s = seance(), classe = parId("classe", s.classe_id), tout = partiesDe(classe, s.matiere_id), p = partieCourante();
      if (!p && tout.length) return [titre("Travail écrit", null, ["seance", "Ma séance"]), contexte(), carte(h("div", { className: "note", id: "aucuneRetenue" }, h("strong", {}, "Aucune partie retenue"), h("p", {}, "Toutes les parties de cette matière sont « non retenues » pour " + classe.nom + ". Réintégrer une partie pour noter une observation.")), lien("Ouvrir la progression", "progression", "principal large"), champ("Consulter les observations d'une partie", liste("partie", "", [["", "Choisir une partie"], ...tout.flatMap(x => x.p.map(y => [y.id, x.c.titre + " · " + y.titre]))], "partie")))];
      if (!p) return [titre("Travail écrit", null, ["seance", "Ma séance"]), contexte(), carte(vide("Créer d'abord un chapitre pour " + parId("niveau", classe.niveau_id).libelle + " en " + parId("matiere", s.matiere_id).libelle + "."), lien("Ouvrir les chapitres", "chapitres", "principal large"))];
      const acts = activitesDe(p), act = acts.find(a => a.cle === s.cle_activite) || acts[0], reelle = S.activite.find(a => a.partie_id === p.id && a.cle === act.cle), res = i => { const o = reelle && S.observation.find(x => x.activite_id === reelle.id && x.inscription_id === i); return o ? o.resultat : null; };
      const obsDe = i => reelle && S.observation.find(x => x.activite_id === reelle.id && x.inscription_id === i), suite = i => { const o = obsDe(i); return o ? M.parcours(o, S.historique.filter(x => x.observation_id === o.id)) : null; };
      const exclue = !retenue(classe.id, p.id), casseDecision = decision(classe.id, p.id).erreur, der = ui.derniere, od = der && der.partie === p.id && der.cle === act.cle && obsDe(der.ins), annulable = !!od && od.revision === der.revision;
      /* Une observation non rattachable pourrait être celle de tout élève sans observation ici. */
      const orpheline = !!reelle && (S.observation.some(x => x.activite_id === reelle.id && !dansLaClasse(x.inscription_id)) || M.observationPerdue(S, reelle.id, S.historique)), douteux = i => orpheline && !obsDe(i);
      const ap = appels(), surs = ap.filter(a => { const st = suite(a.inscription_id); return !appelEnErreur(a) && !(st && st.erreur) && !douteux(a.inscription_id); }), doutes = ap.length - surs.length, nbObs = surs.filter(a => res(a.inscription_id)).length, nbAbs = surs.filter(a => !res(a.inscription_id) && a.statut === "absent" && !a.arrivee_constatee).length, texte = consigne(act), groupes = tout.map(x => ({ groupe: x.c.titre, options: x.p.map(y => [y.id, y.titre + (retenue(classe.id, y.id) ? "" : " (non retenue)")]) })); if (!tout.some(x => x.p.includes(p))) groupes.push({ groupe: "Partie archivée", options: [[p.id, p.titre]] });
      return [titre("Travail écrit", null, ["seance", "Ma séance"]), contexte(), ferme(), noteAppel(), orpheline ? h("div", { className: "note", id: "observationAControler" }, h("p", {}, "Une observation de cette activité a disparu ou n'est rattachée à aucun élève de la classe. Les élèves sans observation ici ne peuvent pas être notés."), lien("Assistance et diagnostic", "assistance", "large")) : null, exclue ? h("div", { className: "note", id: "partieExclue" }, h("strong", {}, "Partie non retenue pour cette classe"), h("p", {}, "Les observations déjà faites restent visibles et peuvent être retirées. Aucune nouvelle n'est possible sans réintégration."), s.statut === "en_cours" ? bouton("Réintégrer cette partie", "decider", { classe: classe.id, parties: p.id, oui: "1" }, "large") : null) : casseDecision ? h("div", { className: "note", id: "partieExclue" }, h("p", {}, "La décision « retenue ou non » de cette partie est incohérente : aucune nouvelle observation n'est possible ici."), lien("Assistance et diagnostic", "assistance", "large")) : null, carte(champ("Partie du chapitre", liste("partie", p.id, groupes, "partie")), champ("Activité observée", liste("activite", act.cle, acts.map(a => [a.cle, a.titre]), "activite")), texte ? h("p", { className: "aide" }, texte) : null),
        carte(h("div", { className: "barre" }, h("p", { className: "bilan" }, pluriel(nbObs, "observé") + " · " + (surs.length - nbObs - nbAbs) + " non observé" + (surs.length - nbObs - nbAbs > 1 ? "s" : "") + " · " + nbAbs + " ABS" + (doutes ? " · " + doutes + " à contrôler" : "")), h("small", { id: "derniere" }, annulable ? "Dernière saisie : " + der.valeur + ", " + der.nom : "Aucune saisie à annuler"), bouton("Annuler", "annulerSaisie", {}, "petit", { id: "annulerSaisie", disabled: !annulable, ariaLabel: "Annuler la dernière saisie" })), ap.length ? ap.map(a => {
          const nom = nomEleve(a.inscription_id), r = res(a.inscription_id), o = obsDe(a.inscription_id), d = { ins: a.inscription_id, nom, partie: p.id, cle: act.cle, depuis: o ? o.revision : 0 }, st = suite(a.inscription_id), ouvert = ui.parcours === a.inscription_id;
          const detail = (appelEnErreur(a) ? "Appel incohérent, saisie impossible" : st && st.erreur ? "Historique incohérent" : douteux(a.inscription_id) ? "Observation à contrôler, saisie impossible" : st && st.valides.length > 1 ? st.valides.map(x => x.nouvelle_valeur).join(" → ") : r ? "Observé" : "Non observé"), nomB = sous => h("button", { type: "button", className: "nomEleve", data: { act: "parcours", ins: a.inscription_id }, attrs: { "aria-expanded": String(ouvert) } }, qui(a.inscription_id), h("small", {}, sous));
          const avec = l => h("div", { data: { cle: a.inscription_id } }, l, ouvert ? panneau(d, st, s, exclue || casseDecision) : null);
          if (a.statut === "absent" && !a.arrivee_constatee) return avec(ligne([nomB(r ? "Absent, mais observé : " + r : appelEnErreur(a) ? detail : "Absent à l'appel")], null, badge("ABS", "rouge"), bouton("Arrivé", "arrivee", d, "petit", { ariaLabel: nom + " est arrivé" })));
          return avec(ligne([nomB(detail + (appelEnErreur(a) ? "" : a.arrivee_constatee ? " · retard à régulariser" : a.statut === "retard" ? " · retard " + a.retard_min + " min" : ""))], null, M.RESULTATS.map((v, k) => Object.assign(choix(v, "observer", { ...d, valeur: v }, r === v, "r" + k, nom + " : " + v), { disabled: (exclue || casseDecision) && r !== v }))));
        }) : vide(S.appel.length ? "Aucun élève identifiable dans cet appel." : "Aucun élève dans l'appel.")), h("p", { className: "aide", id: "legende" }, Aide.PAGES.ecrit.bref[0])];
    },
    progression(classe_id) {
      const s = seance(), c = parId("classe", classe_id || (s && s.classe_id)); if (!c) return [titre("Progression du cours"), carte(vide("Choisir une classe."), lien("Mes classes", "classes", "principal large"))];
      const mats = classe_id || !s ? M.vivants(B.matiere).sort((a, b) => a.ordre - b.ordre) : [parId("matiere", s.matiere_id)], blocs = mats.flatMap(m => partiesDe(c, m.id).map(x => ({ m, ...x })));
      const verrou = !classe_id && !!s && s.statut === "cloturee";
      return [titre("Progression du cours", c.nom, classe_id ? ["classe." + classe_id, c.nom] : ["seance", "Ma séance"]), !classe_id && contexte(), !classe_id && ferme(), noteDecision(c.id), blocs.length ? blocs.map(x => {
        const non = x.p.filter(p => !retenue(c.id, p.id)).length;
        return carte(h("h2", {}, x.c.titre), h("p", { className: "aide" }, x.m.libelle + (non ? " · " + pluriel(non, "partie") + " non retenue" + (non > 1 ? "s" : "") : "")), x.p.map((p, i) => {
          const d = decision(c.id, p.id), statut = M.statutProgression(B, c.id, p.id), casse = progressionEnErreur(c.id, p.id);
          return h("div", { className: "champ partie", data: { cle: "p" + p.id } }, h("label", { htmlFor: "pg" + i + x.c.id }, p.titre), d.retenue ? null : badge("Non retenue pour cette classe", "ocre"), h("select", { id: "pg" + i + x.c.id, disabled: verrou || casse || !d.retenue || d.erreur, data: { change: "progression", classe: c.id, partie: p.id, valeur: statut, seance: !classe_id && s ? s.id : null } }, Object.entries(M.PROGRESSIONS).map(o => opt(o, statut))),
            casse ? h("small", { className: "erreur" }, "Historique incohérent : modification impossible. Voir Paramètres, puis Assistance et diagnostic.") : null,
            h("div", { className: "choix gauches" }, bouton(d.retenue ? "Ne pas retenir" : "Réintégrer", "decider", { classe: c.id, parties: p.id, oui: d.retenue ? "" : "1" }, "petit", { disabled: verrou || d.erreur, ariaLabel: x.c.titre + ", " + p.titre + " : " + (d.retenue ? "ne pas retenir pour cette classe" : "réintégrer") })),
            d.lignes.length && !d.erreur ? pli("dec" + p.id, "Historique des décisions", h("ul", {}, d.lignes.map(e => h("li", {}, Brouillons.quand(e.cree_le) + " · " + (e.retenue_apres ? "réintégrée" : "non retenue"))))) : null);
        }), non < x.p.length ? bouton("Ne pas retenir ce chapitre", "decider", { classe: c.id, parties: x.p.map(p => p.id).join(), oui: "" }, "large", { disabled: verrou || x.p.some(p => decision(c.id, p.id).erreur) }) : null, non ? bouton("Réintégrer tout le chapitre", "decider", { classe: c.id, parties: x.p.map(p => p.id).join(), oui: "1" }, "large", { disabled: verrou || x.p.some(p => decision(c.id, p.id).erreur) }) : null);
      }) : carte(vide("Aucun chapitre pour ce niveau."), lien("Ouvrir les chapitres", "chapitres", "principal large")), h("p", { className: "aide" }, "La progression est propre à cette classe. Elle ne dépend pas de la préparation du cours. Une partie non retenue garde son statut et peut être réintégrée.")];
    },
    cloture() {
      const s = seance(), f = s.statut === "cloturee", av = compteAVerifier(), r = compteRegul(), p = partieCourante();
      return [titre(f ? "Séance clôturée" : "Clôturer la séance", f ? "Clôturée à " + heureDe(s.cloturee_le) + "." : "Possible même si des éléments restent à compléter : ils sont conservés.", ["seance", "Ma séance"]), contexte(), noteAppel(),
        carte(ligne("Appel", aControler() ? "Incomplet : à contrôler" : av ? pluriel(av, "élève") + " à vérifier" : "Complet", lien("Ouvrir", "appel")), ligne("Retards", r ? pluriel(r, "situation") + " à compléter" : "Rien à compléter", lien("Ouvrir", "retards")), ligne("Progression", p ? p.titre + " : " + (progressionEnErreur(s.classe_id, p.id) ? "à contrôler" : M.PROGRESSIONS[M.statutProgression(B, s.classe_id, p.id)] || "à contrôler") : "Aucune partie retenue ou aucun chapitre", lien("Ouvrir", "progression"))),
        f ? bouton("Rouvrir la séance", "rouvrir", {}, "principal large") : bouton("Clôturer la séance", "cloturer", {}, "principal large")];
    },
    analyses: () => avenir("Mes analyses", "Comprendre les résultats", ["Bilans individuels et collectifs", "Compétences et épreuves", "Mémorisation", "PACTE", "Équité et couverture", "Progression par classe"]),
    interventions: () => avenir("Mes interventions", "Agir puis vérifier", ["Remédiation", "Groupes", "Adaptations", "Suivi éducatif"]),
    traiter: () => avenir("À traiter", "Ne rien oublier", ["Saisies Pronote", "Retenues", "Rattrapages", "Corrections", "Réunions et rappels"]),
    classes: () => [titre("Mes classes"), carte(classesVivantes().length ? classesVivantes().map(c => ligne(c.nom, parId("niveau", c.niveau_id).libelle + " · " + pluriel(M.inscrits(B, c.id, aujourdhui()).length, "élève") + " inscrit" + (M.inscrits(B, c.id, aujourdhui()).length > 1 ? "s" : ""), lien("Ouvrir", "classe." + c.id))) : vide("Aucune classe."), lien("Gérer les classes", "config.classe", "large")), h("div", { className: "grille" }, ["Fiches individuelles", "Plans de classe", "Bilans et conseils", "Import des listes"].map(t => tuile(null, t)))],
    classe(i) {
      const c = parId("classe", i); if (!c) return E.classes(); const l = B.inscription.filter(x => x.classe_id === i).sort((a, b) => a.ordre - b.ordre);
      return [titre(c.nom, parId("niveau", c.niveau_id).libelle, ["classes", "Mes classes"]), carte(h("h2", {}, "Élèves fictifs"), l.map(x => ligne([h("strong", {}, nomSeul(x.id))], "N° interne " + x.numero + (x.date_entree ? " · entrée le " + x.date_entree.split("-").reverse().join("/") : "") + (x.statut === "inactive" ? " · inscription inactive" + (x.date_sortie ? " depuis le " + x.date_sortie.split("-").reverse().join("/") : "") : ""), bouton(x.statut === "active" ? "Désactiver" : "Réactiver", "inscription", { ins: x.id, active: x.statut === "active" ? "" : "1" }, "petit"))), l.length ? null : vide("Aucun élève."), bouton("Ajouter un élève fictif", "ajouterEleve", { classe: i }, "large"), h("p", { className: "aide" }, "Le nom est créé automatiquement. Cette version n'accepte aucun nom réel. Une inscription inactive n'apparaît pas dans un nouvel appel ; les anciennes séances sont conservées. Le numéro interne ne change jamais et n'est pas le numéro de Pronote.")), lien("Progression du cours", "progression." + i, "large"), lien("Vue de l'année", "annee." + i, "large")];
    },
    ressources: () => [titre("Mes ressources"), h("div", { className: "grille" }, tuile("chapitres", "Chapitres et parties", "Introduction, idées, arguments"), tuile("annee", "Vue de l'année", "Problématiques et idées"), tuile("documents", "Documents", "Références, sources, droits"), ["Programmes officiels", "Programmations", "Méthodologie", "Fiches de révision", "Questions flash", "Évaluations et barèmes", "Dossier d'inspection"].map(t => tuile(null, t)))],
    chapitres() {
      const l = M.vivants(B.chapitre).sort((a, b) => a.ordre - b.ordre), niv = actifs("niveau"), mat = actifs("matiere"), arch = B.chapitre.filter(c => c.archive_le);
      return [titre("Chapitres et parties", null, ["ressources", "Mes ressources"]), carte(l.length ? l.map(c => ligne(c.titre, parId("niveau", c.niveau_id).libelle + " · " + parId("matiere", c.matiere_id).libelle + " · " + pluriel(M.parties(B, c.id).length, "partie"), lien("Ouvrir", "chapitre." + c.id))) : vide("Aucun chapitre.")),
        carte(h("h2", {}, "Nouveau chapitre"), niv.length && mat.length ? suivi("Nouveau chapitre", () => h("form", { data: { form: "chapitre", cle: "n" + l.length + niv.join() + mat.join() } }, champ("Titre", h("input", { name: "titre", required: true, maxLength: 200 })), champ("Niveau", liste("chNiveau", niv.at(-1)[0], niv, "", { name: "niveau_id" })), champ("Matière", liste("chMatiere", mat[0][0], mat, "", { name: "matiere_id" })), champ("Nombre de parties", h("input", { name: "nombre", type: "number", min: "1", max: "20", required: true, inputMode: "numeric", attrs: { value: "3" } })), h("button", { className: "principal large" }, "Créer le chapitre")), "nouveau", { neuf: true }) : vide("Activer d'abord un niveau et une matière dans les paramètres.")),
        arch.length ? carte(h("h2", {}, "Chapitres archivés"), arch.map(c => ligne(c.titre, null, bouton("Restaurer", "archiver", { table: "chapitre", id: c.id, oui: "" }, "petit")))) : null];
    },
    chapitre(i) {
      const c = parId("chapitre", i); if (!c) return E.chapitres(); const l = M.parties(B, i), arch = B.partie.filter(p => p.chapitre_id === i && p.archive_le);
      return [titre(c.titre, parId("niveau", c.niveau_id).libelle + " · " + parId("matiere", c.matiere_id).libelle, ["chapitres", "Chapitres"]), carte(h("h2", {}, pluriel(l.length, "partie")), l.map((p, k) => { const v = M.versionCourante(B, p.id); return h("div", { className: "bloc", data: { cle: p.id } }, h("strong", {}, p.titre), h("small", {}, (v.problematique ? "Problématique renseignée" : "Problématique à renseigner") + " · " + pluriel(M.idees(B, v.id).length, "idée") + " · version " + v.numero_version), h("div", { className: "choix" }, lien("Préparer", "preparation." + p.id, "petit"), bouton("Voir", "aller", { r: "ensemble." + p.id }, "petit", { ariaLabel: "Voir " + p.titre }), bouton("↑", "deplacer", { partie: p.id, sens: -1 }, "petit", { disabled: !k, ariaLabel: "Monter " + p.titre }), bouton("↓", "deplacer", { partie: p.id, sens: 1 }, "petit", { disabled: k === l.length - 1, ariaLabel: "Descendre " + p.titre }), bouton("Archiver", "archiver", { table: "partie", id: p.id, oui: "1" }, "petit", { disabled: l.length < 2 }))); }),
        suivi("Nouvelle partie : " + c.titre, () => h("form", { data: { form: "partie", chapitre: i, cle: "p" + B.partie.length } }, champ("Ajouter une partie", h("input", { name: "titre", required: true, maxLength: 200, attrs: { value: "Partie " + (l.length + 1) } })), h("button", { className: "large" }, "Ajouter la partie")), "partie", { neuf: true })), lien("Documents du chapitre", "documents." + i, "large"),
        arch.length ? carte(h("h2", {}, "Parties archivées"), arch.map(p => ligne(p.titre, null, bouton("Restaurer", "archiver", { table: "partie", id: p.id, oui: "" }, "petit")))) : null,
        carte(suivi("Titre du chapitre : " + c.titre, () => h("form", { data: { form: "config", ref: M.referenceDe(c), table: "chapitre", id: i, cle: "t" + c.revision } }, champ("Titre du chapitre", h("input", { name: "titre", required: true, maxLength: 200, attrs: { value: c.titre } })), h("button", { className: "large" }, "Renommer le chapitre")), "titre"), bouton("Archiver le chapitre", "archiver", { table: "chapitre", id: i, oui: "1", vers: "chapitres" }, "large"))];
    },
    preparation(i) {
      const p = parId("partie", i); if (!p) return E.chapitres(); const v = M.versionCourante(B, i), c = M.contenuPreparation(B, v);
      return [titre("Préparation", parId("chapitre", p.chapitre_id).titre + " · version " + v.numero_version, ["chapitre." + p.chapitre_id, "Chapitre"]), etatDePreparation(v), noteDocuments(p, v),
        suivi("Préparation : " + p.titre, x => formulairePreparation(x || { titre: p.titre, ...enTexte(c) }, p, v), "", { structure: true, nommer: nommerPreparation, dire: direPreparation }), h("p", { className: "aide" }, "Si cette préparation a déjà servi en séance, une nouvelle version est créée. Les observations passées gardent l'ancienne."), lien("Voir toute la préparation", "ensemble." + i, "large")];
    },
    /* Lecture seule : tout le contenu d'une partie, dans une version au choix. */
    ensemble(i) {
      const [pi, n] = (i || "").split("~"), p = parId("partie", pi); if (!p) return E.chapitres(); const vs = B.preparation_version.filter(v => v.preparation_id === B.preparation.find(x => x.partie_id === pi).id).sort((a, b) => b.numero_version - a.numero_version), v = vs.find(x => x.numero_version === Number(n)) || vs[0], c = M.contenuPreparation(B, v);
      const nomDocument = i => { const x = parId("document_version", i), n = M.versionDocument(B, x.document_id); return x.titre + (n.id !== x.id ? " (version " + x.numero_version + ")" : "") + (parId("document", x.document_id).archive_le ? " (archivé)" : ""); }, mots = l => l.length ? h("p", { className: "mots" }, l.map(m => badge(m))) : null, docs = l => l.length ? h("small", {}, "Documents : " + l.map(nomDocument).join(" · ")) : null, manque = t => t || h("em", {}, "À compléter");
      return [titre(v.titre, parId("chapitre", p.chapitre_id).titre + " · version " + v.numero_version + (v.titre !== p.titre ? " · titre actuel : " + p.titre : ""), ["chapitre." + p.chapitre_id, "Chapitre"]), v === vs[0] ? noteDocuments(p, v) : null, vs.length > 1 ? carte(champ("Version", liste("versionVue", String(v.numero_version), vs.map(x => [String(x.numero_version), "Version " + x.numero_version + (x === vs[0] ? ", actuelle" : "")]), "version"))) : null,
        carte(h("h2", {}, "Introduction"), M.INTRO.filter(k => k !== "intro_pourquoi" || c.champs[k]).map(k => h("div", { className: "bloc" }, h("small", {}, RUBRIQUE[k]), h("p", {}, manque(c.champs[k])), mots(c.mots_cles[k])))), carte(h("h2", {}, "Problématique"), h("p", {}, manque(c.champs.problematique)), mots(c.mots_cles.problematique)),
        c.idees.length ? c.idees.map((x, k) => carte(h("h2", {}, "Idée générale " + (k + 1)), h("p", {}, h("strong", {}, x.mot_liaison ? x.mot_liaison + " " : "", manque(x.phrase))), mots(x.mots_cles), docs(x.documents), x.arguments.map((a, j) => h("div", { className: "bloc" }, h("small", {}, "Argument " + (j + 1)), h("p", {}, a.mot_liaison ? h("strong", {}, a.mot_liaison + " ") : null, manque(a.phrase)), mots(a.mots_cles), docs(a.documents))))) : carte(vide("Aucune idée générale.")),
        c.champs.conclusion ? carte(h("h2", {}, "Conclusion"), h("p", {}, c.champs.conclusion), mots(c.mots_cles.conclusion)) : null, c.reperes.length ? carte(h("h2", {}, "Repères"), c.reperes.map(x => h("div", { className: "bloc" }, h("strong", {}, x.libelle), h("small", {}, [M.REPERES[x.type], x.quand].filter(Boolean).join(" · ")), x.explication ? h("p", {}, x.explication) : null, mots(x.mots_cles), docs(x.documents)))) : null, lien("Modifier la préparation", "preparation." + pi, "principal large")];
    },
    /* Problématiques et idées de tous les chapitres, pour une classe ou un niveau. */
    annee(i) {
      const cl = classesVivantes(), niv = actifs("niveau"), cible = i || (cl[0] && cl[0].id) || (niv[0] && niv[0][0]), c = parId("classe", cible), nid = c ? c.niveau_id : cible, n = parId("niveau", nid); if (!n) return [titre("Vue de l'année", null, ["ressources", "Mes ressources"]), carte(vide("Activer d'abord un niveau ou créer une classe."), lien("Ouvrir les paramètres", "parametres", "large"))];
      const mats = M.vivants(B.matiere).filter(m => m.actif || M.chapitres(B, nid, m.id).length).sort((a, b) => a.ordre - b.ordre), mat = mats.some(m => m.id === ui.matiere) ? ui.matiere : "", groupes = mats.filter(m => !mat || m.id === mat).map(m => ({ m, l: M.chapitres(B, nid, m.id).map(x => ({ c: x, p: M.parties(B, x.id) })) })).filter(g => g.l.length), toutes = groupes.flatMap(g => g.l.flatMap(x => x.p));
      const etats = new Map(toutes.map(p => [p.id, M.etatPreparation(B, M.versionCourante(B, p.id))])), nb = f => toutes.filter(p => f(etats.get(p.id))).length + " sur " + toutes.length, retenues = c ? toutes.filter(p => retenue(c.id, p.id)) : [], par = k => retenues.filter(p => M.statutProgression(B, c.id, p.id) === k).length, non = c ? toutes.length - retenues.length : 0;
      return [titre("Vue de l'année", parId("annee_scolaire", B.profil_enseignant[0].annee_id).libelle + " · " + (c ? c.nom + ", " : "") + n.libelle, c && i ? ["classe." + i, c.nom] : ["ressources", "Mes ressources"]), carte(champ("Classe ou niveau", liste("anneeCible", cible, [...(cl.length ? [{ groupe: "Classes", options: cl.map(x => [x.id, x.nom]) }] : []), { groupe: "Niveaux", options: niv.some(x => x[0] === nid) ? niv : [...niv, [nid, n.libelle]] }], "anneeCible")), champ("Matière", liste("anneeMatiere", mat, [["", "Toutes"], ...mats.map(m => [m.id, m.libelle])], "anneeMatiere")),
          h("h2", {}, "Préparation des cours"), h("p", { className: "aide" }, "Pour toutes les classes de ce niveau."), h("ul", { id: "bilanAnnee", className: "bilans" }, [["Structure complète", e => e.structure], ["Des arguments pour chaque idée", e => e.idees > 0 && e.argumentees === e.idees], ["Conclusion", e => e.conclusion], ["Au moins un repère", e => e.reperes], ["Au moins un document", e => e.documents]].map(([t, q]) => h("li", {}, t + " : " + nb(q)))),
          c ? [h("h2", {}, "Progression de " + c.nom), h("p", { className: "bilan", id: "bilanProgression" }, Object.entries(M.PROGRESSIONS).map(([k, t]) => t + " : " + par(k)).join(" · ") + " · Non retenue : " + non)] : null), c ? noteDecision(c.id) : null,
        groupes.length ? groupes.flatMap(g => [h("h2", { className: "section" }, g.m.libelle), ...g.l.map(x => carte(h("h2", {}, x.c.titre), x.p.map(p => {
          const v = M.versionCourante(B, p.id), l = M.idees(B, v.id), exclue = c && !retenue(c.id, p.id);
          return h("div", { className: "bloc" + (exclue ? " exclue" : ""), data: { cle: p.id } }, h("div", { className: "tetePartie" }, h("strong", {}, p.titre), c ? badge(exclue ? "Non retenue" : M.PROGRESSIONS[M.statutProgression(B, c.id, p.id)] || "À contrôler", exclue ? "ocre" : "") : null), h("p", { className: "question" }, v.problematique || "Problématique à renseigner"), l.some(y => y.phrase_complete) ? h("ol", { className: "etapes" }, l.map(y => h("li", {}, y.phrase_complete || "À compléter"))) : null,
            pastilles(etats.get(p.id)), h("div", { className: "choix" }, bouton("Voir", "aller", { r: "ensemble." + p.id }, "petit", { ariaLabel: "Voir " + p.titre }), bouton("Préparer", "aller", { r: "preparation." + p.id }, "petit", { ariaLabel: "Préparer " + p.titre })));
        })))]) : carte(vide("Aucun chapitre pour ce choix."), lien("Ouvrir les chapitres", "chapitres", "large")), h("p", { className: "aide" }, "L'ordre est celui de la création des chapitres. Le calendrier et les programmes viendront dans un prochain lot.")];
    },
    documents(i) {
      const ch = parId("chapitre", i), l = M.vivants(B.chapitre).filter(c => !ch || c.id === i).sort((a, b) => a.ordre - b.ordre), arch = B.document.filter(d => d.archive_le && (!ch || d.chapitre_id === i));
      return [titre("Documents", ch ? ch.titre : "Références seulement : les images seront jointes dans un prochain lot.", ch ? ["chapitre." + i, "Chapitre"] : ["ressources", "Mes ressources"]), l.length ? l.map(c => { const d = M.vivants(B.document).filter(x => x.chapitre_id === c.id).map(x => ({ id: x.id, v: M.versionDocument(B, x.id) })).sort((a, b) => a.v.titre.localeCompare(b.v.titre, "fr")); return carte(h("h2", {}, c.titre), d.length ? d.map(x => ligne(x.v.titre, natureDe(x.v) + (x.v.numero_version > 1 ? " · version " + x.v.numero_version : ""), bouton("Ouvrir", "aller", { r: "document." + x.id }, "", { ariaLabel: "Ouvrir " + x.v.titre }))) : vide("Aucun document."), lien("Ajouter un document", "document.nouveau-" + c.id, "large")); }) : carte(vide("Créer d'abord un chapitre."), lien("Ouvrir les chapitres", "chapitres", "principal large")),
        arch.length ? carte(h("h2", {}, "Documents archivés"), arch.map(d => ligne(M.versionDocument(B, d.id).titre, null, bouton("Restaurer", "archiver", { table: "document", id: d.id, oui: "" }, "petit")))) : null];
    },
    document(i) {
      const neuf = (i || "").startsWith("nouveau-") ? parId("chapitre", i.slice(8)) : null, d = parId("document", i); if (!d && !neuf) return E.documents(); const c = neuf || parId("chapitre", d.chapitre_id), anciennes = d ? M.versionsDocument(B, d.id) : [], x = d ? anciennes[0] : { titre: "", type: "texte", nature: "source", ia: false, auteur: "", date_document: "", source: "", droits: "", legende: "", extrait: "", adresse: "", usage: "partageable" }, listes = o => Object.entries(o), usages = d ? usagesDe(d.id) : [];
      const t = (nom, label, max, req) => champ(label, h("input", { name: nom, maxLength: max, required: !!req, autocomplete: "off", attrs: { value: x[nom] } })), zone = (nom, label, max, rows) => champ(label, h("textarea", { name: nom, maxLength: max, rows }, x[nom]));
      return [titre(neuf ? "Nouveau document" : "Document", c.titre + (d ? " · version " + x.numero_version : ""), ["documents." + c.id, "Documents"]), suivi(neuf ? "Nouveau document : " + c.titre : "Document : " + x.titre, () => h("form", { className: "carte", data: { form: "document", ref: d ? M.referenceDe(x) : null, id: d ? d.id : "", chapitre: c.id, cle: d ? M.referenceDe(x) : "n" + B.document.length } },
          t("titre", "Titre", 200, true), champ("Type", liste("docType", x.type, listes(M.TYPES_DOCUMENT), "", { name: "type" })), champ("Nature", liste("docNature", x.nature, listes(M.NATURES), "", { name: "nature" })), h("label", { className: "case" }, h("input", { type: "checkbox", name: "ia", checked: x.ia }), "Produit par une intelligence artificielle"),
          t("auteur", "Auteur", 200), t("date_document", "Date du document", 100), t("source", "Source", 500), t("droits", "Droits d'utilisation", 300), zone("legende", "Légende", 1000, 2), zone("extrait", "Texte ou extrait", 10000, 4), champ("Adresse Internet, si elle existe (https)", h("input", { name: "adresse", type: "url", pattern: "https://.*", title: "Une adresse commençant par https://", maxLength: 1000, attrs: { value: x.adresse } })), champ("Usage", liste("docUsage", x.usage, listes(M.USAGES), "", { name: "usage" })), h("button", { className: "principal large" }, "Enregistrer le document")), "document", { neuf: !d }), d ? h("p", { className: "aide" }, "Si ce document a déjà servi en séance, une nouvelle version est créée. Les séances passées gardent la leur.") : null,
        d ? carte(h("h2", {}, "Rattaché à"), usages.length ? h("ul", {}, usages.map(u => h("li", {}, u))) : vide("Aucun élément. Le rattachement se fait dans la préparation."), x.adresse ? h("p", {}, h("a", { href: x.adresse, target: "_blank", rel: "noopener noreferrer" }, "Ouvrir l'adresse"), h("small", {}, "Connexion Internet nécessaire.")) : null, bouton("Archiver", "archiver", { table: "document", id: d.id, oui: "1", vers: "documents." + c.id }, "large")) : null, anciennes.length > 1 ? carte(h("h2", {}, "Versions précédentes"), anciennes.slice(1).map(y => pli("dv" + y.id, "Version " + y.numero_version + " : " + y.titre, h("p", {}, natureDe(y)), h("small", {}, [y.auteur, y.date_document, y.source, y.droits].filter(Boolean).join(" · ")), y.legende ? h("p", {}, y.legende) : null, y.extrait ? h("p", {}, y.extrait) : null))) : null];
    },
    parametres: () => [titre("Paramètres"), h("div", { className: "grille" }, tuile("profil", "Profil enseignant", [B.profil_enseignant[0].prenom, B.profil_enseignant[0].nom].filter(Boolean).join(" ") || "À compléter"), tuile("config.annee_scolaire", "Année scolaire", parId("annee_scolaire", B.profil_enseignant[0].annee_id).libelle), Object.entries(CONF).filter(([k]) => k !== "annee_scolaire").map(([k, c]) => tuile("config." + k, c.titre, pluriel(M.vivants(B[k]).filter(x => x.actif !== false).length, "actif").replace(/^(\d+) actif(s?)$/, (_, n, s) => n + " " + (c.f ? "active" : "actif") + s))), tuile("guide", "Guide d'utilisation", "Une page courte par tâche"), tuile("sauvegarde", "Sauvegarde et espaces", espace.libelle), tuile("essais", "Essais et version", "Version " + V.app), tuile("assistance", "Assistance et diagnostic", "Contrôle, rapport, récupération"), tuile(null, "Verrouillage et protection"))],
    profil() {
      const p = B.profil_enseignant[0], per = M.vivants(B.periode).filter(x => x.annee_id === p.annee_id).sort((a, b) => a.ordre - b.ordre);
      return [titre("Profil enseignant", "Aucun nom réel n'est nécessaire pour les essais.", ["parametres", "Paramètres"]), carte(suivi("Profil enseignant", () => h("form", { data: { form: "config", ref: M.referenceDe(p), table: "profil_enseignant", id: p.id, cle: "" + p.revision + per.map(x => x.libelle) } }, ["prenom:Prénom", "nom:Nom", "etablissement:Établissement (facultatif)"].map(x => { const [c, t] = x.split(":"); return champ(t, h("input", { name: c, maxLength: 100, autocomplete: "off", attrs: { value: p[c] } })); }), champ("Période en cours", liste("prPeriode", p.periode_id || "", [["", "Non précisée"], ...per.map(x => [x.id, x.libelle])], "", { name: "periode_id" })), h("button", { className: "principal large" }, "Enregistrer"))))];
    },
    config(table) {
      const c = CONF[table]; if (!c) return E.parametres(); const l = B[table].filter(x => !x.archive_le).sort(c.tri || ((a, b) => a.ordre - b.ordre)), arch = B[table].filter(x => x.archive_le), ed = ui.edition && ui.edition.table === table ? ui.edition : null;
      const formulaire = o => suivi(c.titre + " : " + (o ? c.nom(o) : "nouvel élément"), () => h("form", { className: "apercu", data: { form: "config", ref: o ? M.referenceDe(o) : null, table, id: o ? o.id : "", cle: (o ? o.id + o.revision : "n" + B[table].length) } }, c.champs(o || {}).map(([n, t, type, opts, req = true]) => champ(t, type === "liste" ? liste("cf_" + n, (o && String(o[n])) || opts[0][0], opts, "", { name: n }) : h("input", { name: n, type, required: req, maxLength: 100, attrs: { value: (o && o[n]) || "" } }))), h("button", { className: "principal large" }, "Enregistrer"), bouton("Fermer", "editer", { table, id: "" , fermer: "1" }, "large")), o ? o.id : "nouveau", { neuf: !o, vise: JSON.stringify({ edition: { table, id: o ? o.id : "" } }) });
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
      return [titre("Sauvegarde et espaces", "Chaque espace a ses propres données.", ["parametres", "Paramètres"]), carte(champ("Espace ouvert", liste("espace", espace.id, ui.espaces.map(e => [e.id, e.libelle]), "espace")), h("p", { className: "bilan" }, "Code de toutes les données : ", h("strong", { id: "codeComplet" }, tech.complet)), bouton("Sauvegarder cet espace", "sauver", {}, "principal large", { id: "sauver" }), bouton("Sauvegarder tous les espaces (" + ui.espaces.length + ")", "sauverTout", {}, "large", { id: "sauverTout" }), h("p", { className: "aide" }, "Fichier non chiffré : données fictives uniquement. Vérifier qu'il se trouve bien dans Téléchargements.")),
        carte(h("h2", {}, "Restaurer"), choixFichier()), carteCopies(), carteCreer()];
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
      return [carte(h("h2", {}, "Restaurer une sauvegarde"), h("p", {}, "Un nouvel espace est créé. L'espace qui ne s'ouvre pas est conservé."), choixFichier()), carteCopies(), carteCreer(), carteSecours(ui.espaces || []), carteRapport()];
    },
    essais() {
      const l = [[tech.installee, "Ouverte comme application", "Ouverte dans le navigateur"], [tech.hors, "Prête hors connexion", "Pas encore prête hors connexion"], [tech.persistant, "Stockage protégé par Chrome", "Stockage non protégé par Chrome"]];
      const cmp = (r, c) => !r ? "Aucun code mémorisé" : r === c ? "✓ Identique au code mémorisé (" + r + ")" : "Différent du code mémorisé (" + r + ")", cl = (r, c) => "comparaison " + (!r ? "" : r === c ? "bon" : "attention");
      return [titre("Essais et version", "Version " + V.app + " · schéma " + V.schema, ["parametres", "Paramètres"]), carte(h("h2", {}, "Mise à jour"), h("p", { id: "etatMaj", attrs: { role: "status" } }, etatMaj.texte || "Aucune recherche effectuée."), bouton("Rechercher une mise à jour", "chercher", {}, "large", { id: "chercher" }), invite && !tech.installee ? bouton("Installer l'application", "installer", {}, "principal large") : null, h("ul", {}, l.map(([ok, a, b]) => h("li", { className: ok ? "bon" : "attention" }, ok ? "✓ " + a : "○ " + b)))),
        carte(h("h2", {}, "Codes de contrôle"), h("p", {}, "Résultats du travail écrit"), h("div", { className: "code", id: "code" }, tech.resultats), h("p", { className: cl(reference.resultats, tech.resultats), id: "comparaison" }, cmp(reference.resultats, tech.resultats)), h("p", {}, "Toutes les données"), h("div", { className: "code" }, tech.complet), h("p", { className: cl(reference.complet, tech.complet) }, cmp(reference.complet, tech.complet)), bouton("Mémoriser ces codes", "memoriser", {}, "principal large", { id: "memoriser" })),
        carteMaj(), carteAutocontrole(),
        carte(h("h2", {}, "À vérifier à la main"), h("p", { className: "aide" }, "Ce qu'un programme ne peut pas vérifier à votre place. Environ 5 minutes."), ESSAIS.map(([c, t, d], i) => h("div", { className: "bloc" }, h("strong", {}, i + 1 + ". " + t), h("small", {}, d), h("div", { className: "choix" }, ["Réussi", "Échec"].map((r, k) => choix(r, "essai", { essai: c, res: r }, essais[c] === r, k ? "r2 petit" : "r0 petit"))))), bouton("Essayer l'écran de récupération", "simuler", {}, "large", { id: "simuler" }), bouton("Autocontrôle des fichiers abîmés", "auto", {}, "large", { id: "auto" }), h("ul", { id: "autoResultat" }, (ui.auto || []).map(([t, ok]) => h("li", { className: ok ? "bon" : "erreur" }, (ok ? "✓ " : "✗ ") + t))), bouton("Copier le rapport", "copier", {}, "principal large", { id: "copier" }), ui.rapport ? h("textarea", { id: "rapport", rows: 14, readOnly: true, attrs: { "aria-label": "Rapport" } }, ui.rapport) : null, ui.rapport ? bouton("Sélectionner tout le texte", "selectionner", { cible: "rapport" }, "large") : null)];
    }
  };
  const choixFichier = () => [h("label", { className: "bouton" }, "Choisir une sauvegarde", h("input", { id: "fichier", type: "file", data: { change: "fichier" } })), paquet ? h("div", { className: "apercu", id: "apercu" }, paquet.lignes.map((l, i) => h("p", {}, i ? l : h("strong", {}, l))), bouton(paquet.deja ? "Ouvrir cet espace" : "Restaurer dans un nouvel espace", "restaurer", {}, "principal large", { id: "restaurer" })) : null, groupe ? apercuGroupe() : null];
  const apercuGroupe = () => { const l = groupe.lignes, reste = l.filter(x => x.etat === "pret"); return h("div", { className: "apercu", id: "apercuGroupe" }, h("p", {}, h("strong", {}, "Sauvegarde groupée")), h("p", {}, "Créée le " + new Date(groupe.cree_le).toLocaleString("fr-FR") + ", version " + groupe.version + ", " + pluriel(l.length, "espace") + "."), groupe.absents.length ? h("p", { className: "attention" }, "Absents de ce fichier : " + groupe.absents.map(x => x.espace).join(", ") + ".") : null,
    l.map((x, i) => ligne(x.espace, { pret: x.detail, deja: "Déjà présent, contenu identique", fait: "Restauré dans « " + x.nouveau + " »", refuse: "Non restaurable : " + x.cause }[x.etat], x.etat === "pret" ? bouton("Restaurer", "restaurerDuGroupe", { numero: i }, "petit", { ariaLabel: "Restaurer " + x.espace }) : null)), reste.length > 1 ? bouton("Restaurer les " + reste.length + " espaces", "restaurerDuGroupe", {}, "principal large", { id: "restaurerTout" }) : null, h("p", { className: "aide" }, "Chaque restauration crée un nouvel espace. Rien n'est remplacé.")); };
  /* Copies faites par l'application avant une mise à niveau. Elles restent jusqu'à une demande explicite, confirmée. */
  const carteCopies = () => { const l = ui.copies || []; return l.length ? h("section", { className: "carte", id: "copies" }, h("h2", {}, "Copies de précaution"), h("p", {}, pluriel(l.length, "copie") + " faite" + (l.length > 1 ? "s" : "") + " avant une mise à niveau, " + Math.max(1, Math.round(l.reduce((n, x) => n + x.taille, 0) / 1e6)) + " Mo environ. Elles sont sur cet appareil seulement."),
    l.map(x => ligne(x.libelle, "Du " + new Date(x.date).toLocaleString("fr-FR") + ", schéma " + x.schema, bouton("Restaurer", "restaurerCopie", { copie: x.id }, "petit", { ariaLabel: "Restaurer la copie de " + x.libelle }), bouton("Fichier", "exporterCopie", { copie: x.id }, "petit", { ariaLabel: "Enregistrer la copie de " + x.libelle + " dans un fichier" }))), ui.effacerCopies ? h("div", { className: "note" }, h("p", {}, "Effacer définitivement ces copies ? Les espaces ne sont pas touchés. Vérifier d'abord que chaque espace s'ouvre bien."), h("div", { className: "choix" }, bouton("Effacer les copies", "effacerCopies", { oui: "1" }, "petit"), bouton("Les garder", "effacerCopies", { non: "1" }, "principal"))) : bouton("Effacer ces copies…", "effacerCopies", {}, "large")) : null; };
  const carteMaj = () => {
    const { rapport: r, termine } = ui.maj || {}; if (!r && termine) return null; const v = r && Maintenance.verdict(r), k = r && Maintenance.NIVEAUX[v].charAt(0) + Maintenance.NIVEAUX[v].slice(1).toLowerCase();
    const TEXTES = { conservee: ["bon", "✓ " + k + ". Tous les espaces sont en ordre, codes identiques avant et après."], integre: ["bon", "✓ " + k + ". Aucune anomalie. C'est la première mise à jour contrôlée : la version précédente ne relevait pas encore les codes, il n'y a donc rien à comparer."], non_demontree: ["attention", "○ " + k + " pour un espace au moins. Aucune anomalie trouvée, mais la preuve manque. Copier le rapport."], attente: ["attention", "○ " + k + ". Un espace attend encore : fermer les autres fenêtres, puis rouvrir l'application."], anomalie: ["erreur", "✗ " + k + ". Ne rien effacer, copier le rapport."] };
    const [classe, texte] = termine ? TEXTES[v] : ["erreur", "✗ Le contrôle de cette version n'est pas terminé. Fermer puis rouvrir l'application."];
    return h("section", { className: "carte", id: "carteMaj" }, h("h2", {}, "Contrôle après la mise à jour"), h("p", { className: classe }, texte), r ? h("details", { className: "pli", data: { cle: "detailMaj" } }, h("summary", {}, "Version " + r.version + ", " + new Date(r.date).toLocaleString("fr-FR")), h("ul", { id: "detailMaj" }, Maintenance.rediger(r).slice(1).map(t => h("li", {}, t.trim())))) : null);
  };
  const LISTES = [["reussi", "Réussis", "bon", "✓ "], ["echec", "Échoués", "erreur", "✗ "]];
  const carteAutocontrole = () => { const r = ui.autocontrole; return h("section", { className: "carte", id: "carteAutocontrole" }, h("h2", {}, "Autocontrôle complet"), h("p", {}, "Essaie l'application sur cet appareil, avec des données fictives placées à part. Vos espaces ne sont pas modifiés. Fonctionne sans réseau. Garder l'écran allumé."), bouton("Lancer l'autocontrôle complet", "autocontroleComplet", {}, "principal large", { id: "autocontroleComplet" }),
    r ? [h("p", { id: "verdict", className: r.echecs ? "erreur" : "bon" }, r.echecs ? "✗ " + pluriel(r.echecs, "échec") + " sur " + r.total + " contrôles" : "✓ " + r.total + " contrôles réussis"), h("small", {}, "Le " + new Date(r.date).toLocaleString("fr-FR") + (r.reseau ? "" : ", sans réseau")), LISTES.map(([k, t, c, s]) => { const l = r.lignes.filter(x => x.ok === (k === "reussi")); return l.length ? h("details", { className: "pli", open: k === "echec", data: { cle: "auto" + k } }, h("summary", {}, t + " : " + l.length), h("ul", {}, l.map(x => h("li", { className: c }, s + x.theme + " : " + x.nom)))) : null; }), h("details", { className: "pli", data: { cle: "autotemps" } }, h("summary", {}, "Temps mesurés"), h("ul", {}, r.temps.map(([t, v]) => h("li", {}, t + " : " + v + " ms")))) ] : null); };
  const carteCreer = () => carte(h("h2", {}, "Créer un espace d'essai"), h("div", { className: "champ" }, Object.entries(M.JEUX).map(([k, j]) => bouton(j[0], "creerEspace", { jeu: k }, "large"))));
  const etatEspace = r => h("div", { className: "bloc" }, h("strong", {}, r.espace.libelle), h("p", { className: r.etat === "sain" ? "bon" : "erreur" }, (r.etat === "sain" ? "✓ " : "✗ ") + pluriel(r.lignes, "ligne") + ", " + Assistance.ETATS[r.etat]), r.etat === "sain" && r.version < V.schema ? h("small", {}, "Schéma " + r.version + " : mise à niveau à la prochaine ouverture.") : null,
    r.illisibles || r.inconnu ? h("small", {}, r.inconnu ? "Des lignes sont illisibles, leur nombre est inconnu." : pluriel(r.illisibles, "ligne") + " illisible" + (r.illisibles > 1 ? "s" : "") + ".") : null, r.anomalies.length ? h("ul", {}, [...new Set(r.anomalies)].slice(0, 5).map(a => h("li", {}, a))) : null);
  const carteRapport = () => carte(h("h2", {}, "Rapport de diagnostic"), h("p", {}, "Peut être transmis pour assistance. Il ne contient aucun nom, aucun texte saisi et aucun résultat individuel."), bouton("Copier le rapport de diagnostic", "diagnostic", {}, "large", { id: "diagnostic" }), ui.diagnostic ? h("textarea", { id: "texteDiagnostic", rows: 12, readOnly: true, attrs: { "aria-label": "Rapport de diagnostic" } }, ui.diagnostic) : null, ui.diagnostic ? bouton("Sélectionner tout le texte", "selectionner", { cible: "texteDiagnostic" }, "large") : null);
  const carteSecours = l => h("section", { className: "carte prive" }, h("h2", {}, "Export de secours — privé"), h("p", {}, "Pour un espace qui ne s'ouvre plus. Fermer d'abord les autres fenêtres de l'application. Le fichier contient les données de l'espace : ne jamais l'envoyer pour un diagnostic."), l.map(e => bouton("Exporter « " + e.libelle + " »", "secours", { espace: e.id }, "large")), ui.secours ? h("div", { className: "apercu", id: "resumeSecours" }, ui.secours.map(t => h("p", {}, t))) : null, h("p", { className: "aide" }, "L'espace n'est pas modifié. Ce n'est pas une sauvegarde : l'application ne peut pas restaurer ce fichier."));
  const champ = (t, el) => { if (!el.id) el.id = "c_" + (el.name || "x"); return h("div", { className: "champ" }, h("label", { htmlFor: el.id }, t), el); };
  /* Parcours d'un élève dans l'activité : suite effective, puis tout l'historique. Aucune conclusion n'en est tirée. */
  const quand = (iso, s) => (M.dateLocale(new Date(iso)) === s.date_locale ? "" : new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + ", ") + heureDe(iso);
  const dire = v => v === null ? "non observé" : v;
  function panneau(d, st, s, ferme) {
    if (st && st.erreur) return h("div", { className: "apercu parcours" }, h("strong", {}, "Historique incohérent"), h("p", {}, "Le parcours ne peut pas être affiché et aucune saisie n'est possible pour cet élève dans cette activité. Rien n'a été modifié."), lien("Assistance et diagnostic", "assistance", "large"), bouton("Fermer", "parcours", { ins: d.ins }, "large"));
    const l = []; if (st) {
      for (const x of st.nouvelles.filter(y => y.nature === "observation")) { const f = st.nouvelles.find(y => y.annule_id === x.id), t = quand(x.cree_le, s) + " · " + x.nouvelle_valeur; l.push(h("li", {}, f ? [h("s", {}, t), " " + (f.nature === "retrait" ? "retirée" : "annulée") + " à " + quand(f.cree_le, s)] : t)); }
      if (st.anciennes.length) { const f = st.nouvelles.find(y => y.nature !== "observation" && !y.annule_id); l.unshift(h("li", {}, "Avant la version 0.3.0 : résultat ", f ? h("s", {}, dire(st.depart)) : dire(st.depart), f ? ", retiré à " + quand(f.cree_le, s) : "", h("details", {}, h("summary", {}, pluriel(st.anciennes.length, "saisie") + " de nature indéterminée"), h("ul", {}, st.anciennes.map(x => h("li", {}, quand(x.cree_le, s) + " · " + dire(x.ancienne_valeur) + " puis " + dire(x.nouvelle_valeur))))))); }
    }
    return h("div", { className: "apercu parcours" }, h("strong", {}, "Parcours : " + (st && st.valides.length ? st.valides.map(x => x.nouvelle_valeur).join(" → ") : "aucune observation")), l.length ? h("ul", {}, l) : null,
      ferme ? null : h("p", {}, "Ajouter une observation, même identique"), ferme ? null : h("div", { className: "choix quatre" }, M.RESULTATS.map(v => bouton(v, "observer", { ...d, valeur: v, nouvelle: "1" }, "", { ariaLabel: d.nom + " : nouvelle observation " + v }))), h("p", { className: "aide" }, "Cette suite ne prouve pas à elle seule un progrès."), bouton("Fermer le parcours", "parcours", { ins: d.ins }, "large"));
  }
  /* ---------- Formulaire de préparation : construit à partir d'un contenu, relu de la même façon ---------- */
  const RUBRIQUE = { intro_quoi: "Quoi ?", intro_quand: "Quand ?", intro_qui: "Qui ?", intro_ou: "Où ?", intro_pourquoi: "Pourquoi ? (facultatif)" }, enLigne = l => l.join(", ");
  /* Mots-clés affichés sur une ligne, séparés par des virgules. */
  function enTexte(c) { const x = o => ({ ...o, mots_cles: enLigne(o.mots_cles) }); return { champs: c.champs, mots_cles: Object.fromEntries(M.RUBRIQUES.map(k => [k, enLigne(c.mots_cles[k])])), idees: c.idees.map(i => ({ ...x(i), arguments: i.arguments.map(x) })), reperes: c.reperes.map(x) }; }
  let rang = 0;
  const saisie = (c, label, valeur, max, rows, props = {}) => champ(label, rows ? h("textarea", { id: "z" + ++rang, rows, maxLength: max, data: { c }, ...props }, valeur || "") : h("input", { id: "z" + ++rang, maxLength: max, autocomplete: "off", data: { c }, attrs: { value: valeur || "" }, ...props }));
  const boutonDocs = l => bouton("Documents (" + l.length + ")", "choisirDocs", {}, "petit"), outils = nom => [bouton("↑", "monterBloc", {}, "petit", { ariaLabel: "Monter " + nom }), bouton("Retirer", "retirerBloc", {}, "petit", { ariaLabel: "Retirer " + nom })];
  const AIDE_MOTS = "Mots-clés, séparés par des virgules";
  const argument = (a = {}) => h("div", { className: "bloc argument", data: { bloc: "argument", identite: a.identite || M.id(), docs: JSON.stringify(a.documents || []) } }, saisie("phrase", "Argument", a.phrase, 1000, 2), saisie("mots_cles", AIDE_MOTS, a.mots_cles, 2000), saisie("mot_liaison", "Mot de liaison (facultatif)", a.mot_liaison, 100), h("div", { className: "choix" }, boutonDocs(a.documents || []), outils("cet argument")));
  const resumeIdee = n => "Arguments, mots-clés, documents" + (n ? " · " + pluriel(n, "argument") : "");
  function idee(x = {}, k) {
    const l = x.arguments || [], t = h("textarea", { id: "idee" + k, rows: 2, maxLength: 1000, data: { idee: "1", c: "phrase" } }, x.phrase || "");
    return h("div", { className: "bloc idee", data: { bloc: "idee", identite: x.identite || M.id(), docs: JSON.stringify(x.documents || []) } }, h("div", { className: "champ" }, h("label", { htmlFor: "idee" + k }, "Idée générale " + k), t), h("details", { className: "pli", open: !!(ui.plis && ui.plis.has("idee" + k)), data: { pli: "idee" + k } }, h("summary", {}, resumeIdee(l.length)),
      saisie("mots_cles", AIDE_MOTS, x.mots_cles, 2000), saisie("mot_liaison", "Mot de liaison (facultatif)", x.mot_liaison, 100), h("div", { className: "choix" }, boutonDocs(x.documents || []), outils("cette idée")), h("div", { className: "arguments" }, l.map(argument)), bouton("Ajouter un argument", "ajouterArgument", {}, "large")));
  }
  const repereForme = (x = {}) => h("div", { className: "bloc", data: { bloc: "repere", identite: x.identite || M.id(), docs: JSON.stringify(x.documents || []) } }, champ("Type", liste("z" + ++rang, x.type || "date", Object.entries(M.REPERES), "")), saisie("libelle", "Nom du repère", x.libelle, 200), saisie("quand", "Date ou période", x.quand, 100), saisie("explication", "Explication courte, rôle", x.explication, 1000, 2), saisie("mots_cles", AIDE_MOTS, x.mots_cles, 2000), h("div", { className: "choix" }, boutonDocs(x.documents || []), outils("ce repère")));
  function formulairePreparation(x, p, v) {
    const mot = (k, label) => champ(label, h("input", { name: "mots_" + k, id: "mots_" + k, maxLength: 2000, autocomplete: "off", attrs: { value: x.mots_cles[k] } }));
    const f = h("form", { data: { form: "preparation", ref: M.referenceDe(v, p), partie: p.id, chapitre: p.chapitre_id, cle: M.referenceDe(v, p) } },
      carte(champ("Titre de la partie", h("input", { name: "titre", required: true, maxLength: 200, attrs: { value: x.titre } }))), carte(h("h2", {}, "Introduction"), M.INTRO.map(c => champ(RUBRIQUE[c], h("input", { name: c, maxLength: 500, attrs: { value: x.champs[c] } }))), pli("motsIntro", "Mots-clés de l'introduction", h("p", { className: "aide" }, "Séparés par des virgules."), M.INTRO.map(c => mot(c, "Mots-clés : " + RUBRIQUE[c].replace(" (facultatif)", ""))))),
      carte(champ("Problématique", h("textarea", { name: "problematique", rows: 3, maxLength: 1000 }, x.champs.problematique)), mot("problematique", "Mots-clés de la problématique")), carte(h("h2", {}, "Idées générales"), h("div", { id: "idees" }, x.idees.map((y, k) => idee(y, k + 1))), bouton("Ajouter une idée", "ajouterIdee", {}, "large"), bouton("Retirer la dernière idée", "retirerIdee", {}, "large")),
      carte(champ("Conclusion", h("textarea", { name: "conclusion", rows: 3, maxLength: 2000 }, x.champs.conclusion)), mot("conclusion", "Mots-clés de la conclusion")), carte(pli("reperes", "Repères (" + x.reperes.length + ")", h("p", { className: "aide" }, "Dates, événements, personnages, notions, lieux."), h("div", { id: "reperes" }, x.reperes.map(repereForme)), bouton("Ajouter un repère", "ajouterRepere", {}, "large"))), h("button", { className: "principal large" }, "Enregistrer la préparation"));
    renumeroter(f); return f;
  }
  function renumeroter(f) {
    [...f.querySelector("#idees").children].forEach((n, k) => {
      const t = n.querySelector("[data-idee]"), l = n.querySelector("label"), a = [...n.querySelectorAll("[data-bloc=argument]")]; t.id = l.htmlFor = "idee" + (k + 1); l.textContent = "Idée générale " + (k + 1); n.querySelector("details").dataset.pli = "idee" + (k + 1); n.querySelector("summary").textContent = resumeIdee(a.length); a.forEach((x, j) => { x.querySelector("label").textContent = "Argument " + (j + 1); });
    });
    f.querySelector("[data-pli=reperes] summary").textContent = "Repères (" + f.querySelector("#reperes").children.length + ")";
  }
  function lirePreparation(f) {
    /* Un argument est à l'intérieur de son idée : ne lire que les champs propres à chaque bloc. */
    const bloc = n => ({ identite: n.dataset.identite, ...Object.fromEntries([...n.querySelectorAll("[data-c]")].filter(e => e.closest("[data-bloc]") === n).map(e => [e.dataset.c, e.value.trim()])), documents: JSON.parse(n.dataset.docs) }), nom = c => f.elements[c].value.trim();
    return { titre: nom("titre"), champs: Object.fromEntries(M.RUBRIQUES.map(c => [c, nom(c)])), mots_cles: Object.fromEntries(M.RUBRIQUES.map(c => [c, nom("mots_" + c)])), idees: [...f.querySelector("#idees").children].map(n => ({ ...bloc(n), arguments: [...n.querySelectorAll("[data-bloc=argument]")].map(bloc) })), reperes: [...f.querySelector("#reperes").children].map(n => ({ ...bloc(n), type: n.querySelector("select").value })) };
  }
  Brouillons.definirLecteur("preparation", lirePreparation);
  /* Changement de structure du formulaire : renuméroter et conserver. */
  const retouche = b => { const f = b.closest("form"); renumeroter(f); Brouillons.noter(f); };
  const natureDe = d => M.TYPES_DOCUMENT[d.type] + " · " + M.NATURES[d.nature] + (d.ia ? " · produit par IA" : "") + (d.usage === "enseignante" ? " · réservé à l'enseignant" : "");
  /* Éléments des préparations actuelles qui citent ce document, dans une version ou une autre. */
  function usagesDe(i) {
    const vs = new Map(M.versionsDocument(B, i).map((v, k) => [v.id, k ? " (version " + v.numero_version + ")" : ""]));
    return M.vivants(B.partie).flatMap(p => { const c = M.contenuPreparation(B, M.versionCourante(B, p.id)), a = (x, t) => x.documents.filter(d => vs.has(d)).map(d => t + vs.get(d)); return [...c.idees.flatMap((x, k) => [...a(x, "idée " + (k + 1)), ...x.arguments.flatMap((y, j) => a(y, "idée " + (k + 1) + ", argument " + (j + 1)))]), ...c.reperes.flatMap(x => a(x, "repère « " + x.libelle + " »"))].map(t => p.titre + ", " + t); });
  }
  /* Quantités préparées, jamais un jugement : une structure complète n'est pas un cours entièrement préparé. */
  const pastilles = e => h("p", { className: "mots etat" }, [[e.structure, e.structure ? "Structure complète" : "Structure : " + e.manques.join(", ")], [e.arguments, "Arguments : " + (e.arguments ? e.arguments + ", " + e.argumentees + " idée" + (e.argumentees > 1 ? "s" : "") + " sur " + e.idees : "aucun")], [e.mots, "Mots-clés : " + (e.mots || "aucun")], [e.reperes, "Repères : " + (e.reperes || "aucun")], [e.documents, "Documents : " + (e.documents || "aucun")], [e.conclusion, "Conclusion : " + (e.conclusion ? "oui" : "non")]].map(([ok, t]) => badge(t, ok ? "vert" : "")));
  const etatDePreparation = v => h("div", { id: "etatPreparation" }, pastilles(M.etatPreparation(B, v)));
  /* Documents cités dans une version antérieure : signalés, actualisés d'un seul appui. */
  function noteDocuments(p, v) {
    const c = M.contenuPreparation(B, v), ids = new Set([...c.idees, ...c.idees.flatMap(i => i.arguments), ...c.reperes].flatMap(x => x.documents)), l = [...ids].map(i => parId("document_version", i)).filter(x => M.versionDocument(B, x.document_id).id !== x.id);
    return l.length ? h("div", { className: "note", id: "documentsModifies" }, h("p", {}, (l.length > 1 ? "Documents modifiés depuis leur utilisation : " : "Document modifié depuis son utilisation : ") + l.map(x => x.titre).join(", ") + "."), bouton("Utiliser " + (l.length > 1 ? "les versions actuelles" : "la version actuelle"), "actualiserDocuments", { partie: p.id }, "large")) : null;
  }
  /* Noms et valeurs montrés quand une même rubrique a été modifiée des deux côtés. */
  function nommerPreparation(ch) {
    const noms = { titre: "Titre de la partie", problematique: "Problématique", conclusion: "Conclusion", idees: "Idées générales", reperes: "Repères", arguments: "arguments", phrase: "", mots_cles: "mots-clés", mot_liaison: "mot de liaison", documents: "documents", ordre: "ordre", type: "type", libelle: "nom", quand: "date", explication: "explication", ...Object.fromEntries(Object.entries(RUBRIQUE).map(([k, t]) => [k, t.replace(" (facultatif)", "")])) };
    if (ch[0] === "champs") return noms[ch[1]]; if (ch[0] === "mots_cles") return "Mots-clés : " + noms[ch[1]];
    const [q, k, ...reste] = ch; if (k === undefined) return noms[q]; if (k === "ordre") return noms[q] + ", ordre"; const t = [(q === "idees" ? "Idée générale " : "Repère ") + (k + 1)]; reste.forEach((x, i) => { if (typeof x === "number") t[t.length - 1] = "argument " + (x + 1); else if (noms[x]) t.push(noms[x]); }); return t.join(", ");
  }
  const direPreparation = (ch, v) => { const doc = i => { const x = parId("document_version", i); return x ? x.titre : "document inconnu"; }, plat = x => typeof x === "string" ? x : Array.isArray(x) ? x.map(plat).filter(Boolean).join(" ; ") : [x.phrase || x.libelle, x.mots_cles && "[" + x.mots_cles + "]", x.mot_liaison && "liaison : " + x.mot_liaison, (x.documents || []).length ? "documents : " + x.documents.map(doc).join(", ") : "", x.arguments && x.arguments.length ? "→ " + plat(x.arguments) : ""].filter(Boolean).join(" "); return (ch.at(-1) === "documents" ? v.map(doc).join(", ") : v === null ? "Supprimé" : ch.at(-1) === "ordre" ? v.map((x, k) => k + 1 + ". " + (plat({ ...x, arguments: null }) || "(vide)")).join("  ") : M.REPERES[v] && ch.at(-1) === "type" ? M.REPERES[v] : plat(v)) || "(vide)"; };
  const cleRetard = i => seance().id + "|" + i;
  function noteBrouillons() {
    const l = Brouillons.enAttente(); return l.length ? h("section", { className: "carte", id: "brouillons" }, h("h2", {}, "Saisies non enregistrées"), l.map(b => ligne(b.libelle, Brouillons.quand(b.date), bouton("Ouvrir", "ouvrirBrouillon", { saisie: b.id }, "petit", { ariaLabel: "Ouvrir la saisie « " + b.libelle + " »" }), bouton("Abandonner", "abandonner", { saisie: b.id }, "petit", { ariaLabel: "Abandonner la saisie « " + b.libelle + " »" })))) : null;
  }
  const noteDecision = classe_id => { const l = M.vivants(B.partie).filter(p => { const c = parId("chapitre", p.chapitre_id); return c && c.niveau_id === parId("classe", classe_id).niveau_id && decision(classe_id, p.id).erreur; }); return l.length ? h("div", { className: "note", id: "decisionAControler" }, h("p", {}, "Décision « non retenue » incohérente : " + l.map(p => p.titre).join(", ") + ". Elle n'est pas appliquée et ne peut pas être modifiée."), lien("Assistance et diagnostic", "assistance", "large")) : null; };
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
  /* Seulement ce que l'autocontrôle ne peut pas faire. Le schéma des données ne change pas dans cette version. */
  const ESSAIS = [["o046_maj", "Mise à jour réelle", "Version " + V.app + ", tous les espaces présents, « Contrôle après la mise à jour » en ordre."], ["o046_fichier", "Sauvegarde groupée", "Sauvegarder tous les espaces, retrouver le fichier dans Téléchargements, le choisir dans Restaurer : la liste des espaces s'affiche."],
    ["o046_ferme", "Fermeture et mode avion", "Écrire dans une préparation sans enregistrer, passer en mode avion, fermer l'application, la rouvrir : « Reprendre » rend le texte."], ["o046_auto_hors", "Autocontrôle hors connexion", "Toujours en mode avion, lancer l'autocontrôle complet : aucun échec."],
    ["o046_confort", "Confort en classe", "Appel et travail écrit d'une séance fictive : textes lisibles, appuis immédiats."]];

  /* ---------- Affichage ---------- */
  const NAV = [["accueil", "⌂", "Accueil"], ["seance", "▣", "Ma séance"], ["analyses", "▥", "Mes analyses"], ["interventions", "◎", "Mes interventions"], ["traiter", "✓", "À traiter"], ["classes", "♟", "Mes classes"], ["ressources", "▤", "Mes ressources"], ["parametres", "⚙", "Paramètres"]];
  const PARENT = { appel: "seance", retards: "seance", ecrit: "seance", progression: "seance", cloture: "seance", classe: "classes", chapitres: "ressources", chapitre: "ressources", preparation: "ressources", ensemble: "ressources", annee: "ressources", documents: "ressources", document: "ressources", profil: "parametres", config: "parametres", sauvegarde: "parametres", essais: "parametres", assistance: "parametres", guide: "parametres" };
  const CLE_AUTO = "autocontrole_" + V.app;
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
    let [r, arg] = route(); if (!E[r]) r = "accueil"; B = await Stockage.lireBase(espace.id); await Brouillons.charger(espace.id);
    if (["preparation", "ensemble", "annee", "documents", "document"].includes(r)) Object.assign(B, await Stockage.lireConnaissances(espace.id));
    const i = ui.seance === undefined ? ui.seance = await Stockage.reglage("seance_" + espace.id) : ui.seance; S = i && B.seance.some(s => s.id === i && seanceLisible(s)) ? await Stockage.lireSeance(espace.id, i) : null;
    if (AVEC_SEANCE.includes(r) && !seance()) r = "seance";
    if (r === "ecrit" && partieCourante()) { const p = partieCourante(), a = S.activite.find(x => x.partie_id === p.id && x.cle === seance().cle_activite) || S.activite.find(x => x.partie_id === p.id && x.cle === "introduction"); S.historique = a ? await Stockage.lireHistorique(espace.id, a.id) : []; }
    if (["progression", "seance", "cloture"].includes(r)) ui.evenements = await Stockage.lireEvenements(espace.id);
    if (r === "assistance") { ui.journal = await Assistance.journal(); ui.espaces = await Stockage.espaces(); }
    if (r === "sauvegarde") ui.copies = await Stockage.lireCopies(); if (r === "essais") { ui.maj = await Maintenance.dernier(); ui.autocontrole = await Stockage.reglage(CLE_AUTO); }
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
  /* Formulaire en cours d'envoi : son brouillon n'est retiré qu'après l'enregistrement réussi. */
  let soumission = null;
  /* Les données sont enregistrées : un brouillon impossible à retirer est signalé à part, sans mettre en cause l'enregistrement. */
  const retirerSaisie = async f => { try { await f(); } catch (e) { console.error(e); alerter("Données enregistrées, mais l'ancienne saisie n'a pas pu être retirée de l'appareil. Si elle est proposée de nouveau, choisir « Abandonner »."); } };
  const geste = (nom, g, args, succes, apres) => { const cible = espace.id, envoi = soumission; soumission = null; message("Enregistrement…"); return commande({ nom, operation: g, faire: async () => { let r; try { r = await Stockage.executer(cible, g, args, envoi && envoi.id); } catch (e) { if (envoi) await Brouillons.echouer(cible, envoi).catch(console.error); if (e && e.code_technique === "seance_disparue") ui.confirmer = args.classe_id; throw e; } if (envoi) await retirerSaisie(() => Brouillons.conclure(cible, envoi)); if (apres) await apres(r); return r; }, succes: r => { proteger(); return typeof succes === "function" ? succes(r) : succes || "Enregistré."; } }); };
  const proteger = () => { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(console.error); };
  const choisirSeance = async i => { ui.seance = i; ui.autre = null; ui.parcours = null; ui.derniere = null; ui.partieChoisie = null; ui.confirmer = null; await Stockage.regler("seance_" + espace.id, i); };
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
    commencer: d => { const c = parId("creneau", d.creneau); geste("Séance", "ouvrirSeance", { classe_id: c.classe_id, matiere_id: c.matiere_id, creneau_id: c.id, jour: aujourdhui(), confirme: ui.confirmer === c.classe_id }, "Séance ouverte.", async i => { await choisirSeance(i); naviguer("seance"); }); },
    reprendre: d => commande({ nom: "Séance", operation: "seance", echec: "non ouverte.", faire: async () => { await choisirSeance(d.seance); naviguer("seance"); } }),
    quitterSeance: () => commande({ nom: "Séance", operation: "seance", echec: "non quittée.", faire: () => choisirSeance(null) }),
    /* L'intention est fixée au moment de l'appui, selon ce que l'écran montrait. */
    pointer: (d, b) => geste(d.nom, "pointer", { ...enS(), inscription_id: d.ins, statut: b.getAttribute("aria-pressed") === "true" ? "a_verifier" : d.statut }),
    tousPresents: () => geste("Appel", "tousPresents", enS()), completer: () => geste("Appel", "completerAppel", enS(), "Liste d'appel complétée."),
    annulerAppel: d => geste(d.nom, "annulerAppel", { ...enS(), inscription_id: d.ins }, "Dernière modification annulée."),
    arrivee: d => geste(d.nom, "constaterArrivee", { ...enS(), inscription_id: d.ins }, "Arrivée notée. Le retard reste à préciser en fin de séance."),
    retard: d => geste(d.nom, "regulariser", { ...enS(), inscription_id: d.ins, minutes: d.min ? +d.min : null }, null, async () => { ui.autre = null; await retirerSaisie(() => Brouillons.oterMienne(espace.id, "retards|" + cleRetard(d.ins))); }),
    ouvrirAutre: d => { Brouillons.quitter(); ui.autre = ui.autre === d.ins ? null : d.ins; rafraichir(); },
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
    deplacer: d => geste("Partie", "deplacerPartie", { id: d.partie, sens: +d.sens }), archiver: d => geste("Archivage", "archiver", { table: d.table, id: d.id, oui: !!d.oui }, d.oui ? "Archivé. Rien n'est supprimé." : "Restauré.", async () => { if (d.vers) naviguer(d.vers); }),
    activer: d => geste("Configuration", "configurer", { table: d.table, id: d.id, valeurs: { actif: !!d.oui } }), editer: d => { Brouillons.quitter(); ui.edition = d.fermer ? null : { table: d.table, id: d.id }; rafraichir(); },
    ajouterIdee: (d, b) => { const n = $("idees"); if (n.children.length < 20) { n.append(idee({}, n.children.length + 1)); retouche(b); } }, retirerIdee: (d, b) => { const n = $("idees").lastElementChild; if (n) { n.remove(); retouche(b); } },
    ajouterArgument: (d, b) => { const n = b.previousElementSibling; if (n.children.length < 30) { n.append(argument()); retouche(b); n.lastElementChild.querySelector("textarea").focus(); } }, ajouterRepere: (d, b) => { const n = $("reperes"); if (n.children.length < 60) { n.append(repereForme()); retouche(b); } },
    monterBloc: (d, b) => { const n = b.closest("[data-bloc]"), x = n.previousElementSibling; if (x) { n.parentElement.insertBefore(n, x); retouche(b); } }, retirerBloc: (d, b) => { const f = b.closest("form"); b.closest("[data-bloc]").remove(); retouche(f); },
    choisirDocs: (d, b) => {
      const n = b.closest("[data-bloc]"), ouvert = n.querySelector(":scope > .listeDocs, :scope > details > .listeDocs"); if (ouvert) return ouvert.remove();
      const pris = JSON.parse(n.dataset.docs), cites = pris.map(i => parId("document_version", i)).filter(Boolean), l = [...cites, ...M.vivants(B.document).filter(x => x.chapitre_id === b.closest("form").dataset.chapitre && !cites.some(v => v.document_id === x.id)).map(x => M.versionDocument(B, x.id))];
      b.closest(".choix").after(h("div", { className: "apercu listeDocs" }, l.length ? l.map(x => h("label", { className: "case" }, h("input", { type: "checkbox", checked: pris.includes(x.id), data: { change: "document", doc: x.id } }), x.titre + (M.versionDocument(B, x.document_id).id !== x.id ? " (version " + x.numero_version + ")" : ""))) : h("p", {}, "Aucun document dans ce chapitre. Les créer dans Mes ressources, puis Documents. Votre saisie sera conservée.")));
    },
    actualiserDocuments: d => geste("Documents", "actualiserDocuments", { partie_id: d.partie }, n => "Versions actuelles utilisées, préparation version " + n + "."),
    decider: d => { if (!d.oui) ui.partieChoisie = null; geste("Progression", "decider", { classe_id: d.classe, parties: d.parties.split(","), retenue: !!d.oui }, d.oui ? "Réintégrée. Le statut précédent est conservé." : "Non retenue pour cette classe. Rien n'est effacé."); },
    reprendreSaisie: d => { Brouillons.reprendre(d.saisie); rafraichir(); }, trancher: d => { Brouillons.trancher(d.saisie, d.conflit, d.valeur); rafraichir(); }, continuerSaisie: d => { Brouillons.valider(d.saisie); rafraichir(); }, abandonner: d => { const e = espace.id; commande({ nom: "Saisie", operation: "affichage", echec: "non abandonnée, elle reste sur l'appareil.", faire: () => Brouillons.oter(e, d.saisie), succes: () => "Saisie abandonnée. Les données enregistrées n'ont pas changé." }); },
    /* Ouvre l'écran d'où vient la saisie ; le choix Reprendre ou Abandonner s'y fait. */
    ouvrirBrouillon: d => { const b = Brouillons.trouver(d.saisie); if (!b) return rafraichir(); const v = b.vise ? JSON.parse(b.vise) : {}; commande({ nom: "Saisie", operation: "affichage", echec: "non ouverte.", affichage: false, faire: async () => { if (v.seance) await choisirSeance(v.seance); viser = v; aller(b.route); } }); },
    sauver: () => commande({ nom: "Sauvegarde", operation: "sauvegarde", echec: "fichier non créé.", faire: sauvegarder, affichage: false, succes: n => "Fichier envoyé au téléchargement : " + n }),
    restaurer: () => commande({ nom: "Restauration", operation: "restauration", echec: "non effectuée, données existantes conservées.", faire: restaurer, succes: e => e && "Espace « " + e.libelle + " » ouvert. L'espace d'origine est conservé." }),
    creerEspace: d => commande({ nom: "Espace d'essai", operation: "espace", echec: "non créé.", faire: async () => { const l = await Stockage.espaces(), nom = M.JEUX[d.jeu][0], n = l.filter(e => e.libelle.startsWith(nom)).length; await ouvrirEspace(await Stockage.creerEspace(nom + (n ? " " + (n + 1) : ""), M.jeu(d.jeu))); naviguer("accueil"); }, succes: () => "Espace « " + espace.libelle + " » créé et ouvert." }),
    controler: () => commande({ nom: "Contrôle", operation: "controle", echec: "non terminé.", faire: async () => { const l = []; for (const e of await Stockage.espaces()) l.push(await Assistance.controler(e)); ui.controles = l; }, succes: () => "Contrôle terminé." }),
    diagnostic: () => commande({ nom: "Rapport de diagnostic", operation: "rapport", echec: "non créé.", faire: async () => { await lireAppareil(); ui.diagnostic = await Assistance.rapport({ installee: tech.installee, hors: tech.hors, persistant: tech.persistant }, espace && espace.id); return ui.diagnostic; }, succes: t => { copierTexte(t); return "Rapport affiché. Copie en cours…"; } }),
    selectionner: d => { const x = $(d.cible); if (x) { x.focus(); x.select(); x.setSelectionRange(0, x.value.length); } },
    secours: d => commande({ nom: "Export de secours", operation: "export_secours", echec: "fichier non créé.", faire: async () => {
      const e = (await Stockage.espaces()).find(x => x.id === d.espace), r = await Assistance.exporter(e), nom = telecharger(r.texte, "PRIVE-export-de-secours-");
      ui.secours = [(r.complet ? "Lecture complète : " : "Lecture INCOMPLÈTE : ") + pluriel(r.lignes, "ligne") + " de « " + e.libelle + " ».", ...Object.entries(r.manque).map(([n, v]) => "Illisible dans « " + n + " » : " + v + "."), r.absentes.length ? "Tables absentes : " + r.absentes.join(", ") + "." : "", r.anomalies ? "Anomalies trouvées : " + r.anomalies + "." : "", r.instant ? "" : "Lecture en plusieurs fois : fermer les autres fenêtres et recommencer si une saisie était en cours.", "Une donnée illisible ne peut pas toujours être récupérée."].filter(Boolean); return nom;
    }, succes: n => "Export privé envoyé au téléchargement : " + n }),
    sauverTout: () => commande({ nom: "Sauvegarde groupée", operation: "sauvegarde_groupee", echec: "fichier non créé.", affichage: false, faire: async () => {
      const g = await Maintenance.creerGroupe(etape("Sauvegarde")), nom = telechargerBlob(g.blob, "sauvegarde-groupee-demo-"); if (g.absents.length) alerter("Sauvegarde groupée incomplète. Espaces absents du fichier : " + g.absents.map(x => x.espace).join(", ") + ". Ouvrir Assistance et diagnostic."); return pluriel(g.nombre, "espace") + " dans le fichier : " + nom; }, succes: t => t }),
    restaurerDuGroupe: d => commande({ nom: "Restauration groupée", operation: "restauration_groupee", echec: "non terminée. Les espaces déjà restaurés sont conservés.", faire: async () => {
      if (!groupe) return 0; const l = groupe.lignes.map((x, i) => [x, i]).filter(([x, i]) => x.etat === "pret" && (d.numero === undefined || i === Number(d.numero))); let n = 0;
      for (const [x, i] of l) { etape("Restauration")(++n, l.length); const p = await groupe.lire(i), e = (await chercherRestauration(p)).deja || await Stockage.creerEspace(nomRestaure(x.espace), p.tables, p.manifeste); Object.assign(x, { etat: "fait", nouveau: e.libelle }); } ui.espaces = await Stockage.espaces();
      /* Depuis l'écran de récupération : ouvrir ce qui vient d'être restauré. */
      if (!espace && n) { await Stockage.regler("espace_courant", ui.espaces.at(-1).id); location.reload(); } return n; }, succes: n => n ? pluriel(n, "espace") + (n > 1 ? " restaurés." : " restauré.") : null }),
    restaurerCopie: d => commande({ nom: "Restauration", operation: "copies", echec: "non effectuée, données existantes conservées.", faire: async () => { const p = await M.lirePaquet(await Maintenance.lireCopie(d.copie), V, Infinity), e = await Stockage.creerEspace(nomRestaure(p.manifeste.espace), p.tables, p.manifeste); if (espace) { ui.espaces = await Stockage.espaces(); } else { await Stockage.regler("espace_courant", e.id); location.reload(); } return e; }, succes: e => "Copie restaurée dans « " + e.libelle + " »." }),
    exporterCopie: d => commande({ nom: "Copie de précaution", operation: "copies", echec: "fichier non créé.", affichage: false, faire: async () => telecharger(await Maintenance.lireCopie(d.copie), "copie-de-precaution-demo-"), succes: n => "Fichier envoyé au téléchargement : " + n }),
    effacerCopies: d => commande({ nom: "Copies de précaution", operation: "copies", echec: "non effacées.", faire: async () => { let r = null; if (d.oui) { r = await Maintenance.effacerCopies(); ui.copies = await Stockage.lireCopies(); } ui.effacerCopies = !d.oui && !d.non; return r; }, succes: r => r ? pluriel(r.effacees, "copie") + " effacée" + (r.effacees > 1 ? "s" : "") + "." + (r.gardees ? " " + pluriel(r.gardees, "copie") + " gardée" + (r.gardees > 1 ? "s" : "") + " : espace fermé ou à vérifier." : "") : null }),
    autocontroleComplet: () => commande({ nom: "Autocontrôle complet", operation: "autocontrole_complet", echec: "non terminé.", faire: async () => { const b = $("autocontroleComplet"); b.disabled = true; try { await Stockage.regler(CLE_AUTO, null); const r = await Autocontrole.lancer(t => { b.textContent = "En cours : " + t; }); await Stockage.regler(CLE_AUTO, r); return r; } finally { b.disabled = false; b.textContent = "Lancer l'autocontrôle complet"; } }, succes: r => { if (r.echecs) alerter("Autocontrôle : " + pluriel(r.echecs, "échec") + ". Copier le rapport."); return r.echecs ? null : r.total + " contrôles réussis."; } }),
    simuler: () => commande({ nom: "Écran de récupération", operation: "essai", faire: async () => { ui.simulation = true; ui.espaces = await Stockage.espaces(); bloquer("Ceci est un essai : vos espaces sont intacts et s'ouvrent normalement. Voici ce que l'application proposerait si aucun espace ne s'ouvrait.", ui.espaces); scrollTo(0, 0); }, succes: () => null }),
    chercher: () => chercherMaj(), installer: async () => { if (invite) { await invite.prompt(); invite = null; rafraichir(); } },
    memoriser: () => commande({ nom: "Codes", operation: "codes", echec: "non mémorisés.", faire: async () => { const t = await Stockage.contenu(espace.id), n = { resultats: await M.codeResultats(t), complet: await M.codeComplet(t) }; await Stockage.regler("reference", n); reference = n; }, succes: () => "Codes mémorisés. Notez-les aussi sur papier." }),
    essai: (d, b) => { const v = b.getAttribute("aria-pressed") === "true" ? undefined : d.res; commande({ nom: "Résultat d'essai", operation: "essai", faire: () => noterEssais({ [d.essai]: v }) }); },
    auto: () => commande({ nom: "Autocontrôle", operation: "autocontrole", echec: "non terminé.", faire: autocontrole }),
    copier: () => commande({ nom: "Rapport", operation: "rapport", echec: "non créé.", faire: async () => { ui.rapport = await rapport(); return ui.rapport; }, succes: t => { copierTexte(t); return "Rapport affiché. Copie en cours…"; } })
  };
  /* Avancement d'une opération sur plusieurs espaces. */
  const etape = nom => (i, n) => message(nom + " : " + i + " sur " + n + "…"), nomRestaure = t => t.slice(0, 80) + (t.endsWith(" (restauré)") ? "" : " (restauré)");
  let viser = null;
  const val = f => Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));
  const F = {
    autreSeance: (d, v) => geste("Séance", "ouvrirSeance", { ...v, jour: aujourdhui(), confirme: ui.confirmer === v.classe_id }, "Séance ouverte.", async i => { await choisirSeance(i); naviguer("seance"); }),
    autreRetard: (d, v) => geste(d.nom, "regulariser", { ...enS(), inscription_id: d.ins, minutes: Number(v.minutes), heure: v.heure || null, motif: v.motif || null, depuis: d.ref }, null, () => { ui.autre = null; }),
    chapitre: (d, v) => geste("Chapitre", "ajouterChapitre", { ...v, nombre: Number(v.nombre) }, "Chapitre créé.", async i => { naviguer("chapitre." + i); }),
    partie: (d, v) => geste("Partie", "ajouterPartie", { chapitre_id: d.chapitre, titre: v.titre }, "Partie ajoutée."),
    document: (d, v) => geste("Document", "enregistrerDocument", { id: d.id || null, chapitre_id: d.chapitre, valeurs: { ...v, ia: v.ia === "on" }, depuis: d.ref }, x => "Document enregistré, version " + x.numero + ".", async x => { if (!d.id) naviguer("document." + x.id); }),
    preparation: (d, v, f) => { const { titre: t, ...contenu } = lirePreparation(f); geste("Préparation", "enregistrerPreparation", { partie_id: d.partie, titre: t, contenu, depuis: d.ref }, n => "Préparation enregistrée, version " + n + "."); },
    config: (d, v) => { const o = { ...v }; for (const c of ["debut", "fin", "periode_id"]) if (o[c] === "") o[c] = null; if (o.jour) o.jour = Number(o.jour); geste("Configuration", "configurer", { table: d.table, id: d.id || null, valeurs: o, depuis: d.ref }, null, () => { ui.edition = null; }); }
  };
  const C = {
    partie: v => { if (!v) return; ui.parcours = null; ui.partieChoisie = v; geste("Partie", "contexte", { ...enS(), partie_id: v, cle: "introduction" }, " "); }, activite: v => { ui.parcours = null; geste("Activité", "contexte", { ...enS(), partie_id: partieCourante().id, cle: v }, " "); },
    version: v => aller("ensemble." + lieu[1].split("~")[0] + "~" + v), anneeCible: v => aller("annee." + v), anneeMatiere: v => { ui.matiere = v; rafraichir(); },
    document: (v, d, el) => { const n = el.closest("[data-bloc]"), l = JSON.parse(n.dataset.docs).filter(x => x !== d.doc); if (el.checked) l.push(d.doc); n.dataset.docs = JSON.stringify(l); el.closest(".listeDocs").previousElementSibling.querySelector("[data-act=choisirDocs]").textContent = "Documents (" + l.length + ")"; },
    progression: (v, d) => geste("Progression", "progresser", { classe_id: d.classe, partie_id: d.partie, statut: v, ...(d.seance ? { seance_id: d.seance } : {}) }),
    espace: v => commande({ nom: "Changement d'espace", operation: "espace", echec: "non effectué.", faire: async () => { Brouillons.quitter(); const x = (await Stockage.espaces()).find(y => y.id === v); if (!x) throw new Error("Espace introuvable."); await ouvrirEspace(x); }, succes: () => "Espace « " + espace.libelle + " » ouvert." }),
    fichier: (v, d, el) => { const f = el.files[0]; el.value = ""; if (f) { message("Lecture du fichier…"); commande({ nom: "Fichier refusé", operation: "fichier", echec: "aucune donnée modifiée.", faire: () => choisirFichier(f), succes: () => "Sauvegarde lue. Vérifiez l'aperçu." }); } }
  };
  document.addEventListener("click", ev => { const b = ev.target.closest("[data-act]"); if (b && !b.disabled) A[b.dataset.act]({ ...b.dataset }, b); });
  document.addEventListener("change", ev => { const e = ev.target, c = e.dataset && e.dataset.change; if (c) C[c](e.value, { ...e.dataset }, e); });
  document.addEventListener("submit", ev => { ev.preventDefault(); const f = ev.target; if (!f.dataset.form) return; soumission = Brouillons.envoyer(f); F[f.dataset.form]({ ...f.dataset }, val(f), f); soumission = null; });
  document.addEventListener("toggle", ev => { const c = ev.target.dataset && ev.target.dataset.pli; if (c) { ui.plis = ui.plis || new Set(); if (ev.target.open) ui.plis.add(c); else ui.plis.delete(c); } }, true);
  document.addEventListener("keydown", ev => { if (ev.key === "Escape" && ui.aide) { ui.aide = null; rafraichir(); } });
  addEventListener("hashchange", () => { Brouillons.quitter(); const v = viser || {}; viser = null; ui.aide = null; ui.autre = v.autre || null; ui.edition = v.edition || null; ui.parcours = null; if (ui.plis) ui.plis.clear(); rafraichir(); });

  /* ---------- Espaces, sauvegarde, essais ---------- */
  async function ouvrirEspace(e) {
    await Maintenance.assurer(e); await Stockage.lireBase(e.id); espace = e; ui = { espaces: ui.espaces }; paquet = groupe = null;
    /* L'espace est déjà ouvert : un échec ici ne remet pas en cause ses données. */
    try { await Stockage.regler("espace_courant", e.id); } catch (x) { console.error(x); alerter("Espace ouvert, mais ce choix ne sera pas retenu à la prochaine ouverture."); }
  }
  async function sauvegarder() {
    const t = await Stockage.contenu(espace.id), pb = M.anomalies(t, V.schema); if (pb.length) throw new Error(pb[0]); const texte = await M.creerPaquet(t, V, espace.libelle); await M.lirePaquet(texte, V);
    return telecharger(texte, "sauvegarde-demo-");
  }
  const telecharger = (texte, debut) => telechargerBlob(new Blob([texte], { type: "application/json" }), debut);
  function telechargerBlob(blob, debut) {
    const a = document.createElement("a"), d = new Date(), z = n => String(n).padStart(2, "0"); a.href = URL.createObjectURL(blob); a.download = debut + M.dateLocale(d) + "-" + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds()) + ".json";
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
  async function choisirGroupe(f) {
    const g = await Maintenance.lireGroupe(f), lignes = [];
    for (const [i, x] of g.paquets.entries()) {
      etape("Vérification")(i + 1, g.paquets.length);
      try { const p = await g.lire(i), { deja } = await chercherRestauration(p); lignes.push({ espace: x.espace, etat: deja ? "deja" : "pret", detail: pluriel(p.tables.classe.length, "classe") + ", " + pluriel(p.tables.seance.length, "séance") + " · code " + (p.manifeste.version_schema === V.schema ? await M.codeComplet(p.tables) : "d'une ancienne version") }); } catch (e) { console.error(e); lignes.push({ espace: x.espace, etat: "refuse", cause: e.message }); }
    }
    groupe = { ...g, lignes };
  }
  async function choisirFichier(f) {
    paquet = groupe = null;
    try {
      let enGroupe; try { enGroupe = await Maintenance.estGroupe(f); } catch { throw new Error("Le fichier n'a pas pu être lu. S'il est dans un espace en ligne, le télécharger d'abord sur l'appareil."); } if (enGroupe) return await choisirGroupe(f);
      if (f.size > M.TAILLE_MAX) throw new Error("Fichier trop volumineux.");
      let texte; try { texte = await f.text(); } catch { throw new Error("Le fichier n'a pas pu être lu. S'il est dans un espace en ligne, le télécharger d'abord sur l'appareil."); }
      const p = await M.lirePaquet(texte, V), m = p.manifeste, { deja, illisible, modifie } = await chercherRestauration(p);
      const lignes = ["Sauvegarde valide", "Créée le " + new Date(m.cree_le).toLocaleString("fr-FR") + ", version " + m.version_application, pluriel(p.tables.classe.length, "classe") + ", " + pluriel(p.tables.eleve.length, "élève") + ", " + pluriel(p.tables.seance.length, "séance") + ", " + pluriel(p.tables.observation.filter(o => o.resultat).length, "résultat"), "Code des résultats : " + await M.codeResultats(p.tables)];
      if (m.version_schema === V.schema) lignes.push("Code de toutes les données : " + await M.codeComplet(p.tables)); else lignes.push("Ancienne version : les données seront complétées, sans rien retirer.");
      if (m.version_format === 1) lignes.push("Ancien format : la date et l'identité ne sont pas protégées par l'empreinte."); if (deja) lignes.push("Déjà restaurée dans « " + deja.libelle + " », contenu identique."); else if (modifie) lignes.push("Déjà restaurée dans « " + modifie.libelle + " », mais cet espace a été modifié depuis : il ne correspond plus à la sauvegarde. Il sera conservé et une nouvelle copie sera créée."); if (illisible) lignes.push("L'espace « " + illisible.libelle + " » issu de cette sauvegarde ne s'ouvre plus. Il sera conservé et une nouvelle copie sera créée."); paquet = { ...p, lignes, deja };
    } catch (e) {
      /* Le nom du fichier est montré ici, mais pas gardé : le rapport peut être transmis. */
      const cause = "« " + f.name + " » (" + f.size + " octets). " + e.message; try { await Stockage.regler("dernier_refus", new Date().toLocaleString("fr-FR") + " : fichier de " + f.size + " octets. " + String(e.message).replace(/«[^»]*»/g, "« … »")); } catch (x) { console.error(x); } throw new Error(cause);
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
    return ["RAPPORT D'ESSAI — OUTILLAGE, VERSION " + V.app, "Date : " + new Date().toLocaleString("fr-FR"), "Version : " + V.app + " (schéma " + V.schema + ")", "Migration : " + (t.meta.map(x => x.de + "→" + x.vers).join(", ") || "aucune"), "Ouverte comme application : " + (tech.installee ? "oui" : "non"), "Prête hors connexion : " + (tech.hors ? "oui" : "non"), "Stockage protégé : " + (tech.persistant ? "oui" : "non"), "Ouvertures : " + await Stockage.reglage("ouvertures"),
      "Espace ouvert : n° " + (l.findIndex(e => e.id === espace.id) + 1) + " sur " + l.length, "Contenu : " + t.classe.length + " classes, " + t.eleve.length + " élèves, " + t.partie.length + " parties, " + t.seance.length + " séances, " + t.observation.filter(o => o.resultat).length + " résultats", "Code des résultats : " + await M.codeResultats(t) + " / mémorisé : " + (reference.resultats || "aucun"), "Code de toutes les données : " + await M.codeComplet(t) + " / mémorisé : " + (reference.complet || "aucun"),
      "", ...Maintenance.rediger(await Stockage.reglage("rapport_maj")), "", ...Autocontrole.rediger(await Stockage.reglage(CLE_AUTO)), "", "À la main :", ...ESSAIS.map(([c, x], i) => i + 1 + ". " + x + " : " + (essais[c] || "non fait")), "Autocontrôle des fichiers abîmés : " + (essais.autocontrole || "non fait"), "Dernier fichier refusé : " + (await Stockage.reglage("dernier_refus") || "aucun"), "Navigateur : " + navigator.userAgent].join("\n");
  }
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); invite = e; if (espace) rafraichir(); }); addEventListener("appinstalled", () => { invite = null; rafraichir(); });

  definirAvantMaj(d => Maintenance.relever(d));
  $("essaiFin").onclick = () => location.reload();

  /* ---------- Démarrage ---------- */
  (async () => {
    let l = [];
    try {
      l = await Stockage.espaces(); if (!l.length) { l = [await Stockage.creerEspace(M.JEUX.demo[0], M.jeu("demo"))]; await Maintenance.installer(); } ui.espaces = l;
      const r = await Stockage.reglage("reference"); reference = typeof r === "string" ? { resultats: r } : r || {}; essais = await Stockage.reglage(CLE_ESSAIS) || {}; await Stockage.regler("ouvertures", (await Stockage.reglage("ouvertures") || 0) + 1);
      const c = await Stockage.reglage("espace_courant"); espace = l.find(e => e.id === c) || l[0];
      /* Première ouverture d'une nouvelle version : tous les espaces sont contrôlés, et mis à niveau si nécessaire. Un échec est signalé sans empêcher d'ouvrir un espace sain. */
      try { const r = await Maintenance.apresMiseAJour((i, n) => { $("ecran").replaceChildren(carte(h("h2", {}, "Vérification après la mise à jour"), h("p", { attrs: { role: "status" } }, n ? "Espace " + i + " sur " + n + ". Garder l'application ouverte." : "Début de la vérification. Si rien ne se passe, fermer les autres fenêtres de l'application."))); }); if (r && Maintenance.verdict(r) === "anomalie") alerter("Un espace au moins est à vérifier après la mise à jour. Ne rien effacer. Ouvrir Paramètres, puis Essais et version."); } catch (e) { console.error(e); await Assistance.noter("mise_a_niveau", "action", e); alerter("Le contrôle de tous les espaces n'a pas pu être terminé : " + (e && e.message || e) + " Il reprendra à la prochaine ouverture."); }
      await Maintenance.assurer(espace); await afficher();
    } catch (e) {
      console.error(e); await Assistance.noter("demarrage", "action", e); const fautif = espace; try { ui.copies = await Stockage.lireCopies(); } catch (x) { console.error(x); } bloquer(e && e.message || String(e), l.filter(x => !fautif || x.id !== fautif.id)); try { await afficher(); } catch (x) { console.error(x); }
    }
    if (Stockage.racine === "pp_mini_") Autocontrole.nettoyer().catch(console.error);
    service(rafraichir).catch(e => { console.error(e); Assistance.noter("service", "action", e); alerter("Mode hors connexion indisponible : " + e.message); });
  })();
})();
