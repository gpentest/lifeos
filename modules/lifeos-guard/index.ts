import { requireOptionalNativeModule } from 'expo';

export interface GuardStatus {
  usageAccess: boolean;
  overlay: boolean;
  exactAlarms: boolean;
  lastError: string | null;
}

export interface InstalledApp {
  packageName: string;
  label: string;
  icon: string; // file://… ou vide
}

export interface LifeosGuard {
  getStatus(): Promise<GuardStatus>;
  clearLastError(): Promise<void>;
  openSettings(which: 'usageAccess' | 'overlay' | 'exactAlarms'): Promise<void>;
  getInstalledApps(): Promise<InstalledApp[]>;
  /** Millisecondes au premier plan depuis minuit, par application. */
  getUsageToday(): Promise<Record<string, number>>;
  setVoice(json: string): Promise<void>;
  setGuard(json: string): Promise<void>;
}

/** `null` dans Expo Go, sur iOS et sur le web : l'interface doit alors dire que la fonction n'est pas disponible. */
export const guard = requireOptionalNativeModule<LifeosGuard>('LifeosGuard');
