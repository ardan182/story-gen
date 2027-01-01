import Database from 'better-sqlite3'
import { dbPath } from '../paths'

let db: Database.Database | null = null

const MIGRATIONS: string[] = [
  `
  CREATE TABLE projects (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    synopsis TEXT NOT NULL DEFAULT '',
    duration_sec INTEGER NOT NULL DEFAULT 60,
    language TEXT NOT NULL DEFAULT 'id',
    aspect_ratio TEXT NOT NULL DEFAULT '16:9',
    style_id TEXT NOT NULL DEFAULT 'stickman',
    tts_provider TEXT NOT NULL DEFAULT 'gemini',
    tts_voice TEXT NOT NULL DEFAULT 'Charon',
    image_model TEXT,
    status TEXT NOT NULL DEFAULT 'draft',
    step INTEGER NOT NULL DEFAULT 1,
    cover_asset_id TEXT,
    editor_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE characters (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    sheet_asset_id TEXT,
    sort INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX characters_project ON characters(project_id);
  CREATE TABLE clips (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    sort INTEGER NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    visual_prompt TEXT NOT NULL DEFAULT '',
    narration TEXT NOT NULL DEFAULT '',
    duration_ms INTEGER NOT NULL DEFAULT 5000,
    character_ids TEXT NOT NULL DEFAULT '[]',
    motion_type TEXT NOT NULL DEFAULT 'camera',
    camera_preset TEXT NOT NULL DEFAULT 'zoomin',
    motion_strength TEXT NOT NULL DEFAULT 'halus',
    video_prompt TEXT NOT NULL DEFAULT '',
    transition TEXT NOT NULL DEFAULT 'fade',
    image_asset_id TEXT,
    video_asset_id TEXT,
    audio_asset_id TEXT
  );
  CREATE INDEX clips_project ON clips(project_id, sort);
  CREATE TABLE assets (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    clip_id TEXT,
    character_id TEXT,
    kind TEXT NOT NULL,
    provider TEXT,
    model TEXT,
    prompt TEXT,
    remote_id TEXT,
    remote_url TEXT,
    local_path TEXT NOT NULL,
    duration_ms INTEGER,
    width INTEGER,
    height INTEGER,
    meta_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX assets_project ON assets(project_id);
  CREATE TABLE jobs (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    clip_id TEXT,
    character_id TEXT,
    kind TEXT NOT NULL,
    provider TEXT NOT NULL,
    remote_id TEXT,
    status TEXT NOT NULL,
    progress REAL NOT NULL DEFAULT 0,
    message TEXT,
    error TEXT,
    payload_json TEXT NOT NULL DEFAULT '{}',
    result_asset_id TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX jobs_project ON jobs(project_id, status);
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE secrets (
    provider TEXT PRIMARY KEY,
    value BLOB NOT NULL,
    last_ok INTEGER,
    last_message TEXT,
    checked_at INTEGER
  );
  `,
  `
  CREATE TABLE cache (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  `,
  `
  ALTER TABLE projects ADD COLUMN video_model TEXT;
  `,
  // The script step sits between idea and storyboard, so later steps move up by one.
  `
  ALTER TABLE clips ADD COLUMN story TEXT NOT NULL DEFAULT '';
  ALTER TABLE clips ADD COLUMN visual_source TEXT;
  UPDATE projects SET step = step + 1 WHERE step >= 2;
  `,
  // Video resolution picked per project; null keeps the model's recommended one.
  `
  ALTER TABLE projects ADD COLUMN video_resolution TEXT;
  `,
  // Editor: camera over AI video, transition length, narration volume per clip.
  `
  ALTER TABLE clips ADD COLUMN video_camera TEXT NOT NULL DEFAULT 'static';
  ALTER TABLE clips ADD COLUMN video_strength TEXT NOT NULL DEFAULT 'halus';
  ALTER TABLE clips ADD COLUMN transition_ms INTEGER;
  ALTER TABLE clips ADD COLUMN voice_gain_db REAL NOT NULL DEFAULT 0;
  `,
  // Timeline editing: video in-point, voice trim and placement.
  `
  ALTER TABLE clips ADD COLUMN media_in_ms INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE clips ADD COLUMN voice_in_ms INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE clips ADD COLUMN voice_out_ms INTEGER;
  ALTER TABLE clips ADD COLUMN voice_start_ms INTEGER NOT NULL DEFAULT 0;
  `,
  // Folders on the Proyek page: a project sits in at most one folder, and deleting a folder keeps its
  // projects (folder_id goes back to NULL).
  `
  CREATE TABLE folders (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  ALTER TABLE projects ADD COLUMN folder_id TEXT;
  CREATE INDEX projects_folder ON projects(folder_id);
  `,
  // Konten: posts (one video) with one target per platform account, plus the encrypted token vault.
  `
  CREATE TABLE content_posts (
    id TEXT PRIMARY KEY,
    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    file_path TEXT NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL,
    size_bytes INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE content_targets (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL REFERENCES content_posts(id) ON DELETE CASCADE,
    account_id TEXT NOT NULL,
    account_name TEXT NOT NULL,
    platform TEXT NOT NULL,
    format TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    tags_json TEXT NOT NULL DEFAULT '[]',
    privacy TEXT NOT NULL DEFAULT 'public',
    made_for_kids INTEGER NOT NULL DEFAULT 0,
    ai_label INTEGER NOT NULL DEFAULT 1,
    scheduled_at INTEGER,
    status TEXT NOT NULL DEFAULT 'queued',
    progress REAL NOT NULL DEFAULT 0,
    message TEXT,
    error TEXT,
    warning TEXT,
    remote_id TEXT,
    permalink TEXT,
    published_at INTEGER,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX content_targets_post ON content_targets(post_id);
  CREATE INDEX content_targets_status ON content_targets(status);
  CREATE TABLE content_accounts (
    id TEXT PRIMARY KEY,
    platform TEXT NOT NULL,
    external_id TEXT NOT NULL,
    name TEXT NOT NULL,
    picture_url TEXT,
    created_at INTEGER NOT NULL,
    UNIQUE (platform, external_id)
  );
  CREATE TABLE content_secrets (
    key TEXT PRIMARY KEY,
    value BLOB NOT NULL,
    updated_at INTEGER NOT NULL
  );
  `,
  // Tanda manual "sudah diunggah" untuk video di pustaka lokal (tanpa akun).
  `
  CREATE TABLE content_marks (
    path TEXT PRIMARY KEY,
    uploaded INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  `,
  // Mode cerita (Narasi/Dialog/Motion) dipilih dari sidebar Dashboard; proyek lama = narasi.
  `
  ALTER TABLE projects ADD COLUMN story_mode TEXT NOT NULL DEFAULT 'narasi';
  `,
  // Potret close-up untuk mengunci wajah: di lembar badan penuh wajah hanya ~60 px, terlalu kecil
  // untuk dijadikan acuan. Proyek lama tetap jalan tanpa potret.
  `
  ALTER TABLE characters ADD COLUMN portrait_asset_id TEXT;
  `,
  // Kartu thumbnail (sampul YouTube) yang tampil pertama di storyboard. JSON: kind, text, subject, side.
  `ALTER TABLE projects ADD COLUMN thumbnail_json TEXT NOT NULL DEFAULT '{}';
  `,
  // Sampul: gambar yang dipakai, terpisah dari cover_asset_id (gambar klip pertama).
  `ALTER TABLE projects ADD COLUMN thumbnail_asset_id TEXT;
  `,
  // Tema cerita di mode Narasi (story/pov/sejarah/tipografi/ensiklopedia/bisnis); proyek lama = story.
  `ALTER TABLE projects ADD COLUMN category TEXT NOT NULL DEFAULT 'story';
  `,
  // One shared display sentence per clip for the Tipografi theme; legacy clips start empty.
  `ALTER TABLE clips ADD COLUMN display_text TEXT NOT NULL DEFAULT '';
  `,
  // Series: each project remains one independently rendered episode. Series only owns continuity metadata.
  `
  CREATE TABLE series (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    premise TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  ALTER TABLE projects ADD COLUMN series_id TEXT REFERENCES series(id) ON DELETE SET NULL;
  ALTER TABLE projects ADD COLUMN episode_number INTEGER;
  ALTER TABLE projects ADD COLUMN series_json TEXT;
  CREATE INDEX projects_series ON projects(series_id, episode_number);
  `,
  // Series planned episode count.
  `ALTER TABLE series ADD COLUMN episode_count INTEGER NOT NULL DEFAULT 3 CHECK(typeof(episode_count) = 'integer' AND episode_count BETWEEN 1 AND 18);`,
  // Series blueprint is reused on retry.
  `ALTER TABLE series ADD COLUMN blueprint_json TEXT;`,
  // Only successfully committed queue scripts count as completed.
  `ALTER TABLE projects ADD COLUMN script_completed INTEGER NOT NULL DEFAULT 0;`,
  // Every write that changes saved content bumps projects.updated_at, so a stale renderer snapshot is rejected.
  `
  CREATE TRIGGER projects_touch AFTER UPDATE ON projects WHEN NEW.updated_at <= OLD.updated_at
  BEGIN UPDATE projects SET updated_at = OLD.updated_at + 1 WHERE id = NEW.id; END;
  CREATE TRIGGER characters_insert_touch AFTER INSERT ON characters
  BEGIN UPDATE projects SET updated_at = updated_at + 1 WHERE id = NEW.project_id; END;
  CREATE TRIGGER characters_update_touch AFTER UPDATE ON characters
  BEGIN UPDATE projects SET updated_at = updated_at + 1 WHERE id = NEW.project_id; END;
  CREATE TRIGGER characters_delete_touch AFTER DELETE ON characters
  BEGIN UPDATE projects SET updated_at = updated_at + 1 WHERE id = OLD.project_id; END;
  CREATE TRIGGER clips_insert_touch AFTER INSERT ON clips
  BEGIN UPDATE projects SET updated_at = updated_at + 1 WHERE id = NEW.project_id; END;
  CREATE TRIGGER clips_update_touch AFTER UPDATE ON clips
  BEGIN UPDATE projects SET updated_at = updated_at + 1 WHERE id = NEW.project_id; END;
  CREATE TRIGGER clips_delete_touch AFTER DELETE ON clips
  BEGIN UPDATE projects SET updated_at = updated_at + 1 WHERE id = OLD.project_id; END;
  `,
  // Renderer content revision, separate from projects.updated_at (activity timestamp). Main-owned
  // writes (jobs, series notes, asset links, audio duration/voice trims) bump updated_at without
  // invalidating an unsaved renderer edit; only renderer-editable content changes bump this token.
  `
  ALTER TABLE projects ADD COLUMN content_revision INTEGER NOT NULL DEFAULT 0;
  CREATE TRIGGER projects_content_touch AFTER UPDATE OF title, synopsis, duration_sec, language, aspect_ratio, style_id, tts_provider, tts_voice, video_resolution, status, step, editor_json, thumbnail_json, category ON projects
  WHEN NEW.content_revision <= OLD.content_revision
  BEGIN UPDATE projects SET content_revision = OLD.content_revision + 1 WHERE id = NEW.id; END;
  CREATE TRIGGER characters_insert_content AFTER INSERT ON characters
  BEGIN UPDATE projects SET content_revision = content_revision + 1 WHERE id = NEW.project_id; END;
  CREATE TRIGGER characters_update_content AFTER UPDATE OF name, description, sort ON characters
  WHEN NEW.name IS NOT OLD.name OR NEW.description IS NOT OLD.description OR NEW.sort IS NOT OLD.sort
  BEGIN UPDATE projects SET content_revision = content_revision + 1 WHERE id = NEW.project_id; END;
  CREATE TRIGGER characters_delete_content AFTER DELETE ON characters
  BEGIN UPDATE projects SET content_revision = content_revision + 1 WHERE id = OLD.project_id; END;
  CREATE TRIGGER clips_insert_content AFTER INSERT ON clips
  BEGIN UPDATE projects SET content_revision = content_revision + 1 WHERE id = NEW.project_id; END;
  CREATE TRIGGER clips_update_content AFTER UPDATE OF sort, title, story, visual_prompt, narration, character_ids, motion_type,
    camera_preset, motion_strength, video_prompt, transition, video_camera, video_strength, transition_ms, voice_gain_db, media_in_ms ON clips
  WHEN NEW.sort IS NOT OLD.sort OR NEW.title IS NOT OLD.title OR NEW.story IS NOT OLD.story OR NEW.visual_prompt IS NOT OLD.visual_prompt
    OR NEW.narration IS NOT OLD.narration OR NEW.character_ids IS NOT OLD.character_ids OR NEW.motion_type IS NOT OLD.motion_type
    OR NEW.camera_preset IS NOT OLD.camera_preset OR NEW.motion_strength IS NOT OLD.motion_strength OR NEW.video_prompt IS NOT OLD.video_prompt
    OR NEW.transition IS NOT OLD.transition OR NEW.video_camera IS NOT OLD.video_camera OR NEW.video_strength IS NOT OLD.video_strength
    OR NEW.transition_ms IS NOT OLD.transition_ms OR NEW.voice_gain_db IS NOT OLD.voice_gain_db OR NEW.media_in_ms IS NOT OLD.media_in_ms
  BEGIN UPDATE projects SET content_revision = content_revision + 1 WHERE id = NEW.project_id; END;
  CREATE TRIGGER clips_delete_content AFTER DELETE ON clips
  BEGIN UPDATE projects SET content_revision = content_revision + 1 WHERE id = OLD.project_id; END;
  `,
  // Character Sheet Maker: global character assets, independent of projects.
  `
  CREATE TABLE character_assets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    prompt TEXT NOT NULL DEFAULT '',
    style_id TEXT NOT NULL,
    sheet_path TEXT NOT NULL,
    portrait_path TEXT,
    photos_json TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX character_assets_updated ON character_assets(updated_at);
  `,
  // Character assets: favorite flag + rename/download support.
  `
  ALTER TABLE character_assets ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0;
  `,
  // Series settings defaults, inherited by episodes unless the episode has a custom override.
  `
  ALTER TABLE series ADD COLUMN settings_json TEXT;
  ALTER TABLE projects ADD COLUMN settings_custom INTEGER NOT NULL DEFAULT 0;
  `,
  // Product assets for Product Sheet Maker
  `
  CREATE TABLE product_assets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT,
    style_id TEXT NOT NULL,
    sheet_path TEXT NOT NULL,
    photos_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    favorite INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX product_assets_updated ON product_assets(updated_at);
  `,
  // Presenter assets for video product
  `
  CREATE TABLE presenter_assets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    voice_note TEXT,
    sheet_path TEXT NOT NULL,
    portrait_path TEXT,
    photos_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    favorite INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX presenter_assets_updated ON presenter_assets(updated_at);
  `,
  // Background assets for video product
  `
  CREATE TABLE background_assets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    is_template INTEGER NOT NULL DEFAULT 0,
    file_path TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    favorite INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX background_assets_updated ON background_assets(updated_at);
  `,
  // Video product projects
  `
  CREATE TABLE video_products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    product_photos_json TEXT NOT NULL,
    category TEXT NOT NULL,
    price TEXT,
    benefits_json TEXT,
    problem TEXT,
    target_audience TEXT,
    cta TEXT NOT NULL,
    format TEXT NOT NULL,
    duration_sec INTEGER NOT NULL,
    language TEXT NOT NULL,
    narrator_voice TEXT NOT NULL,
    narration_format TEXT NOT NULL,
    visual_style TEXT NOT NULL,
    presenter_id TEXT REFERENCES presenter_assets(id) ON DELETE SET NULL,
    background_id TEXT REFERENCES background_assets(id) ON DELETE SET NULL,
    script_json TEXT,
    scenes_json TEXT,
    status TEXT NOT NULL,
    output_path TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX video_products_updated ON video_products(updated_at);
  `
]

export function getDb(): Database.Database {
  if (db) return db
  db = new Database(dbPath())
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  const version = db.pragma('user_version', { simple: true }) as number
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db!.exec(MIGRATIONS[v])
      db!.pragma(`user_version = ${v + 1}`)
    })()
  }
  return db
}

export function closeDb(): void {
  db?.close()
  db = null
}
