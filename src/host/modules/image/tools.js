import { createToolKit } from '../../tools/kit.js';

/**
 * 图片库 Agent 工具。删除工具默认拒绝代理自动调用：必须由用户明确要求并原样传入确认文本。
 */
export function createImageTools(ctx) {
  const { imageService, imageAi } = ctx;
  const kit = createToolKit({});
  const { addTool } = kit;

  addTool({
    name: 'media_center_image_list',
    description: '列出本地图片库（按堆叠与 RAW/JPEG 组合并为卡片）。可按分类、标记、文件名筛选。',
    parameters: {
      type: 'object',
      properties: {
        folder_id: { type: 'string', description: '素材分类 ID；省略则查询全部。' },
        query: { type: 'string', description: '按文件名搜索。' },
        rating: { type: 'string', enum: ['unrated', 'good', 'normal', 'rejected'] },
        limit: { type: 'integer', minimum: 1, maximum: 200 },
        offset: { type: 'integer', minimum: 0 }
      },
      additionalProperties: false
    },
    async execute(args) {
      if (!imageService) return { success: false, error: '图片库不可用' };
      return { success: true, ...imageService.list(args || {}) };
    }
  });

  addTool({
    name: 'media_center_image_rate',
    description: '给图片打标记（好片 / 普通 / 废片）。只改数据库标记，不动源文件。',
    parameters: {
      type: 'object',
      properties: {
        image_ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 1000 },
        rating: { type: 'string', enum: ['unrated', 'good', 'normal', 'rejected'] }
      },
      required: ['image_ids', 'rating'],
      additionalProperties: false
    },
    async execute(args) {
      if (!imageService) return { success: false, error: '图片库不可用' };
      return { success: true, ...imageService.rate({ ids: args.image_ids, rating: args.rating }) };
    }
  });

  addTool({
    name: 'media_center_image_import_folder',
    description: '把一个本地目录（含其子目录结构）导入图片库。只建立引用，不复制、不修改源文件。',
    parameters: {
      type: 'object',
      properties: {
        directory_path: { type: 'string', description: '用户明确指定的目录绝对路径。' },
        folder_id: { type: 'string', description: '父级分类 ID；省略则在根目录按目录名新建。' }
      },
      required: ['directory_path'],
      additionalProperties: false
    },
    async execute(args) {
      if (!imageService) return { success: false, error: '图片库不可用' };
      return { success: true, ...(await imageService.importDirectory({ directoryPath: args.directory_path, parentFolderId: args.folder_id || null })) };
    }
  });

  addTool({
    name: 'media_center_image_ai_cull',
    description: '对一个分类或全部图片运行 AI 选片：生成建议标记（好片/普通/废片）。只写建议，不删除任何文件；用户可在界面采纳或覆盖。',
    parameters: {
      type: 'object',
      properties: {
        image_ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 50, description: '只评估用户选中的这些图片；省略则按分类自动挑选。' },
        folder_id: { type: 'string', description: '分类 ID；省略则作用于全部图片。' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: '本次最多评估张数，默认 20。' },
        dry_run: { type: 'boolean', description: '为 true 时只返回建议，不写入标记。' }
      },
      additionalProperties: false
    },
    async execute(args) {
      if (!imageAi) return { success: false, error: 'AI 选片不可用' };
      return { success: true, ...(await imageAi.cull({
        folderId: args?.folder_id || null,
        imageIds: Array.isArray(args?.image_ids) && args.image_ids.length ? args.image_ids : null,
        limit: args?.limit || 20,
        dryRun: args?.dry_run === true
      })) };
    }
  });

  addTool({
    name: 'media_center_image_stack',
    description: '把若干张图片手动堆叠成一组（同一分类内），列表中只显示封面。',
    parameters: {
      type: 'object',
      properties: { image_ids: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 50 } },
      required: ['image_ids'],
      additionalProperties: false
    },
    async execute(args) {
      if (!imageService) return { success: false, error: '图片库不可用' };
      return { success: true, ...imageService.stackImages({ ids: args.image_ids }) };
    }
  });

  addTool({
    name: 'media_center_image_delete',
    description: '物理删除图片源文件（不可恢复）。必须由用户明确要求；confirm_text 必须等于要删除的张数。不会删除仍在使用或指纹已变化的文件。',
    parameters: {
      type: 'object',
      properties: {
        image_ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 200 },
        mode: { type: 'string', enum: ['all', 'raw', 'jpeg'] },
        confirm_text: { type: 'string', description: '必须等于删除张数的字符串，用于二次确认。' }
      },
      required: ['image_ids', 'confirm_text'],
      additionalProperties: false
    },
    async execute(args) {
      if (!imageService) return { success: false, error: '图片库不可用' };
      return { success: true, ...(await imageService.deleteOriginals({
        ids: args.image_ids, mode: args.mode || 'all', confirmText: args.confirm_text
      })) };
    }
  });

  return kit.list();
}
