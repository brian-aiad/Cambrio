import { expect, test } from '@playwright/test';

test('incomplete invites stay in the form and full URLs join a real private table', async ({ browser, page }) => {
  await page.goto('/');
  await page.getByLabel('Your display name').fill('River');
  const field = page.getByLabel('Room code');
  await field.fill('ABCD');
  await field.press('Enter');
  await expect(page.getByRole('alert')).toContainText('8 characters');
  await page.getByLabel('Your display name').press('Enter');
  await expect(page.locator('.lobby')).toHaveCount(0);
  const host = await browser.newPage();
  try {
    await host.goto('/');
    await host.getByLabel('Your display name').fill('Alex');
    await host.getByRole('button', { name: /create private room/i }).click();
    await host.waitForURL('**/room/*');
    await field.fill(host.url());
    await field.press('Enter');
    await expect(page.locator('.lobby-player')).toHaveCount(2);
    await expect(host.locator('.lobby-player')).toHaveCount(2);
  } finally { await host.close(); }
});

test('solo practice plays to a scored finish and rematches without creating a room', async ({ page }) => {
  test.setTimeout(65000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Solo practice' }).click();
  const hold = page.locator('.hold-button');
  await hold.focus();
  await page.keyboard.down('Space');
  await expect(page.locator('.peek-hand .card-front')).toHaveCount(2);
  await page.keyboard.up('Space');
  await page.locator('.cambio-button').click();
  const action = page.locator('.deck-card:enabled,.discard-drawn:enabled,.selecting-prompt button:enabled,.power-choice button:enabled,.transfer-mode .self-zone .playing-card:enabled,.results-page').first();
  for (let n = 0; n < 15; n++) {
    await action.waitFor({ timeout: 20000 });
    if (await page.locator('.results-page').count()) break;
    await action.click();
  }
  await expect(page.locator('.result-row')).toHaveCount(2);
  await expect(page.locator('.result-row.winner').first()).toBeVisible();
  await page.getByRole('button', { name: 'Practice again' }).click();
  await expect(hold).toBeVisible();
  await page.getByRole('button', { name: 'Exit practice' }).click();
  await expect(page.getByLabel('Your display name')).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test('a pending gift blocks the next draw without exposing transfer instructions', async ({ page }) => {
  await page.goto('/__visual-audit?scene=transfer-observer&players=3');
  await expect(page.locator('.deck-card')).toBeDisabled();
  await expect(page.locator('.turn-banner')).toContainText('Card transfer');
  await expect(page.locator('.transfer-prompt,.transfer-recipient,.draw-ready')).toHaveCount(0);
  await expect(page.locator('.cambio-button')).toBeEnabled();
});

test('drawn points and the discard power remain clear of visible piles', async ({ page }) => {
  for (const [width, height] of [[320, 568], [390, 844], [568, 320], [844, 390], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/__visual-audit?scene=drawn&players=4');
    await expect(page.locator('.draw-value')).toContainText(/10 pts.*Peek at rival/);
    const collisions = await page.locator('.drawn-panel').evaluate(panel => {
      const box = panel.getBoundingClientRect();
      const piles = document.querySelector('.pile-zone')!;
      return [document.querySelector('.self-zone .hand-cards')!, ...(getComputedStyle(piles).opacity === '0' ? [] : [piles])]
        .filter(node => {
          const other = node.getBoundingClientRect();
          return other.left < box.right && box.left < other.right && other.top < box.bottom && box.top < other.bottom;
        }).map(node => node.className);
    });
    expect(collisions, String(width)).toEqual([]);
  }
});
