import { Tabs } from 'expo-router/js-tabs';
import { CalendarDays, House, ShieldCheck, Sparkles, User } from 'lucide-react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { family, useTheme } from '@/ui/theme';

export default function TabLayout() {
  const { c } = useTheme();
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.textMuted,
        tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.border, height: 60 + bottom, paddingTop: 4 },
        tabBarLabelStyle: { fontSize: 11, lineHeight: 16, fontFamily: family['600'] },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Accueil', tabBarIcon: ({ color, size }) => <House color={color} size={size} strokeWidth={1.75} /> }} />
      <Tabs.Screen name="planning" options={{ title: 'Planning', tabBarIcon: ({ color, size }) => <CalendarDays color={color} size={size} strokeWidth={1.75} /> }} />
      <Tabs.Screen
        name="assistant"
        options={{ title: 'Assistant', tabBarActiveTintColor: c.assistant, tabBarIcon: ({ color, size }) => <Sparkles color={color} size={size} strokeWidth={1.75} /> }}
      />
      <Tabs.Screen name="discipline" options={{ title: 'Discipline', tabBarIcon: ({ color, size }) => <ShieldCheck color={color} size={size} strokeWidth={1.75} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profil', tabBarIcon: ({ color, size }) => <User color={color} size={size} strokeWidth={1.75} /> }} />
    </Tabs>
  );
}
