import { afterEach, describe, expect, it, vi } from 'vitest';
import health from '../../api/health.js';
import { redisConfig } from './redis-config.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('hosted storage readiness', () => {
  it('selects matched pairs and fails closed on partial cutovers', () => {
    const previous = { KV_REST_API_URL: 'old', KV_REST_API_TOKEN: 'old-token' };
    expect(redisConfig(previous)).toEqual({ url: 'old', token: 'old-token' });
    expect(redisConfig({ ...previous, CAMBRIO_KV_REST_API_URL: 'new' })).toBeUndefined();
    expect(redisConfig({ ...previous, CAMBRIO_KV_REST_API_URL: 'new', CAMBRIO_KV_REST_API_TOKEN: 'new-token' })).toEqual({ url: 'new', token: 'new-token' });
    expect(redisConfig({})).toBeUndefined();
  });

  it.each(['PONG', 'wrong response', 'offline'])('reports database readiness for %s', async result => {
    vi.stubEnv('CAMBRIO_KV_REST_API_URL', 'https://example.invalid');
    vi.stubEnv('CAMBRIO_KV_REST_API_TOKEN', 'private-test-token');
    const ping = vi.fn(async () => {
      if (result === 'offline') throw new Error('private-test-token');
      return Response.json({ result });
    });
    vi.stubGlobal('fetch', ping);
    const response = await health.fetch();
    expect(response.status).toBe(result === 'PONG' ? 200 : 503);
    expect(ping).toHaveBeenCalledWith('https://example.invalid', expect.objectContaining({ body: '["PING"]' }));
    const body = await response.text();
    expect(body).not.toContain('private-test-token');
    expect(JSON.parse(body).ok).toBe(result === 'PONG');
  });
});
