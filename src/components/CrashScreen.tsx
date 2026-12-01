import { View } from 'react-native';
import { Button, colors, T } from '../ui';

/** Shown when the app hits an error it can't recover from. The error has already been reported (when Sentry is on). */
export function CrashScreen({ eventId, resetError }: { eventId?: string; resetError?: () => void }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: '#fff' }}>
      <T weight="bold" size={22} style={{ marginBottom: 8, textAlign: 'center' }}>Something went wrong</T>
      <T color={colors.muted} style={{ textAlign: 'center', marginBottom: 12 }}>
        SmartDoc hit an unexpected problem. Your data is safe. Try again, and if it keeps happening, contact support.
      </T>
      <T size={13} color={colors.muted} style={{ textAlign: 'center', marginBottom: 12 }}>
        If this is an emergency, call 112 or go to the nearest emergency department now.
      </T>
      {eventId ? <T size={12} color={colors.muted} style={{ marginBottom: 20 }}>Reference: {eventId}</T> : null}
      <Button title="Try again" onPress={resetError} />
    </View>
  );
}
