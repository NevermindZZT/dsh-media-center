import { MUSIC_MESSAGES, describeErrorResponse } from '../../core/errors.js';
import { createMusicRouter } from './routes.js';
import { createMusicTools } from './tools.js';

/** 音乐库：本地引用、DSP 分析、分析档案与 Jamendo 元数据检索。 */
export function createMusicModule(ctx) {
  return {
    id: 'music',
    router: createMusicRouter(ctx),
    tools: createMusicTools(ctx),
    describeError(error) {
      return describeErrorResponse(error, {
        messages: MUSIC_MESSAGES,
        fallback: '音乐资产操作失败，请检查输入、来源状态和授权',
        status: 400
      });
    }
  };
}
