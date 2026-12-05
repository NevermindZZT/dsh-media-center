import { jsonResponse, parseJsonBody } from '../../core/http.js';

/**
 * 项目库：预览、提交、查询、更新与工程导出。
 *
 * 每个功能模块只处理自己的路由；未命中时返回 false，由 api/router.js 交给下一个模块。
 */
export function createProjectRouter(ctx) {
  const { db, projectExporter, editingWorkflow } = ctx;

  return async function match({ req, res, parsedUrl, pathname, method }) {
        if (!pathname.startsWith('/api/media-center/projects')) return false;
        if (!editingWorkflow) return jsonResponse(res, { success:false, error:'剪辑工作流不可用' }, 503);
        const base = '/api/media-center';
        const integer = (value, fallback, max) => {
          if (value == null || value === '') return fallback;
          if (!/^\d+$/.test(String(value))) throw new Error('invalid pagination');
          const number = Number(value);
          if (!Number.isSafeInteger(number) || number > max) throw new Error('invalid pagination');
          return number;
        };

          if (pathname === `${base}/projects/preview` && method === 'POST') {
            const body=await parseJsonBody(req);
            const result=editingWorkflow.previewProject(body.project);
            return jsonResponse(res,{success:true,...result});
          }
          if (pathname === `${base}/projects/commit` && method === 'POST') {
            const body=await parseJsonBody(req);
            if (body.confirmed !== true) return jsonResponse(res,{success:false,error:'必须由用户在 DSH 会话中明确确认项目保存'},400);
            if (typeof body.preview_id !== 'string' || !/^preview_[a-f0-9]{32}$/.test(body.preview_id)) return jsonResponse(res,{success:false,error:'预览标识无效'},400);
            const result=editingWorkflow.commitPreview({previewId:body.preview_id,confirmed:true});
            return jsonResponse(res,result,result.success?200:400);
          }
          if (pathname === `${base}/projects` && method === 'GET') {
            const projects=editingWorkflow.projects.list({limit:integer(parsedUrl.searchParams.get('limit'),30,100),offset:integer(parsedUrl.searchParams.get('offset'),0,1000000)});
            return jsonResponse(res,{success:true,projects});
          }
          const projectMatch=pathname.match(/^\/api\/media-center\/projects\/(edit_[0-9a-f]{32})$/);
          if (projectMatch && method === 'GET') {
            const project=editingWorkflow.projects.get(projectMatch[1]);
            if (!project) return jsonResponse(res,{success:false,error:'剪辑项目不存在'},404);
            const videoSources={}; const musicSources={};
            for (const clip of project.project?.tracks?.video || []) {
              const id=clip.source?.id;
              if (!id || videoSources[id]) continue;
              const video=db.getVideoById(id);
              if (video) videoSources[id]={id,file_name:video.file_name,width:video.width,height:video.height,duration:video.duration,storyboard_status:video.storyboard_status};
            }
            for (const clip of project.project?.tracks?.music || []) {
              const id=clip.source?.id;
              if (!id || musicSources[id]) continue;
              const music=db.db.prepare('SELECT id,title,file_name,duration FROM local_music_catalog WHERE id = ?').get(id);
              if (music) musicSources[id]=music;
            }
            return jsonResponse(res,{success:true,project:{...project,sources:{videos:videoSources,music:musicSources}}});
          }
          if (projectMatch && method === 'PUT') {
            const body=await parseJsonBody(req);
            if (!Number.isSafeInteger(body.expected_revision) || body.expected_revision < 1) return jsonResponse(res,{success:false,error:'expected_revision 无效'},400);
            const result=editingWorkflow.projects.save(body.project,{id:projectMatch[1],expectedRevision:body.expected_revision});
            return jsonResponse(res,result,result.success?200:409);
          }
          if (projectMatch && method === 'DELETE') {
            const removed=editingWorkflow.projects.delete(projectMatch[1]);
            return removed ? jsonResponse(res,{success:true}) : jsonResponse(res,{success:false,error:'剪辑项目不存在'},404);
          }
          const projectExportMatch=pathname.match(/^\/api\/media-center\/projects\/(edit_[0-9a-f]{32})\/export$/);
          if (projectExportMatch && method === 'POST') {
            const body=await parseJsonBody(req);
            const project=editingWorkflow.projects.get(projectExportMatch[1]);
            if (!project) return jsonResponse(res,{success:false,error:'剪辑项目不存在'},404);
            if (!projectExporter?.exportProject) return jsonResponse(res,{success:false,error:'工程导出不可用'},503);
            const format=body.format || 'fcpxml';
            const options={ includeSourceAudio:body.include_source_audio !== false, destinationDir:body.destination_dir };
            const result = format === 'prproj'
              ? await projectExporter.exportPRProj(project.project, options)
              : projectExporter.exportProject(project.project,{...options, format});
            return jsonResponse(res,{success:true,export_result:result});
          }

    return false;
  };
}
