import type {
  CharacterBodyType,
  CharacterProfile,
  CharacterSummary,
  EntityDespawnMessage,
  EntitySnapshot,
  GuestAuthResponse,
  InitialWorldPayload,
  RealmDescriptor,
  ServerChatMessage,
} from "@villages/shared";

export type GameStage = "menu" | "character" | "loading" | "game";
export type Direction = { x: number; z: number };

export type AppearanceSwatch = {
  id: string;
  label: string;
  hex: string;
};

export type SessionState = GuestAuthResponse & {
  realm: RealmDescriptor;
};

export type DebugState = {
  currentRealmId: string | null;
  currentPlayerId: string | null;
  loadingComplete: boolean;
  playerPosition: { x: number; y: number; z: number } | null;
  loadedChunkIds: string[];
  visibleEntityIds: string[];
};

export type GameSessionSnapshot = {
  realms: RealmDescriptor[];
  nickname: string;
  selectedRealmId: string;
  selectedBodyType: CharacterBodyType;
  token: string;
  savedCharacters: CharacterProfile[];
  selectedCharacterId: string | null;
  customName: string;
  selectedSkinTone: string;
  selectedArmorTint: string;
  stage: GameStage;
  session: SessionState | null;
  character: CharacterSummary | null;
  world: InitialWorldPayload | null;
  entities: EntitySnapshot[];
  lastDespawnMessage: EntityDespawnMessage | null;
  loadedChunkIds: string[];
  chatMessages: ServerChatMessage[];
  latestChatMessage: ServerChatMessage | null;
  loadingProgress: number;
  status: string;
  error: string | null;
  issuedToken: string | null;
};

export const SKIN_TONES: AppearanceSwatch[] = [
  { id: "fair", label: "Fair", hex: "#f5d0a9" },
  { id: "warm", label: "Warm", hex: "#d4a373" },
  { id: "olive", label: "Olive", hex: "#a37c52" },
  { id: "deep", label: "Deep", hex: "#5c3a21" },
];

export const ARMOR_TINTS: AppearanceSwatch[] = [
  { id: "steel", label: "Steel", hex: "#718096" },
  { id: "crimson", label: "Crimson", hex: "#9b2c2c" },
  { id: "forest", label: "Forest", hex: "#276749" },
  { id: "gold", label: "Gold", hex: "#d69e2e" },
  { id: "obsidian", label: "Obsidian", hex: "#2d3748" },
];

export const SELECTABLE_BODY_TYPES: CharacterBodyType[] = ["male", "female"];

declare global {
  interface Window {
    __VILLAGES_TEST_STATE__?: DebugState;
    __VILLAGES_TEST_CONTROLS__?: {
      move: (direction: Direction) => void;
      jump: () => void;
    };
  }
}
