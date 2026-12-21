import type {
  CharacterAppearance,
  CharacterBodyType,
  CharacterProfile,
  CharacterSummary,
  GuestAuthResponse,
  RealmDescriptor,
  RealmJoinTicket,
  Vector3Like,
} from "@villages/shared";

export type GatewayCredentials = {
  playerId: string;
  token: string;
};

export type CreateRealmCharacterOptions = {
  realmId: string;
  bodyType: CharacterBodyType;
  characterId?: string;
  credentials?: GatewayCredentials;
};

export type JoinTicketOptions = {
  realmId: string;
  characterId?: string;
  credentials?: GatewayCredentials;
};

export type SaveCharacterCustomizationPayload = {
  id?: string;
  name?: string;
  nickname?: string;
  realmId?: string;
  appearance: CharacterAppearance;
  lastPosition?: Vector3Like | null;
};

export type SaveCharacterCustomizationResult = {
  success: boolean;
  characterId: string;
  character: CharacterProfile;
};

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  cache?: RequestCache;
  fallbackError: string;
};

type ErrorPayload = {
  message?: string;
  error?: string;
};

/**
 * Typed HTTP client for Gateway REST endpoints routed through `/api/gateway`.
 */
export class GatewayApiClient {
  private readonly baseUrl: string;
  private credentials: GatewayCredentials | null = null;

  constructor(baseUrl = "/api/gateway") {
    this.baseUrl = baseUrl;
  }

  public setCredentials(credentials: GatewayCredentials | null): void {
    this.credentials = credentials;
  }

  public getCredentials(): GatewayCredentials | null {
    return this.credentials;
  }

  public async request<T>(path: string, options: RequestOptions): Promise<T> {
    const headers: Record<string, string> = { ...(options.headers ?? {}) };
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    const response = await fetch(`${this.baseUrl}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: options.cache,
    });

    if (!response.ok) {
      const payload = (await response.json().catch(() => ({}))) as ErrorPayload;
      throw new Error(payload.message ?? payload.error ?? options.fallbackError);
    }

    return (await response.json()) as T;
  }

  public fetchRealms(): Promise<RealmDescriptor[]> {
    return this.request<RealmDescriptor[]>("/realms", {
      cache: "no-store",
      fallbackError: "Failed to fetch realms.",
    });
  }

  public guestAuth(nickname: string, existingToken?: string): Promise<GuestAuthResponse> {
    return this.request<GuestAuthResponse>("/auth/guest", {
      method: "POST",
      body: { nickname, existingToken },
      fallbackError: "Failed to authenticate guest.",
    });
  }

  public fetchCharacter(
    realmId: string,
    credentials?: GatewayCredentials
  ): Promise<CharacterSummary | null> {
    return this.request<CharacterSummary | null>(`/realms/${realmId}/character`, {
      headers: this.buildPlayerHeaders(credentials),
      cache: "no-store",
      fallbackError: "Failed to load character.",
    });
  }

  public createCharacter(options: CreateRealmCharacterOptions): Promise<CharacterSummary> {
    return this.request<CharacterSummary>(`/realms/${options.realmId}/characters`, {
      method: "POST",
      headers: this.buildPlayerHeaders(options.credentials),
      body: {
        bodyType: options.bodyType,
        characterId: options.characterId,
      },
      fallbackError: "Failed to create character.",
    });
  }

  public requestJoinTicket(options: JoinTicketOptions): Promise<RealmJoinTicket> {
    return this.request<RealmJoinTicket>(`/realms/${options.realmId}/join`, {
      method: "POST",
      headers: this.buildPlayerHeaders(options.credentials),
      body: options.characterId ? { characterId: options.characterId } : {},
      fallbackError: "Failed to join realm.",
    });
  }

  public fetchMyCharacters(token?: string): Promise<CharacterProfile[]> {
    return this.request<CharacterProfile[]>("/api/characters/me", {
      headers: this.buildBearerHeaders(token),
      cache: "no-store",
      fallbackError: "Failed to fetch saved characters.",
    });
  }

  public saveCharacterCustomization(
    payload: SaveCharacterCustomizationPayload,
    token?: string
  ): Promise<SaveCharacterCustomizationResult> {
    return this.request<SaveCharacterCustomizationResult>("/api/characters", {
      method: "POST",
      headers: this.buildBearerHeaders(token),
      body: payload,
      fallbackError: "Failed to save character customization.",
    });
  }

  private buildPlayerHeaders(override?: GatewayCredentials): Record<string, string> {
    const resolved = override ?? this.credentials;
    if (!resolved) {
      throw new Error("Missing player credentials for gateway request.");
    }
    return {
      "x-player-id": resolved.playerId,
      "x-player-token": resolved.token,
    };
  }

  private buildBearerHeaders(overrideToken?: string): Record<string, string> {
    const token = overrideToken ?? this.credentials?.token;
    if (!token) {
      throw new Error("Missing auth token for gateway request.");
    }
    return {
      Authorization: `Bearer ${token}`,
    };
  }
}
