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

async function scaleTo({ ffmpeg, inputPath, outputPath, maxEdge }) {
  await ensureDir(path.dirname(outputPath));
  const filter = `scale='min(${maxEdge},iw)':'min(${maxEdge},ih)':force_original_aspect_ratio=decrease`;
  try {
    await execFileAsync(ffmpeg, [
      '-hide_banner', '-nostdin', '-y',
      '-i', inputPath,
      '-vf', filter,
      '-frames:v', '1',
      '-q:v', '3',
      outputPath
    ], { encoding: 'utf8', timeout: 60000, maxBuffer: 1024 * 1024, windowsHide: true });
    return { ok: true };
  } catch (error) {
    const message = String(error?.stderr || error?.message || '');
    return { ok: false, error: message.split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 300) };
  }
}

/**
 * 生成一张图片的缩略图与预览图。
 * @returns {{ thumb: string|null, preview: string|null, note: string|null }}
 */
export async function buildPreviews({
  ffmpeg, imageId, imagePath, format, embeddedJpeg = null, cacheDir, thumbEdge = 320, previewEdge = 2048
}) {
  if (!ffmpeg) return { thumb: null, preview: null, note: 'ffmpeg_unavailable' };
  if (!imageId || typeof imageId !== 'string') throw new Error('imageId is required');

  const thumb = path.join(cacheDir, 'thumbs', `${imageId}.jpg`);
  const preview = path.join(cacheDir, 'previews', `${imageId}.jpg`);
  let source = imagePath;
  let note = null;

  try {
    if (format === 'raw') {
      if (!embeddedJpeg) return { thumb: null, preview: null, note: 'raw_preview_missing' };
      source = await writeTemp(embeddedJpeg, path.join(cacheDir, 'raw-extract'), `${imageId}.jpg`);
    }
    const large = await scaleTo({ ffmpeg, inputPath: source, outputPath: preview, maxEdge: previewEdge });
    if (!large.ok) {
      note = format === 'heic' ? 'heic_unsupported' : 'preview_failed';
      return { thumb: null, preview: null, note };
    }
    const small = await scaleTo({ ffmpeg, inputPath: preview, outputPath: thumb, maxEdge: thumbEdge });
    if (!small.ok) return { thumb: null, preview, note: 'thumb_failed' };
    return { thumb, preview, note };
  } catch (error) {
    return { thumb: null, preview: null, note: String(error?.message || 'preview_failed').slice(0, 200) };
  }
}

/** 把任意可解码图片转成 PNG（供只接受 PNG 的视觉通道使用）。 */
export async function convertToPng({ ffmpeg, inputPath, outputPath, maxEdge = 1024 }) {
  return scaleTo({ ffmpeg, inputPath, outputPath, maxEdge });
}

/** 删除某张图片的派生缓存（源文件不受影响）。 */
export async function dropPreviews({ cacheDir, imageId }) {
  if (!imageId) return;
  for (const file of [
    path.join(cacheDir, 'thumbs', `${imageId}.jpg`),
    path.join(cacheDir, 'previews', `${imageId}.jpg`),
    path.join(cacheDir, 'raw-extract', `${imageId}.jpg`)
  ]) {
    await fs.rm(file, { force: true }).catch(() => {});
  }
}
