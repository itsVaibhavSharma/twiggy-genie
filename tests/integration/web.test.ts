import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { POST as claim } from '@/app/api/auth/claim/route';
import { POST as guest } from '@/app/api/auth/guest/route';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as logout } from '@/app/api/auth/logout/route';
import { POST as signup } from '@/app/api/auth/signup/route';
import { POST as evalToken } from '@/app/api/eval/token/route';
import { GET as readProfile, PUT as writeProfile } from '@/app/api/profile/route';
import { DELETE as revokeToken } from '@/app/api/tokens/[id]/route';
import { POST as createToken, GET as listTokens } from '@/app/api/tokens/route';
import { POST as addToCart } from '@/app/api/v1/cart/items/route';
import { GET as readCart } from '@/app/api/v1/cart/route';
import { POST as checkout } from '@/app/api/v1/checkout/route';
import { PUT as groupItem } from '@/app/api/v1/groups/[code]/items/[dishId]/route';
import { POST as joinGroup } from '@/app/api/v1/groups/[code]/join/route';
import { GET as readGroup } from '@/app/api/v1/groups/[code]/route';
import { POST as openGroup } from '@/app/api/v1/groups/route';
import { POST as placeOrder } from '@/app/api/v1/orders/route';
import { POST as decide } from '@/app/oauth/decision/route';
import { newProfile } from '@/components/profile-fields';
import { safeNext } from '@/lib/safe-next';
import { exchangeToken, registerClient } from '@/server/auth/oauth';
import { verifyToken } from '@/server/auth/tokens';
import { openBrowser } from '../support/browser';
import { startDatabase } from '../support/database';

vi.mock('next/headers', async () => (await import('../support/browser')).cookiesMock);
vi.mock('react', async () => (await import('../support/browser')).reactMock());

let stop: () => Promise<void>;
beforeAll(async () => {
  ({ stop } = await startDatabase());
});
afterAll(() => stop());

const profile = { ...newProfile('Bengaluru'), diet: 'nonveg' as const };
const account = (email: string) => ({ name: 'Asha', email, password: 'correct horse battery', profile });

async function guestBrowser(overrides: object = {}) {
  const browser = openBrowser();
  const { json } = await browser(guest, { body: { name: 'Asha', profile: { ...profile, ...overrides } } });
  return { browser, user: json.user as { id: string } };
}

describe('accounts', () => {
  it('sign up, log out and log in again', async () => {
    const browser = openBrowser();
    expect((await browser(readProfile)).status).toBe(401);
    expect((await browser(signup, { body: account('asha@example.com') })).status).toBe(201);
    expect((await browser(readProfile)).json.profile).toMatchObject({ city: 'Bengaluru', diet: 'nonveg' });
    await browser(logout, { body: {} });
    expect((await browser(readProfile)).status).toBe(401);
    const wrong = await browser(login, { body: { email: 'asha@example.com', password: 'wrong password' } });
    const nobody = await browser(login, {
      body: { email: 'nobody@example.com', password: 'wrong password' },
    });
    expect(wrong.json).toEqual(nobody.json);
    const right = { email: ' Asha@Example.com ', password: 'correct horse battery' };
    expect((await browser(login, { body: right })).status).toBe(200);
    expect((await browser(readProfile)).status).toBe(200);
  });

  it('are unique per email, also for a guest who saves their account', async () => {
    await openBrowser()(signup, { body: account('taken@example.com') });
    expect((await openBrowser()(signup, { body: account('TAKEN@example.com') })).json.error.code).toBe(
      'EMAIL_TAKEN',
    );

    const { browser, user } = await guestBrowser();
    await browser(addToCart, { body: { dishId: 'D0001' } });
    const { profile: _, ...taken } = account('taken@example.com');
    expect((await browser(claim, { body: taken })).json.error.code).toBe('EMAIL_TAKEN');
    const saved = await browser(claim, { body: { ...taken, email: 'mine@example.com' } });
    expect(saved.json.user).toMatchObject({ id: user.id, kind: 'member' });
    expect((await browser(readCart)).json.cart.itemCount).toBe(1);
    expect((await browser(claim, { body: { ...taken, email: 'other@example.com' } })).status).toBe(403);
  });

  it('cannot be driven from another site', async () => {
    const { browser } = await guestBrowser();
    const attack = await browser(addToCart, { body: { dishId: 'D0001' }, origin: 'https://evil.example' });
    expect(attack.status).toBe(403);
    expect((await browser(readCart)).json.cart.itemCount).toBe(0);
  });

  it('reject an address outside the chosen city', async () => {
    const { browser } = await guestBrowser();
    const moved = await browser(writeProfile, { body: { ...profile, lat: 51.5, lng: -0.15 } });
    expect(moved.status).toBe(400);
  });

  it.each(['//evil.example', 'https://evil.example', '/\\evil.example', 'javascript:alert(1)', undefined])(
    'never send people to %s after login',
    (next) => expect(safeNext(next)).toBe('/genie'),
  );
});

describe('eval tokens', () => {
  it('create a fresh user from the documented body', async () => {
    const browser = openBrowser();
    const body = { diet: 'jain', allergens: ['peanut', 'soy'], city: 'Pune', budget: 500 };
    const [one, two] = [await browser(evalToken, { body }), await browser(evalToken, { body })];
    expect(one.status).toBe(200);
    const [first, second] = [await verifyToken(one.json.token), await verifyToken(two.json.token)];
    expect(first?.userId).toBeTruthy();
    expect(first?.userId).not.toBe(second?.userId);
  });

  it('reject a misspelt diet instead of guessing', async () => {
    expect((await openBrowser()(evalToken, { body: { diet: 'vgn', city: 'Pune' } })).status).toBe(400);
  });
});

describe('personal tokens', () => {
  it('work until they are revoked, and only their owner can revoke them', async () => {
    const { browser } = await guestBrowser();
    const { json } = await browser(createToken, { body: { label: 'Cursor' } });
    expect(await verifyToken(json.token)).toBeTruthy();
    const listed = await browser(listTokens);
    expect(JSON.stringify(listed.json)).not.toContain(json.token);

    const stranger = (await guestBrowser()).browser;
    await stranger(revokeToken, { params: { id: json.id } });
    expect(await verifyToken(json.token)).toBeTruthy();
    await browser(revokeToken, { params: { id: json.id } });
    expect(await verifyToken(json.token)).toBeFalsy();
  });
});

describe('connecting an assistant with OAuth', () => {
  const redirectUri = 'https://assistant.example/callback';
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');

  async function approve(decision: 'allow' | 'deny' = 'allow') {
    const client = await registerClient({ client_name: 'Assistant', redirect_uris: [redirectUri] });
    const { browser, user } = await guestBrowser();
    const form = {
      client_id: client.client_id,
      redirect_uri: redirectUri,
      response_type: 'code',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: 'xyz',
      decision,
    };
    const response = await browser(decide, { form });
    const location = new URL(response.headers.get('location') ?? '');
    const redeem = (overrides: object = {}) =>
      exchangeToken({
        grant_type: 'authorization_code',
        client_id: client.client_id,
        code: location.searchParams.get('code'),
        redirect_uri: redirectUri,
        code_verifier: verifier,
        ...overrides,
      });
    return { client, browser, user, form, response, location, redeem };
  }

  it('ends in a working token for the user who approved', async () => {
    const { response, location, redeem, user, client, browser } = await approve();
    expect(response.status).toBe(303);
    expect(location.origin + location.pathname).toBe(redirectUri);
    expect(location.searchParams.get('state')).toBe('xyz');
    const tokens = await redeem();
    expect((await verifyToken(tokens.access_token))?.userId).toBe(user.id);
    await expect(redeem()).rejects.toThrow('invalid or has expired');

    const refresh = (token: string) =>
      exchangeToken({ grant_type: 'refresh_token', client_id: client.client_id, refresh_token: token });
    const next = await refresh(tokens.refresh_token);
    // Replaying a used refresh token means it leaked, so the whole chain ends.
    await expect(refresh(tokens.refresh_token)).rejects.toThrow('already used');
    await expect(refresh(next.refresh_token)).rejects.toThrow('already used');

    const [row] = (await browser(listTokens)).json.tokens;
    await browser(revokeToken, { params: { id: row.id } });
    expect(await verifyToken(next.access_token)).toBeFalsy();
  });

  it('needs the right PKCE verifier', async () => {
    const { redeem } = await approve();
    await expect(redeem({ code_verifier: 'x'.repeat(43) })).rejects.toThrow('invalid or has expired');
  });

  it('tells the assistant when the user says no', async () => {
    const { location } = await approve('deny');
    expect(location.searchParams.get('error')).toBe('access_denied');
    expect(location.searchParams.has('code')).toBe(false);
  });

  it('never redirects to an address the app did not register', async () => {
    const { browser, form } = await approve();
    const tampered = await browser(decide, { form: { ...form, redirect_uri: 'https://evil.example/' } });
    expect(tampered.status).toBe(400);
    expect(tampered.headers.get('location')).toBeNull();
    await expect(registerClient({ redirect_uris: ['javascript:alert(1)'] })).rejects.toThrow();
  });
});

describe('group orders', () => {
  it('let a friend add their own dishes, within their own diet', async () => {
    const { browser: host } = await guestBrowser();
    expect((await host(openGroup, { body: {} })).json.error.code).toBe('CART_EMPTY');
    await host(addToCart, { body: { dishId: 'D0001' } });
    const { code } = (await host(openGroup, { body: {} })).json;

    const friend = openBrowser();
    const outsider = await friend(groupItem, { params: { code, dishId: 'D0002' }, body: { quantity: 1 } });
    expect(outsider.status).toBe(401);
    await friend(joinGroup, { params: { code }, body: { name: 'Ravi', diet: 'veg', allergens: ['dairy'] } });
    const { json } = await friend(readGroup, { params: { code } });
    expect(json.me).toEqual({ name: 'Ravi' });
    expect(JSON.stringify(json)).not.toContain('MG Road');

    const safe = json.menu.find((dish: { blockedReason: string | null }) => !dish.blockedReason);
    const unsafe = json.menu.find((dish: { allergens: string[] }) => dish.allergens.includes('dairy'));
    if (unsafe) {
      const refused = await friend(groupItem, { params: { code, dishId: unsafe.id }, body: { quantity: 1 } });
      expect(refused.json.error.code).toBe('ALLERGEN_CONFLICT');
    }

    // The host previews, then the friend adds something: that preview must no longer be good for an order.
    const preview = (await host(checkout, { body: {} })).json;
    await friend(groupItem, { params: { code, dishId: safe.id }, body: { quantity: 2 } });
    const stale = await host(placeOrder, { body: { confirmationId: preview.confirmation.id } });
    expect(stale.json.error.code).toBe('CART_CHANGED');

    const { lines } = (await host(readCart)).json.cart;
    expect(lines.find((line: { addedBy: string | null }) => line.addedBy === 'Ravi')).toMatchObject({
      quantity: 2,
    });
    const again = (await host(checkout, { body: {} })).json;
    expect((await host(placeOrder, { body: { confirmationId: again.confirmation.id } })).json.placed).toBe(
      true,
    );
    expect((await friend(readGroup, { params: { code } })).json.group?.lines ?? []).toEqual([]);
  });
});
