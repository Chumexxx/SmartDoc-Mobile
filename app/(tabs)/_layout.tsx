import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, type ColorValue } from 'react-native';
import { useAuth } from '../../src/auth/AuthContext';
import { colors, font } from '../../src/ui';

type Role = 'PATIENT' | 'DOCTOR' | 'HOSPITAL' | 'ADMIN' | 'SUPER_ADMIN';
const icon = (glyph: string) => function TabIcon({ color }: { color: ColorValue }) {
  return <Text style={{ fontSize: 20, color }}>{glyph}</Text>;
};

/** One tab bar; each role sees only its own tabs (the rest get href: null). */
export default function TabsLayout() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const role = (user?.role ?? 'PATIENT') as Role;
  const show = (roles: Role[]) => (roles.includes(role) ? undefined : null);
  const hospital: Role[] = ['HOSPITAL'];
  // Hospital managers (membership ADMIN) also get the Team tab.
  const isManager = role === 'HOSPITAL' && !!user?.memberships.some((m) => m.role === 'ADMIN');
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.ink, tabBarInactiveTintColor: '#a3a3a3', tabBarLabelStyle: { fontFamily: font.regular, fontSize: 11 } }}>
      <Tabs.Screen name="home" options={{ title: role === 'DOCTOR' ? 'Queue' : t('nav.home'), tabBarIcon: icon('⌂') }} />
      <Tabs.Screen name="consultations" options={{ title: role === 'DOCTOR' ? 'My cases' : t('nav.consultations'), tabBarIcon: icon('✦'), href: show(['PATIENT', 'DOCTOR']) }} />
      <Tabs.Screen name="appointments" options={{ title: role === 'DOCTOR' ? 'Schedule' : t('nav.appointments'), tabBarIcon: icon('▦'), href: show(['PATIENT', 'DOCTOR']) }} />
      <Tabs.Screen name="prescriptions" options={{ title: t('nav.prescriptions'), tabBarIcon: icon('℞'), href: show(['PATIENT', 'DOCTOR']) }} />
      <Tabs.Screen name="cases" options={{ title: 'Cases', tabBarIcon: icon('✚'), href: show(hospital) }} />
      <Tabs.Screen name="patients" options={{ title: 'Patients', tabBarIcon: icon('☺'), href: show([...hospital, 'DOCTOR']) }} />
      <Tabs.Screen name="team" options={{ title: 'Team', tabBarIcon: icon('☷'), href: isManager ? undefined : null }} />
      <Tabs.Screen name="verify" options={{ title: 'Verify', tabBarIcon: icon('✓'), href: show(['ADMIN', 'SUPER_ADMIN']) }} />
      <Tabs.Screen name="users" options={{ title: 'Users', tabBarIcon: icon('☺'), href: show(['ADMIN', 'SUPER_ADMIN']) }} />
      <Tabs.Screen name="audit" options={{ title: 'Audit', tabBarIcon: icon('⛨'), href: show(['ADMIN', 'SUPER_ADMIN']) }} />
      <Tabs.Screen name="notifications" options={{ title: t('nav.notifications'), tabBarIcon: icon('🔔') }} />
      <Tabs.Screen name="profile" options={{ title: t('nav.profile'), tabBarIcon: icon('◯') }} />
    </Tabs>
  );
}
