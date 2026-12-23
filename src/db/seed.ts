import type { Category } from '@/domain/types';

// Les 10 catégories de la V1, créées au premier lancement (modifiables ensuite).
export const DEFAULT_CATEGORIES: Omit<Category, 'id'>[] = [
  { name: 'Études', color: '#3B82F6', icon: 'graduation-cap', kind: 'productive', position: 0 },
  { name: 'Travail', color: '#0EA5E9', icon: 'briefcase', kind: 'productive', position: 1 },
  { name: 'Développement informatique', color: '#8B5CF6', icon: 'code', kind: 'productive', position: 2 },
  { name: 'Cybersécurité', color: '#EF4444', icon: 'shield', kind: 'productive', position: 3 },
  { name: 'Projets personnels', color: '#F59E0B', icon: 'rocket', kind: 'productive', position: 4 },
  { name: 'Sport', color: '#22C55E', icon: 'dumbbell', kind: 'personal', position: 5 },
  { name: 'Lecture', color: '#EC4899', icon: 'book-open', kind: 'productive', position: 6 },
  { name: 'Vie personnelle', color: '#14B8A6', icon: 'heart', kind: 'personal', position: 7 },
  { name: 'Repos', color: '#94A3B8', icon: 'moon', kind: 'rest', position: 8 },
  { name: 'Administration', color: '#A16207', icon: 'file-text', kind: 'productive', position: 9 },
];

/** Catégories ajoutées en V2 (par migration pour les bases existantes). `suffix` : voir derivedCategoryId. */
export const V2_CATEGORIES: (Omit<Category, 'id'> & { suffix: string })[] = [
  { name: 'Prière', color: '#10B981', icon: 'hand-heart', kind: 'personal', position: 10, suffix: 'a001' },
  { name: 'Sommeil', color: '#6366F1', icon: 'bed', kind: 'rest', position: 11, suffix: 'a002' },
  { name: 'Rendez-vous', color: '#F43F5E', icon: 'calendar-check', kind: 'personal', position: 12, suffix: 'a003' },
  { name: 'Temps libre', color: '#38BDF8', icon: 'coffee', kind: 'rest', position: 13, suffix: 'a004' },
];

/**
 * Identifiant déduit d'une catégorie existante du compte : deux appareils du même compte
 * qui migrent chacun de leur côté créent la même ligne, sans doublon après synchronisation.
 */
export const derivedCategoryId = (anchorId: string, suffix: string) => anchorId.slice(0, -4) + suffix;

export const LEARNING_CATEGORY_NAMES = ['Études', 'Développement informatique', 'Cybersécurité'];
export const SUGGESTED_SKILLS = [
  'Linux', 'Réseaux', 'Cybersécurité', 'Pentest', 'Développement web', 'Programmation', 'IoT',
  'Systèmes embarqués', 'Technologies industrielles et OT', 'Cloud', 'Intelligence artificielle',
];
export const SUGGESTED_HABITS = [
  { title: 'Se réveiller à l’heure', unit: null, targetValue: null },
  { title: 'Lire', unit: 'min', targetValue: 20 },
  { title: 'Étudier', unit: 'min', targetValue: 120 },
  { title: 'Faire du sport', unit: null, targetValue: null },
  { title: 'Réviser ses cours', unit: null, targetValue: null },
  { title: 'Travailler sur un projet', unit: 'min', targetValue: 60 },
  { title: 'Limiter les réseaux sociaux', unit: null, targetValue: null },
  { title: 'Se coucher à une heure raisonnable', unit: null, targetValue: null },
];
