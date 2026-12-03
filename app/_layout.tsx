import { useEffect } from 'react';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import '../src/i18n';
import { AuthProvider, useAuth } from '../src/auth/AuthContext';
import { RealtimeProvider } from '../src/realtime';
import { CallLayer } from '../src/calls/CallLayer';
import { setupCalls } from '../src/calls/setup';
import { ApiError } from '../src/api/errors';
import { initMonitoring, reportError, wrapRoot } from '../src/monitoring/sentry';
import { ErrorBoundary } from '../src/monitoring/ErrorBoundary';
import { CrashScreen } from '../src/components/CrashScreen';

initMonitoring();
setupCalls();

/** Server errors are reported by the API itself; report only app bugs (not offline / network failures). */
const reportUnexpected = (err: unknown) => {
  if (err instanceof ApiError) return;
  if (err instanceof TypeError && /network|fetch/i.test(err.message)) return;
  reportError(err);
};
void SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: reportUnexpected }),
  mutationCache: new MutationCache({ onError: reportUnexpected }),
  defaultOptions: { queries: { staleTime: 15_000, retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2 } },
});

const PUBLIC = new Set(['welcome', 'login', 'login-phone', 'register-patient', 'register-hospital', 'verify-email', 'forgot', 'reset', 'invite']);
/** Open to everyone, signed in or not. */
const ANYONE = new Set(['help', 'contact', 'invite']);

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
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#fff' } }} />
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
