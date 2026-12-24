/* BROUILLONS — garde sur l'appareil ce qui est saisi et pas encore enregistré, puis propose de le reprendre ou de l'abandonner.
   Un brouillon ne modifie jamais les données : le reprendre remplit seulement le formulaire, « Enregistrer » reste nécessaire.
   Chaque brouillon garde l'état d'origine du formulaire. À la reprise, seules les valeurs réellement saisies sont réappliquées ;
   une valeur modifiée des deux côtés est montrée, et l'enseignant choisit. */
"use strict";
const Brouillons = (() => {
  const h = Interface.noeud, DELAI = 400, pareil = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /* Une ouverture de l'application = un auteur : deux fenêtres gardent chacune leur saisie. */
  const auteur = Metier.id(), mienDe = cle => cle + "#" + auteur;
  /* connus : brouillons lus, par identifiant ; actifs : formulaires en cours de saisie sur l'écran affiché ; reprises : brouillons que l'on reprend ; choix : décisions prises sur les conflits ; envois : enregistrements en cours, avec leur numéro et leurs valeurs. */
  let connus = new Map(), chaine = Promise.resolve(), signale = false; const actifs = new Set(), reprises = new Set(), valides = new Set(), choix = new Map(), minuteurs = new Map(), envois = new Map(), lecteurs = {};
  /* minuteurs : écriture à faire et formulaire concerné, même si l'écran a changé entre-temps. */
  const oublierMinuteur = cle => { const m = minuteurs.get(cle); if (m) clearTimeout(m.t); minuteurs.delete(cle); return m && m.f; };
  const formulaire = cle => [...document.querySelectorAll("form[data-suivi]")].find(f => f.dataset.suivi === cle);
  const lireChamps = f => Object.fromEntries([...f.elements].filter(e => e.name).map(e => [e.name, e.type === "checkbox" ? e.checked : e.value]));
  const lire = f => (lecteurs[f.dataset.form] || lireChamps)(f);
  /* Écritures l'une après l'autre. L'échec est transmis à l'appelant, sans arrêter les suivantes. */
  const ensuite = action => { const r = chaine.then(action); chaine = r.catch(() => {}); return r; };
  /* Conservation impossible : le dire, une fois jusqu'à la prochaine réussite. */
  const signaler = e => { console.error(e); if (!signale) { signale = true; Interface.alerter("Saisie en cours : non conservée sur l'appareil. L'enregistrer avant de quitter l'écran."); } };

  /* Le brouillon retient les envois dont le résultat n'est pas encore connu. */
  const marquer = l => l.length ? { envois: l.map(e => ({ id: e.id, valeurs: JSON.parse(e.envoye) })) } : {};
  function ecrire(f) {
    const { suivi: cle, espace, libelle, route, vise, base } = f.dataset, id = mienDe(cle), valeurs = lire(f); oublierMinuteur(cle);
    /* Saisie revenue à l'état enregistré : il n'y a plus rien à conserver. Sauf pendant un enregistrement : l'état d'origine n'est peut-être déjà plus celui des données, et y revenir est une vraie modification. */
    const enCours = envois.get(cle) || [], depasse = f.dataset.neuf !== "1" && enCours.some(e => e.envoye !== JSON.stringify(valeurs));
    if (JSON.stringify(valeurs) === f.initial && !depasse) return ensuite(() => Stockage.oterBrouillon(espace, id)).then(() => { connus.delete(id); });
    const b = { id, cle, libelle, route, vise: vise || "", base, date: Metier.maintenant(), origine: JSON.parse(f.initial), valeurs, ...marquer(enCours) }; connus.set(id, b); return ensuite(() => Stockage.poserBrouillon(espace, b)).then(() => { signale = false; });
  }
  /* À chaque frappe : écriture peu après la dernière. */
  function noter(f) { const cle = f && f.dataset.suivi; if (!cle || f.inert) return; actifs.add(cle); oublierMinuteur(cle); minuteurs.set(cle, { f, t: setTimeout(() => ecrire(f).catch(signaler), DELAI) }); }
  /* Écrit tout de suite ce qui attend. À appeler avant de quitter un écran ou de fermer un formulaire. */
  function deposer() { for (const { f } of [...minuteurs.values()]) ecrire(f).catch(signaler); }
  function quitter() { deposer(); for (const x of [actifs, reprises, valides, choix]) x.clear(); }
  /* Retire un brouillon. Il n'est oublié qu'une fois réellement retiré ; sinon l'appelant reçoit l'erreur. */
  async function oter(espace, id) { const b = connus.get(id); await ensuite(() => Stockage.oterBrouillon(espace, id)); connus.delete(id); reprises.delete(id); valides.delete(id); choix.delete(id); oublierRecus(espace, b); }
  /* Un reçu ne sert plus dès qu'aucun brouillon ne s'y réfère. */
  const oublierRecus = (espace, b) => { if (b && b.envois) Stockage.oterRecus(espace, b.envois.map(e => e.id)).catch(console.error); };
  /* Seulement la saisie de cette fenêtre. Celle d'une autre fenêtre, ou d'une ouverture précédente, reste proposée. */
  async function oterMienne(espace, cle) { oublierMinuteur(cle); actifs.delete(cle); await oter(espace, mienDe(cle)); }
  async function charger(espace) {
    await chaine; const l = await Stockage.brouillons(espace), ids = l.flatMap(b => (b.envois || []).map(e => e.id)); let vus = null;
    try { vus = ids.length ? await Stockage.recus(espace, ids) : new Set(); } catch (e) { console.error(e); }
    connus = new Map(l.map(b => [b.id, b.envois ? { ...b, recus: vus } : b]));
  }
  /* Point de départ de la comparaison : le dernier envoi prouvé par un reçu ; sinon l'état d'origine, car rien n'a été enregistré. Résultat inconnu : aucun point de départ, donc chaque différence est montrée. */
  function origineDe(b) { if (!b.envois) return b.origine; if (!b.recus) return undefined; const e = b.envois.filter(x => b.recus.has(x.id)).at(-1); return e ? e.valeurs : b.origine; }
  const enAttente = () => [...connus.values()].filter(b => !actifs.has(b.cle)).sort((a, b) => a.date < b.date ? 1 : -1);

  /* ---------- Envoi d'un formulaire ---------- */
  function envoyer(f) {
    deposer(); if (!f.dataset.suivi) return null; const e = { id: Metier.id(), cle: f.dataset.suivi, envoye: JSON.stringify(lire(f)), neuf: f.dataset.neuf === "1", form: f };
    envois.set(e.cle, [...(envois.get(e.cle) || []), e]); if (connus.has(mienDe(e.cle))) ecrire(f).catch(signaler); return e;
  }
  const finir = ({ id, cle }) => { const l = (envois.get(cle) || []).filter(e => e.id !== id); if (l.length) envois.set(cle, l); else envois.delete(cle); return l; };
  const sansMarque = ({ envois: _, recus: __, ...b }) => b;
  /* Enregistrement refusé : les données n'ont pas changé. Une saisie revenue à l'état d'origine n'a donc plus d'objet ; toute autre reste conservée. */
  async function echouer(espace, e) {
    const reste = finir(e); deposer(); const b = connus.get(mienDe(e.cle)); if (!b || !b.envois) return; if (!reste.length && pareil(b.valeurs, b.origine)) return oter(espace, b.id);
    const n = { ...sansMarque(b), ...marquer(reste) }; connus.set(n.id, n); return ensuite(() => Stockage.poserBrouillon(espace, n));
  }
  /* Données enregistrées : retirer le brouillon, sauf si une saisie est arrivée après l'envoi. Elle est alors conservée, que le formulaire soit encore affiché ou non. */
  async function conclure(espace, envoi) {
    const { id, cle, envoye, neuf, form } = envoi, reste = finir(envoi), mien = mienDe(cle), f = formulaire(cle), affiche = f && !f.inert && (f === form || actifs.has(cle)) ? f : null, attente = oublierMinuteur(cle), source = affiche || attente;
    try {
      if (source) { if (JSON.stringify(lire(source)) !== envoye) { if (!neuf) { source.initial = envoye; if (affiche) reprises.add(mien); } actifs.delete(cle); return await ecrire(source); } }
      else { const b = connus.get(mien); if (b && JSON.stringify(b.valeurs) !== envoye) { const n = { ...sansMarque(b), ...marquer(reste), ...(neuf ? {} : { origine: JSON.parse(envoye) }) }; connus.set(mien, n); return await ensuite(() => Stockage.poserBrouillon(espace, n)); } }
      actifs.delete(cle); await oter(espace, mien);
    /* Le résultat est maintenant connu et noté dans le brouillon : le reçu n'est plus utile. En cas d'échec ci-dessus, il est gardé. */
    } catch (e) { envoi.garder = true; throw e; } finally { if (!envoi.garder) Stockage.oterRecus(espace, [id]).catch(console.error); }
  }

  /* ---------- Reprise : réunir l'origine, les données actuelles et la saisie ---------- */
  const estObjet = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const identifiee = l => Array.isArray(l) && l.every(x => estObjet(x) && x.identite) && new Set(l.map(x => x.identite)).size === l.length;
  /* o : origine, c : données actuelles, d : saisie. pris : choix déjà faits, par clé de conflit. Un conflit sans choix garde la valeur actuelle, et la reprise attend. */
  function reunir(o, c, d, pris = {}, chemin = [], conflits = []) {
    const trancher = (actuel, saisi, ch = chemin) => { const cle = JSON.stringify([ch, actuel, saisi]); conflits.push({ cle, chemin: ch, actuel, saisi }); return pris[cle] === "saisi"; }, connu = o !== undefined; let valeur;
    if (pareil(d, c) || (connu && pareil(d, o))) valeur = c;
    else if (connu && pareil(c, o)) valeur = d;
    else if (estObjet(c) && estObjet(d)) valeur = Object.fromEntries(Object.keys(c).map(k => [k, reunir(estObjet(o) ? o[k] : undefined, c[k], d[k], pris, [...chemin, k], conflits).valeur]));
    else if (identifiee(c) && identifiee(d) && identifiee(o)) valeur = reunirListe(o, c, d, pris, chemin, conflits, trancher);
    /* Identité inconnue : jamais de rapprochement par position. */
    else valeur = trancher(c, d) ? d : c;
    return { valeur, conflits };
  }
  /* Listes d'idées, d'arguments ou de repères. Chaque élément est suivi par son identité : déplacements, ajouts et suppressions sont distingués. */
  function reunirListe(o, c, d, pris, chemin, conflits, trancher) {
    const par = l => new Map(l.map(x => [x.identite, x])), O = par(o), C = par(c), D = par(d), garde = new Map(), rang = i => C.has(i) ? c.findIndex(x => x.identite === i) : d.findIndex(x => x.identite === i);
    for (const i of new Set([...c, ...d].map(x => x.identite))) {
      const x = O.get(i), y = C.get(i), z = D.get(i), ch = [...chemin, rang(i)];
      if (y && z) garde.set(i, reunirElement(x, y, z, pris, ch, conflits));
      else if (!x) garde.set(i, y || z);
      /* Supprimé d'un côté : sans effet contraire, la suppression vaut ; si l'autre côté l'a modifié, l'enseignant choisit. */
      else if (y ? pareil(y, x) : pareil(z, x)) continue;
      else { const saisi = trancher(y || null, z || null, ch), v = saisi ? z : y; if (v) garde.set(i, v); }
    }
    /* Ordre : celui du côté qui l'a changé. Changé différemment des deux côtés : à choisir. */
    const communs = l => l.map(x => x.identite).filter(i => C.has(i) && D.has(i) && garde.has(i)), oc = communs(c), od = communs(d), oo = communs(o), reste = i => O.has(i);
    let premier = c, second = d;
    if (!pareil(oc, od)) { if (pareil(oc.filter(reste), oo)) [premier, second] = [d, c]; else if (!pareil(od.filter(reste), oo) && trancher(oc.map(i => C.get(i)), od.map(i => D.get(i)), [...chemin, "ordre"])) [premier, second] = [d, c]; }
    const r = premier.map(x => x.identite).filter(i => garde.has(i)); second.forEach((x, k) => { const i = x.identite; if (!garde.has(i) || r.includes(i)) return; const avant = second.slice(0, k).map(y => y.identite).filter(j => r.includes(j)).at(-1); r.splice(avant ? r.indexOf(avant) + 1 : 0, 0, i); });
    return r.map(i => garde.get(i));
  }
  /* Une phrase, ses mots-clés, son mot de liaison et ses documents forment un tout : modifiés des deux côtés, ils sont montrés ensemble, jamais mélangés. */
  function reunirElement(x, y, z, pris, ch, conflits) {
    const { arguments: ax, ...ox } = x || {}, { arguments: ay, ...oy } = y, { arguments: az, ...oz } = z, sous = ay !== undefined;
    let v = oy; if (!pareil(oy, oz) && !(x && pareil(oz, ox))) { if (x && pareil(oy, ox)) v = oz; else { const cle = JSON.stringify([ch, oy, oz]); conflits.push({ cle, chemin: ch, actuel: oy, saisi: oz }); if (pris[cle] === "saisi") v = oz; } }
    return sous ? { ...v, arguments: reunir(x ? ax : undefined, ay, az, pris, [...ch, "arguments"], conflits).valeur } : v;
  }

  function remplir(f, valeurs) {
    for (const e of f.elements) if (e.name && Object.hasOwn(valeurs, e.name)) {
      const v = valeurs[e.name]; if (e.type === "checkbox") e.checked = v; else if (e.nodeName !== "SELECT" || [...e.options].some(o => o.value === v)) { e.value = v; if (e.nodeName === "SELECT") e.dataset.valeur = v; }
    }
  }
  const champDe = (f, nom) => [...f.elements].find(e => e.name === nom);
  const nomSimple = (chemin, f) => { const e = champDe(f, chemin[0]), l = e && (e.closest(".champ, .case") || e).textContent; const t = e && e.closest(".champ") ? e.closest(".champ").querySelector("label").textContent : l; return t || chemin.join(", "); };
  const direSimple = (chemin, v, f) => { const e = champDe(f, chemin[0]), o = e && e.nodeName === "SELECT" && [...e.options].find(x => x.value === v); return o ? o.textContent : v === true ? "Oui" : v === false ? "Non" : String(v || "(vide)"); };

  /* o : { cle, espace, libelle, route, vise, neuf, former(valeurs) → formulaire, structure : le formulaire se construit lui-même à partir des valeurs, nommer, dire }.
     Tant que le choix n'est pas fait, le formulaire est inactif : une nouvelle saisie ne peut pas remplacer l'ancienne par inadvertance. */
  function suivre(o) {
    let f = o.former(null), note = null, suffixe = ""; const base = f.dataset.cle || "", actuel = lire(f), initial = JSON.stringify(actuel), mien = mienDe(o.cle), affiche = formulaire(o.cle);
    /* Les données ont changé sous un formulaire en cours de saisie : la saisie est conservée puis réunie, jamais effacée. */
    if (actifs.has(o.cle) && affiche && affiche.dataset.base !== base) { if (minuteurs.has(o.cle)) ecrire(affiche).catch(signaler); actifs.delete(o.cle); if (connus.has(mien)) reprises.add(mien); }
    const l = actifs.has(o.cle) ? [] : [...connus.values()].filter(b => b.cle === o.cle).sort((x, y) => x.date < y.date ? 1 : -1), b = l.find(x => reprises.has(x.id)) || l[0];
    let attente = false, perdus = [];
    if (b) {
      const pris = choix.get(b.id) || {}, { valeur: v, conflits } = reunir(origineDe(b), actuel, b.valeurs, pris), tranches = conflits.every(c => pris[c.cle]);
      if (reprises.has(b.id) && (!conflits.length || (tranches && valides.has(b.id)))) {
        reprises.delete(b.id); valides.delete(b.id); choix.delete(b.id);
        if (pareil(v, actuel)) oter(o.espace, b.id).then(() => Interface.message("Rien à reprendre : votre saisie est déjà dans les données enregistrées."), signaler);
        else {
          if (o.structure) f = o.former(v); else { remplir(f, v); const lu = lire(f); perdus = Object.keys(v).filter(k => !pareil(lu[k], v[k])).map(k => nomSimple([k], f)); }
          /* Le brouillon repart de l'état actuel, puisque tout ce qui le séparait de l'origine vient d'être réuni. */
          const n = { ...sansMarque(b), id: mien, base, date: Metier.maintenant(), origine: actuel, valeurs: lire(f) }; connus.delete(b.id); connus.set(mien, n); suffixe = "|" + n.date; actifs.add(o.cle); ensuite(() => Stockage.poserBrouillon(o.espace, n, b.id)).then(() => oublierRecus(o.espace, b), signaler);
        }
      } else { attente = true; suffixe = "|attente"; note = reprises.has(b.id) ? panneauConflits(b, conflits, pris, tranches, o, f) : panneauReprise(b, base, conflits, l.length); }
    }
    f.initial = initial; if (!suffixe && actifs.has(o.cle) && affiche && affiche.dataset.base === base) suffixe = affiche.dataset.cle.slice(base.length);
    Object.assign(f.dataset, { brouillon: "1", suivi: o.cle, espace: o.espace, libelle: o.libelle, route: o.route, base, cle: base + suffixe }); if (o.vise) f.dataset.vise = o.vise; if (o.neuf) f.dataset.neuf = "1"; if (attente) f.inert = true;
    if (perdus.length) note = h("div", { className: "note" }, h("p", {}, "Choix qui n'existe plus, à refaire : " + perdus.join(", ") + "."));
    return h("div", { className: "suivi", data: { cle: "suivi" + o.cle } }, note, f);
  }
  const bouton = (t, act, id, props = {}, data = {}) => h("button", { type: "button", data: { act, saisie: id, ...data }, ...props }, t);
  const panneauReprise = (b, base, conflits, n) => h("div", { className: "note", attrs: { role: "status" } }, h("strong", {}, "Saisie non enregistrée"), h("p", {}, "Du " + quand(b.date) + "." + (n > 1 ? " " + n + " saisies attendent pour ce formulaire ; voici la plus récente." : "")),
    b.base !== base ? h("p", {}, "Les données enregistrées ont changé depuis. " + (conflits.length ? (conflits.length > 1 ? conflits.length + " valeurs ont été modifiées" : "Une valeur a été modifiée") + " des deux côtés : vous choisirez." : "Votre saisie peut être réunie avec elles.")) : null,
    h("p", {}, "La reprendre remplit le formulaire. Rien n'est enregistré avant votre validation."), h("div", { className: "choix" }, bouton("Reprendre", "reprendreSaisie", b.id, { className: "principal" }), bouton("Abandonner", "abandonner", b.id)));
  const panneauConflits = (b, conflits, pris, tranches, o, f) => h("div", { className: "note conflits", id: "conflits" }, h("strong", {}, "Choisir la valeur à garder"), h("p", {}, "Ces valeurs ont été modifiées des deux côtés. Aucune n'est remplacée sans votre choix."),
    conflits.map((c, k) => h("div", { className: "bloc", data: { cle: c.cle } }, h("strong", {}, (o.nommer || nomSimple)(c.chemin, f)), [["actuel", "Garder l'enregistré"], ["saisi", "Prendre ma saisie"]].map(([q, t]) => h("button", { type: "button", className: "large gauche r0", data: { act: "trancher", saisie: b.id, conflit: c.cle, valeur: q }, attrs: { "aria-pressed": String(pris[c.cle] === q) } }, h("small", {}, t), (o.dire || direSimple)(c.chemin, c[q], f))))),
    h("div", { className: "choix" }, bouton("Continuer", "continuerSaisie", b.id, { className: "principal", disabled: !tranches }), bouton("Abandonner ma saisie", "abandonner", b.id)));
  const quand = iso => new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  /* « input » suffit pour tous les champs. « change » serait aussi émis quand un champ disparaît avec son écran. */
  document.addEventListener("input", e => noter(e.target.closest("form[data-suivi]")));
  document.addEventListener("visibilitychange", () => { if (document.hidden) deposer(); }); addEventListener("pagehide", deposer);
  return { charger, suivre, noter, quitter, oter, oterMienne, envoyer, conclure, echouer, enAttente, reunir, quand,
    reprendre: id => reprises.add(id), trancher: (id, cle, v) => { valides.delete(id); choix.set(id, { ...choix.get(id), [cle]: v }); }, valider: id => valides.add(id), trouver: id => connus.get(id), definirLecteur: (nom, f) => { lecteurs[nom] = f; } };
})();
