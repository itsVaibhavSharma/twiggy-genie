import { ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import { ClaimForm } from '@/components/account-forms';
import { Page } from '@/components/page';
import { LogoutButton, ProfileForm } from '@/components/settings-forms';
import type { City } from '@/lib/domain';
import { requireUser } from '@/server/auth/session';
import { getProfile } from '@/server/commerce/profile';
import { listGuardrailEvents } from '@/server/safety/events';

export const metadata: Metadata = { title: 'Settings' };

const WHEN = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Kolkata',
});
const SOURCE = { web: 'You, in the app', genie: 'Genie', mcp: 'A connected assistant' } as const;

export default async function SettingsPage() {
  const user = await requireUser();
  const [profile, events] = await Promise.all([getProfile(user.id), listGuardrailEvents(user.id)]);
  const { diet, allergens, defaultBudget, addressLine, lat, lng } = profile;

  return (
    <Page
      title="Settings"
      intro="Your diet and allergies are enforced by Twiggy itself. No assistant can talk its way around them."
    >
      <ProfileForm
        initial={{ diet, allergens, defaultBudget, city: profile.city as City, addressLine, lat, lng }}
      />

      <section className="mt-12 border-line border-t pt-8">
        <h2 className="display text-2xl">Stopped for you</h2>
        {events.length === 0 ? (
          <p className="mt-2 text-muted">
            Nothing yet. When Twiggy blocks an unsafe dish or an unconfirmed order, it is listed here.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {events.map((event) => (
              <li key={event.id} className="flex gap-3 py-3">
                <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-link" />
                <div>
                  <p>{event.message}</p>
                  <p className="text-[0.9375rem] text-muted">
                    {SOURCE[event.source]}, {WHEN.format(event.createdAt)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-12 border-line border-t pt-8">
        <h2 className="display text-2xl">Account</h2>
        {user.kind === 'guest' ? (
          <>
            <p className="mt-2 mb-5 max-w-prose text-muted">
              You are a guest, so this account lives only in this browser. Add an email and password to keep
              your orders and chats, and to log in elsewhere.
            </p>
            <ClaimForm initialName={user.name} />
          </>
        ) : (
          <p className="mt-2 text-muted">
            Logged in as {user.name}, {user.email}
          </p>
        )}
        <div className="mt-6">
          <LogoutButton />
        </div>
      </section>
    </Page>
  );
}
