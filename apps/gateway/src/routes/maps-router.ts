import express from "express";
import type { MapService } from "../services/map-service";
import { HttpError } from "../utils/http-error";

export class MapsRouter {
  private readonly mapService: MapService;

  constructor(mapService: MapService) {
    this.mapService = mapService;
  }

  public build(): express.Router {
    const router = express.Router();

    router.post("/", (req, res) => this.handleSave(req, res));
    router.get("/", (req, res) => this.handleList(req, res));
    router.get("/:mapId", (req, res) => this.handleGetById(req, res));

    return router;
  }

  private async handleSave(req: express.Request, res: express.Response): Promise<void> {
    try {
      const result = await this.mapService.saveMap(req.body);
      res.status(result.created ? 201 : 200).json({
        success: true,
        mapId: result.mapId,
      });
    } catch (error) {
      this.sendError(res, error, "Failed to save map asset.");
    }
  }

  private async handleList(_req: express.Request, res: express.Response): Promise<void> {
    try {
      const summaries = await this.mapService.listMaps();
      res.status(200).json(summaries);
    } catch (error) {
      this.sendError(res, error, "Failed to list maps.");
    }
  }

  private async handleGetById(req: express.Request, res: express.Response): Promise<void> {
    const rawMapId = req.params.mapId;
    const mapId = Array.isArray(rawMapId) ? rawMapId[0] : rawMapId;
    if (!mapId) {
      res.status(400).json({ error: "Missing mapId parameter." });
      return;
    }

    try {
      const map = await this.mapService.getMapById(mapId);
      res.status(200).json(map);
    } catch (error) {
      this.sendError(res, error, "Failed to retrieve map.");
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
