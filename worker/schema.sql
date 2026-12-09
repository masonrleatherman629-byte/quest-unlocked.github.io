CREATE TABLE IF NOT EXISTS site_entities_v1 (
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  data_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (entity_type, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_site_entities_v1_type
  ON site_entities_v1 (entity_type);

CREATE TABLE IF NOT EXISTS site_migrations_v1 (
  migration_key TEXT PRIMARY KEY,
  completed_at TEXT NOT NULL
);
