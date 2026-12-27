import { errorResponse } from '@/server/core/http';
import { OAuthFailure } from './oauth';

/** OAuth endpoints are called by other origins and never read cookies, so CORS is open. */
export const OAUTH_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Protocol-Version',
};

export function oauthPreflight(): Response {
  return new Response(null, { status: 204, headers: OAUTH_CORS });
}

export async function oauthRespond(
  request: Request,
  run: () => Promise<object>,
  status = 200,
): Promise<Response> {
  const headers = { ...OAUTH_CORS, 'Cache-Control': 'no-store' };
  try {
    return Response.json(await run(), { status, headers });
  } catch (error) {
    if (error instanceof OAuthFailure) return Response.json(error, { status: error.status, headers });
    return errorResponse(error, request);
  }
}
