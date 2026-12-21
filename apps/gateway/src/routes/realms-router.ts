import express from "express";
import { z } from "zod";
import type { CreateCharacterRequest, GuestAuthRequest, GuestAuthResponse } from "@villages/shared";
import { MIN_NICKNAME_LENGTH } from "../config";
import type { AuthLocals, AuthMiddleware } from "../middleware/auth-middleware";
import { getRealmById, realms } from "../realms";
import type { AuthService } from "../services/auth-service";
import type { CharacterService } from "../services/character-service";
import { HttpError } from "../utils/http-error";

const authSchema = z.object({
  nickname: z.string().min(MIN_NICKNAME_LENGTH),
  existingToken: z.string().optional(),
});

const createCharacterSchema = z.object({
  bodyType: z.enum(["male", "female"]),
  characterId: z.string().trim().min(1).optional(),
});

const joinRealmSchema = z.object({
  characterId: z.string().trim().min(1).optional(),
});

export class RealmsRouter {
  private readonly authService: AuthService;
  private readonly characterService: CharacterService;
  private readonly authMiddleware: AuthMiddleware;

  constructor(
    authService: AuthService,
    characterService: CharacterService,
    authMiddleware: AuthMiddleware
  ) {
    this.authService = authService;
    this.characterService = characterService;
    this.authMiddleware = authMiddleware;
  }

  public build(): express.Router {
    const router = express.Router();
    const requireRealmSession = this.authMiddleware.requireRealmSession();
    const requireRealm = (
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ): void => this.requireRealmExists(req, res, next);

    router.get("/realms", (_req, res) => {
      res.json(realms);
    });
    router.post("/auth/guest", (req, res) => this.handleGuestAuth(req, res));
    router.get("/realms/:realmId/character", requireRealm, requireRealmSession, (req, res) =>
      this.handleGetCharacter(req, res)
    );
    router.post("/realms/:realmId/characters", requireRealm, requireRealmSession, (req, res) =>
      this.handleCreateOrUpdateCharacter(req, res)
    );
    router.post("/realms/:realmId/join", requireRealmSession, requireRealm, (req, res) =>
      this.handleJoin(req, res)
    );

    return router;
  }

  private requireRealmExists(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ): void {
    const realmId = this.extractRealmId(req);
    if (!getRealmById(realmId)) {
      res.status(404).json({ message: "Realm not found." });
      return;
    }
    next();
  }

  private async handleGuestAuth(req: express.Request, res: express.Response): Promise<void> {
    const parsed = authSchema.safeParse(req.body satisfies GuestAuthRequest);
    if (!parsed.success) {
      res.status(400).json({ message: parsed.error.flatten() });
      return;
    }

    try {
      const guest = await this.authService.registerOrResumeGuest(
        parsed.data.nickname,
        parsed.data.existingToken
      );
      await this.authService.saveSession(guest.playerId, guest.token);
      const payload: GuestAuthResponse = guest;
      res.json(payload);
    } catch (error) {
      res.status(401).json({
        message: error instanceof Error ? error.message : "Unable to register guest",
      });
    }
  }

  private async handleGetCharacter(req: express.Request, res: express.Response): Promise<void> {
    const session = (res.locals as AuthLocals).realmSession;
    if (!session) {
      res.status(401).json({ message: "Session not found." });
      return;
    }

    const realmId = this.extractRealmId(req);
    const requestedCharId =
      typeof req.query.characterId === "string" && req.query.characterId.trim().length > 0
        ? req.query.characterId.trim()
        : undefined;

    const summary = await this.characterService.getRealmCharacter({
      realmId,
      playerId: session.playerId,
      tokenHash: session.tokenHash,
      requestedCharId,
    });
    res.json(summary);
  }

  private async handleCreateOrUpdateCharacter(
    req: express.Request,
    res: express.Response
  ): Promise<void> {
    const session = (res.locals as AuthLocals).realmSession;
    if (!session) {
      res.status(401).json({ message: "Session not found." });
      return;
    }

    const parsed = createCharacterSchema.safeParse(req.body satisfies CreateCharacterRequest);
    if (!parsed.success) {
      res.status(400).json({ message: parsed.error.flatten() });
      return;
    }

    try {
      const summary = await this.characterService.upsertRealmCharacter({
        realmId: this.extractRealmId(req),
        playerId: session.playerId,
        tokenHash: session.tokenHash,
        bodyType: parsed.data.bodyType,
        characterId: parsed.data.characterId,
      });
      res.status(201).json(summary);
    } catch (error) {
      this.sendMessageError(res, error, "Unable to persist realm character.");
    }
  }

  private async handleJoin(req: express.Request, res: express.Response): Promise<void> {
    const session = (res.locals as AuthLocals).realmSession;
    if (!session) {
      res.status(401).json({ message: "Session not found." });
      return;
    }

    const realm = getRealmById(this.extractRealmId(req));
    if (!realm) {
      res.status(404).json({ message: "Realm not found." });
      return;
    }

    const parsedBody = joinRealmSchema.safeParse(req.body ?? {});
    if (!parsedBody.success) {
      res.status(400).json({ message: parsedBody.error.flatten() });
      return;
    }

    try {
      const characterId = await this.characterService.resolveJoinCharacterId({
        realmId: realm.id,
        playerId: session.playerId,
        tokenHash: session.tokenHash,
        requestedCharId: parsedBody.data.characterId,
      });
      const response = await this.authService.issueJoinTicket({
        playerId: session.playerId,
        realm,
        characterId,
      });
      res.json(response);
    } catch (error) {
      this.sendMessageError(res, error, "Unable to join realm.");
    }
  }

  private extractRealmId(req: express.Request): string {
    const rawRealmId = req.params.realmId;
    return Array.isArray(rawRealmId) ? (rawRealmId[0] ?? "") : (rawRealmId ?? "");
  }

  private sendMessageError(res: express.Response, error: unknown, fallbackMessage: string): void {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ message: error.details ?? error.message });
      return;
    }
    res.status(500).json({
      message: error instanceof Error ? error.message : fallbackMessage,
    });
  }
}
