// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createClientTransport } from './transport.js';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('hosted connection lifecycle', () => {
  it('waits for real storage, recovers, and stops polling the idle landing page', async () => {
    vi.stubEnv('VITE_HTTP_TRANSPORT', 'true');
    vi.useFakeTimers();
    const probe = vi.fn()
      .mockResolvedValueOnce(Response.json({ ok: false }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ ok: true }));
    vi.stubGlobal('fetch', probe);
    const transport = createClientTransport(location.origin, { visitorId: 'test-visitor', anonymous: true });
    try {
      const connect = vi.fn();
      transport.on('connect', connect);
      await vi.advanceTimersByTimeAsync(1000);
      expect(transport.connected).toBe(false);
      expect(connect).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(transport.connected).toBe(true);
      expect(connect).toHaveBeenCalledOnce();
      expect(probe).toHaveBeenCalledTimes(2);
    } finally { transport.disconnect(); }
  });

  it('ignores late readiness after disconnect', async () => {
    vi.stubEnv('VITE_HTTP_TRANSPORT', 'true');
    vi.useFakeTimers();
    let complete!: (value: Response) => void;
    vi.stubGlobal('fetch', () => new Promise<Response>(resolve => { complete = resolve; }));
    const transport = createClientTransport(location.origin, { visitorId: 'test-visitor', anonymous: true });
    await vi.advanceTimersByTimeAsync(1);
    transport.disconnect();
    complete(Response.json({ ok: true }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(transport.connected).toBe(false);
  });
});

it.each(['current', 'behind', 'stalled', 'disconnected'])('handles signals during a %s sync', async scenario => {
  const revision = scenario === 'current' ? 4 : 5;
  vi.stubEnv('VITE_HTTP_TRANSPORT', 'true');
  vi.useFakeTimers();
  const membership = { roomCode: 'PLAY2458', playerId: 'test-1', waiting: false };
  history.replaceState(null, '', '/room/PLAY2458');
  sessionStorage.setItem('cambrio:http-membership', JSON.stringify(membership));
  let send!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({ start(controller) { send = controller; } });
  const replies: Array<(response: Response) => void> = [];
  const sync = vi.fn((body: string) => {
    if (replies.length) expect(JSON.parse(body)).toEqual({ operation: 'sync', membership, presence: false });
    return new Promise<Response>(resolve => { replies.push(resolve); });
  });
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => url.endsWith('/api/signal') ? Promise.resolve(new Response(stream)) : sync(String(init.body)));
  const transport = createClientTransport(location.origin, { visitorId: 'test-visitor', anonymous: true });
  const revisions: number[] = [];
  transport.on('room:state', room => revisions.push(room.revision ?? -1));
  const snapshot = (version: number) => Response.json({ membership, state: {
    code: membership.roomCode, phase: 'game', revision: version, marker: version,
  } });
  try {
    await vi.advanceTimersByTimeAsync(1);
    for (const number of [revision, 3]) {
      send.enqueue(new TextEncoder().encode(`data: message,room,{"revision":${number},"actorPlayerId":"other"}\n\n`));
    }
    await vi.advanceTimersByTimeAsync(1);
    expect(sync).toHaveBeenCalledOnce();
    if (scenario === 'disconnected') {
      transport.disconnect();
      await vi.advanceTimersByTimeAsync(300);
      expect(sync).toHaveBeenCalledOnce();
      return;
    }
    if (scenario === 'stalled') {
      await vi.advanceTimersByTimeAsync(300);
      expect(sync).toHaveBeenCalledTimes(2);
      replies[1](snapshot(5));
      await vi.advanceTimersByTimeAsync(1);
      expect(revisions).toEqual([5]);
    }
    replies[0](snapshot(4));
    await vi.advanceTimersByTimeAsync(5);
    if (scenario === 'behind') replies[1](snapshot(5));
    await vi.advanceTimersByTimeAsync(160);
    expect(sync).toHaveBeenCalledTimes(revision === 4 ? 1 : 2);
    expect(revisions).toEqual(scenario === 'stalled' ? [5] : scenario === 'behind' ? [4, 5] : [4]);
  } finally {
    transport.disconnect();
    send.close();
    sessionStorage.removeItem('cambrio:http-membership');
    history.replaceState(null, '', '/');
  }
});

it('keeps the first subscription until its replacement is ready and cancels both on exit', async () => {
  vi.stubEnv('VITE_HTTP_TRANSPORT', 'true');
  vi.useFakeTimers();
  const membership = { roomCode: 'PLAY2458', playerId: 'test-1', waiting: false };
  history.replaceState(null, '', '/room/PLAY2458');
  sessionStorage.setItem('cambrio:http-membership', JSON.stringify(membership));
  const streams: Array<{ signal: AbortSignal; ready: () => void }> = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (!url.endsWith('/api/signal')) return Response.json({ membership, state: { code: membership.roomCode, revision: 1 } });
    return new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        const ready = () => controller.enqueue(new TextEncoder().encode('data: subscribe,room,1\n\n'));
        streams.push({ signal: init.signal!, ready });
        init.signal!.addEventListener('abort', () => controller.close());
      },
    }));
  });
  const transport = createClientTransport(location.origin, { visitorId: 'test-visitor', anonymous: true });
  try {
    streams[0].ready();
    await vi.advanceTimersByTimeAsync(48_100);
    expect(streams).toHaveLength(2);
    expect(streams[0].signal.aborted).toBe(false);
    streams[1].ready();
    await vi.advanceTimersByTimeAsync(1);
    expect(streams[0].signal.aborted).toBe(true);
    expect(streams[1].signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(48_100);
    expect(streams).toHaveLength(3);
    transport.disconnect();
    await vi.advanceTimersByTimeAsync(65_000);
    expect(streams).toHaveLength(3);
    expect(streams.every(stream => stream.signal.aborted)).toBe(true);
  } finally {
    transport.disconnect();
    sessionStorage.removeItem('cambrio:http-membership');
    history.replaceState(null, '', '/');
  }
});
