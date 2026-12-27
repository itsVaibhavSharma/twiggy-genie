import { authorizationServerMetadata } from '@/server/auth/oauth';
import { oauthPreflight, oauthRespond } from '@/server/auth/oauth-http';

export const dynamic = 'force-dynamic';
export const OPTIONS = oauthPreflight;
export const GET = (request: Request) => oauthRespond(request, async () => authorizationServerMetadata());
