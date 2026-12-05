import { createToolKit } from '../../tools/kit.js';

/**
 * 视频库：目录、导入、检索、视频详情、音频信息与默认播放器。
 *
 * 工具定义与路由同属一个功能模块；注册动作由 tools/register-tools.js 统一完成。
 */
export function createVideoTools(ctx) {
  const { db, mediaEngine } = ctx;
  const kit = createToolKit();
  const { addTool } = kit;



addTool({
    name: 'media_center_list_folders',
    description: '列出视频资产库的文件夹目录树（至少包含两级层级，如“项目名称/场景分类”），并返回各个目录下的视频总数及已分析视频数量。',
    parameters: {
      type: 'object',
      properties: {
        parent_id: {
          type: 'string',
          description: '可选的父目录 ID。留空则返回从顶级根目录开始的完整多级树。'
        }
      },
      additionalProperties: false
    },
    async execute() {
      const tree = db.getFolderTree();
      return { success: true, folder_tree: tree };
    }
  });

addTool({
    name: 'media_center_scan_directory',
    description: '扫描用户明确指定的目录并导入其中视频，按物理子目录镜像分类；可归入指定素材父分类。源媒体只读引用。会跳过已入库文件；imported_count 仅为本次新增行数，duplicates_count 是被跳过的已存在引用，不代表失败。此工具会等待本次导入和故事板队列完成。',
    parameters: {
      type: 'object',
      properties: {
        directory_path: {type:'string',description:'用户明确指定、需要递归导入的文件夹绝对路径。'},
        folder_id: {type:'string',description:'可选的素材库父分类 ID；扫描目录会作为其子分类导入。'}
      },
      required: ['directory_path'],
      additionalProperties: false
    },
    async execute(args) {
      try {
        const result = await mediaEngine.scanAndImportDirectory(args.directory_path,args.folder_id||null);
        return { success: true, ...result };
      } catch (e) {
        return { success: false, error: e.message };
      }
    }
  });

addTool({
    name: 'media_center_import_subfolders',
    description: '将用户明确选择的多个直接子文件夹作为指定素材分类的子分类导入，并递归导入其中视频；源视频只读引用，不复制、修改或删除。重复引用会被跳过，不计为失败；此工具会等待导入和故事板处理完成。',
    parameters: {type:'object',properties:{
      parent_directory_path:{type:'string',description:'用户正在浏览的父文件夹绝对路径。'},
      directory_paths:{type:'array',items:{type:'string'},minItems:1,maxItems:50,description:'用户明确选择的直接子文件夹绝对路径列表。'},
      parent_folder_id:{type:'string',description:'可选的当前素材库父分类 ID。'}
    },required:['parent_directory_path','directory_paths'],additionalProperties:false},
    async execute(args){
      try{return {success:true,...await mediaEngine.scanAndImportDirectories(args.directory_paths,args.parent_directory_path,args.parent_folder_id||null)};}
      catch(e){return {success:false,error:e.message};}
    }
  });

addTool({
    name: 'media_center_import_files',
    description: '直接导入一个或多个指定的本地视频文件到指定分类目录中。提取视频参数并生成故事板大图；已存在引用会跳过并计入 duplicates_count（非失败）。此工具会等待导入和故事板处理完成。',
    parameters: {
      type: 'object',
      properties: {
        file_paths: {
          type: 'array',
          items: { type: 'string' },
          description: '要导入的视频文件绝对物理路径列表。'
        },
        folder_id: {
          type: 'string',
          description: '可选的归属分类目录 ID。'
        }
      },
      required: ['file_paths'],
      additionalProperties: false
    },
    async execute(args) {
      try {
        const result = await mediaEngine.importFiles(args.file_paths, args.folder_id || null);
        return { success: true, ...result };
      } catch (e) {
        return { success: false, error: e.message };
      }
    }
  });

addTool({
    name: 'media_center_search_videos',
    description: '多条件检索视频素材库。支持按目录层级、分析状态、文件名/描述关键词或标签过滤，返回紧凑的视频列表。',
    parameters: {
      type: 'object',
      properties: {
        folder_id: {
          type: 'string',
          description: '可选的目录 ID，过滤该目录或其子目录下的视频。'
        },
        status: {
          type: 'string',
          enum: ['imported', 'analyzing', 'analyzed', 'error'],
          description: '可选的状态过滤：imported=已导入待分析，analyzed=已完成分镜分析。'
        },
        query: {
          type: 'string',
          description: '可选的文件名、摘要或用户备注模糊匹配关键词。'
        },
        tag: {
          type: 'string',
          description: '可选的标签精准过滤。'
        },
        limit: {
          type: 'integer',
          description: '返回数量上限，默认 20。'
        },
        sort_by: {
          type: 'string',
          enum: ['captured_at', 'created_at', 'file_name', 'duration'],
          description: '可选的排序字段：captured_at=拍摄时间，created_at=导入时间，file_name=文件名，duration=视频时长。'
        },
        sort_dir: {
          type: 'string',
          enum: ['asc', 'desc'],
          description: '可选的排序方向：asc=升序，desc=降序。'
        }
      },
      additionalProperties: false
    },
    async execute(args) {
      const videos = db.queryVideos(args);
      return {
        success: true,
        total: videos.length,
        videos: videos.map(v => ({
          id: v.id,
          file_name: v.file_name,
          file_path: v.file_path,
          folder_name: v.folder_name,
          folder_path: v.folder_path,
          duration: v.duration,
          resolution: `${v.width}x${v.height}`,
          fps: v.fps,
          codec: v.codec,
          status: v.status,
          tags: v.tags,
          summary: v.summary,
          captured_at: v.captured_at,
          storyboard_path: v.storyboard_path
        }))
      };
    }
  });

addTool({
    name: 'media_center_get_video',
    description: '获取视频源路径、基础参数及可选的分镜和音频信息。历史 BPM/节拍值来源未确认，不能视为实测。',
    parameters: {
      type: 'object',
      properties: {
        video_id: {
          type: 'string',
          description: '视频唯一 ID。'
        },
        include_shots: {
          type: 'boolean',
          description: '是否包含分镜解析列表，默认为 true。'
        },
        include_audio: {
          type: 'boolean',
          description: '是否包含音频与提示信息（转录文本、静音区间、节奏卡点），默认为 true。'
        }
      },
      required: ['video_id'],
      additionalProperties: false
    },
    async execute(args) {
      const includeShots = args.include_shots !== false;
      const includeAudio = args.include_audio !== false;
      const video = db.getVideoById(args.video_id, includeShots, includeAudio);
      if (!video) {
        return { success: false, error: `Video not found: ${args.video_id}` };
      }
      return { success: true, video, ...(includeAudio ? { audio_tempo_notice: '历史 BPM 和节拍来源未确认，不应视为实测；自动 BPM 检测当前不可用。' } : {}) };
    }
  });

addTool({
    name: 'media_center_trigger_analysis',
    description: '提取视频故事板、初始分镜与静音区间。节拍和 BPM 检测目前不可用；旧值来源未确认，不应视为实测结果。',
    parameters: {
      type: 'object',
      properties: {
        video_id: {
          type: 'string',
          description: '要触发分析的视频 ID。'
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

      db.upsertVideo({ id: video.id, status: 'analyzing' });

      try {
        // 1. Storyboard
        const storyboardPath = await mediaEngine.generateStoryboard(video);

        // Silence can be empty on success; failures remain distinct and do not write.
        let silenceResult;
        try { silenceResult = await mediaEngine.detectSilenceResult(video); }
        catch { silenceResult = { status: 'error', reason: 'silence_detection_failed', intervals: null }; }
        const tempoResult = { status: 'unavailable', reason: 'tempo_detector_not_integrated', bpm: null, beats: null };
        if (silenceResult?.status === 'ok' && Array.isArray(silenceResult.intervals)) {
          db.upsertVideoAudio(video.id, { silence_intervals: silenceResult.intervals });
        }

        // 4. Initial shots & keyframes
        const shots = await mediaEngine.detectInitialShots(video);
        db.upsertShots(video.id, shots);

        const updated = db.getVideoById(video.id, true, true);

        return {
          success: true,
          message: '底层音视频特征抽取完成。请基于返回的故事板大图及分镜关键帧进行多模态审美与内容理解，然后调用 media_center_upsert_shots 完善分镜信息。',
          video_id: video.id,
          storyboard_image_path: storyboardPath,
          shots_count: shots.length,
          silence_intervals_count: silenceResult?.status === 'ok' && Array.isArray(silenceResult.intervals) ? silenceResult.intervals.length : null,
          estimated_bpm: null,
          audio_analysis: { silence: silenceResult, tempo: tempoResult },
          shots: updated.shots
        };
      } catch (e) {
        db.upsertVideo({ id: video.id, status: 'error' });
        return { success: false, error: e.message };
      }
    }
  });

addTool({
    name: 'media_center_update_video',
    description: '更新视频的整体元数据，包括全片摘要（summary）、业务标签（tags）以及人工备注（user_notes）。',
    parameters: {
      type: 'object',
      properties: {
        video_id: { type: 'string', description: '视频 ID。' },
        summary: { type: 'string', description: '视频全局画面与情节摘要。' },
        tags: { type: 'array', items: { type: 'string' }, description: '全局标签列表。' },
        user_notes: { type: 'string', description: '备忘与剪辑提示。' },
        status: { type: 'string', enum: ['imported', 'analyzing', 'analyzed', 'error'] }
      },
      required: ['video_id'],
      additionalProperties: false
    },
    async execute(args) {
      const updated = db.upsertVideo({
        id: args.video_id,
        summary: args.summary,
        tags: args.tags,
        user_notes: args.user_notes,
        status: args.status
      });
      return { success: true, video: updated };
    }
  });

  return kit.list();
}
