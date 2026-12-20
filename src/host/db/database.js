import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { applySchema } from './schema.js';
import { backupIfDue } from './backup.js';
import { FolderRepository } from './repositories/folder-repository.js';
import { SettingsRepository } from './repositories/settings-repository.js';
import { VideoRepository } from './repositories/video-repository.js';
import { adoptLegacyMediaCenterDir } from './data-dir.js';

export class VideoDatabase {
  constructor(options = {}) {
    this.workspaceRoot = options.workspaceRoot || process.cwd();
    // 生产入口传入 dataDir（位于 DSH_HOME 下），与启动方式/工作目录解耦；
    // 仅传 workspaceRoot 的调用（测试与库用法）仍使用 <workspaceRoot>/.dsh-media-center。
    this.dbDir = options.dataDir ? path.resolve(options.dataDir) : path.join(this.workspaceRoot, '.dsh-media-center');
    this.legacyDbDir = path.join(this.workspaceRoot, '.dsh-video-manager');
    this.cacheDir = path.join(this.dbDir, 'cache');
    this.storyboardsDir = path.join(this.cacheDir, 'storyboards');
    this.keyframesDir = path.join(this.cacheDir, 'keyframes');
    this.previewsDir = path.join(this.cacheDir, 'previews');
    this.exportsDir = path.join(this.cacheDir, 'exports');

    this.customDbPath = options.databasePath || null;
    this.dbPath = this.customDbPath || path.join(this.dbDir, 'media_center.db');
    this.backupsDir = path.join(this.dbDir, 'backups');
    this.enableBackups = options.backups !== false;

    if (options.dataDir && !this.customDbPath) {
      const adopted = adoptLegacyMediaCenterDir({ dbDir: this.dbDir, candidates: options.legacyDirs });
      if (adopted) {
        const detail = adopted.mode === 'moved'
          ? 'moved with cache'
          : `copied database only (${adopted.reason}); legacy cache stays at ${adopted.source}`;
        console.log(`[MediaCenter] Adopted existing library from ${adopted.source} (${adopted.score} records, ${detail})`);
      }
    }
    this.migrateLegacyData();
    this.ensureDirs();
    this.initDb();

    this.settings = new SettingsRepository(this.db);
    this.folders = new FolderRepository(this.db, { library: 'video' });
    this.imageFolders = new FolderRepository(this.db, { library: 'image' });
    this.videos = new VideoRepository(this.db, { folders: this.folders });
  }

  migrateLegacyData() {
    if (this.customDbPath || fs.existsSync(this.dbPath)) return;
    const legacyDbPath = path.join(this.legacyDbDir, 'video_manager.db');
    if (!fs.existsSync(legacyDbPath)) return;
    try {
      fs.mkdirSync(this.dbDir, { recursive: true });
      const legacyCache = path.join(this.legacyDbDir, 'cache');
      if (fs.existsSync(legacyCache) && !fs.existsSync(this.cacheDir)) {
        fs.cpSync(legacyCache, this.cacheDir, { recursive: true });
      }
      const escaped = this.dbPath.replaceAll("'", "''");
      const source = new DatabaseSync(legacyDbPath, { readOnly: true });
      try { source.exec(`VACUUM INTO '${escaped}'`); } finally { source.close(); }
      const migrated = new DatabaseSync(this.dbPath);
      try {
        const tables = new Set(migrated.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name));
        const columns = [['videos', 'storyboard_path'], ['video_shots', 'keyframe_path'], ['shot_analysis_runs', 'storyboard_path']];
        for (const [table, column] of columns) {
          if (!tables.has(table)) continue;
          migrated.prepare(`UPDATE ${table} SET ${column}=replace(${column}, ?, ?) WHERE ${column} LIKE ?`)
            .run(this.legacyDbDir, this.dbDir, `${this.legacyDbDir}%`);
        }
      } finally { migrated.close(); }
      console.log(`[MediaCenter] Migrated data directory to ${this.dbDir}`);
    } catch (error) {
      console.warn('[MediaCenter] Legacy data migration failed:', error.message);
    }
  }

  ensureDirs() {
    if (!fs.existsSync(this.dbDir)) {
      fs.mkdirSync(this.dbDir, { recursive: true });
    }
    if (!fs.existsSync(this.storyboardsDir)) {
      fs.mkdirSync(this.storyboardsDir, { recursive: true });
    }
    if (!fs.existsSync(this.keyframesDir)) {
      fs.mkdirSync(this.keyframesDir, { recursive: true });
    }
    if (!fs.existsSync(this.previewsDir)) {
      fs.mkdirSync(this.previewsDir, { recursive: true });
    }
    if (!fs.existsSync(this.exportsDir)) {
      fs.mkdirSync(this.exportsDir, { recursive: true });
    }

    // Auto-update .gitignore
    try {
      const gitignorePath = path.join(this.workspaceRoot, '.gitignore');
      if (fs.existsSync(gitignorePath)) {
        const content = fs.readFileSync(gitignorePath, 'utf8');
        if (!content.includes('.dsh-media-center')) {
          fs.appendFileSync(gitignorePath, '\n# DSH Media Center data and cache\n.dsh-media-center/\n.dsh-video-manager/\n');
        }
      }
    } catch {
      // ignore gitignore update failure
    }
  }

  initDb() {
    this.db = new DatabaseSync(this.dbPath);
    applySchema(this.db);
    if (this.enableBackups) {
      this.lastBackupPath = backupIfDue({ db: this.db, dbPath: this.dbPath, backupsDir: this.backupsDir });
    }
  }


  // ---- 全局设置读写（委托给 SettingsRepository） ----
  getSetting(...args) { return this.settings.getSetting(...args); }
  setSetting(...args) { return this.settings.setSetting(...args); }
  getAllSettings(...args) { return this.settings.getAllSettings(...args); }
  // ---- 多级分类目录：镜像、递归查询、重命名与安全删除（委托给 FolderRepository） ----
  ensureFolder(...args) { return this.folders.ensureFolder(...args); }
  getFolderTree(...args) { return this.folders.getFolderTree(...args); }
  getAllDescendantFolderIds(...args) { return this.folders.getAllDescendantFolderIds(...args); }
  createFolder(...args) { return this.folders.createFolder(...args); }
  deleteFolder(...args) { return this.folders.deleteFolder(...args); }
  renameFolder(...args) { return this.folders.renameFolder(...args); }
  // ---- 视频素材、分镜、音频与语义检索（委托给 VideoRepository） ----
  upsertVideo(...args) { return this.videos.upsertVideo(...args); }
  insertVideoIfAbsent(...args) { return this.videos.insertVideoIfAbsent(...args); }
  updateStoryboardState(...args) { return this.videos.updateStoryboardState(...args); }
  clearVideoStoryboard(...args) { return this.videos.clearVideoStoryboard(...args); }
  setVideoStoryboard(...args) { return this.videos.setVideoStoryboard(...args); }
  getPendingStoryboardVideos(...args) { return this.videos.getPendingStoryboardVideos(...args); }
  getReadyStoryboardVideos(...args) { return this.videos.getReadyStoryboardVideos(...args); }
  resetStoryboardCache(...args) { return this.videos.resetStoryboardCache(...args); }
  getPendingCaptureTimes(...args) { return this.videos.getPendingCaptureTimes(...args); }
  updateCaptureTime(...args) { return this.videos.updateCaptureTime(...args); }
  getVideoById(...args) { return this.videos.getVideoById(...args); }
  getVideoByPath(...args) { return this.videos.getVideoByPath(...args); }
  getVideoImportRecord(...args) { return this.videos.getVideoImportRecord(...args); }
  listVideoImportRecords(...args) { return this.videos.listVideoImportRecords(...args); }
  queryVideos(...args) { return this.videos.queryVideos(...args); }
  countVideos(...args) { return this.videos.countVideos(...args); }
  deleteVideo(...args) { return this.videos.deleteVideo(...args); }
  batchMoveVideos(...args) { return this.videos.batchMoveVideos(...args); }
  batchDeleteVideos(...args) { return this.videos.batchDeleteVideos(...args); }
  getVideoShots(...args) { return this.videos.getVideoShots(...args); }
  upsertShots(...args) { return this.videos.upsertShots(...args); }
  getVideoAudio(...args) { return this.videos.getVideoAudio(...args); }
  upsertVideoAudio(...args) { return this.videos.upsertVideoAudio(...args); }
  searchShots(...args) { return this.videos.searchShots(...args); }
}
