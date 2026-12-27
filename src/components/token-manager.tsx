'use client';

import { type FormEvent, useState } from 'react';
import { api, messageOf } from '@/lib/api';
import { Copyable } from './copy';
import { useLive } from './live';
import { Button, Input, Notice } from './ui';

export interface TokenRow {
  id: string;
  label: string;
  kind: string;
  createdAt: string;
  lastUsedAt: string | null;
}

const DAY = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
});

export function TokenManager({ initial }: { initial: TokenRow[] }) {
  const { notify } = useLive();
  const [tokens, setTokens] = useState(initial);
  const [label, setLabel] = useState('');
  const [created, setCreated] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const { token } = await api<{ token: string }>('/api/tokens', { method: 'POST', body: { label } });
      setCreated(token);
      setLabel('');
      setTokens((await api<{ tokens: TokenRow[] }>('/api/tokens')).tokens);
    } catch (error) {
      notify(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (token: TokenRow) => {
    try {
      await api(`/api/tokens/${token.id}`, { method: 'DELETE' });
      setTokens((await api<{ tokens: TokenRow[] }>('/api/tokens')).tokens);
      notify(`${token.label} can no longer reach your account.`);
    } catch (error) {
      notify(messageOf(error));
    }
  };

  return (
    <>
      <form onSubmit={create} className="flex gap-2">
        <Input
          value={label}
          required
          maxLength={60}
          aria-label="Token name"
          placeholder="Where will you use it? e.g. Cursor"
          onChange={(event) => setLabel(event.target.value)}
        />
        <Button type="submit" busy={busy} className="shrink-0">
          Create token
        </Button>
      </form>
      {created && (
        <div className="mt-3 space-y-2">
          <Notice tone="info">Copy this now. It is shown only once.</Notice>
          <Copyable value={created} label="token" />
        </div>
      )}
      {tokens.length > 0 && (
        <ul className="mt-6 divide-y divide-line border-line border-y">
          {tokens.map((token) => (
            <li key={token.id} className="flex items-center justify-between gap-4 py-3">
              <span>
                <span className="block font-medium">{token.label}</span>
                <span className="text-[0.9375rem] text-muted">
                  {token.kind === 'oauth' ? 'Signed in' : 'Token'}, added{' '}
                  {DAY.format(new Date(token.createdAt))}
                  {token.lastUsedAt
                    ? `, last used ${DAY.format(new Date(token.lastUsedAt))}`
                    : ', not used yet'}
                </span>
              </span>
              <Button kind="danger" onClick={() => revoke(token)}>
                Disconnect
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
