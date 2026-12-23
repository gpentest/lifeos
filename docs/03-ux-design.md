# 03 — Conception UX/UI

## Direction artistique
Sobre et dense, à la manière de Linear ou Notion, avec la clarté des anneaux d'Apple Fitness pour la progression. Une couleur d'accent, les couleurs de catégorie réservées aux données, beaucoup d'espace et des chiffres lisibles en un coup d'œil.

## Design tokens (`src/ui/theme.ts`, seule source des valeurs)

- **Couleur** : fond bleu nuit (ou gris-bleu clair), une seule couleur d'action (bleu). Le reste de la couleur vient des données : catégories, vert (atteint), orange (à surveiller), rouge (restriction), violet (assistant). Pas de dégradé. Une bordure colorée signale un état, jamais une décoration.
- **Rayons** : cartes 16, boutons 12, puces 10. **Espacements** : multiples de 4 (4, 8, 12, 16, 24, 32).
- **Typographie** : Figtree (via `expo-font`, une famille par graisse), échelle 12 / 14 / 16 / 19 / 30 / 44, titres de section en casse normale, chiffres tabulaires pour les minuteurs et les statistiques.
- **Accueil** : la première carte répond à « où en suis-je ? » avec une phrase, le fil de la journée (`DayRibbon` : du réveil au coucher, événements réels et heure actuelle) et l'événement suivant.
- **Listes** : `List` + `ListRow` pour ouvrir un écran, `RadioRow` pour un choix unique.
- **Icônes** : un seul jeu, Lucide (`lucide-react-native`), trait de 1,75.
- **Couleurs des 10 catégories** : Études #3B82F6 · Travail #0EA5E9 · Dév. informatique #8B5CF6 · Cybersécurité #EF4444 · Projets perso #F59E0B · Sport #22C55E · Lecture #EC4899 · Vie perso #14B8A6 · Repos #94A3B8 · Administration #A16207. Chaque couleur est toujours accompagnée d'une icône et d'un libellé, jamais seule.
- **Animations** : 150 à 250 ms, courbe ease-out, ressorts pour le glisser-déposer, retour haptique (`expo-haptics`) à la validation d'une tâche ou d'une habitude. `reduceMotion` respecté.
- **Accessibilité** : contraste AA, cibles tactiles d'au moins 44 pt, libellés VoiceOver/TalkBack, taille de police dynamique.

## Navigation

Barre inférieure (5 onglets, V2) : **Accueil · Planning · Assistant · Discipline · Profil**. Objectifs et Statistiques s'ouvrent depuis Accueil, Discipline et Profil.
Un bouton « + » (en-tête de l'Accueil, flottant sur Planning) ouvre une feuille de création rapide (tâche, habitude, session focus). Focus, Daily Review et Coach s'ouvrent en modales plein écran.

## Écrans

### Accueil (Dashboard)
1. En-tête : « Bonjour {prénom} », date, heure.
2. **Anneau de discipline du jour** (%) avec le détail au toucher : tâches 5/7, habitudes 3/4, temps planifié respecté, équilibre et repos. Avant toute donnée de la journée, l'anneau affiche « Journée pas encore commencée ».
3. **Ta priorité aujourd'hui** : 3 cartes (top 3), cochables, avec un bouton « Démarrer le focus ».
4. Rangée de temps : Travail · Études · Sport · Repos (minutes réelles du jour).
5. Habitudes du jour : puces à toucher (oui/non) ou à appui long (saisie d'une quantité).
6. Prochaine activité, avec compte à rebours.
7. Carte contextuelle selon l'heure : préparation du matin (avant 11 h si elle n'est pas faite), Daily Review (après 19 h si elle n'est pas faite).

### Planning
- Sélecteur Jour / Semaine / Mois.
- **Jour** : grille horaire, blocs colorés par catégorie, déplacement par glisser, redimensionnement par la poignée du bas, bandeau rouge en cas de conflit. Liste « Non planifiées » repliable en bas, d'où l'on glisse une tâche vers la grille.
- **Semaine** : 7 colonnes compactes, charge horaire par jour (barre) avec alerte au-delà de la capacité.
- **Mois** : pastilles de charge et de discipline par jour.
- Une tâche en retard ou qui dure plus que prévu déclenche une bannière : « Réorganiser la suite de la journée ? », avec un aperçu avant/après et un bouton Valider / Annuler (voir `04-discipline-engine.md` §4).

### Objectifs (segments : Objectifs · Projets · Compétences · Habitudes)
- **Objectifs** groupés par horizon (court, moyen, long) ; chaque carte affiche une barre de progression calculée, l'échéance et le nombre d'étapes faites.
- **Projets** : liste, puis détail avec tâches, notes, ressources et progression.
- **Compétences** : niveau actuel → cible (barre), temps total, dernière pratique, prochaines étapes.
- **Habitudes** : liste, calendrier façon heatmap, série en cours, taux sur 30 jours.

### Statistiques
Période Jour / Semaine / Mois. Graphiques : temps productif (barres empilées par catégorie), répartition (anneau), taux de réalisation des tâches, courbe de discipline, heures de focus, habitudes (heatmap), progression des objectifs. Le **bilan hebdomadaire** apparaît en carte en tête de l'écran le lundi, avec ses points forts et ses points à améliorer.

### Profil
Niveau, XP et badges · Réglages (horaires, heures silencieuses, plafond de notifications, marges, thème, catégories) · Coach IA (consentement) · État de la synchronisation · Export · Déconnexion · Suppression du compte.

### Focus (plein écran)
Choix : Pomodoro 25/5 · 45 · 60 · 90 min · chronomètre · Deep Work. Pendant la session : seulement la tâche, l'objectif de la session, le temps restant en grand et les boutons Pause / Terminer. Les notifications de l'app sont coupées pendant la session. La session est enregistrée automatiquement, même si l'app est tuée (reconstituée au prochain lancement à partir des horodatages).

### Daily Review (soir)
Récapitulatif automatique (tâches faites et non faites, temps réel par catégorie, habitudes), puis les 3 questions, puis « Préparer demain » : choix du top 3, report des tâches non faites (individuellement, jamais en masse automatique). Ton bienveillant : un échec affiche « Que retiens-tu ? », jamais de rouge culpabilisant.

### Préparation du matin
Heure de réveil réelle (cochée), consultation des objectifs, revue du planning, confirmation du top 3, puis lancement de la première tâche importante.

## États vides et erreurs
Chaque liste a un état vide utile (« Crée ta première habitude », avec des suggestions tirées des exemples du cahier des charges). Les erreurs réseau ne bloquent jamais : l'app est hors ligne par conception, et un petit indicateur discret signale l'état de la synchronisation.
