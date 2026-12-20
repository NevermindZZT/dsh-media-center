import fs from 'node:fs';
import { jsonResponse, parseJsonBody } from '../../core/http.js';

/**
 * 运行时状态、全局设置、缓存清理、文件系统浏览与 AI/提示词设置。
 *
 * 每个功能模块只处理自己的路由；未命中时返回 false，由 api/router.js 交给下一个模块。
 */
export function createSystemRouter(ctx) {
  const { db, mediaEngine, videoAiAnalyzer, shotAnalysisService } = ctx;

  return async function match({ req, res, parsedUrl, pathname, method }) {
      // 1. Status & Binaries: GET /api/media-center/status
      if (pathname === '/api/media-center/status' && method === 'GET') {
        const bins = await mediaEngine.getBinaries();
        const settings = {
          ffmpeg_path: db.getSetting('ffmpeg_path'),
          ffprobe_path: db.getSetting('ffprobe_path'),
          auto_storyboard_max_minutes: mediaEngine.getAutoStoryboardMaxMinutes()
        };
        return jsonResponse(res, {
          success: true,
          db_path: db.dbPath,
          binaries: bins,
          settings
        });
      }

      // 2. Settings: POST /api/media-center/settings
      if (pathname === '/api/media-center/settings' && method === 'POST') {
        const body = await parseJsonBody(req);
        if (body.auto_storyboard_max_minutes !== undefined) {
          try {
            mediaEngine.setAutoStoryboardMaxMinutes(body.auto_storyboard_max_minutes);
          } catch (error) {
            return jsonResponse(res, { success: false, error: error.message }, 400);
          }
        }
        if (body.ffmpeg_path !== undefined) db.setSetting('ffmpeg_path', body.ffmpeg_path);
        if (body.ffprobe_path !== undefined) db.setSetting('ffprobe_path', body.ffprobe_path);
        const bins = await mediaEngine.getBinaries();
        return jsonResponse(res, {
          success: true,
          binaries: bins,
          settings: {
            ffmpeg_path: db.getSetting('ffmpeg_path'),
            ffprobe_path: db.getSetting('ffprobe_path'),
            auto_storyboard_max_minutes: mediaEngine.getAutoStoryboardMaxMinutes()
          }
        });
      }

      // Cache usage and cleanup: GET/POST /api/media-center/cache, /cache/clear
      if (pathname === '/api/media-center/cache' && method === 'GET') {
        if (typeof mediaEngine?.getCacheUsage !== 'function') return jsonResponse(res,{success:false,error:'缓存统计不可用'},503);
        return jsonResponse(res,{success:true,usage:await mediaEngine.getCacheUsage()});
      }
      if (pathname === '/api/media-center/cache/clear' && method === 'POST') {
        if (typeof mediaEngine?.clearCache !== 'function') return jsonResponse(res,{success:false,error:'缓存清理不可用'},503);
        const body=await parseJsonBody(req);
        const scope=body.scope==='previews'?'previews':'all';
        mediaEngine.clearCache(scope);
        return jsonResponse(res,{success:true,scope,usage:await mediaEngine.getCacheUsage()});
      }

      // 6.1 Browse Local Filesystem: GET /api/media-center/fs/browse
      if (pathname === '/api/media-center/fs/browse' && method === 'GET') {
        const dir = parsedUrl.searchParams.get('dir') || undefined;
        const result = mediaEngine.browseFileSystem(dir);
        return jsonResponse(res, { success: true, ...result });
      }

      if (pathname === '/api/media-center/shot-analysis-settings' && method === 'GET') {
        return jsonResponse(res, { success: true, ...shotAnalysisService.getPromptSettings() });
      }
      if (pathname === '/api/media-center/shot-analysis-settings' && method === 'POST') {
        try {
          const body = await parseJsonBody(req);
          return jsonResponse(res, { success: true, ...shotAnalysisService.savePromptSettings(body.prompt) });
        } catch {
          return jsonResponse(res, { success: false, error: '提示词无效或超过长度限制' }, 400);
        }
      }

      // Return live registered DSH providers/models; no credentials are exposed.
      if (pathname === '/api/media-center/ai-models' && method === 'GET') {
        const catalog = await videoAiAnalyzer.getModelCatalog();
        return jsonResponse(res, { success: true, ...catalog });
      }
      if (pathname === '/api/media-center/ai-settings' && method === 'GET') {
        return jsonResponse(res, { success: true, ...videoAiAnalyzer.getAiSettings() });
      }
      if (pathname === '/api/media-center/ai-settings' && method === 'POST') {
        const body = await parseJsonBody(req);
        try {
          const settings = await videoAiAnalyzer.saveAiSettings(body);
          return jsonResponse(res, { success: true, ...settings });
        } catch (e) {
          return jsonResponse(res, { success: false, error: e.message }, 400);
        }
      }

    return false;
  };
}
