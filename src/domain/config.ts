// Constantes ajustables du moteur de discipline (voir docs/04-discipline-engine.md).

export const DAY_START_HOUR = 4; // une session à 0 h 30 compte dans la veille

export const PRIORITY_WEIGHT: Record<1 | 2 | 3 | 4, number> = { 1: 3, 2: 2, 3: 1.5, 4: 1 };
export const TOP3_MULTIPLIER = 2;

export const SCORE_WEIGHTS = {
  commitments: 40,
  habits: 30,
  adherence: 15,
  balance: 15,
} as const;

export const DISCIPLINED_DAY_THRESHOLD = 80;

export const ADHERENCE_ON_TIME_MIN = 15; // retard toléré à plein score
export const ADHERENCE_ZERO_MIN = 60; // retard à partir duquel le score tombe à 0

export const ROUTINE_MIN = 90; // préparation matin + soir
export const MEALS_MIN = 90;
export const OVERLOAD_RATIO = 0.85; // au-delà : avertissement de surcharge
export const BREAK_AFTER_MIN = 90; // suggérer une pause après 90 min productives
export const REPLAN_TRIGGER_MIN = 10; // dépassement qui déclenche la proposition

export const HABIT_GRACE_EVERY = 7; // 1 jour de grâce par tranche de 7 jours de série
export const RECOVERY_DAYS = 3;
export const RECOVERY_FACTOR = 0.5;

export const XP = {
  taskByPriority: { 1: 15, 2: 10, 3: 6, 4: 4 } as Record<1 | 2 | 3 | 4, number>,
  top3Bonus: 10,
  habit: 8,
  focusPer5Min: 1,
  focusDailyCapMin: 240,
  breakTaken: 2,
  breakDailyCap: 6,
  review: 15,
  morning: 10,
  disciplinedDay: 20,
  restRespected: 10,
  skillPractice: 5,
  skillDailyCap: 3,
  milestone: 15,
  goal: 100,
  project: 150,
} as const;

export const OCCURRENCE_HORIZON_DAYS = 60; // occurrences récurrentes créées à l'avance
export const POSTPONE_REVIEW_THRESHOLD = 3; // reports à partir desquels on propose de revoir l'organisation
export const FREE_SLOT_MIN = 10; // un trou plus court n'est pas compté comme du temps libre
