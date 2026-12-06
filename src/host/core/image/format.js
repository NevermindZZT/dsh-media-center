import path from 'node:path';

/**
 * 图片格式识别：只按魔数判断，扩展名仅作为 RAW 的补充线索。
 * 浏览器不认识的格式（RAW/HEIC）在这里就被标注出来，供导入流程决定降级策略。
 */

const RAW_EXTENSIONS = new Set([
  '.cr2', '.cr3', '.crw', '.nef', '.nrw', '.arw', '.srf', '.sr2', '.dng', '.rw2',
  '.orf', '.raf', '.pef', '.x3f', '.raw', '.3fr', '.fff', '.iiq', '.mos', '.mrw',
  '.rwl', '.srw', '.erf', '.mef', '.kdc', '.dcr'
]);

const IMAGE_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.jpe', '.jfif', '.png', '.webp', '.tif', '.tiff',
  '.heic', '.heif', '.hif', '.avif', '.bmp', '.gif', ...RAW_EXTENSIONS
]);

const HEIF_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1', 'heif']);

export function isImageExtension(fileName) {
  return IMAGE_EXTENSIONS.has(path.extname(fileName).toLowerCase());
}

export function isRawExtension(fileName) {
  return RAW_EXTENSIONS.has(path.extname(fileName).toLowerCase());
}

/** Returns { format, raw } where format ∈ raw|jpeg|heic|tiff|png|other. */
export function sniffImageFormat(buffer, filePath = '') {
  const ext = path.extname(filePath).toLowerCase();
  const rawExt = RAW_EXTENSIONS.has(ext);

  if (buffer && buffer.length >= 12) {
    const [b0, b1] = [buffer[0], buffer[1]];

    if (b0 === 0xff && b1 === 0xd8 && buffer[2] === 0xff) return { format: 'jpeg', raw: false };
    if (b0 === 0x89 && buffer.subarray(1, 4).toString('latin1') === 'PNG') return { format: 'png', raw: false };

    if (buffer.subarray(4, 8).toString('latin1') === 'ftyp') {
      const brand = buffer.subarray(8, 12).toString('latin1');
      if (brand === 'crx ') return { format: 'raw', raw: true };
      if (HEIF_BRANDS.has(brand)) return { format: 'heic', raw: false };
    }

    const littleTiff = b0 === 0x49 && b1 === 0x49 && buffer[2] === 0x2a && buffer[3] === 0x00;
    const bigTiff = b0 === 0x4d && b1 === 0x4d && buffer[2] === 0x00 && buffer[3] === 0x2a;
    if (littleTiff || bigTiff) {
      return rawExt ? { format: 'raw', raw: true } : { format: 'tiff', raw: false };
    }
  }

  if (rawExt) return { format: 'raw', raw: true };
  if (['.jpg', '.jpeg', '.jpe', '.jfif'].includes(ext)) return { format: 'jpeg', raw: false };
  if (ext === '.png') return { format: 'png', raw: false };
  if (['.tif', '.tiff'].includes(ext)) return { format: 'tiff', raw: false };
  if (['.heic', '.heif', '.hif', '.avif'].includes(ext)) return { format: 'heic', raw: false };
  return { format: 'other', raw: false };
}
