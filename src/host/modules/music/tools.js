import { MAX_MUSIC_ANALYSIS_SECONDS } from '../../music/music-analysis-v2.js';
import { createToolKit } from '../../tools/kit.js';

/**
 * 音乐库：目录、导入、DSP 分析、档案读取与 Jamendo 元数据检索。
 *
 * 工具定义与路由同属一个功能模块；注册动作由 tools/register-tools.js 统一完成。
 */
export function createMusicTools(ctx) {
  const { editingWorkflow } = ctx;
  const kit = createToolKit({ editingWorkflow });
  const { addTool, editTool } = kit;

  const musicId = {type:'string',description:'本地音乐库记录 ID（mus_…）。'};
  const pageFields = {limit:{type:'integer',minimum:1,maximum:100,description:'最多返回数量，默认 25。'},offset:{type:'integer',minimum:0,maximum:1000000,description:'分页偏移，默认 0。'}};

editTool('media_center_music_list','列出本地音乐资产，可按标题、作者、文件名和分析状态筛选；返回最新 BPM、段落和切点摘要，授权状态是用户声明而非版权验证。',
    {query:{type:'string',description:'按标题、艺术家或文件名搜索。'},license_status:{type:'string',enum:['unknown','personal_confirmed']},analysis_status:{type:'string',description:'按分析状态筛选，例如 not_analyzed、ok、low_confidence、stale。'},...pageFields}, [],
    args => ({success:true,...editingWorkflow.listMusicCatalog(args)}));

editTool('media_center_music_import','导入本地音乐引用，不复制、修改或删除源文件。',
    {file_path:{type:'string',description:'用户明确指定的本地音频绝对路径。'},title:{type:'string'},artist:{type:'string'},source_name:{type:'string'},source_url:{type:'string'},license_note:{type:'string'}}, ['file_path'],
    async args => ({success:true,...await editingWorkflow.catalog.importFile({file_path:args.file_path,title:args.title,artist:args.artist,source_name:args.source_name,source_url:args.source_url,license_note:args.license_note,license_status:'unknown'})}));

editTool('media_center_music_remove','从音乐库移出记录，不删除或更改源文件。', {music_id:musicId}, ['music_id'],
    args => ({success:true,removed:editingWorkflow.removeMusic(args.music_id)}));

editTool('media_center_music_confirm_personal','记录用户对个人分享用途的许可声明，不验证版权。',
    {music_id:musicId,license_note:{type:'string',description:'用户提供的授权说明。'},confirmed:{type:'boolean',description:'仅在用户明确确认此音乐可用于个人分享时设为 true。'}}, ['music_id','confirmed'],
    args => args.confirmed !== true ? {success:false,error:'须先由用户明确确认个人分享使用权限'} :
      ({success:true,music:editingWorkflow.catalog.confirmPersonalUse(args.music_id,{confirmed:true,license_note:args.license_note})}));

editTool('media_center_music_analyze','对本地音乐做只读 DSP 分析，返回 BPM/半速倍速候选、1/4 拍网格、小节强拍、段落结构和切点候选；不使用图像模型，不修改源音频。',
    {music_id:musicId,duration_seconds:{type:'number',minimum:0.1,maximum:MAX_MUSIC_ANALYSIS_SECONDS,description:'分析时长（秒，最多10分钟/600秒）；省略时使用完整音频时长。'}}, ['music_id'],
    async args => ({success:true,analysis:await editingWorkflow.analyzeMusic(args.music_id,{durationSeconds:args.duration_seconds})}));

editTool('media_center_music_analysis_detail','读取版本化音乐分析档案，返回 BPM、拍点网格、强拍、段落和切点候选；可限制返回数量。',
    {music_id:musicId,limit:{type:'integer',minimum:1,maximum:2000,description:'拍点/切点/段落每类最多返回数量，默认 200。'}}, ['music_id'],
    args=>{
      const analysis=editingWorkflow.getMusicAnalysis(args.music_id);
      if(!analysis)return {success:false,error:'该音乐尚未分析'};
      const limit=args.limit??200;
      const topCuts=[...analysis.cut_candidates].sort((a,b)=>b.score-a.score).slice(0,limit).sort((a,b)=>a.time-b.time);
      return {success:true,analysis:{...analysis,
        sections:analysis.sections.slice(0,Math.min(limit,8)),
        cut_candidates:topCuts,
        beats:{...analysis.beats,times:analysis.beats.times.slice(0,limit),quarter_times:analysis.beats.quarter_times.slice(0,limit)}}};
    });

editTool('media_center_music_jamendo_search','搜索 Jamendo 曲目元数据；结果不代表已获授权，不能直接导入。使用主机环境变量 JAMENDO_CLIENT_ID。',
    {query:{type:'string',description:'曲目、作者或风格关键词。'},limit:{type:'integer',minimum:1,maximum:20},offset:{type:'integer',minimum:0,maximum:1000}}, ['query'],
    async (args,context) => {
      const clientId=process.env.JAMENDO_CLIENT_ID;
      if (!clientId) return {success:false,error:'主机未设置 JAMENDO_CLIENT_ID；可在工作台单次提供'};
      const result=await editingWorkflow.searchJamendo({clientId,query:args.query,limit:args.limit,offset:args.offset,signal:context?.signal});
      const serialized=JSON.stringify(result);
      if (serialized.includes(clientId) || serialized.includes(JSON.stringify(clientId).slice(1,-1))) return editingFailure();
      return {success:true,...result};
    });

  return kit.list();
}
