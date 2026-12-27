/** Browser-side fetch with the API's error shape turned into a real Error. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError('OFFLINE', 'Twiggy could not be reached. Check your connection and try again.');
  }
  const body = await response.json().catch(() => null);
  if (response.ok) return body as T;
  const {
    code = 'INTERNAL',
    message = 'Something went wrong. Please try again.',
    ...details
  } = body?.error ?? {};
  throw new ApiError(code, message, details);
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}
