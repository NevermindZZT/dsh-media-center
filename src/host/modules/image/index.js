import { MUSIC_MESSAGES, describeErrorResponse } from '../../core/errors.js';
import { createImageRouter } from './routes.js';
import { createImageTools } from './tools.js';

/** 图片库：目录镜像、RAW/JPEG 归组、连拍堆叠、标记、AI 选片与源文件删除。 */
export function createImageModule(ctx) {
  return {
    id: 'image',
    router: createImageRouter(ctx),
    tools: createImageTools(ctx),
    describeError(error) {
      return describeErrorResponse(error, {
        messages: [
          ...MUSIC_MESSAGES,
          '目录不可用',
          '父分类不属于图片库',
          '分类名称不能为空',
          '分类不存在或不属于当前素材库',
          '目标父分类不属于当前素材库，请刷新后重试',
          'directory_path must be an absolute path',
          'directory_path must be a directory',
          '请选择要导入的目录',
          '单次最多导入 20 个目录',
          '未选择要删除的图片',
          '无效的删除模式',
          '确认文本必须等于删除张数',
          '无效的标记',
          '至少选择两张图片才能堆叠',
          '只能在同一分类内堆叠',
          '单次最多标记 1000 张',
          '图片不存在'
        ],
        fallback: '图片库操作失败，请检查输入、来源状态与确认文本',
        status: 400
      });
    }
  };
}
