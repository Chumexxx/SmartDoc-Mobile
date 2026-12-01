import * as Sentry from '@sentry/react-native';

/**
 * Error reporting for the mobile app, including native crashes. Off unless EXPO_PUBLIC_SENTRY_DSN is set at build
 * time, so development and Expo Go report nothing.
 *
 * Health data must stay out of Sentry: no session replay, screenshots or view hierarchy, no request bodies, no
 * console breadcrumbs, URLs without query strings, and the user identified by id and role only.
 */
const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;
let enabled = false;

const stripUrl = (url: string) => url.split(/[?#]/)[0];

export function initMonitoring() {
  if (!DSN) return;
  Sentry.init({
    dsn: DSN,
    environment: process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT ?? (__DEV__ ? 'development' : 'production'),
    release: process.env.EXPO_PUBLIC_RELEASE,
    tracesSampleRate: Number(process.env.EXPO_PUBLIC_SENTRY_TRACES_SAMPLE_RATE ?? 0),
    attachScreenshot: false,
    attachViewHierarchy: false,
    sendDefaultPii: false,
    beforeSend(event) {
      if (event.request) {
        delete event.request.cookies;
        delete event.request.data;
        delete event.request.query_string;
        if (event.request.url) event.request.url = stripUrl(event.request.url);
      }
      if (event.user) event.user = { id: event.user.id, ...(event.user.role ? { role: event.user.role } : {}) };
      return event;
    },
    beforeBreadcrumb(crumb) {
      if (crumb.category === 'console') return null;
      if (crumb.data) for (const k of ['url', 'from', 'to']) if (typeof crumb.data[k] === 'string') crumb.data[k] = stripUrl(crumb.data[k] as string);
      return crumb;
    },
  });
  enabled = true;
}

export function setMonitoringUser(user: { id: string; role: string } | null) {
  if (enabled) Sentry.setUser(user ? { id: user.id, role: user.role } : null);
}

export function reportError(err: unknown) {
  if (enabled) Sentry.captureException(err);
}

/** Wraps the root component so native crashes and JS errors are captured (a no-op wrapper when reporting is off). */
export const wrapRoot = (C: () => React.JSX.Element | null) => (DSN ? Sentry.wrap(C) : C);
export const ErrorBoundary = Sentry.ErrorBoundary;
