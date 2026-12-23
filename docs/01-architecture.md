# 01 — Architecture technique

## 1. Stack retenue

| Couche | Choix | Pourquoi |
|---|---|---|
| App mobile | **Expo (dernier SDK) + React Native + TypeScript strict** | Un seul code pour iOS et Android, builds natifs via EAS, mises à jour OTA |
| Navigation | **expo-router** (navigation par fichiers, onglets `expo-router/js-tabs`) | Onglets + piles + modales, liens profonds depuis les notifications |
| Base locale | **expo-sqlite** + couche typée maison (`src/db/tables.ts`) | SQL réel sur l'appareil ; le hook `useLive` relance les requêtes à chaque changement de table |
| État UI | **Zustand** (état éphémère : minuteur focus, filtres) | Léger ; l'état persistant vit dans SQLite |
| Gestes | PanResponder (React Native) | Glisser-déposer des blocs du calendrier (appui long puis glisser, pas de 5 min) |
| Graphiques | Composants maison (`src/ui/charts.tsx`, react-native-svg) | Barres interactives sans dépendance native lourde ; victory-native possible plus tard |
| Notifications | **expo-notifications** (locales, planifiées sur l'appareil) | Fonctionnent hors ligne ; heures silencieuses appliquées côté client |
| Backend | **Supabase** : Postgres + Auth + Row Level Security + Edge Functions | Postgres demandé, authentification et règles d'accès fournies, pas de serveur à maintenir |
| IA | **Edge Function `coach`** → API Claude (`claude-opus-5-5`, SDK `@anthropic-ai/sdk`) | La clé API reste côté serveur, jamais dans l'app |
| Tests | Jest + React Native Testing Library, Maestro (E2E), tests SQL RLS | Voir `06-testing.md` |

Je recommande Supabase plutôt qu'un backend Node.js maison : l'authentification, les sessions, les règles d'accès par utilisateur et les sauvegardes sont fournies et éprouvées. Un backend Node reste possible plus tard, car toute la logique métier est côté client (`src/domain`) ou en SQL.

## 2. Structure du dépôt

```
app/                      # écrans (expo-router)
  (auth)/sign-in.tsx, sign-up.tsx, reset.tsx
  (tabs)/_layout.tsx      # barre inférieure : Accueil, Planning, Objectifs, Stats, Profil
  (tabs)/index.tsx        # Dashboard
  (tabs)/planning.tsx     # jour / semaine / mois
  (tabs)/goals.tsx        # objectifs + projets + compétences (segments)
  (tabs)/stats.tsx
  (tabs)/profile.tsx      # niveau, badges, réglages, export, suppression du compte
  task/[id].tsx, habit/[id].tsx, goal/[id].tsx, project/[id].tsx, skill/[id].tsx
  focus.tsx               # mode concentration plein écran
  review.tsx              # Daily Review (soir) / préparation (matin)
  coach.tsx
src/
  domain/                 # TypeScript pur, sans React : 100 % testé
    schedule.ts           # conflits, marges, capacité, réorganisation
    discipline.ts         # score du jour
    habits.ts             # séries, jours de grâce, taux, reprise progressive
    xp.ts, badges.ts      # progression (XP dérivée des données)
    focus.ts              # minuteur par horodatages
    notifications.ts      # plan des rappels (heures silencieuses, plafond, fusion)
    stats.ts, aggregate.ts# agrégations jour/semaine/mois, bilan hebdo
  db/                     # SQLite : tables, migrations, outbox, hook useLive
  data/store.ts           # actions métier utilisées par les écrans (écrit aussi dans l'outbox)
  sync/                   # moteur de synchronisation (push outbox / pull delta)
  notifications/          # planification, heures silencieuses, plafond quotidien
  ui/                     # design system : tokens, thème, composants
  features/               # hooks et composants par fonctionnalité
supabase/
  migrations/             # SQL Postgres + RLS
  functions/coach/        # Edge Function IA
  tests/                  # tests RLS
docs/
```

## 3. Hors ligne et synchronisation

Principe : **l'appareil fait foi**. Toute lecture et toute écriture passent par SQLite ; l'app fonctionne entièrement sans réseau.

- **Identifiants** : UUID v7 générés sur l'appareil, ce qui permet de créer hors ligne sans collision.
- **Chaque table synchronisée** a `id`, `user_id`, `created_at`, `updated_at`, `deleted_at` (suppression logique, pour que les suppressions se propagent).
- **Outbox** : chaque écriture locale ajoute une ligne `{table, row_id, op, payload, client_ts}` dans `sync_outbox`, dans la même transaction.
- **Push** : à la reconnexion (NetInfo), au premier plan et toutes les 2 min si l'app est ouverte, l'outbox est envoyée par lots à Supabase (`upsert`). En cas de succès, les lignes sont retirées de l'outbox ; en cas d'échec, nouvelle tentative avec un délai exponentiel.
- **Pull** : `select * where updated_at > last_pulled_at` pour chaque table, `updated_at` étant fixé par un trigger serveur (horloge du serveur, pas celle du téléphone).
- **Mise en œuvre** (`src/sync/engine.ts`) : pull puis push. Le push envoie l'**état actuel** de chaque ligne présente dans l'outbox (pas l'historique), dans l'ordre des clés étrangères. Une ligne refusée définitivement par le serveur (contrainte, droits) est mise de côté et signalée dans le Profil, sans bloquer le reste. Une erreur réseau laisse l'outbox intacte.
- **Association appareil ↔ compte** : à la première connexion, un appareil vierge reprend les données du compte ; des données locales sont envoyées au compte ; un appareil déjà associé à un autre compte exige un choix explicite (effacer ou se déconnecter).
- **Déconnexion** : tentative d'envoi des modifications, avertissement s'il en reste, puis effacement des données de l'appareil.
- **Conflits** : une ligne modifiée localement et pas encore envoyée garde la version locale ; sinon la version du serveur s'applique. Exceptions sans conflit possible :
  - `habit_logs` : une ligne par (habitude, jour), fusion par valeur maximale ;
  - `focus_sessions` et `xp_events` : en ajout seul, jamais modifiés.
- **Indicateur visible** : le profil affiche « Synchronisé il y a X min » ou « N modifications en attente », sans faux statut.

## 4. Sécurité et confidentialité

- **Authentification** : Supabase Auth (e-mail + mot de passe, lien magique en option, Sign in with Apple / Google en Phase 7). Jetons stockés dans `expo-secure-store` (Keychain / Keystore), jamais dans AsyncStorage.
- **Sessions** : jeton d'accès court et rafraîchissement automatique ; déconnexion de tous les appareils depuis le profil.
- **Accès aux données** : RLS activée sur **toutes** les tables, avec la politique `user_id = auth.uid()`. La clé `anon` embarquée dans l'app ne permet de lire que ses propres lignes ; la clé `service_role` n'est jamais dans l'app.
- **Transport** : HTTPS/TLS uniquement.
- **Au repos** : chiffrement géré par Supabase côté serveur ; côté appareil, SQLite protégé par le chiffrement du système et, en option, un verrouillage biométrique de l'app (`expo-local-authentication`).
- **Export** : JSON complet et CSV par entité, généré localement et partagé via la feuille de partage du système.
- **Suppression du compte** : Edge Function `delete-account`, qui supprime l'utilisateur, ses lignes (cascade) et la base locale.
- **IA** : consentement explicite avant le premier appel ; seules des **statistiques agrégées** et les titres nécessaires sont envoyés, jamais l'e-mail. Désactivable à tout moment.
- **Aucun SDK d'analytics tiers** par défaut.

## 5. Notifications

- Planifiées localement et réalignées à chaque changement ou retour dans l'app (seules les différences sont replanifiées).
- **Rappels choisis** (événements, habitudes) : 14 jours à l'avance, toujours émis à l'heure demandée. iOS n'accepte que 64 notifications en attente : on garde les 58 plus proches.
- **Invitations automatiques** (préparation du matin, bilan du soir) : 48 h, heures silencieuses, plafond quotidien, fusion à moins de 15 min.
- **Boutons** : Commencer, +5, +15 au début ; Terminé, Prolonger, Replanifier à la fin (trois au plus sur Android). Ils ouvrent l'app, seule façon fiable de les traiter quand elle est fermée. Un horaire fixe n'est jamais déplacé.
- Types : début d'activité (X min avant), session focus, rappel d'habitude, préparation du matin, Daily Review du soir.

## 6. Ce que l'app ne prétend pas faire

- **Android (APK)** : `modules/lifeos-guard` observe l'application au premier plan (accès aux données d'utilisation) et affiche un écran de rappel par-dessus celles que l'utilisateur a choisies. Téléphone, SMS, réglages et écran d'accueil ne sont jamais limités. Le même module lit les annonces vocales app fermée. Règles et réglages restent sur l'appareil (`local_kv`).
- **Expo Go et iOS** : aucune application n'est bloquée et la voix ne parle que lorsque l'app est ouverte. Pendant le Deep Work, l'app masque sa propre navigation, coupe ses propres notifications et invite l'utilisateur à activer le mode Concentration du système (lien vers les réglages). Les API de blocage (Screen Time / Family Controls sur iOS, accès Usage sur Android) demandent des autorisations spéciales : elles sont envisageables plus tard, comme évolution facultative.
- Le minuteur focus en arrière-plan repose sur des horodatages (début, pauses) et non sur un minuteur qui tourne en continu : il reste juste même si le système suspend l'app.
