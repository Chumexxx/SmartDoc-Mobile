import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError } from './api/errors';
import { reportError } from './monitoring/sentry';

/** Server errors are reported by the API itself; report only app bugs (not offline / network failures). */
const reportUnexpected = (err: unknown) => {
  if (err instanceof ApiError) return;
  if (err instanceof TypeError && /network|fetch/i.test(err.message)) return;
  reportError(err);
};
/** The app's one query cache (its own module so tests can clear it between screens). */
export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: reportUnexpected }),
  mutationCache: new MutationCache({ onError: reportUnexpected }),
  defaultOptions: { queries: { staleTime: 15_000, retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2 } },
});

