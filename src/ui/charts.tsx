import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { T } from './components';
import { space, useTheme } from './theme';

export interface Bar {
  key: string;
  label: string; // étiquette courte sous la barre
  value: number | null; // null = pas de données (barre absente, pas un zéro)
  detail?: string; // texte affiché à la sélection
  color?: string;
}

/** Histogramme interactif : toucher une barre affiche sa valeur exacte. */
export function BarChart({ bars, height = 140, format, max }: { bars: Bar[]; height?: number; format: (v: number) => string; max?: number }) {
  const { c } = useTheme();
  const [sel, setSel] = useState<string | null>(null);
  const top = max ?? Math.max(1, ...bars.map((b) => b.value ?? 0));
  const selected = bars.find((b) => b.key === sel);
  const showEvery = bars.length > 14 ? Math.ceil(bars.length / 7) : 1;
  return (
    <View style={{ gap: space.sm }}>
      <T size="sm" muted>
        {selected ? `${selected.detail ?? selected.label} : ${selected.value == null ? 'pas de données' : format(selected.value)}` : 'Touche une barre pour le détail'}
      </T>
      <View style={{ height, flexDirection: 'row', alignItems: 'flex-end', gap: bars.length > 14 ? 2 : 6 }}>
        {bars.map((b) => {
          const h = b.value == null ? 0 : Math.max(2, (b.value / top) * height);
          const isSel = b.key === sel;
          return (
            <Pressable
              key={b.key}
              onPress={() => setSel(isSel ? null : b.key)}
              accessibilityRole="button"
              accessibilityLabel={`${b.detail ?? b.label} : ${b.value == null ? 'pas de données' : format(b.value)}`}
              style={{ flex: 1, height, justifyContent: 'flex-end' }}>
              {b.value == null ? (
                <View style={{ height: 2, backgroundColor: c.border, borderRadius: 1 }} />
              ) : (
                <View style={{ height: h, backgroundColor: b.color ?? c.accent, opacity: sel && !isSel ? 0.35 : 1, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
              )}
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: bars.length > 14 ? 2 : 6 }}>
        {bars.map((b, i) => (
          <T key={b.key} size="xs" muted center style={{ flex: 1 }} numberOfLines={1}>
            {i % showEvery === 0 ? b.label : ''}
          </T>
        ))}
      </View>
    </View>
  );
}

/** Répartition horizontale (par catégorie). */
export function BreakdownBars({ items, format }: { items: { key: string; label: string; value: number; color: string }[]; format: (v: number) => string }) {
  const { c } = useTheme();
  const total = items.reduce((s, i) => s + i.value, 0);
  if (!total) return null;
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: c.surfaceMuted }}>
        {items.map((i) => (
          <View key={i.key} style={{ flex: i.value, backgroundColor: i.color }} />
        ))}
      </View>
      {items.map((i) => (
        <View key={i.key} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: i.color }} />
          <T size="sm" style={{ flex: 1 }}>
            {i.label}
          </T>
          <T size="sm" muted tabular>
            {format(i.value)} · {Math.round((i.value / total) * 100)} %
          </T>
        </View>
      ))}
    </View>
  );
}
