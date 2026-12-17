import * as Haptics from 'expo-haptics';
import type { LucideIcon } from 'lucide-react-native';
import { Check } from 'lucide-react-native';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { font, radius, space, useTheme } from './theme';

// ---------- Texte ----------
type TProps = {
  children: ReactNode;
  size?: keyof typeof font;
  weight?: '400' | '500' | '600' | '700';
  muted?: boolean;
  color?: string;
  center?: boolean;
  numberOfLines?: number;
  style?: StyleProp<TextStyle>;
  tabular?: boolean;
};
export function T({ children, size = 'md', weight = '400', muted, color, center, numberOfLines, style, tabular }: TProps) {
  const { c } = useTheme();
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[
        {
          fontSize: font[size],
          fontWeight: weight,
          color: color ?? (muted ? c.textMuted : c.text),
          textAlign: center ? 'center' : undefined,
          fontVariant: tabular ? ['tabular-nums'] : undefined,
          letterSpacing: size === 'xl' || size === 'xxl' ? -0.5 : 0,
        },
        style,
      ]}>
      {children}
    </Text>
  );
}

// ---------- Écran ----------
export function Screen({ children, scroll = true, padded = true }: { children: ReactNode; scroll?: boolean; padded?: boolean }) {
  const { c } = useTheme();
  const inner = padded ? { padding: space.lg, gap: space.lg, paddingBottom: space.xxl * 3 } : undefined;
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.bg }}>
      {scroll ? (
        <ScrollView contentContainerStyle={inner} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, inner]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Header({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
      <View style={{ flex: 1 }}>
        {subtitle ? <T muted size="sm">{subtitle}</T> : null}
        <T size="xl" weight="700">
          {title}
        </T>
      </View>
      {right}
    </View>
  );
}

// ---------- Carte ----------
export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const { c } = useTheme();
  const base: ViewStyle = {
    backgroundColor: c.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    padding: space.lg,
    gap: space.md,
  };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [base, { opacity: pressed ? 0.85 : 1 }, style]}>
      {children}
    </Pressable>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <T size="sm" weight="600" muted style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>
        {children}
      </T>
      {right}
    </View>
  );
}

// ---------- Boutons ----------
type BtnProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  icon?: LucideIcon;
  disabled?: boolean;
  loading?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
};
export function Button({ label, onPress, variant = 'primary', icon: Icon, disabled, loading, small, style }: BtnProps) {
  const { c } = useTheme();
  const bg = { primary: c.accent, secondary: c.surfaceMuted, ghost: 'transparent', danger: c.danger }[variant];
  const fg = variant === 'primary' || variant === 'danger' ? c.onAccent : variant === 'ghost' ? c.accent : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        {
          backgroundColor: bg,
          borderRadius: radius.button,
          paddingVertical: small ? 8 : 13,
          paddingHorizontal: small ? 12 : 18,
          minHeight: 44,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.sm,
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
        style,
      ]}>
      {loading ? <ActivityIndicator color={fg} /> : Icon ? <Icon size={small ? 16 : 18} color={fg} strokeWidth={2} /> : null}
      <T size={small ? 'sm' : 'md'} weight="600" color={fg}>
        {label}
      </T>
    </Pressable>
  );
}

export function IconButton({ icon: Icon, onPress, label, color }: { icon: LucideIcon; onPress: () => void; label: string; color?: string }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: pressed ? c.surfaceMuted : 'transparent' })}>
      <Icon size={22} color={color ?? c.text} strokeWidth={1.75} />
    </Pressable>
  );
}

// ---------- Case à cocher ----------
export function CheckCircle({ checked, onToggle, color, label }: { checked: boolean; onToggle: () => void; color?: string; label: string }) {
  const { c } = useTheme();
  const col = color ?? c.accent;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      hitSlop={10}
      onPress={() => {
        void Haptics.impactAsync(checked ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium);
        onToggle();
      }}
      style={{
        width: 26,
        height: 26,
        borderRadius: 13,
        borderWidth: 2,
        borderColor: checked ? col : c.border,
        backgroundColor: checked ? col : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      {checked ? <Check size={16} color="#fff" strokeWidth={3} /> : null}
    </Pressable>
  );
}

// ---------- Puces / segments ----------
export function Chip({ label, selected, onPress, color }: { label: string; selected?: boolean; onPress?: () => void; color?: string }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        paddingVertical: 7,
        paddingHorizontal: 12,
        borderRadius: radius.pill,
        backgroundColor: selected ? (color ?? c.accent) : c.surfaceMuted,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
      }}>
      {color && !selected ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} /> : null}
      <T size="sm" weight="500" color={selected ? '#fff' : c.text}>
        {label}
      </T>
    </Pressable>
  );
}

export function Segmented<V extends string>({ options, value, onChange }: { options: { value: V; label: string }[]; value: V; onChange: (v: V) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: c.surfaceMuted, borderRadius: radius.button, padding: 3 }}>
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: sel }}
            onPress={() => onChange(o.value)}
            style={{ flex: 1, paddingVertical: 8, borderRadius: radius.button - 3, backgroundColor: sel ? c.surface : 'transparent', alignItems: 'center' }}>
            <T size="sm" weight={sel ? '600' : '500'} muted={!sel}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------- Progression ----------
export function ProgressRing({ value, size = 132, stroke = 12, color, children }: { value: number | null; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const { c } = useTheme();
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const v = value == null ? 0 : Math.max(0, Math.min(1, value));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.surfaceMuted} strokeWidth={stroke} fill="none" />
        {value != null ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color ?? c.accent}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${circ} ${circ}`}
            strokeDashoffset={circ * (1 - v)}
          />
        ) : null}
      </Svg>
      {children}
    </View>
  );
}

export function ProgressBar({ value, color, height = 6 }: { value: number | null; color?: string; height?: number }) {
  const { c } = useTheme();
  return (
    <View style={{ height, borderRadius: height, backgroundColor: c.surfaceMuted, overflow: 'hidden' }}>
      {value != null ? <View style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`, height, backgroundColor: color ?? c.accent, borderRadius: height }} /> : null}
    </View>
  );
}

// ---------- Formulaires ----------
export function Field({ label, error, ...props }: TextInputProps & { label: string; error?: string | null }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <T size="sm" weight="500" muted>
        {label}
      </T>
      <TextInput
        placeholderTextColor={c.textMuted}
        accessibilityLabel={label}
        {...props}
        style={[
          {
            backgroundColor: c.surfaceMuted,
            borderRadius: radius.button,
            paddingHorizontal: space.md,
            paddingVertical: Platform.OS === 'ios' ? 12 : 8,
            fontSize: font.md,
            color: c.text,
            borderWidth: 1,
            borderColor: error ? c.danger : 'transparent',
            minHeight: props.multiline ? 80 : 44,
            textAlignVertical: props.multiline ? 'top' : 'center',
          },
          props.style,
        ]}
      />
      {error ? (
        <T size="xs" color={c.danger}>
          {error}
        </T>
      ) : null}
    </View>
  );
}

export function Row({ children, gap = space.md, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Divider() {
  const { c } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border }} />;
}

export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: space.xl, gap: space.sm }}>
      <T weight="600" center>
        {title}
      </T>
      {text ? (
        <T muted size="sm" center>
          {text}
        </T>
      ) : null}
      {action}
    </View>
  );
}

// ---------- Feuille modale ----------
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const { c } = useTheme();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : undefined} onRequestClose={onClose} transparent={Platform.OS === 'android'}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: Platform.OS === 'android' ? '#0008' : undefined }}>
        <View style={{ flex: 1, marginTop: Platform.OS === 'android' ? 48 : 0, backgroundColor: c.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: space.lg, paddingBottom: space.sm }}>
            <T size="lg" weight="700">
              {title}
            </T>
            <Pressable accessibilityRole="button" accessibilityLabel="Fermer" onPress={onClose} hitSlop={10}>
              <T weight="600" color={c.accent}>
                Fermer
              </T>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <T size="xs" muted>
        {label}
      </T>
      <T size="lg" weight="700" tabular>
        {value}
      </T>
      {hint ? (
        <T size="xs" muted>
          {hint}
        </T>
      ) : null}
    </View>
  );
}

/** Valeur absente : on affiche un tiret, jamais un faux zéro. */
export const dash = (v: number | null | undefined, fmt: (n: number) => string = (n) => String(n)) => (v == null ? '—' : fmt(v));
export const pct = (v: number | null | undefined) => dash(v, (n) => `${Math.round(n * 100)} %`);
