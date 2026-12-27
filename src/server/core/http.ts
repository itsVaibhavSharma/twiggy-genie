import { z } from 'zod';
import { currentUser } from '@/server/auth/session';
import { verifyToken } from '@/server/auth/tokens';
import { recordIfGuardrail } from '@/server/safety/events';
import { env } from './env';
import { AppError } from './errors';
import { logger } from './logger';

export interface RouteContext<P> {
  request: Request;
  params: P;
}

type Handler<P> = (context: RouteContext<P>) => Promise<Response | object>;

/**
 * Browsers attach cookies to cross-site requests, so anything that changes state must come from our own
 * origin. Requests with a bearer token are exempt: another site cannot make a browser add one.
 */
function assertSameOrigin(request: Request): void {
  if (request.method === 'GET' || request.method === 'HEAD' || request.headers.has('authorization')) return;
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(env().APP_URL).origin) {
    throw new AppError('FORBIDDEN', 'This request came from another site.');
  }
}

/** Wraps an API route with origin checks and one consistent error shape. */
export function route<P = Record<string, never>>(handler: Handler<P>) {
  return async (request: Request, context: { params: Promise<P> }): Promise<Response> => {
    try {
      assertSameOrigin(request);
      const result = await handler({ request, params: await context.params });
      return result instanceof Response ? result : Response.json(result);
    } catch (error) {
      return errorResponse(error, request);
    }
  };
}

export function errorResponse(error: unknown, request: Request): Response {
  if (error instanceof AppError) return Response.json(error, { status: error.status });
  logger.error({ err: error, method: request.method, path: new URL(request.url).pathname }, 'request failed');
  const internal = new AppError('INTERNAL', 'Something went wrong on our side. Please try again.');
  return Response.json(internal, { status: internal.status });
}

export async function readBody<T extends z.ZodType>(request: Request, schema: T): Promise<z.output<T>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new AppError('VALIDATION_FAILED', 'The request body must be valid JSON.');
  }
  return parse(body, schema);
}

export function readQuery<T extends z.ZodType>(request: Request, schema: T): z.output<T> {
  return parse(Object.fromEntries(new URL(request.url).searchParams), schema);
}

function parse<T extends z.ZodType>(value: unknown, schema: T): z.output<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  throw new AppError('VALIDATION_FAILED', issue?.message ?? 'Some fields are not valid.', {
    fields: z.flattenError(result.error).fieldErrors,
  });
}

/** The commerce API works for the web app (session cookie) and for scripts (bearer token). */
export async function requireCaller(request: Request): Promise<{ id: string }> {
  const [scheme, token] = (request.headers.get('authorization') ?? '').split(' ');
  if (scheme?.toLowerCase() === 'bearer' && token) {
    const row = await verifyToken(token);
    if (row) return { id: row.userId };
  } else {
    const user = await currentUser();
    if (user) return user;
  }
  throw new AppError('UNAUTHENTICATED', 'Please sign in first.');
}

/** Runs a shopping action and logs it to the user's safety log if a guardrail stopped it. */
export async function withSafetyLog<T>(userId: string, action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof AppError) await recordIfGuardrail(userId, 'web', error);
    throw error;
  }
}

export function clientIp(request: Request): string {
  const header = env().TRUSTED_IP_HEADER;
  // Without a proxy we trust, forwarded headers are user input. Everyone then shares one bucket.
  return (header && request.headers.get(header)) || 'direct';
}
