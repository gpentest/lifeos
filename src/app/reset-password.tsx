import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { AuthShell, FormMessage, passwordProblem, tokensFromUrl } from '@/features/auth';
import { authErrorFr, supabase, useAuth } from '@/sync/supabase';
import { Button, Field } from '@/ui/components';

export default function ResetPassword() {
  const url = Linking.useLinkingURL();
  const session = useAuth((s) => s.session);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const tokens = tokensFromUrl(url);
    if (supabase && tokens) {
      void supabase.auth.setSession(tokens).then(({ error: e }) => e && setError('Lien expiré ou déjà utilisé. Redemande un e-mail.'));
    }
  }, [url]);

  const problem = passwordProblem(password);
  const valid = !problem && confirm === password;

  const submit = async () => {
    if (!supabase || !valid) return;
    setBusy(true);
    const { error: e } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (e) setError(authErrorFr(e.message));
    else setDone(true);
  };

  if (!session && !error) {
    return (
      <AuthShell title="Nouveau mot de passe" subtitle="Ouvre le lien reçu par e-mail depuis ce téléphone pour continuer.">
        <Button variant="ghost" label="Retour" onPress={() => router.replace('/')} />
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Nouveau mot de passe">
      {done ? (
        <>
          <FormMessage info="Mot de passe modifié." />
          <Button label="Continuer" onPress={() => router.replace('/')} />
        </>
      ) : (
        <>
          <Field label="Nouveau mot de passe" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" error={password ? problem : null} />
          <Field label="Confirmer" value={confirm} onChangeText={setConfirm} secureTextEntry error={confirm && confirm !== password ? 'Les mots de passe ne correspondent pas.' : null} />
          <FormMessage error={error} />
          <Button label="Enregistrer" onPress={() => void submit()} disabled={!valid || !session} loading={busy} />
        </>
      )}
    </AuthShell>
  );
}
