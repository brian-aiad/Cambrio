import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

async function isolatedPage(browser: Browser, viewport = { width: 390, height: 844 }): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  return { context, page };
}

async function enterName(page: Page, name: string) {
  await page.getByLabel('Your display name').fill(name);
}

async function completeInitialPeek(page: Page) {
  const hold = page.getByRole('button', { name: /hold to peek/i });
  await hold.focus();
  await page.keyboard.down('Space');
  const revealed = page.locator('.peek-hand .playing-card:not(.face-down)');
  await expect(revealed).toHaveCount(2);
  expect((await revealed.evaluateAll((cards) => cards.map((card) => Number((card as HTMLElement).dataset.slot)).sort()))).toEqual([2, 3]);
  await page.keyboard.up('Space');
  await expect(page.locator('.peek-hand .playing-card:not(.face-down)')).toHaveCount(0);
  await expect(page.locator('.waiting-ready, .game-page')).toBeVisible();
}

async function playSafeTurn(pages: Page[]) {
  let active: Page | undefined;
  for (const page of pages) {
    if (await page.locator('.turn-banner.your-turn').isVisible().catch(() => false)) {
      active = page;
      break;
    }
  }
  if (!active) throw new Error('No browser owns the active turn.');
  await active.locator('.deck-card').click();
  await expect(active.locator('.drawn-panel')).toBeVisible();
  await active.getByRole('button', { name: /^discard$/i }).click();
  const skip = active.getByRole('button', { name: /skip ability/i });
  if (await skip.isVisible().catch(() => false)) await skip.click();
}

test('two real browsers complete home, lobby, peek, ending, results, and rematch', async ({ browser }) => {
  test.setTimeout(60_000);
  const host = await isolatedPage(browser);
  const guest = await isolatedPage(browser);
  const waiter = await isolatedPage(browser, { width: 320, height: 568 });
  try {
    await host.page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: () => Promise.reject(new Error('clipboard unavailable')) },
      });
    });
    await host.page.goto('/');
    await enterName(host.page, 'Host Player');
    await host.page.getByLabel('Your display name').press('Enter');
    await expect(host.page).toHaveURL(/\/room\/[A-HJ-NP-Z2-9]{8}$/);
    const code = host.page.url().split('/').at(-1)!;
    await expect(host.page.getByRole('heading', { name: new RegExp(code) })).toBeVisible();
    await host.page.setViewportSize({ width: 320, height: 568 });
    await host.page.getByRole('button', { name: /copy invite link/i }).click();
    await expect(host.page.getByRole('alert')).toContainText(`Share room code ${code}`);
    await expect(host.page.getByRole('button', { name: /try copy again/i })).toBeVisible();
    expect(await host.page.evaluate(() => ({ x: document.documentElement.scrollWidth - window.innerWidth, y: document.documentElement.scrollHeight - window.innerHeight }))).toEqual({ x: 0, y: 0 });
    await expect(host.page.getByRole('button', { name: /invite one more player/i })).toBeInViewport();
    await host.page.setViewportSize({ width: 390, height: 844 });
    await host.page.getByRole('button', { name: /how to play cambrio/i }).click();
    await expect(host.page.getByRole('dialog', { name: /remember\. trade\. stack\./i })).toBeVisible();
    await host.page.keyboard.press('Escape');
    await expect(host.page.getByRole('dialog', { name: /remember\. trade\. stack\./i })).toHaveCount(0);

    await guest.page.addInitScript(() => localStorage.setItem('cambrio:name', 'Guest Player'));
    await guest.page.goto(`/room/${code}`);
    await expect(guest.page.getByText(/guest player \(you\)/i)).toBeVisible();
    await guest.page.getByRole('button', { name: /ready up/i }).click();
    await expect(host.page.getByRole('button', { name: /deal the cards/i })).toBeEnabled();
    await host.page.getByRole('button', { name: /deal the cards/i }).click();

    await Promise.all([completeInitialPeek(host.page), completeInitialPeek(guest.page)]);
    await expect(host.page.locator('.game-page')).toBeVisible();
    for (const playerPage of [host.page, guest.page]) {
      const hiddenOpponentCards = playerPage.locator('.opponent-rail .playing-card');
      await expect(hiddenOpponentCards).toHaveCount(4);
      const exposure = await hiddenOpponentCards.evaluateAll((cards) => cards.map((card) => ({
        label: card.getAttribute('aria-label'),
        title: card.getAttribute('title'),
        cardId: (card as HTMLElement).dataset.cardId,
        hasFace: Boolean(card.querySelector('.card-front, [data-rank]')),
        className: card.className,
      })));
      for (const card of exposure) {
        expect(card.label).toMatch(/^(top left|top right|bottom left|bottom right) card(?:; tap to attempt stack)?$/i);
        expect(card.title).toBe(card.label);
        expect(card.cardId).toMatch(/^[A-Za-z0-9_-]{10,}$/);
        expect(card.hasFace).toBe(false);
        expect(card.className).not.toMatch(/\bred\b/);
      }
    }
    await host.page.getByRole('button', { name: /how to play cambrio/i }).click();
    await expect(host.page.getByText(/Stack before the next draw/i)).toBeVisible();
    await host.page.keyboard.press('Escape');
    await expect(host.page.locator('.game-page')).toBeVisible();

    await waiter.page.goto(`/room/${code}`);
    await enterName(waiter.page, 'Next Player');
    await waiter.page.getByRole('button', { name: /join room/i }).click();
    await expect(waiter.page.getByRole('heading', { name: /round in progress/i })).toBeVisible();
    await expect(waiter.page.getByText('#1')).toBeVisible();
    await expect(waiter.page.getByText('2', { exact: true })).toBeVisible();

    await host.page.getByRole('button', { name: /call cambrio/i }).click();
    await expect(host.page.getByText(/cambrio called/i)).toBeVisible();

    for (let turn = 0; turn < 6; turn += 1) {
      if (await host.page.locator('.results-page').isVisible().catch(() => false)) break;
      await playSafeTurn([host.page, guest.page]);
    }
    await expect(host.page.locator('.results-page')).toBeVisible();
    await expect(guest.page.locator('.results-page')).toBeVisible();
    await expect(host.page.locator('.result-row')).toHaveCount(2);
    await host.page.getByRole('button', { name: /return to lobby/i }).click();
    await expect(host.page.getByRole('heading', { name: new RegExp(code) })).toBeVisible();
    await expect(guest.page.getByRole('button', { name: /ready up/i })).toBeVisible();
    await expect(waiter.page.getByRole('button', { name: /ready up/i })).toBeVisible();
    await expect(host.page.locator('.lobby-player')).toHaveCount(3);
  } finally {
    await Promise.all([host.context.close(), guest.context.close(), waiter.context.close()]);
  }
});

test('guest entry remains usable when browser storage is blocked', async ({ browser }) => {
  const client = await isolatedPage(browser, { width: 390, height: 844 });
  try {
    await client.page.addInitScript(() => {
      const blocked = () => { throw new DOMException('Storage is disabled.', 'SecurityError'); };
      Object.defineProperties(Storage.prototype, {
        getItem: { configurable: true, value: blocked },
        setItem: { configurable: true, value: blocked },
        removeItem: { configurable: true, value: blocked },
      });
    });
    await client.page.goto('/');
    await expect(client.page.getByRole('heading', { name: /know your cards/i })).toBeVisible();
    await enterName(client.page, 'Private Guest');
    await client.page.getByRole('button', { name: /create private room/i }).click();
    await expect(client.page).toHaveURL(/\/room\/[A-HJ-NP-Z2-9]{8}$/);
    await expect(client.page.getByText(/private guest \(you\)/i)).toBeVisible();
  } finally {
    await client.context.close();
  }
});

test('pointer cancellation always conceals the initial private peek', async ({ browser }) => {
  test.setTimeout(45_000);
  const host = await isolatedPage(browser);
  const guest = await isolatedPage(browser);
  try {
    await host.page.goto('/');
    await enterName(host.page, 'Pointer Host');
    await host.page.getByRole('button', { name: /create private room/i }).click();
    await expect(host.page).toHaveURL(/\/room\/[A-HJ-NP-Z2-9]{8}$/);
    const code = host.page.url().split('/').at(-1)!;

    await guest.page.goto(`/room/${code}`);
    await enterName(guest.page, 'Pointer Guest');
    await guest.page.getByRole('button', { name: /join room/i }).click();
    await guest.page.getByRole('button', { name: /ready up/i }).click();
    await host.page.getByRole('button', { name: /deal the cards/i }).click();

    const hold = host.page.getByRole('button', { name: /hold to peek/i });
    await hold.evaluate((element) => element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true })));
    await expect(host.page.locator('.peek-hand .playing-card:not(.face-down)')).toHaveCount(2);
    await host.page.locator('.hold-button').evaluate((element) => element.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true })));
    await expect(host.page.locator('.peek-hand .playing-card:not(.face-down)')).toHaveCount(0);
    await expect(host.page.locator('.waiting-ready')).toBeVisible();

    await completeInitialPeek(guest.page);
    await expect(host.page.locator('.game-page')).toBeVisible();
  } finally {
    await Promise.all([host.context.close(), guest.context.close()]);
  }
});

test('eight seats and a ninth-browser queue fit compact phones and deal without overflow', async ({ browser }) => {
  test.setTimeout(90_000);
  const browsers = await Promise.all(Array.from({ length: 9 }, () => isolatedPage(browser, { width: 320, height: 568 })));
  const players = browsers.slice(0, 8);
  const waiter = browsers[8].page;
  const longNames = [
    "Maximillian O'Neal",
    'WWW-WWWW-WWWW-WWWW',
    'Alexandria-Montg',
    'Jean-Luc Picard',
    'Christopher-Taylor',
    'Maria de la Cruz',
    'Narrow Illianna',
    "O'Connor-Wellington",
  ];
  try {
    const host = players[0].page;
    await host.goto('/');
    await enterName(host, longNames[0]);
    await host.getByRole('button', { name: /create private room/i }).click();
    await expect(host).toHaveURL(/\/room\/[A-HJ-NP-Z2-9]{8}$/);
    const code = host.url().split('/').at(-1)!;

    await Promise.all(players.slice(1).map(async ({ page }, index) => {
      await page.goto(`/room/${code}`);
      await enterName(page, longNames[index + 1]);
      await page.getByRole('button', { name: /join room/i }).click();
      await page.getByRole('button', { name: /ready up/i }).click();
    }));

    await expect(host.locator('.lobby-player')).toHaveCount(8);
    await expect(host.getByText('8/8 seated')).toBeVisible();
    await expect(host.getByRole('button', { name: /deal the cards/i })).toBeInViewport();
    await expect(host.locator('.lobby-player .player-info strong')).toHaveCount(8);
    const lobbyOverflow = await host.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(lobbyOverflow).toBeLessThanOrEqual(1);

    await waiter.goto(`/room/${code}`);
    await enterName(waiter, 'Player 9');
    await waiter.getByRole('button', { name: /join room/i }).click();
    await expect(waiter.getByRole('heading', { name: /table is full/i })).toBeVisible();
    await expect(waiter.getByText('#1')).toBeVisible();
    await expect(waiter.getByText('8', { exact: true })).toBeVisible();
    for (const viewport of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 844, height: 390 },
      { width: 1440, height: 900 },
    ]) {
      await waiter.setViewportSize(viewport);
      const queueOverflow = await waiter.evaluate(() => ({
        x: document.documentElement.scrollWidth - window.innerWidth,
        y: document.documentElement.scrollHeight - window.innerHeight,
      }));
      expect(queueOverflow.x, `queue overflows ${viewport.width}x${viewport.height} horizontally`).toBeLessThanOrEqual(1);
      expect(queueOverflow.y, `queue overflows ${viewport.width}x${viewport.height} vertically`).toBeLessThanOrEqual(1);
      await expect(waiter.getByRole('button', { name: /leave queue/i })).toBeInViewport();
    }
    await waiter.getByRole('button', { name: /leave queue/i }).click();
    await expect(waiter.getByRole('button', { name: /create private room/i })).toBeVisible();

    await host.getByRole('button', { name: /deal the cards/i }).click();
    await Promise.all(players.map(({ page }) => completeInitialPeek(page)));
    await expect(host.locator('.game-page')).toBeVisible();
    const tableOverflow = await host.evaluate(() => ({
      x: document.documentElement.scrollWidth - window.innerWidth,
      y: document.documentElement.scrollHeight - window.innerHeight,
    }));
    expect(tableOverflow.x).toBeLessThanOrEqual(1);
    expect(tableOverflow.y).toBeLessThanOrEqual(1);
  } finally {
    await Promise.all(browsers.map(({ context }) => context.close()));
  }
});

test('spectators see opponent draws staged at that player before discard or replacement', async ({ browser }) => {
  test.setTimeout(45_000);
  for (const decision of ['discard', 'replace'] as const) {
    const north = await isolatedPage(browser);
    const south = await isolatedPage(browser);
    try {
      await north.page.goto('/');
      await enterName(north.page, 'North');
      await north.page.getByRole('button', { name: /create private room/i }).click();
      await expect(north.page).toHaveURL(/\/room\/[A-HJ-NP-Z2-9]{8}$/);
      const code = north.page.url().split('/').at(-1)!;
      await south.page.goto(`/room/${code}`);
      await enterName(south.page, 'South');
      await south.page.getByRole('button', { name: /join room/i }).click();
      await south.page.getByRole('button', { name: /ready up/i }).click();
      await north.page.getByRole('button', { name: /deal the cards/i }).click();
      await Promise.all([completeInitialPeek(north.page), completeInitialPeek(south.page)]);

      const northActs = await north.page.locator('.turn-banner.your-turn').isVisible();
      const actor = northActs ? north.page : south.page;
      const observer = northActs ? south.page : north.page;
      const actorName = northActs ? 'North' : 'South';
      const drawFlight = observer.locator('.card-flight');
      const drawStory = Promise.all([
        expect(drawFlight).toHaveAttribute('data-flight-from', 'Deck'),
        expect(drawFlight).toHaveAttribute('data-flight-to', `${actorName}'s draw`),
      ]);
      await actor.locator('.deck-card').click();
      await drawStory;
      await expect(observer.locator('.decision-owner')).toContainText(actorName);
      await expect(observer.locator('.decision-owner')).toContainText(/drawing|choosing/i);
      await expect(observer.locator('.swap-flight-layer')).toHaveCount(0, { timeout: 1_500 });
      await expect(observer.locator('.opponent-decision-stage')).toBeVisible();
      await expect(observer.locator('.decision-owner')).toContainText('CHOOSING');

      if (decision === 'discard') {
        const discardFlight = observer.locator('.card-flight');
        const discardStory = Promise.all([
          expect(discardFlight).toHaveAttribute('data-flight-from', `${actorName}'s draw`),
          expect(discardFlight).toHaveAttribute('data-flight-to', 'Discard'),
        ]);
        await actor.getByRole('button', { name: /^discard$/i }).click();
        await discardStory;
        await expect(observer.locator('.decision-owner')).toContainText('DISCARDING');
      } else {
        const flights = observer.locator('.card-flight');
        const replaceStory = Promise.all([
          expect(flights).toHaveCount(2),
          expect(flights.nth(0)).toHaveAttribute('data-flight-from', `${actorName} TL`),
          expect(flights.nth(0)).toHaveAttribute('data-flight-to', 'Discard'),
          expect(flights.nth(1)).toHaveAttribute('data-flight-from', `${actorName}'s draw`),
          expect(flights.nth(1)).toHaveAttribute('data-flight-to', `${actorName} TL`),
        ]);
        await actor.locator('.self-zone .playing-card').first().click();
        await replaceStory;
        for (const viewer of [actor, observer]) {
          const cue = viewer.locator('.table-action-cue.replace');
          await expect(cue).toHaveAttribute('data-source-slot', '0');
          await expect(cue).toContainText(actorName + ' TL');
          await expect(viewer.locator('[role="status"]').filter({ hasText: /replaced a card.*top left to Discard/i })).toHaveCount(1);
        }
        await expect(observer.locator('.decision-owner')).toContainText('SWAPPING');
      }
      await expect(observer.locator('.swap-flight-layer')).toHaveCount(0, { timeout: 2_000 });
      await expect(observer.locator('.opponent-decision-stage')).toHaveCount(0, { timeout: 2_000 });
    } finally {
      await Promise.all([north.context.close(), south.context.close()]);
    }
  }
});
