import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { VideoDatabase } from '../src/host/db/database.js';
import { ImageStore } from '../src/host/modules/image/store.js';
import { ImageService } from '../src/host/modules/image/service.js';
import { extractEmbeddedJpeg, parseExif } from '../src/host/core/image/exif.js';
import { isImageExtension, sniffImageFormat } from '../src/host/core/image/format.js';

/** 构造一个只含 EXIF 的最小 TIFF 结构，用于验证解析器（不是可渲染图片）。 */
function buildTiff({ make = 'TestCam', model = 'X1', dateTimeOriginal = '2026:10:10 10:00:00' } = {}) {
  const text = value => Buffer.from(`${value}\0`, 'latin1');
  const makeBuf = text(make);
  const modelBuf = text(model);
  const dateBuf = text(dateTimeOriginal);

  const ifd0Offset = 8;
  const ifd0Size = 2 + 3 * 12 + 4;
  const makeOffset = ifd0Offset + ifd0Size;
  const modelOffset = makeOffset + makeBuf.length;
  const exifOffset = modelOffset + modelBuf.length;
  const exifSize = 2 + 1 * 12 + 4;
  const dateOffset = exifOffset + exifSize;
  const buffer = Buffer.alloc(dateOffset + dateBuf.length);

  buffer.write('II', 0, 'latin1');
  buffer.writeUInt16LE(42, 2);
  buffer.writeUInt32LE(ifd0Offset, 4);

  buffer.writeUInt16LE(3, ifd0Offset);
  let cursor = ifd0Offset + 2;
  const entry = (tag, type, count, value, bytes = null) => {
    buffer.writeUInt16LE(tag, cursor);
    buffer.writeUInt16LE(type, cursor + 2);
    buffer.writeUInt32LE(count, cursor + 4);
    // EXIF 规定不超过 4 字节的值直接内联在值字段里
    if (bytes && bytes.length <= 4) bytes.copy(buffer, cursor + 8);
    else buffer.writeUInt32LE(value, cursor + 8);
    cursor += 12;
  };
  entry(0x010f, 2, makeBuf.length, makeOffset, makeBuf);
  entry(0x0110, 2, modelBuf.length, modelOffset, modelBuf);
  entry(0x8769, 4, 1, exifOffset);
  buffer.writeUInt32LE(0, cursor);

  makeBuf.copy(buffer, makeOffset);
  modelBuf.copy(buffer, modelOffset);

  buffer.writeUInt16LE(1, exifOffset);
  let exifCursor = exifOffset + 2;
  buffer.writeUInt16LE(0x9003, exifCursor);
  buffer.writeUInt16LE(2, exifCursor + 2);
  buffer.writeUInt32LE(dateBuf.length, exifCursor + 4);
  buffer.writeUInt32LE(dateOffset, exifCursor + 8);
  exifCursor += 12;
  buffer.writeUInt32LE(0, exifCursor);
  dateBuf.copy(buffer, dateOffset);

  return buffer;
}

function buildJpeg(exif) {
  const tiff = buildTiff(exif);
  const app1Length = tiff.length + 8;
  const header = Buffer.from([0xff, 0xd8, 0xff, 0xe1, (app1Length >> 8) & 0xff, app1Length & 0xff]);
  return Buffer.concat([header, Buffer.from('Exif\u0000\u0000', 'latin1'), tiff, Buffer.from([0xff, 0xd9])]);
}

/** TIFF 魔数 + 内嵌 JPEG，模拟相机 RAW 容器。 */
function buildRaw(exif) {
  // 真实 RAW 是 TIFF 容器：TIFF 头 + 原始数据 + 内嵌 JPEG 预览
  return Buffer.concat([buildTiff(exif), Buffer.alloc(4096, 0x11), buildJpeg(exif), Buffer.alloc(4096, 0x22)]);
}

test('format sniffing uses magic bytes and treats raw extensions as raw', () => {
  assert.equal(sniffImageFormat(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'a.jpg').format, 'jpeg');
  assert.equal(sniffImageFormat(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]), 'a.png').format, 'png');
  const heic = Buffer.concat([Buffer.alloc(4), Buffer.from('ftypheic', 'latin1'), Buffer.alloc(8)]);
  assert.equal(sniffImageFormat(heic, 'a.heic').format, 'heic');
  assert.equal(sniffImageFormat(buildTiff(), 'a.cr3').format, 'raw');
  assert.equal(sniffImageFormat(buildTiff(), 'a.tif').format, 'tiff');
  assert.equal(sniffImageFormat(Buffer.alloc(0), 'a.nef').format, 'raw');
  assert.equal(isImageExtension('x.HEIC'), true);
  assert.equal(isImageExtension('x.mp4'), false);
});

test('EXIF parser reads capture time, camera and lens tags', () => {
  const exif = parseExif(buildTiff({ make: 'Canon', model: 'R6', dateTimeOriginal: '2026:10:10 09:30:15' }));
  assert.equal(exif.captured_at, '2026-10-10T09:30:15');
  assert.equal(exif.captured_at_source, 'exif.DateTimeOriginal');
  assert.equal(exif.camera_make, 'Canon');
  assert.equal(exif.camera_model, 'R6');
});

test('embedded JPEG extraction picks the largest preview inside a RAW container', () => {
  const small = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(64, 1), Buffer.from([0xff, 0xd9])]);
  const large = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(40000, 2), Buffer.from([0xff, 0xd9])]);
  const raw = Buffer.concat([Buffer.from([0x49, 0x49, 0x2a, 0x00]), small, large]);
  const found = extractEmbeddedJpeg(raw);
  assert.ok(found);
  assert.equal(found.length, large.length);
  assert.equal(extractEmbeddedJpeg(Buffer.alloc(64)), null);
});

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'image-library-'));
  const db = new VideoDatabase({ workspaceRoot: root });
  t.after(() => {
    try { db.db.close(); } catch {}
    fs.rmSync(root, { recursive: true, force: true });
  });
  const store = new ImageStore(db);
  const service = new ImageService({
    db,
    mediaEngine: { getBinaries: async () => ({ ffmpeg: null }) },
    store,
    cacheDir: path.join(root, 'cache', 'images')
  });
  return { root, db, store, service };
}

test('import mirrors folders, pairs RAW with JPEG, clusters bursts and rates images', async (t) => {
  const { root, db, store, service } = fixture(t);
  const source = path.join(root, 'shots');
  fs.mkdirSync(path.join(source, 'day1'), { recursive: true });

  fs.writeFileSync(path.join(source, 'IMG_0001.JPG'), buildJpeg({ dateTimeOriginal: '2026:10:10 10:00:00' }));
  fs.writeFileSync(path.join(source, 'day1', 'IMG_0002.JPG'), buildJpeg({ dateTimeOriginal: '2026:10:10 10:00:00' }));
  fs.writeFileSync(path.join(source, 'day1', 'IMG_0003.CR3'), buildRaw({ dateTimeOriginal: '2026:10:10 10:00:01' }));
  fs.writeFileSync(path.join(source, 'day1', 'IMG_0003.JPG'), buildJpeg({ dateTimeOriginal: '2026:10:10 10:00:01' }));

  const result = await service.importDirectory({ directoryPath: source });
  assert.equal(result.imported, 4);
  assert.equal(result.duplicated, 0);
  assert.equal(result.stacks, 1);

  const rows = db.db.prepare('SELECT * FROM images ORDER BY file_name').all();
  assert.equal(rows.length, 4);

  const pair = rows.filter(row => row.file_name.startsWith('IMG_0003'));
  assert.equal(pair.length, 2);
  assert.equal(pair[0].rendition_key, pair[1].rendition_key);
  const primary = pair.find(row => row.is_primary === 1);
  assert.equal(primary.format, 'raw');

  const nested = rows.find(row => row.file_name === 'IMG_0002.JPG');
  const nestedFolder = db.db.prepare('SELECT * FROM folders WHERE id = ?').get(nested.folder_id);
  assert.equal(nestedFolder.name, 'day1');
  assert.ok(nestedFolder.source_dir_path.endsWith('day1'));

  const stack = db.db.prepare("SELECT * FROM image_stacks WHERE kind = 'burst'").get();
  assert.ok(stack);
  assert.equal(stack.member_count, 3);

  const listed = service.list({});
  assert.equal(listed.cards.length, 2); // 一个连拍堆叠 + 一张独立照片
  const stackCard = listed.cards.find(card => card.kind === 'stack');
  assert.ok(stackCard);
  assert.equal(stackCard.cover.captured_at, '2026-10-10T10:00:00');

  service.rate({ ids: [rows[0].id], rating: 'good' });
  assert.equal(store.get(rows[0].id).rating, 'good');
  assert.equal(service.list({ rating: 'good' }).cards.length, 1);

  const detail = service.detail(primary.id);
  assert.equal(detail.renditions.length, 2);
  assert.equal(detail.stack.members.length, 3);
});

test('burst clustering respects the configured gap and never merges manual stacks', async (t) => {
  const { root, db, store, service } = fixture(t);
  const source = path.join(root, 'burst');
  fs.mkdirSync(source, { recursive: true });
  fs.writeFileSync(path.join(source, 'A.JPG'), buildJpeg({ dateTimeOriginal: '2026:10:11 08:00:00' }));
  fs.writeFileSync(path.join(source, 'B.JPG'), buildJpeg({ dateTimeOriginal: '2026:10:11 08:00:01' }));
  fs.writeFileSync(path.join(source, 'C.JPG'), buildJpeg({ dateTimeOriginal: '2026:10:11 08:00:09' }));

  await service.importDirectory({ directoryPath: source });
  const stacks = db.db.prepare('SELECT * FROM image_stacks').all();
  assert.equal(stacks.length, 1);
  assert.equal(stacks[0].member_count, 2);

  db.setSetting('image_burst_gap_seconds', '10');
  const created = await service.clusterBursts({});
  assert.equal(created, 1);
  const merged = db.db.prepare('SELECT * FROM image_stacks').all();
  assert.equal(merged.length, 1);
  assert.equal(merged[0].member_count, 3);

  const rows = db.db.prepare('SELECT id FROM images ORDER BY file_name').all();
  const manual = service.stackImages({ ids: [rows[0].id, rows[1].id] });
  assert.equal(store.getStack(manual.stack.id).kind, 'manual');
  await service.clusterBursts({});
  assert.equal(store.getStack(manual.stack.id).member_count, 2);
});

test('deleting originals requires matching confirmation and verifies file identity', async (t) => {
  const { root, db, store, service } = fixture(t);
  const source = path.join(root, 'delete');
  fs.mkdirSync(source, { recursive: true });
  const file = path.join(source, 'DEL.JPG');
  fs.writeFileSync(file, buildJpeg());

  await service.importDirectory({ directoryPath: source });
  const row = db.db.prepare('SELECT * FROM images').get();

  await assert.rejects(service.deleteOriginals({ ids: [row.id], confirmText: '2' }), /确认文本/);
  assert.equal(fs.existsSync(file), true);

  // 指纹变化时必须跳过，避免删到被替换的文件
  fs.appendFileSync(file, Buffer.from([0x00]));
  const skipped = await service.deleteOriginals({ ids: [row.id], confirmText: '1' });
  assert.equal(skipped.deleted_count, 0);
  assert.equal(skipped.skipped[0].reason, 'SOURCE_CHANGED');
  assert.equal(fs.existsSync(file), true);

  const preview = service.deletePreview({ ids: [row.id] });
  assert.equal(preview.count, 1);
  assert.ok(preview.files[0].file_path.endsWith('DEL.JPG'));
  assert.equal(store.get(row.id).rating, 'unrated');
});

test('delete removes a verified file and its database row', async (t) => {
  const { root, db, store, service } = fixture(t);
  const source = path.join(root, 'purge');
  fs.mkdirSync(source, { recursive: true });
  const file = path.join(source, 'KEEP.JPG');
  fs.writeFileSync(file, buildJpeg());
  await service.importDirectory({ directoryPath: source });
  const row = db.db.prepare('SELECT * FROM images').get();

  const result = await service.deleteOriginals({ ids: [row.id], confirmText: '1' });
  assert.equal(result.deleted_count, 1);
  assert.equal(fs.existsSync(file), false);
  assert.equal(store.get(row.id), null);
  const log = db.db.prepare('SELECT * FROM image_delete_log').get();
  assert.equal(log.result, 'deleted');
});

/** 固定布局的 TIFF：IFD0(Make/Model/ExifIFD/GPSIFD) + Exif + GPS。 */
function buildExifTiff() {
  const text = value => Buffer.from(value + '\0', 'latin1');
  const make = text('Canon');
  const date = text('2026:10:10 10:00:00');
  const rational = (num, den) => { const b = Buffer.alloc(8); b.writeUInt32LE(num, 0); b.writeUInt32LE(den, 4); return b; };
  const srational = (num, den) => { const b = Buffer.alloc(8); b.writeInt32LE(num, 0); b.writeInt32LE(den, 4); return b; };

  const ifd0Start = 8, ifd0Size = 2 + 4 * 12 + 4;
  const exifStart = ifd0Start + ifd0Size, exifSize = 2 + 3 * 12 + 4;
  const gpsStart = exifStart + exifSize, gpsSize = 2 + 4 * 12 + 4;
  const poolStart = gpsStart + gpsSize;

  const makeOffset = poolStart;
  const biasOffset = makeOffset + make.length;
  const dateOffset = biasOffset + 8;
  const latOffset = dateOffset + date.length;
  const lonOffset = latOffset + 24;
  const buffer = Buffer.alloc(lonOffset + 24);

  buffer.write('II', 0, 'latin1');
  buffer.writeUInt16LE(42, 2);
  buffer.writeUInt32LE(ifd0Start, 4);

  let cursor = ifd0Start;
  buffer.writeUInt16LE(4, cursor); cursor += 2;
  const entry = (tag, type, count, value, bytes = null) => {
    buffer.writeUInt16LE(tag, cursor);
    buffer.writeUInt16LE(type, cursor + 2);
    buffer.writeUInt32LE(count, cursor + 4);
    if (bytes && bytes.length <= 4) bytes.copy(buffer, cursor + 8);
    else buffer.writeUInt32LE(value, cursor + 8);
    cursor += 12;
  };
  entry(0x010f, 2, make.length, makeOffset);
  entry(0x0110, 2, 3, 0, Buffer.from('X1\0', 'latin1'));
  entry(0x8769, 4, 1, exifStart);
  entry(0x8825, 4, 1, gpsStart);
  buffer.writeUInt32LE(0, cursor);

  cursor = exifStart;
  buffer.writeUInt16LE(3, cursor); cursor += 2;
  entry(0x9204, 10, 1, biasOffset);              // ExposureBiasValue -0.7 EV
  entry(0xa405, 3, 1, 50);                        // FocalLengthIn35mmFilm = 50 (inline SHORT)
  entry(0x9003, 2, date.length, dateOffset);
  buffer.writeUInt32LE(0, cursor);

  cursor = gpsStart;
  buffer.writeUInt16LE(4, cursor); cursor += 2;
  entry(0x0001, 2, 2, 0, Buffer.from('N\0', 'latin1'));   // GPSLatitudeRef
  entry(0x0002, 5, 3, latOffset);                            // 35°30'0"
  entry(0x0003, 2, 2, 0, Buffer.from('W\0', 'latin1'));   // GPSLongitudeRef
  entry(0x0004, 5, 3, lonOffset);                            // 99°15'0"
  buffer.writeUInt32LE(0, cursor);

  make.copy(buffer, makeOffset);
  srational(-7, 10).copy(buffer, biasOffset);
  date.copy(buffer, dateOffset);
  rational(35, 1).copy(buffer, latOffset);
  rational(30, 1).copy(buffer, latOffset + 8);
  rational(0, 1).copy(buffer, latOffset + 16);
  rational(99, 1).copy(buffer, lonOffset);
  rational(15, 1).copy(buffer, lonOffset + 8);
  rational(0, 1).copy(buffer, lonOffset + 16);
  return buffer;
}

test('EXIF parser reads exposure bias, 35mm equivalent and GPS coordinates', () => {
  const exif = parseExif(buildExifTiff());
  assert.equal(exif.camera_make, 'Canon');
  assert.equal(exif.camera_model, 'X1');
  assert.equal(exif.exposure_bias, -0.7);
  assert.equal(exif.focal_length_35mm, 50);
  assert.equal(exif.captured_at, '2026-10-10T10:00:00');
  assert.equal(exif.gps_lat, 35.5);
  assert.equal(exif.gps_lon, -99.25);
});

test('dissolving a stack returns its members to individual cards', async (t) => {
  const { root, db, service } = fixture(t);
  const source = path.join(root, 'unstack');
  fs.mkdirSync(source, { recursive: true });
  fs.writeFileSync(path.join(source, 'A.JPG'), buildJpeg({ dateTimeOriginal: '2026:10:12 07:00:00' }));
  fs.writeFileSync(path.join(source, 'B.JPG'), buildJpeg({ dateTimeOriginal: '2026:10:12 07:00:00' }));

  await service.importDirectory({ directoryPath: source });
  const stack = db.db.prepare('SELECT * FROM image_stacks').get();
  assert.ok(stack);
  assert.equal(service.list({}).cards.length, 1);

  service.dissolveStack(stack.id);
  assert.equal(db.db.prepare('SELECT COUNT(*) AS n FROM image_stacks').get().n, 0);
  assert.equal(service.list({}).cards.length, 2);
});
