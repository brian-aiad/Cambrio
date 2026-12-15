// Select a complete pair from one store. Never send a token to a different
// store when a deployment has only part of its configuration.
export function redisConfig(env: NodeJS.ProcessEnv = process.env) {
  const pairs = [
    [env.CAMBRIO_KV_REST_API_URL, env.CAMBRIO_KV_REST_API_TOKEN],
    [env.KV_REST_API_URL, env.KV_REST_API_TOKEN],
    [env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN],
  ];
  const [url, token] = pairs.find(([url, token]) => url || token) ?? [];
  return url && token ? { url, token } : undefined;
}
