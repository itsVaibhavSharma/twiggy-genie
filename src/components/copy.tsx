'use client';

import { Check, Copy as CopyIcon } from 'lucide-react';
import { useState } from 'react';
import { cx } from './ui';

export function Copyable({ value, label, className }: { value: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const Icon = copied ? Check : CopyIcon;
  return (
    <div className={cx('flex items-start gap-1 rounded-lg border border-line bg-ground', className)}>
      <pre className="min-w-0 flex-1 overflow-x-auto px-3 py-2.5 font-ticket text-[0.9375rem]">{value}</pre>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? 'Copied' : `Copy ${label}`}
        className="grid size-11 shrink-0 place-items-center text-muted hover:text-ink"
      >
        <Icon aria-hidden className="size-4" />
      </button>
    </div>
  );
}
