import { redisConfig } from '../src/server/redis-config.js';
import { config } from 'dotenv';
import { Redis } from '@upstash/redis';
import type { GameState } from '../src/shared/game.js';
import type { ActionAck, RoomView } from '../src/shared/protocol.js';
import type { Membership, RoomRuntime } from '../src/server/rooms.js';

config({ path: '.env.preview.local', override: true, quiet: true });

const { default: realtime } = await import('../api/realtime.ts');
const { default: liveSignal } = await import('../api/signal.ts');
const { url: redisUrl, token: redisToken } = redisConfig() ?? {};
if (!redisUrl || !redisToken) throw new Error('Pull the Vercel Preview environment before running this smoke test.');
const redis = new Redis({ url: redisUrl, token: redisToken });
let actionSequence = 0;

interface Client {
  visitorId: string;
  membership?: Membership;
  state?: RoomView;
}

interface ApiResult {
  ack?: ActionAck;
  membership?: Membership;
  state?: RoomView;
  left?: { message: string };
}

const clients: Client[] = Array.from({ length: 8 }, (_, index) => ({ visitorId: `http_smoke_player_${index}_${'x'.repeat(12)}` }));

const forbiddenOrigin = await realtime.fetch(new Request('https://cambrio.vercel.app/api/realtime', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: 'https://example.invalid', 'x-visitor-id': clients[0].visitorId },
  body: JSON.stringify({ operation: 'sync' }),
}));
if (forbiddenOrigin.status !== 403) throw new Error(`Cross-origin action was not rejected: ${forbiddenOrigin.status}.`);
const oversized = await realtime.fetch(new Request('https://cambrio.vercel.app/api/realtime', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-visitor-id': clients[0].visitorId },
  body: JSON.stringify({ operation: 'sync', padding: 'x'.repeat(33 * 1024) }),
}));
if (oversized.status !== 413) throw new Error(`Oversized realtime payload was not rejected: ${oversized.status}.`);
const malformed = await realtime.fetch(new Request('https://cambrio.vercel.app/api/realtime', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-visitor-id': clients[0].visitorId },
  body: '{',
}));
if (malformed.status !== 400) throw new Error(`Malformed realtime JSON was not rejected: ${malformed.status}.`);

async function call(client: Client, body: unknown): Promise<ApiResult> {
  const request = new Request('https://cambrio.vercel.app/api/realtime', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-visitor-id': client.visitorId },
    body: JSON.stringify(body),
  });
  const response = await realtime.fetch(request);
  const result = await response.json() as ApiResult;
  if (result.membership) client.membership = result.membership;
  if (result.state) client.state = result.state;
  return result;
}

async function roomAction(client: Client, action: Record<string, unknown>) {
  return call(client, { operation: 'action', event: 'room:action', membership: client.membership, payload: { ...action, clientActionId: `room-${++actionSequence}` } });
}

async function gameAction(client: Client, action: Record<string, unknown>) {
  if (!client.state?.game) await sync(client);
  return call(client, {
    operation: 'action',
    event: 'game:action',
    membership: client.membership,
    payload: { ...action, clientActionId: `game-${++actionSequence}`, expectedVersion: client.state?.game?.version ?? 0 },
  });
}

async function sync(client: Client) {
  return call(client, { operation: 'sync', membership: client.membership });
}

const created = await roomAction(clients[0], { type: 'ROOM_CREATE', name: 'Brian' });
if (!created.ack?.ok || !created.membership) throw new Error(`Room creation failed: ${created.ack?.message}`);
const code = created.membership.roomCode;
const signalController = new AbortController();
const viewController = new AbortController();

try {
  const foreignSignal = await liveSignal.fetch(new Request('https://cambrio.vercel.app/api/signal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://example.invalid', 'x-visitor-id': clients[0].visitorId },
    body: JSON.stringify({ membership: created.membership }),
  }));
  if (foreignSignal.status !== 403) throw new Error(`Cross-origin room signals were not rejected: ${foreignSignal.status}.`);
  const stolenSignal = await liveSignal.fetch(new Request('https://cambrio.vercel.app/api/signal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-visitor-id': clients[1].visitorId },
    body: JSON.stringify({ membership: created.membership }),
  }));
  if (stolenSignal.status !== 403) throw new Error(`A different visitor opened the host's room signal: ${stolenSignal.status}.`);
  const signalResponse = await liveSignal.fetch(new Request('https://cambrio.vercel.app/api/signal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-visitor-id': clients[0].visitorId },
    body: JSON.stringify({ membership: created.membership }),
    signal: signalController.signal,
  }));
  if (!signalResponse.ok || !signalResponse.body) throw new Error(`The authenticated room signal stream returned ${signalResponse.status}.`);
  const signalFrames = readSignalFrames(signalResponse.body);
  await nextSignalFrame(signalFrames, (frame) => frame[0] === 'subscribe');
  const names = ['Brian', 'Alex', 'Maya', 'Jordan', 'Sam', 'Chris', 'Taylor', 'Devin'];
  await Promise.all(clients.slice(1).map((client, index) => roomAction(client, { type: 'ROOM_JOIN', code, name: names[index + 1] })));
  const joinedSignal = await nextSignalFrame(signalFrames, (frame) => frame[0] === 'message');
  const joinedPayload = JSON.parse(joinedSignal[2]) as { revision?: number };
  if (typeof joinedPayload.revision !== 'number') throw new Error('The room signal omitted its authoritative revision.');
  signalController.abort();
  await signalFrames.return(undefined).catch(() => undefined);
  await Promise.all(clients.slice(1).map((client) => roomAction(client, { type: 'ROOM_READY', ready: true })));
  await sync(clients[0]);
  if (clients[0].state?.players.length !== 8) throw new Error('The serverless room did not serialize eight concurrent joins.');

  const starts = await Promise.all(Array.from({ length: 12 }, () => roomAction(clients[0], { type: 'ROOM_START' })));
  if (starts.filter((result) => result.ack?.ok).length !== 1) throw new Error('Rapid deal taps started more than one round.');
  await Promise.all(clients.map((client) => sync(client)));

  const viewer = clients[1];
  const stream = await liveSignal.fetch(new Request('https://cambrio.vercel.app/api/signal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-visitor-id': viewer.visitorId },
    body: JSON.stringify({ membership: viewer.membership, streamViews: true }),
    signal: AbortSignal.any([viewController.signal, AbortSignal.timeout(12_000)]),
  }));
  if (!stream.body || stream.headers.get('x-cambrio-stream') !== 'views-v1') throw new Error('Missing view stream.');
  const views = readSignalFrames(stream.body);
  await nextSignalFrame(views, (frame) => frame[0] === 'subscribe');
  const peek = await gameAction(clients[0], { type: 'INITIAL_PEEK_START' });
  const projected = JSON.parse((await nextSignalFrame(views, (frame) => frame[0] === 'view'))[2]) as RoomView;
  if (projected.code !== code || projected.selfPlayerId !== viewer.membership!.playerId ||
      projected.revision !== peek.state?.revision || !projected.game ||
      projected.game.players.some(player => player.cards.some(card => card.rank || card.suit))) {
    throw new Error('An observer received an incorrect view during the opening peek.');
  }
  viewController.abort();
  await views.return(undefined).catch(() => undefined);
  await Promise.all(clients.slice(1).map((client) => gameAction(client, { type: 'INITIAL_PEEK_START' })));
  await Promise.all(clients.map((client) => gameAction(client, { type: 'INITIAL_PEEK_END' })));
  await Promise.all(clients.map((client) => sync(client)));
  if (clients.some((client) => client.state?.game?.phase !== 'playing')) throw new Error('The eight private peeks did not settle into one playing state.');
  for (const client of clients) {
    const game = client.state!.game!;
    const leaked = game.players.some((player) => player.cards.some((card) => card.rank || card.suit));
    if (leaked) throw new Error('A serverless projection leaked a concealed hand rank.');
    const semanticId = game.players.some((player) => player.cards.some((card) => /^(?:A|[2-9]|10|J|Q|K)-(?:clubs|diamonds|hearts|spades)$/.test(card.id)));
    if (semanticId) throw new Error('A serverless projection encoded a concealed face in its card ID.');
  }

  let snapshot = await roomSnapshot(code);
  let matchingCard = findMatchingCard(snapshot.game!);
  for (let attempt = 0; !matchingCard && attempt < 12; attempt += 1) {
    const activeId = snapshot.game!.turn!.playerId;
    const active = clients.find((client) => client.membership?.playerId === activeId)!;
    await sync(active);
    const drawn = await gameAction(active, { type: 'DRAW' });
    if (!drawn.ack?.ok) throw new Error(`Unable to draw while finding a stack race: ${drawn.ack?.message}`);
    const discarded = await gameAction(active, { type: 'DISCARD_DRAWN' });
    if (!discarded.ack?.ok) throw new Error(`Unable to discard while finding a stack race: ${discarded.ack?.message}`);
    // A randomly drawn 7–Q legitimately opens its power before the next turn.
    // Settle that authoritative stage instead of assuming every discard advances
    // directly to awaiting_draw; otherwise the smoke itself races the game rules.
    if (active.state?.game?.power) {
      const declined = await gameAction(active, { type: 'POWER_DECLINE' });
      if (!declined.ack?.ok) throw new Error(`Unable to decline a power while finding a stack race: ${declined.ack?.message}`);
    }
    snapshot = await roomSnapshot(code);
    matchingCard = findMatchingCard(snapshot.game!);
  }
  if (!matchingCard) throw new Error('Could not produce a deterministic matching card for the stack race.');

  await Promise.all(clients.map((client) => sync(client)));
  const generation = clients[0].state!.game!.discardGeneration;
  const race = await Promise.all(clients.map((client) => gameAction(client, { type: 'STACK_ATTEMPT', targetCardId: matchingCard, discardGeneration: generation })));
  const winners = race.filter((result) => result.ack?.ok && result.ack.outcome === 'stack_success');
  const raceLosers = race.filter((result) => result.ack?.ok && result.ack.outcome === 'stack_race_lost');
  if (winners.length !== 1 || raceLosers.length !== race.length - 1) {
    throw new Error(`The distributed stack race produced ${winners.length} winner(s) and ${raceLosers.length} race loser(s).`);
  }
  if (raceLosers.some((result) => result.notices?.some((notice) => notice.kind === 'penalty'))) throw new Error('A legitimate distributed race loser received a penalty notice.');
  if (raceLosers.some((result) => result.ack?.actorPlayerId !== winners[0].ack?.actorPlayerId)) throw new Error('Distributed race losers did not agree on the winning actor.');

  const removedMembership = clients[7].membership!;
  const removal = await roomAction(clients[0], { type: 'ROOM_REMOVE', playerId: removedMembership.playerId });
  if (!removal.ack?.ok) throw new Error(`The host could not remove a seat: ${removal.ack?.message}`);
  const removedSync = await call(clients[7], { operation: 'sync', membership: removedMembership });
  if (removedSync.left?.message !== 'The host removed your seat from this table.') throw new Error(`Hosted removal lost its explanation: ${removedSync.left?.message}`);

  console.log(JSON.stringify({
    players: 8,
    concurrentJoins: 'serialized',
    rapidDeals: `${starts.length} requests / 1 round`,
    privateProjections: 'no leaked ranks, suits, or face IDs',
    requestBoundaries: 'foreign origins, stolen memberships, malformed JSON, and oversized payloads rejected',
    stackRace: '8 requests / 1 winner',
    pushSignal: 'revision wake-up and authenticated viewer projection with concealed opponent peek',
    hostRemoval: 'removed player receives the exact reason',
    storage: 'Upstash free',
  }));
} finally {
  viewController.abort();
  signalController.abort();
  await redis.del(`cambrio:room:${code}`);
}

async function* readSignalFrames(stream: ReadableStream<Uint8Array>): AsyncGenerator<string[]> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffered = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return;
      buffered += decoder.decode(value, { stream: true });
      const lines = buffered.split(/\r?\n/);
      buffered = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const raw = line.slice(5).trim();
        const firstComma = raw.indexOf(',');
        const secondComma = raw.indexOf(',', firstComma + 1);
        if (firstComma > 0 && secondComma > firstComma) yield [raw.slice(0, firstComma), raw.slice(firstComma + 1, secondComma), raw.slice(secondComma + 1)];
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

async function nextSignalFrame(frames: AsyncGenerator<string[]>, matches: (frame: string[]) => boolean): Promise<string[]> {
  while (true) {
    const { value, done } = await frames.next();
    if (done) throw new Error('The room signal stream ended before the expected event.');
    if (matches(value)) return value;
  }
}

async function roomSnapshot(code: string): Promise<RoomRuntime> {
  const stored = await redis.get<{ snapshot: RoomRuntime }>(`cambrio:room:${code}`);
  if (!stored?.snapshot) throw new Error('The Redis room snapshot is missing.');
  return stored.snapshot;
}

function findMatchingCard(game: GameState): string | undefined {
  const discardId = game.discard.at(-1);
  const rank = discardId ? game.cards[discardId]?.rank : undefined;
  if (!rank || !game.stackOpen) return undefined;
  return game.players.flatMap((player) => player.cards).find((cardId) => game.cards[cardId]?.rank === rank);
}
