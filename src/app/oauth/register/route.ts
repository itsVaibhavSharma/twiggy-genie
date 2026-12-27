import { OAuthFailure, registerClient } from '@/server/auth/oauth';
import { oauthPreflight, oauthRespond } from '@/server/auth/oauth-http';
import { clientIp } from '@/server/core/http';
import { enforceRateLimit } from '@/server/core/rate-limit';

export const OPTIONS = oauthPreflight;

export const POST = (request: Request) =>
  oauthRespond(
    request,
    async () => {
      await enforceRateLimit(`oauth-register:${clientIp(request)}`, 100, 3600);
      const body = await request.json().catch(() => {
        throw new OAuthFailure('invalid_client_metadata', 'The body must be JSON');
      });
      return registerClient(body);
    },
    201,
  );
