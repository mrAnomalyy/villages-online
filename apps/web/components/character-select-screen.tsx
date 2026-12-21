"use client";

import type { CharacterBodyType, CharacterProfile } from "@villages/shared";
import {
  ARMOR_TINTS,
  SELECTABLE_BODY_TYPES,
  SKIN_TONES,
  type AppearanceSwatch,
  type GameSessionSnapshot,
} from "../lib/character-constants";
import type { GameSessionStore } from "../lib/game-session-store";

type SwatchPaletteProps = {
  label: string;
  testIdPrefix: string;
  swatches: AppearanceSwatch[];
  selectedHex: string;
  onSelect: (hex: string) => void;
};

function SwatchPalette({
  label,
  testIdPrefix,
  swatches,
  selectedHex,
  onSelect,
}: SwatchPaletteProps) {
  return (
    <div className="swatch-group">
      <label>{label}</label>
      <div className="swatch-palette" data-testid={`${testIdPrefix}-palette`}>
        {swatches.map((swatch) => (
          <button
            key={swatch.id}
            type="button"
            className="swatch-button"
            data-selected={selectedHex === swatch.hex}
            data-testid={`${testIdPrefix}-${swatch.id}`}
            onClick={() => onSelect(swatch.hex)}
          >
            <span className="color-dot" style={{ backgroundColor: swatch.hex }} />
            <span>{swatch.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

type SavedHeroesGridProps = {
  heroes: CharacterProfile[];
  onSelectHero: (hero: CharacterProfile) => void;
  onEditHero: (hero: CharacterProfile) => void;
};

function SavedHeroesGrid({ heroes, onSelectHero, onEditHero }: SavedHeroesGridProps) {
  if (heroes.length === 0) {
    return null;
  }

  return (
    <div>
      <h3 className="section-heading">Your Saved Heroes</h3>
      <div className="saved-heroes-grid" data-testid="saved-heroes-list">
        {heroes.map((hero) => (
          <div key={hero.id} className="saved-hero-card" data-testid={`hero-card-${hero.id}`}>
            <div className="saved-hero-header">
              <strong>{hero.name}</strong>
              <span className="saved-hero-badge">
                {hero.appearance?.bodyType === "female" ? "Female Ranger" : "Male Wanderer"}
              </span>
            </div>
            <div className="saved-hero-meta">
              <small>Created: {new Date(hero.created_at).toLocaleDateString()}</small>
              <div className="swatch-indicators">
                <span
                  className="swatch-indicator"
                  style={{
                    backgroundColor: (hero.appearance?.skinTone as string) ?? SKIN_TONES[0].hex,
                  }}
                  title="Skin tone"
                />
                <span
                  className="swatch-indicator"
                  style={{
                    backgroundColor: (hero.appearance?.armorTint as string) ?? ARMOR_TINTS[0].hex,
                  }}
                  title="Armor tint"
                />
              </div>
            </div>
            <div className="saved-hero-actions">
              <button
                type="button"
                className="quick-enter-button"
                data-testid={`select-hero-${hero.id}`}
                onClick={() => onSelectHero(hero)}
              >
                Enter Realm
              </button>
              <button
                type="button"
                className="edit-hero-button"
                data-testid={`edit-hero-${hero.id}`}
                onClick={() => onEditHero(hero)}
              >
                Customize
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

type HeroCustomizerProps = {
  selectedCharacterId: string | null;
  customName: string;
  selectedBodyType: CharacterBodyType;
  selectedSkinTone: string;
  selectedArmorTint: string;
  store: GameSessionStore;
};

function HeroCustomizer({
  selectedCharacterId,
  customName,
  selectedBodyType,
  selectedSkinTone,
  selectedArmorTint,
  store,
}: HeroCustomizerProps) {
  return (
    <div className="customization-box" data-testid="hero-customizer">
      <h3 className="section-heading">
        {selectedCharacterId ? "Customize Selected Hero" : "Hero Customization"}
      </h3>

      <div className="field">
        <label htmlFor="hero-name">Hero Name</label>
        <input
          id="hero-name"
          data-testid="hero-name-input"
          value={customName}
          onChange={(event) => store.setCustomName(event.target.value)}
          placeholder="Confirm or customize nickname"
        />
      </div>

      <div className="field">
        <label>Avatar Archetype</label>
        <div className="character-grid">
          {SELECTABLE_BODY_TYPES.map((bodyType) => (
            <button
              key={bodyType}
              type="button"
              className="character-card"
              data-selected={selectedBodyType === bodyType}
              data-testid={`body-${bodyType}`}
              onClick={() => store.setSelectedBodyType(bodyType)}
            >
              <strong>{bodyType === "male" ? "Male wanderer" : "Female ranger"}</strong>
              <p>Primitive avatar now, full model pipeline later.</p>
            </button>
          ))}
        </div>
      </div>

      <SwatchPalette
        label="Skin Tone"
        testIdPrefix="skin-tone"
        swatches={SKIN_TONES}
        selectedHex={selectedSkinTone}
        onSelect={(hex) => store.setSelectedSkinTone(hex)}
      />

      <SwatchPalette
        label="Armor Tint"
        testIdPrefix="armor-tint"
        swatches={ARMOR_TINTS}
        selectedHex={selectedArmorTint}
        onSelect={(hex) => store.setSelectedArmorTint(hex)}
      />
    </div>
  );
}

export type CharacterSelectScreenProps = {
  snapshot: GameSessionSnapshot;
  store: GameSessionStore;
};

export function CharacterSelectScreen({ snapshot, store }: CharacterSelectScreenProps) {
  return (
    <>
      <div className="status-box" data-testid="character-create-screen">
        <strong>Create or choose your hero for {snapshot.session?.realm.name}</strong>
        <p>
          Account: <strong>{snapshot.session?.nickname}</strong>
        </p>
      </div>

      <SavedHeroesGrid
        heroes={snapshot.savedCharacters}
        onSelectHero={(hero) => void store.handleSelectSavedCharacter(hero)}
        onEditHero={(hero) => store.handleEditSavedCharacter(hero)}
      />

      <HeroCustomizer
        selectedCharacterId={snapshot.selectedCharacterId}
        customName={snapshot.customName}
        selectedBodyType={snapshot.selectedBodyType}
        selectedSkinTone={snapshot.selectedSkinTone}
        selectedArmorTint={snapshot.selectedArmorTint}
        store={store}
      />

      {snapshot.issuedToken ? (
        <div className="token-box" data-testid="issued-token-box">
          <strong>Your browser token</strong>
          <div>{snapshot.issuedToken}</div>
        </div>
      ) : null}

      {snapshot.error ? <div className="error-box">{snapshot.error}</div> : null}

      <div className="actions">
        <button
          className="primary-button"
          data-testid="create-character-button"
          onClick={() => void store.handleCreateCharacter()}
        >
          {snapshot.selectedCharacterId ? "Save & Enter Realm" : "Create and enter realm"}
        </button>
        <button className="secondary-button" onClick={() => store.setStage("menu")}>
          Back
        </button>
      </div>
    </>
  );
}
