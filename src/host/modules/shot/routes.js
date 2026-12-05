import { jsonResponse, parseJsonBody } from '../../core/http.js';
import { streamImageFile } from '../../core/stream.js';

/**
 * 分镜标注与 AI 分析：单条/批量分析、单片段精读、分镜写入、检索。
 *
 * 每个功能模块只处理自己的路由；未命中时返回 false，由 api/router.js 交给下一个模块。
 */
export function createShotRouter(ctx) {
  const { db, shotSearchService, videoAiAnalyzer, shotAnalysisService, analysisQueue } = ctx;

  return async function match({ req, res, parsedUrl, pathname, method }) {
  const recordAnalysisFailure = (id, message = '') => {
    // A video may have been removed while the analyzer was awaiting a remote model.
    // Never insert a replacement row when marking a failure.
    try {
      const video = db.getVideoById(id);
      if (!video) return;
      const reason = String(message || 'AI 分析失败').replace(/[\r\n]+/g, ' ').slice(0, 500);
      db.upsertVideo({ id, ...(video.status !== 'analyzed' ? { status: 'error' } : {}), ai_error: reason });
    }
    catch (error) { console.error('[ai-analyze] Unable to save failure status:', error); }
  };
  const analyzeWithRetry = async (id) => {
    const settings = videoAiAnalyzer.getAiSettings?.() || {};
    const retries = Math.max(0, Math.min(3, Number(settings.retry_count) || 0));
    let lastError;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try { return await videoAiAnalyzer.analyzeVideo(id); }
      catch (error) {
        lastError = error;
        if (attempt < retries) await new Promise(resolve => setTimeout(resolve, 800 * (attempt + 1)));
      }
    }
    throw lastError;
  };

      // 11.1 Directly Trigger Multi-modal AI Video Analysis: POST /api/media-center/videos/:id/ai-analyze
      const aiAnalyzeMatch = pathname.match(/^\/api\/media-center\/videos\/([a-zA-Z0-9_-]+)\/ai-analyze$/);
      if (aiAnalyzeMatch && method === 'POST') {
        const videoId = aiAnalyzeMatch[1];
        const reservation = analysisQueue.reserve([videoId]);
        if (!reservation.ok) return jsonResponse(res, { success: false, error: reservation.error, video_ids: reservation.video_ids }, reservation.status);
        try {
          analysisQueue.start(videoId, reservation.token);
          const result = await analyzeWithRetry(videoId);
          if (result?.success === false) throw new Error(result.error || 'AI analysis failed');
          return jsonResponse(res, result);
        } catch (e) {
          recordAnalysisFailure(videoId, e.message);
          console.error('[ai-analyze] Error:', e);
          return jsonResponse(res, { success: false, error: e.message }, 500);
        } finally {
          analysisQueue.release(videoId, reservation.token);
        }
      }

      // 11.2 Batch Multi-modal AI Video Analysis: POST /api/media-center/videos/batch-ai-analyze
      if (pathname === '/api/media-center/videos/batch-ai-analyze' && method === 'POST') {
        const body = await parseJsonBody(req);
        const reservation = analysisQueue.reserve(body?.video_ids);
        if (!reservation.ok) return jsonResponse(res, { success: false, error: reservation.error, video_ids: reservation.video_ids }, reservation.status);
        const results = new Array(body.video_ids.length);
        let succeeded = 0;
        try {
          const requested = Math.max(1, Math.min(8, Number(videoAiAnalyzer.getAiSettings?.().concurrency) || 3));
          let cursor = 0;
          const worker = async () => {
            while (cursor < body.video_ids.length) {
              const index = cursor++;
              const vid = body.video_ids[index];
              try {
                analysisQueue.start(vid, reservation.token);
                // A queued video can be removed while other videos are processing.
                if (!db.getVideoById(vid)) throw new Error('Video not found');
                const r = await analyzeWithRetry(vid);
                if (r?.success === false) throw new Error(r.error || 'AI analysis failed');
                results[index] = { video_id: vid, success: true, audit: r.audit };
                succeeded++;
              } catch (e) {
                recordAnalysisFailure(vid, e.message);
                results[index] = { video_id: vid, success: false, error: e.message };
              } finally {
                analysisQueue.release(vid, reservation.token);
              }
            }
          };
          await Promise.all(Array.from({ length: Math.min(requested, body.video_ids.length) }, () => worker()));
          return jsonResponse(res, {
            success: true,
            total: body.video_ids.length,
            succeeded,
            concurrency: requested,
            retry_count: Math.max(0, Math.min(3, Number(videoAiAnalyzer.getAiSettings?.().retry_count) || 0)),
            results
          });
        } finally {
          // Also release not-yet-started IDs if an unexpected error aborts the loop.
          for (const vid of body.video_ids) analysisQueue.release(vid, reservation.token);
        }
      }

      // Single-shot deep analysis. Only server-generated paths are ever sent to the model.
      const shotDeepMatch = pathname.match(/^\/api\/media-center\/videos\/([a-zA-Z0-9_-]+)\/shots\/([a-zA-Z0-9_-]+)\/(deep-analysis|deep-analyses)$/);
      if (shotDeepMatch && method === 'POST' && shotDeepMatch[3] === 'deep-analysis') {
        try {
          const run = await shotAnalysisService.analyze(shotDeepMatch[1], shotDeepMatch[2]);
          return jsonResponse(res, { success: true, run });
        } catch (error) {
          const status = /正在分析中/.test(error.message) ? 409 : 400;
          return jsonResponse(res, { success: false, error: error.message }, status);
        }
      }
      if (shotDeepMatch && method === 'GET' && shotDeepMatch[3] === 'deep-analyses') {
        const runs = shotAnalysisService.store.listRuns({ video_id: shotDeepMatch[1], shot_id: shotDeepMatch[2], limit: 50 });
        return jsonResponse(res, { success: true, runs });
      }

      const shotRunMatch = pathname.match(/^\/api\/media-center\/shot-analysis\/([a-zA-Z0-9_-]+)\/(apply|storyboard)$/);
      if (shotRunMatch && method === 'POST' && shotRunMatch[2] === 'apply') {
        try {
          const body = await parseJsonBody(req);
          const result = shotAnalysisService.store.applyFields(shotRunMatch[1], body.fields);
          return jsonResponse(res, { success: true, ...result });
        } catch (error) {
          const conflict = /changed since analysis|shot not found|not available|video analysis is running/.test(error.message);
          return jsonResponse(res, { success: false, error: /video analysis is running/.test(error.message) ? '全片分析正在排队或运行，请完成后重新核对再应用。' : conflict ? '片段或所选字段已发生变化，请重新分析后再应用。' : '无法应用分析结果，请检查所选字段。' }, conflict ? 409 : 400);
        }
      }
      if (shotRunMatch && method === 'GET' && shotRunMatch[2] === 'storyboard') {
        const storyboard = shotAnalysisService.getStoryboardPath(shotRunMatch[1]);
        if (!storyboard) return jsonResponse(res, { success: false, error: '故事板不可用' }, 404);
        return streamImageFile(res, storyboard);
      }

      // 15. Upsert Shots: POST /api/media-center/shots
      if (pathname === '/api/media-center/shots' && method === 'POST') {
        const body = await parseJsonBody(req);
        if (!body.video_id || !Array.isArray(body.shots)) {
          return jsonResponse(res, { success: false, error: 'video_id and shots array required' }, 400);
        }
        const savedIds = db.upsertShots(body.video_id, body.shots);
        return jsonResponse(res, { success: true, saved_shot_ids: savedIds });
      }

      // 16. Upsert Audio: POST /api/media-center/audio
      if (pathname === '/api/media-center/audio' && method === 'POST') {
        const body = await parseJsonBody(req);
        if (!body.video_id) return jsonResponse(res, { success: false, error: 'video_id required' }, 400);
        const audio = db.upsertVideoAudio(body.video_id, body);
        return jsonResponse(res, { success: true, audio });
      }

      // 17. Semantic Shot Search: GET /api/media-center/search/shots
      if (pathname === '/api/media-center/search/shots' && method === 'GET') {
        const q = parsedUrl.searchParams.get('q') || '';
        const shotType = parsedUrl.searchParams.get('shot_type') || undefined;
        const movement = parsedUrl.searchParams.get('camera_movement') || undefined;
        const limit = parsedUrl.searchParams.get('limit') || 20;

        const results = shotSearchService.search(q, { shot_type: shotType, camera_movement: movement, limit });
        return jsonResponse(res, { success: true, count: results.length, shots: results });
      }

    return false;
  };
}
