import * as Haptics from 'expo-haptics';
import type { LucideIcon } from 'lucide-react-native';
import { Check, ChevronRight, Plus } from 'lucide-react-native';
import { Children, useEffect, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, { ReduceMotion, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { family, font, radius, space, useTheme } from './theme';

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
          fontFamily: family[weight],
          lineHeight: Math.round(font[size] * (size === 'xl' || size === 'xxl' ? 1.15 : 1.4)),
          color: color ?? (muted ? c.textMuted : c.text),
          textAlign: center ? 'center' : undefined,
          fontVariant: tabular ? ['tabular-nums'] : undefined,
          letterSpacing: size === 'xl' || size === 'xxl' ? -0.6 : 0,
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
    borderWidth: 1,
    borderColor: 'transparent', // une couleur de bord signale un état, jamais une décoration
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
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: space.md, marginBottom: -space.xs }}>
      <T weight="600" size="lg" style={{ flexShrink: 1 }}>
        {children}
      </T>
      {right}
    </View>
  );
}

/** Lien discret à droite d'un titre de section. */
export function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" hitSlop={12} onPress={onPress}>
      <T size="sm" weight="600" color={c.accent}>
        {label}
      </T>
    </Pressable>
  );
}

/** Groupe de lignes séparées par un filet, dans une seule surface. */
export function List({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  const rows = Children.toArray(children);
  return (
    <View style={{ backgroundColor: c.surface, borderRadius: radius.card, overflow: 'hidden' }}>
      {rows.map((row, i) => (
        <View key={i} style={i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border } : undefined}>
          {row}
        </View>
      ))}
    </View>
  );
}

/** Choix unique dans une liste, avec une action facultative à droite. */
export function RadioRow({ title, subtitle, selected, onSelect, right }: { title: string; subtitle?: string; selected: boolean; onSelect: () => void; right?: ReactNode }) {
  const { c } = useTheme();
  return (
    <Row gap={0} style={{ paddingRight: space.sm }}>
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={title}
        onPress={onSelect}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingLeft: space.lg, paddingVertical: space.sm }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: selected ? 7 : 2, borderColor: selected ? c.accent : c.border }} />
        <View style={{ flex: 1 }}>
          <T weight={selected ? '600' : '500'}>{title}</T>
          {subtitle ? (
            <T size="sm" muted>
              {subtitle}
            </T>
          ) : null}
        </View>
      </Pressable>
      {right}
    </Row>
  );
}

/** Ligne qui ouvre un écran. */
export function ListRow({ icon: Icon, title, subtitle, value, tone, onPress }: { icon?: LucideIcon; title: string; subtitle?: string; value?: string; tone?: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: pressed ? c.surfaceMuted : 'transparent' })}>
      {Icon ? <Icon size={21} color={tone ?? c.textMuted} strokeWidth={1.75} /> : null}
      <View style={{ flex: 1 }}>
        <T weight="500">{title}</T>
        {subtitle ? (
          <T size="sm" muted>
            {subtitle}
          </T>
        ) : null}
      </View>
      {value ? (
        <T size="sm" muted tabular>
          {value}
        </T>
      ) : null}
      <ChevronRight size={18} color={c.textMuted} strokeWidth={1.75} />
    </Pressable>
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
  const bg = { primary: c.accent, secondary: c.surfaceMuted, ghost: 'transparent', danger: c.danger + '1F' }[variant];
  const fg = variant === 'primary' ? c.onAccent : variant === 'danger' ? c.danger : variant === 'ghost' ? c.accent : c.text;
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
          paddingVertical: small ? 8 : 12,
          paddingHorizontal: small ? 12 : 18,
          minHeight: small ? 44 : 50,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.sm,
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
        style,
      ]}>
      {loading ? <ActivityIndicator color={fg} /> : Icon ? <Icon size={small ? 16 : 18} color={fg} strokeWidth={2} /> : null}
      <T size={small ? 'sm' : 'md'} weight="600" color={fg} center style={{ flexShrink: 1 }}>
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

/** Ajout rapide, à droite d'un en-tête. */
export function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: radius.button, backgroundColor: c.surfaceMuted, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}>
      <Plus color={c.text} size={22} strokeWidth={2} />
    </Pressable>
  );
}

export function Fab({ label, onPress }: { label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ position: 'absolute', right: 20, bottom: 20, width: 56, height: 56, borderRadius: 18, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1, elevation: 4, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } })}>
      <Plus color={c.onAccent} size={26} />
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
      {checked ? <Check size={16} color={c.bg} strokeWidth={3} /> : null}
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
        minHeight: 38,
        paddingVertical: 7,
        paddingHorizontal: 14,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: selected ? (color ?? c.accent) : 'transparent',
        backgroundColor: selected ? (color ? color + '2E' : c.accent) : c.surfaceMuted,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
      }}>
      {color ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} /> : null}
      <T size="sm" weight="500" color={selected && !color ? c.onAccent : c.text}>
        {label}
      </T>
    </Pressable>
  );
}

export function Segmented<V extends string>({ options, value, onChange }: { options: { value: V; label: string }[]; value: V; onChange: (v: V) => void }) {
  const { c, dark } = useTheme();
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
            style={{ flex: 1, paddingVertical: 8, borderRadius: radius.button - 3, backgroundColor: sel ? (dark ? c.bg : c.surface) : 'transparent', alignItems: 'center' }}>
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
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
export function ProgressRing({ value, size = 132, stroke = 12, color, children }: { value: number | null; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const { c } = useTheme();
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const v = value == null ? 0 : Math.max(0, Math.min(1, value));
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(withTiming(v, { duration: 600, reduceMotion: ReduceMotion.System }));
  }, [v, progress]);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: circ * (1 - progress.get()) }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.surfaceMuted} strokeWidth={stroke} fill="none" />
        {value != null ? (
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color ?? c.accent}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${circ} ${circ}`}
            animatedProps={animatedProps}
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
            fontFamily: family['400'],
            color: c.text,
            borderWidth: 1,
            borderColor: error ? c.danger : 'transparent',
            minHeight: props.multiline ? 88 : 48,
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

export function AppSwitch({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const { c } = useTheme();
  return (
    <Switch
      accessibilityLabel={label}
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      trackColor={{ true: c.accent, false: c.border }}
      thumbColor={value ? c.onAccent : '#FFFFFF'}
      ios_backgroundColor={c.border}
      {...(Platform.OS === 'web' ? { activeThumbColor: c.onAccent } : null)}
    />
  );
}

export function Toggle({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <Row style={{ justifyContent: 'space-between', opacity: disabled ? 0.5 : 1 }}>
      <View style={{ flex: 1 }}>
        <T>{label}</T>
        {hint ? (
          <T size="xs" muted>
            {hint}
          </T>
        ) : null}
      </View>
      <AppSwitch label={label} value={value} onChange={onChange} disabled={disabled} />
    </Row>
  );
}

export function Choices<V extends string | number>({ options, value, onChange }: { options: readonly { value: V; label: string }[]; value: V; onChange: (v: V) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {options.map((o) => (
        <Chip key={String(o.value)} label={o.label} selected={o.value === value} onPress={() => onChange(o.value)} />
      ))}
    </View>
  );
}

export function Divider() {
  const { c } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border }} />;
}

export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: 'flex-start', paddingVertical: space.xs, gap: space.xs }}>
      <T weight="600">
        {title}
      </T>
      {text ? (
        <T muted size="sm">
          {text}
        </T>
      ) : null}
      {action ? <View style={{ marginTop: space.sm }}>{action}</View> : null}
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
