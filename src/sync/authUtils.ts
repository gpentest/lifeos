// Règles et utilitaires d'authentification, sans dépendance React (testables).

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD = 8;

/** Mot de passe : 8 caractères minimum, avec au moins une lettre et un chiffre. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < MIN_PASSWORD) return `Au moins ${MIN_PASSWORD} caractères.`;
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Au moins une lettre et un chiffre.';
  return null;
}

/** Extrait les jetons du fragment `#access_token=…&refresh_token=…` du lien de réinitialisation. */
export function tokensFromUrl(url: string | null): { access_token: string; refresh_token: string } | null {
  if (!url) return null;
  const hash = url.split('#')[1];
  if (!hash) return null;
  const p = new URLSearchParams(hash);
  const access_token = p.get('access_token');
  const refresh_token = p.get('refresh_token');
  return access_token && refresh_token ? { access_token, refresh_token } : null;
}
