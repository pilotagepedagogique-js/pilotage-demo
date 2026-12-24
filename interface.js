/* INTERFACE — socle : construction sûre du DOM, file des gestes, messages, navigation, mise à jour. */
"use strict";
const Interface = (() => {
  const $ = i => document.getElementById(i);
  /* Tout texte passe par des nœuds texte ou des propriétés, jamais par du HTML. */
  function noeud(balise, props = {}, ...enfants) {
    const n = document.createElement(balise), { data, attrs, ...autres } = props;
    Object.assign(n, autres); for (const [c, v] of Object.entries(data || {})) if (v !== undefined && v !== null) n.dataset[c] = v; for (const [c, v] of Object.entries(attrs || {})) if (v !== undefined && v !== null) n.setAttribute(c, v);
    n.append(...enfants.flat(3).filter(e => e !== null && e !== undefined && e !== false)); return n;
  }
  /* Met l'écran à jour sur place : les boutons ne sont pas remplacés sous le doigt, les brouillons ne sont pas effacés. */
  function accorder(a, b) {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName || (a.dataset && a.dataset.cle !== b.dataset.cle)) { a.replaceWith(b); return; }
    if (a.nodeType === 3) { if (a.data !== b.data) a.data = b.data; return; }
    if (a.dataset.brouillon) return;
    for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && !(name === "open" && a.nodeName === "DETAILS")) a.removeAttribute(name);
    for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value && !(name === "open" && a.nodeName === "DETAILS")) { a.setAttribute(name, value); if (name === "value" && "value" in a) a.value = value; }
    const x = [...a.childNodes], y = [...b.childNodes]; y.forEach((n, i) => x[i] ? accorder(x[i], n) : a.append(n)); x.slice(y.length).forEach(n => n.remove());
    if (a.nodeName === "SELECT") a.value = b.dataset.valeur;
  }
  function message(texte, type = "") { const m = $("message"); m.textContent = texte; m.className = "message visible " + type; clearTimeout(message.t); message.t = setTimeout(() => m.className = "message", 3500); }
  /* Une erreur reste affichée jusqu'à « Fermer » : un succès suivant ne peut pas la masquer. */
  function alerter(texte) { $("alerteListe").append(noeud("li", {}, texte)); $("alerte").hidden = false; }
  $("alerteFermer").onclick = () => { $("alerteListe").replaceChildren(); $("alerte").hidden = true; };

  /* File d'attente : chaque geste accepté est exécuté, dans l'ordre. Aucun n'est ignoré.
     L'échec de l'action et l'échec de l'affichage qui suit donnent deux messages différents. */
  /* Un refus normal d'une règle métier (séance clôturée, nom en double…) n'est pas une erreur technique. */
  const technique = (operation, e) => !Object.hasOwn(Metier.gestes, operation) || !e || e.name !== "Error" || !!e.code_technique;
  addEventListener("error", e => Assistance.noter("page", "action", e.error, String(e.filename || "").split("/").pop(), e.lineno));
  addEventListener("unhandledrejection", e => Assistance.noter("page", "action", e.reason));
  let file = Promise.resolve(), afficher = async () => {};
  function commande({ nom, operation = "page", echec = "non enregistré.", faire, succes, affichage = true }) {
    file = file.then(async () => {
      let r;
      try { r = await faire(); } catch (e) { console.error(e); if (technique(operation, e)) await Assistance.noter(operation, "action", e); alerter(nom + " : " + echec + " " + (e && e.message || e)); try { await afficher(); } catch (x) { console.error(x); } return; }
      try { if (affichage) await afficher(); } catch (e) { console.error(e); await Assistance.noter(operation, "affichage", e); alerter(nom + " : action terminée, mais l'écran n'a pas pu être actualisé. Rouvrez l'application pour vérifier."); return; }
      const m = succes && succes(r); if (m) message(m, "ok");
    });
    return file;
  }

  /* ---------- Service hors connexion et mise à jour ---------- */
  let attente = null, enregistrement = null; const etatMaj = { texte: "" };
  const pret = async () => !!(navigator.serviceWorker && navigator.serviceWorker.controller) && await caches.has("pp-mini-code-" + self.PP_VERSION.app + "-" + self.PP_VERSION.code);
  function proposer(sw) { attente = sw; etatMaj.texte = "Une mise à jour est prête."; $("maj").hidden = false; montrerMaj(); }
  function montrerMaj() { const e = $("etatMaj"); if (e) e.textContent = etatMaj.texte; }
  function suivre(n) {
    etatMaj.texte = "Nouvelle version trouvée, téléchargement en cours…"; montrerMaj();
    n.addEventListener("statechange", () => {
      if (n.state === "installed" && navigator.serviceWorker.controller) proposer(n);
      else if (n.state === "redundant" && !attente) { etatMaj.texte = "Mise à jour incomplète, version actuelle conservée. Réessayez dans quelques minutes."; montrerMaj(); }
    });
  }
  async function service(actualiser) {
    if (Stockage.racine !== "pp_mini_" || !("serviceWorker" in navigator) || !location.protocol.startsWith("http")) return;
    let avait = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (avait) file.then(() => location.reload()); else { avait = true; actualiser(); } });
    const r = enregistrement = await navigator.serviceWorker.register("sw.js", { updateViaCache: "none" });
    if (r.waiting && avait) proposer(r.waiting); r.addEventListener("updatefound", () => { if (navigator.serviceWorker.controller) suivre(r.installing); });
  }
  async function chercherMaj() {
    if (!enregistrement) { etatMaj.texte = "Recherche indisponible dans ce mode d'ouverture."; return montrerMaj(); }
    etatMaj.texte = "Recherche en cours…"; montrerMaj();
    try { await enregistrement.update(); if (!enregistrement.installing && !enregistrement.waiting) etatMaj.texte = "Aucune nouvelle version trouvée. Version actuelle : " + self.PP_VERSION.app + "."; } catch { etatMaj.texte = "Recherche impossible : connexion nécessaire."; }
    montrerMaj();
  }
  /* Avant de changer de version, la version en place relève les codes de tous les espaces. Si le relevé échoue, un second appui permet de continuer sans lui. */
  let avantMaj = async () => {}, sansReleve = false;
  $("activer").onclick = () => {
    const b = $("activer"); b.disabled = true; b.textContent = "Relevé des codes…";
    file = file.then(async () => {
      if (!sansReleve) try { await avantMaj((i, n) => { b.textContent = "Relevé des codes : espace " + i + " sur " + n; }); } catch (e) { console.error(e); await Assistance.noter("releve", "action", e); sansReleve = true; b.disabled = false; b.textContent = "Mettre à jour sans relevé"; alerter("Relevé des codes impossible : " + (e && e.message || e) + " La mise à jour n'a pas commencé."); return; }
      b.textContent = "Mise à jour en cours…"; if (attente) attente.postMessage("activer");
    });
  };
  return { $, noeud, accorder, message, alerter, commande, service, chercherMaj, pret, etatMaj, definirAvantMaj: f => { avantMaj = f; }, definirAffichage: f => { afficher = f; } };
})();
