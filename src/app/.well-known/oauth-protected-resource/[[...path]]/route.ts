import { protectedResourceMetadata } from '@/server/auth/oauth';
import { oauthPreflight, oauthRespond } from '@/server/auth/oauth-http';

export const dynamic = 'force-dynamic';
export const OPTIONS = oauthPreflight;
/** Served at the root and at /mcp, because clients probe both locations (RFC 9728). */
export const GET = (request: Request) => oauthRespond(request, async () => protectedResourceMetadata());
