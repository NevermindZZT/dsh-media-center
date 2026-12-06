/**
 * 本地库的唯一建表入口。
 *
 * 基础表（设置、目录、视频、分镜、音频、检索索引）与列迁移都收敛在这里，
 * 并通过 PRAGMA user_version 记录结构版本，避免继续在业务类里散落 ALTER TABLE。
 * 函数可重复执行：每次启动都会补建缺失表与缺失列。
 */
export const SCHEMA_VERSION = 5;

export function applySchema(db) {
    db.exec('PRAGMA foreign_keys = ON;');

    // 1. Settings Table
    db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
      );
    `);

    // 2. Folders Table (Supports Multi-level hierarchy)
    db.exec(`
      CREATE TABLE IF NOT EXISTS folders (
        id TEXT PRIMARY KEY,
        parent_id TEXT,
        name TEXT NOT NULL,
        relative_path TEXT NOT NULL,
        source_dir_path TEXT,
        level INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now', 'localtime')),
        FOREIGN KEY(parent_id) REFERENCES folders(id) ON DELETE CASCADE
      );
    `);

    // 3. Videos Table
    db.exec(`
      CREATE TABLE IF NOT EXISTS videos (
        id TEXT PRIMARY KEY,
        folder_id TEXT,
        file_name TEXT NOT NULL,
        file_path TEXT NOT NULL UNIQUE,
        source_identity_json TEXT,
        file_size INTEGER DEFAULT 0,
        duration REAL DEFAULT 0,
        width INTEGER DEFAULT 0,
        height INTEGER DEFAULT 0,
        fps REAL DEFAULT 0,
        codec TEXT,
        video_profile TEXT,
        pix_fmt TEXT,
        bitrate INTEGER DEFAULT 0,
        audio_channels INTEGER DEFAULT 0,
        sample_rate INTEGER DEFAULT 0,
        status TEXT DEFAULT 'imported',
        summary TEXT,
        user_notes TEXT,
        tags TEXT DEFAULT '[]',
        storyboard_path TEXT,
        storyboard_status TEXT NOT NULL DEFAULT 'not_started',
        storyboard_error TEXT,
        ai_model TEXT,
        ai_prompt_tokens INTEGER DEFAULT 0,
        ai_completion_tokens INTEGER DEFAULT 0,
        ai_total_tokens INTEGER DEFAULT 0,
        ai_latency_ms INTEGER DEFAULT 0,
        ai_analyzed_at TEXT,
        ai_error TEXT,
        captured_at TEXT,
        captured_at_source TEXT,
        created_at TEXT DEFAULT (datetime('now', 'localtime')),
        updated_at TEXT DEFAULT (datetime('now', 'localtime')),
        FOREIGN KEY(folder_id) REFERENCES folders(id) ON DELETE SET NULL
      );
    `);

    // Migration: ensure new AI audit columns exist on existing databases
    try {
      const videoCols = db.prepare("PRAGMA table_info(videos)").all().map(c => c.name);
      if (!videoCols.includes('storyboard_status')) {
        db.exec("ALTER TABLE videos ADD COLUMN storyboard_status TEXT NOT NULL DEFAULT 'not_started';");
        db.exec("UPDATE videos SET storyboard_status = CASE WHEN storyboard_path IS NOT NULL AND storyboard_path != '' THEN 'ready' ELSE 'not_started' END;");
      }
      if (!videoCols.includes('storyboard_error')) db.exec('ALTER TABLE videos ADD COLUMN storyboard_error TEXT;');
      if (!videoCols.includes('source_identity_json')) db.exec('ALTER TABLE videos ADD COLUMN source_identity_json TEXT;');
      if (!videoCols.includes('ai_prompt_tokens')) db.exec("ALTER TABLE videos ADD COLUMN ai_prompt_tokens INTEGER DEFAULT 0;");
      if (!videoCols.includes('ai_completion_tokens')) db.exec("ALTER TABLE videos ADD COLUMN ai_completion_tokens INTEGER DEFAULT 0;");
      if (!videoCols.includes('ai_total_tokens')) db.exec("ALTER TABLE videos ADD COLUMN ai_total_tokens INTEGER DEFAULT 0;");
      if (!videoCols.includes('ai_latency_ms')) db.exec("ALTER TABLE videos ADD COLUMN ai_latency_ms INTEGER DEFAULT 0;");
      if (!videoCols.includes('ai_analyzed_at')) db.exec("ALTER TABLE videos ADD COLUMN ai_analyzed_at TEXT;");
      if (!videoCols.includes('ai_error')) db.exec('ALTER TABLE videos ADD COLUMN ai_error TEXT;');
      if (!videoCols.includes('video_profile')) db.exec('ALTER TABLE videos ADD COLUMN video_profile TEXT;');
      if (!videoCols.includes('pix_fmt')) db.exec('ALTER TABLE videos ADD COLUMN pix_fmt TEXT;');
      if (!videoCols.includes('captured_at')) {
        db.exec("ALTER TABLE videos ADD COLUMN captured_at TEXT;");
      }
      if (!videoCols.includes('captured_at_source')) {
        db.exec("ALTER TABLE videos ADD COLUMN captured_at_source TEXT;");
        // The old migration copied import timestamps; none of those values are trusted.
        db.exec("UPDATE videos SET captured_at = NULL;");
      }
    } catch (e) {
      console.warn('[VideoDatabase] Video table migration warning:', e.message);
    }

    // 4. Video Shots Table (Storyboards / Scenes)
    db.exec(`
      CREATE TABLE IF NOT EXISTS video_shots (
        id TEXT PRIMARY KEY,
        video_id TEXT NOT NULL,
        shot_index INTEGER NOT NULL,
        start_time REAL NOT NULL,
        end_time REAL NOT NULL,
        duration REAL NOT NULL,
        shot_type TEXT,
        camera_movement TEXT,
        subject TEXT,
        visual_description TEXT,
        composition TEXT,
        tags TEXT DEFAULT '[]',
        quality_score REAL DEFAULT 3,
        keyframe_path TEXT,
        created_at TEXT DEFAULT (datetime('now', 'localtime')),
        FOREIGN KEY(video_id) REFERENCES videos(id) ON DELETE CASCADE
      );
    `);

    // 5. Video Audio Table (Transcripts, Beats, Silence Intervals)
    db.exec(`
      CREATE TABLE IF NOT EXISTS video_audio (
        video_id TEXT PRIMARY KEY,
        transcripts TEXT DEFAULT '[]',
        bgm_type TEXT,
        bgm_mood TEXT,
        bpm REAL DEFAULT 0,
        beats TEXT DEFAULT '[]',
        silence_intervals TEXT DEFAULT '[]',
        sfx_cues TEXT DEFAULT '[]',
        updated_at TEXT DEFAULT (datetime('now', 'localtime')),
        FOREIGN KEY(video_id) REFERENCES videos(id) ON DELETE CASCADE
      );
    `);

    // 6. FTS5 Virtual Table for Fast Hybrid Search
    try {
      db.exec(`
        CREATE VIRTUAL TABLE IF NOT EXISTS video_shots_fts USING fts5(
          shot_id UNINDEXED,
          video_id UNINDEXED,
          subject,
          visual_description,
          shot_type,
          camera_movement,
          tags
        );
      `);
    } catch (e) {
      // In case FTS5 is not available in some environment
      console.warn('[VideoDatabase] FTS5 setup warning:', e.message);
    }
  ensureMusicCatalogSchema(db);
  ensureMusicAnalysisSchema(db);
  ensureProjectSchema(db);
  ensureImageSchema(db);
  ensureFolderLibrarySchema(db);

  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
}

/**
 * 分类目录的所属素材库。
 *
 * 视频库与图片库的目录树必须彼此独立：历史上图片库直接复用 folders 表，
 * 在图片库删一个“空目录”会连视频库的目录一起删掉（videos.folder_id 被置空）。
 * 现在每个目录行都带 library 标记，两个仓储只读写自己那一侧。
 */
export function ensureFolderLibrarySchema(db) {
  const columns = new Set(db.prepare('PRAGMA table_info(folders)').all().map((row) => row.name));
  if (!columns.has('library')) {
    db.exec("ALTER TABLE folders ADD COLUMN library TEXT NOT NULL DEFAULT 'video';");
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_folders_library ON folders(library, level ASC, sort_order ASC, name ASC);');

  // 旧数据修补：被图片引用的目录（及其祖先）属于图片库；含视频的子树保持视频库不动。
  let referenced = [];
  try {
    referenced = db.prepare('SELECT DISTINCT folder_id AS id FROM images WHERE folder_id IS NOT NULL').all();
  } catch {
    return;
  }
  if (!referenced.length) return;

  const videoFolderIds = new Set(db.prepare('SELECT DISTINCT folder_id AS id FROM videos WHERE folder_id IS NOT NULL').all().map((row) => row.id));
  const childrenOf = db.prepare('SELECT id FROM folders WHERE parent_id = ?');
  const parentOf = db.prepare('SELECT parent_id FROM folders WHERE id = ?');
  const markImage = db.prepare("UPDATE folders SET library = 'image' WHERE id = ? AND library != 'image'");

  const subtreeHasVideo = (rootId) => {
    const queue = [rootId];
    const seen = new Set();
    while (queue.length) {
      const id = queue.shift();
      if (seen.has(id)) continue;
      seen.add(id);
      if (videoFolderIds.has(id)) return true;
      for (const child of childrenOf.all(id)) queue.push(child.id);
    }
    return false;
  };

  for (const row of referenced) {
    let current = row.id;
    const chain = [];
    while (current && !chain.includes(current)) {
      chain.push(current);
      current = parentOf.get(current)?.parent_id ?? null;
    }
    for (const id of chain) {
      if (subtreeHasVideo(id)) continue;
      markImage.run(id);
    }
  }
}


/** 音乐目录：本地引用、授权声明与指纹。
 */
export function ensureMusicCatalogSchema(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS local_music_catalog (       id TEXT PRIMARY KEY,       file_path TEXT NOT NULL UNIQUE,       file_name TEXT NOT NULL,       file_size INTEGER NOT NULL,       title TEXT NOT NULL,       artist TEXT NOT NULL DEFAULT '',       duration REAL,       codec TEXT NOT NULL DEFAULT '',       sample_rate INTEGER,       channels INTEGER,       metadata_source TEXT NOT NULL CHECK(metadata_source IN ('filename','ffprobe','user')),       metadata_detail TEXT NOT NULL DEFAULT '{}',       source_name TEXT NOT NULL DEFAULT '',       source_url TEXT NOT NULL DEFAULT '',       license_status TEXT NOT NULL CHECK(license_status IN ('unknown','personal_confirmed')),       license_note TEXT NOT NULL DEFAULT '',       license_confirmed_at TEXT,       source_identity_json TEXT,       license_identity_json TEXT,       created_at TEXT NOT NULL     );     CREATE INDEX IF NOT EXISTS idx_local_music_created ON local_music_catalog(created_at DESC,id DESC);`);
  const columns = new Set(db.prepare('PRAGMA table_info(local_music_catalog)').all().map(row => row.name));
  if (!columns.has('source_identity_json')) db.exec('ALTER TABLE local_music_catalog ADD COLUMN source_identity_json TEXT');
  if (!columns.has('license_identity_json')) db.exec('ALTER TABLE local_music_catalog ADD COLUMN license_identity_json TEXT');
}

/** 版本化音乐分析档案（DSP 结果 + 频谱特征文件引用）。 */
export function ensureMusicAnalysisSchema(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS music_analysis_v2 (       analysis_id TEXT PRIMARY KEY,       music_id TEXT NOT NULL,       source_identity_json TEXT NOT NULL,       analysis_version TEXT NOT NULL,       method TEXT NOT NULL,       window_start_seconds REAL NOT NULL,       window_duration_seconds REAL NOT NULL,       status TEXT NOT NULL CHECK(status IN ('ok','low_confidence','silence','no_audio','error')),       bpm REAL,       bpm_confidence REAL,       tempo_candidates_json TEXT NOT NULL,       meter_json TEXT NOT NULL,       beat_times_json TEXT NOT NULL,       beat_strengths_json TEXT NOT NULL,       quarter_times_json TEXT NOT NULL,       quarter_strengths_json TEXT NOT NULL,       downbeats_json TEXT NOT NULL,       sections_json TEXT NOT NULL,       cut_candidates_json TEXT NOT NULL,       feature_meta_json TEXT,       feature_file TEXT,       created_at TEXT NOT NULL     );     CREATE INDEX IF NOT EXISTS idx_music_analysis_v2_latest ON music_analysis_v2(music_id, created_at DESC);     CREATE INDEX IF NOT EXISTS idx_music_analysis_v2_identity ON music_analysis_v2(music_id, source_identity_json, created_at DESC);`);
}

/** 剪辑项目（Agent 编排结果，按 revision 乐观锁）。 */
export function ensureProjectSchema(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS editing_projects (       id TEXT PRIMARY KEY, revision INTEGER NOT NULL, title TEXT NOT NULL,       project_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL     )`);
}

/** 图片库：物理文件、连拍堆叠、AI 选片审计与删除审计。 */
export function ensureImageSchema(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS image_stacks (
      id TEXT PRIMARY KEY,
      folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
      kind TEXT NOT NULL CHECK(kind IN ('burst','manual')),
      source TEXT NOT NULL CHECK(source IN ('auto','manual')),
      cover_image_id TEXT,
      member_count INTEGER NOT NULL DEFAULT 0,
      capture_started_at TEXT,
      capture_ended_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_image_stacks_folder ON image_stacks(folder_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS images (
      id TEXT PRIMARY KEY,
      folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
      rendition_key TEXT NOT NULL,
      stack_id TEXT REFERENCES image_stacks(id) ON DELETE SET NULL,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL UNIQUE,
      format TEXT NOT NULL CHECK(format IN ('raw','jpeg','heic','tiff','png','other')),
      is_primary INTEGER NOT NULL DEFAULT 0,
      source_identity_json TEXT,
      file_size INTEGER DEFAULT 0,
      width INTEGER DEFAULT 0,
      height INTEGER DEFAULT 0,
      orientation INTEGER DEFAULT 1,
      captured_at TEXT,
      captured_at_source TEXT,
      camera_make TEXT,
      camera_model TEXT,
      lens TEXT,
      iso INTEGER,
      aperture REAL,
      shutter_text TEXT,
      focal_length REAL,
      focal_length_35mm INTEGER,
      exposure_bias REAL,
      flash INTEGER,
      white_balance INTEGER,
      metering_mode INTEGER,
      exposure_program INTEGER,
      gps_lat REAL,
      gps_lon REAL,
      gps_alt REAL,
      rating TEXT NOT NULL DEFAULT 'unrated' CHECK(rating IN ('unrated','good','normal','rejected')),
      rating_source TEXT NOT NULL DEFAULT 'manual' CHECK(rating_source IN ('manual','ai')),
      ai_score REAL,
      ai_verdict TEXT,
      ai_reasons_json TEXT,
      ai_run_id TEXT,
      thumb_path TEXT,
      preview_path TEXT,
      preview_note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_images_folder ON images(folder_id, captured_at DESC);
    CREATE INDEX IF NOT EXISTS idx_images_stack ON images(stack_id);
    CREATE INDEX IF NOT EXISTS idx_images_rendition ON images(rendition_key);
    CREATE INDEX IF NOT EXISTS idx_images_rating ON images(rating, rating_source);

    CREATE TABLE IF NOT EXISTS image_ai_runs (
      id TEXT PRIMARY KEY,
      scope_json TEXT NOT NULL,
      provider TEXT,
      model TEXT,
      image_count INTEGER NOT NULL DEFAULT 0,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      completion_tokens INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      error TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS image_delete_log (
      id TEXT PRIMARY KEY,
      file_path TEXT NOT NULL,
      file_size INTEGER,
      mode TEXT NOT NULL,
      batch_id TEXT,
      result TEXT NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL
    );`);

  // 结构升级：为既有库补列（SQLite 没有 IF NOT EXISTS ADD COLUMN）
  const columns = new Set(db.prepare('PRAGMA table_info(images)').all().map(row => row.name));
  for (const [name, type] of [
    ['focal_length_35mm', 'INTEGER'], ['exposure_bias', 'REAL'], ['flash', 'INTEGER'],
    ['white_balance', 'INTEGER'], ['metering_mode', 'INTEGER'], ['exposure_program', 'INTEGER'],
    ['gps_lat', 'REAL'], ['gps_lon', 'REAL'], ['gps_alt', 'REAL']
  ]) {
    if (!columns.has(name)) db.exec(`ALTER TABLE images ADD COLUMN ${name} ${type}`);
  }
}
