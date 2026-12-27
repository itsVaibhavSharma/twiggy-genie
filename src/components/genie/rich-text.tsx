import type { ReactNode } from 'react';

/**
 * The little Markdown Genie is asked to use: paragraphs, lists and bold. It builds React elements and
 * never HTML strings, so model output cannot inject markup.
 */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: fragments of one string have no other identity
      <strong key={index}>{part.slice(2, -2)}</strong>
    ) : (
      part.replaceAll('**', '')
    ),
  );
}

const BULLET = /^\s*[-*•]\s+/;
const NUMBER = /^\s*\d+[.)]\s+/;

export function RichText({ text }: { text: string }) {
  const blocks: { kind: 'p' | 'ul' | 'ol'; lines: string[] }[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^#+\s+/, '');
    if (!line.trim()) {
      blocks.push({ kind: 'p', lines: [] });
      continue;
    }
    const kind = BULLET.test(line) ? 'ul' : NUMBER.test(line) ? 'ol' : 'p';
    const content = line.replace(kind === 'ul' ? BULLET : kind === 'ol' ? NUMBER : '', '');
    const last = blocks.at(-1);
    if (last?.kind === kind && last.lines.length > 0) last.lines.push(content);
    else blocks.push({ kind, lines: [content] });
  }
  return (
    <div className="space-y-2">
      {blocks
        .filter((block) => block.lines.length > 0)
        .map((block, index) => {
          const key = `${block.kind}-${index}`;
          if (block.kind === 'p') return <p key={key}>{inline(block.lines.join(' '))}</p>;
          const List = block.kind;
          return (
            <List
              key={key}
              className={block.kind === 'ul' ? 'list-disc space-y-1 pl-5' : 'list-decimal space-y-1 pl-5'}
            >
              {block.lines.map((line) => (
                <li key={line}>{inline(line)}</li>
              ))}
            </List>
          );
        })}
    </div>
  );
}

/** For speech: the same text without the symbols. */
export function plainText(text: string): string {
  return text
    .replace(/\*\*/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replaceAll('₹', 'rupees ');
}
