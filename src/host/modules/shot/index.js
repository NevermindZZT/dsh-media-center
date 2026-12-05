import { createShotRouter } from './routes.js';
import { createShotTools } from './tools.js';

/** 分镜标注与 AI 分析：候选生成、应用、精读、检索。 */
export function createShotModule(ctx) {
  return {
    id: 'shot',
    router: createShotRouter(ctx),
    tools: createShotTools(ctx)
  };
}
