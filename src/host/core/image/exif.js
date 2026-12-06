/**
 * 最小 EXIF 读取与 RAW 内嵌预览抽取。
 *
 * 设计目标：不引入 exiftool / libraw / native 依赖，只解析 TIFF-IFD 结构
 * （JPEG、CR2/NEF/ARW/DNG 等 TIFF 系 RAW 都适用），并用魔数扫描取内嵌 JPEG 预览。
 * 解析失败一律降级为 null，绝不抛错打断导入。
 */

const TAG = {
  ImageWidth: 0x0100,
  ImageLength: 0x0101,
  Make: 0x010f,
  Model: 0x0110,
  Orientation: 0x0112,
  DateTime: 0x0132,
  DateTimeOriginal: 0x9003,
  CreateDate: 0x9004,
  OffsetTimeOriginal: 0x9011,
  SubSecTimeOriginal: 0x9291,
  ExifIFD: 0x8769,
  Iso: 0x8827,
  ExposureTime: 0x829a,
  FNumber: 0x829d,
  FocalLength: 0x920a,
  LensModel: 0xa434,
  ExposureBias: 0x9204,
  Flash: 0x9209,
  MeteringMode: 0x9207,
  WhiteBalance: 0xa403,
  FocalLength35: 0xa405,
  ExposureProgram: 0x8822,
  GpsIFD: 0x8825,
  GpsLatRef: 0x0001,
  GpsLat: 0x0002,
  GpsLonRef: 0x0003,
  GpsLon: 0x0004,
  GpsAltRef: 0x0005,
  GpsAlt: 0x0006
};

const TYPE_SIZES = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

function reader(buffer, little) {
  return {
    u16: offset => (little ? buffer.readUInt16LE(offset) : buffer.readUInt16BE(offset)),
    u32: offset => (little ? buffer.readUInt32LE(offset) : buffer.readUInt32BE(offset)),
    i32: offset => (little ? buffer.readInt32LE(offset) : buffer.readInt32BE(offset))
  };
}

function readValue(buffer, little, entry) {
  const { type, count, valueOffset } = entry;
  const size = TYPE_SIZES[type];
  if (!size) return null;
  const total = size * count;
  const start = total <= 4 ? entry.valueFieldOffset : valueOffset;
  if (start < 0 || start + total > buffer.length) return null;
  const read = reader(buffer, little);
  switch (type) {
    case 2: {
      let text = buffer.subarray(start, start + total).toString('latin1');
      const nul = text.indexOf('\0');
      if (nul >= 0) text = text.slice(0, nul);
      return text.trim() || null;
    }
    case 3: return count === 1 ? read.u16(start) : Array.from({ length: count }, (_, i) => read.u16(start + i * 2));
    case 4: return count === 1 ? read.u32(start) : Array.from({ length: count }, (_, i) => read.u32(start + i * 4));
    case 1:
    case 7: return count === 1 ? buffer[start] : buffer.subarray(start, start + total);
    case 5: {
      const rationals = Array.from({ length: count }, (_, i) => {
        const num = read.u32(start + i * 8);
        const den = read.u32(start + i * 8 + 4);
        return den ? num / den : null;
      });
      return count === 1 ? rationals[0] : rationals;
    }
    case 9: return count === 1 ? read.i32(start) : null;
    case 10: {
      const num = read.i32(start);
      const den = read.i32(start + 4);
      return den ? num / den : null;
    }
    default: return null;
  }
}

function readIfd(buffer, little, offset, into) {
  const read = reader(buffer, little);
  if (offset <= 0 || offset + 2 > buffer.length) return 0;
  const count = read.u16(offset);
  if (count > 512) return 0;
  for (let index = 0; index < count; index++) {
    const entryOffset = offset + 2 + index * 12;
    if (entryOffset + 12 > buffer.length) break;
    const entry = {
      tag: read.u16(entryOffset),
      type: read.u16(entryOffset + 2),
      count: read.u32(entryOffset + 4),
      valueOffset: read.u32(entryOffset + 8),
      valueFieldOffset: entryOffset + 8
    };
    const value = readValue(buffer, little, entry);
    if (value === null || value === undefined) continue;
    if (!(entry.tag in into)) into[entry.tag] = value;
  }
  const next = offset + 2 + count * 12;
  return next + 4 <= buffer.length ? read.u32(next) : 0;
}

/** 解析 EXIF；返回结构化拍摄信息，无法识别时字段为 null。 */
export function parseExif(buffer) {
  const empty = {
    captured_at: null, captured_at_source: 'unknown',
    camera_make: null, camera_model: null, lens: null,
    iso: null, aperture: null, shutter_text: null, focal_length: null,
    focal_length_35mm: null, exposure_bias: null, flash: null, white_balance: null,
    metering_mode: null, exposure_program: null,
    gps_lat: null, gps_lon: null, gps_alt: null,
    orientation: 1, width: null, height: null
  };
  if (!buffer || buffer.length < 16) return empty;

  // 定位 TIFF 头：RAW 直接在文件头；JPEG 在 APP1 Exif 段；HEIC 在 Exif 负载里。
  const candidates = [];
  if (buffer[0] === 0x49 || buffer[0] === 0x4d) candidates.push(0);
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let cursor = 2;
    while (cursor + 4 < buffer.length && buffer[cursor] === 0xff) {
      const marker = buffer[cursor + 1];
      const length = buffer.readUInt16BE(cursor + 2);
      if (length < 2) break;
      if (marker === 0xe1) {
        if (buffer.subarray(cursor + 4, cursor + 10).toString('latin1') === 'Exif\u0000\u0000') {
          candidates.push(cursor + 10);
          break;
        }
        const head = buffer.subarray(cursor + 4, cursor + 8);
        const tiffDirect = (head[0] === 0x49 && head[1] === 0x49) || (head[0] === 0x4d && head[1] === 0x4d);
        if (tiffDirect) { candidates.push(cursor + 4); break; }
      }
      cursor += 2 + length;
    }
  }
  for (let from = 0; from < buffer.length - 8 && candidates.length < 4; from++) {
    if (buffer[from] === 0xe1 && buffer.subarray(from + 4, from + 8).toString('latin1') === 'Exif') {
      candidates.push(from + 10);
      from += 4;
    }
  }

  const start = candidates.find(offset => {
    if (offset + 8 > buffer.length) return false;
    const little = buffer[offset] === 0x49 && buffer[offset + 1] === 0x49;
    const big = buffer[offset] === 0x4d && buffer[offset + 1] === 0x4d;
    if (!little && !big) return false;
    return reader(buffer, little).u16(offset + 2) === 42;
  });
  if (start === undefined) return empty;

  buffer = buffer.subarray(start);
  const little = buffer[0] === 0x49 && buffer[1] === 0x49;
  const read = reader(buffer, little);

  const tags = {};
  try {
    const ifd0Offset = read.u32(4);
    readIfd(buffer, little, ifd0Offset, tags);
    if (typeof tags[TAG.ExifIFD] === 'number') readIfd(buffer, little, tags[TAG.ExifIFD], tags);
    if (typeof tags[TAG.GpsIFD] === 'number') readIfd(buffer, little, tags[TAG.GpsIFD], tags);
  } catch {
    return empty;
  }

  const asText = value => (typeof value === 'string' ? value : null);
  const asNumber = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);

  let captured = null;
  let source = 'unknown';
  for (const [tag, label] of [[TAG.DateTimeOriginal, 'exif.DateTimeOriginal'], [TAG.CreateDate, 'exif.CreateDate'], [TAG.DateTime, 'exif.DateTime']]) {
    const raw = asText(tags[tag]);
    if (!raw) continue;
    const match = raw.match(/^(\d{4})[:\-](\d{2})[:\-](\d{2})[T ](\d{2}):(\d{2}):(\d{2})$/);
    if (!match) continue;
    const [, y, mo, d, h, mi, s] = match;
    if (Number(y) < 1970 || Number(mo) < 1 || Number(mo) > 12) continue;
    captured = `${y}-${mo}-${d}T${h}:${mi}:${s}`;
    source = label;
    break;
  }

  const exposure = asNumber(tags[TAG.ExposureTime]);
  let shutterText = null;
  if (exposure && exposure > 0) {
    shutterText = exposure >= 1 ? `${exposure}s` : `1/${Math.round(1 / exposure)}s`;
  }

  const gps = (() => {
    const latitude = tags[TAG.GpsLat];
    const longitude = tags[TAG.GpsLon];
    if (!Array.isArray(latitude) || !Array.isArray(longitude) || latitude.length < 3 || longitude.length < 3) return null;
    const toDecimal = (parts, ref) => {
      const [degree = 0, minute = 0, second = 0] = parts.map(value => (typeof value === 'number' ? value : 0));
      const decimal = degree + minute / 60 + second / 3600;
      return ref === 'S' || ref === 'W' ? -decimal : decimal;
    };
    const altitude = tags[TAG.GpsAlt];
    const altitudeRef = tags[TAG.GpsAltRef];
    return {
      lat: Number(toDecimal(latitude, asText(tags[TAG.GpsLatRef])).toFixed(6)),
      lon: Number(toDecimal(longitude, asText(tags[TAG.GpsLonRef])).toFixed(6)),
      alt: typeof altitude === 'number' ? Number(((altitudeRef === 1 ? -altitude : altitude) || 0).toFixed(1)) : null
    };
  })();

  return {
    captured_at: captured,
    captured_at_source: source,
    camera_make: asText(tags[TAG.Make]),
    camera_model: asText(tags[TAG.Model]),
    lens: asText(tags[TAG.LensModel]),
    iso: asNumber(tags[TAG.Iso]),
    aperture: asNumber(tags[TAG.FNumber]),
    shutter_text: shutterText,
    focal_length: asNumber(tags[TAG.FocalLength]),
    focal_length_35mm: asNumber(tags[TAG.FocalLength35]),
    exposure_bias: asNumber(tags[TAG.ExposureBias]),
    flash: asNumber(tags[TAG.Flash]),
    white_balance: asNumber(tags[TAG.WhiteBalance]),
    metering_mode: asNumber(tags[TAG.MeteringMode]),
    exposure_program: asNumber(tags[TAG.ExposureProgram]),
    gps_lat: gps ? gps.lat : null,
    gps_lon: gps ? gps.lon : null,
    gps_alt: gps ? gps.alt : null,
    orientation: asNumber(tags[TAG.Orientation]) || 1,
    width: asNumber(tags[TAG.ImageWidth]),
    height: asNumber(tags[TAG.ImageLength])
  };
}

/** JPEG 的 SOF 段尺寸；用于没有 EXIF 尺寸时兜底。 */
export function jpegDimensions(buffer) {
  if (!buffer || buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) { offset++; continue; }
    const marker = buffer[offset + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { offset += 2; continue; }
    const length = buffer.readUInt16BE(offset + 2);
    const isSof = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isSof) {
      return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  return null;
}

/**
 * 抽取 RAW 内嵌的 JPEG 预览：按魔数扫描所有 JPEG 流，取体积最大且不超过上限的一个。
 * 相机 RAW 通常内嵌一张全尺寸或半尺寸 JPEG，足以用于列表与详情预览。
 */
export function extractEmbeddedJpeg(buffer, { minBytes = 16 * 1024, maxBytes = 32 * 1024 * 1024 } = {}) {
  if (!buffer || buffer.length < minBytes) return null;
  const SOI = Buffer.from([0xff, 0xd8, 0xff]);
  const EOI = Buffer.from([0xff, 0xd9]);
  let best = null;
  let from = 0;
  for (let guard = 0; guard < 64; guard++) {
    const start = buffer.indexOf(SOI, from);
    if (start < 0) break;
    const end = buffer.indexOf(EOI, start + 3);
    if (end < 0) break;
    const length = end + 2 - start;
    if (length >= minBytes && length <= maxBytes && (!best || length > best.length)) {
      best = { buffer: buffer.subarray(start, end + 2), offset: start, length };
    }
    from = start + 3;
  }
  return best;
}
