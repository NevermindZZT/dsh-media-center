import fs from 'node:fs';
import path from 'node:path';
import { jsonResponse, parseJsonBody } from '../../core/http.js';
import { streamVideoFile, streamImageFile } from '../../core/stream.js';

/**
 * 视频库：目录树、导入作业、视频 CRUD、故事板/预览/流、关键帧。
 *
 * 每个功能模块只处理自己的路由；未命中时返回 false，由 api/router.js 交给下一个模块。
 */
export function createVideoRouter(ctx) {
  const { db, mediaEngine, analysisQueue } = ctx;

  return async function match({ req, res, parsedUrl, pathname, method }) {
      // 3. Folders Tree: GET /api/media-center/folders
      if (pathname === '/api/media-center/folders' && method === 'GET') {
        const tree = db.getFolderTree();
        return jsonResponse(res, { success: true, folders: tree });
      }

      // 4. Create Folder: POST /api/media-center/folders
      if (pathname === '/api/media-center/folders' && method === 'POST') {
        const body = await parseJsonBody(req);
        if (!body.name) return jsonResponse(res, { success: false, error: 'Folder name is required' }, 400);
        const folder = db.createFolder(body.name, body.parent_id || null, body.source_dir_path || null);
        return jsonResponse(res, { success: true, folder });
      }

      // 5. Delete Folder: DELETE /api/media-center/folders/:id
      const folderDelMatch = pathname.match(/^\/api\/media-center\/folders\/([a-zA-Z0-9_-]+)$/);
      if (folderDelMatch && method === 'DELETE') {
        db.deleteFolder(folderDelMatch[1]);
        return jsonResponse(res, { success: true });
      }

      // Video import job state: GET /api/media-center/import-jobs/:id
      const importJobMatch=pathname.match(/^\/api\/media-center\/import-jobs\/(imp_[a-f0-9]{32})$/);
      if(importJobMatch&&method==='GET'){
        if(typeof mediaEngine?.getImportJob!=='function')return jsonResponse(res,{success:false,error:'导入任务状态不可用'},503);
        const job=mediaEngine.getImportJob(importJobMatch[1]);
        if(!job)return jsonResponse(res,{success:false,error:'导入任务不存在或已过期'},404);
        return jsonResponse(res,{success:true,job});
      }
      if(importJobMatch&&method==='POST'){
        if(typeof mediaEngine?.cancelImportJob!=='function')return jsonResponse(res,{success:false,error:'中断导入不可用'},503);
        const job=mediaEngine.cancelImportJob(importJobMatch[1]);
        if(!job)return jsonResponse(res,{success:false,error:'导入任务不存在或已过期'},404);
        return jsonResponse(res,{success:true,job});
      }

      // 5.1 Rename Folder: PUT /api/media-center/folders/:id
      if (folderDelMatch && method === 'PUT') {
        const body = await parseJsonBody(req);
        if (!body.name) return jsonResponse(res, { success: false, error: 'New folder name is required' }, 400);
        const renamed = db.renameFolder(folderDelMatch[1], body.name);
        return jsonResponse(res, { success: true, folder: renamed });
      }

      // 6. Scan Directory: POST /api/media-center/folders/scan
      if (pathname === '/api/media-center/folders/scan' && method === 'POST') {
        const body = await parseJsonBody(req);
        if (typeof body.directory_path !== 'string' || !path.isAbsolute(body.directory_path)) {
          return jsonResponse(res, { success: false, error: 'directory_path must be an absolute path' }, 400);
        }
        const job=mediaEngine.startImportJob({kind:'directory',directory_path:body.directory_path,folder_id:body.parent_id||null});
        return jsonResponse(res,{success:true,job:job.job,job_id:job.job?.id||null,merged:job.merged,imported_count:0,failed_count:0,videos:[]});
      }

      // Scan multiple direct child directories under the current asset folder.
      if (pathname === '/api/media-center/folders/scan-selected' && method === 'POST') {
        const body=await parseJsonBody(req);
        if (typeof body.parent_directory_path!=='string'||!path.isAbsolute(body.parent_directory_path)||!Array.isArray(body.directory_paths)||body.directory_paths.length<1||body.directory_paths.length>50||body.directory_paths.some(value=>typeof value!=='string'||!path.isAbsolute(value))) {
          return jsonResponse(res,{success:false,error:'parent_directory_path and 1–50 absolute directory_paths are required'},400);
        }
        const job=mediaEngine.startImportJob({kind:'subfolders',directory_paths:body.directory_paths,parent_directory_path:body.parent_directory_path,parent_folder_id:body.parent_id||null});
        return jsonResponse(res,{success:true,job:job.job,job_id:job.job?.id||null,merged:job.merged,scanned_count:0,imported_count:0,failed_count:0,folders:[]});
      }

      // 6.2 Import Specific Video Files: POST /api/media-center/videos/import-files
      if (pathname === '/api/media-center/videos/import-files' && method === 'POST') {
        const body = await parseJsonBody(req);
        if (!Array.isArray(body.file_paths)||body.file_paths.length<1||body.file_paths.length>5000||body.file_paths.some(value=>typeof value!=='string')) {
          return jsonResponse(res, { success: false, error: 'file_paths must contain 1–5000 paths' }, 400);
        }
        const job=mediaEngine.startImportJob({kind:'files',file_paths:body.file_paths,folder_id:body.folder_id||null});
        return jsonResponse(res,{success:true,job:job.job,job_id:job.job?.id||null,merged:job.merged,imported_count:0,duplicates_count:0,failed_count:0,videos:[]});
      }

      // 6.3 Batch Move Videos: POST /api/media-center/videos/batch-move
      if (pathname === '/api/media-center/videos/batch-move' && method === 'POST') {
        const body = await parseJsonBody(req);
        if (!Array.isArray(body.video_ids) || body.video_ids.length === 0) {
          return jsonResponse(res, { success: false, error: 'video_ids array is required' }, 400);
        }
        const count = db.batchMoveVideos(body.video_ids, body.target_folder_id || null);
        return jsonResponse(res, { success: true, moved_count: count });
      }

      // 6.4 Batch Delete Videos: POST /api/media-center/videos/batch-delete
      if (pathname === '/api/media-center/videos/batch-delete' && method === 'POST') {
        const body = await parseJsonBody(req);
        if (!Array.isArray(body.video_ids) || body.video_ids.length === 0) {
          return jsonResponse(res, { success: false, error: 'video_ids array is required' }, 400);
        }
        for(const id of body.video_ids)mediaEngine.cancelImportForVideo?.(id);
        const count = db.batchDeleteVideos(body.video_ids);
        return jsonResponse(res, { success: true, deleted_count: count });
      }

      // 7. Video List: GET /api/media-center/videos
      if (pathname === '/api/media-center/videos' && method === 'GET') {
        await mediaEngine.ensureCaptureTimes();
        const folderId = parsedUrl.searchParams.get('folder_id') || undefined;
        const query = parsedUrl.searchParams.get('query') || undefined;
        const status = parsedUrl.searchParams.get('status') || undefined;
        const tag = parsedUrl.searchParams.get('tag') || undefined;
        const limit = parsedUrl.searchParams.get('limit') || 100;
        const offset = parsedUrl.searchParams.get('offset') || 0;
        const sortBy = parsedUrl.searchParams.get('sort_by') || undefined;
        const sortDir = parsedUrl.searchParams.get('sort_dir') || undefined;

        const options = { folder_id: folderId, query, tag, sort_by: sortBy, sort_dir: sortDir };
        // Stored status cannot be filtered before applying the runtime overlay.
        // Filter first, then page, so queued/running items are not lost at page boundaries.
        const filtered = status ? db.queryVideos(options).map(v => analysisQueue.overlay(v)).filter(v => v.status === status || (status === 'imported' && analysisQueue.active.has(v.id))) : null;
        const total = filtered ? filtered.length : db.countVideos(options);
        const videos = filtered
          ? filtered.slice(Math.max(0, Number(offset) || 0), Math.max(0, Number(offset) || 0) + Math.max(0, Number(limit) || 100))
          : db.queryVideos({ ...options, limit, offset }).map(v => analysisQueue.overlay(v));
        return jsonResponse(res, { success: true, total, videos });
      }

      // 8. Video Details: GET /api/media-center/videos/:id
      const videoDetailMatch = pathname.match(/^\/api\/media-center\/videos\/([a-zA-Z0-9_-]+)$/);
      if (videoDetailMatch && method === 'GET') {
        await mediaEngine.ensureCaptureTimes();
        const video = db.getVideoById(videoDetailMatch[1], true, true);
        if (!video) return jsonResponse(res, { success: false, error: 'Video not found' }, 404);
        return jsonResponse(res, { success: true, video: analysisQueue.overlay(video) });
      }

      // 9. Update Video: PUT /api/media-center/videos/:id
      if (videoDetailMatch && method === 'PUT') {
        const body = await parseJsonBody(req);
        const updated = db.upsertVideo({
          id: videoDetailMatch[1],
          file_name: body.file_name,
          folder_id: body.folder_id,
          summary: body.summary,
          user_notes: body.user_notes,
          tags: body.tags,
          status: body.status
        });
        return jsonResponse(res, { success: true, video: updated });
      }

      // 10. Delete Video: DELETE /api/media-center/videos/:id
      if (videoDetailMatch && method === 'DELETE') {
        mediaEngine.cancelImportForVideo?.(videoDetailMatch[1]);
        db.deleteVideo(videoDetailMatch[1]);
        return jsonResponse(res, { success: true });
      }

      // 11. Trigger Analysis: POST /api/media-center/videos/:id/analyze
      const analyzeMatch = pathname.match(/^\/api\/media-center\/videos\/([a-zA-Z0-9_-]+)\/analyze$/);
      if (analyzeMatch && method === 'POST') {
        const videoId = analyzeMatch[1];
        const video = db.getVideoById(videoId);
        if (!video) return jsonResponse(res, { success: false, error: 'Video not found' }, 404);

        db.upsertVideo({ id: videoId, status: 'analyzing' });

        // Execute background features
        const storyboardPath = await mediaEngine.generateStoryboard(video);
        let silenceResult;
        try { silenceResult = await mediaEngine.detectSilenceResult(video); }
        catch { silenceResult = { status: 'error', reason: 'silence_detection_failed', intervals: null }; }
        const tempoResult = { status: 'unavailable', reason: 'tempo_detector_not_integrated', bpm: null, beats: null };
        if (silenceResult?.status === 'ok' && Array.isArray(silenceResult.intervals)) {
          db.upsertVideoAudio(videoId, { silence_intervals: silenceResult.intervals });
        }

        const shots = await mediaEngine.detectInitialShots(video);
        db.upsertShots(videoId, shots);

        const updated = db.getVideoById(videoId, true, true);
        return jsonResponse(res, {
          success: true,
          video: updated,
          storyboard_path: storyboardPath,
          audio_analysis: { silence: silenceResult, tempo: tempoResult }
        });
      }

      // 12. Video Storyboard Image: GET /api/media-center/videos/:id/storyboard
      const storyboardMatch = pathname.match(/^\/api\/media-center\/videos\/([a-zA-Z0-9_-]+)\/storyboard$/);
      if (storyboardMatch && method === 'POST') {
        const video = db.getVideoById(storyboardMatch[1]);
        if (!video) return jsonResponse(res, { success: false, error: 'Video not found' }, 404);
        const result = mediaEngine.regenerateStoryboard(video.id);
        if (!result) return jsonResponse(res, { success: false, error: '故事板重新生成不可用' }, 500);
        return jsonResponse(res, { success: true, storyboard_status: 'generating' });
      }
      if (storyboardMatch && method === 'GET') {
        const video = db.getVideoById(storyboardMatch[1]);
        if (!video || !video.storyboard_path || !fs.existsSync(video.storyboard_path)) {
          // Fallback or 404
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          return res.end('Storyboard not found');
        }
        return streamImageFile(res, video.storyboard_path);
      }

      // 12.2 Open the original media with the operating system's default player
      const openVideoMatch = pathname.match(/^\/api\/media-center\/videos\/([a-zA-Z0-9_-]+)\/open$/);
      if (openVideoMatch && method === 'POST') {
        if (typeof mediaEngine?.openInSystemPlayer !== 'function') return jsonResponse(res, { success:false, error:'系统播放器不可用' }, 503);
        const opened = mediaEngine.openInSystemPlayer(openVideoMatch[1]);
        return jsonResponse(res, opened ? { success:true } : { success:false, error:'源视频不可用或文件不存在' }, opened ? 200 : 404);
      }

      // 12.1 Browser-compatible preview (H.264) for codecs such as HEVC
      const previewMatch = pathname.match(/^\/api\/media-center\/videos\/([a-zA-Z0-9_-]+)\/preview$/);
      if (previewMatch && method === 'DELETE') {
        if (typeof mediaEngine?.clearPreviewCache !== 'function') return jsonResponse(res, { success:false, error:'预览缓存清理不可用' }, 503);
        const removed = mediaEngine.clearPreviewCache(previewMatch[1]);
        return jsonResponse(res, removed ? { success:true } : { success:false, error:'预览缓存不存在' }, removed ? 200 : 404);
      }
      if (previewMatch && (method === 'GET' || method === 'POST')) {
        if (typeof mediaEngine?.getPreviewInfo !== 'function') return jsonResponse(res, { success:false, error:'预览转码不可用' }, 503);
        const video = db.getVideoById(previewMatch[1]);
        if (!video) return jsonResponse(res, { success:false, error:'Video not found' }, 404);
        const info = method === 'POST' ? await mediaEngine.startPreview(video.id) : await mediaEngine.getPreviewInfo(video.id);
        return jsonResponse(res, { success:true, preview: info ? { required:info.required, status:info.status, codec:info.codec, video_profile:info.video_profile, pix_fmt:info.pix_fmt } : null });
      }

      // 13. Video Media Stream: GET /api/media-center/videos/:id/stream
      const streamMatch = pathname.match(/^\/api\/media-center\/videos\/([a-zA-Z0-9_-]+)\/stream$/);
      if (streamMatch && method === 'GET') {
        const video = db.getVideoById(streamMatch[1]);
        if (!video || !fs.existsSync(video.file_path)) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          return res.end('Video file not found');
        }
        const wantsPreview = parsedUrl.searchParams.get('preview') === '1';
        const previewPath = wantsPreview ? await mediaEngine.getPreviewPath(video.id) : null;
        if (wantsPreview && !previewPath) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          return res.end('Compatible preview is not ready');
        }
        return streamVideoFile(req, res, previewPath || video.file_path);
      }

      // 14. Keyframe image: GET /api/media-center/keyframes/:file
      const keyframeMatch = pathname.match(/^\/api\/media-center\/keyframes\/([a-zA-Z0-9_.-]+)$/);
      if (keyframeMatch && method === 'GET') {
        const keyframeFile = path.join(db.keyframesDir, keyframeMatch[1]);
        return streamImageFile(res, keyframeFile);
      }

    return false;
  };
}
