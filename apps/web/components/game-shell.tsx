"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ARMOR_TINTS, SKIN_TONES } from "../lib/character-constants";
import { GameSessionStore } from "../lib/game-session-store";
import { CharacterSelectScreen } from "./character-select-screen";
import { ChatBox } from "./chat-box";
import { GameHud } from "./game-hud";
import { LoadingOverlay } from "./loading-overlay";
import { LoginMenu } from "./login-menu";
import { BabylonGameCanvas } from "./scene-canvas";

export { ARMOR_TINTS, SKIN_TONES };

export function GameShell() {
  const [store] = useState(() => new GameSessionStore());
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  useEffect(() => store.mount(), [store]);

  if (snapshot.stage === "loading") {
    return <LoadingOverlay status={snapshot.status} progress={snapshot.loadingProgress} />;
  }

  if (snapshot.stage === "game" && snapshot.world && snapshot.session) {
    const displayName = snapshot.character?.nickname ?? snapshot.session.nickname;
    return (
      <div className="game-layout">
        <GameHud
          displayName={displayName}
          realmName={snapshot.session.realm.name}
          loadedChunkIds={snapshot.loadedChunkIds}
          playerPosition={snapshot.world.player.position}
          issuedToken={snapshot.issuedToken}
        />
        <div className="canvas-shell">
          <BabylonGameCanvas
            world={snapshot.world}
            entities={snapshot.entities}
            latestChatMessage={snapshot.latestChatMessage}
            onMove={(direction) => store.move(direction)}
            onJump={() => store.jump()}
            lastDespawnMessage={snapshot.lastDespawnMessage}
          />
          <ChatBox
            messages={snapshot.chatMessages}
            onSendMessage={(message) => store.sendChat(message)}
            currentNickname={displayName}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="page-shell">
      <div className="panel">
        <div className="menu-layout">
          <aside className="menu-copy">
            <h1>Villages Online</h1>
            <p>
              A browser MMO foundation with isolated realms, browser-bound guest identities, and a
              deterministic starter world.
            </p>
            <p>{snapshot.status}</p>
          </aside>
          <main className="menu-form">
            {snapshot.stage === "menu" ? (
              <LoginMenu
                nickname={snapshot.nickname}
                realms={snapshot.realms}
                selectedRealmId={snapshot.selectedRealmId}
                token={snapshot.token}
                error={snapshot.error}
                onNicknameChange={(value) => store.setNickname(value)}
                onRealmChange={(realmId) => store.setSelectedRealmId(realmId)}
                onConnect={() => void store.handleConnect()}
              />
            ) : (
              <CharacterSelectScreen snapshot={snapshot} store={store} />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
