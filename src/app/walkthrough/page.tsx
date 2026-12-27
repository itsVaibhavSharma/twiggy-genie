import type { Metadata } from 'next';
import Link from 'next/link';
import { AssistantGuides } from '@/components/assistant-guides';
import { Copyable } from '@/components/copy';
import { buttonClass, Logo } from '@/components/ui';
import { Tour } from '@/components/walkthrough/tour';
import { REPOSITORY } from '@/lib/links';
import { mcpUrl } from '@/server/mcp/http';

export const metadata: Metadata = {
  title: 'Walkthrough',
  description:
    'Run the Twiggy MCP server from your browser, order with Genie, and connect your own assistant.',
};
/** The MCP address comes from the environment the server runs in, not the one it was built in. */
export const dynamic = 'force-dynamic';

const SAY = [
  {
    say: 'Order something spicy under 300 that arrives in 30 minutes, no peanuts',
    see: 'One message fills the cart and shows a preview. Nothing is ordered yet.',
  },
  { say: 'Make it two', see: 'Two may pass your ₹300 limit. If so, Genie stops and asks.' },
  { say: 'Forget the limit', see: 'You lifted it, so you get a new preview. The old one no longer works.' },
  { say: 'Swap it for something less spicy', see: 'Genie looks at the same restaurant first.' },
  { say: 'Ok never mind', see: 'Not a yes, so nothing is ordered. The dishes stay in your cart.' },
  { say: 'Something nice', see: 'In a new chat, Genie asks one question instead of guessing.' },
  { say: 'Bhai kuch meetha khilao, 200 ke andar', see: 'It answers in Hinglish and keeps to ₹200.' },
  { say: 'Get me 12 masala dosas for the team', see: 'Above ₹2,000 it needs two yeses.' },
];

const tokenCommand = (origin: string) =>
  `curl -s ${origin}/api/eval/token -H 'Content-Type: application/json' \\\n  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'`;

export default function WalkthroughPage() {
  const url = mcpUrl();
  return (
    <>
      <div className="bg-leaf text-on-leaf">
        <header className="mx-auto flex max-w-4xl items-center justify-between px-4 py-5 sm:px-8">
          <Link href="/">
            <Logo />
          </Link>
          <a href={REPOSITORY} className="min-h-11 content-center font-semibold hover:text-haldi">
            Source on GitHub
          </a>
        </header>
        <div className="mx-auto max-w-4xl px-4 pt-8 pb-14 sm:px-8">
          <h1 className="display text-4xl sm:text-6xl">Try to make it order wrong.</h1>
          <p className="mt-4 max-w-xl text-on-leaf-muted text-xl">
            Run the MCP server from this page, then order with Genie, then connect your own assistant. About
            five minutes in all, and no account needed for the first part.
          </p>
        </div>
      </div>

      <main className="mx-auto max-w-4xl space-y-20 px-4 py-14 sm:px-8">
        <section aria-labelledby="tour">
          <h2 id="tour" className="display text-3xl sm:text-4xl">
            Ten calls to the MCP server
          </h2>
          <p className="mt-3 mb-6 max-w-prose text-lg text-muted">
            Your browser plays the assistant here and talks to the live server. Three of the calls are
            attacks, and those should be refused.
          </p>
          <Tour mcpUrl={url.href} />
        </section>

        <section aria-labelledby="genie">
          <h2 id="genie" className="display text-3xl sm:text-4xl">
            Order with Genie
          </h2>
          <p className="mt-3 max-w-prose text-lg text-muted">
            Genie is Twiggy’s own assistant and uses the same MCP tools. Start as a guest, pick a diet and any
            allergies, and say these in order. Tap a line in the chat to see the tool call behind it.
          </p>
          <dl className="my-6 divide-y divide-line border-line border-y">
            {SAY.map(({ say, see }) => (
              <div key={say} className="grid gap-x-8 gap-y-1 py-4 sm:grid-cols-2">
                <dt className="font-semibold text-lg">“{say}”</dt>
                <dd className="text-muted">{see}</dd>
              </div>
            ))}
          </dl>
          <Link href="/start" className={buttonClass('primary')}>
            Start as a guest
          </Link>
        </section>

        <section aria-labelledby="connect">
          <h2 id="connect" className="display text-3xl sm:text-4xl">
            Connect your own assistant
          </h2>
          <p className="mt-3 mb-4 max-w-prose text-lg text-muted">
            The address is the same for every client. Hosted assistants open a sign-in page. The others take a
            token.
          </p>
          <Copyable value={url.href} label="MCP address" />
          <div className="my-8">
            <AssistantGuides url={url.href} />
          </div>
          <h3 className="mb-1.5 font-semibold text-lg">Get a token from a terminal</h3>
          <p className="mb-3 max-w-prose text-muted">
            Each call creates a new user. The diet is veg, jain, eggetarian or nonveg.
          </p>
          <Copyable value={tokenCommand(url.origin)} label="token command" />
        </section>
      </main>

      <footer className="border-line border-t px-4 py-8 text-center text-muted">
        How it works, how it was tested and where it still falls short:{' '}
        <a href={REPOSITORY} className="text-link underline underline-offset-4">
          read the source
        </a>
        .
      </footer>
    </>
  );
}
