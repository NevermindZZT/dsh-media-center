import { createToolKit } from '../../tools/kit.js';

/**
 * 项目库：预览、组装、保存、修订与工程导出。
 *
 * 工具定义与路由同属一个功能模块；注册动作由 tools/register-tools.js 统一完成。
 */
export function createProjectTools(ctx) {
  const { projectExporter, editingWorkflow } = ctx;
  const kit = createToolKit({ editingWorkflow });
  const { addTool, editTool } = kit;

  const editSourceSchema={type:'object',properties:{id:{type:'string',minLength:1,maxLength:200,description:'素材库视频 ID（vid_…）或本地音乐库 ID（mus_…）；禁止 path 字段。'},duration_seconds:{type:'number',minimum:0.001}},required:['id','duration_seconds'],additionalProperties:false};
  const editClipSchema={type:'object',properties:{id:{type:'string',minLength:1,maxLength:200},source:editSourceSchema,source_in_seconds:{type:'number',minimum:0},source_out_seconds:{type:'number',exclusiveMinimum:0},timeline_start_frame:{type:'integer',minimum:0},timeline_end_frame:{type:'integer',minimum:1},rationale:{type:'string',maxLength:500},evidence:{type:'object',properties:{shot_id:{type:'string',minLength:1},shot_ids:{type:'array',minItems:1,maxItems:40,items:{type:'string',minLength:1}},purpose:{type:'string',maxLength:300},beat_relation:{type:'string',maxLength:300}},additionalProperties:false},rights:{type:'object',properties:{status:{type:'string',enum:['confirmed','restricted','unknown']},scope:{type:'string',maxLength:100},note:{type:'string',maxLength:2000}},required:['status'],additionalProperties:false}},required:['id','source','source_in_seconds','source_out_seconds','timeline_start_frame','timeline_end_frame'],additionalProperties:false};
  const musicClipSchema={...editClipSchema,required:[...editClipSchema.required,'rights']};
  const editProjectSchema={type:'object',description:'版本化非线性剪辑时间线。由当前 DSH 会话 Agent 根据用户需求设计创意与时序；插件仅校验素材/范围、规范化并预览/保存，不调用另一个 AI 代替 Agent。来源仅引用素材库 ID，不传本地路径。tracks.music 恰有一条音乐片段，必须填写授权状态声明；用户声明不等于版权核验。',properties:{schema_version:{type:'integer',const:1},title:{type:'string',minLength:1,maxLength:300},rationale:{type:'string',minLength:1,maxLength:10000},fps:{type:'object',properties:{num:{type:'integer',minimum:1},den:{type:'integer',minimum:1}},required:['num','den'],additionalProperties:false},canvas:{type:'object',properties:{width:{type:'integer',minimum:1},height:{type:'integer',minimum:1},aspect:{type:'string',enum:['16:9','9:16']}},required:['width','height','aspect'],additionalProperties:false},duration_frames:{type:'integer',minimum:1},tracks:{type:'object',properties:{video:{type:'array',minItems:1,maxItems:40,items:editClipSchema},music:{type:'array',minItems:1,maxItems:1,items:musicClipSchema}},required:['video','music'],additionalProperties:false},evidence:{type:'object',properties:{story_arc:{type:'array',maxItems:20,items:{type:'object',properties:{label:{type:'string',maxLength:200},rationale:{type:'string',maxLength:1000}},required:['label','rationale'],additionalProperties:false}},uncertainties:{type:'array',maxItems:30,items:{type:'string',maxLength:1000}},notice:{type:'string',maxLength:2000},beat_evidence:{type:'string',maxLength:2000}},additionalProperties:false}},required:['schema_version','title','rationale','fps','duration_frames','tracks'],additionalProperties:false};
  const musicId = {type:'string',description:'本地音乐库记录 ID（mus_…）。'};
  const pageFields = {limit:{type:'integer',minimum:1,maximum:100,description:'最多返回数量，默认 25。'},offset:{type:'integer',minimum:0,maximum:1000000,description:'分页偏移，默认 0。'}};

editTool('media_center_project_preview','预览并校验当前 DSH 会话 Agent 自行编排的结构化剪辑项目。插件不调用模型、不解码/复制/修改媒体；会做只读文件属性检查，并核验素材库 ID、分镜范围、轨道、音视频时长和项目帧边界。输入只含素材库 ID，禁止客户端绝对路径。音乐分析仅返回 BPM 估计与瞬态候选，不提供已确认拍点；不要把瞬态写成 beats 或声称准确卡点。预览不落库；将完整规范化项目与警告展示给用户，依据反馈留在 DSH 会话中继续迭代。',
    {project:editProjectSchema}, ['project'],
    args => editingWorkflow.previewProject(args.project));

editTool('media_center_project_compose','按有序分镜引用自动组装剪辑工程：自动查询分镜边界、计算帧时间线、消除视频轨空隙并截取音乐，返回可继续预览/保存的 preview。只负责机械组装，创意选镜仍由 Agent 决定。',
    {title:{type:'string',minLength:1,maxLength:300},rationale:{type:'string',minLength:1,maxLength:10000},shot_refs:{type:'array',minItems:1,maxItems:40,items:{type:'object',properties:{shot_id:{type:'string',minLength:1},source_in_seconds:{type:'number',minimum:0},source_out_seconds:{type:'number',exclusiveMinimum:0}},required:['shot_id'],additionalProperties:false}},music_id:{type:'string',description:'本地音乐库 ID（mus_…）。'},canvas:{type:'object',properties:{width:{type:'integer',minimum:1},height:{type:'integer',minimum:1},aspect:{type:'string',enum:['16:9','9:16']}},required:['width','height','aspect'],additionalProperties:false},fps:{type:'object',properties:{num:{type:'integer',minimum:1},den:{type:'integer',minimum:1}},required:['num','den'],additionalProperties:false}},
    ['title','rationale','shot_refs','music_id'],
    args => editingWorkflow.composeProject(args));

editTool('media_center_project_save','仅在用户已看到完整规范化预览并明确授权后保存该预览；只提交服务端预览 ID，客户端不能替换方案内容。confirmed=true 必须对应本轮用户明确确认。',
    {preview_id:{type:'string',description:'尚未过期的服务端剪辑方案预览 ID。'},confirmed:{type:'boolean',description:'仅当用户已查看完整预览并明确授权保存时为 true。'}}, ['preview_id','confirmed'],
    args => {
       if(args.confirmed!==true)return {success:false,error:'须先获得用户对完整预览的明确授权'};
       const result=editingWorkflow.commitPreview({previewId:args.preview_id,confirmed:true});
       const record=result?.record;
       return result?.success?{success:true,project:record?{id:record.id,title:record.title,revision:record.revision,created_at:record.created_at,updated_at:record.updated_at}:undefined,warnings:result.warnings||[]}:result;
     });

editTool('media_center_project_list','列出已保存的剪辑项目摘要，或按 project_id 读取完整项目。',
    {project_id:{type:'string',description:'项目 ID；省略时列出摘要。'},...pageFields}, [],
    args => args.project_id ? (()=>{const project=editingWorkflow.projects.get(args.project_id);return project ? {success:true,project} : {success:false,error:'剪辑项目不存在'};})() :
      ({success:true,projects:editingWorkflow.projects.list({limit:args.limit ?? 25,offset:args.offset ?? 0})}));

editTool('media_center_project_update','按项目 ID 和当前 revision 更新已保存的剪辑项目；会重新校验时间线与素材引用。',
    {project_id:{type:'string',description:'项目 ID（edit_...）。'},expected_revision:{type:'integer',minimum:1,description:'当前 revision，用于乐观锁。'},project:editProjectSchema}, ['project_id','expected_revision','project'],
    args => {
      if (!/^edit_[a-f0-9]{32}$/.test(args.project_id)) return {success:false,error:'项目 ID 无效'};
      return editingWorkflow.projects.save(args.project,{id:args.project_id,expectedRevision:args.expected_revision});
    });

addTool({
    name: 'media_center_project_export',
    description: '将已保存的剪辑项目导出为 FCPXML（剪映/Final Cut Pro）或 Premiere XML（xmeml）。只按项目 ID 读取素材库，不接受客户端路径；导出只写工程文件，不修改源媒体。',
    parameters: {
      type: 'object',
      properties: {
        project_id: { type: 'string', description: '项目 ID（edit_...）。' },
        format: { type: 'string', enum: ['fcpxml', 'premiere_xml', 'prproj'], description: 'fcpxml=Final Cut Pro / 剪映优先尝试；premiere_xml=Premiere Pro XML；prproj=原生 Premiere 工程（需本机 Python + py-premiere）。' },
        include_source_audio: { type: 'boolean', description: '是否保留视频片段原声，默认 true。' },
        destination_dir: { type: 'string', description: '本机绝对导出目录；省略时写入插件 cache/exports。' }
      },
      required: ['project_id', 'format'],
      additionalProperties: false
    },
    async execute(args) {
      if (!/^edit_[a-f0-9]{32}$/.test(args.project_id)) return { success:false, error:'项目 ID 无效' };
      const record = editingWorkflow.projects.get(args.project_id);
      if (!record) return { success:false, error:'剪辑项目不存在' };
      const options = { includeSourceAudio: args.include_source_audio !== false, destinationDir: args.destination_dir };
      const result = args.format === 'prproj'
        ? await projectExporter.exportPRProj(record.project, options)
        : projectExporter.exportProject(record.project, { ...options, format: args.format });
      return { success:true, message:`已生成工程文件：${result.file_name}`, export_result:result };
    }
  });

  return kit.list();
}
