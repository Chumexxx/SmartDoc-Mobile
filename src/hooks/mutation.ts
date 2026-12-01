import { useMutation, useQueryClient, type QueryKey, type UseMutationOptions } from '@tanstack/react-query';

export type MutationOpts<T, V> = Omit<UseMutationOptions<T, Error, V>, 'mutationFn'>;

/**
 * A mutation that refreshes the cache entries it affects. Screens pass their own onSuccess / onError (toasts,
 * navigation); the hook owns the API call and the invalidation.
 */
export function useAction<T, V = void>(fn: (v: V) => Promise<T>, invalidates: (v: V, data: T) => QueryKey[], opts: MutationOpts<T, V> = {}) {
  const qc = useQueryClient();
  return useMutation<T, Error, V>({
    ...opts,
    mutationFn: fn,
    onSuccess: async (data, v, ...rest) => {
      await Promise.all(invalidates(v, data).map((queryKey) => qc.invalidateQueries({ queryKey })));
      await opts.onSuccess?.(data, v, ...rest);
    },
  });
}
