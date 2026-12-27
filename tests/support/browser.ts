import { vi } from 'vitest';

/** The cookies of whichever browser is "open" right now. Mock next/headers with this in route tests. */
let jar = new Map<string, string>();

export const cookiesMock = {
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) as string } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
};

type Handler = (request: Request, context: { params: Promise<never> }) => Promise<Response>;

/** One person's browser: its own cookies, and requests that carry the site's own origin. */
export function openBrowser() {
  const cookies = new Map<string, string>();
  return async (
    handler: Handler,
    options: {
      body?: unknown;
      params?: Record<string, string>;
      origin?: string;
      form?: Record<string, string>;
    } = {},
  ) => {
    jar = cookies;
    const { body, form, params = {}, origin = 'http://localhost:3000' } = options;
    const request = new Request('http://localhost:3000/test', {
      method: body !== undefined || form ? 'POST' : 'GET',
      headers: { origin, ...(body !== undefined && { 'Content-Type': 'application/json' }) },
      body: form ? new URLSearchParams(form) : body !== undefined ? JSON.stringify(body) : undefined,
    });
    const response = await handler(request, { params: Promise.resolve(params as never) });
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      json: (text ? JSON.parse(text) : null) as any,
    };
  };
}

/** React's cache() memoises per request. Between requests in a test there must be no memory. */
export const reactMock = async () => ({
  ...(await vi.importActual<typeof import('react')>('react')),
  cache: <T>(fn: T) => fn,
});
