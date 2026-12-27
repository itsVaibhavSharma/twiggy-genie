import { and, asc, count, desc, eq, sql } from 'drizzle-orm';
import type { StoredMessage } from '@/lib/chat-types';
import { AppError } from '@/server/core/errors';
import { db } from '@/server/db/client';
import { agentRuns, conversations, messages } from '@/server/db/schema';
import { type ConversationConstraints, NO_CONSTRAINTS } from './constraints';

const TITLE_LENGTH = 60;

/** Fetches the conversation, creating it on the first message. Someone else's id is simply not found. */
export async function openConversation(userId: string, id: string, firstText: string) {
  const title =
    firstText.length > TITLE_LENGTH ? `${firstText.slice(0, TITLE_LENGTH - 1).trimEnd()}…` : firstText;
  await db()
    .insert(conversations)
    .values({ id, userId, title, constraints: NO_CONSTRAINTS })
    .onConflictDoNothing({ target: conversations.id });
  return findConversation(userId, id);
}

async function findConversation(userId: string, id: string) {
  const [row] = await db()
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
  if (!row) throw new AppError('CONVERSATION_NOT_FOUND', 'This conversation does not exist.');
  return row;
}

export async function listConversations(userId: string) {
  return db()
    .select({ id: conversations.id, title: conversations.title, updatedAt: conversations.updatedAt })
    .from(conversations)
    .where(eq(conversations.userId, userId))
    .orderBy(desc(conversations.updatedAt))
    .limit(50);
}

export async function loadMessages(userId: string, conversationId: string): Promise<StoredMessage[]> {
  await findConversation(userId, conversationId);
  return db()
    .select({ id: messages.id, role: messages.role, parts: messages.parts })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.createdAt));
}

export async function saveMessage(conversationId: string, message: StoredMessage): Promise<void> {
  if (message.role === 'system') throw new Error('System messages are never stored');
  await db()
    .insert(messages)
    .values({ id: message.id, conversationId, role: message.role, parts: message.parts })
    .onConflictDoNothing({ target: messages.id });
}

export async function saveConstraints(id: string, constraints: ConversationConstraints): Promise<void> {
  await db()
    .update(conversations)
    .set({ constraints, updatedAt: new Date() })
    .where(eq(conversations.id, id));
}

export async function deleteConversation(userId: string, id: string): Promise<void> {
  await db()
    .delete(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
}

export async function recordRun(run: typeof agentRuns.$inferInsert): Promise<void> {
  await db().insert(agentRuns).values(run);
}

export async function runsToday(userId: string): Promise<number> {
  const [row] = await db()
    .select({ runs: count() })
    .from(agentRuns)
    .where(and(eq(agentRuns.userId, userId), sql`${agentRuns.createdAt} > now() - interval '1 day'`));
  return row?.runs ?? 0;
}
