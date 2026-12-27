import { Copyable } from './copy';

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
      'Open Settings, then Connectors, choose “Add custom connector” and paste the address above. Claude opens Twiggy so you can approve it. You can continue as a guest.',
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
    steps: 'Add this to ~/.cursor/mcp.json with a token.',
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

/** How to add Twiggy to each assistant. Expects the MCP address to be shown just above. */
export function AssistantGuides({ url }: { url: string }) {
  return (
    <div className="divide-y divide-line border-line border-y">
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
  );
}
