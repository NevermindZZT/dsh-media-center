import { AnalysisQueue } from './src/host/ai/analysis-queue.js';
import { ShotAnalysisService } from './src/host/ai/shot-analysis-service.js';
import { VideoAiAnalyzer } from './src/host/ai/video-analyzer.js';
import { createMediaCenterApiHandler } from './src/host/api/router.js';
import { VideoDatabase } from './src/host/db/database.js';
import { resolveMediaCenterDataDir } from './src/host/db/data-dir.js';
import { EditingWorkflow } from './src/host/edit/editing-workflow.js';
import { ProjectExporter } from './src/host/export/project-exporter.js';
import { MediaEngine } from './src/host/media/engine.js';
import { createFeatureModules } from './src/host/modules/registry.js';
import { ShotSearchService } from './src/host/search/shot-search.js';
import { registerMediaCenterTools } from './src/host/tools/register-tools.js';

export const inject = ['tools', 'webServer', 'llm', 'attachments'];

export function apply(ctx, config) {
  const workspaceRoot = process.cwd();
  // 数据跟着 DSH_HOME 走，而不是跟着启动 DSH 时的进程工作目录走：
  // 终端直接启动与 GUI 启动器（cwd 可能不同）必须看到同一份媒体库。
  const dataDir = config?.dataDir || resolveMediaCenterDataDir();
  const legacyDirs = Array.isArray(config?.legacyDirs) ? config.legacyDirs : undefined;
  const db = new VideoDatabase({ workspaceRoot, dataDir, legacyDirs });
  const mediaEngine = new MediaEngine(db);
  const projectExporter = new ProjectExporter(db);
  const shotSearchService = new ShotSearchService(db);
  const videoAiAnalyzer = new VideoAiAnalyzer(db, mediaEngine, { llm: ctx.llm, attachments: ctx.attachments });
  const shotAnalysisService = new ShotAnalysisService(db, mediaEngine, videoAiAnalyzer);
  const editingWorkflow = new EditingWorkflow(db, mediaEngine, videoAiAnalyzer);

  // 分析并发队列由 modules/registry.js 统一装配并注入，插件入口只提供实例。
  const analysisQueue = new AnalysisQueue(db);

  const modules = createFeatureModules({
    db,
    mediaEngine,
    projectExporter,
    shotSearchService,
    videoAiAnalyzer,
    shotAnalysisService,
    editingWorkflow,
    analysisQueue
  });

  ctx.effect(() => {
    // 1. Register Host Web API Route
    let disposeRoute = () => {};
    if (ctx.webServer && typeof ctx.webServer.register === 'function') {
      const handler = createMediaCenterApiHandler({ modules });
      disposeRoute = ctx.webServer.register({
        kind: 'prefix',
        path: '/api/media-center',
        handler
      });
    }

    // 2. Register Agent Tools
    const disposeTools = registerMediaCenterTools(ctx, { modules });

    return () => {
      try { disposeRoute(); } catch {}
      try { disposeTools(); } catch {}
      try { db.db?.close(); } catch {}
    };
  });
}
