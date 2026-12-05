import { URL } from 'node:url';

/**
 * HTTP 基础工具：所有功能模块共用同一套响应、请求体与来源校验，
 * 避免每个模块重复实现（并逐渐跑偏）。
 */

const CORS_METHODS = 'GET, POST, PUT, DELETE, OPTIONS';
const CORS_HEADERS = 'Content-Type, Authorization';

export function jsonResponse(res, data, status = 200) {
  const body = Buffer.from(JSON.stringify(data));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Access-Control-Allow-Methods': CORS_METHODS,
    'Access-Control-Allow-Headers': CORS_HEADERS
  });
  res.end(body);
}

export function binaryResponse(res, body, contentType, headers = {}) {
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': body.length,
    'Access-Control-Allow-Methods': CORS_METHODS,
    'Access-Control-Allow-Headers': CORS_HEADERS,
    ...headers
  });
  res.end(body);
}

/** 解析 JSON 请求体；超过 limit 字节立即拒绝，不缓冲无界数据。 */
export function parseJsonBody(req, { limit = 1024 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
      if (data.length > limit) { reject(new Error('Request too large')); req.destroy(); }
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

/** 只接受与请求 Host 完全同源的 Origin，缺失 Origin 时放行（同源导航）。 */
export function isSameOriginRequest(req) {
  const origin = req.headers?.origin;
  if (origin === undefined) return true;
  try {
    const parsed = new URL(origin);
    const host = req.headers?.host;
    return typeof host === 'string' &&
      ['http:', 'https:'].includes(parsed.protocol) &&
      parsed.host.toLowerCase() === host.toLowerCase() &&
      parsed.origin === origin &&
      !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function rejectCrossOrigin(res) {
  const body = Buffer.from(JSON.stringify({ success: false, error: 'Cross-origin request rejected' }));
  res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length });
  res.end(body);
  return true;
}

export function corsPreflight(res) {
  res.writeHead(204, {
    'Access-Control-Allow-Methods': CORS_METHODS,
    'Access-Control-Allow-Headers': CORS_HEADERS
  });
  res.end();
}

export function notFound(res, message = '未知操作') {
  return jsonResponse(res, { success: false, error: message }, 404);
}
