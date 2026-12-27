import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Button, buttonClass, Logo } from '@/components/ui';
import { OAuthFailure, parseAuthorizationRequest } from '@/server/auth/oauth';
import { currentUser } from '@/server/auth/session';

export const metadata: Metadata = { title: 'Connect an assistant', robots: { index: false } };

type Params = Record<string, string | string[] | undefined>;

async function read(params: Params) {
  try {
    return await parseAuthorizationRequest(params);
  } catch (error) {
    if (error instanceof OAuthFailure) return { problem: error.message };
    throw error;
  }
}

export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const request = await read(params);
  if ('redirectTo' in request) redirect(request.redirectTo);

  if ('problem' in request) {
    return (
      <Shell>
        <h1 className="display text-3xl">This connection cannot continue</h1>
        <p className="mt-3">{request.problem} Go back to your assistant and add Twiggy again.</p>
        <Link href="/" className={buttonClass('quiet', 'mt-6')}>
          Go to Twiggy
        </Link>
      </Shell>
    );
  }

  const fields = Object.entries(params).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  );
  const user = await currentUser();
  if (!user) redirect(`/start?next=${encodeURIComponent(`/oauth/authorize?${new URLSearchParams(fields)}`)}`);

  return (
    <Shell>
      <h1 className="display text-3xl">Let {request.client.name} order for you?</h1>
      <p className="mt-3 text-muted">
        You are signed in as {user.name}. You will return to {new URL(request.redirectUri).host || 'the app'}.
      </p>
      <dl className="mt-6 space-y-4">
        <div>
          <dt className="font-semibold">It can</dt>
          <dd>Search restaurants, fill your cart, place orders you confirm, and track or cancel them.</dd>
        </div>
        <div>
          <dt className="font-semibold">It cannot</dt>
          <dd>
            Change your diet, allergies or address, add food you are allergic to, or order without a
            confirmation.
          </dd>
        </div>
      </dl>
      <form method="post" action="/oauth/decision" className="mt-8 flex flex-wrap gap-2">
        {fields.map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <Button type="submit" name="decision" value="allow">
          Allow
        </Button>
        <Button type="submit" kind="quiet" name="decision" value="deny">
          Do not allow
        </Button>
      </form>
      <p className="mt-6 text-[0.9375rem] text-muted">You can disconnect it at any time under Connect.</p>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <Logo />
      <div className="mt-8 rounded-2xl border border-line bg-surface p-6 sm:p-8">{children}</div>
    </main>
  );
}
