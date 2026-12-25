import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { INITIAL_GUIDANCE_RULES } from '../shared/defaultGuidance.js';

export function createId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function initDatabase(dbPath?: string): DatabaseSync {
  const resolvedPath =
    dbPath ||
    process.env.COMPOST_COACH_DB_PATH ||
    path.resolve(process.cwd(), 'data', 'compost-coach.db');

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      password_hash TEXT,
      is_guest INTEGER NOT NULL DEFAULT 0,
      is_admin INTEGER NOT NULL DEFAULT 0,
      preferred_temp_unit TEXT NOT NULL DEFAULT 'C',
      allow_repeat_alerts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sites (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      location TEXT,
      time_zone TEXT NOT NULL,
      notes TEXT,
      is_private INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS site_shares (
      id TEXT PRIMARY KEY,
      site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
      member_email TEXT NOT NULL,
      member_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
      created_at TEXT NOT NULL,
      UNIQUE(site_id, member_email)
    );

    CREATE TABLE IF NOT EXISTS piles (
      id TEXT PRIMARY KEY,
      site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      method TEXT NOT NULL CHECK (method IN ('hot_pile', 'passive_pile', 'bin', 'tumbler', 'worm_bin', 'in_vessel', 'windrow', 'other', 'not_sure')),
      method_changed_at TEXT,
      start_date TEXT NOT NULL,
      intended_use TEXT NOT NULL CHECK (intended_use IN ('garden', 'landscaping', 'farm', 'potting_mix', 'commercial_use', 'other')),
      dimensions_or_volume TEXT,
      materials_used_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT,
      cover_photo_url TEXT,
      expect_active_heating INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS checks (
      id TEXT PRIMARY KEY,
      pile_id TEXT NOT NULL REFERENCES piles(id) ON DELETE CASCADE,
      observed_at TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'sensor')),
      sensor_device_id TEXT,
      sensor_device_name TEXT,
      sensor_device_model TEXT,
      sensor_reading_quality TEXT,
      sensor_is_stale INTEGER NOT NULL DEFAULT 0,

      temperature_readings_json TEXT NOT NULL DEFAULT '[]',
      temperature_descriptive TEXT NOT NULL DEFAULT 'unknown',

      moisture_level TEXT NOT NULL DEFAULT 'not_checked',
      moisture_meter_percent REAL,
      moisture_meter_device TEXT,
      moisture_meter_method TEXT,

      ph_test_method TEXT NOT NULL DEFAULT 'not_tested',
      ph_value REAL,
      ph_kit_name TEXT,
      ph_kit_color_label TEXT,
      ph_photo_url TEXT,

      smell TEXT NOT NULL DEFAULT 'not_checked',
      smell_notes TEXT,

      appearance TEXT DEFAULT '',
      appearance_photo_urls_json TEXT NOT NULL DEFAULT '[]',

      last_turned TEXT NOT NULL DEFAULT 'unknown',
      structure TEXT NOT NULL DEFAULT 'unknown',
      drainage TEXT NOT NULL DEFAULT 'unknown',

      greens_added_json TEXT NOT NULL DEFAULT '[]',
      browns_added_json TEXT NOT NULL DEFAULT '[]',
      materials_volume_note TEXT,
      large_pieces_chopped TEXT NOT NULL DEFAULT 'unknown',

      pests_json TEXT NOT NULL DEFAULT '[]',
      pest_notes TEXT,

      notes TEXT,
      is_edited INTEGER NOT NULL DEFAULT 0,
      edit_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS actions (
      id TEXT PRIMARY KEY,
      pile_id TEXT NOT NULL REFERENCES piles(id) ON DELETE CASCADE,
      action_type TEXT NOT NULL,
      performed_at TEXT NOT NULL,
      amount TEXT,
      notes TEXT,
      is_edited INTEGER NOT NULL DEFAULT 0,
      edit_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sensor_devices (
      id TEXT PRIMARY KEY,
      pile_id TEXT NOT NULL REFERENCES piles(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      model TEXT NOT NULL,
      sensor_type TEXT NOT NULL,
      probe_location TEXT NOT NULL DEFAULT 'center',
      custom_location TEXT,
      probe_depth TEXT,
      calibration_date TEXT,
      battery_percent REAL,
      connection_status TEXT NOT NULL DEFAULT 'connected',
      stale_after_hours REAL NOT NULL DEFAULT 6,
      accuracy_reviewed INTEGER NOT NULL DEFAULT 1,
      review_notes TEXT,
      api_key_hash TEXT,
      api_key_prefix TEXT,
      last_reading_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sensor_readings (
      id TEXT PRIMARY KEY,
      sensor_device_id TEXT NOT NULL REFERENCES sensor_devices(id) ON DELETE CASCADE,
      pile_id TEXT NOT NULL REFERENCES piles(id) ON DELETE CASCADE,
      metric TEXT NOT NULL,
      value REAL NOT NULL,
      unit TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      probe_location TEXT NOT NULL DEFAULT 'center',
      custom_location TEXT,
      probe_depth TEXT,
      calibration_date TEXT,
      battery_percent REAL,
      connection_status TEXT NOT NULL DEFAULT 'connected',
      data_quality TEXT NOT NULL DEFAULT 'good',
      is_stale_override INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reminders (
      id TEXT PRIMARY KEY,
      pile_id TEXT NOT NULL REFERENCES piles(id) ON DELETE CASCADE,
      focus TEXT NOT NULL,
      title TEXT NOT NULL,
      cadence_days INTEGER NOT NULL DEFAULT 3,
      next_due_at TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS alert_acknowledgements (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      fingerprint TEXT NOT NULL,
      acknowledged_at TEXT NOT NULL,
      UNIQUE(user_id, fingerprint)
    );

    CREATE TABLE IF NOT EXISTS guidance_rules (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      applicable_methods_json TEXT NOT NULL,
      min_value REAL,
      max_value REAL,
      unit TEXT,
      secondary_min REAL,
      secondary_max REAL,
      secondary_unit TEXT,
      summary TEXT NOT NULL,
      plain_language_caveat TEXT NOT NULL,
      source_title TEXT NOT NULL,
      source_url TEXT NOT NULL,
      source_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'published',
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guidance_drafts (
      id TEXT PRIMARY KEY,
      rule_id TEXT NOT NULL REFERENCES guidance_rules(id) ON DELETE CASCADE,
      proposed_data_json TEXT NOT NULL,
      change_summary TEXT NOT NULL,
      submitted_by TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending_review',
      reviewer_notes TEXT,
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS guidance_revisions (
      id TEXT PRIMARY KEY,
      rule_id TEXT NOT NULL REFERENCES guidance_rules(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      change_summary TEXT NOT NULL,
      changed_by TEXT NOT NULL,
      approved_by TEXT,
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS task_completions (
      id TEXT PRIMARY KEY,
      pile_id TEXT NOT NULL REFERENCES piles(id) ON DELETE CASCADE,
      task_key TEXT NOT NULL,
      task_title TEXT NOT NULL,
      completed_at TEXT NOT NULL,
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS alert_history (
      id TEXT PRIMARY KEY,
      pile_id TEXT NOT NULL REFERENCES piles(id) ON DELETE CASCADE,
      fingerprint TEXT NOT NULL,
      title TEXT NOT NULL,
      urgency TEXT NOT NULL,
      what_happened TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      acknowledged_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_piles_site ON piles(site_id);
    CREATE INDEX IF NOT EXISTS idx_checks_pile_time ON checks(pile_id, observed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_actions_pile_time ON actions(pile_id, performed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sensor_readings_pile_time ON sensor_readings(pile_id, recorded_at DESC);
    CREATE INDEX IF NOT EXISTS idx_tasks_pile_time ON task_completions(pile_id, completed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_alert_hist_pile ON alert_history(pile_id, recorded_at DESC);
  `);

  // Safe idempotent column migrations for existing databases (ZERO data loss!)
  const sensorCols = db
    .prepare('PRAGMA table_info(sensor_devices)')
    .all() as { name: string }[];
  if (!sensorCols.some((c) => c.name === 'api_key_hash')) {
    db.exec('ALTER TABLE sensor_devices ADD COLUMN api_key_hash TEXT;');
  }
  if (!sensorCols.some((c) => c.name === 'api_key_prefix')) {
    db.exec('ALTER TABLE sensor_devices ADD COLUMN api_key_prefix TEXT;');
  }

  const checkCols = db
    .prepare('PRAGMA table_info(checks)')
    .all() as { name: string }[];
  const addCheckCol = (col: string, def: string) => {
    if (!checkCols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE checks ADD COLUMN ${col} ${def};`);
    }
  };
  addCheckCol('cn_ratio', 'REAL');
  addCheckCol('cn_ratio_source', 'TEXT');
  addCheckCol('oxygen_percent', 'REAL');
  addCheckCol('ec_ms_cm', 'REAL');
  addCheckCol('organic_matter_percent', 'REAL');
  addCheckCol('pile_size', 'TEXT');
  addCheckCol('ambient_weather', 'TEXT');
  addCheckCol('browns_to_greens_ratio', 'TEXT');
  addCheckCol('cover_status', 'TEXT');
  addCheckCol('biological_signs_json', "TEXT DEFAULT '[]'");

  // Safely expand piles CHECK constraint to support in_vessel, windrow, not_sure, potting_mix, commercial_use (with automatic backup!)
  ensurePilesExpandedConstraints(db, resolvedPath);

  seedGuidanceRules(db);
  ensureGuidanceMethodsUpdated(db);
  return db;
}

function ensurePilesExpandedConstraints(db: DatabaseSync, resolvedPath: string): void {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'piles'")
    .get() as { sql?: string } | undefined;
  if (!row?.sql) return;
  if (row.sql.includes("'in_vessel'") && row.sql.includes("'potting_mix'")) {
    return;
  }

  // Always preserve a timestamped backup before altering table constraints
  if (resolvedPath !== ':memory:' && fs.existsSync(resolvedPath)) {
    const bakPath = `${resolvedPath}.bak-${Date.now()}`;
    try {
      fs.copyFileSync(resolvedPath, bakPath);
    } catch {
      // ignore if readonly
    }
  }

  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.exec(`
      CREATE TABLE piles_expanded (
        id TEXT PRIMARY KEY,
        site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        method TEXT NOT NULL CHECK (method IN ('hot_pile', 'passive_pile', 'bin', 'tumbler', 'worm_bin', 'in_vessel', 'windrow', 'other', 'not_sure')),
        method_changed_at TEXT,
        start_date TEXT NOT NULL,
        intended_use TEXT NOT NULL CHECK (intended_use IN ('garden', 'landscaping', 'farm', 'potting_mix', 'commercial_use', 'other')),
        dimensions_or_volume TEXT,
        materials_used_json TEXT NOT NULL DEFAULT '[]',
        notes TEXT,
        cover_photo_url TEXT,
        expect_active_heating INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO piles_expanded SELECT * FROM piles;
      DROP TABLE piles;
      ALTER TABLE piles_expanded RENAME TO piles;
      CREATE INDEX IF NOT EXISTS idx_piles_site ON piles(site_id);
    `);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

function ensureGuidanceMethodsUpdated(db: DatabaseSync): void {
  const selectRule = db.prepare(
    'SELECT id, applicable_methods_json FROM guidance_rules WHERE slug = ?'
  );
  const updateRule = db.prepare(
    'UPDATE guidance_rules SET applicable_methods_json = ? WHERE id = ?'
  );
  for (const seed of INITIAL_GUIDANCE_RULES) {
    const existing = selectRule.get(seed.slug) as
      | { id: string; applicable_methods_json: string }
      | undefined;
    if (!existing) continue;
    try {
      const current: string[] = JSON.parse(existing.applicable_methods_json || '[]');
      const merged = Array.from(new Set([...current, ...seed.applicableMethods]));
      if (merged.length !== current.length) {
        updateRule.run(JSON.stringify(merged), existing.id);
      }
    } catch {
      // ignore malformed
    }
  }
}

function seedGuidanceRules(db: DatabaseSync): void {
  const existingCountRow = db
    .prepare('SELECT COUNT(*) as count FROM guidance_rules')
    .get() as { count: number };

  if (existingCountRow && existingCountRow.count > 0) {
    return;
  }

  const now = new Date().toISOString();
  const insertRule = db.prepare(`
    INSERT INTO guidance_rules (
      id, slug, title, category, applicable_methods_json,
      min_value, max_value, unit, secondary_min, secondary_max, secondary_unit,
      summary, plain_language_caveat, source_title, source_url, source_date,
      status, version, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', 1, ?)
  `);

  const insertRevision = db.prepare(`
    INSERT INTO guidance_revisions (
      id, rule_id, version, change_summary, changed_by, approved_by, snapshot_json, created_at
    ) VALUES (?, ?, 1, ?, 'System Seed', 'Editorial Review', ?, ?)
  `);

  for (const rule of INITIAL_GUIDANCE_RULES) {
    const id = createId('rule');
    insertRule.run(
      id,
      rule.slug,
      rule.title,
      rule.category,
      JSON.stringify(rule.applicableMethods),
      rule.minValue ?? null,
      rule.maxValue ?? null,
      rule.unit ?? null,
      rule.secondaryMin ?? null,
      rule.secondaryMax ?? null,
      rule.secondaryUnit ?? null,
      rule.summary,
      rule.plainLanguageCaveat,
      rule.sourceTitle,
      rule.sourceUrl,
      rule.sourcePublishedOrReviewedDate,
      now
    );

    insertRevision.run(
      createId('rev'),
      id,
      'Initial published guidance rule seeded from cited extension/government source.',
      JSON.stringify(rule),
      now
    );
  }
}
