import { useColorScheme } from 'react-native';
import { create } from 'zustand';

// Encre bleu nuit et une seule couleur d'action. Le reste de la couleur vient des données :
// catégories, vert (atteint), orange (à surveiller), rouge (restriction), violet (assistant).
export const palette = {
  light: {
    bg: '#F3F5F9',
    surface: '#FFFFFF',
    surfaceMuted: '#E6EAF2',
    border: '#D3DAE6',
    text: '#0F1729',
    textMuted: '#566077',
    accent: '#1F54D6',
    accentSoft: '#DFE8FC',
    onAccent: '#FFFFFF',
    assistant: '#6A45C9',
    assistantSoft: '#ECE6FA',
    success: '#13784A',
    warning: '#A9540A',
    danger: '#C4302B',
  },
  dark: {
    bg: '#0A0F1C',
    surface: '#131A2A',
    surfaceMuted: '#1E273A',
    border: '#2C374F',
    text: '#F1F4FA',
    textMuted: '#98A4BD',
    accent: '#6293FF',
    accentSoft: '#1A2747',
    onAccent: '#0A0F1C',
    assistant: '#B7A0F5',
    assistantSoft: '#262145',
    success: '#5CC993',
    warning: '#F0A35B',
    danger: '#F28079',
  },
} as const;

export type Colors = { [K in keyof typeof palette.light]: string };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { card: 16, button: 12, pill: 999 } as const;
export const font = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 19,
  xl: 30,
  xxl: 44,
} as const;

/** Une famille par graisse : Android ne sait pas choisir une graisse dans une police chargée au démarrage. */
export const family = {
  '400': 'Figtree_400Regular',
  '500': 'Figtree_500Medium',
  '600': 'Figtree_600SemiBold',
  '700': 'Figtree_700Bold',
} as const;

type ThemePref = 'system' | 'light' | 'dark';
export const useThemePref = create<{ pref: ThemePref; setPref: (p: ThemePref) => void }>((set) => ({
  pref: 'system',
  setPref: (pref) => set({ pref }),
}));

export function useTheme(): { c: Colors; dark: boolean } {
  const system = useColorScheme();
  const pref = useThemePref((s) => s.pref);
  const dark = pref === 'system' ? system === 'dark' : pref === 'dark';
  return { c: dark ? palette.dark : palette.light, dark };
}
