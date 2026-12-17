import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { VideoDatabase } from '../src/host/db/database.js';
import {
  resolveMediaCenterDataDir,
  legacyMediaCenterDirs,
  rewriteStoredCachePaths
} from '../src/host/db/data-dir.js';

function tempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-media-center-data-dir-'));
}

function cleanup(t, root, db = null) {
  t.after(() => {
    try { db?.db?.close(); } catch {}
    fs.rmSync(root, { recursive: true, force: true });
  });
}

function seedLegacyLibrary(workspaceDir, { videos = 0, images = 0 } = {}) {
  fs.mkdirSync(workspaceDir, { recursive: true });
  const db = new VideoDatabase({ workspaceRoot: workspaceDir, backups: false });
  const legacyDir = path.join(workspaceDir, '.dsh-media-center');
  const cacheFiles = [];
  try {
    const insertVideo = db.db.prepare('INSERT INTO videos (id, file_name, file_path, storyboard_path) VALUES (?, ?, ?, ?)');
    for (let i = 0; i < videos; i++) {
      const storyboard = path.join(legacyDir, 'cache', 'storyboards', `vid_${i}_storyboard.jpg`);
      fs.mkdirSync(path.dirname(storyboard), { recursive: true });
      fs.writeFileSync(storyboard, 'storyboard');
      cacheFiles.push(storyboard);
      insertVideo.run(`vid_${i}`, `v${i}.mp4`, path.join(workspaceDir, `v${i}.mp4`), storyboard);
    }
    const insertImage = db.db.prepare(`INSERT INTO images
      (id, rendition_key, file_name, file_path, format, thumb_path, preview_path, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'raw', ?, ?, ?, ?)`);
    for (let i = 0; i < images; i++) {
      const thumb = path.join(legacyDir, 'cache', 'images', 'thumbs', `img_${i}.jpg`);
      const preview = path.join(legacyDir, 'cache', 'images', 'previews', `img_${i}.jpg`);
      for (const file of [thumb, preview]) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, 'image');
        cacheFiles.push(file);
      }
      const now = new Date().toISOString();
      insertImage.run(`img_${i}`, `raw:${i}`, `DSC${i}.ARW`, path.join(workspaceDir, `DSC${i}.ARW`), thumb, preview, now, now);
    }
  } finally {
    db.db.close();
  }
  return {
    dir: legacyDir,
    cacheFiles,
    storyboard: videos ? path.join(legacyDir, 'cache', 'storyboards', 'vid_0_storyboard.jpg') : null,
    thumb: images ? path.join(legacyDir, 'cache', 'images', 'thumbs', 'img_0.jpg') : null,
    preview: images ? path.join(legacyDir, 'cache', 'images', 'previews', 'img_0.jpg') : null
  };
}

function count(db, table) {
  return db.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
}

test('data directory follows DSH_HOME instead of the launch cwd', (t) => {
  const root = tempRoot();
  cleanup(t, root);
  const homedir = path.join(root, 'home');
  const dshHome = path.join(root, 'dsh-home');

  assert.equal(
    resolveMediaCenterDataDir({ env: { DSH_HOME: dshHome }, homedir }),
    path.join(path.resolve(dshHome), 'media-center')
  );
  assert.equal(
    resolveMediaCenterDataDir({ env: {}, homedir }),
    path.join(homedir, '.dsh', 'media-center')
  );
  assert.equal(
    resolveMediaCenterDataDir({ env: { DSH_HOME: dshHome, DSH_MEDIA_CENTER_DATA_DIR: path.join(root, 'custom') }, homedir }),
    path.resolve(root, 'custom')
  );
});

test('first start adopts the richest legacy library, moves its cache and rewrites stored paths', (t) => {
  const root = tempRoot();
  const launcherCwd = path.join(root, 'launcher-cwd');
  const home = path.join(root, 'home');
  const canonical = path.join(root, 'dsh-home', 'media-center');

  const emptyLegacy = seedLegacyLibrary(launcherCwd, { videos: 0, images: 0 });
  const richLegacy = seedLegacyLibrary(home, { videos: 2, images: 3 });
  const candidates = legacyMediaCenterDirs({ cwd: launcherCwd, homedir: home });
  assert.deepEqual(candidates, [emptyLegacy.dir, richLegacy.dir]);

  const db = new VideoDatabase({ workspaceRoot: launcherCwd, dataDir: canonical, backups: false, legacyDirs: candidates });
  cleanup(t, root, db);

  assert.equal(db.dbPath, path.join(canonical, 'media_center.db'));
  assert.equal(count(db, 'videos'), 2);
  assert.equal(count(db, 'images'), 3);
  assert.equal(fs.existsSync(richLegacy.dir), false, 'adopted legacy directory is moved, not duplicated');
  assert.ok(fs.existsSync(emptyLegacy.dir), 'unselected empty legacy directory stays untouched');

  const storyboard = path.join(canonical, 'cache', 'storyboards', 'vid_0_storyboard.jpg');
  const thumb = path.join(canonical, 'cache', 'images', 'thumbs', 'img_0.jpg');
  const preview = path.join(canonical, 'cache', 'images', 'previews', 'img_0.jpg');
  for (const file of [storyboard, thumb, preview]) assert.ok(fs.existsSync(file), `moved cache exists: ${file}`);

  const video = db.db.prepare('SELECT storyboard_path FROM videos WHERE id = ?').get('vid_0');
  assert.equal(video.storyboard_path, storyboard);
  const image = db.db.prepare('SELECT thumb_path, preview_path FROM images WHERE id = ?').get('img_0');
  assert.equal(image.thumb_path, thumb);
  assert.equal(image.preview_path, preview);
});

test('existing canonical database is never replaced by a legacy candidate', (t) => {
  const root = tempRoot();
  const canonical = path.join(root, 'dsh-home', 'media-center');
  const launcherCwd = path.join(root, 'launcher-cwd');
  const home = path.join(root, 'home');

  const existing = new VideoDatabase({ workspaceRoot: launcherCwd, dataDir: canonical, backups: false, legacyDirs: [] });
  existing.db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run('canonical_marker', 'keep-me');
  existing.db.close();

  const legacy = seedLegacyLibrary(home, { videos: 4, images: 5 });
  const db = new VideoDatabase({
    workspaceRoot: launcherCwd,
    dataDir: canonical,
    backups: false,
    legacyDirs: legacyMediaCenterDirs({ cwd: launcherCwd, homedir: home })
  });
  cleanup(t, root, db);

  assert.equal(count(db, 'videos'), 0);
  assert.equal(db.db.prepare('SELECT value FROM settings WHERE key = ?').get('canonical_marker').value, 'keep-me');
  assert.ok(fs.existsSync(path.join(legacy.dir, 'media_center.db')), 'legacy library stays where it was');
});

test('an empty legacy database does not get adopted as the new library', (t) => {
  const root = tempRoot();
  const canonical = path.join(root, 'dsh-home', 'media-center');
  const launcherCwd = path.join(root, 'launcher-cwd');
  const emptyLegacy = seedLegacyLibrary(launcherCwd, { videos: 0, images: 0 });

  const db = new VideoDatabase({
    workspaceRoot: launcherCwd,
    dataDir: canonical,
    backups: false,
    legacyDirs: legacyMediaCenterDirs({ cwd: launcherCwd, homedir: path.join(root, 'home') })
  });
  cleanup(t, root, db);

  assert.equal(db.dbPath, path.join(canonical, 'media_center.db'));
  assert.ok(fs.existsSync(emptyLegacy.dir), 'empty legacy directory is left alone');
});

test('rewriteStoredCachePaths only rewrites cached artifact columns, not user source paths', (t) => {
  const root = tempRoot();
  const legacy = seedLegacyLibrary(path.join(root, 'old'), { videos: 1, images: 1 });
  const target = path.join(root, 'new', 'media-center');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.renameSync(legacy.dir, target);

  rewriteStoredCachePaths(path.join(target, 'media_center.db'), legacy.dir, target);
  const db = new VideoDatabase({ workspaceRoot: target, dataDir: target, backups: false, legacyDirs: [] });
  cleanup(t, root, db);

  const video = db.db.prepare('SELECT file_path, storyboard_path FROM videos WHERE id = ?').get('vid_0');
  assert.equal(video.file_path, path.join(root, 'old', 'v0.mp4'));
  assert.equal(video.storyboard_path, path.join(target, 'cache', 'storyboards', 'vid_0_storyboard.jpg'));
  const image = db.db.prepare('SELECT file_path, thumb_path, preview_path FROM images WHERE id = ?').get('img_0');
  assert.equal(image.file_path, path.join(root, 'old', 'DSC0.ARW'));
  assert.equal(image.thumb_path, path.join(target, 'cache', 'images', 'thumbs', 'img_0.jpg'));
  assert.equal(image.preview_path, path.join(target, 'cache', 'images', 'previews', 'img_0.jpg'));
});
