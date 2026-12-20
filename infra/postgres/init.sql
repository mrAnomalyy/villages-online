-- Guest player accounts authenticated via SHA-256 hashed browser tokens.
CREATE TABLE IF NOT EXISTS players (
  id UUID PRIMARY KEY,
  nickname TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Authoritative realm registry (seeded at gateway boot via ensureRealmRows).
CREATE TABLE IF NOT EXISTS realms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  http_url TEXT NOT NULL,
  ws_url TEXT NOT NULL,
  world_map_id TEXT NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Cloud-persisted MapAsset JSON payloads created or edited in the 3D Map Editor.
CREATE TABLE IF NOT EXISTS world_maps (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(128) NOT NULL,
  owner_id VARCHAR(64),
  data JSONB NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Character roster & customization profiles.
-- Generalized from the earlier single-hero-per-(player_id, realm_id) table so an account
-- (identified by player_id / account_token_hash) can store multiple named heroes, appearance
-- JSONB customizations, and last_position snapshots per realm.
CREATE TABLE IF NOT EXISTS characters (
  id VARCHAR(64) PRIMARY KEY,
  player_id UUID REFERENCES players(id) ON DELETE CASCADE,
  realm_id TEXT REFERENCES realms(id) ON DELETE CASCADE,
  nickname_snapshot TEXT,
  body_type TEXT,
  position_x DOUBLE PRECISION NOT NULL DEFAULT 8,
  position_y DOUBLE PRECISION NOT NULL DEFAULT 0,
  position_z DOUBLE PRECISION NOT NULL DEFAULT 8,
  velocity_y DOUBLE PRECISION NOT NULL DEFAULT 0,
  account_token_hash VARCHAR(64),
  name VARCHAR(64),
  appearance JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_position JSONB DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent column migrations for pre-existing local/CI databases created before PR #9.
-- Adds profile/customization columns safely without dropping existing character rows.
ALTER TABLE characters ADD COLUMN IF NOT EXISTS player_id UUID REFERENCES players(id) ON DELETE CASCADE;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS realm_id TEXT REFERENCES realms(id) ON DELETE CASCADE;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS nickname_snapshot TEXT;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS body_type TEXT;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS position_x DOUBLE PRECISION NOT NULL DEFAULT 8;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS position_y DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS position_z DOUBLE PRECISION NOT NULL DEFAULT 8;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS velocity_y DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS account_token_hash VARCHAR(64);
ALTER TABLE characters ADD COLUMN IF NOT EXISTS name VARCHAR(64);
ALTER TABLE characters ADD COLUMN IF NOT EXISTS appearance JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS last_position JSONB DEFAULT NULL;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE characters ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS realm_world_state (
  realm_id TEXT PRIMARY KEY REFERENCES realms(id) ON DELETE CASCADE,
  world_map_id TEXT NOT NULL,
  snapshot_version INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS npc_spawns (
  id TEXT PRIMARY KEY,
  realm_id TEXT NOT NULL REFERENCES realms(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  chunk_id TEXT NOT NULL,
  position_x DOUBLE PRECISION NOT NULL,
  position_y DOUBLE PRECISION NOT NULL,
  position_z DOUBLE PRECISION NOT NULL,
  path_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_world_maps_owner_id ON world_maps(owner_id);
CREATE INDEX IF NOT EXISTS idx_characters_account_token_hash ON characters(account_token_hash);
CREATE INDEX IF NOT EXISTS idx_characters_player_id ON characters(player_id);
CREATE INDEX IF NOT EXISTS idx_characters_realm_id ON characters(realm_id);
