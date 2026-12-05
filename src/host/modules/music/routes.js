import { jsonResponse, binaryResponse, parseJsonBody } from '../../core/http.js';
import { streamMusicFile } from '../../core/stream.js';

/**
 * 音乐库：目录、导入、DSP 分析、分析档案、流播放与 Jamendo 元数据检索。
 *
 * 每个功能模块只处理自己的路由；未命中时返回 false，由 api/router.js 交给下一个模块。
 */
export function createMusicRouter(ctx) {
  const { editingWorkflow } = ctx;

  return async function match({ req, res, parsedUrl, pathname, method }) {
        if (!pathname.startsWith('/api/media-center/music')) return false;
        if (!editingWorkflow) return jsonResponse(res, { success:false, error:'剪辑工作流不可用' }, 503);
        const base = '/api/media-center';
        const integer = (value, fallback, max) => {
          if (value == null || value === '') return fallback;
          if (!/^\d+$/.test(String(value))) throw new Error('invalid pagination');
          const number = Number(value);
          if (!Number.isSafeInteger(number) || number > max) throw new Error('invalid pagination');
          return number;
        };

          if (pathname === `${base}/music` && method === 'GET') {
            const result = editingWorkflow.listMusicCatalog({ query:parsedUrl.searchParams.get('query') || '',
              ...(parsedUrl.searchParams.has('license_status') ? {license_status:parsedUrl.searchParams.get('license_status')} : {}),
              ...(parsedUrl.searchParams.has('analysis_status') ? {analysis_status:parsedUrl.searchParams.get('analysis_status')} : {}),
              limit:integer(parsedUrl.searchParams.get('limit'),25,100), offset:integer(parsedUrl.searchParams.get('offset'),0,1000000) });
            return jsonResponse(res,{success:true,...result});
          }
          if (pathname === `${base}/music` && method === 'POST') {
            const body = await parseJsonBody(req);
            if (body.license_status === 'personal_confirmed' && body.license_confirmed !== true)
              return jsonResponse(res,{success:false,error:'个人使用许可须由用户明确确认'},400);
            const result = await editingWorkflow.catalog.importFile({file_path:body.file_path,title:body.title,artist:body.artist,
              source_name:body.source_name,source_url:body.source_url,license_status:body.license_status,
              license_note:body.license_note,license_confirmed:body.license_confirmed});
            return jsonResponse(res,{success:true,...result});
          }
          const musicAnalysisMatch=pathname.match(/^\/api\/media-center\/music\/(mus_[0-9a-f]{32})\/analysis(?:\/features)?$/);
          if(musicAnalysisMatch&&method==='GET'&&pathname.endsWith('/features')){
            try{
              const result=editingWorkflow.getMusicFeatures(musicAnalysisMatch[1],parsedUrl.searchParams.get('analysis_id'));
              if(!result)return jsonResponse(res,{success:false,error:'音乐特征数据不可用'},404);
              const payload=Buffer.concat([Buffer.from(result.data),Buffer.from(result.waveform)]);
              return binaryResponse(res,payload,'application/octet-stream',{
                'Cache-Control':'private, max-age=3600',
                'X-Feature-Fps':String(result.meta.fps),
                'X-Feature-Bands':String(result.meta.bands),
                'X-Feature-Columns':String(result.meta.columns),
                'X-Waveform-Buckets':String(result.meta.waveform_buckets)
              });
            }catch(error){
              return jsonResponse(res,{success:false,error:'无法读取音乐特征数据'},404);
            }
          }
          if(musicAnalysisMatch&&method==='GET'){
            const analysis=editingWorkflow.getMusicAnalysis(musicAnalysisMatch[1]);
            return jsonResponse(res,{success:true,analysis:analysis||null});
          }
          const musicStreamMatch = pathname.match(/^\/api\/media-center\/music\/(mus_[0-9a-f]{32})\/stream$/);
          if (musicStreamMatch && method === 'GET') {
            const item=editingWorkflow.catalog.get(musicStreamMatch[1]);
            if (!item) return jsonResponse(res,{success:false,error:'音乐记录不存在'},404);
            if(item.source_status!=='current')return jsonResponse(res,{success:false,error:'音乐源文件不可用或已变化'},409);
            return streamMusicFile(req,res,item.file_path);
          }
          const musicMatch = pathname.match(/^\/api\/media-center\/music\/(mus_[0-9a-f]{32})(?:\/(confirm-personal|analyze))?$/);
          if (musicMatch && method === 'DELETE' && !musicMatch[2]) {
            return jsonResponse(res,{success:true,removed:editingWorkflow.removeMusic(musicMatch[1])});
          }
          if (musicMatch && method === 'POST' && musicMatch[2] === 'confirm-personal') {
            const body=await parseJsonBody(req);
            if (body.confirmed !== true) return jsonResponse(res,{success:false,error:'须由用户明确确认个人分享使用权限'},400);
            return jsonResponse(res,{success:true,music:editingWorkflow.catalog.confirmPersonalUse(musicMatch[1],{confirmed:true,license_note:body.license_note})});
          }
          if (musicMatch && method === 'POST' && musicMatch[2] === 'analyze') {
            const body=await parseJsonBody(req);
            const analysis=await editingWorkflow.analyzeMusic(musicMatch[1],{durationSeconds:body.durationSeconds});
            return jsonResponse(res,{success:true,analysis});
          }
          if (pathname === `${base}/music/jamendo/search` && method === 'POST') {
            const body=await parseJsonBody(req);
            const clientId=body.clientId || process.env.JAMENDO_CLIENT_ID;
            if (typeof clientId !== 'string' || !clientId.trim()) return jsonResponse(res,{success:false,error:'请提供 Jamendo Client ID 或设置 JAMENDO_CLIENT_ID'},400);
            const result=await editingWorkflow.searchJamendo({clientId,query:body.query,limit:body.limit,offset:body.offset});
            // Guard against a malicious source echoing the one-time credential in metadata.
            const serialized = JSON.stringify(result);
            if (serialized.includes(clientId) || serialized.includes(JSON.stringify(clientId).slice(1,-1))) throw new Error('sensitive search response');
            return jsonResponse(res,{success:true,...result});
          }

    return false;
  };
}
