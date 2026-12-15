import { redisConfig } from '../src/server/redis-config.js';

export default {
  async fetch() {
    const config = redisConfig();
    let state = 'unconfigured';
    if (config) {
      state = 'unavailable';
      try {
        const response = await fetch(config.url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(['PING']),
          redirect: 'error',
          signal: AbortSignal.timeout(3000),
        });
        if (response.ok && (await response.json()).result === 'PONG') state = 'redis';
      } catch {
        // Keep upstream URLs, credentials and network errors private.
      }
    }
    const ok = state === 'redis';
    return Response.json({ ok, service: 'cambrio', transport: 'http-realtime', state }, {
      status: ok ? 200 : 503,
      headers: { 'Cache-Control': ok ? 'public, max-age=0, s-maxage=15' : 'no-store' },
    });
  },
};
