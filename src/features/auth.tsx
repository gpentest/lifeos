import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { T } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

export { EMAIL, MIN_PASSWORD, passwordProblem, tokensFromUrl } from '@/sync/authUtils';

export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const { c } = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, flexGrow: 1, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
          <View style={{ gap: space.xs, marginBottom: space.md }}>
            <T size="xs" weight="700" color={c.accent} style={{ letterSpacing: 2 }}>
              LIFEOS
            </T>
            <T size="xl" weight="700">
              {title}
            </T>
            {subtitle ? <T muted>{subtitle}</T> : null}
          </View>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function FormMessage({ error, info }: { error?: string | null; info?: string | null }) {
  const { c } = useTheme();
  if (!error && !info) return null;
  return (
    <View style={{ padding: space.md, borderRadius: 12, backgroundColor: error ? c.danger + '1A' : c.accentSoft }}>
      <T size="sm" color={error ? c.danger : c.text}>
        {error ?? info}
      </T>
    </View>
  );
}
