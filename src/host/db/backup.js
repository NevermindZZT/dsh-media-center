import fs from 'node:fs';
import path from 'node:path';

const BACKUP_PATTERN = /^media_center-\d{8}T\d{6}Z\.db$/;

/**
 * 数据库快照：每天最多一份，只留最近若干份。
 *
 * 目录树被误删、素材归属被误改这类事故无法从源文件恢复，
 * 一个固定的本地快照能在事故发生后把目录结构与标注找回来。
 * 用 VACUUM INTO 生成一致性副本，失败不阻塞启动。
 */
export function backupIfDue({ db, dbPath, backupsDir, keep = 7, intervalHours = 20 } = {}) {
  try {
    if (!db || !dbPath || !backupsDir || !fs.existsSync(dbPath)) return null;
    fs.mkdirSync(backupsDir, { recursive: true });
    const existing = fs.readdirSync(backupsDir).filter((name) => BACKUP_PATTERN.test(name)).sort();
    const latest = existing[existing.length - 1];
    if (latest) {
      const stat = fs.statSync(path.join(backupsDir, latest));
      if (Date.now() - stat.mtimeMs < intervalHours * 3600 * 1000) return path.join(backupsDir, latest);
    }

    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '');
    const target = path.join(backupsDir, `media_center-${stamp}.db`);
    db.exec(`VACUUM INTO '${target.replaceAll("'", "''")}'`);

    const after = fs.readdirSync(backupsDir).filter((name) => BACKUP_PATTERN.test(name)).sort();
    for (const name of after.slice(0, Math.max(0, after.length - keep))) {
      fs.rmSync(path.join(backupsDir, name), { force: true });
    }
    return target;
  } catch (error) {
    console.warn('[MediaCenter] Database backup skipped:', error.message);
    return null;
  }
}
