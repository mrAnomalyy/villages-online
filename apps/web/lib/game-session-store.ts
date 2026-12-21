import type {
  CharacterBodyType,
  CharacterProfile,
  ClientChatMessage,
  EntityDespawnMessage,
  GuestAuthResponse,
  RealmDescriptor,
} from "@villages/shared";
import { resolveChunkIdForPosition } from "@villages/world";
import type { Direction, GameSessionSnapshot, GameStage } from "./character-constants";
import {
  buildCharacterFlowService,
  connectToRealmSocket,
  createInitialSnapshot,
  createSystemErrorMessage,
  extractHeroFormPatch,
  fetchRealmCharacterSelection,
  persistStoredIdentity,
  registerVillagesTestControls,
  restoreStoredIdentity,
  syncVillagesTestState,
  unregisterVillagesTestControls,
} from "./game-session-helpers";
import { GatewayApiClient } from "./gateway-api-client";
import { RealmSocketClient, type SnapshotSocketMessage } from "./realm-socket-client";

/**
 * External store managing player authentication, character selection, realm WebSocket
 * synchronization, world chunk/entity state, and Playwright test hooks.
 */
export class GameSessionStore {
  public readonly subscribe: (listener: () => void) => () => void;
  public readonly getSnapshot: () => GameSessionSnapshot;

  private snapshot: GameSessionSnapshot = createInitialSnapshot();
  private readonly listeners = new Set<() => void>();
  private readonly apiClient: GatewayApiClient;
  private readonly socketClient: RealmSocketClient;
  private readonly unsubscribers: (() => void)[] = [];

  constructor(
    apiClient: GatewayApiClient = new GatewayApiClient(),
    socketClient: RealmSocketClient = new RealmSocketClient()
  ) {
    this.apiClient = apiClient;
    this.socketClient = socketClient;
    this.subscribe = (listener) => {
      this.listeners.add(listener);
      return () => {
        this.listeners.delete(listener);
      };
    };
    this.getSnapshot = () => this.snapshot;
  }

  public mount(): () => void {
    const restored = restoreStoredIdentity();
    this.updateSnapshot({
      nickname: restored.nickname ?? this.snapshot.nickname,
      token: restored.token ?? this.snapshot.token,
    });
    registerVillagesTestControls({
      move: (direction) => this.move(direction),
      jump: () => this.jump(),
    });
    this.bindSocketEvents();
    syncVillagesTestState(this.snapshot);
    void this.loadRealms();
    return () => this.dispose();
  }

  public dispose(): void {
    for (const unsubscribe of this.unsubscribers) {
      unsubscribe();
    }
    this.unsubscribers.length = 0;
    this.socketClient.dispose();
    unregisterVillagesTestControls();
  }

  public setNickname(nickname: string): void {
    this.updateSnapshot({ nickname });
  }

  public setSelectedRealmId(selectedRealmId: string): void {
    this.updateSnapshot({ selectedRealmId });
  }

  public setSelectedBodyType(selectedBodyType: CharacterBodyType): void {
    this.updateSnapshot({ selectedBodyType });
  }

  public setCustomName(customName: string): void {
    this.updateSnapshot({ customName });
  }

  public setSelectedSkinTone(selectedSkinTone: string): void {
    this.updateSnapshot({ selectedSkinTone });
  }

  public setSelectedArmorTint(selectedArmorTint: string): void {
    this.updateSnapshot({ selectedArmorTint });
  }

  public setStage(stage: GameStage): void {
    this.updateSnapshot({ stage });
  }

  public async handleConnect(): Promise<void> {
    try {
      await this.connectGuest();
    } catch (reason) {
      this.updateSnapshot({
        stage: "menu",
        error: reason instanceof Error ? reason.message : "Unknown login error.",
      });
    }
  }

  public async handleCreateCharacter(): Promise<void> {
    const { session } = this.snapshot;
    if (!session) {
      return;
    }

    try {
      this.updateSnapshot({ error: null, status: "Forging your character..." });
      const flow = buildCharacterFlowService(
        this.apiClient,
        (created) => this.updateSnapshot({ selectedCharacterId: created.id, character: created }),
        (characterId) => this.beginJoin(session.realm, session, characterId)
      );

      await flow.persistAndEnter({
        realmId: session.realm.id,
        playerId: session.playerId,
        token: session.token,
        heroName: this.snapshot.customName.trim() || session.nickname,
        bodyType: this.snapshot.selectedBodyType,
        appearance: {
          bodyType: this.snapshot.selectedBodyType,
          skinTone: this.snapshot.selectedSkinTone,
          armorTint: this.snapshot.selectedArmorTint,
        },
        selectedCharacterId: this.snapshot.selectedCharacterId,
      });
    } catch (reason) {
      this.updateSnapshot({
        status: "Character creation failed.",
        error: reason instanceof Error ? reason.message : "Character creation failed.",
      });
    }
  }

  public async handleSelectSavedCharacter(hero: CharacterProfile): Promise<void> {
    const { session } = this.snapshot;
    if (!session) {
      return;
    }

    try {
      this.updateSnapshot({ error: null, status: `Summoning ${hero.name}...` });
      const bodyType = hero.appearance?.bodyType === "female" ? "female" : "male";
      this.updateSnapshot(
        extractHeroFormPatch(hero, bodyType, {
          skinTone: this.snapshot.selectedSkinTone,
          armorTint: this.snapshot.selectedArmorTint,
        })
      );

      const created = await this.apiClient.createCharacter({
        realmId: session.realm.id,
        bodyType,
        characterId: hero.id,
      });
      this.updateSnapshot({ character: created });
      await this.beginJoin(session.realm, session, created.id);
    } catch (reason) {
      this.updateSnapshot({
        error: reason instanceof Error ? reason.message : "Failed to enter realm with saved hero.",
      });
    }
  }

  public handleEditSavedCharacter(hero: CharacterProfile): void {
    const bodyType =
      hero.appearance?.bodyType === "female" || hero.appearance?.bodyType === "male"
        ? hero.appearance.bodyType
        : this.snapshot.selectedBodyType;
    this.updateSnapshot({
      ...extractHeroFormPatch(hero, bodyType, {
        skinTone: this.snapshot.selectedSkinTone,
        armorTint: this.snapshot.selectedArmorTint,
      }),
      status: `Editing customizations for ${hero.name}.`,
    });
  }

  public move(direction: Direction): void {
    this.socketClient.sendMove(direction);
  }

  public jump(): void {
    this.socketClient.sendJump();
  }

  public sendChat(message: ClientChatMessage): void {
    this.socketClient.sendChat(message);
  }

  private async loadRealms(): Promise<void> {
    try {
      const realms = await this.apiClient.fetchRealms();
      this.updateSnapshot({
        realms,
        selectedRealmId: this.snapshot.selectedRealmId || (realms[0]?.id ?? ""),
      });
    } catch (reason) {
      this.updateSnapshot({
        error: reason instanceof Error ? reason.message : "Failed to fetch realms.",
      });
    }
  }

  private async connectGuest(): Promise<void> {
    this.updateSnapshot({ error: null, status: "Binding your guest token to this browser..." });
    const auth = await this.apiClient.guestAuth(
      this.snapshot.nickname,
      this.snapshot.token || undefined
    );
    persistStoredIdentity(auth.nickname, auth.token);
    this.apiClient.setCredentials({ playerId: auth.playerId, token: auth.token });

    const selectedRealm =
      this.snapshot.realms.find((realm) => realm.id === this.snapshot.selectedRealmId) ?? null;
    if (!selectedRealm) {
      throw new Error("No realm selected.");
    }

    this.updateSnapshot({
      token: auth.token,
      issuedToken: auth.token,
      session: { ...auth, realm: selectedRealm },
      customName: auth.nickname,
    });

    const { savedCharacters, existingCharacter } = await fetchRealmCharacterSelection(
      this.apiClient,
      auth,
      selectedRealm.id
    );
    this.updateSnapshot({
      savedCharacters,
      selectedCharacterId: null,
      character: existingCharacter,
      selectedBodyType: existingCharacter?.bodyType ?? this.snapshot.selectedBodyType,
      stage: "character",
      status:
        savedCharacters.length > 0 ? "Select or customize your hero." : "Shape your first hero.",
    });
  }

  private async beginJoin(
    realm: RealmDescriptor,
    auth: GuestAuthResponse,
    characterId?: string
  ): Promise<void> {
    const payload = await connectToRealmSocket(
      {
        apiClient: this.apiClient,
        socketClient: this.socketClient,
        onProgress: (loadingProgress, status) =>
          this.updateSnapshot({ stage: "loading", loadingProgress, status }),
      },
      { realm, auth, characterId }
    );
    this.updateSnapshot({
      world: payload,
      entities: payload.entities,
      loadedChunkIds: payload.chunks.map((chunk) => chunk.id),
      loadingProgress: 100,
      status: "Realm ready.",
      stage: "game",
    });
  }

  private bindSocketEvents(): void {
    this.unsubscribers.push(
      this.socketClient.on("snapshot", (message) => this.handleSnapshot(message)),
      this.socketClient.on("chunks", (message) => {
        this.updateSnapshot({
          loadedChunkIds: message.chunks.map((chunk) => chunk.id),
          world: this.snapshot.world ? { ...this.snapshot.world, chunks: message.chunks } : null,
        });
      }),
      this.socketClient.on("entityDespawn", (message) => this.handleEntityDespawn(message)),
      this.socketClient.on("chatMessage", (message) => {
        this.updateSnapshot({
          chatMessages: [...this.snapshot.chatMessages, message],
          latestChatMessage: message,
        });
      }),
      this.socketClient.on("error", (message) => {
        this.updateSnapshot({
          chatMessages: [...this.snapshot.chatMessages, createSystemErrorMessage(message.message)],
        });
      })
    );
  }

  private handleSnapshot(message: SnapshotSocketMessage): void {
    const chunkId = resolveChunkIdForPosition(message.self.position.x, message.self.position.z);
    this.updateSnapshot({
      world: this.snapshot.world ? { ...this.snapshot.world, player: message.self } : null,
      entities: message.entities,
    });
    this.socketClient.ensureChunkSubscription(chunkId);
  }

  private handleEntityDespawn(message: EntityDespawnMessage): void {
    this.updateSnapshot({
      entities: this.snapshot.entities.filter((entity) => entity.id !== message.entityId),
      lastDespawnMessage: message,
    });
    window.dispatchEvent(new CustomEvent("villages:entityDespawn", { detail: message }));
  }

  private updateSnapshot(patch: Partial<GameSessionSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    syncVillagesTestState(this.snapshot);
    for (const listener of this.listeners) {
      listener();
    }
  }
}
