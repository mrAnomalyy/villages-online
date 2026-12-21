import cors from "cors";
import express from "express";
import type { Pool } from "pg";
import { AuthMiddleware } from "./middleware/auth-middleware";
import { CharacterRepository } from "./repositories/character-repository";
import { MapRepository } from "./repositories/map-repository";
import { PlayerRepository } from "./repositories/player-repository";
import { CharactersRouter } from "./routes/characters-router";
import { MapsRouter } from "./routes/maps-router";
import { RealmsRouter } from "./routes/realms-router";
import { AuthService, type SessionStore } from "./services/auth-service";
import { CharacterService } from "./services/character-service";
import { MapService } from "./services/map-service";

export type { SessionStore };

export interface GatewayDeps {
  pool: Pool;
  redis: SessionStore;
}

export class GatewayApp {
  public readonly expressApp: express.Express;
  private readonly pool: Pool;
  private readonly redis: SessionStore;

  constructor(deps: GatewayDeps) {
    this.pool = deps.pool;
    this.redis = deps.redis;
    this.expressApp = express();

    this.configureMiddleware();
    this.configureRoutes();
  }

  private configureMiddleware(): void {
    this.expressApp.use(cors());
    this.expressApp.use(express.json());
    this.expressApp.use(
      (err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
        this.handleJsonError(err, req, res, next);
      }
    );
  }

  private configureRoutes(): void {
    const playerRepository = new PlayerRepository(this.pool);
    const characterRepository = new CharacterRepository(this.pool);
    const mapRepository = new MapRepository(this.pool);

    const authService = new AuthService(playerRepository, characterRepository, this.redis);
    const characterService = new CharacterService(characterRepository, playerRepository);
    const mapService = new MapService(mapRepository);
    const authMiddleware = new AuthMiddleware(authService);

    this.expressApp.use("/api/maps", new MapsRouter(mapService).build());
    this.expressApp.use(
      "/api/characters",
      new CharactersRouter(characterService, authMiddleware).build()
    );
    this.expressApp.use(
      "/",
      new RealmsRouter(authService, characterService, authMiddleware).build()
    );

    this.expressApp.get("/health", (_req, res) => {
      res.json({ ok: true });
    });
    this.expressApp.get("/ready", (req, res) => this.handleReady(req, res));
  }

  private handleJsonError(
    err: unknown,
    _req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ): void {
    if (
      err instanceof SyntaxError ||
      (typeof err === "object" &&
        err !== null &&
        "status" in err &&
        (err as { status: unknown }).status === 400)
    ) {
      res.status(400).json({ error: "Malformed or invalid JSON payload." });
      return;
    }
    next(err);
  }

  private async handleReady(_req: express.Request, res: express.Response): Promise<void> {
    try {
      await this.pool.query("SELECT 1");
      await this.redis.ping();
      res.json({ ok: true });
    } catch (error) {
      res.status(503).json({
        ok: false,
        error: error instanceof Error ? error.message : "Unknown readiness error",
      });
    }
  }
}

/**
 * Builds the Gateway Express application with injectable PostgreSQL pool and Redis
 * session store so route handlers can be unit-tested without live infrastructure.
 */
export function createGatewayApp(deps: GatewayDeps): express.Express {
  return new GatewayApp(deps).expressApp;
}
