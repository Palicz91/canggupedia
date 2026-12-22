import { test, expect } from '@playwright/test';

/**
 * The user-visible half of the opening-hours fix.
 *
 * The parser is unit-tested in test/hours.test.ts; this proves a visitor sees the result on the
 * card, without a click (the hours moved out of the MORE popup on 2026-12-22).
 */
test.describe('venue opening hours', () => {
  const DAYS = [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday',
  ];

  async function venueCard(page: import('@playwright/test').Page, name: string) {
    await page.goto('/canggu/food');
    return page.locator('div.p-6').filter({ has: page.getByRole('heading', { name }) }).first();
  }

  test('a pasted Google week renders as a day-by-day list', async ({ page }) => {
    // Billy Ho's hours were pasted straight out of Google as one tab-separated line.
    const card = await venueCard(page, 'Billy Ho');

    const hours = card.locator('dl');
    await expect(hours).toBeVisible();

    for (const day of DAYS) {
      await expect(hours.getByText(day, { exact: true })).toBeVisible();
    }
    await expect(hours.getByText('11.00 am–11.00 pm').first()).toBeVisible();

    // The run-on line this replaced had the day names and times jammed together.
    await expect(card.getByText(/Monday\s+11\.00 am–11\.00 pm\s+Tuesday/)).toHaveCount(0);
  });

  test('a simple all-week range is left exactly as it was', async ({ page }) => {
    // Avocado Factory stores "10:00 AM – 10:00 PM" — no day names, so it must not be turned
    // into a table. This is the guard for the other 50 venues with hand-typed hours.
    const card = await venueCard(page, 'Avocado Factory');

    await expect(card.getByText('Opening Hours:')).toBeVisible();
    await expect(card.getByText('10:00 AM – 10:00 PM')).toBeVisible();
    await expect(card.locator('dl')).toHaveCount(0);
  });
});
