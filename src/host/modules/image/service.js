import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

import { identityFromStat, identityMatches, pathKey, sameIdentity } from '../../core/source-identity.js';
import { isImageExtension, sniffImageFormat } from '../../core/image/format.js';
import { extractEmbeddedJpeg, jpegDimensions, parseExif } from '../../core/image/exif.js';
import { buildPreviews, derivedPath, dropPreviews, effectiveOrientation } from '../../core/image/thumbnail.js';
import { imageId } from './store.js';

/**
 * 图片库业务层：导入镜像、RAW/JPEG 归组、连拍聚类、标记、堆叠与源文件删除。
 *
 * 源文件只在两种情况下被写入：用户确认的删除；以及缓存目录内的派生图。其余一律只读。
 */

const RATINGS = new Set(['unrated', 'good', 'normal', 'rejected']);
const MAX_SCAN_FILES = 20000;
const MAX_CARD_SCAN = 8000;
const MAX_IMPORT_DIRS = 20;
const DEFAULT_BURST_GAP_SECONDS = 1;
const PREVIEW_CONCURRENCY = 3;

function basenameNoExt(filePath) {
  return path.basename(filePath, path.extname(filePath));
}

function secondsOf(iso) {
  if (!iso) return null;
  const millis = Date.parse(iso);
  return Number.isFinite(millis) ? Math.round(millis / 1000) : null;
}

function renditionKeyOf({ folderId, capturedAt, fileName }) {
  const seed = `${folderId || ''}|${basenameNoExt(fileName).toLowerCase()}|${secondsOf(capturedAt) ?? ''}`;
  return crypto.createHash('sha1').update(seed).digest('hex');
}

export class ImageService {
  constructor({ db, mediaEngine, store, cacheDir }) {
    this.db = db;
    this.mediaEngine = mediaEngine;
    this.store = store;
    this.cacheDir = cacheDir;
  }

  #thumbUrl(id) { return `/api/media-center/images/${id}/thumb`; }
  #previewUrl(id) { return `/api/media-center/images/${id}/preview`; }

  /** 需要旋转的图片在 URL 上带方向标记，避免浏览器沿用旧的（未旋转）缓存图。 */
  #derivedUrl(row, variant) {
    const base = variant === 'thumb' ? this.#thumbUrl(row.id) : this.#previewUrl(row.id);
    const oriented = effectiveOrientation(row.format, row.orientation);
    return oriented > 1 ? `${base}?o=${oriented}` : base;
  }

  #toImageDto(row) {
    return {
      id: row.id,
      format: row.format,
      file_name: row.file_name,
      width: row.width,
      height: row.height,
      orientation: row.orientation,
      rating: row.rating,
      rating_source: row.rating_source,
      captured_at: row.captured_at,
      camera_model: row.camera_model,
      lens: row.lens,
      iso: row.iso,
      aperture: row.aperture,
      shutter_text: row.shutter_text,
      focal_length: row.focal_length,
      focal_length_35mm: row.focal_length_35mm,
      exposure_bias: row.exposure_bias,
      flash: row.flash,
      white_balance: row.white_balance,
      metering_mode: row.metering_mode,
      exposure_program: row.exposure_program,
      gps_lat: row.gps_lat,
      gps_lon: row.gps_lon,
      gps_alt: row.gps_alt,
      file_size: row.file_size,
      file_path: row.file_path,
      camera_make: row.camera_make,
      captured_at_source: row.captured_at_source,
      preview_note: row.preview_note,
      thumb_url: this.#derivedUrl(row, 'thumb'),
      preview_url: this.#derivedUrl(row, 'preview'),
      ai_score: row.ai_score,
      ai_verdict: row.ai_verdict,
      ai_reasons: row.ai_reasons_json ? JSON.parse(row.ai_reasons_json) : null
    };
  }

  /** 相册是否还是空的：没有子分类、没有登记源目录、子树里没有图片。 */
  #isAlbumEmpty(folderId) {
    const folder = this.db.imageFolders.get(folderId);
    if (!folder || folder.source_dir_path) return false;
    const ids = this.db.imageFolders.getAllDescendantFolderIds(folderId);
    if (ids.length > 1) return false;
    return (this.store.countForFolder(ids)[0]?.count || 0) === 0;
  }

  /**
   * 导入一个或多个物理目录。
   *
   * 相册语义：
   * - 选中空相册、且本次只导入一个目录时，该相册接管这个目录，
   *   目录自身的子文件夹直接成为相册下的分类（不会多出一层同名节点）；
   * - 其余情况（相册已有内容，或一次导入多个目录）都在目标分类下
   *   按目录名各建一个子分类，子目录继续向下镜像。
   */
  async importDirectories({ directoryPaths, parentFolderId = null, onProgress = null } = {}) {
    const list = (Array.isArray(directoryPaths) ? directoryPaths : [directoryPaths])
      .filter(item => typeof item === 'string' && item.trim());
    if (!list.length) throw new Error('请选择要导入的目录');
    if (list.length > MAX_IMPORT_DIRS) throw new Error(`单次最多导入 ${MAX_IMPORT_DIRS} 个目录`);
    if (parentFolderId && !this.db.imageFolders.get(parentFolderId)) throw new Error('父分类不属于图片库');

    const results = [];
    for (const directoryPath of list) {
      const adoptParent = list.length === 1 && !!parentFolderId && this.#isAlbumEmpty(parentFolderId);
      results.push(await this.importDirectory({ directoryPath, parentFolderId, adoptParent, onProgress }));
    }

    const sum = key => results.reduce((total, item) => total + (item[key] || 0), 0);
    return {
      scanned: sum('scanned'),
      imported: sum('imported'),
      duplicated: sum('duplicated'),
      failed: sum('failed'),
      stacks: sum('stacks'),
      root_folder_id: results[0]?.root_folder_id || null,
      folders: results.map(item => item.root_folder_id),
      adopted_parent: results.some(item => item.adopted_parent),
      shared: results.some(item => item.shared),
      results
    };
  }

  #importLocks = new Map();

  /**
   * 同一目录的导入做串行化：重复点击/重试不会并发写同一批文件，
   * 后到的请求直接复用正在进行的任务结果（已入库文件本来也会被跳过）。
   */
  async importDirectory(options = {}) {
    const key = path.resolve(String(options.directoryPath || ''));
    const running = this.#importLocks.get(key);
    if (running) {
      // 复用在途结果，并标记 shared，避免调用方把同一批文件重复计数
      const result = await running;
      return { ...result, shared: true };
    }
    const task = this.#importDirectoryUnlocked(options);
    this.#importLocks.set(key, task);
    try { return await task; } finally { this.#importLocks.delete(key); }
  }

  async #importDirectoryUnlocked({ directoryPath, parentFolderId = null, adoptParent = false, onProgress = null }) {
    if (typeof directoryPath !== 'string' || !path.isAbsolute(directoryPath)) throw new Error('directory_path must be an absolute path');
    if (parentFolderId && !this.db.imageFolders.get(parentFolderId)) throw new Error('父分类不属于图片库');
    const realRoot = await fsp.realpath(directoryPath).catch(() => { throw new Error('目录不可用'); });
    const rootStat = await fsp.stat(realRoot);
    if (!rootStat.isDirectory()) throw new Error('directory_path must be a directory');

    const rootName = path.basename(realRoot);
    let rootFolder = null;
    let adopted = false;
    if (parentFolderId && adoptParent) {
      // 空相册接管这个物理目录：目录自身的子文件夹直接成为相册下的分类
      this.db.db.prepare("UPDATE folders SET source_dir_path = ? WHERE id = ? AND library = 'image'").run(realRoot, parentFolderId);
      rootFolder = this.db.imageFolders.get(parentFolderId);
      adopted = !!rootFolder;
    }
    if (!rootFolder) rootFolder = this.db.imageFolders.ensureFolder(rootName, realRoot, parentFolderId || null);
    const files = [];

    const walk = async (dir) => {
      const entries = await fsp.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (files.length >= MAX_SCAN_FILES) return;
        const absolute = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(absolute);
          continue;
        }
        if (!entry.isFile() || !isImageExtension(entry.name)) continue;
        const relativeDir = path.relative(realRoot, dir);
        files.push({ absolute, relativeDir });
      }
    };
    await walk(realRoot);

    let imported = 0;
    let duplicated = 0;
    let failed = 0;
    const notes = {};
    const insertQueue = [];

    for (const file of files) {
      try {
        let realPath;
        try { realPath = await fsp.realpath(file.absolute); } catch { failed++; continue; }
        if (this.store.getByPath(realPath)) { duplicated++; continue; }

        const folder = file.relativeDir
          ? this.db.imageFolders.ensureFolder(file.relativeDir.split(path.sep).join('/'), path.dirname(realPath), rootFolder.id)
          : rootFolder;

        const stat = await fsp.stat(realPath, { bigint: true });
        const handle = await fsp.open(realPath, 'r');
        let head;
        try {
          const length = Math.min(Number(stat.size) || 0, 512 * 1024);
          head = Buffer.alloc(length);
          if (length) await handle.read(head, 0, length, 0);
        } finally {
          await handle.close();
        }

        const { format } = sniffImageFormat(head, realPath);
        const exif = parseExif(head);
        if (!exif.width || !exif.height) {
          const dimensions = jpegDimensions(head);
          if (dimensions) { exif.width = dimensions.width; exif.height = dimensions.height; }
        }
        const id = imageId();
        const record = {
          id,
          folder_id: folder?.id || null,
          rendition_key: renditionKeyOf({ folderId: folder?.id, capturedAt: exif.captured_at, fileName: realPath }),
          file_name: path.basename(realPath),
          file_path: realPath,
          format,
          is_primary: format === 'raw' ? 1 : 0,
          source_identity_json: JSON.stringify(identityFromStat(stat)),
          file_size: Number(stat.size) || 0,
          width: exif.width || 0,
          height: exif.height || 0,
          orientation: exif.orientation || 1,
          captured_at: exif.captured_at,
          captured_at_source: exif.captured_at_source,
          camera_make: exif.camera_make,
          camera_model: exif.camera_model,
          lens: exif.lens,
          iso: exif.iso,
          aperture: exif.aperture,
          shutter_text: exif.shutter_text,
          focal_length: exif.focal_length,
          focal_length_35mm: exif.focal_length_35mm,
          exposure_bias: exif.exposure_bias,
          flash: exif.flash,
          white_balance: exif.white_balance,
          metering_mode: exif.metering_mode,
          exposure_program: exif.exposure_program,
          gps_lat: exif.gps_lat,
          gps_lon: exif.gps_lon,
          gps_alt: exif.gps_alt
        };
        this.store.insert(record);
        imported++;
        insertQueue.push({ record, realPath, format });
        if (onProgress) onProgress({ phase: 'scan', imported, total: files.length });
      } catch {
        failed++;
      }
    }

    // 归组后再挑主图：RAW 优先，其次体积更大的一张
    this.#rebalanceRenditions(insertQueue);
    // 缩略图与预览改为按需生成：导入只写元数据，避免一次导入触发成百上千次全尺寸解码
    const stacks = await this.clusterBursts({ folderId: rootFolder?.id || null });

    return {
      scanned: files.length,
      imported,
      duplicated,
      failed,
      stacks,
      root_folder_id: rootFolder?.id || null,
      folder_name: rootFolder?.name || null,
      adopted_parent: adopted,
      notes
    };
  }

  #rebalanceRenditions(inserted) {
    const keys = new Set(inserted.map(item => item.record.rendition_key));
    for (const key of keys) {
      const rows = this.store.listByRenditionKey(key);
      if (rows.length < 2) continue;
      const primary = rows.find(row => row.format === 'raw') || rows[0];
      for (const row of rows) {
        const shouldBePrimary = row.id === primary.id ? 1 : 0;
        if (row.is_primary !== shouldBePrimary) this.store.update(row.id, { is_primary: shouldBePrimary });
      }
    }
  }

  // 派生图按需生成：同一张图同一档位只跑一次，全局并发受限。
  // 导入时不再批量解码——浏览器渲染到哪张，才为哪张生成缩略图。
  #pendingDerived = new Map();
  #activeDerived = 0;
  #derivedWaiters = [];

  async #limitDerived(task) {
    if (this.#activeDerived >= PREVIEW_CONCURRENCY) {
      await new Promise(resolve => this.#derivedWaiters.push(resolve));
    }
    this.#activeDerived += 1;
    try { return await task(); }
    finally {
      this.#activeDerived -= 1;
      const next = this.#derivedWaiters.shift();
      if (next) next();
    }
  }

  async #ffmpegPath() {
    try {
      const bins = await this.mediaEngine.getBinaries();
      return bins?.ffmpeg || null;
    } catch { return null; }
  }

  /** 需要时生成缩略图或预览图，返回可直接流式读取的本地路径；生成不了返回 null。 */
  async ensureDerived(id, variant) {
    if (variant !== 'thumb' && variant !== 'preview') throw new Error('无效的预览类型');
    if (typeof id !== 'string' || !/^img_[0-9a-f]{32}$/.test(id)) return null;
    const key = `${id}:${variant}`;
    const running = this.#pendingDerived.get(key);
    if (running) return running;
    const task = this.#limitDerived(() => this.#buildDerived(id, variant));
    this.#pendingDerived.set(key, task);
    try { return await task; } finally { this.#pendingDerived.delete(key); }
  }

  async #buildDerived(id, variant) {
    const row = this.store.get(id);
    if (!row) return null;
    const expected = derivedPath({
      cacheDir: this.cacheDir,
      variant,
      imageId: row.id,
      orientation: effectiveOrientation(row.format, row.orientation)
    });
    const cached = variant === 'thumb' ? row.thumb_path : row.preview_path;
    const exists = (file) => (file ? fsp.access(file).then(() => true).catch(() => false) : Promise.resolve(false));
    if (cached === expected && await exists(cached)) return cached;
    // 方向后缀决定了缓存是否仍然有效：竖拍照片的旧缓存（未旋转）会被忽略并重建
    if (await exists(expected)) {
      this.store.update(row.id, variant === 'thumb' ? { thumb_path: expected } : { preview_path: expected });
      return expected;
    }

    // 已知生成不了的情形直接放弃，避免每张卡片都重复调用 ffmpeg
    if (row.preview_note === 'heic_unsupported') return null;
    if (variant === 'preview' && row.preview_note && row.preview_note !== 'thumb_failed') return null;

    const ffmpeg = await this.#ffmpegPath();
    if (!ffmpeg) return null;

    let embeddedJpeg = null;
    if (row.format === 'raw') {
      try {
        const stat = await fsp.stat(row.file_path);
        if (stat.size <= 512 * 1024 * 1024) {
          const buffer = await fsp.readFile(row.file_path);
          embeddedJpeg = extractEmbeddedJpeg(buffer)?.buffer || null;
          if ((!row.width || !row.height) && embeddedJpeg) {
            const dimensions = jpegDimensions(embeddedJpeg);
            if (dimensions) this.store.update(row.id, { width: dimensions.width, height: dimensions.height });
          }
        }
      } catch { embeddedJpeg = null; }
    }

    const result = await buildPreviews({
      ffmpeg,
      imageId: row.id,
      imagePath: row.file_path,
      format: row.format,
      embeddedJpeg,
      cacheDir: this.cacheDir,
      orientation: row.orientation,
      target: variant
    });

    const update = {};
    if (result.thumb) update.thumb_path = result.thumb;
    if (result.preview) update.preview_path = result.preview;
    if (result.note) update.preview_note = result.note;
    else if (variant === 'thumb' && row.preview_note === 'thumb_failed') update.preview_note = null;
    if (Object.keys(update).length) this.store.update(row.id, update);
    return variant === 'thumb' ? (result.thumb || null) : (result.preview || null);
  }

  /** 供选中项处理使用：按 id 返回图片 DTO。 */
  imagesByIds(ids) {
    const unique = [...new Set(Array.isArray(ids) ? ids : [])];
    return unique.map(id => this.store.get(id)).filter(Boolean).map(row => this.#toImageDto(row));
  }

  /**
   * 连拍聚类：同目录、相邻拍摄时间（默认 1 秒）且同机型，2 张以上成组。
   * 传入 imageIds 时只在所选范围内重算：只解散涉及这些图片的自动堆叠，不影响其他分组。
   */
  async clusterBursts({ folderId = null, imageIds = null } = {}) {
    const gapSeconds = Number(this.db.getSetting('image_burst_gap_seconds')) || DEFAULT_BURST_GAP_SECONDS;
    const selected = Array.isArray(imageIds) && imageIds.length ? [...new Set(imageIds)].slice(0, 2000) : null;

    let rows;
    if (selected) {
      const dissolved = new Set();
      const protectedIds = new Set();
      for (const id of selected) {
        const row = this.store.get(id);
        if (!row?.stack_id || dissolved.has(row.stack_id)) continue;
        const stack = this.store.getStack(row.stack_id);
        if (stack?.source === 'auto') {
          this.store.dissolveStack(stack.id);
          dissolved.add(stack.id);
        } else if (stack) {
          // 手动堆叠保持原样，其成员不参与自动聚类
          for (const member of this.store.listStackMembers(stack.id)) protectedIds.add(member.id);
          dissolved.add(stack.id);
        }
      }
      rows = selected
        .map(id => this.store.get(id))
        .filter(row => row && row.captured_at && !protectedIds.has(row.id))
        .sort((a, b) => (a.folder_id || '').localeCompare(b.folder_id || '')
          || Date.parse(a.captured_at) - Date.parse(b.captured_at)
          || a.file_name.localeCompare(b.file_name));
    } else {
      const folderIds = folderId ? this.db.imageFolders.getAllDescendantFolderIds(folderId) : null;
      this.store.removeAutoStacks(folderIds);
      rows = this.store.listAutoStackCandidates({ folderIds });
    }
    let created = 0;
    let run = [];
    const flush = () => {
      if (run.length >= 2) {
        const members = run.map(row => row.id);
        this.store.createStack({
          folderId: run[0].folder_id,
          kind: 'burst',
          source: 'auto',
          members,
          startedAt: run[0].captured_at,
          endedAt: run[run.length - 1].captured_at
        });
        created++;
      }
      run = [];
    };

    for (const row of rows) {
      const previous = run[run.length - 1];
      const contiguous = previous
        && previous.folder_id === row.folder_id
        && (previous.camera_model || '') === (row.camera_model || '')
        && Math.abs((Date.parse(row.captured_at) - Date.parse(previous.captured_at)) / 1000) <= gapSeconds;
      if (contiguous && run.length < 30) run.push(row);
      else { flush(); run = [row]; }
    }
    flush();
    return created;
  }

  list({ folderId = null, query = '', rating = '', limit = 60, offset = 0, sortBy = 'captured_at', sortDir = 'desc' } = {}) {
    const folderIds = folderId ? this.db.imageFolders.getAllDescendantFolderIds(folderId) : null;
    const { rows, total } = this.store.query({
      folderIds, query, rating, sortBy, sortDir,
      limit: Math.min(MAX_CARD_SCAN, Math.max(limit * 6, 200)),
      offset: 0
    });

    const cards = [];
    const seen = new Set();
    for (const row of rows) {
      const cardKey = row.stack_id || `rendition:${row.rendition_key}`;
      if (seen.has(cardKey)) continue;
      seen.add(cardKey);
      if (row.stack_id) {
        const members = this.store.listStackMembers(row.stack_id);
        const memberCards = members.map(member => ({
          ...this.#toImageDto(member),
          renditions: this.store.listByRenditionKey(member.rendition_key).map(item => this.#toImageDto(item))
        }));
        const cover = memberCards.find(member => member.rating === 'good') || memberCards[0];
        cards.push({
          card_id: row.stack_id,
          kind: 'stack',
          stack_id: row.stack_id,
          folder_id: row.folder_id,
          count: memberCards.length,
          cover,
          members: memberCards
        });
      } else {
        const renditions = this.store.listByRenditionKey(row.rendition_key).map(item => this.#toImageDto(item));
        const cover = renditions.find(item => item.format === 'raw') || renditions[0];
        cards.push({
          card_id: `rendition:${row.rendition_key}`,
          kind: renditions.length > 1 ? 'rendition' : 'single',
          stack_id: null,
          folder_id: row.folder_id,
          count: 1,
          cover,
          members: [{
            ...this.#toImageDto(row),
            renditions
          }]
        });
      }
    }

    const page = cards.slice(Math.max(0, offset), Math.max(0, offset) + Math.min(200, Math.max(1, limit)));
    return { cards: page, total_cards: cards.length, scanned_rows: rows.length, total_rows: total };
  }

  detail(id) {
    const row = this.store.get(id);
    if (!row) return null;
    const renditions = this.store.listByRenditionKey(row.rendition_key).map(item => this.#toImageDto(item));
    const stackMembers = row.stack_id
      ? this.store.listStackMembers(row.stack_id).map(member => ({
        ...this.#toImageDto(member),
        renditions: this.store.listByRenditionKey(member.rendition_key).map(item => this.#toImageDto(item))
      }))
      : [];
    return {
      image: this.#toImageDto(row),
      renditions,
      stack: row.stack_id
        ? {
          id: row.stack_id,
          index: Math.max(0, stackMembers.findIndex(member => member.id === row.id)),
          members: stackMembers
        }
        : null
    };
  }

  rate({ ids, rating, source = 'manual' }) {
    if (!RATINGS.has(rating)) throw new Error('无效的标记');
    const list = Array.isArray(ids) ? ids : [ids];
    if (!list.length) throw new Error('ids 不能为空');
    if (list.length > 1000) throw new Error('单次最多标记 1000 张');
    return { updated: this.store.setRating(list, rating, source) };
  }

  stackImages({ ids }) {
    const list = Array.isArray(ids) ? [...new Set(ids)] : [];
    if (list.length < 2) throw new Error('至少选择两张图片才能堆叠');
    const rows = list.map(id => this.store.get(id));
    if (rows.some(row => !row)) throw new Error('图片不存在');
    const folderIds = new Set(rows.map(row => row.folder_id || ''));
    if (folderIds.size > 1) throw new Error('只能在同一分类内堆叠');
    for (const row of rows) if (row.stack_id) this.store.dissolveStack(row.stack_id);
    const stack = this.store.createStack({
      folderId: rows[0].folder_id,
      kind: 'manual',
      source: 'manual',
      members: rows.map(row => row.id),
      startedAt: rows.map(row => row.captured_at).filter(Boolean).sort()[0] || null,
      endedAt: rows.map(row => row.captured_at).filter(Boolean).sort().reverse()[0] || null
    });
    return { stack };
  }

  dissolveStack(id) {
    this.store.dissolveStack(id);
    return { success: true };
  }

  // ---- 相册（图片分类）管理：新建 / 重命名 / 删除都只操作图片库那一侧 ----

  listFolders() {
    return this.db.imageFolders.getFolderTree();
  }

  createFolder({ name, parentId = null } = {}) {
    if (typeof name !== 'string' || !name.trim()) throw new Error('分类名称不能为空');
    if (parentId && !this.db.imageFolders.get(parentId)) throw new Error('父分类不属于图片库');
    return this.db.imageFolders.createFolder(name.trim(), parentId || null);
  }

  renameFolder(id, name) {
    if (typeof name !== 'string' || !name.trim()) throw new Error('分类名称不能为空');
    const folder = this.db.imageFolders.renameFolder(id, name);
    if (!folder) throw new Error('分类不存在或不属于当前素材库');
    return folder;
  }

  deleteFolder(id) {
    this.db.imageFolders.deleteFolder(id);
    return { success: true };
  }

  #folderRoots(folderId) {
    const roots = [];
    let current = folderId;
    for (let depth = 0; depth < 32 && current; depth++) {
      const folder = this.db.db.prepare("SELECT id, parent_id, source_dir_path FROM folders WHERE id = ? AND library = 'image'").get(current);
      if (!folder) break;
      if (folder.source_dir_path) roots.push(folder.source_dir_path);
      current = folder.parent_id;
    }
    return roots;
  }

  /**
   * 删除源文件。必须由用户手动触发并二次确认：confirmText 必须等于删除张数。
   * 删除前重新校验文件指纹，避免删到被替换的文件。
   */
  async deleteOriginals({ ids, mode = 'all', confirmText = '' }) {
    const list = Array.isArray(ids) ? [...new Set(ids)] : [];
    if (!list.length) throw new Error('未选择要删除的图片');
    if (!['all', 'raw', 'jpeg'].includes(mode)) throw new Error('无效的删除模式');
    if (String(confirmText) !== String(list.length)) throw new Error('确认文本必须等于删除张数');

    const batchId = `del_${crypto.randomBytes(8).toString('hex')}`;
    const targets = [];
    for (const id of list) {
      const row = this.store.get(id);
      if (!row) continue;
      if (mode === 'raw' && row.format !== 'raw') continue;
      if (mode === 'jpeg' && !['jpeg', 'heic'].includes(row.format)) continue;
      targets.push(row);
    }

    const deleted = [];
    const skipped = [];
    for (const row of targets) {
      try {
        const stat = await fsp.stat(row.file_path, { bigint: true });
        const stored = row.source_identity_json ? JSON.parse(row.source_identity_json) : null;
        const current = identityFromStat(stat);
        if (stored && !identityMatches(stored, current, row.file_path)) {
          skipped.push({ id: row.id, reason: 'SOURCE_CHANGED' });
          continue;
        }
        if (!row.file_path || !path.isAbsolute(row.file_path)) {
          skipped.push({ id: row.id, reason: 'INVALID_PATH' });
          continue;
        }
        // 路径必须仍位于该分类登记的源目录内，防止路径被篡改后误删他处文件。
        const roots = this.#folderRoots(row.folder_id);
        if (roots.length && !roots.some(root => pathKey(row.file_path).startsWith(pathKey(root)))) {
          skipped.push({ id: row.id, reason: 'PATH_OUTSIDE_FOLDER' });
          continue;
        }
        await fsp.unlink(row.file_path);
        await dropPreviews({ cacheDir: this.cacheDir, imageId: row.id });
        this.store.removeRow(row.id);
        this.store.insertDeleteLog({
          file_path: row.file_path, file_size: row.file_size, mode, batch_id: batchId,
          result: 'deleted', note: `${row.format} ${row.file_name}`
        });
        deleted.push(row.id);
        if (row.stack_id) this.store.refreshStack(row.stack_id);
      } catch (error) {
        skipped.push({ id: row.id, reason: String(error?.code || error?.message || 'FAILED').slice(0, 60) });
      }
    }
    return { deleted_count: deleted.length, skipped, batch_id: batchId };
  }

  /** 供删除前预览：返回将被删除的文件与体积。 */
  deletePreview({ ids, mode = 'all' }) {
    const list = Array.isArray(ids) ? ids : [];
    const targets = [];
    for (const id of list) {
      const row = this.store.get(id);
      if (!row) continue;
      if (mode === 'raw' && row.format !== 'raw') continue;
      if (mode === 'jpeg' && !['jpeg', 'heic'].includes(row.format)) continue;
      targets.push({ id: row.id, file_name: row.file_name, file_path: row.file_path, format: row.format, file_size: row.file_size });
    }
    return { count: targets.length, total_bytes: targets.reduce((sum, item) => sum + (item.file_size || 0), 0), files: targets };
  }
}
