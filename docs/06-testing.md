# 06 — Stratégie de tests

| Niveau | Outil | Ce qui est couvert |
|---|---|---|
| Domaine (unitaire) | Jest | Score de discipline (avec cas sans données), conflits horaires, marges, réorganisation, capacité, séries et jours de grâce, reprise progressive, récurrence, XP (plafonds, rendement décroissant, aucun double comptage), niveaux, badges, progression des objectifs, agrégats de statistiques, bilan hebdo, heures silencieuses et plafond de notifications, changements de fuseau et passage à l'heure d'été |
| Données locales | Jest + SQLite en mémoire | Repositories CRUD, suppression logique, écriture dans l'outbox dans la même transaction |
| Synchronisation | Jest + faux Supabase | Push/pull, reprise après échec, conflit dernière écriture gagnante, fusion des `habit_logs`, propagation des suppressions, deux appareils simulés |
| Sécurité serveur | Tests SQL (pgTAP / script) sur Supabase local | Un utilisateur A ne peut ni lire, ni modifier, ni insérer pour B sur **chaque** table |
| Composants | React Native Testing Library | Formulaires (validation), cochage d'une tâche, minuteur focus (fausse horloge), états vides et états d'erreur |
| Bout en bout | Maestro (émulateur Android / simulateur iOS) | Inscription → création d'une tâche → planification → focus → Daily Review → statistiques ; mode avion puis resynchronisation |
| Coach IA | Tests de l'Edge Function avec appel Claude simulé | Rejet des observations qui citent des faits inexistants, consentement obligatoire, limite de débit |
| Responsive | Maestro sur petit écran (iPhone SE) et grand écran (tablette) + police dynamique maximale | — |

Critère de fin de phase : tous les tests passent en CI (GitHub Actions), et chaque fonctionnalité du cahier des charges a au moins un test qui la couvre (matrice de traçabilité dans `docs/traceability.md`, créée en Phase 6).
