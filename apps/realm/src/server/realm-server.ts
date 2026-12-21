import { type Stats, unwatchFile, watchFile } from "node:fs";
import http from "node:http";
import express, { type Express } from "express";
import Redis from "ioredis";
import { Pool } from "pg";
import { WebSocketServer } from "ws";
import { TICK_RATE } from "@villages/shared";
import { getPublishedMapAssetPath, loadPublishedMapAsset } from "@villages/world/asset-store";
import { ChatDispatcher } from "../chat/chat-dispatcher";
import { ChatRateLimiter } from "../chat/rate-limiter";
import { MAP_WATCH_INTERVAL_MS, MS_PER_SECOND } from "../constants";
import { RealmCharacterRepository } from "../repositories/realm-character-repository";
import { WorldSimulation } from "../simulation/world-simulation";
import { RealmSocketHandler } from "./realm-socket-handler";

export interface RealmServerConfig {
  port: number;
  realmId: string;
  realmName: string;
  redisUrl: string;
  databaseUrl: string;
  mapId: string;
  watchIntervalMs?: number;
}

type StatsListener = (current: Stats, previous: Stats) => void;

/**
 * Coordinates HTTP health/readiness endpoints, WebSocket connections, map hot-reload, and simulation ticks.
 */
export class RealmServer {
  private readonly config: RealmServerConfig;
  private readonly watchIntervalMs: number;
  private readonly mapAssetPath: string;
  private readonly redis: Redis;
  private readonly pool: Pool;
  private readonly simulation: WorldSimulation;
  private readonly socketHandler: RealmSocketHandler;
  private readonly app: Express;
  private readonly httpServer: http.Server;
  private readonly wss: WebSocketServer;
  private readonly onMapFileChanged: StatsListener;
  private tickTimer: NodeJS.Timeout | null = null;
  private isStarted = false;

  constructor(config: RealmServerConfig) {
    this.config = config;
    this.watchIntervalMs = config.watchIntervalMs ?? MAP_WATCH_INTERVAL_MS;
    this.mapAssetPath = getPublishedMapAssetPath(config.mapId);
    this.redis = new Redis(config.redisUrl, { maxRetriesPerRequest: 1 });
    this.pool = new Pool({ connectionString: config.databaseUrl });
    this.simulation = new WorldSimulation(loadPublishedMapAsset(config.mapId));
    this.onMapFileChanged = (current, previous) => this.handleMapFileChange(current, previous);

    this.socketHandler = new RealmSocketHandler({
      realmId: config.realmId,
      simulation: this.simulation,
      characterRepository: new RealmCharacterRepository(this.pool, config.realmId),
      redis: this.redis,
      chatDispatcher: new ChatDispatcher(),
      rateLimiter: new ChatRateLimiter(),
    });

    this.app = this.createApp();
    this.httpServer = http.createServer(this.app);
    this.wss = new WebSocketServer({ server: this.httpServer, path: "/ws" });
    this.wss.on("connection", (socket) => {
      this.socketHandler.handleConnection(socket);
    });
  }

  public async start(): Promise<void> {
    if (this.isStarted) {
      return;
    }
    this.isStarted = true;

    watchFile(this.mapAssetPath, { interval: this.watchIntervalMs }, this.onMapFileChanged);
    this.tickTimer = setInterval(() => this.onTick(), MS_PER_SECOND / TICK_RATE);

    await new Promise<void>((resolve) => {
      this.httpServer.listen(this.config.port, () => {
        console.log(`[realm:${this.config.realmId}] listening on ${this.config.port}`);
        resolve();
      });
    });
  }

  public async stop(): Promise<void> {
    if (!this.isStarted) {
      return;
    }
    this.isStarted = false;

    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }

    unwatchFile(this.mapAssetPath, this.onMapFileChanged);
    this.socketHandler.closeAll();

    await new Promise<void>((resolve) => {
      this.wss.close(() => resolve());
    });

    if (this.httpServer.listening) {
      await new Promise<void>((resolve) => {
        this.httpServer.close(() => resolve());
      });
    }

    await this.redis.quit().catch(() => {
      this.redis.disconnect();
    });
    await this.pool.end();
  }

  private createApp(): Express {
    const app = express();
    app.use(express.json());

    app.get("/health", (_req, res) => {
      res.json({
        ok: true,
        realmId: this.config.realmId,
        realmName: this.config.realmName,
      });
    });

    app.get("/ready", async (_req, res) => {
      try {
        await this.pool.query("SELECT 1");
        await this.redis.ping();
        res.json({ ok: true, realmId: this.config.realmId });
      } catch (error) {
        res.status(503).json({
          ok: false,
          error: error instanceof Error ? error.message : "Unknown readiness error",
        });
      }
    });

    return app;
  }

  private onTick(): void {
    this.simulation.tick(1 / TICK_RATE);
    this.socketHandler.broadcastSnapshots();
  }

  private handleMapFileChange(current: Stats, previous: Stats): void {
    if (current.mtimeMs !== previous.mtimeMs || current.size !== previous.size) {
      this.reloadWorldMap();
    }
  }

  private reloadWorldMap(): void {
    try {
      const nextMap = loadPublishedMapAsset(this.config.mapId);
      this.simulation.reloadMap(nextMap);
      this.socketHandler.notifyMapReload();
      console.log(`[realm:${this.config.realmId}] reloaded map ${nextMap.mapId}`);
    } catch (error) {
      console.error(
        `[realm:${this.config.realmId}] map reload failed: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    }
  }
}
