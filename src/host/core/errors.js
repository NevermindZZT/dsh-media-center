/**
 * 用户可见错误文案的集中白名单。
 *
 * 这些文案由业务层主动抛出，属于可以直接展示给用户与模型的内容；
 * 其余异常（SQL、文件系统、内部断言）一律不回显原文，只返回模块级兜底文案。
 */

export const PROJECT_MESSAGES = [
  '项目预览已过期，请重新预览',
  '分镜已删除或重建，请重新生成预览',
  '分镜描述已修改，请重新生成预览',
  '剪辑项目至少需要一个视频片段',
  '所引用的视频素材不存在',
  '所引用的素材库分镜不存在',
  '视频源区间超出已选择分镜范围',
  '当前仅有瞬态候选，不能将其作为已确认拍点写入项目',
  '需由用户明确确认剪辑项目',
  '须由用户试听后明确确认候选拍点',
  '须由用户明确确认 Agent 风格建议后保存',
  'No beat candidates are available to confirm',
  'Music analysis profile not found'
];

export const PROJECT_PREFIXES = [
  '剪辑项目无效：',
  '视频源文件不可用：',
  '视频源文件已变化：',
  '音乐源文件不可用：',
  '音乐源文件已变化：',
  '当前项目限制为',
  'PRPROJ_EXPORTER_UNAVAILABLE',
  '.prproj 生成失败：'
];

export const MUSIC_MESSAGES = [
  '音乐记录不存在',
  '音乐源文件不可用或已变化',
  '音乐时长与音乐库记录不一致',
  '所选音乐尚未由用户声明可用于个人分享',
  '音乐分析已过期或与当前音乐不匹配',
  '音乐分析档案已过期',
  '音乐分析档案已过期或与当前音乐不匹配',
  '音乐分析窗口长度无效',
  '请先分析当前音乐窗口；分析档案已过期或与当前音乐不匹配',
  '请先运行本地节奏分析',
  '频谱分析提示词无效',
  '模型未返回标准频谱解读 JSON',
  '模型返回的频谱解读结构无效',
  '频谱图不可用',
  '频谱图格式无效或过大',
  '频谱图大模型分析不可用',
  '频谱图片附件服务不可用',
  '无法生成音频频谱图',
  '频谱图生成失败',
  'DSH 模型请求未成功完成',
  '自定义 AI 服务请求失败',
  '须由用户明确确认频谱解读编辑和模型节奏点'
];

export const AI_SETTINGS_MESSAGES = [
  '请先完成 AI 模型设置',
  '请选择 DSH 服务商和模型',
  '所选 DSH 服务商不可用',
  '无法获取所选 DSH 服务商的模型列表',
  '所选模型不在该 DSH 服务商的模型列表中',
  '所选 DSH 模型不支持图片输入',
  '无法获取所选 DSH 模型的推理能力，请刷新模型列表',
  '请为所选 DSH 模型明确选择推理档位',
  '所选推理档位不受当前 DSH 模型支持',
  '所选 DSH 模型未声明推理档位，请清空推理档位'
];

function isApproved(message, { messages = [], prefixes = [] }) {
  return messages.includes(message) || prefixes.some(prefix => message.startsWith(prefix));
}

/**
 * 把异常翻译成可返回给前端的响应体。
 * approved 为 true 时原样返回业务文案，否则只返回 fallback。
 */
export function describeErrorResponse(error, { messages = [], prefixes = [], fallback, status = 400 }) {
  const message = String(error?.message || '');
  const approved = isApproved(message, { messages, prefixes });
  return { status, body: { success: false, error: approved ? message : fallback } };
}
