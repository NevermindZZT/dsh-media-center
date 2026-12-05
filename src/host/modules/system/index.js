import { AI_SETTINGS_MESSAGES, describeErrorResponse } from '../../core/errors.js';
import { createSystemRouter } from './routes.js';
import { createSystemTools } from './tools.js';

/** 运行时配置类接口：状态、设置、缓存、文件系统浏览、AI 与提示词设置。 */
export function createSystemModule(ctx) {
  return {
    id: 'system',
    router: createSystemRouter(ctx),
    tools: createSystemTools(ctx),
    describeError(error) {
      return describeErrorResponse(error, {
        messages: AI_SETTINGS_MESSAGES,
        fallback: '设置操作失败，请检查输入',
        status: 400
      });
    }
  };
}
