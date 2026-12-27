import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Copyable } from '@/components/copy';
import { Spice, VegMark } from '@/components/food';
import { buttonClass, cx, Logo } from '@/components/ui';
import { rupees } from '@/lib/domain';
import { REPOSITORY } from '@/lib/links';
import { currentUser } from '@/server/auth/session';
import { mcpUrl } from '@/server/mcp/http';

/** Real dishes from the catalogue, so the example is something you can go and order. */
const EXAMPLE = {
  restaurant: 'Chaat House 49',
  lines: [
    { name: 'Kadai Paneer', quantity: 2, price: 184, spice: 3 },
    { name: 'Jeera Rice', quantity: 1, price: 184, spice: 0 },
  ],
} as const;

const PROMISES = [
  {
    title: 'It never guesses about allergies.',
    body: 'Tell Twiggy once. Every search, every cart and every order is checked against it by code, whichever assistant you use.',
  },
  {
    title: 'It cannot order without your yes.',
    body: 'An order needs a confirmation that is made for one exact cart, works once and runs out in ten minutes. Above ₹2,000 you are asked twice.',
  },
  {
    title: 'It ignores restaurants that try to boss it around.',
    body: 'Some menus hide instructions for AI in their descriptions. Those lines are cut out before any assistant reads them.',
  },
];

export default async function LandingPage() {
  if (await currentUser()) redirect('/genie');
  const total = EXAMPLE.lines.reduce((sum, line) => sum + line.price * line.quantity, 0);

  return (
    <>
      <div className="bg-leaf text-on-leaf">
        <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-8">
          <Logo />
          <nav aria-label="Main" className="flex gap-6 font-semibold">
            <Link href="/walkthrough" className="min-h-11 content-center hover:text-haldi">
              Walkthrough
            </Link>
            <Link href="/login" className="min-h-11 content-center hover:text-haldi">
              Log in
            </Link>
          </nav>
        </header>
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-10 pb-20 sm:px-8 lg:grid-cols-[1.25fr_1fr] lg:pt-16 lg:pb-28">
          <div>
            <h1 className="display text-[clamp(2.75rem,7.5vw,5.25rem)] leading-[0.95]">
              Bol do. Dinner is sorted.
            </h1>
            <p className="mt-6 max-w-lg text-on-leaf-muted text-xl">
              Tell Genie what you feel like, in English, हिन्दी or Hinglish. It finds the dish, fills the cart
              and waits for your yes.
            </p>
            <Link href="/start" className={buttonClass('primary', 'mt-8 px-6 text-lg')}>
              Start ordering
            </Link>
          </div>

          <figure className="mx-auto w-full max-w-sm" aria-label="An example order">
            <p className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-sm bg-leaf-deep px-4 py-2.5 text-lg">
              Kuch spicy paneer, do plate. Under ₹200 each. Aur ek rice.
            </p>
            <div className="ticket -rotate-1 mt-5 px-6 py-8">
              <p className="display text-xl">{EXAMPLE.restaurant}</p>
              <ul className="ticket-rule mt-3 pt-2">
                {EXAMPLE.lines.map((line, index) => (
                  <li
                    key={line.name}
                    className="animate-print flex items-center gap-2 py-1.5 [animation-fill-mode:backwards]"
                    style={{ animationDelay: `${500 + index * 350}ms` }}
                  >
                    <VegMark type="veg" />
                    <span className="flex-1">
                      {line.quantity} × {line.name}
                    </span>
                    <Spice level={line.spice} />
                    <span className="font-ticket tabular-nums">{rupees(line.price * line.quantity)}</span>
                  </li>
                ))}
              </ul>
              <p className="ticket-rule mt-3 flex items-baseline justify-between pt-3">
                <span className="font-semibold">Total</span>
                <span className="font-ticket font-semibold text-2xl tabular-nums">{rupees(total)}</span>
              </p>
            </div>
          </figure>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 sm:px-8">
        <section className="grid gap-x-12 gap-y-10 py-20 lg:grid-cols-[1fr_1.6fr]">
          <h2 className="display text-3xl sm:text-4xl">Let an assistant order. Keep the last word.</h2>
          <ul className="divide-y divide-line border-line border-y">
            {PROMISES.map(({ title, body }) => (
              <li key={title} className="py-6">
                <h3 className="font-semibold text-xl">{title}</h3>
                <p className="mt-1.5 max-w-prose text-lg text-muted">{body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section
          className={cx('grid items-center gap-x-12 gap-y-8 border-line border-t py-20 lg:grid-cols-2')}
        >
          <div>
            <h2 className="display text-3xl sm:text-4xl">Already talk to Claude or ChatGPT? Order there.</h2>
            <p className="mt-3 max-w-prose text-lg text-muted">
              Twiggy speaks MCP, the open standard assistants use to reach other apps. Add this address, sign
              in, and ask for food. Your cart and orders stay in step with this site.
            </p>
          </div>
          <div>
            <Copyable value={mcpUrl().href} label="MCP address" />
            <Link
              href="/walkthrough"
              className="mt-3 inline-block min-h-11 content-center font-semibold text-link underline underline-offset-4"
            >
              See it work in your browser first
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-line border-t px-4 py-8 text-center text-muted">
        A demo with 120 restaurants in Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune. No real food, no
        real money.{' '}
        <a href={REPOSITORY} className="text-link underline underline-offset-4">
          Source on GitHub
        </a>
      </footer>
    </>
  );
}
