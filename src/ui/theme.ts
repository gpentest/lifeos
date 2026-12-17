import { useColorScheme } from 'react-native';
import { create } from 'zustand';

export const palette = {
  light: {
    bg: '#FAFAFA',
    surface: '#FFFFFF',
    surfaceMuted: '#F2F2F5',
    border: '#E6E6EB',
    text: '#111114',
    textMuted: '#6B6B76',
    accent: '#5B5BD6',
    accentSoft: '#EBEBFB',
    onAccent: '#FFFFFF',
    success: '#16A34A',
    warning: '#D97706',
    danger: '#DC2626',
  },
  dark: {
    bg: '#0B0B0F',
    surface: '#16161D',
    surfaceMuted: '#1E1E27',
    border: '#2A2A35',
    text: '#F2F2F5',
    textMuted: '#9A9AA6',
    accent: '#7C7CF0',
    accentSoft: '#24243F',
    onAccent: '#FFFFFF',
    success: '#22C55E',
    warning: '#F59E0B',
    danger: '#EF4444',
  },
} as const;

export type Colors = { [K in keyof typeof palette.light]: string };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { card: 16, button: 12, pill: 999 } as const;
export const font = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 20,
  xl: 28,
  xxl: 40,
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
