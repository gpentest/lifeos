import 'react-native-url-polyfill/auto';

import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';

import { chunkedStorage } from './secureStorage';

// Clé publique « anon » : elle est faite pour être embarquée dans l'app ; la sécurité repose sur la RLS.
const URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const ANON = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const isSupabaseConfigured = /^https:\/\/.+/.test(URL) && ANON.length > 20;

const storage =
  Platform.OS === 'web'
    ? undefined // le navigateur utilise localStorage par défaut
    : chunkedStorage({
        getItemAsync: (k) => SecureStore.getItemAsync(k),
        setItemAsync: (k, v) => SecureStore.setItemAsync(k, v),
        deleteItemAsync: (k) => SecureStore.deleteItemAsync(k),
      });

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(URL, ANON, {
      auth: { storage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
    })
  : null;

// Rafraîchissement du jeton seulement quand l'app est au premier plan (recommandation Supabase pour React Native)
if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void supabase.auth.startAutoRefresh();
    else void supabase.auth.stopAutoRefresh();
  });
}

interface AuthState {
  ready: boolean;
  session: Session | null;
}

export const useAuth = create<AuthState>(() => ({ ready: !supabase, session: null }));

let started = false;
export function startAuth(): void {
  if (!supabase || started) return;
  started = true;
  void supabase.auth.getSession().then(({ data }) => useAuth.setState({ ready: true, session: data.session }));
  supabase.auth.onAuthStateChange((_event, session) => useAuth.setState({ ready: true, session }));
}

/** Traduit les messages d'erreur courants de Supabase Auth. */
export function authErrorFr(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'E-mail ou mot de passe incorrect.';
  if (m.includes('email not confirmed')) return 'Confirme d’abord ton adresse e-mail (lien reçu par e-mail).';
  if (m.includes('user already registered')) return 'Un compte existe déjà avec cet e-mail.';
  if (m.includes('password should be at least')) return 'Mot de passe trop court.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Trop de tentatives. Réessaie dans quelques minutes.';
  if (m.includes('network') || m.includes('fetch')) return 'Pas de connexion au serveur. Vérifie ton réseau.';
  return message;
}
