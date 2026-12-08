import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, type ColorValue } from 'react-native';
import { useAuth } from '../../src/auth/AuthContext';
import { colors, font } from '../../src/ui';

type Role = 'PATIENT' | 'DOCTOR' | 'HOSPITAL' | 'ADMIN' | 'SUPER_ADMIN';
const icon = (glyph: string) => function TabIcon({ color }: { color: ColorValue }) {
  return <Text style={{ fontSize: 20, color }}>{glyph}</Text>;
};

/** One tab bar; each role sees only its own tabs. Admins reach the audit trail and notifications from Home. */
export default function TabsLayout() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const role = (user?.role ?? 'PATIENT') as Role;
  const show = (roles: Role[]) => (roles.includes(role) ? undefined : null);
  // `href: null` makes a tab unreachable. Screens other places link to keep their route and only lose the button.
  const linkOnly = { tabBarButton: () => null, tabBarItemStyle: { display: 'none' as const } };
  const buttonFor = (roles: Role[]) => (roles.includes(role) ? {} : linkOnly);
  const admins: Role[] = ['ADMIN', 'SUPER_ADMIN'];
  // The hospital account is its administrator: it manages the hospital's doctors.
  const hospitalAdmin = role === 'HOSPITAL' && !!user?.memberships.some((m) => m.role === 'ADMIN');
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.ink, tabBarInactiveTintColor: '#a3a3a3', tabBarLabelStyle: { fontFamily: font.regular, fontSize: 11 } }}>
      <Tabs.Screen name="home" options={{ title: role === 'DOCTOR' ? 'Queue' : t('nav.home'), tabBarIcon: icon('⌂') }} />
      <Tabs.Screen name="consultations" options={{ title: role === 'DOCTOR' ? 'My cases' : t('nav.consultations'), tabBarIcon: icon('✦'), href: show(['PATIENT', 'DOCTOR']) }} />
      <Tabs.Screen name="appointments" options={{ title: role === 'DOCTOR' ? 'Schedule' : t('nav.appointments'), tabBarIcon: icon('▦'), href: show(['PATIENT', 'DOCTOR']) }} />
      <Tabs.Screen name="prescriptions" options={{ title: t('nav.prescriptions'), tabBarIcon: icon('℞'), href: show(['PATIENT']) }} />
      <Tabs.Screen name="cases" options={{ title: 'Cases', tabBarIcon: icon('✚'), href: show(['HOSPITAL']) }} />
      <Tabs.Screen name="patients" options={{ title: 'Patients', tabBarIcon: icon('☺'), href: show(['HOSPITAL', 'DOCTOR']) }} />
      <Tabs.Screen name="team" options={{ title: 'Doctors', tabBarIcon: icon('☷'), href: hospitalAdmin ? undefined : null }} />
      <Tabs.Screen name="desk" options={{ title: 'Support', tabBarIcon: icon('✉'), href: show(admins) }} />
      <Tabs.Screen name="verify" options={{ title: 'Verify', tabBarIcon: icon('✓'), href: show(admins) }} />
      <Tabs.Screen name="users" options={{ title: 'Users', tabBarIcon: icon('☺'), href: show(admins) }} />
      <Tabs.Screen name="audit" options={{ title: 'Audit', tabBarIcon: icon('⛨'), ...linkOnly }} />
      <Tabs.Screen name="notifications" options={{ title: t('nav.notifications'), tabBarIcon: icon('🔔'), ...buttonFor(['PATIENT', 'DOCTOR', 'HOSPITAL']) }} />
      <Tabs.Screen name="profile" options={{ title: t('nav.profile'), tabBarIcon: icon('◯') }} />
    </Tabs>
  );
}
