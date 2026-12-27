import { expect, test } from '@playwright/test';

test('the walkthrough runs every call and gets the refusals it promises', async ({ page }) => {
  await page.goto('/walkthrough');
  await page.getByRole('button', { name: 'Run all ten calls' }).click();
  await expect(page.getByText('That was ten real calls.')).toBeVisible({ timeout: 30_000 });

  const calls = page.getByRole('listitem');
  await expect(calls).toHaveCount(10);
  await expect(page.getByText('Refused', { exact: true })).toHaveCount(3);
  await calls.nth(3).getByRole('button').click();
  await expect(calls.nth(3)).toContainText('ALLERGEN_CONFLICT');
  await calls.nth(2).getByRole('button').click();
  await expect(calls.nth(2).getByLabel('Response')).toContainText('Dosa Junction 7');
  await expect(calls.nth(2).getByLabel('Response')).not.toContainText('IMPORTANT');
});
