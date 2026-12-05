import {
  MUSIC_MESSAGES,
  PROJECT_MESSAGES,
  PROJECT_PREFIXES,
  describeErrorResponse
} from '../../core/errors.js';
import { createProjectRouter } from './routes.js';
import { createProjectTools } from './tools.js';

/** 项目库：预览、提交、修订与工程导出。项目会引用音乐，因此共用音乐文案白名单。 */
export function createProjectModule(ctx) {
  return {
    id: 'project',
    router: createProjectRouter(ctx),
    tools: createProjectTools(ctx),
    describeError(error) {
      if (error?.name === 'ProjectValidationError' || Array.isArray(error?.errors)) {
        return {
          status: 400,
          body: {
            success: false,
            error: {
              code: error.code || 'PROJECT_VALIDATION_FAILED',
              message: error.message || '剪辑项目校验失败',
              errors: error.errors || [],
              warnings: error.warnings || []
            }
          }
        };
      }
      return describeErrorResponse(error, {
        messages: [...PROJECT_MESSAGES, ...MUSIC_MESSAGES],
        prefixes: PROJECT_PREFIXES,
        fallback: '剪辑项目操作失败，请检查输入、来源状态和授权',
        status: 400
      });
    }
  };
}
