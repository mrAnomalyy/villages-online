import express from "express";
import type { AuthLocals, AuthMiddleware } from "../middleware/auth-middleware";
import type { CharacterService } from "../services/character-service";
import { HttpError } from "../utils/http-error";

export class CharactersRouter {
  private readonly characterService: CharacterService;
  private readonly authMiddleware: AuthMiddleware;

  constructor(characterService: CharacterService, authMiddleware: AuthMiddleware) {
    this.characterService = characterService;
    this.authMiddleware = authMiddleware;
  }

  public build(): express.Router {
    const router = express.Router();
    const requireBearer = this.authMiddleware.requireBearerSession();

    router.get("/me", requireBearer, (req, res) => this.handleListMine(req, res));
    router.post("/", requireBearer, (req, res) => this.handleSave(req, res));
    router.get("/:characterId", requireBearer, (req, res) => this.handleGetById(req, res));

    return router;
  }

  private async handleListMine(_req: express.Request, res: express.Response): Promise<void> {
    const auth = (res.locals as AuthLocals).bearerSession;
    if (!auth) {
      res.status(401).json({ error: "Unauthorized: Invalid or missing Bearer session token." });
      return;
    }

    try {
      const profiles = await this.characterService.listByAccountTokenHash(auth.tokenHash);
      res.status(200).json(profiles);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : "Failed to retrieve characters.",
      });
    }
  }

  private async handleSave(req: express.Request, res: express.Response): Promise<void> {
    const auth = (res.locals as AuthLocals).bearerSession;
    if (!auth) {
      res.status(401).json({ error: "Unauthorized: Invalid or missing Bearer session token." });
      return;
    }

    try {
      const result = await this.characterService.saveCharacter(auth, req.body);
      res.status(result.created ? 201 : 200).json({
        success: true,
        characterId: result.profile.id,
        id: result.profile.id,
        character: result.profile,
      });
    } catch (error) {
      this.sendError(res, error, "Failed to persist character.");
    }
  }

  private async handleGetById(req: express.Request, res: express.Response): Promise<void> {
    const auth = (res.locals as AuthLocals).bearerSession;
    if (!auth) {
      res.status(401).json({ error: "Unauthorized: Invalid or missing Bearer session token." });
      return;
    }

    const rawCharId = req.params.characterId;
    const characterId = Array.isArray(rawCharId) ? rawCharId[0] : rawCharId;
    if (!characterId) {
      res.status(400).json({ error: "Missing characterId parameter." });
      return;
    }

    try {
      const profile = await this.characterService.getOwnedCharacter(characterId, auth.tokenHash);
      res.status(200).json(profile);
    } catch (error) {
      this.sendError(res, error, "Failed to retrieve character.");
    }
  }

  private sendError(res: express.Response, error: unknown, fallbackMessage: string): void {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    res.status(500).json({
      error: error instanceof Error ? error.message : fallbackMessage,
    });
  }
}
