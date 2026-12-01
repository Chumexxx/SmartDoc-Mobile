/** API error handling: one error type for every failed call, and helpers to read field errors. */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

export interface ErrorBody { error?: { code?: string; message?: string; details?: unknown } }

/** Turns an openapi-fetch result into its data, or throws ApiError with the server's message. */
export function unwrap<T>(r: { data?: T; error?: unknown; response: Response }): T {
  if (r.error !== undefined || !r.response.ok) {
    const e = (r.error ?? {}) as ErrorBody;
    throw new ApiError(r.response.status, e.error?.code ?? 'ERROR', e.error?.message ?? 'Something went wrong. Please try again.', e.error?.details);
  }
  return r.data as T;
}

/** The first field-level validation message, for showing next to a form. */
export function firstFieldError(err: unknown): string | null {
  if (!(err instanceof ApiError) || !Array.isArray(err.details)) return null;
  return (err.details as { message?: string }[])[0]?.message ?? null;
}

export const errorMessage = (e: unknown) => firstFieldError(e) ?? (e instanceof Error ? e.message : 'Something went wrong');
