import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { VideoDatabase } from '../src/host/db/database.js';

/**
 * 视频库与图片库的目录树必须完全隔离。
 *
 * 历史问题：图片库直接复用 folders 表，在图片库删除一个“多出来的空目录”
 * 会把视频库的目录一起删掉，videos.folder_id 被 ON DELETE SET NULL 置空。
 */
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-library-isolation-'));
  const db = new VideoDatabase({ workspaceRoot: root });
  t.after(() => {
    try { db.db.close(); } catch {}
    fs.rmSync(root, { recursive: true, force: true });
  });
  return { root, db };
}

function insertVideo(db, folderId, name) {
  db.db.prepare(`INSERT INTO videos (id, folder_id, file_name, file_path) VALUES (?, ?, ?, ?)`)
    .run(`vid_${name}`, folderId, `${name}.MP4`, `Z:\\clips\\${name}.MP4`);
}

function insertImage(db, folderId, name) {
  db.db.prepare(`INSERT INTO images (id, folder_id, rendition_key, file_name, file_path, format, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'jpeg', '2026-10-10T00:00:00', '2026-10-10T00:00:00')`)
    .run(`img_${name}`, folderId, `rk_${name}`, `${name}.JPG`, `C:\\shots\\${name}.JPG`);
}

test('video and image folder trees are separate namespaces', (t) => {
  const { db } = fixture(t);

  const videoFolder = db.folders.createFolder('视频项目');
  insertVideo(db, videoFolder.id, 'clip1');
  const imageFolder = db.imageFolders.createFolder('图片项目');
  insertImage(db, imageFolder.id, 'shot1');

  assert.equal(db.folders.get(imageFolder.id), null, 'video repo must not see image folders');
  assert.equal(db.imageFolders.get(videoFolder.id), null, 'image repo must not see video folders');

  const videoTree = db.getFolderTree();
  const imageTree = db.imageFolders.getFolderTree();
  assert.deepEqual(videoTree.map((node) => node.name), ['视频项目']);
  assert.deepEqual(imageTree.map((node) => node.name), ['图片项目']);
  assert.equal(videoTree[0].videoCount, 1);
  assert.equal(imageTree[0].imageCount, 1);
});

test('deleting an image folder never touches the video tree', (t) => {
  const { db } = fixture(t);

  const videoRoot = db.folders.createFolder('2026国庆-甘南-阿坝-果洛');
  const videoChild = db.folders.createFolder('day1', videoRoot.id);
  insertVideo(db, videoChild.id, 'clip2');

  const imageRoot = db.imageFolders.createFolder('图片空目录');
  const imageChild = db.imageFolders.createFolder('子目录', imageRoot.id);

  db.imageFolders.deleteFolder(imageChild.id);
  db.imageFolders.deleteFolder(imageRoot.id);

  const videoTree = db.getFolderTree();
  assert.equal(videoTree.length, 1);
  assert.equal(videoTree[0].name, '2026国庆-甘南-阿坝-果洛');
  assert.equal(videoTree[0].children[0].name, 'day1');
  assert.equal(videoTree[0].videoCount, 1);

  const row = db.db.prepare('SELECT folder_id FROM videos WHERE id = ?').get('vid_clip2');
  assert.equal(row.folder_id, videoChild.id, 'video keeps its folder after image folder deletion');

  const videoFoldersLeft = db.db.prepare("SELECT COUNT(*) AS c FROM folders WHERE library = 'video'").get().c;
  assert.equal(videoFoldersLeft, 2);
});

test('cross-library folder operations are rejected instead of silently acting', (t) => {
  const { db } = fixture(t);
  const videoFolder = db.folders.createFolder('视频目录');
  const imageFolder = db.imageFolders.createFolder('图片目录');

  assert.throws(() => db.imageFolders.deleteFolder(videoFolder.id), /不属于当前素材库/);
  assert.throws(() => db.folders.deleteFolder(imageFolder.id), /不属于当前素材库/);
  assert.throws(() => db.imageFolders.createFolder('child', videoFolder.id), /不属于当前素材库/);
  assert.equal(db.folders.renameFolder(imageFolder.id, 'x'), null);

  const stillThere = db.db.prepare('SELECT COUNT(*) AS c FROM folders').get().c;
  assert.equal(stillThere, 2);
});

test('legacy rows without a library marker migrate to the video library', (t) => {
  const { db } = fixture(t);
  const columns = db.db.prepare('PRAGMA table_info(folders)').all().map((row) => row.name);
  assert.ok(columns.includes('library'));
  const folder = db.folders.createFolder('默认库');
  const stored = db.db.prepare('SELECT library FROM folders WHERE id = ?').get(folder.id);
  assert.equal(stored.library, 'video');
});

test('startup repair moves folders referenced by images into the image library', async (t) => {
  const { applySchema } = await import('../src/host/db/schema.js');
  const { db } = fixture(t);

  const videoFolder = db.folders.createFolder('视频目录');
  // 模拟旧库：图片目录曾经被当成视频目录创建，library 仍是默认的 video
  const legacyImageRoot = db.folders.createFolder('甘南旅游');
  const legacyImageChild = db.folders.createFolder('day1', legacyImageRoot.id);
  insertImage(db, legacyImageChild.id, 'legacy1');

  applySchema(db.db);

  const read = (id) => db.db.prepare('SELECT library FROM folders WHERE id = ?').get(id).library;
  assert.equal(read(videoFolder.id), 'video');
  assert.equal(read(legacyImageRoot.id), 'image');
  assert.equal(read(legacyImageChild.id), 'image');

  const imageTree = db.imageFolders.getFolderTree();
  assert.deepEqual(imageTree.map((node) => node.name), ['甘南旅游']);
  assert.equal(imageTree[0].imageCount, 1);
  assert.deepEqual(db.getFolderTree().map((node) => node.name), ['视频目录']);
});
