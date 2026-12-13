import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { VideoDatabase } from '../src/host/db/database.js';
import { ImageStore } from '../src/host/modules/image/store.js';
import { ImageService } from '../src/host/modules/image/service.js';

/**
 * 导入只读元数据，不批量解码：缩略图/预览在浏览器真正渲染某张时才生成。
 * 这里用不存在的 ffmpeg 路径验证"导入零解码 + 按需生成失败会被记住"。
 */

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'image-preview-lazy-'));
  const db = new VideoDatabase({ workspaceRoot: root });
  const store = new ImageStore(db);
  const state = { binaries: 0 };
  const service = new ImageService({
    db,
    mediaEngine: {
      getBinaries: async () => {
        state.binaries += 1;
        return { ffmpeg: path.join(root, 'no-such-ffmpeg') };
      }
    },
    store,
    cacheDir: path.join(root, 'cache', 'images')
  });
  t.after(() => {
    try { db.db.close(); } catch {}
    fs.rmSync(root, { recursive: true, force: true });
  });
  return { root, db, store, service, state };
}

function writeJpeg(file) {
  // 只需 JPEG 魔数即可被识别；导入阶段不再解析像素
  const body = Buffer.alloc(2048, 0x11);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), body, Buffer.from([0xff, 0xd9])]));
}

test('importing touches no decoder and leaves previews to be built on demand', async (t) => {
  const { root, db, service, state } = fixture(t);
  const source = path.join(root, 'photos');
  writeJpeg(path.join(source, 'A001.JPG'));
  writeJpeg(path.join(source, 'A002.JPG'));

  const result = await service.importDirectories({ directoryPaths: [source] });
  assert.equal(result.imported, 2);
  assert.equal(state.binaries, 0, 'import must not ask for ffmpeg at all');

  const rows = db.db.prepare('SELECT id, thumb_path, preview_path FROM images').all();
  assert.equal(rows.length, 2);
  for (const row of rows) {
    assert.equal(row.thumb_path, null, 'no thumbnail is produced during import');
    assert.equal(row.preview_path, null, 'no preview is produced during import');
  }

  const card = service.list({}).cards[0].cover;
  assert.ok(card.thumb_url, 'cards still expose a lazy thumbnail URL');
  assert.ok(card.preview_url, 'cards still expose a lazy preview URL');
});

test('on-demand generation reports failure instead of retrying every frame', async (t) => {
  const { root, db, service } = fixture(t);
  const source = path.join(root, 'photos');
  writeJpeg(path.join(source, 'B001.JPG'));
  await service.importDirectories({ directoryPaths: [source] });

  const row = db.db.prepare('SELECT id FROM images').get();
  const thumb = await service.ensureDerived(row.id, 'thumb');
  assert.equal(thumb, null, 'a broken decoder yields no file');
  const note = db.db.prepare('SELECT preview_note FROM images WHERE id = ?').get(row.id).preview_note;
  assert.ok(note, 'the failure reason is stored');
  assert.equal(await service.ensureDerived('img_doesnotexist', 'thumb'), null);
});
