import { router } from 'expo-router';
import { useState } from 'react';

import { setLocal } from '@/db/db';
import { AuthShell, EMAIL, FormMessage } from '@/features/auth';
import { authErrorFr, supabase } from '@/sync/supabase';
import { Button, Field } from '@/ui/components';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const valid = EMAIL.test(email.trim()) && password.length > 0;

  const submit = async () => {
    if (!supabase || !valid) return;
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    setBusy(false);
    if (e) setError(authErrorFr(e.message));
    // en cas de succès, la session change et la navigation bascule automatiquement vers l'app
  };

  return (
    <AuthShell title="Connexion" subtitle="Retrouve ton planning, tes habitudes et tes objectifs sur tous tes appareils.">
      <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
      <Field label="Mot de passe" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={() => void submit()} />
      <FormMessage error={error} />
      <Button label="Se connecter" onPress={() => void submit()} disabled={!valid} loading={busy} />
      <Button variant="ghost" label="Mot de passe oublié ?" onPress={() => router.push('/forgot-password')} />
      <Button variant="secondary" label="Créer un compte" onPress={() => router.push('/sign-up')} />
      <Button variant="ghost" label="Continuer sans compte (données sur cet appareil uniquement)" onPress={() => void setLocal('offlineMode', '1')} />
    </AuthShell>
  );
}
