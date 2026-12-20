import { describe, expect, it, vi } from "vitest";
import { persistAndEnterRealm } from "./character-flow";

describe("persistAndEnterRealm", () => {
  const baseParams = {
    realmId: "alpha",
    playerId: "player-1",
    token: "token-1",
    heroName: "Aragorn",
    bodyType: "male" as const,
    appearance: {
      bodyType: "male" as const,
      skinTone: "#f5d0a9",
      armorTint: "#718096",
    },
    selectedCharacterId: null,
  };

  it("aborts and does not call createRealmCharacter or enterRealm when customization persistence fails", async () => {
    const saveCustomization = vi
      .fn()
      .mockRejectedValue(new Error("Character name must be between 1 and 64 characters."));
    const createRealmCharacter = vi.fn();
    const enterRealm = vi.fn();
    const onCharacterLinked = vi.fn();

    await expect(
      persistAndEnterRealm(baseParams, {
        saveCustomization,
        createRealmCharacter,
        onCharacterLinked,
        enterRealm,
      })
    ).rejects.toThrow("Character name must be between 1 and 64 characters.");

    expect(saveCustomization).toHaveBeenCalledTimes(1);
    expect(createRealmCharacter).not.toHaveBeenCalled();
    expect(onCharacterLinked).not.toHaveBeenCalled();
    expect(enterRealm).not.toHaveBeenCalled();
  });

  it("links and joins the realm with the persisted characterId when customization succeeds", async () => {
    const saveCustomization = vi.fn().mockResolvedValue({
      success: true,
      characterId: "char-uuid-123",
      character: {
        id: "char-uuid-123",
        name: "Aragorn",
        realmId: "alpha",
        appearance: baseParams.appearance,
        last_position: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    });
    const createdSummary = {
      id: "char-uuid-123",
      playerId: "player-1",
      realmId: "alpha",
      nickname: "Aragorn",
      bodyType: "male" as const,
      position: { x: 8, y: 1, z: 8 },
    };
    const createRealmCharacter = vi.fn().mockResolvedValue(createdSummary);
    const enterRealm = vi.fn().mockResolvedValue(undefined);
    const onCharacterLinked = vi.fn();

    const result = await persistAndEnterRealm(baseParams, {
      saveCustomization,
      createRealmCharacter,
      onCharacterLinked,
      enterRealm,
    });

    expect(result).toEqual(createdSummary);
    expect(createRealmCharacter).toHaveBeenCalledWith(
      "alpha",
      "player-1",
      "token-1",
      "male",
      "char-uuid-123"
    );
    expect(onCharacterLinked).toHaveBeenCalledWith(createdSummary);
    expect(enterRealm).toHaveBeenCalledWith("char-uuid-123");
  });
});
