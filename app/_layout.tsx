import { useEffect, type ReactNode } from 'react';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import '../src/i18n';
import { AuthProvider, useAuth } from '../src/auth/AuthContext';
import { RealtimeProvider } from '../src/realtime';
import { CallLayer } from '../src/calls/CallLayer';
import { setupCalls } from '../src/calls/setup';
import { initMonitoring, wrapRoot } from '../src/monitoring/sentry';
import { queryClient } from '../src/queryClient';
import { ErrorBoundary } from '../src/monitoring/ErrorBoundary';
import { CrashScreen } from '../src/components/CrashScreen';
import { Loader } from '../src/ui';

initMonitoring();
setupCalls();

const PUBLIC = new Set(['welcome', 'login', 'login-phone', 'register-patient', 'register-hospital', 'verify-email', 'forgot', 'reset', 'invite']);
/** Open to everyone, signed in or not. */
const ANYONE = new Set(['help', 'contact', 'invite']);

/** Public and open-to-everyone screens render without a session; every other screen needs one. */
const needsUser = (routeName: string) => {
  const first = routeName.split('/')[0] ?? '';
  return first !== 'index' && !PUBLIC.has(first) && !ANYONE.has(first);
};

/**
 * Wraps every screen. An app screen never renders without a signed-in person: it shows the loader while the
 * session is restored, and while the gate sends a signed-out person (e.g. after their session expired, or from a
 * notification link) to the welcome screen. Without this, screens that need the user would crash instead.
 */
function ScreenGuard({ routeName, children }: { routeName: string; children: ReactNode }) {
  const { user } = useAuth();
  if (!user && needsUser(routeName)) return <Loader />;
  return <>{children}</>;
}

/** Redirects between public screens and the app based on the session. The API enforces access regardless. */
function Gate() {
  const { user, ready, mfaSetupRequired } = useAuth();
  const segments = useSegments();
  useEffect(() => {
    if (!ready) return;
    void SplashScreen.hideAsync();
    const first: string = segments[0] ?? '';
    const isPublic = PUBLIC.has(first) || first === '';
    if (ANYONE.has(first)) return;
    if (!user && !isPublic) router.replace('/welcome');
    else if (!user && first === '') router.replace('/welcome');
    // Two-step setup is forced only where policy requires it; otherwise it's an optional screen.
    else if (user && mfaSetupRequired && first !== 'mfa-setup') router.replace('/mfa-setup');
    else if (user && !mfaSetupRequired && isPublic) router.replace('/home');
  }, [user, ready, mfaSetupRequired, segments]);

  // Tapping a notification about a consultation or a support request opens it.
  const staff = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const d = r.notification.request.content.data as { encounterId?: string; ticketId?: string; type?: string };
      if (d.encounterId && d.type !== 'call.incoming') router.push(`/consultation/${d.encounterId}`);
      // Support: requesters open their request; SmartDoc staff open it in the desk.
      else if (d.ticketId) router.push(staff ? `/desk/${d.ticketId}` : `/support/${d.ticketId}`);
    });
    return () => sub.remove();
  }, [staff]);

  return (
    <>
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#fff' } }}
        screenLayout={({ route, children }) => <ScreenGuard routeName={route.name}>{children}</ScreenGuard>}
      />
      {user && !mfaSetupRequired && <CallLayer />}
    </>
  );
}

function RootLayout() {
  const [fontsLoaded] = useFonts({
    'NeueMontreal-Regular': require('../assets/fonts/NeueMontreal-Regular.otf'),
    'NeueMontreal-Medium': require('../assets/fonts/NeueMontreal-Medium.otf'),
    'NeueMontreal-Bold': require('../assets/fonts/NeueMontreal-Bold.otf'),
  });
  if (!fontsLoaded) return null;
  return (
    <SafeAreaProvider>
      <ErrorBoundary fallback={({ resetError }) => <CrashScreen resetError={resetError} />}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RealtimeProvider>
            <StatusBar style="dark" />
            <Gate />
          </RealtimeProvider>
        </AuthProvider>
      </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

export default wrapRoot(RootLayout);
