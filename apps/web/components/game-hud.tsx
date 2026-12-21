"use client";

import type { Vector3Like } from "@villages/shared";

export type GameHudProps = {
  displayName: string;
  realmName: string;
  loadedChunkIds: string[];
  playerPosition: Vector3Like;
  issuedToken: string | null;
};

export function GameHud({
  displayName,
  realmName,
  loadedChunkIds,
  playerPosition,
  issuedToken,
}: GameHudProps) {
  return (
    <div className="hud" data-testid="game-hud">
      <div>
        <strong>{displayName}</strong>
        <small>
          {" "}
          on {realmName} | loaded chunks: {loadedChunkIds.join(", ")}
        </small>
      </div>
      <div>
        <small>
          Player position: {playerPosition.x.toFixed(2)}, {playerPosition.y.toFixed(2)},{" "}
          {playerPosition.z.toFixed(2)}
        </small>
      </div>
      {issuedToken ? (
        <div>
          <small>Browser token: {issuedToken}</small>
        </div>
      ) : null}
    </div>
  );
}
