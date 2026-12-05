import { createToolKit } from '../../tools/kit.js';

/**
 * 运行时配置：FFmpeg/FFprobe 路径。
 *
 * 工具定义与路由同属一个功能模块；注册动作由 tools/register-tools.js 统一完成。
 */
export function createSystemTools(ctx) {
  const { db, mediaEngine } = ctx;
  const kit = createToolKit();
  const { addTool } = kit;



addTool({
    name: 'media_center_configure_ffmpeg',
    description: '设置或查看 FFmpeg 和 FFprobe 的可执行文件绝对路径。在系统未全局配置环境变量时，可通过此工具手动指定路径。',
    parameters: {
      type: 'object',
      properties: {
        ffmpeg_path: {
          type: 'string',
          description: 'ffmpeg.exe 的绝对路径（可选）。'
        },
        ffprobe_path: {
          type: 'string',
          description: 'ffprobe.exe 的绝对路径（可选）。'
        }
      },
      additionalProperties: false
    },
    async execute(args) {
      if (args.ffmpeg_path) {
        db.setSetting('ffmpeg_path', args.ffmpeg_path);
      }
      if (args.ffprobe_path) {
        db.setSetting('ffprobe_path', args.ffprobe_path);
      }
      const bins = await mediaEngine.getBinaries();
      return { success: true, binaries: bins };
    }
  });

  return kit.list();
}
