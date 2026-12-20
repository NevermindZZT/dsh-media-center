import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { VideoDatabase } from '../src/host/db/database.js';
import { MediaEngine } from '../src/host/media/engine.js';
import { createMediaCenterApiHandler } from '../src/host/api/router.js';
import {
  AUTO_STORYBOARD_MAX_MINUTES_KEY,
  getAutoStoryboardMaxMinutes,
  normalizeAutoStoryboardMaxMinutes,
  shouldAutoGenerateStoryboard
} from '../src/host/media/auto-storyboard.js';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-auto-storyboard-'));
  const sourceDir = path.join(root, 'media');
  fs.mkdirSync(sourceDir, { recursive: true });
  const db = new VideoDatabase({ workspaceRoot: root });
  const engine = new MediaEngine(db);
  const generated = [];
  const durationFor = (name) => name.startsWith('long') ? 300 : name.startsWith('exact') ? 120 : name.startsWith('mid') ? 90 : 30;
  engine.getBinaries = async () => ({ available: true, ffmpeg: 'ffmpeg', ffprobe: 'ffprobe' });
  engine.probeVideo = async filePath => ({
    file_path: filePath,
    file_name: path.basename(filePath),
    file_size: fs.statSync(filePath).size,
    duration: durationFor(path.basename(filePath)),
    width: 320, height: 180, fps: 30, codec: 'TEST', bitrate: 0,
    audio_channels: 0, sample_rate: 0, captured_at: null, captured_at_source: 'unknown'
  });
  engine.generateStoryboard = async video => {
    generated.push(video.id);
    const record = db.getVideoImportRecord(video.id);
    if (!record) return null;
    const output = path.join(db.storyboardsDir, `${video.id}_stub.jpg`);
    fs.writeFileSync(output, Buffer.from([0xff, 0xd8, 0xff, 0xff, 0xd9]));
    db.setVideoStoryboard(video.id, record.file_path, output);
    return output;
  };
  t.after(() => { db.db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const addFile = (name, content = name) => {
    const filePath = path.join(sourceDir, name);
    fs.writeFileSync(filePath, content);
    return filePath;
  };
  return { root, sourceDir, db, engine, generated, addFile };
}

function request(handler, method, url, body) {
  return new Promise((resolve, reject) => {
    const req = Readable.from(body === undefined ? [] : [JSON.stringify(body)]);
    req.method = method; req.url = url; req.headers = {};
    const res = {
      writeHead(status) { this.status = status; },
      end(buffer) {
        try { resolve({ status: this.status, body: buffer ? JSON.parse(buffer.toString()) : null }); }
        catch (error) { reject(error); }
      }
    };
    Promise.resolve(handler(req, res)).catch(reject);
  });
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, { timeout = 2000 } = {}) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await fn();
    if (value) return value;
    await sleep(5);
  }
  throw new Error('condition timed out');
}

test('auto-storyboard threshold defaults to 2 minutes and validates 0–1440', () => {
  const settings = new Map();
  const db = { getSetting: key => settings.get(key) };
  assert.equal(getAutoStoryboardMaxMinutes(db), 2);
  settings.set(AUTO_STORYBOARD_MAX_MINUTES_KEY, '0');
  assert.equal(getAutoStoryboardMaxMinutes(db), 0);
  settings.set(AUTO_STORYBOARD_MAX_MINUTES_KEY, '1.5');
  assert.equal(getAutoStoryboardMaxMinutes(db), 1.5);
  settings.set(AUTO_STORYBOARD_MAX_MINUTES_KEY, 'not-a-number');
  assert.equal(getAutoStoryboardMaxMinutes(db), 2);

  assert.equal(normalizeAutoStoryboardMaxMinutes('2'), 2);
  assert.equal(normalizeAutoStoryboardMaxMinutes('0'), 0);
  assert.equal(normalizeAutoStoryboardMaxMinutes(1.5), 1.5);
  for (const invalid of ['', '   ', null, undefined, true, 'abc', -0.1, 1440.1, Infinity, NaN]) {
    assert.throws(() => normalizeAutoStoryboardMaxMinutes(invalid), /0–1440/);
  }

  assert.equal(shouldAutoGenerateStoryboard({ duration: 120 }, 2), true);
  assert.equal(shouldAutoGenerateStoryboard({ duration: 120.01 }, 2), false);
  assert.equal(shouldAutoGenerateStoryboard({ duration: 60 }, 1), true);
  assert.equal(shouldAutoGenerateStoryboard({ duration: 60.01 }, 1), false);
  assert.equal(shouldAutoGenerateStoryboard({ duration: 0.1 }, 0), false);
  assert.equal(shouldAutoGenerateStoryboard({ duration: null }, 0), true);
});

test('settings API reads the default and persists/validates the threshold', async t => {
  const f = fixture(t);
  const handler = createMediaCenterApiHandler({ db: f.db, mediaEngine: f.engine });
  let response = await request(handler, 'GET', '/api/media-center/status');
  assert.equal(response.status, 200);
  assert.equal(response.body.settings.auto_storyboard_max_minutes, 2);

  response = await request(handler, 'POST', '/api/media-center/settings', { auto_storyboard_max_minutes: 1.5 });
  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.settings.auto_storyboard_max_minutes, 1.5);
  assert.equal(f.db.getSetting(AUTO_STORYBOARD_MAX_MINUTES_KEY), '1.5');

  for (const invalid of [1441, -1, '', 'abc']) {
    response = await request(handler, 'POST', '/api/media-center/settings', { auto_storyboard_max_minutes: invalid });
    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.match(response.body.error, /0–1440/);
    assert.equal(f.db.getSetting(AUTO_STORYBOARD_MAX_MINUTES_KEY), '1.5');
  }

  response = await request(handler, 'GET', '/api/media-center/status');
  assert.equal(response.body.settings.auto_storyboard_max_minutes, 1.5);
});

test('import auto-generates storyboards up to the threshold and skips longer videos', async t => {
  const f = fixture(t);
  const short = f.addFile('short.mp4');
  const exact = f.addFile('exact.mp4');
  const long = f.addFile('long.mp4');
  const originals = [short, exact, long].map(file => fs.readFileSync(file));

  const { job } = f.engine.startImportJob({ kind: 'files', file_paths: [short, exact, long] });
  const final = await f.engine.waitForImportJob(job.id);

  assert.equal(final.status, 'completed');
  assert.equal(final.inserted, 3);
  assert.equal(final.failed, 0);
  assert.equal(final.storyboard_total, 2);
  assert.equal(final.storyboard_done, 2);
  assert.equal(final.storyboard_failed, 0);
  assert.equal(final.storyboard_skipped, 1);
  assert.equal(final.completed, 3);
  assert.equal(f.generated.length, 2);

  const byName = name => f.db.queryVideos({ query: name, limit: 10 }).find(video => video.file_name === name);
  assert.equal(byName('short.mp4').storyboard_status, 'ready');
  assert.equal(byName('exact.mp4').storyboard_status, 'ready');
  const skipped = byName('long.mp4');
  assert.equal(skipped.storyboard_status, 'not_started');
  assert.equal(skipped.storyboard_path, null);
  assert.equal(skipped.storyboard_error, null);
  const skippedItem = final.items.find(item => item.file_name === 'long.mp4');
  assert.equal(skippedItem.storyboard_skipped, true);
  assert.equal(skippedItem.storyboard_status, 'not_started');
  assert.equal(skippedItem.stage, 'completed');
  assert.equal(skippedItem.status, 'completed');
  assert.equal(skippedItem.error_code, null);
  assert.deepEqual([short, exact, long].map(file => fs.readFileSync(file)), originals);
});

test('skipped duplicates are not auto-generated until the threshold allows them', async t => {
  const f = fixture(t);
  const long = f.addFile('long.mp4');

  const first = await f.engine.waitForImportJob(f.engine.startImportJob({ kind: 'files', file_paths: [long] }).job.id);
  assert.equal(first.inserted, 1);
  assert.equal(first.storyboard_skipped, 1);
  assert.equal(first.storyboard_total, 0);
  assert.equal(f.generated.length, 0);

  const video = f.db.queryVideos({ query: 'long.mp4', limit: 10 })[0];
  assert.equal(video.storyboard_status, 'not_started');

  const duplicate = await f.engine.waitForImportJob(f.engine.startImportJob({ kind: 'files', file_paths: [long] }).job.id);
  assert.equal(duplicate.inserted, 0);
  assert.equal(duplicate.duplicates, 1);
  assert.equal(duplicate.storyboard_skipped, 1);
  assert.equal(duplicate.storyboard_total, 0);
  assert.equal(duplicate.completed, 1);
  assert.equal(f.generated.length, 0);

  f.engine.setAutoStoryboardMaxMinutes(10);
  const allowed = await f.engine.waitForImportJob(f.engine.startImportJob({ kind: 'files', file_paths: [long] }).job.id);
  assert.equal(allowed.duplicates, 1);
  assert.equal(allowed.storyboard_total, 1);
  assert.equal(allowed.storyboard_done, 1);
  assert.equal(allowed.storyboard_skipped, 0);
  assert.equal(f.generated.length, 1);
  const ready = f.db.getVideoImportRecord(video.id);
  assert.equal(ready.storyboard_status, 'ready');
  assert.ok(fs.existsSync(ready.storyboard_path));
});

test('startup recovery skips long pending rows but preserves existing long storyboards', async t => {
  const f = fixture(t);
  await new Promise(resolve => setImmediate(resolve));

  const shortPending = f.addFile('short-pending.mp4');
  const longPending = f.addFile('long-pending.mp4');
  const longGenerating = f.addFile('long-generating.mp4');
  const longReadyValid = f.addFile('long-ready-valid.mp4');
  const longReadyMissing = f.addFile('long-ready-missing.mp4');

  const pending = f.db.upsertVideo({ file_path: shortPending, file_name: 'short-pending.mp4', duration: 30, status: 'imported', storyboard_status: 'pending' });
  const pendingLong = f.db.upsertVideo({ file_path: longPending, file_name: 'long-pending.mp4', duration: 300, status: 'imported', storyboard_status: 'pending' });
  const generatingLong = f.db.upsertVideo({ file_path: longGenerating, file_name: 'long-generating.mp4', duration: 300, status: 'imported', storyboard_status: 'generating' });
  const validPath = path.join(f.db.storyboardsDir, 'existing_long.jpg');
  fs.writeFileSync(validPath, Buffer.from([0xff, 0xd8, 0xff, 0xff, 0xd9]));
  const readyValid = f.db.upsertVideo({ file_path: longReadyValid, file_name: 'long-ready-valid.mp4', duration: 300, status: 'imported', storyboard_path: validPath, storyboard_status: 'ready' });
  const missingPath = path.join(f.db.storyboardsDir, 'missing_long.jpg');
  const readyMissing = f.db.upsertVideo({ file_path: longReadyMissing, file_name: 'long-ready-missing.mp4', duration: 300, status: 'imported', storyboard_path: missingPath, storyboard_status: 'ready' });

  f.generated.length = 0;
  await f.engine.recoverPendingStoryboards();

  assert.deepEqual(f.generated, [pending.id]);
  assert.equal(f.db.getVideoImportRecord(pending.id).storyboard_status, 'ready');
  for (const id of [pendingLong.id, generatingLong.id, readyMissing.id]) {
    const record = f.db.getVideoImportRecord(id);
    assert.equal(record.storyboard_status, 'not_started');
    assert.equal(record.storyboard_path, null);
    assert.equal(record.storyboard_error, null);
  }
  const preserved = f.db.getVideoImportRecord(readyValid.id);
  assert.equal(preserved.storyboard_status, 'ready');
  assert.equal(preserved.storyboard_path, validPath);
  assert.ok(fs.existsSync(validPath));
});

test('manual storyboard regeneration still works for a video above the threshold', async t => {
  const f = fixture(t);
  const long = f.addFile('long-manual.mp4');
  const job = await f.engine.waitForImportJob(f.engine.startImportJob({ kind: 'files', file_paths: [long] }).job.id);
  assert.equal(job.storyboard_skipped, 1);
  const video = f.db.queryVideos({ query: 'long-manual.mp4', limit: 10 })[0];
  assert.equal(video.storyboard_status, 'not_started');

  f.generated.length = 0;
  assert.equal(f.engine.regenerateStoryboard(video.id).status, 'generating');
  await until(() => f.db.getVideoImportRecord(video.id).storyboard_status === 'ready');
  assert.deepEqual(f.generated, [video.id]);
  assert.ok(fs.existsSync(f.db.getVideoImportRecord(video.id).storyboard_path));
});

