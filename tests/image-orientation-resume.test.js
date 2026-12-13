import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { VideoDatabase } from '../src/host/db/database.js';
import { ImageStore } from '../src/host/modules/image/store.js';
import { ImageService } from '../src/host/modules/image/service.js';
import { derivedPath, effectiveOrientation, orientationFilter } from '../src/host/core/image/thumbnail.js';

/**
 * 竖拍方向：RAW 容器里的内嵌预览不带 Orientation，必须自己旋转。
 * 重复导入：中断后再次导入同一目录只补齐缺失文件，不产生重复记录。
 */

function writeJpeg(file, seed = 0) {
  const body = Buffer.alloc(1024, seed % 256);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), body, Buffer.from([0xff, 0xd9])]));
}

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'image-resume-'));
  const db = new VideoDatabase({ workspaceRoot: root });
  const store = new ImageStore(db);
  const service = new ImageService({
    db,
    mediaEngine: { getBinaries: async () => ({ ffmpeg: null }) },
    store,
    cacheDir: path.join(root, 'cache', 'images')
  });
  t.after(() => {
    try { db.db.close(); } catch {}
    fs.rmSync(root, { recursive: true, force: true });
  });
  return { root, db, store, service };
}

test('EXIF orientation maps to the ffmpeg filter that makes a photo upright', () => {
  assert.equal(orientationFilter(1), null);
  assert.equal(orientationFilter(2), 'hflip');
  assert.equal(orientationFilter(3), 'hflip,vflip');
  assert.equal(orientationFilter(4), 'vflip');
  assert.equal(orientationFilter(5), 'transpose=0');
  assert.equal(orientationFilter(6), 'transpose=1');
  assert.equal(orientationFilter(7), 'transpose=3');
  assert.equal(orientationFilter(8), 'transpose=2');
});

test('only RAW carries an orientation suffix in the derived cache name', () => {
  const cacheDir = 'C:/cache/images';
  assert.equal(effectiveOrientation('raw', 6), 6);
  assert.equal(effectiveOrientation('jpeg', 6), 1, 'ffmpeg autorotates JPEG itself');
  assert.ok(derivedPath({ cacheDir, variant: 'thumb', imageId: 'img_a', orientation: 6 }).endsWith('img_a-o6.jpg'));
  assert.ok(derivedPath({ cacheDir, variant: 'thumb', imageId: 'img_a', orientation: 1 }).endsWith('img_a.jpg'));
});

test('rotated images expose an orientation-stamped thumbnail URL', async (t) => {
  const { db, service } = fixture(t);
  db.db.prepare(`INSERT INTO images (id, folder_id, rendition_key, file_name, file_path, format, orientation, created_at, updated_at)
    VALUES (?, NULL, ?, ?, ?, 'raw', 8, '2026-10-05T00:00:00', '2026-10-05T00:00:00')`)
    .run(`img_${'a'.repeat(32)}`, 'rk_rot', 'DSC1.ARW', 'Z:\\photos\\DSC1.ARW');
  db.db.prepare(`INSERT INTO images (id, folder_id, rendition_key, file_name, file_path, format, orientation, created_at, updated_at)
    VALUES (?, NULL, ?, ?, ?, 'jpeg', 1, '2026-10-05T00:00:00', '2026-10-05T00:00:00')`)
    .run(`img_${'b'.repeat(32)}`, 'rk_flat', 'DSC2.JPG', 'Z:\\photos\\DSC2.JPG');

  const cards = service.list({}).cards;
  const rotated = cards.find((card) => card.cover.file_name === 'DSC1.ARW');
  const plain = cards.find((card) => card.cover.file_name === 'DSC2.JPG');
  assert.ok(rotated.cover.thumb_url.endsWith('?o=8'), 'rotated RAW must bust the old browser cache');
  assert.equal(plain.cover.thumb_url.includes('?o='), false);
});

test('re-importing an interrupted directory only fills in what is missing', async (t) => {
  const { root, db, service } = fixture(t);
  const source = path.join(root, 'photos', 'day1');
  ['A001.JPG', 'A002.JPG', 'A003.JPG', 'A004.JPG'].forEach((name, i) => writeJpeg(path.join(source, name), i));

  const first = await service.importDirectories({ directoryPaths: [source] });
  assert.equal(first.imported, 4);

  // 模拟导入中途被打断：前两张已入库，后两张没来得及写入
  db.db.prepare("DELETE FROM images WHERE file_name IN ('A003.JPG','A004.JPG')").run();
  assert.equal(db.db.prepare('SELECT COUNT(*) c FROM images').get().c, 2);
  const foldersBefore = db.imageFolders.getFolderTree().map((node) => `${node.name}:${(node.children || []).length}`);

  const resumed = await service.importDirectories({ directoryPaths: [source] });
  assert.equal(resumed.imported, 2, 'only the missing files are imported');
  assert.equal(resumed.duplicated, 2, 'already imported files are skipped, not duplicated');
  assert.equal(resumed.failed, 0);
  assert.equal(db.db.prepare('SELECT COUNT(*) c FROM images').get().c, 4);

  const foldersAfter = db.imageFolders.getFolderTree().map((node) => `${node.name}:${(node.children || []).length}`);
  assert.deepEqual(foldersAfter, foldersBefore, 'resume must not create duplicate folder nodes');
});

test('two concurrent imports of the same directory do not fight over rows', async (t) => {
  const { root, db, service } = fixture(t);
  const source = path.join(root, 'photos', 'day2');
  ['B001.JPG', 'B002.JPG', 'B003.JPG'].forEach((name, i) => writeJpeg(path.join(source, name), i));

  const [a, b] = await Promise.all([
    service.importDirectories({ directoryPaths: [source] }),
    service.importDirectories({ directoryPaths: [source] })
  ]);

  const sharedResults = [a, b].filter((item) => item.shared);
  assert.equal(sharedResults.length, 1, 'the second caller reuses the in-flight import');
  assert.equal(Math.max(a.imported, b.imported), 3, 'the file work is done exactly once');
  assert.equal(a.failed + b.failed, 0);
  assert.equal(db.db.prepare('SELECT COUNT(*) c FROM images').get().c, 3);
  assert.equal(db.db.prepare("SELECT COUNT(*) c FROM folders WHERE library = 'image' AND name = 'day2'").get().c, 1, 'no duplicate folder node');
});
