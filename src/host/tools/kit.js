/**
 * 工具定义收集器。
 *
 * 各功能模块只负责产出工具定义（名称、描述、参数、execute），
 * 统一注册、output schema 与渲染由 tools/register-tools.js 完成。
 * 这样“新增一个素材库”不需要再改注册层。
 */
export function createToolKit({ editingWorkflow } = {}) {
  const tools = [];

  const addTool = definition => {
    tools.push(definition);
  };

  // 剪辑项目工具的失败兜底：不把内部异常原文暴露给模型。
  const editingFailure = () => ({ success: false, error: '剪辑项目操作失败，请检查项目结构、素材状态和用户授权' });

  const editTool = (name, description, properties, required, execute) => addTool({
    name,
    description,
    parameters: { type: 'object', properties, required, additionalProperties: false },
    async execute(args, context) {
      if (!editingWorkflow) return { success: false, error: '剪辑工作流不可用' };
      try {
        return await execute(args || {}, context);
      } catch (error) {
        if (error?.name === 'ProjectValidationError' || Array.isArray(error?.errors)) {
          return {
            success: false,
            error: error.message,
            code: error.code || 'PROJECT_VALIDATION_FAILED',
            errors: error.errors || [],
            warnings: error.warnings || []
          };
        }
        return editingFailure();
      }
    }
  });

  return { addTool, editTool, list: () => tools };
}
