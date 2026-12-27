import { type NextRequest, NextResponse } from 'next/server';
import { env } from '@/server/core/env';

/**
 * Sends http visitors to https when the public address is https. Only requests for that public host are
 * touched, so health checks and evals can keep using the port on localhost.
 */
export function proxy(request: NextRequest): NextResponse {
  const site = new URL(env().APP_URL);
  const arrivedOverHttp = request.headers.get('x-forwarded-proto') === 'http';
  if (site.protocol !== 'https:' || !arrivedOverHttp || request.headers.get('host') !== site.host) {
    return NextResponse.next();
  }
  return NextResponse.redirect(new URL(request.nextUrl.pathname + request.nextUrl.search, site), 308);
}
