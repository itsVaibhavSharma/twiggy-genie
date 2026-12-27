import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { CartDock } from '@/components/cart-dock';
import { Chat } from '@/components/genie/chat';
import { ChatHeader } from '@/components/genie/history';
import type { GenieMessage } from '@/lib/chat-types';
import { requireUser } from '@/server/auth/session';
import { AppError } from '@/server/core/errors';
import { loadMessages } from '@/server/genie/store';

export const metadata: Metadata = { title: 'Genie' };

async function openChat(userId: string, id: string): Promise<GenieMessage[]> {
  if (!z.uuid().safeParse(id).success) notFound();
  try {
    return await loadMessages(userId, id);
  } catch (error) {
    if (error instanceof AppError && error.code === 'CONVERSATION_NOT_FOUND') notFound();
    throw error;
  }
}

/** One route for new and old chats, so giving a new chat its address does not remount it. */
export default async function GeniePage({ params }: { params: Promise<{ id?: string[] }> }) {
  const [user, { id: segments = [] }] = await Promise.all([requireUser(), params]);
  if (segments.length > 1) notFound();
  const [existing] = segments;
  const conversationId = existing ?? crypto.randomUUID();
  const messages = existing ? await openChat(user.id, existing) : [];
  return (
    <>
      <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
        <ChatHeader conversationId={conversationId} />
        <Chat
          key={conversationId}
          conversationId={conversationId}
          initialMessages={messages}
          name={user.name}
        />
      </main>
      <CartDock />
    </>
  );
}
