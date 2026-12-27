import { hash, verify } from '@node-rs/argon2';
import { and, eq, lt } from 'drizzle-orm';
import type { ProfileInput } from '@/server/commerce/profile';
import { AppError } from '@/server/core/errors';
import { db } from '@/server/db/client';
import { profiles, users } from '@/server/db/schema';

export type User = Pick<typeof users.$inferSelect, 'id' | 'name' | 'email' | 'kind'>;

const publicColumns = { id: users.id, name: users.name, email: users.email, kind: users.kind };

/** OWASP's recommended minimum for Argon2id: 19 MiB, 2 passes, 1 lane. */
const ARGON2 = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function createUser(input: {
  kind: User['kind'];
  name: string;
  profile: ProfileInput;
  credentials?: { email: string; password: string };
}): Promise<User> {
  const { kind, name, profile, credentials } = input;
  const passwordHash = credentials ? await hash(credentials.password, ARGON2) : null;
  return db().transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({ kind, name, email: credentials ? normaliseEmail(credentials.email) : null, passwordHash })
      .onConflictDoNothing({ target: users.email })
      .returning(publicColumns);
    if (!user)
      throw new AppError('EMAIL_TAKEN', 'An account with this email already exists. Try logging in.');
    await tx.insert(profiles).values({ userId: user.id, ...profile });
    return user;
  });
}

/** Turns a guest into a member, keeping their cart, orders and chats. */
export async function claimGuest(
  userId: string,
  { name, email, password }: { name: string; email: string; password: string },
): Promise<User> {
  const passwordHash = await hash(password, ARGON2);
  return db().transaction(async (tx) => {
    const address = normaliseEmail(email);
    const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, address));
    if (taken)
      throw new AppError('EMAIL_TAKEN', 'An account with this email already exists. Try logging in.');
    const [user] = await tx
      .update(users)
      .set({ kind: 'member', name, email: address, passwordHash })
      .where(and(eq(users.id, userId), eq(users.kind, 'guest')))
      .returning(publicColumns);
    if (!user) throw new AppError('FORBIDDEN', 'This account already has an email and password.');
    return user;
  });
}

let decoyHash: Promise<string> | undefined;

export async function authenticate(email: string, password: string): Promise<User> {
  const [row] = await db()
    .select({ ...publicColumns, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.email, normaliseEmail(email)));
  // Verify against a decoy when there is no such user, so timing does not reveal which emails exist.
  decoyHash ??= hash('decoy-password', ARGON2);
  const valid = await verify(row?.passwordHash ?? (await decoyHash), password);
  if (!row?.passwordHash || !valid) {
    throw new AppError('INVALID_CREDENTIALS', 'That email and password do not match.');
  }
  const { passwordHash: _, ...user } = row;
  return user;
}

export async function findUser(id: string): Promise<User | null> {
  const [user] = await db().select(publicColumns).from(users).where(eq(users.id, id));
  return user ?? null;
}

/** Eval users exist for one test run. Everything they own goes with them. */
export async function deleteStaleEvalUsers(olderThan: Date): Promise<void> {
  await db()
    .delete(users)
    .where(and(eq(users.kind, 'eval'), lt(users.createdAt, olderThan)));
}
