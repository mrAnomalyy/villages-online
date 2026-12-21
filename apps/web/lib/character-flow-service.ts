import type {
  CharacterAppearance,
  CharacterBodyType,
  CharacterProfile,
  CharacterSummary,
} from "@villages/shared";

export type PersistAndEnterParams = {
  realmId: string;
  playerId: string;
  token: string;
  heroName: string;
  bodyType: CharacterBodyType;
  appearance: CharacterAppearance;
  selectedCharacterId?: string | null;
};

export type PersistAndEnterDeps = {
  saveCustomization: (
    token: string,
    payload: {
      id?: string;
      name?: string;
      realmId?: string;
      appearance: CharacterAppearance;
    }
  ) => Promise<{ success: boolean; characterId: string; character: CharacterProfile }>;
  createRealmCharacter: (
    realmId: string,
    playerId: string,
    token: string,
    ...rest: [bodyType: CharacterBodyType, characterId?: string]
  ) => Promise<CharacterSummary>;
  onCharacterLinked?: (character: CharacterSummary) => void;
  enterRealm: (characterId: string) => Promise<void>;
};

/**
 * Coordinates persisting character customizations, linking the hero to a realm,
 * and entering the realm simulation.
 */
export class CharacterFlowService {
  private readonly deps: PersistAndEnterDeps;

  constructor(deps: PersistAndEnterDeps) {
    this.deps = deps;
  }

  public async persistAndEnter(params: PersistAndEnterParams): Promise<CharacterSummary> {
    const saved = await this.deps.saveCustomization(params.token, {
      id: params.selectedCharacterId ?? undefined,
      name: params.heroName,
      realmId: params.realmId,
      appearance: params.appearance,
    });

    const created = await this.deps.createRealmCharacter(
      params.realmId,
      params.playerId,
      params.token,
      params.bodyType,
      saved.characterId
    );
    this.deps.onCharacterLinked?.(created);

    await this.deps.enterRealm(created.id);
    return created;
  }
}
