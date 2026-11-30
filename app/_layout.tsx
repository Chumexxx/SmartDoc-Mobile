import { useEffect } from 'react';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import '../src/i18n';
import { AuthProvider, useAuth } from '../src/auth/AuthContext';
import { RealtimeProvider } from '../src/realtime';
import { CallLayer } from '../src/calls/CallLayer';
import { setupCalls } from '../src/calls/setup';
import { ApiError } from '../src/api/client';

setupCalls();
void SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2 } },
});

const PUBLIC = new Set(['welcome', 'login', 'register-patient', 'register-hospital', 'verify-email', 'forgot', 'reset', 'invite']);

/** Redirects between public screens and the app based on the session. The API enforces access regardless. */
function Gate() {
  const { user, ready, mfaSetupRequired } = useAuth();
  const segments = useSegments();
  useEffect(() => {
    if (!ready) return;
    void SplashScreen.hideAsync();
    const first: string = segments[0] ?? '';
    const isPublic = PUBLIC.has(first) || first === '';
    if (!user && !isPublic) router.replace('/welcome');
    else if (!user && first === '') router.replace('/welcome');
    else if (user && mfaSetupRequired && first !== 'mfa-setup') router.replace('/mfa-setup');
    else if (user && !mfaSetupRequired && (isPublic || first === 'mfa-setup') && first !== 'invite') router.replace('/home');
  }, [user, ready, mfaSetupRequired, segments]);

  // Tapping a notification about a consultation opens it.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const d = r.notification.request.content.data as { encounterId?: string; type?: string };
      if (d.encounterId && d.type !== 'call.incoming') router.push(`/consultation/${d.encounterId}`);
    });
    return () => sub.remove();
  }, []);

  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#fff' } }} />
      {user && !mfaSetupRequired && <CallLayer />}
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    'NeueMontreal-Regular': require('../assets/fonts/NeueMontreal-Regular.otf'),
    'NeueMontreal-Medium': require('../assets/fonts/NeueMontreal-Medium.otf'),
    'NeueMontreal-Bold': require('../assets/fonts/NeueMontreal-Bold.otf'),
  });
  if (!fontsLoaded) return null;
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RealtimeProvider>
            <StatusBar style="dark" />
            <Gate />
          </RealtimeProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
