import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { VideoDatabase } from '../src/host/db/database.js';
import { ImageStore } from '../src/host/modules/image/store.js';
import { ImageService } from '../src/host/modules/image/service.js';

/**
 * 相册（图片分类）语义：
 * - 手动新建相册后导入一个物理目录，相册接管该目录，子文件夹成为相册下的分类；
 * - 相册已有内容时再次导入，按目录名各建一个子分类；
 * - 一次导入多个目录时，每个目录各建一个子分类。
 */

function buildJpeg(dateTimeOriginal) {
  const text = (value) => Buffer.from(`${value}\0`, 'latin1');
  const dateBuf = text(dateTimeOriginal);
  const ifd0Offset = 8;
  const ifd0Size = 2 + 1 * 12 + 4;
  const exifOffset = ifd0Offset + ifd0Size;
  const exifSize = 2 + 1 * 12 + 4;
  const dateOffset = exifOffset + exifSize;
  const tiff = Buffer.alloc(dateOffset + dateBuf.length);
  tiff.write('II', 0, 'latin1');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(ifd0Offset, 4);
  tiff.writeUInt16LE(1, ifd0Offset);
  tiff.writeUInt16LE(0x8769, ifd0Offset + 2);
  tiff.writeUInt16LE(4, ifd0Offset + 4);
  tiff.writeUInt32LE(1, ifd0Offset + 6);
  tiff.writeUInt32LE(exifOffset, ifd0Offset + 10);
  tiff.writeUInt32LE(0, ifd0Offset + 14);
  tiff.writeUInt16LE(1, exifOffset);
  tiff.writeUInt16LE(0x9003, exifOffset + 2);
  tiff.writeUInt16LE(2, exifOffset + 4);
  tiff.writeUInt32LE(dateBuf.length, exifOffset + 6);
  tiff.writeUInt32LE(dateOffset, exifOffset + 10);
  tiff.writeUInt32LE(0, exifOffset + 14);
  dateBuf.copy(tiff, dateOffset);
  const app1Length = tiff.length + 8;
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe1, (app1Length >> 8) & 0xff, app1Length & 0xff]),
    Buffer.from('Exif\u0000\u0000', 'latin1'),
    tiff,
    Buffer.from([0xff, 0xd9])
  ]);
}

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'image-album-'));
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

function writePhotos(dir, names) {
  fs.mkdirSync(dir, { recursive: true });
  names.forEach((name, index) => {
    fs.writeFileSync(path.join(dir, name), buildJpeg(`2026:10:0${(index % 9) + 1} 10:00:0${index % 10}`));
  });
}

test('an empty album adopts the imported directory and mirrors its subfolders', async (t) => {
  const { root, db, service } = fixture(t);
  const album = service.createFolder({ name: '2026 甘南' });

  const source = path.join(root, 'photos', '甘南实拍');
  writePhotos(path.join(source, 'day1'), ['A001.JPG', 'A002.JPG']);
  writePhotos(path.join(source, 'day2'), ['A003.JPG']);
  writePhotos(source, ['A000.JPG']);

  const result = await service.importDirectories({ directoryPaths: [source], parentFolderId: album.id });
  assert.equal(result.imported, 4);
  assert.equal(result.adopted_parent, true, 'empty album should adopt the imported directory');

  const albumRow = db.imageFolders.get(album.id);
  assert.equal(albumRow.name, '2026 甘南', 'adoption keeps the user-authored album name');
  assert.equal(albumRow.source_dir_path, fs.realpathSync(source));

  const tree = db.imageFolders.getFolderTree();
  assert.equal(tree.length, 1);
  assert.equal(tree[0].name, '2026 甘南');
  assert.deepEqual(tree[0].children.map((node) => node.name).sort(), ['day1', 'day2']);
  assert.equal(tree[0].imageCount, 4, 'album count rolls up every subfolder');
  assert.equal(tree[0].children.find((node) => node.name === 'day1').imageCount, 2);
});

test('a non-empty album receives each later import as its own subfolder', async (t) => {
  const { root, db, service } = fixture(t);
  const album = service.createFolder({ name: '旅行相册' });
  const first = path.join(root, 'photos', '甘南实拍');
  writePhotos(path.join(first, 'day1'), ['B001.JPG']);
  await service.importDirectories({ directoryPaths: [first], parentFolderId: album.id });

  const second = path.join(root, 'photos', '航拍');
  writePhotos(second, ['C001.JPG', 'C002.JPG']);
  const result = await service.importDirectories({ directoryPaths: [second], parentFolderId: album.id });
  assert.equal(result.adopted_parent, false, 'a non-empty album never adopts');

  const albumNode = db.imageFolders.getFolderTree()[0];
  assert.deepEqual(albumNode.children.map((node) => node.name).sort(), ['day1', '航拍']);
  assert.equal(albumNode.imageCount, 3);
});

test('importing several directories at once creates one subfolder each', async (t) => {
  const { root, db, service } = fixture(t);
  const a = path.join(root, 'photos', 'a');
  const b = path.join(root, 'photos', 'b');
  writePhotos(a, ['D001.JPG']);
  writePhotos(b, ['E001.JPG']);

  const result = await service.importDirectories({ directoryPaths: [a, b], parentFolderId: null });
  assert.equal(result.imported, 2);
  assert.equal(result.folders.length, 2);
  assert.deepEqual(db.imageFolders.getFolderTree().map((node) => node.name).sort(), ['a', 'b']);
});

test('albums can be created, renamed and deleted without touching the video library', (t) => {
  const { db, service } = fixture(t);
  const album = service.createFolder({ name: '天气好的日子' });
  assert.throws(() => service.createFolder({ name: '   ' }), /分类名称不能为空/);

  const videoFolder = db.folders.createFolder('视频分类');
  assert.throws(() => service.createFolder({ name: '子相册', parentId: videoFolder.id }), /不属于图片库/);

  const renamed = service.renameFolder(album.id, '好天气');
  assert.equal(renamed.name, '好天气');
  service.deleteFolder(album.id);

  assert.deepEqual(service.listFolders(), []);
  assert.equal(db.getFolderTree().length, 1, 'video tree stays intact');
  assert.equal(db.folders.get(videoFolder.id).name, '视频分类');
});
