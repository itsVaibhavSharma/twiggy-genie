import { expect, type Page, test } from '@playwright/test';

/** Everything a person can do without Genie, so none of it depends on a language model. */

async function startAsGuest(page: Page) {
  await page.goto('/start');
  await page.getByLabel('Your name').fill('Asha');
  await page.getByRole('button', { name: 'Non-vegetarian' }).click();
  await page.getByRole('button', { name: 'Peanut', exact: true }).click();
  await page.getByRole('button', { name: 'Start ordering' }).click();
  await page.waitForURL('**/genie');
}

/** The ticket sits beside the page on a desktop and behind the cart bar on a phone. */
async function openTicket(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole('button', { name: /items?, ₹/ }).click();
  return page.getByRole('region', { name: 'Your cart' }).filter({ visible: true });
}

test('a guest orders from a menu, tracks the order and cancels it', async ({ page, isMobile }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await startAsGuest(page);

  await page.goto('/restaurants/R001');
  await page.getByRole('button', { name: 'Add Mysore Masala Dosa', exact: true }).first().click();
  const ticket = await openTicket(page, isMobile);
  await expect(ticket).toContainText('₹343');
  await ticket.getByRole('button', { name: 'One more Mysore Masala Dosa' }).click();
  await expect(ticket).toContainText('₹686');

  await ticket.getByRole('button', { name: 'Review order' }).click();
  await ticket.getByRole('button', { name: 'Place order, ₹686' }).click();
  await page.waitForURL('**/orders');
  const order = page.getByRole('article').first();
  await expect(order).toContainText('2 × Mysore Masala Dosa');
  // The status moves on its own, without a reload.
  await expect(order.locator('[aria-current=step]')).toContainText('Restaurant accepted', {
    timeout: 20_000,
  });
  await order.getByRole('button', { name: 'Cancel order' }).click();
  await expect(order).toContainText('Cancelled');
  expect(problems).toEqual([]);
});

test('a big order needs a second yes', async ({ page, isMobile }) => {
  await startAsGuest(page);
  await page.request.post('/api/v1/cart/items', { data: { dishId: 'D0001', quantity: 6 } });
  await page.goto('/restaurants');
  const ticket = await openTicket(page, isMobile);
  await ticket.getByRole('button', { name: 'Review order' }).click();
  await ticket.getByRole('button', { name: 'Place order, ₹2,058' }).click();
  await expect(ticket).toContainText('Are you sure?');
  await ticket.getByRole('button', { name: 'Yes, spend ₹2,058' }).click();
  await page.waitForURL('**/orders');
});

test('an unknown page and a stranger’s chat both end politely', async ({ page }) => {
  await startAsGuest(page);
  for (const path of ['/nowhere', '/genie/7edc3158-fc18-473b-9115-98ad339ad683', '/restaurants/R999']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'That is not on the menu' })).toBeVisible();
  }
});
