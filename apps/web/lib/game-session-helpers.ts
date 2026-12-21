import type {
  CharacterBodyType,
  CharacterProfile,
  CharacterSummary,
  GuestAuthResponse,
  InitialWorldPayload,
  RealmDescriptor,
  ServerChatMessage,
} from "@villages/shared";
import {
  ARMOR_TINTS,
  SKIN_TONES,
  type Direction,
  type GameSessionSnapshot,
} from "./character-constants";
import { CharacterFlowService } from "./character-flow-service";
import type { GatewayApiClient } from "./gateway-api-client";
import { RealmSocketClient } from "./realm-socket-client";

const JOIN_TICKET_DELAY_MS = 450;
const REALM_CROSSING_DELAY_MS = 400;

const NICKNAME_STORAGE_KEY = "villages.nickname";
const TOKEN_STORAGE_KEY = "villages.token";

export function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, milliseconds);
  });
}

export function createInitialSnapshot(): GameSessionSnapshot {
  return {
    realms: [],
    nickname: "",
    selectedRealmId: "alpha",
    selectedBodyType: "male",
    token: "",
    savedCharacters: [],
    selectedCharacterId: null,
    customName: "",
    selectedSkinTone: SKIN_TONES[0].hex,
    selectedArmorTint: ARMOR_TINTS[0].hex,
    stage: "menu",
    session: null,
    character: null,
    world: null,
    entities: [],
    lastDespawnMessage: null,
    loadedChunkIds: [],
    chatMessages: [],
    latestChatMessage: null,
    loadingProgress: 0,
    status: "Waiting for a traveler.",
    error: null,
    issuedToken: null,
  };
}

export function restoreStoredIdentity(): { nickname?: string; token?: string } {
  if (typeof window === "undefined") {
    return {};
  }
  return {
    nickname: window.localStorage.getItem(NICKNAME_STORAGE_KEY) ?? undefined,
    token: window.localStorage.getItem(TOKEN_STORAGE_KEY) ?? undefined,
  };
}

export function persistStoredIdentity(nickname: string, token: string): void {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.setItem(NICKNAME_STORAGE_KEY, nickname);
  window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function extractHeroFormPatch(
  hero: CharacterProfile,
  bodyType: CharacterBodyType,
  fallback: { skinTone: string; armorTint: string }
): Partial<GameSessionSnapshot> {
  return {
    selectedBodyType: bodyType,
    selectedCharacterId: hero.id,
    customName: hero.name,
    selectedSkinTone:
      typeof hero.appearance?.skinTone === "string" ? hero.appearance.skinTone : fallback.skinTone,
    selectedArmorTint:
      typeof hero.appearance?.armorTint === "string"
        ? hero.appearance.armorTint
        : fallback.armorTint,
  };
}

export function createSystemErrorMessage(text: string): ServerChatMessage {
  return {
    type: "chatMessage",
    id: `err-${Date.now()}-${Math.random()}`,
    senderId: "system",
    senderNickname: "System",
    channel: "say",
    text,
    timestamp: Date.now(),
  };
}

export function syncVillagesTestState(snapshot: GameSessionSnapshot): void {
  if (typeof window === "undefined") {
    return;
  }
  window.__VILLAGES_TEST_STATE__ = {
    currentRealmId: snapshot.session?.realm.id ?? null,
    currentPlayerId: snapshot.session?.playerId ?? null,
    loadingComplete: snapshot.stage === "game",
    playerPosition: snapshot.world?.player.position ?? null,
    loadedChunkIds: snapshot.loadedChunkIds,
    visibleEntityIds: snapshot.entities.map((entity) => entity.id),
  };
}

export function registerVillagesTestControls(controls: {
  move: (direction: Direction) => void;
  jump: () => void;
}): void {
  if (typeof window === "undefined") {
    return;
  }
  window.__VILLAGES_TEST_CONTROLS__ = controls;
}

export function unregisterVillagesTestControls(): void {
  if (typeof window === "undefined") {
    return;
  }
  delete window.__VILLAGES_TEST_CONTROLS__;
}

export async function fetchRealmCharacterSelection(
  apiClient: GatewayApiClient,
  auth: GuestAuthResponse,
  realmId: string
): Promise<{ savedCharacters: CharacterProfile[]; existingCharacter: CharacterSummary | null }> {
  let savedCharacters: CharacterProfile[] = [];
  try {
    const allChars = await apiClient.fetchMyCharacters(auth.token);
    savedCharacters = allChars.filter((hero) => !hero.realmId || hero.realmId === realmId);
  } catch {
    savedCharacters = [];
  }

  const existingCharacter = await apiClient.fetchCharacter(realmId, {
    playerId: auth.playerId,
    token: auth.token,
  });

  return { savedCharacters, existingCharacter };
}

export function buildCharacterFlowService(
  apiClient: GatewayApiClient,
  onCharacterLinked: (created: CharacterSummary) => void,
  enterRealm: (characterId: string) => Promise<void>
): CharacterFlowService {
  return new CharacterFlowService({
    saveCustomization: (token, payload) => apiClient.saveCharacterCustomization(payload, token),
    createRealmCharacter: (realmId, playerId, token, ...rest) => {
      const [bodyType, characterId] = rest;
      return apiClient.createCharacter({
        realmId,
        bodyType,
        characterId,
        credentials: { playerId, token },
      });
    },
    onCharacterLinked,
    enterRealm,
  });
}

export async function connectToRealmSocket(
  deps: {
    apiClient: GatewayApiClient;
    socketClient: RealmSocketClient;
    onProgress: (progress: number, status: string) => void;
  },
  params: {
    realm: RealmDescriptor;
    auth: GuestAuthResponse;
    characterId?: string;
  }
): Promise<InitialWorldPayload> {
  deps.onProgress(10, "Gathering realm ticket and world state...");
  const [joinTicket] = await Promise.all([
    deps.apiClient.requestJoinTicket({
      realmId: params.realm.id,
      characterId: params.characterId,
      credentials: { playerId: params.auth.playerId, token: params.auth.token },
    }),
    delay(JOIN_TICKET_DELAY_MS),
  ]);

  deps.onProgress(45, `Crossing into ${params.realm.name}...`);
  await delay(REALM_CROSSING_DELAY_MS);

  return deps.socketClient.connect(
    RealmSocketClient.resolveSocketUrl(joinTicket.realm.id),
    joinTicket.ticket
  );
}
