/** Where to go after signing in. Only paths on this site: an open redirect here would help phishers. */
export function safeNext(value: string | string[] | undefined, fallback = '/genie'): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return fallback;
  const base = 'https://twiggy.invalid';
  const url = URL.canParse(value, base) ? new URL(value, base) : null;
  return url?.origin === base ? `${url.pathname}${url.search}` : fallback;
}
