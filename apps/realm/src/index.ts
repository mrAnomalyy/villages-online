import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { TEST_MAP_ID } from "@villages/world";
import {
  DEFAULT_DATABASE_URL,
  DEFAULT_REALM_ID,
  DEFAULT_REALM_NAME,
  DEFAULT_REALM_PORT,
  DEFAULT_REDIS_URL,
} from "./constants";
import { RealmServer, type RealmServerConfig } from "./server/realm-server";

export { RealmServer, type RealmServerConfig };

export function createRealmServerConfigFromEnv(): RealmServerConfig {
  return {
    port: Number(process.env.PORT ?? DEFAULT_REALM_PORT),
    realmId: process.env.REALM_ID ?? DEFAULT_REALM_ID,
    realmName: process.env.REALM_NAME ?? DEFAULT_REALM_NAME,
    redisUrl: process.env.REDIS_URL ?? DEFAULT_REDIS_URL,
    databaseUrl: process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL,
    mapId: process.env.MAP_ID ?? TEST_MAP_ID,
  };
}

export async function startRealmServer(
  config: RealmServerConfig = createRealmServerConfigFromEnv()
): Promise<RealmServer> {
  const server = new RealmServer(config);
  await server.start();
  return server;
}

function isExecutedDirectly(): boolean {
  const entryPath = process.argv[1];
  if (!entryPath) {
    return false;
  }
  return resolve(entryPath) === fileURLToPath(import.meta.url);
}

if (isExecutedDirectly()) {
  void startRealmServer();
}
