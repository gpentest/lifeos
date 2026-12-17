# 04 — Moteur de discipline, planification et progression

Toutes ces règles sont du TypeScript pur dans `src/domain/`, testé unitairement. Les constantes sont réunies dans `src/domain/config.ts` pour pouvoir être ajustées.

## 1. Score de discipline du jour (0–100)

Quatre composantes, chacune entre 0 et 1, **calculées uniquement si elles ont des données ce jour-là** :

| Composante | Poids | Calcul |
|---|---|---|
| **Engagements** (tâches) | 40 | Somme des poids des tâches faites divisée par la somme des poids des tâches prévues pour le jour. Poids selon la priorité : P1 = 3, P2 = 2, P3 = 1,5, P4 = 1. Un élément du top 3 compte double. Une tâche replanifiée consciemment *avant* son heure n'est pas comptée comme manquée. |
| **Habitudes** | 30 | Habitudes prévues ce jour et faites, divisées par les habitudes prévues (une habitude hebdomadaire compte au prorata de l'objectif de la semaine). |
| **Respect du plan** | 15 | Pour chaque bloc planifié et fait : 1 si commencé dans les 15 min de l'heure prévue, puis dégressif jusqu'à 0 à 60 min de retard. Moyenne pondérée par la durée. |
| **Équilibre** | 15 | Moyenne de : coucher à l'heure (si le suivi est activé), pauses prises pendant les sessions focus, journée non surchargée (temps planifié ≤ capacité). |

`score = Σ(poids × valeur) / Σ(poids des composantes présentes) × 100`

- Sans aucune composante : **pas de score** (affichage « — »).
- Le score n'est jamais un objectif à 100 % : 80 % et plus compte déjà comme une « journée disciplinée » pour les séries et les badges.

## 2. Capacité et non-surcharge

- **Capacité du jour** = (heure de coucher − heure de réveil) − 1 h 30 de routines − repas (1 h 30 par défaut) − marges.
- À chaque création ou déplacement d'un bloc, on vérifie :
  - **Conflit** : chevauchement de `[start, end + marge)` avec un autre bloc, ce qui donne un bandeau et une suggestion du prochain créneau libre ;
  - **Surcharge** : si le temps productif planifié dépasse 85 % de la capacité, un avertissement s'affiche, sans blocage.
- **Pauses automatiques** : après 90 min productives cumulées sans pause, l'app suggère une pause de 15 min.

## 3. Habitudes : séries et reprise progressive

- **Série** = périodes consécutives réussies. Un « jour de grâce » par tranche de 7 jours de série permet une absence sans casser la série.
- **Taux de réussite** sur 7, 30 et 90 jours.
- **Après un manque** : aucun message de reproche. Le lendemain, l'app propose : « Reprendre en douceur ? », c'est-à-dire réduire la cible de 50 % pendant 3 jours (ex. 10 min de lecture au lieu de 20), puis revenir automatiquement à la cible normale. Cette reprise est notée `recovery` et compte comme réussie.

## 4. Réorganisation de la journée

Déclenchée quand une tâche dépasse sa fin prévue de plus de 10 min, ou à la demande.

1. Prendre les blocs restants de la journée, non commencés et déplaçables (les blocs « fixes », comme un cours ou un rendez-vous, ne bougent pas).
2. Les décaler à partir de maintenant en gardant l'ordre et les marges.
3. Si tout ne tient plus avant l'heure de fin : retirer d'abord les tâches de plus faible priorité, en dehors du top 3, et les proposer pour demain dans le premier créneau libre, sans dépasser 85 % de la capacité de demain.
4. Afficher un **aperçu avant/après** : rien n'est modifié sans validation.

Algorithme glouton déterministe, sans IA, donc instantané et testable. Le coach IA peut proposer des options plus fines (§ `05-ai-coach.md`), toujours validées par l'utilisateur.

## 5. Progression d'un objectif

`progression = moyenne pondérée de (étapes faites / étapes) et de (tâches liées faites / tâches liées)`, avec un poids de 0,5 chacune si les deux existent, sinon 100 % sur la seule disponible. S'il n'y a ni étape ni tâche : progression manuelle (curseur), clairement marquée « estimation manuelle ».

## 6. XP et niveaux

L'XP récompense **la régularité, la qualité et le repos**, pas seulement les heures.

| Source | Points | Plafond / garde-fou |
|---|---|---|
| Tâche terminée | P1 = 15, P2 = 10, P3 = 6, P4 = 4 | Une seule fois par tâche |
| Élément du top 3 terminé | +10 bonus | — |
| Habitude faite (y compris en reprise) | 8 | — |
| Session focus terminée | 1 pt / 5 min | **Rendement décroissant** : au-delà de 4 h de focus dans la journée, 0 pt (on ne récompense pas l'épuisement) |
| Pause respectée pendant le focus | 2 | max 6 par jour |
| Daily Review complétée | 15 | 1 par jour |
| Préparation du matin | 10 | 1 par jour |
| Journée disciplinée (score ≥ 80) | 20 | — |
| Coucher à l'heure / jour de repos planifié et respecté | 10 | — |
| Pratique d'une compétence enregistrée | 5 | max 3 par jour |
| Étape d'objectif / objectif / projet terminé | 15 / 100 / 150 | — |

- **Niveau** : `XP requis pour atteindre le niveau n = round(100 × (n − 1)^1,6)`. On commence au niveau 1 avec 0 XP.
- Chaque attribution est une ligne `xp_events` unique `(source, ref_id, date)` : décocher une tâche retire l'XP (écriture compensatoire) et rien n'est compté deux fois.

## 7. Badges (calculés à partir des données, jamais attribués à la main)

| Code | Badge | Condition |
|---|---|---|
| `first_week` | Première semaine disciplinée | 5 journées disciplinées sur 7 jours glissants |
| `streak_10` | 10 jours de régularité | 10 jours consécutifs avec la Daily Review et au moins 1 engagement tenu |
| `focus_50h` | 50 heures de concentration | Σ focused_sec ≥ 180 000 |
| `reading_30` | 30 jours de lecture | 30 jours (pas forcément consécutifs) avec une habitude ou une tâche de la catégorie Lecture faite |
| `first_goal` | Premier objectif terminé | 1 objectif `done` |
| `project_done` | Projet terminé | 1 projet `done` |
| `rest_master` | Repos assumé | 4 semaines avec au moins 1 jour de repos planifié et respecté |
| `balanced_week` | Semaine équilibrée | Une semaine avec du sport ≥ 3 fois, la capacité jamais dépassée et la Review 6 jours sur 7 |

## 8. Bilan hebdomadaire automatique

Calculé chaque lundi à partir de la semaine écoulée : heures productives, heures d'apprentissage (Études + Dév. + Cyber + compétences), séances de sport, pourcentage des tâches P1 et top 3 terminées, habitudes suivies avec un taux d'au moins 70 %, et tendance par rapport à la semaine précédente.
- **Points forts** : les 2 métriques avec la meilleure progression ou au-dessus de leur cible.
- **À améliorer** : les 2 pires, chacune accompagnée d'une action concrète tirée d'une liste de règles (ex. respect du plan faible → « commence ta première tâche importante avant 9 h 30 »).

Version déterministe d'abord ; le coach IA peut en rédiger une version plus personnelle à partir des mêmes chiffres.
