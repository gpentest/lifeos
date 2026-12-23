# LIFEOS — Personal Discipline & Time Management

> « Ne pas simplement planifier sa journée, mais apprendre à respecter ses engagements et à construire une discipline durable. »

Application mobile (iOS / Android) qui sert de système personnel : planning, habitudes, objectifs, projets, compétences, concentration, bilan quotidien, statistiques et coach IA.

## Avancement

| Phase | Contenu | État |
|---|---|---|
| 1 | Architecture et conception UX/UI | ✅ Documentée (`docs/`, `supabase/migrations/`) |
| 2 | Interfaces mobiles (Expo SDK 58 + design system) | ✅ 5 onglets et tous les écrans, fonctionnels en local |
| 3 | Backend et base de données (Supabase) | ✅ Code prêt : comptes, connexion, mot de passe oublié, synchronisation hors ligne, suppression du compte. Reste à brancher un projet supabase.com (voir ci-dessous) |
| 4 | Fonctionnalités | ✅ Hors ligne : planning, conflits, réorganisation, habitudes, objectifs, projets, compétences, focus, Daily Review, statistiques, XP/badges, notifications locales |
| 5 | Coach IA (Edge Function + Claude) | Conçu (`docs/05-ai-coach.md`) |
| 6 | Tests complets et corrections | Stratégie définie (`docs/06-testing.md`) |
| 7 | Optimisation et publication (EAS Build) | — |

## LIFEOS V2 (en cours)

| Étape | Contenu | État |
|---|---|---|
| 1 | Schéma SQLite 2 (migration additive avec copie préalable), `supabase/migrations/0002_v2_events.sql` | Fait |
| 2 | Palette bleu nuit, onglets Accueil · Planning · Assistant · Discipline · Profil | Fait |
| 3 | Événements récurrents, saisie en français, rappels multiples, boutons dans les notifications, temps libre | Codé ; notifications à valider sur téléphone |
| 4 | Voix, sommeil, prières | Voix codée (Expo Go : app ouverte ; APK Android : app fermée), à valider sur téléphone. Sommeil et prières à faire |
| 5 | Contrôle des distractions (module Android) | Codé dans `modules/lifeos-guard`, à valider sur téléphone avec un APK. Absent d'Expo Go et d'iOS, l'app le signale |
| 6 à 8 | IA facultative, bilans et confidentialité, validation et APK | À faire |

**Si la synchronisation est utilisée** : exécuter `supabase/migrations/0002_v2_events.sql` dans le SQL Editor avant d'installer la V2. Sans elle, la synchronisation s'arrête avec une erreur ; les données restent sur l'appareil et partent dès que la migration est faite.

Fonctionnement des récurrences : une ligne `event_series` décrit la règle ; ses occurrences des 60 prochains jours sont de vraies lignes `tasks`, d'identifiant déterministe. Elles ne sont synchronisées qu'une fois modifiées.

## Lancer l'app

```bash
. ~/.nvm/nvm.sh        # Node.js installé via nvm
npm install
npx expo start         # puis scanner le QR code avec Expo Go (SDK 58) sur le téléphone
npm test               # tests de la logique métier
npm run typecheck && npx expo lint
```

## Brancher Supabase (Phase 3)

1. Créer un projet sur supabase.com.
2. **SQL Editor** : coller et exécuter `supabase/migrations/0001_init.sql`.
3. **Authentication → URL Configuration → Redirect URLs** : ajouter `exp://**` et `lifeos://**` (lien « mot de passe oublié »).
4. Copier `.env.example` en `.env` et y mettre l'URL et la clé `anon` (Project Settings → API). Jamais la clé `service_role`.
5. Suppression de compte : `npx supabase login` puis `npx supabase functions deploy delete-account --project-ref <ref>`.
6. Relancer : `npx expo start --tunnel --clear`.

## Documents de conception

1. [`docs/01-architecture.md`](docs/01-architecture.md) : stack, structure du code, fonctionnement hors ligne et synchronisation, sécurité
2. [`docs/02-data-model.md`](docs/02-data-model.md) : modèle de données (SQL complet dans `supabase/migrations/0001_init.sql`)
3. [`docs/03-ux-design.md`](docs/03-ux-design.md) : design system, navigation, écrans
4. [`docs/04-discipline-engine.md`](docs/04-discipline-engine.md) : formules du score de discipline, de l'XP, des niveaux et des badges
5. [`docs/05-ai-coach.md`](docs/05-ai-coach.md) : coach IA et garde-fous contre les statistiques inventées
6. [`docs/06-testing.md`](docs/06-testing.md) : stratégie de tests

## Règles du projet

- Aucun bouton fictif, aucune statistique inventée : chaque chiffre affiché est calculé à partir de données réelles. S'il n'y a pas de données, l'écran affiche « — » avec une explication, jamais un 0 trompeur.
- Les données locales font foi (offline-first) ; le serveur sert à la sauvegarde et à la synchronisation entre appareils.
- La logique métier (score, planification, conflits, XP) est écrite en TypeScript pur dans `src/domain/` et testée unitairement.
