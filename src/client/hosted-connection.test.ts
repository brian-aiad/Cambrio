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
