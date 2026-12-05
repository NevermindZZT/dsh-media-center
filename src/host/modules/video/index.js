import { createVideoRouter } from './routes.js';
import { createVideoTools } from './tools.js';

/** 视频库：目录树、导入作业、视频 CRUD、故事板与预览流。 */
export function createVideoModule(ctx) {
  return {
    id: 'video',
    router: createVideoRouter(ctx),
    tools: createVideoTools(ctx)
  };
}
