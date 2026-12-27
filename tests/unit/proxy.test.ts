import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const site = { APP_URL: 'https://twiggy.example' };
vi.mock('@/server/core/env', () => ({ env: () => site }));
const { proxy } = await import('@/proxy');

const visit = (host: string, proto: string) =>
  proxy(
    new NextRequest(`http://${host}/orders?tab=1`, { headers: { host, 'x-forwarded-proto': proto } }),
  ).headers.get('location');

describe('http visitors', () => {
  afterEach(() => {
    site.APP_URL = 'https://twiggy.example';
  });

  it('are sent to https on the public host, keeping the path', () => {
    expect(visit('twiggy.example', 'http')).toBe('https://twiggy.example/orders?tab=1');
  });

  it('are left alone when already on https, on localhost, or when the site itself is http', () => {
    expect(visit('twiggy.example', 'https')).toBeNull();
    expect(visit('localhost:3000', 'http')).toBeNull();
    site.APP_URL = 'http://twiggy.example';
    expect(visit('twiggy.example', 'http')).toBeNull();
  });
});
