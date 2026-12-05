import { URL } from 'node:url';
import { corsPreflight, isSameOriginRequest, jsonResponse, rejectCrossOrigin } from '../core/http.js';
import { createFeatureModules } from '../modules/registry.js';

/**
 * 历史路径别名。
 *
 * 1.x 把音乐与项目挂在 /api/media-center/editing/ 下，2.0 起改为
 * /music 与 /projects。旧缓存页面仍可能请求旧路径，这里做一次性重写。
 */
const LEGACY_ROUTES = [
  [/^\/api\/media-center\/editing\/music\/jamendo\/search/, '/api/media-center/music/jamendo/search'],
  [/^\/api\/media-center\/editing\/jamendo\/search/, '/api/media-center/music/jamendo/search'],
  [/^\/api\/media-center\/editing\/music/, '/api/media-center/music'],
  [/^\/api\/media-center\/editing\/projects/, '/api/media-center/projects']
];

export function normalizeLegacyPath(pathname) {
  for (const [pattern, replacement] of LEGACY_ROUTES) {
    if (pattern.test(pathname)) return pathname.replace(pattern, replacement);
  }
  return pathname;
}

/**
 * 只做分发：同源校验、路径归一化、依次询问各功能模块。
 * 模块返回 false 表示未命中；抛错时由所属模块决定投影给前端的文案。
 *
 * 可以直接传服务对象（测试与旧调用方），也可以传已组装好的 modules。
 */
export function createMediaCenterApiHandler({ modules, ...services }) {
  const featureModules = modules || createFeatureModules(services);

  return async function handleRequest(req, res) {
    if (!isSameOriginRequest(req)) return rejectCrossOrigin(res);
    if (req.method === 'OPTIONS') return corsPreflight(res);

    const parsedUrl = new URL(req.url, 'http://localhost');
    const pathname = normalizeLegacyPath(parsedUrl.pathname);
    const request = { req, res, parsedUrl, pathname, method: req.method };

    for (const module of featureModules) {
      let handled;
      try {
        handled = await module.router(request);
      } catch (error) {
        const described = module.describeError?.(error);
        if (described) return jsonResponse(res, described.body, described.status || 400);
        console.error(`[MediaCenterApi] ${module.id} error:`, error);
        return jsonResponse(res, { error: error.message }, 500);
      }
      if (handled !== false) return;
    }

    return jsonResponse(res, { error: 'Not found', path: pathname }, 404);
  };
}
