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

it.each([4, 5])('coalesces revision notifications during sync without dropping newer state (%i)', async revision => {
  vi.stubEnv('VITE_HTTP_TRANSPORT', 'true');
  vi.useFakeTimers();
  const membership = { roomCode: 'PLAY2458', playerId: 'test-1', waiting: false };
  history.replaceState(null, '', '/room/PLAY2458');
  sessionStorage.setItem('cambrio:http-membership', JSON.stringify(membership));
  let send!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({ start(controller) { send = controller; } });
  let finish!: (response: Response) => void;
  const sync = vi.fn(() => new Promise<Response>(resolve => { finish = resolve; }));
  vi.stubGlobal('fetch', (url: string) => url.endsWith('/api/signal') ? Promise.resolve(new Response(stream)) : sync());
  const transport = createClientTransport(location.origin, { visitorId: 'test-visitor', anonymous: true });
  try {
    await vi.advanceTimersByTimeAsync(1);
    for (const number of [revision, 3]) {
      send.enqueue(new TextEncoder().encode(`data: message,room,{"revision":${number},"actorPlayerId":"other"}\n\n`));
    }
    await vi.advanceTimersByTimeAsync(1);
    expect(sync).toHaveBeenCalledOnce();
    finish(Response.json({ membership, state: { code: membership.roomCode, phase: 'game', revision: 4 } }));
    await vi.advanceTimersByTimeAsync(5);
    expect(sync).toHaveBeenCalledTimes(revision === 4 ? 1 : 2);
  } finally {
    transport.disconnect();
    send.close();
    sessionStorage.removeItem('cambrio:http-membership');
    history.replaceState(null, '', '/');
  }
});
