/* global document, window, MutationObserver, requestAnimationFrame, innerWidth, innerHeight */
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const base = process.env.CAMBRIO_AUDIT_URL;
if (!base || new URL(base).origin !== base)
  throw new Error('Set CAMBRIO_AUDIT_URL to the Cambrio origin to run an eight-player game.');
const dir = 'output/playwright/eight-' + Date.now();
await mkdir(dir, { recursive: true });
const names = ['Sky', 'Robin', 'Jules', 'Sam', 'Remy', 'Mo', 'Kai', 'Jo'];
const sizes = [
  [390, 844],
  [320, 568],
  [430, 932],
  [844, 390],
  [768, 1024],
  [1440, 900],
  [375, 667],
  [412, 915],
];
const browser = await chromium.launch();
const pages = [];
const streams = [];
const started = Date.now();
const errors = [],
  timings = [],
  routes = [],
  requests = [],
  issues = [],
  actions = [],
  known = new Map();
const powers = new Set(),
  owners = new Set();
const all = (fn) => Promise.all(pages.map(fn));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const shot = (page, label) => page.screenshot({ path: dir + '/' + label + '.png', fullPage: true });
let turns = 0,
  offline = false,
  penalty = false,
  transfer = false,
  ownStack = false,
  rematch = false;
console.log(dir);

async function guest(i, url) {
  const [width, height] = sizes[i] ?? sizes[0];
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 1000 });
  page.setDefaultTimeout(14000);
  page.on('pageerror', (e) => errors.push([i, e.message.slice(0, 150)]));
  page.on('response', (response) => {
    if (response.url().endsWith('/api/signal')) streams.push([i, response.status(), Date.now() - started, response.headers()['x-cambrio-stream']]);
  });
  page.on('requestfinished', (req) => {
    if (!req.url().endsWith('/api/realtime')) return;
    const body = req.postDataJSON();
    requests.push([i, body.payload?.type ?? 'sync', Math.round(req.timing().responseEnd)]);
  });
  await page.addInitScript(() => {
    const samples = (window.samples = []);
    const flights = (window.flights = []);
    let last = '',
      frame = 0,
      previous = 0;
    const tick = (now) => {
      if (previous && document.querySelector('.card-flight')) samples.push(Math.round(now - previous));
      previous = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    new MutationObserver(() => {
      const flight = document.querySelector('.swap-flight-layer');
      if (flight && flight !== last) {
        last = flight;
        flights.push(flight.className);
      }
      const drawn = document.querySelector('.drawn-panel:not(.is-resolving),.opponent-decision-stage:not(.departing-draw)');
      const discard = document.querySelector('.current-discard [data-card-id]')?.dataset.cardId;
      const state = (drawn ? 'draw' : 'idle') + (discard ?? '');
      if (state !== frame) {
        frame = state;
        window.observation = { at: Date.now(), discard, drawn: Boolean(drawn) };
      }
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'data-card-id'] });
  });
  await page.goto(url);
  await page.locator('.connection.online').waitFor();
  await page.getByLabel('Your display name').fill(names[i] ?? 'Lee');
  await page.getByRole('button', { name: i ? 'Join room' : 'Create private room' }).click();
  await page.waitForURL('**/room/*');
  return page;
}

async function click(page, selector) {
  const locator = page.locator(selector).first();
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith('/api/realtime') &&
      r.request().postDataJSON()?.operation === 'action' &&
      (selector !== '.lobby-footer button' || r.request().postDataJSON()?.payload.type === 'ROOM_READY'),
  );
  const [result] = await Promise.all([response, locator.click()]);
  const { ack } = await result.json();
  const action = result.request().postDataJSON().payload.type;
  actions.push([pages.indexOf(page), action, ack.outcome ?? ack.code ?? 'ok']);
  assert(ack.ok, action + ' ' + ack.code);
  return ack;
}
async function geometry(label) {
  const checks = await all((p) =>
    p.evaluate(() => {
      const bad = [];
      if (
        document.documentElement.scrollWidth > innerWidth + 1 ||
        (document.querySelector('.game-page') && document.documentElement.scrollHeight > innerHeight + 1)
      )
        bad.push('overflow');
      for (const el of document.querySelectorAll(
        '.deck-card,.current-discard,.self-zone .playing-card,.opponent-rail .playing-card,.drawn-panel,.interaction-prompt,.cambio-button,.dense-target-panel,.stack-hint',
      )) {
        const r = el.getBoundingClientRect();
        if (r.width && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1))
          bad.push('clip ' + el.classList[0]);
        if (el.matches('button:enabled') && !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
          bad.push('covered ' + el.classList[0]);
      }
      return [...new Set(bad)];
    }),
  );
  checks.forEach((bad, i) => {
    if (bad.length) issues.push([label, i, bad]);
  });
}

async function observe(actor, type, start, old) {
  const results = await all(async (p) => {
    if (type === 'draw') await p.locator(p === actor ? '.drawn-panel' : '.opponent-decision-stage').waitFor();
    else
      await p.waitForFunction((old) => {
        const id = document.querySelector('.current-discard [data-card-id]')?.dataset.cardId;
        return id && id !== old;
      }, old);
    return p.evaluate(() => {
      const obs = window.observation;
      const shown = document.querySelectorAll('.drawn-panel .card-front').length;
      return { ...obs, shown };
    });
  });
  if (type === 'draw') results.forEach((r, i) => assert.equal(r.shown, pages[i] === actor ? 1 : 0));
  else assert.equal(new Set(results.map((r) => r.discard)).size, 1);
  const times = results.map((r) => r.at - start);
  timings.push({ type, seat: pages.indexOf(actor), times, spread: Math.max(...times) - Math.min(...times) });
}

async function usePower(actor, turn) {
  const prompt = actor.locator('.selecting-prompt');
  if (!(await prompt.count())) return;
  const kind = (await prompt.locator('.ability-chip').textContent()).trim();
  // A stack may already have replaced the discard caption.
  const caption = actor.locator('.table-action-cue.discard');
  const displayed = await caption.evaluateAll((items) => items.map((item) => ({
    power: item.querySelector('small').textContent,
    clipped: [...item.querySelectorAll('strong, small > span')].some((line) => line.scrollWidth > line.clientWidth + 1),
  })));
  for (const value of displayed) assert.deepEqual(value, { power: kind, clipped: false });
  await wait(260);
  await geometry('power ' + kind);
  if (powers.has(kind) && !/black king/i.test(kind)) {
    await click(actor, '.selecting-prompt button');
    return;
  }
  await shot(actor, 'power-' + turn);
  for (let step = 0; step < 2 && (await prompt.count()); step++) {
    if (await actor.locator('.target-focus-control').count()) {
      await actor.locator('.target-focus-control').first().click();
      await actor.locator('.dense-target-cards').waitFor();
      await actor.locator('.dense-target-panel header button').click();
      await actor.locator('.dense-target-panel').waitFor({ state: 'detached' });
      await actor.locator('.target-focus-control').last().click();
      await wait(220);
      await shot(actor, 'focus-' + turn);
      const timerVisible = await actor.locator('.countdown').evaluate((timer) => {
        const box = timer.getBoundingClientRect();
        const table = timer.closest('.game-page').getBoundingClientRect();
        return box.top >= table.top && box.bottom <= table.bottom;
      });
      assert(timerVisible, 'The turn timer slipped behind the toolbar during targeting.');
      await click(actor, '.dense-target-cards .playing-card:enabled');
    } else await click(actor, '.playing-card.target-option:enabled');
    await wait(180);
  }
  if (await actor.locator('.power-prompt').count()) {
    const hold = actor.locator('.power-hold');
    await hold.focus();
    const faces = actor.locator('.player-hand .card-front');
    assert.equal(await faces.count(), 0);
    await actor.keyboard.down('Space');
    await faces.first().waitFor();
    assert.equal(await faces.count(), /black king/i.test(kind) ? 2 : 1);
    await Promise.all(pages.filter((p) => p !== actor).map(async (p) => assert.equal(await p.locator('.player-hand .card-front').count(), 0)));
    await actor.keyboard.up('Space');
    await faces.first().waitFor({ state: 'detached' });
    if (/black king/i.test(kind)) {
      await actor.locator('.power-choice').waitFor();
      await click(actor, powers.has(kind) ? '.power-choice button:last-of-type' : '.power-choice .primary');
    }
    await actor.locator('.power-prompt').waitFor({ state: 'detached' });
  }
  powers.add(kind);
}

async function readSource(card) {
  return card.evaluate((el) => ({
    player: el.parentElement.dataset.playerId,
    slot: el.dataset.slot,
    label: el.closest('.player-hand').querySelector('.seat-identity b').textContent + ' ' + el.parentElement.dataset.position,
  }));
}

async function checkSource(kind, source, actor) {
  const views = await all((p) => p.locator('.table-action-cue.' + kind).evaluate((el) => {
    const label = el.querySelector('.cue-endpoint');
    return {
      player: el.dataset.sourcePlayer,
      slot: el.dataset.sourceSlot,
      label: label.textContent,
      visible: label.getBoundingClientRect().width > 0 && label.scrollWidth <= label.clientWidth + 1,
    };
  }));
  for (const view of views) assert.deepEqual(view, { ...source, visible: true });
  routes.push({ kind, seat: pages.indexOf(actor), slot: source.slot, label: source.label, viewers: views.length });
}

async function stack(actor, turn) {
  const top = await actor.locator('.current-discard .playing-card').getAttribute('aria-label');
  const rank = top.split(' of ')[0];
  const cards = await all((p) => p.locator('.self-zone [data-card-id]').evaluateAll((list) => list.map((c) => c.dataset.cardId)));
  const targets = cards.flatMap((hand, i) => hand.filter((id) => known.has(id)).map((id) => ({ id, i, rank: known.get(id) })));
  const miss = targets.find((c) => c.rank !== rank && pages[c.i] !== actor);
  if (!penalty && miss) {
    const p = pages[miss.i];
    const result = await click(p, '.self-zone [data-card-id="' + miss.id + '"]');
    assert.equal(result.outcome, 'stack_wrong');
    await p.locator('.stack-result.wrong').waitFor();
    await wait(480);
    await shot(p, 'penalty');
    penalty = true;
  }
  const hit = targets.find((c) => c.rank === rank && pages[c.i] !== actor);
  if (!hit) return;
  const source = await readSource(pages[hit.i].locator('.self-zone [data-card-id="' + hit.id + '"]'));
  if (!transfer) {
    const p = pages.find((candidate, i) => candidate !== actor && i !== hit.i);
    const result = await click(p, '.opponent-rail [data-card-id="' + hit.id + '"]');
    assert.equal(result.outcome, 'stack_success');
    await p.locator('.transfer-prompt').waitFor();
    await checkSource('stack', source, p);
    await wait(600);
    await shot(p, 'gift-' + turn);
    await geometry('gift');
    const gift = await readSource(p.locator('.self-zone .playing-card.interactive').first());
    await click(p, '.self-zone .playing-card.interactive');
    await checkSource('transfer', gift, p);
    await p.locator('.transfer-prompt').waitFor({ state: 'detached' });
    transfer = true;
  } else if (!ownStack) {
    const result = await click(pages[hit.i], '.self-zone [data-card-id="' + hit.id + '"]');
    assert.equal(result.outcome, 'stack_success');
    await checkSource('stack', source, pages[hit.i]);
    ownStack = true;
  }
}

try {
  const host = await guest(0, base);
  pages.push(host);
  for (let i = 1; i < 8; i++) {
    const p = await guest(i, host.url());
    pages.push(p);
    await click(p, '.lobby-footer button');
  }
  const queue = await guest(8, host.url());
  await queue.getByRole('heading', { name: /table is full/i }).waitFor();
  await shot(host, 'lobby');
  await click(host, '.deal');
  await all(async (p, i) => {
    const hold = p.locator('.hold-button');
    await hold.waitFor();
    await wait(i * 130);
    await hold.dispatchEvent('pointerdown', { pointerId: i + 1, pointerType: 'touch', isPrimary: true });
    await p.locator('.peek-hand .card-front').first().waitFor();
    const seen = await p
      .locator('.peek-hand .playing-card:not(.face-down)')
      .evaluateAll((list) => list.map((c) => [c.dataset.cardId, c.ariaLabel.split(' of ')[0]]));
    assert.equal(seen.length, 2);
    seen.forEach(([id, rank]) => known.set(id, rank));
    await hold.dispatchEvent('pointerup', { pointerId: i + 1, pointerType: 'touch', isPrimary: true });
    await p.locator('.game-page').waitFor({ timeout: 30000 });
  });
  await queue.getByRole('heading', { name: /round in progress/i }).waitFor();
  await queue.locator('.leave-queue').click();
  await queue.locator('.landing').waitFor();
  await queue.close();
  assert.equal(known.size, 16);
  await wait(350);
  await all((p, i) => shot(p, 'table-' + i));
  await geometry('start');
  let called = false;
  for (let turn = 0; turn < 44; turn++) {
    await wait(600);
    if (await host.locator('.results-page').count()) break;
    if (turn === 8) {
      const p = pages[4];
      await p.context().setOffline(true);
      await p.locator('.connection.reconnecting').waitFor({ timeout: 12000 });
      await host.locator('.is-paused').waitFor({ timeout: 30000 });
      await shot(host, 'pause');
      await p.context().setOffline(false);
      await p.reload();
      await p.locator('.game-page:not(.is-paused)').waitFor();
      await all((p) => p.locator('.game-page:not(.is-paused)').waitFor());
      offline = true;
    }
    const active = await Promise.any(
      pages.map(async (p) => {
        await p.locator('.deck-card:enabled').waitFor({ timeout: 8500 });
        return p;
      }),
    );
    const index = pages.indexOf(active);
    owners.add(index);
    if (!called && turn >= 10 && ((transfer && ownStack && powers.size >= 3) || turn >= 18)) {
      await click(active, '.cambio-button');
      await all((p) => p.locator('.ending-state').waitFor());
      called = true;
      await shot(host, 'ending');
    }
    const old = await active.locator('.current-discard .playing-card').getAttribute('data-card-id');
    turns++;
    const start = Date.now();
    await click(active, '.deck-card');
    await observe(active, 'draw', start, old);
    await wait(440);
    await geometry('draw ' + turn);
    if (turn < 8) {
      await shot(active, 'draw-' + index);
      await shot(pages[(index + 1) % 8], 'observer-' + turn);
    }
    const replace = turn === 0 || turn === 4 || turn === 8;
    const options = active.locator('.self-zone .playing-card.interactive');
    const selected = replace ? options.nth((turn / 4) % (await options.count())) : undefined;
    const source = selected && await readSource(selected);
    const decision = Date.now();
    if (source) await click(active, `.self-zone .playing-card[data-slot="${source.slot}"]`);
    else await click(active, '.discard-drawn');
    if (await active.locator('.results-page').count()) break;
    await observe(active, replace ? 'replace' : 'discard', decision, old);
    if (source) {
      await checkSource('replace', source, active);
      if (turn === 0) await shot(pages[(index + 1) % 8], 'replacement');
    }
    await wait(600);
    if (!transfer || !ownStack || !penalty) await stack(active, turn);
    await wait(300);
    await usePower(active, turn);
    console.log(
      'turn',
      turn + 1,
      'seat',
      index,
      'spread',
      timings.at(-2).spread,
      timings.at(-1).spread,
      'powers',
      [...powers].join('/'),
      { penalty, transfer, ownStack },
    );
  }
  assert.equal(owners.size, 8);
  const scores = await all(async (p) => {
    await p.locator('.results-page').waitFor();
    assert.equal(await p.locator('.result-row').count(), 8);
    assert.equal(await p.locator('.result-cards .face-down').count(), 0);
    return p.locator('.result-row').evaluateAll((rows) =>
      rows.map((row) => ({
        player: row.querySelector('div > strong').textContent.replace(' (you)', ''),
        score: row.querySelector('.score').textContent,
        cards: [...row.querySelectorAll('[data-card-id]')].map((card) => card.ariaLabel),
      })),
    );
  });
  scores.forEach((s) => assert.deepEqual(s, scores[0]));
  await wait(700);
  await geometry('results');
  await shot(host, 'results');
  await click(host, '.results-actions button');
  await all((p) => p.locator('.lobby').waitFor());
  rematch = true;
  await shot(host, 'rematch');
  assert.deepEqual(errors, []);
  assert.deepEqual(issues, []);
} catch (e) {
  await all((p, i) => shot(p, 'failed-' + i).catch(() => {}));
  console.error(e.stack.slice(0, 900));
  process.exitCode = 1;
} finally {
  const perf = await all((p) => p.evaluate(() => ({ samples: window.samples, flights: window.flights })).catch(() => null));
  const summary = {
    turns,
    elapsedMs: Date.now() - started,
    rematch,
    penalty,
    transfer,
    ownStack,
    offline,
    powers: [...powers],
    routes,
    owners: owners.size,
    errors,
    issues,
    timings,
    streams,
    requests,
    actions,
    perf,
  };
  await writeFile(dir + '/metrics.json', JSON.stringify(summary));
  console.log({ turns, rematch, penalty, transfer, ownStack, offline, issues: issues.slice(0, 5), errors });
  await browser.close();
}
