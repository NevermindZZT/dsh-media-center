import crypto from 'node:crypto';

/**
 * 图片库持久层：只读写本地数据库，不接触源文件。
 * 列表以「展示卡片」为单位：堆叠优先，其次按 rendition_key 把 RAW/JPEG 合并成一张。
 */

const RATINGS = new Set(['unrated', 'good', 'normal', 'rejected']);
const FORMATS = new Set(['raw', 'jpeg', 'heic', 'tiff', 'png', 'other']);
const ID_RE = /^img_[0-9a-f]{32}$/;
const STACK_RE = /^stk_[0-9a-f]{32}$/;

const COLUMNS = [
  'id', 'folder_id', 'rendition_key', 'stack_id', 'file_name', 'file_path', 'format', 'is_primary',
  'source_identity_json', 'file_size', 'width', 'height', 'orientation',
  'captured_at', 'captured_at_source', 'camera_make', 'camera_model', 'lens',
  'iso', 'aperture', 'shutter_text', 'focal_length', 'focal_length_35mm', 'exposure_bias',
  'flash', 'white_balance', 'metering_mode', 'exposure_program', 'gps_lat', 'gps_lon', 'gps_alt',
  'rating', 'rating_source', 'ai_score', 'ai_verdict', 'ai_reasons_json', 'ai_run_id',
  'thumb_path', 'preview_path', 'preview_note', 'created_at', 'updated_at'
];

export function imageId() { return `img_${crypto.randomBytes(16).toString('hex')}`; }
export function stackId() { return `stk_${crypto.randomBytes(16).toString('hex')}`; }

function assertId(id) {
  if (typeof id !== 'string' || !ID_RE.test(id)) throw new Error('Invalid image ID');
}
function assertStackId(id) {
  if (typeof id !== 'string' || !STACK_RE.test(id)) throw new Error('Invalid stack ID');
}
function now() { return new Date().toISOString(); }

export class ImageStore {
  constructor(videoDb) {
    if (!videoDb?.db) throw new Error('Database unavailable');
    this.db = videoDb.db;
  }

  insert(record) {
    assertId(record.id);
    if (!FORMATS.has(record.format)) throw new Error('Invalid image format');
    if (!RATINGS.has(record.rating || 'unrated')) throw new Error('Invalid rating');
    const stamp = now();
    const values = {
      rating: 'unrated',
      rating_source: 'manual',
      is_primary: 0,
      file_size: 0,
      width: 0,
      height: 0,
      orientation: 1,
      created_at: stamp,
      updated_at: stamp,
      ...record
    };
    const placeholders = COLUMNS.map(() => '?').join(',');
    this.db.prepare(`INSERT INTO images (${COLUMNS.join(',')}) VALUES (${placeholders})`)
      .run(...COLUMNS.map(column => values[column] ?? null));
    return this.get(values.id);
  }

  get(id) {
    assertId(id);
    return this.db.prepare('SELECT * FROM images WHERE id = ?').get(id) || null;
  }

  getByPath(filePath) {
    return this.db.prepare('SELECT * FROM images WHERE file_path = ?').get(filePath) || null;
  }

  listByRenditionKey(renditionKey) {
    return this.db.prepare('SELECT * FROM images WHERE rendition_key = ? ORDER BY is_primary DESC, format ASC').all(renditionKey);
  }

  listStackMembers(stackIdValue) {
    assertStackId(stackIdValue);
    return this.db.prepare('SELECT * FROM images WHERE stack_id = ? ORDER BY captured_at ASC, file_name ASC').all(stackIdValue);
  }

  update(id, patch) {
    assertId(id);
    const allowed = ['rating', 'rating_source', 'stack_id', 'is_primary', 'width', 'height', 'orientation',
      'thumb_path', 'preview_path', 'preview_note', 'ai_score', 'ai_verdict', 'ai_reasons_json', 'ai_run_id'];
    const keys = Object.keys(patch).filter(key => allowed.includes(key));
    if (!keys.length) return this.get(id);
    if (patch.rating && !RATINGS.has(patch.rating)) throw new Error('Invalid rating');
    const sets = keys.map(key => `${key} = ?`).join(', ');
    this.db.prepare(`UPDATE images SET ${sets}, updated_at = ? WHERE id = ?`)
      .run(...keys.map(key => patch[key] ?? null), now(), id);
    return this.get(id);
  }

  setRating(ids, rating, source = 'manual') {
    if (!RATINGS.has(rating)) throw new Error('Invalid rating');
    const list = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
    for (const id of list) assertId(id);
    const stmt = this.db.prepare('UPDATE images SET rating = ?, rating_source = ?, updated_at = ? WHERE id = ?');
    const stamp = now();
    for (const id of list) stmt.run(rating, source, stamp, id);
    return list.length;
  }

  removeRow(id) {
    assertId(id);
    return this.db.prepare('DELETE FROM images WHERE id = ?').run(id).changes > 0;
  }

  countForFolder(folderIds) {
    if (!folderIds?.length) return [];
    const marks = folderIds.map(() => '?').join(',');
    return this.db.prepare(`SELECT folder_id, COUNT(*) AS count FROM images WHERE folder_id IN (${marks}) GROUP BY folder_id`).all(...folderIds);
  }

  /** 查询图片行（供分组与统计）。 */
  query({ folderIds = null, query = '', rating = '', limit = 200, offset = 0, sortBy = 'captured_at', sortDir = 'desc' } = {}) {
    const where = [];
    const params = [];
    if (folderIds?.length) {
      where.push(`folder_id IN (${folderIds.map(() => '?').join(',')})`);
      params.push(...folderIds);
    }
    if (rating && RATINGS.has(rating)) { where.push('rating = ?'); params.push(rating); }
    if (query) { where.push('file_name LIKE ?'); params.push(`%${query}%`); }
    const order = {
      captured_at: 'captured_at',
      file_name: 'file_name',
      rating: 'rating',
      imported_at: 'created_at'
    }[sortBy] || 'captured_at';
    const direction = String(sortDir).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = this.db.prepare(
      `SELECT * FROM images ${clause} ORDER BY ${order} ${direction}, id ASC LIMIT ? OFFSET ?`
    ).all(...params, Math.min(1000, Math.max(1, limit)), Math.max(0, offset));
    const total = this.db.prepare(`SELECT COUNT(*) AS count FROM images ${clause}`).get(...params).count;
    return { rows, total };
  }

  createStack({ folderId = null, kind = 'manual', source = 'manual', members = [], startedAt = null, endedAt = null }) {
    const id = stackId();
    const stamp = now();
    this.db.prepare(`INSERT INTO image_stacks (id, folder_id, kind, source, cover_image_id, member_count, capture_started_at, capture_ended_at, created_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(id, folderId, kind, source, members[0] || null, members.length, startedAt, endedAt, stamp);
    const stmt = this.db.prepare('UPDATE images SET stack_id = ?, updated_at = ? WHERE id = ?');
    for (const member of members) stmt.run(id, stamp, member);
    return this.getStack(id);
  }

  getStack(id) {
    assertStackId(id);
    return this.db.prepare('SELECT * FROM image_stacks WHERE id = ?').get(id) || null;
  }

  listStacks({ folderIds = null } = {}) {
    if (!folderIds?.length) return this.db.prepare('SELECT * FROM image_stacks ORDER BY created_at DESC').all();
    const marks = folderIds.map(() => '?').join(',');
    return this.db.prepare(`SELECT * FROM image_stacks WHERE folder_id IN (${marks}) ORDER BY created_at DESC`).all(...folderIds);
  }

  refreshStack(id) {
    assertStackId(id);
    const members = this.listStackMembers(id);
    if (!members.length) {
      this.db.prepare('DELETE FROM image_stacks WHERE id = ?').run(id);
      return null;
    }
    const times = members.map(member => member.captured_at).filter(Boolean).sort();
    this.db.prepare(`UPDATE image_stacks SET member_count = ?, cover_image_id = ?, capture_started_at = ?, capture_ended_at = ? WHERE id = ?`)
      .run(members.length, members[0].id, times[0] || null, times[times.length - 1] || null, id);
    return this.getStack(id);
  }

  dissolveStack(id) {
    assertStackId(id);
    this.db.prepare('UPDATE images SET stack_id = NULL WHERE stack_id = ?').run(id);
    this.db.prepare('DELETE FROM image_stacks WHERE id = ?').run(id);
    return true;
  }

  removeAutoStacks(folderIds) {
    const stacks = this.listStacks({ folderIds }).filter(stack => stack.source === 'auto');
    for (const stack of stacks) this.dissolveStack(stack.id);
    return stacks.length;
  }

  listAutoStackCandidates({ folderIds = null } = {}) {
    const where = ["captured_at IS NOT NULL", "(stack_id IS NULL OR stack_id IN (SELECT id FROM image_stacks WHERE source = 'auto'))"];
    const params = [];
    if (folderIds?.length) { where.push(`folder_id IN (${folderIds.map(() => '?').join(',')})`); params.push(...folderIds); }
    return this.db.prepare(`SELECT * FROM images WHERE ${where.join(' AND ')} ORDER BY folder_id, captured_at, file_name`).all(...params);
  }

  insertAiRun(run) {
    this.db.prepare(`INSERT INTO image_ai_runs (id, scope_json, provider, model, image_count, prompt_tokens, completion_tokens, latency_ms, status, error, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
      run.id, run.scope_json, run.provider || null, run.model || null, run.image_count || 0,
      run.prompt_tokens || 0, run.completion_tokens || 0, run.latency_ms || 0, run.status, run.error || null, now()
    );
    return this.db.prepare('SELECT * FROM image_ai_runs WHERE id = ?').get(run.id);
  }

  insertDeleteLog(entry) {
    this.db.prepare(`INSERT INTO image_delete_log (id, file_path, file_size, mode, batch_id, result, note, created_at)
      VALUES (?,?,?,?,?,?,?,?)`).run(
      `del_${crypto.randomBytes(16).toString('hex')}`, entry.file_path, entry.file_size || 0,
      entry.mode, entry.batch_id || null, entry.result, entry.note || null, now()
    );
  }
}
