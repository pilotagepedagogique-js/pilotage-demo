/* INTERFACE — affichage et gestes. */
"use strict";
(() => {
  const V = self.PP_VERSION, $ = i => document.getElementById(i);
  const ESSAIS = [
    ["installation", "Installation", "L'application s'ouvre depuis son icône."],
    ["fermeture", "Fermeture complète", "Fermer depuis les applications récentes, puis rouvrir."],
    ["avion", "Mode avion", "Wi-Fi et données coupés : ouvrir, modifier un résultat, fermer, rouvrir."],
    ["redemarrage", "Redémarrage du téléphone", "Mode avion maintenu, Wi-Fi coupé : éteindre, rallumer, ouvrir."],
    ["sauvegarde", "Sauvegarde", "Le fichier se trouve dans Téléchargements."],
    ["restauration", "Restauration", "L'espace restauré affiche le même code."],
    ["maj", "Mise à jour", "La version passe à 0.1.3, le code et les résultats restent les mêmes."]
  ];
  let espace, tables, partie = 0, paquet = null, reference = null, essais = {}, invite = null, attente = null, dessine = "";

  /* Construction sûre : tout texte importé passe par des nœuds texte ou des propriétés, jamais par du HTML. */
  function noeud(balise, props = {}, ...enfants) {
    const n = document.createElement(balise), { data, ...autres } = props;
    Object.assign(n, autres); Object.assign(n.dataset, data || {}); n.append(...enfants.filter(e => e !== null)); return n;
  }
  const appuye = (b, oui) => b.setAttribute("aria-pressed", String(!!oui));
  function message(texte, type = "") { const m = $("message"); m.textContent = texte; m.className = "message visible " + type; clearTimeout(message.t); message.t = setTimeout(() => m.className = "message", 3500); }
  /* Une erreur reste affichée jusqu'à « Fermer » : un succès suivant ne peut pas la masquer. */
  function alerter(texte) { $("alerteListe").append(noeud("li", {}, texte)); $("alerte").hidden = false; }

  /* File d'attente : chaque geste accepté est exécuté, dans l'ordre. Aucun n'est ignoré.
     L'échec de l'action et l'échec de l'affichage qui suit donnent deux messages différents. */
  let file = Promise.resolve();
  function commande({ nom, echec, faire, succes, affichage = true }) {
    file = file.then(async () => {
      let r;
      try { r = await faire(); } catch (e) { console.error(e); alerter(nom + " : " + echec + " " + (e && e.message || e)); return; }
      try { if (affichage) await afficher(); } catch (e) { console.error(e); alerter(nom + " : action terminée, mais l'écran n'a pas pu être actualisé. Rouvrez l'application pour vérifier."); return; }
      const m = succes && succes(r); if (m) message(m, "ok");
    });
    return file;
  }

  function dessinerListe(acts) {
    const cle = espace.id + "|" + partie; if (cle === dessine) return;
    $("parties").replaceChildren(...acts.map((a, i) => { const b = noeud("button", { data: { partie: i } }, "Introduction", noeud("br"), tables.partie.find(p => p.id === a.partie_id).titre); appuye(b, i === partie); return b; }));
    $("eleves").replaceChildren(...[...tables.inscription].sort((a, b) => a.ordre - b.ordre).map(i => {
      const e = tables.eleve.find(x => x.id === i.eleve_id), nom = e.prenom + " " + e.nom;
      return noeud("div", { className: "eleve", data: { ligne: i.id } }, noeud("div", {}, noeud("strong", {}, nom), noeud("small")),
        noeud("div", { className: "choix" }, ...Metier.RESULTATS.map((v, k) => noeud("button", { className: "r" + k, ariaLabel: nom + " : " + v, data: { nom, inscription: i.id, activite: acts[partie].id, valeur: v } }, v))));
    }));
    dessine = cle;
  }
  async function afficher() {
    tables = await Stockage.contenu(espace.id);
    const liste = await Stockage.espaces(), code = await Metier.codeControle(tables), nb = tables.observation.filter(o => o.resultat).length;
    $("espace").replaceChildren(...liste.map(e => noeud("option", { value: e.id, selected: e.id === espace.id }, e.libelle)));
    $("version").textContent = "Version " + V.app + " · Démo"; $("code").textContent = code; $("nombre").textContent = nb + " résultat" + (nb > 1 ? "s" : "") + " enregistré" + (nb > 1 ? "s" : "");
    $("comparaison").textContent = !reference ? "Aucun code mémorisé." : reference === code ? "✓ Identique au code mémorisé (" + reference + ")" : "Différent du code mémorisé (" + reference + ")";
    $("comparaison").className = "comparaison " + (!reference ? "" : reference === code ? "bon" : "attention");
    $("memoriser").disabled = !nb;
    const acts = [...tables.activite].sort((a, b) => a.ordre - b.ordre); if (partie >= acts.length) partie = 0;
    dessinerListe(acts);
    /* Mise à jour sur place : les boutons ne sont pas remplacés sous le doigt. */
    for (const l of $("eleves").children) {
      const o = tables.observation.find(x => x.inscription_id === l.dataset.ligne && x.activite_id === acts[partie].id), r = o ? o.resultat : null;
      l.querySelector("small").textContent = r ? "Observé" : "Non observé"; for (const b of l.querySelectorAll("button")) appuye(b, b.dataset.valeur === r);
    }
    if (!$("essais").children.length) $("essais").replaceChildren(...ESSAIS.map(([c, t, d], i) => noeud("div", { className: "essai" }, noeud("div", {}, noeud("strong", {}, (i + 1) + ". " + t), noeud("small", {}, d)),
      noeud("div", { className: "choix" }, noeud("button", { className: "r0", data: { essai: c, res: "Réussi" } }, "Réussi"), noeud("button", { className: "r2", data: { essai: c, res: "Échec" } }, "Échec")))));
    for (const b of $("essais").querySelectorAll("button")) appuye(b, essais[b.dataset.essai] === b.dataset.res);
    await etatTechnique();
  }
  const installee = () => matchMedia("(display-mode: standalone)").matches;
  async function pret() { return !!(navigator.serviceWorker && navigator.serviceWorker.controller) && await caches.has("pp-mini-code-" + V.app); }
  async function etatTechnique() {
    const persistant = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false, hors = await pret().catch(() => false);
    const l = [[installee(), "Ouverte comme application", "Ouverte dans le navigateur"], [hors, "Prête hors connexion", "Pas encore prête hors connexion"], [persistant, "Stockage protégé par Chrome", "Stockage non protégé par Chrome (sauvegarde d'autant plus utile)"]];
    $("etat").replaceChildren(...l.map(([ok, a, b]) => noeud("li", { className: ok ? "bon" : "attention" }, ok ? "✓ " + a : "○ " + b)));
    $("installer").hidden = !invite || installee();
  }
  async function sauvegarder() {
    const t = await Stockage.contenu(espace.id), pb = Metier.anomalies(t, V.schema); if (pb.length) throw new Error(pb[0]);
    const texte = await Metier.creerPaquet(t, V, espace.libelle); await Metier.lirePaquet(texte, V);
    const a = document.createElement("a"), d = new Date(), h = [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, "0")).join("");
    a.href = URL.createObjectURL(new Blob([texte], { type: "application/json" })); a.download = `sauvegarde-demo-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}-${h}.json`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  async function choisirFichier(f) {
    paquet = null; $("apercu").hidden = true;
    if (f.size > Metier.TAILLE_MAX) throw new Error("Fichier trop volumineux.");
    const p = await Metier.lirePaquet(await f.text(), V), code = await Metier.codeControle(p.tables), deja = Metier.dejaRestauree(p.manifeste, await Stockage.espaces()), m = p.manifeste;
    const lignes = ["Créée le " + new Date(m.cree_le).toLocaleString("fr-FR") + ", version " + m.version_application, p.tables.eleve.length + " élèves fictifs, " + p.tables.observation.filter(o => o.resultat).length + " résultats", "Code : " + code];
    if (m.version_format === 1) lignes.push("Ancien format : la date et l'identité ne sont pas protégées par l'empreinte.");
    if (deja) lignes.push("Déjà restaurée dans « " + deja.libelle + " ».");
    $("apercuTexte").replaceChildren(noeud("p", {}, noeud("strong", {}, "Sauvegarde valide")), ...lignes.map(l => noeud("p", {}, l)));
    $("restaurer").textContent = deja ? "Ouvrir cet espace" : "Restaurer dans un nouvel espace"; paquet = p; $("apercu").hidden = false;
  }
  async function restaurer() {
    if (!paquet) return null; const l = await Stockage.espaces();
    espace = Metier.dejaRestauree(paquet.manifeste, l) || await Stockage.creerEspace("Restauration " + l.length, paquet.tables, paquet.manifeste);
    paquet = null; $("apercu").hidden = true; await memoriserEspace(); scrollTo(0, 0); return espace;
  }
  /* L'espace est déjà ouvert : un échec ici ne remet pas en cause ses données. */
  async function memoriserEspace() { try { await Stockage.regler("espace_courant", espace.id); } catch (e) { console.error(e); alerter("Espace ouvert, mais ce choix ne sera pas retenu à la prochaine ouverture."); } }

  /* Vérifie sur l'appareil que les mauvais fichiers sont refusés et que la base n'a pas bougé. */
  async function autocontrole() {
    const avant = JSON.stringify(await Stockage.contenu(espace.id)), nb = (await Stockage.espaces()).length, bon = await Metier.creerPaquet(JSON.parse(avant), V, "essai");
    const p = JSON.parse(bon), m = p.manifeste, vide = Object.fromEntries(Metier.TABLES.map(n => [n, []])), mauvaisId = JSON.parse(avant); mauvaisId.classe[0].id = 'x" onclick="';
    const refuse = async t => { try { await Metier.lirePaquet(t, V); return false; } catch { return true; } };
    const r = [["Fichier abîmé refusé", await refuse(JSON.stringify({ ...p, contenu: p.contenu + " " }))], ["Fichier coupé refusé", await refuse(bon.slice(0, 200))],
      ["Version trop récente refusée", await refuse(await Metier.sceller({ ...m, version_schema: 99 }, p.contenu))],
      ["Sauvegarde vide refusée", await refuse(await Metier.sceller({ ...m, decompte: Object.fromEntries(Metier.TABLES.map(n => [n, 0])) }, JSON.stringify(vide)))],
      ["Identifiant incorrect refusé", await refuse(await Metier.sceller(m, JSON.stringify(mauvaisId)))],
      ["Identité modifiée refusée", await refuse(JSON.stringify({ ...p, manifeste: { ...m, paquet_id: Metier.id() } }))],
      ["Fichier correct accepté", !await refuse(bon)], ["Données inchangées", JSON.stringify(await Stockage.contenu(espace.id)) === avant && (await Stockage.espaces()).length === nb], ["Données actuelles cohérentes", !Metier.anomalies(JSON.parse(avant), V.schema).length]];
    $("autoResultat").replaceChildren(...r.map(([t, ok]) => noeud("li", { className: ok ? "bon" : "erreur" }, (ok ? "✓ " : "✗ ") + t)));
    await enregistrerEssais({ autocontrole: r.every(x => x[1]) ? "Réussi" : "Échec : " + r.filter(x => !x[1]).map(x => x[0]).join(", ") });
  }
  async function enregistrerEssais(ajout) { const n = { ...essais, ...ajout }; await Stockage.regler("essais", n); essais = n; }
  async function rapport() {
    const m = tables.meta.filter(x => x.cle.startsWith("migration_")).map(x => x.de + "→" + x.vers).join(", ");
    return ["RAPPORT D'ESSAI — mini-prototype", "Date : " + new Date().toLocaleString("fr-FR"), "Version : " + V.app + " (schéma " + V.schema + ")", "Migration : " + (m || "aucune"), "Ouverte comme application : " + (installee() ? "oui" : "non"),
      "Prête hors connexion : " + (await pret().catch(() => false) ? "oui" : "non"), "Stockage protégé : " + (navigator.storage && await navigator.storage.persisted() ? "oui" : "non"), "Ouvertures : " + await Stockage.reglage("ouvertures"),
      "Espace : " + espace.libelle + " (" + (await Stockage.espaces()).length + " au total)", "Code actuel : " + await Metier.codeControle(tables) + " / mémorisé : " + (reference || "aucun"),
      ...ESSAIS.map(([c, t], i) => (i + 1) + ". " + t + " : " + (essais[c] || "non fait")), "Autocontrôle : " + (essais.autocontrole || "non fait"), "Navigateur : " + navigator.userAgent].join("\n");
  }
  function proposerMaj(sw) { attente = sw; $("maj").hidden = false; }
  async function service() {
    if (!("serviceWorker" in navigator) || !location.protocol.startsWith("http")) return;
    let avait = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (avait) file.then(() => location.reload()); else { avait = true; etatTechnique(); } });
    const r = await navigator.serviceWorker.register("sw.js", { updateViaCache: "none" });
    if (r.waiting && avait) proposerMaj(r.waiting);
    r.addEventListener("updatefound", () => { const n = r.installing; n.addEventListener("statechange", () => { if (n.state === "installed" && navigator.serviceWorker.controller) proposerMaj(n); }); });
    $("chercher").onclick = async () => { try { await r.update(); if (!r.installing && !r.waiting) message("Aucune nouvelle version trouvée."); } catch { alerter("Recherche de mise à jour impossible : connexion nécessaire."); } };
  }

  document.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return; const d = b.dataset, enfonce = b.getAttribute("aria-pressed") === "true";
    if (d.partie) { const n = +d.partie; commande({ nom: "Changement de partie", echec: "non effectué.", faire: async () => { partie = n; } }); }
    else if (d.valeur) {
      /* L'intention est fixée au moment de l'appui, selon ce que l'écran montrait. */
      const cible = espace.id, voulu = enfonce ? null : d.valeur; message("Enregistrement…");
      commande({ nom: d.nom + ", " + d.valeur, echec: "non enregistré. Résultat précédent conservé, réessayez.", faire: () => Stockage.observer(cible, d.activite, d.inscription, voulu),
        succes: () => { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then(etatTechnique).catch(console.error); return voulu ? "Enregistré." : "Résultat retiré."; } });
    }
    else if (d.essai) commande({ nom: "Résultat d'essai", echec: "non enregistré.", faire: () => enregistrerEssais({ [d.essai]: enfonce ? undefined : d.res }) });
  });
  $("alerteFermer").onclick = () => { $("alerteListe").replaceChildren(); $("alerte").hidden = true; };
  $("espace").onchange = e => { const v = e.target.value; commande({ nom: "Changement d'espace", echec: "non effectué.", faire: async () => { const x = (await Stockage.espaces()).find(y => y.id === v); if (!x) throw new Error("Espace introuvable."); espace = x; await memoriserEspace(); } }); };
  $("memoriser").onclick = () => commande({ nom: "Code", echec: "non mémorisé.", faire: async () => { const c = await Metier.codeControle(await Stockage.contenu(espace.id)); await Stockage.regler("reference", c); reference = c; }, succes: () => "Code mémorisé. Notez-le aussi sur papier." });
  $("sauver").onclick = () => commande({ nom: "Sauvegarde", echec: "fichier non créé.", faire: sauvegarder, affichage: false, succes: () => "Fichier envoyé au téléchargement. Vérifiez qu'il est bien dans Téléchargements." });
  $("fichier").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) commande({ nom: "Fichier refusé", echec: "aucune donnée modifiée.", faire: () => choisirFichier(f), affichage: false }); };
  $("restaurer").onclick = () => commande({ nom: "Restauration", echec: "non effectuée, données existantes conservées.", faire: restaurer, succes: e => e && "Espace « " + e.libelle + " » ouvert. L'espace d'origine est conservé." });
  $("auto").onclick = () => commande({ nom: "Autocontrôle", echec: "non terminé.", faire: autocontrole });
  $("copier").onclick = async () => { const t = await rapport(); $("rapport").hidden = false; $("rapport").value = t; try { await navigator.clipboard.writeText(t); message("Rapport copié.", "ok"); } catch { $("rapport").select(); message("Copie automatique impossible : sélectionnez le texte affiché."); } };
  $("activer").onclick = () => file.then(() => attente && attente.postMessage("activer"));
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); invite = e; etatTechnique(); });
  addEventListener("appinstalled", () => { invite = null; etatTechnique(); });
  $("installer").onclick = async () => { if (invite) { await invite.prompt(); invite = null; etatTechnique(); } };

  (async () => {
    try {
      let l = await Stockage.espaces(); if (!l.length) l = [await Stockage.creerEspace("Démonstration", Metier.jeuFictif())];
      const c = await Stockage.reglage("espace_courant"); espace = l.find(e => e.id === c) || l[0];
      reference = await Stockage.reglage("reference"); essais = await Stockage.reglage("essais") || {}; await Stockage.regler("ouvertures", (await Stockage.reglage("ouvertures") || 0) + 1);
      await afficher(); $("contenu").hidden = false;
    } catch (e) { console.error(e); $("blocage").hidden = false; $("blocageTexte").textContent = e && e.message || String(e); }
    service().catch(e => { console.error(e); alerter("Mode hors connexion indisponible : " + e.message); });
  })();
})();
