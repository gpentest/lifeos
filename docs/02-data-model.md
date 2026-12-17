# 02 — Modèle de données

SQL complet et exécutable : `supabase/migrations/0001_init.sql`. Le schéma local (Drizzle/SQLite) en est le miroir, avec en plus `sync_outbox` et `sync_state`.

## Colonnes communes à chaque table synchronisée
`id uuid` (généré sur l'appareil) · `user_id uuid` → `auth.users` · `created_at` · `updated_at` (trigger serveur) · `deleted_at` (suppression logique)

## Entités

| Table | Rôle | Champs clés |
|---|---|---|
| `profiles` | profil et préférences | display_name, timezone, wake_time, sleep_time, quiet_start/end, max_notifs_per_day, default_buffer_min, ai_consent, theme |
| `categories` | 10 catégories par défaut + catégories personnalisées | name, color, icon, kind (`productive` / `rest` / `personal`) |
| `tasks` | tâches **et** blocs du calendrier (une tâche planifiée = un bloc) | title, category_id, priority 1–4, estimated_min, planned_start/end, actual_min, status (`todo` / `in_progress` / `done` / `skipped`), is_top3_date, goal_id, project_id, skill_id, recurrence |
| `habits` | habitudes | title, frequency (`daily` / `weekly`), target_per_period, unit, target_value, reminder_time, active |
| `habit_logs` | une ligne par habitude et par jour | habit_id, date, value, done |
| `goals` | objectifs | horizon (`short` / `medium` / `long`), scope (`day` / `week` / `month` / `skill` / `project` / `certification` / `career` / `business` / `personal` / `financial` / `academic`), title, description, deadline, priority, status |
| `goal_milestones` | étapes intermédiaires | goal_id, title, position, done_at |
| `projects` | projets | name, description, start_date, deadline, priority, status, notes |
| `project_resources` | ressources (liens, notes) | project_id, title, url, note |
| `skills` | Learning Tracker | name, current_level 0–10, target_level 0–10, next_steps |
| `skill_logs` | exercices et temps de pratique | skill_id, minutes, exercise, date |
| `focus_sessions` | sessions focus / deep work (ajout seul) | task_id, mode (`pomodoro` / `deep_work` / `stopwatch`), planned_min, started_at, ended_at, focused_sec, pauses_count, goal_text, completed |
| `daily_reviews` | bilan du soir + préparation du matin | date, accomplished, not_done_why, improve_tomorrow, energy 1–5, morning_done_at, evening_done_at |
| `user_badges` | badges obtenus | badge_code, earned_at |
| `coach_messages` | historique du coach | role, content, kind (`chat` / `daily` / `weekly` / `replan`) |

## Points de conception

- **L'XP n'est pas stockée** : elle est recalculée à partir des données (`src/domain/xp.ts`). Décocher une tâche retire donc son XP, et rien n'est compté deux fois.
- **La progression d'un objectif n'est jamais stockée** : elle est calculée à partir des étapes terminées et des tâches liées terminées (`04-discipline-engine.md`). Elle ne peut donc pas diverger des données.
- **Le temps passé par catégorie** = `actual_min` des tâches terminées + `focused_sec` des sessions focus rattachées, sans double comptage : une session focus liée à une tâche alimente `actual_min` de cette tâche.
- **Les heures sont stockées en UTC** (`timestamptz`) et les dates de journée (`date`) dans le fuseau du profil ; une « journée » commence à l'heure de réveil réglée, pour qu'une session à 0 h 30 compte dans la soirée précédente.
- **Index** : `(user_id, updated_at)` sur chaque table pour la synchronisation, `(user_id, planned_start)` sur les tâches, unicité `(habit_id, date)` sur les journaux d'habitudes.
