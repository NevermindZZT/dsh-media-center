import path from 'node:path';

/**
 * 源媒体指纹的唯一实现。
 *
 * 视频导入与音乐库曾经各自维护一套指纹比较逻辑：视频要求 dev/ino/size/mtimeNs/ctimeNs
 * 全等，音乐要求 size/mtimeMs/ctimeMs/dev/ino 全等，并且音乐侧额外为 SMB/NAS 网络盘放宽。
 * 同一概念两套实现导致 NAS 重挂载后 ino/ctime 变化的问题只修在了音乐侧。
 * 这里统一为：本地盘严格比对，网络盘只比对 size + mtime（1ms 容差）。
 *
 * 兼容两种历史数据形态，避免既有数据库记录失效：
 *  - bigint stat（视频）：{ dev, ino, size, mtimeNs, ctimeNs } 全为字符串；
 *  - 普通 stat（音乐）：{ size, mtimeMs, ctimeMs, dev, ino } 全为数字。
 * 比较时只比对双方都存在且形式已知的字段。
 */

const STRICT_KEYS = ['size', 'dev', 'ino', 'mtimeNs', 'ctimeNs'];
const TIME_KEYS = ['mtimeMs', 'ctimeMs'];
const REMOTE_TOLERANCE_MS = 1;

/** UNC / 网络盘路径：\\server\share 或 //server/share。 */
export function isRemotePath(filePath) {
  return typeof filePath === 'string' && /^[\\/]{2}/.test(filePath);
}

/** 规范化路径键：Windows 下大小写不敏感，用于去重索引。 */
export function pathKey(value) {
  const normalized = path.normalize(path.resolve(value));
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

/** 从 fs.stat 结果构造指纹，自动适配 bigint 与普通 stat。 */
export function identityFromStat(stat) {
  const identity = { size: String(stat.size), dev: String(stat.dev), ino: String(stat.ino) };
  if (stat.mtimeNs !== undefined && stat.mtimeNs !== null) {
    identity.mtimeNs = String(stat.mtimeNs);
    identity.ctimeNs = String(stat.ctimeNs);
  } else {
    identity.mtimeMs = Number(stat.mtimeMs);
    identity.ctimeMs = Number(stat.ctimeMs);
  }
  return identity;
}

/**
 * 音乐库历史形态的指纹（数字字段）。保持字段名与类型不变，
 * 使既有 local_music_catalog 记录与档案中的 JSON 指纹比较结果不受重构影响。
 */
export function numericIdentityFromStat(stat) {
  return { size: stat.size, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs, dev: stat.dev, ino: stat.ino };
}

function sameNumber(left, right) {
  return Number.isFinite(left) && Number.isFinite(right) && left === right;
}

/** 本地盘的严格比对：所有双方都存在的字段必须一致。 */
export function sameIdentity(left, right) {
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  let compared = false;
  for (const key of STRICT_KEYS) {
    if (left[key] === undefined || right[key] === undefined) continue;
    compared = true;
    if (String(left[key]) !== String(right[key])) return false;
  }
  for (const key of TIME_KEYS) {
    if (left[key] === undefined || right[key] === undefined) continue;
    compared = true;
    if (!sameNumber(Number(left[key]), Number(right[key]))) return false;
  }
  return compared;
}

/** 网络盘比对：只信 size 与 mtime，ino/dev/ctime 在重新挂载后会变化。 */
export function remoteIdentityMatches(left, right) {
  if (!left || !right) return false;
  const leftSize = Number(left.size);
  const rightSize = Number(right.size);
  if (!Number.isFinite(leftSize) || leftSize !== rightSize) return false;
  if (Number.isFinite(left.mtimeMs) && Number.isFinite(right.mtimeMs)) {
    return Math.abs(left.mtimeMs - right.mtimeMs) <= REMOTE_TOLERANCE_MS;
  }
  if (left.mtimeNs !== undefined && right.mtimeNs !== undefined) {
    return Math.abs(Number(left.mtimeNs) - Number(right.mtimeNs)) <= REMOTE_TOLERANCE_MS * 1e6;
  }
  return false;
}

/** 按路径类型选择比对策略。 */
export function identityMatches(imported, current, filePath) {
  return isRemotePath(filePath) ? remoteIdentityMatches(imported, current) : sameIdentity(imported, current);
}

/** 解析存储的 JSON 指纹，损坏数据返回 null。 */
export function parseIdentity(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return Array.isArray(raw) ? null : raw;
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}
