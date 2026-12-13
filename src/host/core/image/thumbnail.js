import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * 缩略图与预览生成。
 *
 * 只读取源文件，所有产物写入插件缓存目录；RAW 走"抽取内嵌 JPEG 再缩放"，
 * HEIC 依赖 ffmpeg 的 libheif 支持，缺失时返回 note 而不是抛错。
 *
 * 方向：一律 `-noautorotate` + 自己按 EXIF Orientation 变换，
 * 因为 RAW 容器里的内嵌预览通常不带 Orientation 标签，交给 ffmpeg 自动旋转会漏掉竖拍。
 */

export async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function writeTemp(buffer, dir, name) {
  await ensureDir(dir);
  const file = path.join(dir, name);
  await fs.writeFile(file, buffer);
  return file;
}

/** EXIF Orientation → ffmpeg 滤镜（存储像素 → 正常观看方向）。 */
export function orientationFilter(orientation) {
  switch (Number(orientation) || 1) {
    case 2: return 'hflip';
    case 3: return 'hflip,vflip';
    case 4: return 'vflip';
    case 5: return 'transpose=0';
    case 6: return 'transpose=1';
    case 7: return 'transpose=3';
    case 8: return 'transpose=2';
    default: return null;
  }
}

/** 派生图路径：竖拍/镜像的图片带 `-o<n>` 后缀，方向变化时旧缓存自动失效。 */
export function derivedPath({ cacheDir, variant, imageId, orientation = 1 }) {
  const kind = variant === 'thumb' ? 'thumbs' : 'previews';
  const suffix = (Number(orientation) || 1) >= 2 ? `-o${Number(orientation)}` : '';
  return path.join(cacheDir, kind, `${imageId}${suffix}.jpg`);
}

/**
 * 只有 RAW 需要自己旋转：容器里的内嵌预览通常不带 Orientation 标签，
 * JPEG/TIFF/HEIC 交给 ffmpeg 的自动旋转（它能正确读取自身的 EXIF）。
 */
export function effectiveOrientation(format, orientation) {
  return format === 'raw' ? Math.max(1, Number(orientation) || 1) : 1;
}

async function scaleTo({ ffmpeg, inputPath, outputPath, maxEdge, orientation = 1 }) {
  await ensureDir(path.dirname(outputPath));
  const scale = `scale='min(${maxEdge},iw)':'min(${maxEdge},ih)':force_original_aspect_ratio=decrease`;
  const rotate = orientationFilter(orientation);
  const filter = rotate ? `${rotate},${scale}` : scale;
  const args = ['-hide_banner', '-nostdin', '-y'];
  // 应用自有旋转时关掉自动旋转，避免同一方向被纠正两次
  if (rotate) args.push('-noautorotate');
  args.push(
    '-i', inputPath,
    '-vf', filter,
    '-frames:v', '1',
    '-q:v', '3',
    outputPath
  );
  try {
    await execFileAsync(ffmpeg, args, { encoding: 'utf8', timeout: 60000, maxBuffer: 1024 * 1024, windowsHide: true });
    return { ok: true };
  } catch (error) {
    const message = String(error?.stderr || error?.message || '');
    return { ok: false, error: message.split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 300) };
  }
}

/**
 * 生成一张图片的缩略图或预览图。
 *
 * `target` 决定只产出其中一个：导入时只需要 320px 缩略图，2048px 预览留到
 * 真正查看大图时再按需生成，避免一次导入触发成百上千次全尺寸解码。
 * @returns {{ thumb: string|null, preview: string|null, note: string|null }}
 */
export async function buildPreviews({
  ffmpeg, imageId, imagePath, format, embeddedJpeg = null, cacheDir,
  orientation = 1, thumbEdge = 320, previewEdge = 2048, target = 'both'
}) {
  if (!ffmpeg) return { thumb: null, preview: null, note: 'ffmpeg_unavailable' };
  if (!imageId || typeof imageId !== 'string') throw new Error('imageId is required');
  if (target !== 'thumb' && target !== 'preview' && target !== 'both') throw new Error('invalid preview target');

  const oriented = effectiveOrientation(format, orientation);
  const thumb = derivedPath({ cacheDir, variant: 'thumb', imageId, orientation: oriented });
  const preview = derivedPath({ cacheDir, variant: 'preview', imageId, orientation: oriented });
  let source = imagePath;
  let note = null;

  try {
    if (format === 'raw') {
      if (!embeddedJpeg) return { thumb: null, preview: null, note: 'raw_preview_missing' };
      source = await writeTemp(embeddedJpeg, path.join(cacheDir, 'raw-extract'), `${imageId}.jpg`);
    }

    if (target === 'thumb') {
      const small = await scaleTo({ ffmpeg, inputPath: source, outputPath: thumb, maxEdge: thumbEdge, orientation: oriented });
      if (!small.ok) return { thumb: null, preview: null, note: format === 'heic' ? 'heic_unsupported' : 'thumb_failed' };
      return { thumb, preview: null, note };
    }

    const large = await scaleTo({ ffmpeg, inputPath: source, outputPath: preview, maxEdge: previewEdge, orientation: oriented });
    if (!large.ok) {
      note = format === 'heic' ? 'heic_unsupported' : 'preview_failed';
      return { thumb: null, preview: null, note };
    }
    if (target === 'preview') return { thumb: null, preview, note };

    const small = await scaleTo({ ffmpeg, inputPath: preview, outputPath: thumb, maxEdge: thumbEdge });
    if (!small.ok) return { thumb: null, preview, note: 'thumb_failed' };
    return { thumb, preview, note };
  } catch (error) {
    return { thumb: null, preview: null, note: String(error?.message || 'preview_failed').slice(0, 200) };
  }
}

/** 把任意可解码图片转成 PNG（供只接受 PNG 的视觉通道使用）。 */
export async function convertToPng({ ffmpeg, inputPath, outputPath, maxEdge = 1024, orientation = 1 }) {
  return scaleTo({ ffmpeg, inputPath, outputPath, maxEdge, orientation });
}

/** 删除某张图片的派生缓存（源文件不受影响），包含所有方向后缀的变体。 */
export async function dropPreviews({ cacheDir, imageId }) {
  if (!imageId) return;
  for (const kind of ['thumbs', 'previews', 'raw-extract']) {
    const dir = path.join(cacheDir, kind);
    const entries = await fs.readdir(dir).catch(() => []);
    await Promise.all(entries
      .filter((name) => name === `${imageId}.jpg` || name.startsWith(`${imageId}-o`))
      .map((name) => fs.rm(path.join(dir, name), { force: true }).catch(() => {})));
  }
}
