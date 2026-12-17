# LIFEOS — Personal Discipline & Time Management

> « Ne pas simplement planifier sa journée, mais apprendre à respecter ses engagements et à construire une discipline durable. »

Application mobile (iOS / Android) qui sert de système personnel : planning, habitudes, objectifs, projets, compétences, concentration, bilan quotidien, statistiques et coach IA.

## Avancement

| Phase | Contenu | État |
|---|---|---|
| 1 | Architecture et conception UX/UI | ✅ Documentée (`docs/`, `supabase/migrations/`) |
| 2 | Interfaces mobiles (Expo + design system) | ⏳ Bloquée : Node.js absent de la machine |
| 3 | Backend et base de données (Supabase) | Schéma SQL écrit, projet Supabase à créer |
| 4 | Fonctionnalités (planning, habitudes, focus, review…) | — |
| 5 | Coach IA (Edge Function + Claude) | Conçu (`docs/05-ai-coach.md`) |
| 6 | Tests complets et corrections | Stratégie définie (`docs/06-testing.md`) |
| 7 | Optimisation et publication (EAS Build) | — |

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
