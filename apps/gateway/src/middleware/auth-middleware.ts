import type express from "express";
import type { AuthService, BearerSession, RealmSession } from "../services/auth-service";

export interface AuthLocals {
  realmSession?: RealmSession;
  bearerSession?: BearerSession;
}

export class AuthMiddleware {
  private readonly authService: AuthService;

  constructor(authService: AuthService) {
    this.authService = authService;
  }

  public requireRealmSession(): express.RequestHandler {
    return async (
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ): Promise<void> => {
      const playerId = req.header("x-player-id");
      const token = req.header("x-player-token");
      if (!playerId || !token) {
        res.status(401).json({ message: "Missing auth headers." });
        return;
      }

      const valid = await this.authService.validateRealmSession(playerId, token);
      if (!valid) {
        res.status(401).json({ message: "Session not found." });
        return;
      }

      (res.locals as AuthLocals).realmSession = {
        playerId,
        token,
        tokenHash: this.authService.hashToken(token),
      };
      next();
    };
  }

  public requireBearerSession(): express.RequestHandler {
    return async (
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ): Promise<void> => {
      const header = req.header("authorization") ?? req.header("Authorization");
      const session = await this.authService.authenticateBearer(header);
      if (!session) {
        res.status(401).json({ error: "Unauthorized: Invalid or missing Bearer session token." });
        return;
      }

      (res.locals as AuthLocals).bearerSession = session;
      next();
    };
  }
}
