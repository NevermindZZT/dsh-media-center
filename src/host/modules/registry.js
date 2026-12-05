import { AnalysisQueue } from '../ai/analysis-queue.js';
import { createMusicModule } from './music/index.js';
import { createProjectModule } from './project/index.js';
import { createShotModule } from './shot/index.js';
import { createSystemModule } from './system/index.js';
import { createVideoModule } from './video/index.js';

/**
 * 功能模块清单。
 *
 * 顺序即匹配优先级：先系统级精确路径，再视频 / 分镜（同属 /videos 前缀），
 * 最后音乐与项目。新增素材类型（例如图片库）只需在这里追加一个模块。
 *
 * 分析并发队列属于运行时服务而非 HTTP 层，这里补一个默认实例，
 * 使模块无论从插件入口还是测试装配都拿到同一个队列。
 */
export function createFeatureModules(ctx) {
  const analysisQueue = ctx.analysisQueue || new AnalysisQueue(ctx.db);
  const services = { ...ctx, analysisQueue };

  if (services.shotAnalysisService?.store) {
    services.shotAnalysisService.store.isVideoBusy = id => analysisQueue.active.has(id);
  }

  return [
    createSystemModule(services),
    createVideoModule(services),
    createShotModule(services),
    createMusicModule(services),
    createProjectModule(services)
  ];
}
