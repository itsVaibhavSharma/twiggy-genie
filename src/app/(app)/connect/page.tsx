import type { Metadata } from 'next';
import Link from 'next/link';
import { AssistantGuides } from '@/components/assistant-guides';
import { Copyable } from '@/components/copy';
import { Page } from '@/components/page';
import { TokenManager } from '@/components/token-manager';
import { requireUser } from '@/server/auth/session';
import { listTokens } from '@/server/auth/tokens';
import { mcpUrl } from '@/server/mcp/http';

export const metadata: Metadata = { title: 'Connect an assistant' };

export default async function ConnectPage() {
  const user = await requireUser();
  const tokens = await listTokens(user.id);
  const url = mcpUrl().href;

  return (
    <Page
      title="Order from any assistant"
      intro="Your other assistants can use the same cart, the same orders and the same safety rules as Genie."
    >
      <h2 className="mb-1.5 font-semibold">Your MCP address</h2>
      <Copyable value={url} label="address" />

      <p className="mt-3">
        New to this? The{' '}
        <Link href="/walkthrough" className="text-link underline underline-offset-4">
          walkthrough
        </Link>{' '}
        runs every tool in your browser.
      </p>

      <div className="mt-8">
        <AssistantGuides url={url} />
      </div>

      <section className="mt-12">
        <h2 className="display text-2xl">Tokens and connections</h2>
        <p className="mt-2 mb-4 max-w-prose text-muted">
          For apps that cannot open a sign-in page. A token can fill your cart and place orders you approve,
          so treat it like a password.
        </p>
        <TokenManager
          initial={tokens.map((token) => ({
            id: token.id,
            label: token.label,
            kind: token.kind,
            createdAt: token.createdAt.toISOString(),
            lastUsedAt: token.lastUsedAt?.toISOString() ?? null,
          }))}
        />
      </section>
    </Page>
  );
}
