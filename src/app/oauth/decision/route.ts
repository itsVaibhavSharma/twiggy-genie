import {
  authorizationResponse,
  issueCode,
  OAuthFailure,
  parseAuthorizationRequest,
} from '@/server/auth/oauth';
import { requireUser } from '@/server/auth/session';
import { AppError } from '@/server/core/errors';
import { route } from '@/server/core/http';

/**
 * The answer from the consent page. The hidden fields came back through the browser, so they are
 * validated again from scratch.
 */
export const POST = route(async ({ request }) => {
  const user = await requireUser();
  const form = Object.fromEntries(
    [...(await request.formData())].filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
  const parsed = await parseAuthorizationRequest(form).catch((error: unknown) => {
    if (error instanceof OAuthFailure) throw new AppError('VALIDATION_FAILED', error.message);
    throw error;
  });
  if ('redirectTo' in parsed) return seeOther(parsed.redirectTo);
  const answer =
    form.decision === 'allow'
      ? { code: await issueCode(user.id, parsed) }
      : { error: 'access_denied', error_description: 'The user did not allow access' };
  return seeOther(authorizationResponse(parsed.redirectUri, { ...answer, state: parsed.state }));
});

/** 303, so the browser follows with a GET and does not repost the form to the client. */
const seeOther = (location: string) =>
  new Response(null, { status: 303, headers: { Location: location, 'Cache-Control': 'no-store' } });
