import { Tabs } from 'expo-router/js-tabs';
import { CalendarDays, ChartColumn, House, Target, User } from 'lucide-react-native';

import { useTheme } from '@/ui/theme';

export default function TabLayout() {
  const { c } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.textMuted,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '500' },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Accueil', tabBarIcon: ({ color, size }) => <House color={color} size={size} strokeWidth={1.75} /> }} />
      <Tabs.Screen name="planning" options={{ title: 'Planning', tabBarIcon: ({ color, size }) => <CalendarDays color={color} size={size} strokeWidth={1.75} /> }} />
      <Tabs.Screen name="goals" options={{ title: 'Objectifs', tabBarIcon: ({ color, size }) => <Target color={color} size={size} strokeWidth={1.75} /> }} />
      <Tabs.Screen name="stats" options={{ title: 'Statistiques', tabBarIcon: ({ color, size }) => <ChartColumn color={color} size={size} strokeWidth={1.75} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profil', tabBarIcon: ({ color, size }) => <User color={color} size={size} strokeWidth={1.75} /> }} />
    </Tabs>
  );
}
