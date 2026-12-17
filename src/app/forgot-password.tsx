import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useState } from 'react';

import { AuthShell, EMAIL, FormMessage } from '@/features/auth';
import { authErrorFr, supabase } from '@/sync/supabase';
import { Button, Field } from '@/ui/components';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const valid = EMAIL.test(email.trim());

  const submit = async () => {
    if (!supabase || !valid) return;
    setBusy(true);
    setError(null);
    // Le lien de l'e-mail rouvre l'app sur l'écran « nouveau mot de passe »
    const { error: e } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: Linking.createURL('reset-password') });
    setBusy(false);
    if (e) setError(authErrorFr(e.message));
    else setInfo('Si un compte existe pour cette adresse, un e-mail de réinitialisation vient d’être envoyé. Ouvre le lien depuis ce téléphone.');
  };

  return (
    <AuthShell title="Mot de passe oublié" subtitle="Reçois un lien pour choisir un nouveau mot de passe.">
      <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <FormMessage error={error} info={info} />
      <Button label="Envoyer le lien" onPress={() => void submit()} disabled={!valid} loading={busy} />
      <Button variant="ghost" label="Retour" onPress={() => router.back()} />
    </AuthShell>
  );
}
