'use client';

import { History as HistoryIcon, SquarePen, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { api, messageOf } from '@/lib/api';
import { useLive } from '../live';
import { Button, buttonClass } from '../ui';

interface Conversation {
  id: string;
  title: string;
  updatedAt: string;
}

const WHEN = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

export function ChatHeader({ conversationId }: { conversationId: string }) {
  const { notify } = useLive();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [past, setPast] = useState<Conversation[] | null>(null);

  const open = async () => {
    dialog.current?.showModal();
    try {
      setPast((await api<{ conversations: Conversation[] }>('/api/genie/conversations')).conversations);
    } catch (error) {
      dialog.current?.close();
      notify(messageOf(error));
    }
  };

  const remove = async (id: string) => {
    try {
      await api(`/api/genie/conversations/${id}`, { method: 'DELETE' });
      setPast((current) => current?.filter((item) => item.id !== id) ?? null);
      if (id === conversationId) router.push('/genie');
    } catch (error) {
      notify(messageOf(error));
    }
  };

  return (
    <header className="flex shrink-0 items-center justify-end gap-1 px-3 pt-2">
      <Button kind="plain" onClick={open}>
        <HistoryIcon aria-hidden className="size-4" />
        Past chats
      </Button>
      <Link href="/genie" className={buttonClass('plain')}>
        <SquarePen aria-hidden className="size-4" />
        New chat
      </Link>
      <dialog
        ref={dialog}
        aria-labelledby="past-chats"
        className="m-auto max-h-[80dvh] w-[min(32rem,calc(100vw-2rem))] rounded-2xl bg-surface p-6 text-ink backdrop:bg-black/50"
      >
        <h2 id="past-chats" className="display text-xl">
          Past chats
        </h2>
        {past?.length === 0 && <p className="mt-3 text-muted">Chats you have with Genie are kept here.</p>}
        {!past && <p className="animate-wait mt-3 text-muted">Loading</p>}
        <ul className="mt-3 divide-y divide-line">
          {past?.map((item) => (
            <li key={item.id} className="flex items-center gap-2">
              <Link
                href={`/genie/${item.id}`}
                onClick={() => dialog.current?.close()}
                className="min-w-0 flex-1 py-2.5 hover:text-link"
              >
                <span className="block truncate font-medium">{item.title}</span>
                <span className="text-[0.9375rem] text-muted">{WHEN.format(new Date(item.updatedAt))}</span>
              </Link>
              <button
                type="button"
                aria-label={`Delete ${item.title}`}
                onClick={() => remove(item.id)}
                className="grid size-11 place-items-center rounded-lg text-muted hover:text-mirchi"
              >
                <Trash2 aria-hidden className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        <Button kind="quiet" className="mt-4" onClick={() => dialog.current?.close()}>
          Close
        </Button>
      </dialog>
    </header>
  );
}
