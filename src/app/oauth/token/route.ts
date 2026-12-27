import { exchangeToken } from '@/server/auth/oauth';
import { oauthPreflight, oauthRespond } from '@/server/auth/oauth-http';

export const OPTIONS = oauthPreflight;

export const POST = (request: Request) =>
  oauthRespond(request, async () =>
    exchangeToken(Object.fromEntries(new URLSearchParams(await request.text()))),
  );
