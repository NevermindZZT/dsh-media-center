import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * 插件数据目录不再跟随进程工作目录：DSH Web 可能由终端、启动器或远程 attach
 * 以不同的 cwd 拉起，但同一份 web profile / DSH_HOME 只应有一份媒体库。
 */
export function resolveDshHome({ env = process.env, homedir = os.homedir() } = {}) {
  const configured = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : '';
  return configured ? path.resolve(configured) : path.join(homedir, '.dsh');
}

export function resolveMediaCenterDataDir({ env = process.env, homedir = os.homedir() } = {}) {
  const explicit = typeof env.DSH_MEDIA_CENTER_DATA_DIR === 'string' ? env.DSH_MEDIA_CENTER_DATA_DIR.trim() : '';
  if (explicit) return path.resolve(explicit);
  return path.join(resolveDshHome({ env, homedir }), 'media-center');
}

function samePath(a, b) {
  const left = path.resolve(a);
  const right = path.resolve(b);
  return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
}

/** 旧版本把数据放在 `<进程 cwd>/.dsh-media-center`；从主目录直接启动时就是 `~/.dsh-media-center`。 */
export function legacyMediaCenterDirs({ cwd = process.cwd(), homedir = os.homedir() } = {}) {
  const dirs = [];
  for (const dir of [path.join(cwd, '.dsh-media-center'), path.join(homedir, '.dsh-media-center')]) {
    const resolved = path.resolve(dir);
    if (!dirs.some(existing => samePath(existing, resolved))) dirs.push(resolved);
  }
  return dirs;
}

/** 旧数据库里保存的缓存路径是绝对路径，整目录迁移后需要同步改写。 */
export const STORED_CACHE_PATH_COLUMNS = [
  ['videos', 'storyboard_path'],
  ['video_shots', 'keyframe_path'],
  ['shot_analysis_runs', 'storyboard_path'],
  ['images', 'thumb_path'],
  ['images', 'preview_path']
];

export function rewriteStoredCachePaths(dbPath, oldPrefix, newPrefix) {
  let db;
  try {
    db = new DatabaseSync(dbPath);
    for (const [table, column] of STORED_CACHE_PATH_COLUMNS) {
      let columns;
      try { columns = db.prepare(`PRAGMA table_info(${table})`).all(); } catch { continue; }
      if (!columns.some(c => c.name === column)) continue;
      db.prepare(`UPDATE ${table} SET ${column} = replace(${column}, ?, ?) WHERE ${column} IS NOT NULL AND instr(${column}, ?) > 0`)
        .run(oldPrefix, newPrefix, oldPrefix);
    }
  } finally {
    try { db?.close(); } catch {}
  }
}

function countLibraryRecords(dbFile) {
  let db;
  try {
    db = new DatabaseSync(dbFile, { readOnly: true });
    let score = 0;
    for (const table of ['videos', 'images', 'folders', 'local_music_catalog', 'editing_projects']) {
      try { score += Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n) || 0; } catch {}
    }
    return score;
  } catch {
    return -1;
  } finally {
    try { db?.close(); } catch {}
  }
}

function copyDatabase(sourceDir, targetDb) {
  const sourceDb = path.join(sourceDir, 'media_center.db');
  const escaped = targetDb.replaceAll("'", "''");
  const source = new DatabaseSync(sourceDb, { readOnly: true });
  try {
    source.exec(`VACUUM INTO '${escaped}'`);
  } catch (error) {
    try { fs.rmSync(targetDb, { force: true }); } catch {}
    throw error;
  } finally {
    source.close();
  }
}

function adoptDirectory(source, target) {
  const targetDb = path.join(target, 'media_center.db');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (fs.existsSync(target)) {
    const entries = fs.readdirSync(target);
    if (entries.length === 0) {
      fs.rmdirSync(target);
    } else {
      if (fs.existsSync(targetDb)) return { mode: 'skipped' };
      copyDatabase(source, targetDb);
      return { mode: 'database-only', reason: 'target-not-empty' };
    }
  }
  try {
    fs.renameSync(source, target);
    return { mode: 'moved' };
  } catch (error) {
    if (!['EXDEV', 'EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
    // 跨盘或暂时被占用时不复制 GB 级缓存：只迁数据库，旧目录与缓存原样保留，库内旧路径仍然可用。
    fs.mkdirSync(target, { recursive: true });
    copyDatabase(source, targetDb);
    return { mode: 'database-only', reason: error.code };
  }
}

/**
 * 固定目录尚无数据库时，从旧的工作目录位置接管已有媒体库。
 * 多个候选（例如主目录有一份真实库、启动器目录只有一份被误建的空库）按内容条数选最丰富的一份。
 */
export function adoptLegacyMediaCenterDir({ dbDir, candidates = legacyMediaCenterDirs() } = {}) {
  if (!dbDir) return null;
  const target = path.resolve(dbDir);
  const targetDb = path.join(target, 'media_center.db');
  if (fs.existsSync(targetDb)) return null;

  const ranked = [];
  for (const candidate of candidates || []) {
    if (!candidate) continue;
    const source = path.resolve(candidate);
    if (samePath(source, target)) continue;
    const sourceDb = path.join(source, 'media_center.db');
    if (!fs.existsSync(sourceDb)) continue;
    const score = countLibraryRecords(sourceDb);
    if (score > 0) ranked.push({ source, score });
  }
  ranked.sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (!best) return null;

  try {
    const outcome = adoptDirectory(best.source, target);
    if (outcome.mode === 'skipped') return null;
    if (outcome.mode === 'moved') {
      rewriteStoredCachePaths(targetDb, best.source, target);
    }
    return { source: best.source, score: best.score, mode: outcome.mode, reason: outcome.reason || null };
  } catch (error) {
    console.warn(`[MediaCenter] Could not adopt legacy data directory ${best.source}: ${error.message}`);
    return null;
  }
}
