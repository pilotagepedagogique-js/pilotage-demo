/* AIDE — textes du guide d'utilisation et de l'aide contextuelle. Une seule source : l'aide d'un écran reprend « bref », la page du guide montre tout.
   Textes propres à la version installée, disponibles hors connexion. Uniquement des fonctions livrées. Aucune règle métier, aucune donnée enregistrée. */
"use strict";
const Aide = (() => {
  /* cle : { titre, ecran : écran à ouvrir, bouton : son nom, etapes, exemple, bref, seance : une séance doit être ouverte } */
  const PAGES = {
    profil: { titre: "Régler son profil et ses classes", ecran: "parametres", bouton: "Ouvrir les paramètres",
      etapes: ["Ouvrir Paramètres, puis Profil enseignant.", "Compléter, choisir la période en cours, puis Enregistrer.", "Dans Paramètres, ouvrir Niveaux et Matières : toucher Actif ou Inactif pour choisir ceux que vous enseignez.", "Ouvrir Classes, puis Ajouter une classe : nom et niveau."],
      exemple: "Classe « 3E-DEMO », niveau 3e.",
      bref: ["Tout reste modifiable.", "Archiver ne supprime rien : l'élément se restaure en bas de la même page.", "Pour les essais, aucun nom réel n'est nécessaire."] },
    eleves: { titre: "Gérer les élèves d'une classe", ecran: "classes", bouton: "Ouvrir Mes classes",
      etapes: ["Ouvrir Mes classes, puis la classe.", "Toucher Ajouter un élève fictif : son nom est créé automatiquement.", "Si un élève quitte la classe, toucher Désactiver. S'il revient, toucher Réactiver."],
      exemple: "Démo 04 part : il n'apparaît plus dans les nouveaux appels, ses anciennes séances restent.",
      bref: ["Un élève désactivé n'apparaît pas dans un nouvel appel. Rien n'est effacé.", "Le numéro interne ne change jamais. Ce n'est pas le numéro de Pronote.", "Si deux élèves portent le même nom, ce numéro s'affiche à côté du nom pendant la séance."] },
    emploi: { titre: "Saisir son emploi du temps", ecran: "config.creneau", bouton: "Ouvrir l'emploi du temps",
      etapes: ["Ouvrir Mon emploi du temps depuis l'accueil.", "Toucher Ajouter un créneau.", "Choisir le jour, les heures, la classe et la matière, puis Enregistrer."],
      exemple: "Lundi, 08:00 – 08:45, 3E-DEMO, Histoire.",
      bref: ["Chaque créneau revient toutes les semaines. Les cours du jour s'affichent dans Ma journée.", "Il faut d'abord une classe et une matière active."] },
    preparer: { titre: "Préparer un cours", ecran: "chapitres", bouton: "Ouvrir les chapitres",
      etapes: ["Ouvrir Mes ressources, puis Chapitres et parties.", "Créer le chapitre : titre, niveau, matière, nombre de parties.", "Ouvrir le chapitre, puis toucher Préparer sur une partie.", "Compléter l'introduction, la problématique et les idées générales, puis Enregistrer la préparation."],
      exemple: "Un chapitre en deux parties : chaque partie a sa propre introduction et sa propre problématique.",
      bref: ["Une préparation incomplète peut être enregistrée et utilisée.", "À la création, un chapitre a de 1 à 20 parties ; d'autres peuvent être ajoutées ensuite. Une partie a 20 idées au plus.", "Si la préparation a déjà servi en séance, une nouvelle version est créée. Les séances passées gardent l'ancienne."] },
    commencer: { titre: "Commencer une séance", ecran: "accueil", bouton: "Aller à l'accueil",
      etapes: ["Sur l'accueil, trouver le cours dans Ma journée.", "Toucher Commencer. Si la séance est déjà ouverte, toucher Reprendre.", "Vérifier la partie du cours affichée en haut de Ma séance."],
      exemple: "Un cours déplacé : toucher Ouvrir une autre séance, puis choisir la classe et la matière.",
      bref: ["La partie proposée dépend du niveau, de la matière et de la progression de la classe : la première « En cours » ou « À reprendre », sinon la première partie.", "Une progression incohérente n'est pas utilisée. La partie se change dans Travail écrit.", "Plusieurs séances peuvent rester ouvertes. Changer de séance n'efface rien."] },
    appel: { titre: "Faire l'appel", ecran: "appel", bouton: "Ouvrir l'appel", seance: true,
      etapes: ["Dans Ma séance, ouvrir Appel / Retards.", "Toucher A pour chaque absent.", "Toucher Marquer présents les élèves à vérifier : les absents ne changent pas."],
      exemple: "Deux absents dans la classe : trois appuis suffisent pour tout l'appel.",
      bref: ["P : présent. A : absent. Toucher de nouveau le même bouton remet « À vérifier ».", "Annuler retire la dernière modification de l'élève.", "Un élève arrive après l'appel : le signaler dans Travail écrit avec Arrivé, puis préciser son retard en fin de séance."] },
    retards: { titre: "Régulariser les retards", ecran: "retards", bouton: "Ouvrir les retards", seance: true,
      etapes: ["En fin de cours, ouvrir Régulariser les retards.", "Pour chaque élève, choisir Absent, 5 min, 10 min ou Autre.", "Avec Autre, saisir la durée. L'heure d'arrivée et le motif sont facultatifs."],
      exemple: "Un élève arrivé avec 17 minutes de retard : Autre, 17, Enregistrer le retard.",
      bref: ["Seuls les absents et les retardataires sont affichés. Les situations à préciser sont en premier.", "L'application ne calcule jamais une heure d'arrivée. « Saisi à » est l'heure de votre saisie."] },
    ecrit: { titre: "Observer le travail écrit", ecran: "ecrit", bouton: "Ouvrir le travail écrit", seance: true,
      etapes: ["Dans Ma séance, ouvrir Travail écrit.", "Choisir la partie du chapitre et l'activité observée.", "Toucher un symbole par élève observé."],
      exemple: "Introduction de la partie 1 : + pour un élève qui réussit seul, ± pour celui que vous avez aidé.",
      bref: ["+ réussi seul · ± partiel ou avec aide · − tenté, non réussi · NT non tenté.", "Sans choix : non observé, jamais compté comme un zéro.", "Toucher une autre valeur ajoute une observation. Toucher de nouveau la même valeur retire la dernière et rend la précédente.", "Annuler, en haut de la liste, retire votre dernière saisie.", "Toucher un nom ouvre le parcours de l'élève.", "Un élève absent arrive : toucher Arrivé, puis l'observer."] },
    parcours: { titre: "Suivre plusieurs observations d'un élève", ecran: "ecrit", bouton: "Ouvrir le travail écrit", seance: true,
      etapes: ["Dans Travail écrit, noter une première observation.", "Plus tard, dans la même activité, toucher la nouvelle valeur : elle s'ajoute à la précédente.", "Toucher le nom de l'élève pour voir la suite et les heures."],
      exemple: "− puis ± puis + : la suite « − → ± → + » s'affiche sous le nom.",
      bref: ["Il n'est pas nécessaire de répéter une valeur identique. C'est possible depuis le parcours, si vous le souhaitez.", "Une observation retirée reste visible, barrée, dans le parcours.", "Cette suite ne prouve pas à elle seule un progrès."] },
    progression: { titre: "Noter la progression du cours", ecran: "classes", bouton: "Ouvrir Mes classes",
      etapes: ["Pendant la séance, ouvrir Suivi pédagogique, puis Progression du cours. Sans séance, passer par Mes classes.", "Choisir le statut de chaque partie."],
      exemple: "La partie 1 est terminée : choisir « Terminé ». La partie 2, « En cours », sera proposée à la prochaine séance.",
      bref: ["La progression est propre à chaque classe.", "Elle ne change jamais toute seule, même à la clôture.", "Elle ne dépend pas de la préparation du cours."] },
    cloture: { titre: "Clôturer et rouvrir une séance", ecran: "cloture", bouton: "Ouvrir la clôture", seance: true,
      etapes: ["Dans Ma séance, ouvrir Clôturer la séance.", "Lire le résumé : appel, retards, progression.", "Toucher Clôturer la séance."],
      exemple: "Une erreur remarquée après le cours : Rouvrir la séance, corriger, puis clôturer de nouveau.",
      bref: ["La séance peut être clôturée même si des éléments restent à compléter. Ils sont conservés.", "Une séance clôturée se consulte, mais ne se modifie plus. Elle peut être rouverte à tout moment."] },
    sauvegarde: { titre: "Sauvegarder et restaurer", ecran: "sauvegarde", bouton: "Ouvrir les sauvegardes",
      etapes: ["Ouvrir Paramètres, puis Sauvegarde et espaces.", "Vérifier l'espace ouvert, puis toucher Sauvegarder cet espace.", "Vérifier que le fichier est bien dans Téléchargements.", "Pour restaurer : Choisir une sauvegarde, lire l'aperçu, puis Restaurer dans un nouvel espace."],
      exemple: "Après une restauration, le code de toutes les données est le même que dans l'espace d'origine.",
      bref: ["Chaque espace a ses propres données et sa propre sauvegarde.", "Restaurer ne remplace rien : un nouvel espace est créé. Si cette sauvegarde est déjà restaurée et inchangée, le bouton devient Ouvrir cet espace.", "Le fichier n'est pas chiffré : données fictives uniquement."] },
    version: { titre: "Mettre à jour et vérifier l'application", ecran: "essais", bouton: "Ouvrir Essais et version",
      etapes: ["Sauvegarder d'abord chaque espace utile.", "Dans Essais et version, noter les codes de contrôle sur papier.", "Toucher Rechercher une mise à jour, puis Mettre à jour quand elle est prête.", "Comparer les codes de chaque espace avant toute nouvelle saisie."],
      exemple: "Mêmes codes avant et après : les données de cet espace n'ont pas changé.",
      bref: ["Une mise à jour conserve les données.", "Un code change dès que les données changent : c'est normal après une saisie.", "Un seul couple de codes est mémorisé, pour toute l'application. Dans un autre espace, « Différent du code mémorisé » est donc normal."] },
    probleme: { titre: "Que faire en cas de problème", ecran: "assistance", bouton: "Ouvrir Assistance et diagnostic",
      etapes: ["Lire le message : il dit si l'action a été enregistrée ou non.", "Fermer puis rouvrir l'application.", "Ouvrir Assistance et diagnostic, puis Contrôler tous les espaces.", "Si une anomalie apparaît, ne plus modifier cet espace, puis Copier le rapport de diagnostic pour demander de l'aide."],
      exemple: "« À contrôler » à côté d'un élève : ses données sont incohérentes, les autres élèves restent utilisables.",
      bref: ["Contrôler ne modifie aucune donnée.", "Ne jamais commencer par effacer les données ou désinstaller l'application.", "Le rapport de diagnostic peut être transmis. L'export de secours, lui, est privé : ne jamais l'envoyer."] }
  };
  const GROUPES = [["Préparer", ["profil", "eleves", "emploi", "preparer"]], ["Pendant la séance", ["commencer", "appel", "ecrit", "parcours", "progression"]], ["En fin de séance", ["retards", "cloture"]], ["Protéger ses données", ["sauvegarde", "version", "probleme"]]];
  /* Écran affiché → page du guide. Un écran sans fonction livrée n'a pas de repère « ? ». */
  const ECRANS = { accueil: "commencer", seance: "commencer", appel: "appel", retards: "retards", ecrit: "ecrit", progression: "progression", cloture: "cloture", classes: "eleves", classe: "eleves", ressources: "preparer", chapitres: "preparer", chapitre: "preparer", preparation: "preparer", parametres: "profil", profil: "profil", config: "profil", "config.creneau": "emploi", sauvegarde: "sauvegarde", essais: "version", assistance: "probleme" };
  /* Écrans contenant un formulaire : l'aide n'y propose aucun lien, car changer d'écran ferait perdre la saisie en cours. */
  const FORMULAIRES = ["accueil", "retards", "chapitres", "chapitre", "preparation", "profil", "config"];
  const pour = (r, arg) => ECRANS[r + "." + arg] || ECRANS[r] || null;
  return Object.freeze({ PAGES, GROUPES, ECRANS, FORMULAIRES, pour });
})();
