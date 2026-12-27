import type { Metadata } from 'next';
import { Copyable } from '@/components/copy';
import { Page } from '@/components/page';
import { TokenManager } from '@/components/token-manager';
import { requireUser } from '@/server/auth/session';
import { listTokens } from '@/server/auth/tokens';
import { mcpUrl } from '@/server/mcp/http';

export const metadata: Metadata = { title: 'Connect an assistant' };

interface Guide {
  app: string;
  steps: string;
  code?: string;
}

const TOKEN = 'YOUR_TOKEN';

const guides = (url: string): Guide[] => [
  {
    app: 'Claude and Claude Desktop',
    steps:
      'Open Settings, then Connectors, choose “Add custom connector” and paste the address above. Claude opens Twiggy so you can approve it.',
  },
  {
    app: 'ChatGPT',
    steps:
      'Turn on developer mode under Settings, Apps and connectors. Create a connector with the address above.',
  },
  {
    app: 'Claude Code',
    steps: 'Run this, then type /mcp to sign in.',
    code: `claude mcp add --transport http twiggy ${url}`,
  },
  {
    app: 'Cursor',
    steps: 'Add this to ~/.cursor/mcp.json with a token from below.',
    code: JSON.stringify(
      { mcpServers: { twiggy: { url, headers: { Authorization: `Bearer ${TOKEN}` } } } },
      null,
      2,
    ),
  },
  {
    app: 'MCP Inspector',
    steps: 'Lists the tools from a terminal. Handy for checking that a token works.',
    code: `npx @modelcontextprotocol/inspector --cli ${url} --transport http \\\n  --header "Authorization: Bearer ${TOKEN}" --method tools/list`,
  },
];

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
      <Copyable value={url} label="address" className="border-2 border-leaf" />

      <div className="mt-8 divide-y divide-line border-line border-y">
        {guides(url).map(({ app, steps, code }) => (
          <details key={app} className="py-1" name="guide">
            <summary className="py-2.5 font-semibold text-lg">{app}</summary>
            <div className="space-y-2 pb-4">
              <p className="max-w-prose">{steps}</p>
              {code && <Copyable value={code} label={`setup for ${app}`} />}
            </div>
          </details>
        ))}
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
