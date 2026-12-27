import { cookies } from 'next/headers';
import { env } from '@/server/core/env';

const name = (code: string) => `twiggy_group_${code}`;

export async function readMemberToken(code: string): Promise<string | undefined> {
  return (await cookies()).get(name(code))?.value;
}

export async function writeMemberToken(code: string, token: string): Promise<void> {
  (await cookies()).set(name(code), token, {
    httpOnly: true,
    secure: env().APP_URL.startsWith('https://'),
    sameSite: 'lax',
    path: '/',
    maxAge: 3 * 60 * 60,
  });
}
