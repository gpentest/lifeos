import { router } from 'expo-router';
import { useState } from 'react';

import { AuthShell, EMAIL, FormMessage, passwordProblem } from '@/features/auth';
import { authErrorFr, supabase } from '@/sync/supabase';
import { Button, Field } from '@/ui/components';

export default function SignUp() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);

  const emailErr = touched && !EMAIL.test(email.trim()) ? 'Adresse e-mail invalide.' : null;
  const pwErr = touched && password ? passwordProblem(password) : null;
  const confirmErr = touched && confirm && confirm !== password ? 'Les mots de passe ne correspondent pas.' : null;
  const valid = EMAIL.test(email.trim()) && !passwordProblem(password) && confirm === password;

  const submit = async () => {
    setTouched(true);
    if (!supabase || !valid) return;
    setBusy(true);
    setError(null);
    const { data, error: e } = await supabase.auth.signUp({ email: email.trim().toLowerCase(), password });
    setBusy(false);
    if (e) return setError(authErrorFr(e.message));
    // Si la confirmation par e-mail est activée sur le projet, il n'y a pas encore de session.
    if (!data.session) setInfo('Compte créé. Ouvre le lien de confirmation reçu par e-mail, puis connecte-toi.');
  };

  return (
    <AuthShell title="Créer un compte" subtitle="Tes données restent privées : seul ton compte peut les lire.">
      <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" error={emailErr} onBlur={() => setTouched(true)} />
      <Field label="Mot de passe (8 caractères, lettres et chiffres)" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" error={pwErr} />
      <Field label="Confirmer le mot de passe" value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" error={confirmErr} />
      <FormMessage error={error} info={info} />
      {info ? (
        <Button label="Aller à la connexion" onPress={() => router.replace('/sign-in')} />
      ) : (
        <Button label="Créer mon compte" onPress={() => void submit()} loading={busy} disabled={touched && !valid} />
      )}
      <Button variant="ghost" label="J’ai déjà un compte" onPress={() => router.back()} />
    </AuthShell>
  );
}
