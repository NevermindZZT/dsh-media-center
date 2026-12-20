/**
 * 导入后自动生成故事板的时长上限策略。
 * 手动重新生成、手动触发 AI 分析所需的故事板不受此上限限制。
 */
export const AUTO_STORYBOARD_MAX_MINUTES_KEY = 'auto_storyboard_max_minutes';
export const DEFAULT_AUTO_STORYBOARD_MAX_MINUTES = 2;
export const MAX_AUTO_STORYBOARD_MAX_MINUTES = 1440;
export const AUTO_STORYBOARD_MAX_MINUTES_ERROR = '自动故事板时长上限必须是 0–1440 之间的分钟数';

export function normalizeAutoStoryboardMaxMinutes(value) {
  if (typeof value === 'string' ? value.trim() === '' : value == null || typeof value === 'boolean') {
    throw new Error(AUTO_STORYBOARD_MAX_MINUTES_ERROR);
  }
  const minutes = Number(value);
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > MAX_AUTO_STORYBOARD_MAX_MINUTES) {
    throw new Error(AUTO_STORYBOARD_MAX_MINUTES_ERROR);
  }
  return Math.round(minutes * 100) / 100;
}

export function getAutoStoryboardMaxMinutes(db) {
  const raw = db?.getSetting?.(AUTO_STORYBOARD_MAX_MINUTES_KEY);
  if (raw == null || raw === '') return DEFAULT_AUTO_STORYBOARD_MAX_MINUTES;
  const minutes = Number(raw);
  return Number.isFinite(minutes) && minutes >= 0 && minutes <= MAX_AUTO_STORYBOARD_MAX_MINUTES
    ? minutes
    : DEFAULT_AUTO_STORYBOARD_MAX_MINUTES;
}

/** 时长严格超过上限才跳过；0 表示完全不自动生成，未知/非正时长维持原有探测失败路径。 */
export function shouldAutoGenerateStoryboard(video, maxMinutes) {
  const minutes = Number(maxMinutes);
  if (!Number.isFinite(minutes) || minutes < 0) return true;
  const duration = Number(video?.duration);
  return !(Number.isFinite(duration) && duration > minutes * 60);
}
