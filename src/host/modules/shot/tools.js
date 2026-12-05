import { SHOT_ANALYSIS_FIELDS } from '../../db/shot-analysis-store.js';
import { createToolKit } from '../../tools/kit.js';

/**
 * 分镜标注与 AI 分析工具。
 *
 * 工具定义与路由同属一个功能模块；注册动作由 tools/register-tools.js 统一完成。
 */
export function createShotTools(ctx) {
  const { db, shotSearchService, shotAnalysisService } = ctx;
  const kit = createToolKit();
  const { addTool } = kit;

  const shotFields = new Set(SHOT_ANALYSIS_FIELDS);
  const validId = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 200;
  const unavailable = () => ({ success: false, error: '片段深度分析服务不可用' });
  // Return the review data rather than prompt snapshots; long fields are explicitly marked.
  const summarizeRun = run => {
    const truncated = [];
    const clipObject = (value, label, fields) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
      const result = {};
      for (const key of fields) {
        if (!Object.hasOwn(value, key)) continue;
        const item = value[key];
        if (typeof item === 'string') {
          result[key] = item.slice(0, 1200);
          if (item.length > 1200) truncated.push(`${label}.${key}`);
        } else if (key === 'tags' && Array.isArray(item)) {
          result[key] = item.slice(0, 20).map(tag => typeof tag === 'string' ? tag.slice(0, 200) : tag);
          if (item.length > 20 || item.some(tag => typeof tag === 'string' && tag.length > 200)) truncated.push(`${label}.tags`);
        } else if (key === 'quality_score' && (item === null || typeof item === 'number')) result[key] = item;
      }
      return result;
    };
    const baseline = run.shot_snapshot || run.baseline;
    const result = {
      run_id: run.id, video_id: run.video_id, shot_id: run.shot_id,
      status: run.status, start_time: run.start_time, end_time: run.end_time,
      sample_times: Array.isArray(run.sample_times) ? run.sample_times.slice(0, 16) : [],
      storyboard_path: run.storyboard_path || null,
      candidate: clipObject(run.candidate, 'candidate', [...SHOT_ANALYSIS_FIELDS, 'uncertainty', 'editing_suggestions']),
      baseline: clipObject(baseline, 'baseline', SHOT_ANALYSIS_FIELDS),
      provider: run.provider || null, model: run.model || null, reasoning_effort: run.reasoning_effort || null,
      audit: run.audit ? {
        prompt_tokens: run.audit.prompt_tokens ?? null, completion_tokens: run.audit.completion_tokens ?? null,
        total_tokens: run.audit.total_tokens ?? null, latency_ms: run.audit.latency_ms ?? null
      } : null,
      error_code: run.error_code || null, error_message: typeof run.error_message === 'string' ? run.error_message.slice(0, 300) : null,
      applied_fields: Array.isArray(run.applied_fields) ? run.applied_fields.filter(field => shotFields.has(field)) : [],
      created_at: run.created_at || null, finished_at: run.finished_at || null, applied_at: run.applied_at || null
    };
    if (truncated.length) {
      result.truncated_fields = truncated;
      result.review_notice = '部分字段已截断；请在工作台查看完整结果及当前标注后，再请求用户明确授权应用。';
    }
    return result;
  };
  const failure = error => ({ success: false, error: typeof error?.message === 'string' ? error.message.slice(0, 300) : '片段分析操作失败' });

addTool({
    name: 'media_center_analyze_shot',
    description: '对已有片段按采样帧生成深度分析候选和审计记录，不应用或覆盖原标注；读取结果后再由用户决定是否应用。',
    parameters: {
      type: 'object',
      properties: {
        video_id: { type: 'string', minLength: 1, maxLength: 200, description: '所属视频 ID。' },
        shot_id: { type: 'string', minLength: 1, maxLength: 200, description: '所属视频中的片段 ID。' }
      },
      required: ['video_id', 'shot_id'], additionalProperties: false
    },
    async execute(args) {
      if (!validId(args?.video_id) || !validId(args?.shot_id)) return { success: false, error: '需要有效的 video_id 和 shot_id' };
      if (typeof shotAnalysisService?.analyze !== 'function') return unavailable();
      try { return { success: true, run: summarizeRun(await shotAnalysisService.analyze(args.video_id, args.shot_id)) }; }
      catch (error) { return failure(error); }
    }
  });

addTool({
    name: 'media_center_get_shot_analysis',
    description: '查看片段最近的深度分析候选、原标注快照和消耗；返回内容不含提示词，截断字段须在工作台查看完整值。',
    parameters: {
      type: 'object',
      properties: {
        video_id: { type: 'string', minLength: 1, maxLength: 200, description: '所属视频 ID。' },
        shot_id: { type: 'string', minLength: 1, maxLength: 200, description: '片段 ID。' },
        limit: { type: 'integer', minimum: 1, maximum: 5, description: '最近记录数量，默认 3，最多 5。' }
      },
      required: ['video_id', 'shot_id'], additionalProperties: false
    },
    async execute(args) {
      if (!validId(args?.video_id) || !validId(args?.shot_id)) return { success: false, error: '需要有效的 video_id 和 shot_id' };
      const limit = args.limit === undefined ? 3 : args.limit;
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 5) return { success: false, error: 'limit 必须为 1 到 5 的整数' };
      if (typeof shotAnalysisService?.store?.listRuns !== 'function') return unavailable();
      try {
        const runs = await shotAnalysisService.store.listRuns({ video_id: args.video_id, shot_id: args.shot_id, limit });
        return { success: true, runs: runs.slice(0, limit).map(summarizeRun), limit };
      } catch (error) { return failure(error); }
    }
  });

addTool({
    name: 'media_center_apply_shot_analysis',
    description: '将深度分析候选中的指定字段应用到原片段标注；必须先展示完整候选并获得用户对这些字段的明确授权。不会修改视频源文件。',
    parameters: {
      type: 'object',
      properties: {
        run_id: { type: 'string', minLength: 1, maxLength: 200, description: '候选分析记录 ID。' },
        fields: { type: 'array', minItems: 1, maxItems: SHOT_ANALYSIS_FIELDS.length, uniqueItems: true,
          items: { type: 'string', enum: SHOT_ANALYSIS_FIELDS }, description: '用户明确授权应用的字段。' },
        confirmed: { type: 'boolean', description: '只有用户在看到完整候选后明确授权应用所列字段，才可设为 true。' }
      },
      required: ['run_id', 'fields', 'confirmed'], additionalProperties: false
    },
    async execute(args) {
      if (args?.confirmed !== true) return { success: false, error: '必须先向用户展示完整候选并获得明确授权，confirmed 才能为 true' };
      if (!validId(args.run_id)) return { success: false, error: '需要有效的 run_id' };
      const fields = args.fields;
      if (!Array.isArray(fields) || !fields.length || fields.length > SHOT_ANALYSIS_FIELDS.length ||
          fields.some(field => !shotFields.has(field)) || new Set(fields).size !== fields.length) {
        return { success: false, error: 'fields 必须是非空、无重复的允许字段列表' };
      }
      if (typeof shotAnalysisService?.store?.applyFields !== 'function') return unavailable();
      try {
        const result = await shotAnalysisService.store.applyFields(args.run_id, fields);
        return { success: true, run: summarizeRun(result.run), applied_fields: result.applied_fields };
      } catch (error) { return failure(error); }
    }
  });

addTool({
    name: 'media_center_upsert_shots',
    description: '批量写入或更新视频的分镜解析数据。AI Agent 分析完关键帧或故事板后，调用此工具结构化写入景别、运镜、画面详细描述、主体物及可用度评分。',
    parameters: {
      type: 'object',
      properties: {
        video_id: {
          type: 'string',
          description: '所属视频 ID。'
        },
        shots: {
          type: 'array',
          description: '分镜列表。',
          items: {
            type: 'object',
            properties: {
              shot_index: { type: 'integer', description: '分镜序号（从 1 开始）。' },
              start_time: { type: 'number', description: '镜头开始时间（秒）。' },
              end_time: { type: 'number', description: '镜头结束时间（秒）。' },
              shot_type: { type: 'string', description: '景别：特写/大特写/中景/全景/远景/大远景。' },
              camera_movement: { type: 'string', description: '运镜：固定/推镜头/拉镜头/摇镜头/移镜头/升降/航拍跟随。' },
              subject: { type: 'string', description: '镜头主体人物、动作或核心物体。' },
              visual_description: { type: 'string', description: '镜头画面的详细视觉描述与发生的情节。' },
              composition: { type: 'string', description: '构图、光影及色彩氛围描述。' },
              tags: { type: 'array', items: { type: 'string' }, description: '该分镜的关键词标签。' },
              quality_score: { type: 'number', description: '素材质量与剪辑可用度评分（1.0 - 5.0）。' }
            },
            required: ['start_time', 'end_time', 'visual_description']
          }
        }
      },
      required: ['video_id', 'shots'],
      additionalProperties: false
    },
    async execute(args) {
      const video = db.getVideoById(args.video_id);
      if (!video) {
        return { success: false, error: `Video not found: ${args.video_id}` };
      }
      const savedIds = db.upsertShots(args.video_id, args.shots);
      return {
        success: true,
        message: `成功保存 ${savedIds.length} 个分镜镜头。`,
        video_id: args.video_id,
        saved_shot_ids: savedIds
      };
    }
  });

addTool({
    name: 'media_center_update_audio_info',
    description: '写入或更新视频的音频分析信息，包括语音转录文本与时间轴（Transcripts）、背景音乐情绪（bgm_mood）、BPM节拍及音效打点（SFX）。',
    parameters: {
      type: 'object',
      properties: {
        video_id: { type: 'string', description: '所属视频 ID。' },
        transcripts: {
          type: 'array',
          description: '语音转录字幕列表。',
          items: {
            type: 'object',
            properties: {
              start: { type: 'number', description: '字幕起始秒数。' },
              end: { type: 'number', description: '字幕结束秒数。' },
              text: { type: 'string', description: '说话内容。' },
              speaker: { type: 'string', description: '说话人标识（可选）。' }
            },
            required: ['start', 'end', 'text']
          }
        },
        bgm_type: { type: 'string', description: '配乐类型：纯人声/背景音乐/环境音。' },
        bgm_mood: { type: 'string', description: '音频情绪：欢快/紧张/抒情/震撼/悬疑/平静等。' },
        bpm: { type: 'number', description: '音乐节拍速度 BPM。' },
        sfx_cues: {
          type: 'array',
          description: '音效提示点。',
          items: {
            type: 'object',
            properties: {
              time: { type: 'number', description: '时间点（秒）。' },
              description: { type: 'string', description: '音效描述（如关门声、爆炸声、笑声）。' }
            },
            required: ['time', 'description']
          }
        }
      },
      required: ['video_id'],
      additionalProperties: false
    },
    async execute(args) {
      const video = db.getVideoById(args.video_id);
      if (!video) {
        return { success: false, error: `Video not found: ${args.video_id}` };
      }
      const audio = db.upsertVideoAudio(args.video_id, args);
      return { success: true, audio };
    }
  });

addTool({
    name: 'media_center_search_shots',
    description: '跨视频进行分镜语义检索。根据自然语言描述（如“日落时分的雪山特写”、“奔跑的儿童”），毫秒级召回最契合的镜头片段及其精准入出点。',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: '镜头画面语义描述或关键词。'
        },
        shot_type: {
          type: 'string',
          description: '可选的景别过滤：特写/中景/全景等。'
        },
        camera_movement: {
          type: 'string',
          description: '可选的运镜过滤：推镜头/拉镜头/固定/航拍等。'
        },
        min_duration: {
          type: 'number',
          description: '最短镜头时长（秒）。'
        },
        limit: {
          type: 'integer',
          description: '返回数量上限，默认 20。'
        }
      },
      required: ['query'],
      additionalProperties: false
    },
    async execute(args) {
      const results = shotSearchService.search(args.query, args);
      return {
        success: true,
        query: args.query,
        count: results.length,
        shots: results.map(s => ({
          shot_id: s.id,
          video_id: s.video_id,
          file_name: s.file_name,
          file_path: s.file_path,
          folder_path: s.folder_path,
          start_time: s.start_time,
          end_time: s.end_time,
          duration: s.duration,
          shot_type: s.shot_type,
          camera_movement: s.camera_movement,
          subject: s.subject,
          visual_description: s.visual_description,
          tags: s.tags,
          quality_score: s.quality_score,
          relevance_score: s.relevance_score
        }))
      };
    }
  });

  return kit.list();
}
