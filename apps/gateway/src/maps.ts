import type express from "express";
import type { Pool } from "pg";
import { MapRepository, type MapSummary } from "./repositories/map-repository";
import { MapsRouter } from "./routes/maps-router";
import { MapService } from "./services/map-service";

export type { MapSummary };

export function createMapsRouter(pool: Pool): express.Router {
  const mapService = new MapService(new MapRepository(pool));
  return new MapsRouter(mapService).build();
}
