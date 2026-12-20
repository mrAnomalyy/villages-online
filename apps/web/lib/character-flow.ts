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
    bodyType: CharacterBodyType,
    characterId?: string
  ) => Promise<CharacterSummary>;
  onCharacterLinked?: (character: CharacterSummary) => void;
  enterRealm: (characterId: string) => Promise<void>;
};

/**
 * Persists character customizations before linking the hero to a realm and joining.
 * Any failure during customization persistence aborts linking and realm entry.
 */
export async function persistAndEnterRealm(
  params: PersistAndEnterParams,
  deps: PersistAndEnterDeps
): Promise<CharacterSummary> {
  const saved = await deps.saveCustomization(params.token, {
    id: params.selectedCharacterId ?? undefined,
    name: params.heroName,
    realmId: params.realmId,
    appearance: params.appearance,
  });

  const created = await deps.createRealmCharacter(
    params.realmId,
    params.playerId,
    params.token,
    params.bodyType,
    saved.characterId
  );
  deps.onCharacterLinked?.(created);

  await deps.enterRealm(created.id);
  return created;
}
