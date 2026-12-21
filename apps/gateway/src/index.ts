import path from "node:path";
import { pathToFileURL } from "node:url";
import Redis from "ioredis";
import { DEFAULT_PORT, DEFAULT_REDIS_URL } from "./config";
import { ensureRealmRows, pool as defaultPool } from "./db";
import { createGatewayApp, type SessionStore } from "./gateway-app";
import { realms } from "./realms";

export { createGatewayApp, type SessionStore };

const port = Number(process.env.PORT ?? DEFAULT_PORT);
const redisUrl = process.env.REDIS_URL ?? DEFAULT_REDIS_URL;
const isTestEnv = process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);

const defaultRedis = new Redis(redisUrl, {
  maxRetriesPerRequest: 1,
  lazyConnect: true,
});

const app = createGatewayApp({ pool: defaultPool, redis: defaultRedis });

function isDirectEntrypoint(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  return import.meta.url === pathToFileURL(path.resolve(entry)).href;
}

export async function start(): Promise<void> {
  await ensureRealmRows(realms);
  app.listen(port, () => {
    console.log(`[gateway] listening on ${port}`);
  });
}

if (!isTestEnv && isDirectEntrypoint()) {
  start().catch((error) => {
    console.error("[gateway] failed to boot", error);
    process.exit(1);
  });
}

export { app };
