import path from 'node:path';
import { AnalysisQueue } from '../ai/analysis-queue.js';
import { ImageAiCuller } from './image/ai.js';
import { ImageService } from './image/service.js';
import { ImageStore } from './image/store.js';
import { createImageModule } from './image/index.js';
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

  // 图片库需要真实数据库与缓存目录；测试里传入空对象时保持不可用而不抛错。
  if (services.db?.db && !services.imageService) {
    const imageStore = new ImageStore(services.db);
    const imageCache = path.join(services.db.cacheDir || services.db.dbDir || '.', 'images');
    services.imageService = new ImageService({
      db: services.db,
      mediaEngine: services.mediaEngine,
      store: imageStore,
      cacheDir: imageCache
    });
    if (services.videoAiAnalyzer) {
      services.imageAi = new ImageAiCuller({
        service: services.imageService,
        store: imageStore,
        videoAiAnalyzer: services.videoAiAnalyzer,
        mediaEngine: services.mediaEngine,
        cacheDir: imageCache
      });
    }
  }

  return [
    createSystemModule(services),
    createVideoModule(services),
    createShotModule(services),
    createMusicModule(services),
    createProjectModule(services),
    createImageModule(services)
  ];
}
