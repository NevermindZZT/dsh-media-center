import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';

import { convertToPng } from '../../core/image/thumbnail.js';

/**
 * AI 选片。
 *
 * 只产出建议标记（rating_source='ai'），绝不删除文件；删除始终由用户在界面上二次确认。
 * 视觉通道复用现有的 analyzeImagePrompt（只接受 PNG），因此这里先把预览转成 PNG。
 */

const SELECTION_PROMPT = `你是专业摄影选片助手。请只输出一个 JSON 对象，不要输出任何其他文字：
{"score": 0-100 的整数, "verdict": "good" | "normal" | "reject", "reasons": ["不超过 3 条简短中文理由"], "keep_in_burst": true 或 false}
评分关注：焦点是否清晰、曝光是否正常、构图是否舒服、主体表情与姿态、是否存在明显瑕疵（模糊、抖动、遮挡、闭眼、过曝、欠曝）。
verdict 为 reject 表示建议淘汰；good 表示建议保留的候选片。`;

export function parseSelectionResult(text) {
  const raw = String(text ?? '');
  const clean = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  let value;
  try {
    value = JSON.parse(clean);
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try { value = JSON.parse(match[0]); } catch { return null; }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const score = Number(value.score);
  if (!Number.isFinite(score) || score < 0 || score > 100) return null;
  const verdictText = String(value.verdict || '').toLowerCase();
  const verdict = ['good', 'normal', 'reject', 'rejected'].includes(verdictText) ? verdictText : null;
  if (!verdict) return null;
  const reasons = Array.isArray(value.reasons)
    ? value.reasons.filter(item => typeof item === 'string').slice(0, 3).map(item => item.slice(0, 120))
    : [];
  return {
    score: Math.round(score),
    verdict: verdict === 'rejected' ? 'reject' : verdict,
    reasons,
    keep_in_burst: value.keep_in_burst === true
  };
}

export function ratingFromSelection(selection) {
  if (!selection) return null;
  if (selection.verdict === 'reject') return 'rejected';
  if (selection.verdict === 'good' && selection.score >= 60) return 'good';
  return 'normal';
}

export class ImageAiCuller {
  constructor({ service, store, videoAiAnalyzer, mediaEngine, cacheDir }) {
    this.service = service;
    this.store = store;
    this.analyzer = videoAiAnalyzer;
    this.mediaEngine = mediaEngine;
    this.cacheDir = cacheDir;
  }

  /** 挑选候选：优先未标记、且不是用户手动标记过的照片；每个堆叠只取一张代表。 */
  candidates({ folderId = null, limit = 30 } = {}) {
    const listed = this.service.list({ folderId, limit: 300 });
    const picked = [];
    for (const card of listed.cards || []) {
      const members = card.members || [];
      const target = members.find(member => member.rating === 'unrated' && member.rating_source !== 'ai')
        || members.find(member => member.rating === 'unrated')
        || members.find(member => member.rating_source === 'ai');
      if (!target) continue;
      if (target.rating_source === 'manual' && target.rating !== 'unrated') continue;
      picked.push({ card, image: target });
      if (picked.length >= limit) break;
    }
    return picked;
  }

  async cull({ folderId = null, imageIds = null, limit = 30, dryRun = false } = {}) {
    if (!this.analyzer?.analyzeImagePrompt) throw new Error('视觉模型通道不可用');
    const selected = Array.isArray(imageIds) && imageIds.length ? [...new Set(imageIds)].slice(0, 50) : null;
    const picked = selected
      ? this.service.imagesByIds(selected).map(image => ({ image }))
      : this.candidates({ folderId, limit: Math.min(50, Math.max(1, limit)) });
    if (!picked.length) return { scored: 0, good: 0, normal: 0, rejected: 0, skipped: [], dry_run: !!dryRun, candidates: [] };

    const runId = `air_${crypto.randomBytes(12).toString('hex')}`;
    const startedAt = Date.now();
    const summary = { scored: 0, good: 0, normal: 0, rejected: 0, skipped: [], run_id: runId, dry_run: !!dryRun, candidates: [] };
    let promptTokens = 0;
    let completionTokens = 0;
    let provider = null;
    let model = null;

    const bins = await this.mediaEngine.getBinaries().catch(() => null);
    const ffmpeg = bins?.ffmpeg || null;
    if (!ffmpeg) throw new Error('ffmpeg 不可用，无法生成选片缩略图');

    for (const { image } of picked) {
      const previewPath = this.store.get(image.id)?.preview_path;
      if (!previewPath) {
        summary.skipped.push({ id: image.id, reason: 'no_preview' });
        continue;
      }
      const pngPath = path.join(this.cacheDir, 'ai', `${image.id}.png`);
      try {
        await fsp.mkdir(path.dirname(pngPath), { recursive: true });
        const converted = await convertToPng({ ffmpeg, inputPath: previewPath, outputPath: pngPath, maxEdge: 1024 });
        if (!converted.ok) {
          summary.skipped.push({ id: image.id, reason: 'convert_failed' });
          continue;
        }
        const response = await this.analyzer.analyzeImagePrompt({ imagePath: pngPath, promptText: SELECTION_PROMPT });
        const selection = parseSelectionResult(JSON.stringify(response.interpretation ?? {}));
        if (!selection) {
          summary.skipped.push({ id: image.id, reason: 'invalid_model_output' });
          continue;
        }
        const rating = ratingFromSelection(selection);
        summary.candidates.push({ id: image.id, file_name: image.file_name, ...selection, rating });
        if (!dryRun) {
          this.store.update(image.id, {
            rating,
            rating_source: 'ai',
            ai_score: selection.score,
            ai_verdict: selection.verdict,
            ai_reasons_json: JSON.stringify(selection.reasons),
            ai_run_id: runId
          });
        }
        summary.scored++;
        summary[rating === 'good' ? 'good' : rating === 'rejected' ? 'rejected' : 'normal']++;
        const audit = response.audit || {};
        provider = audit.provider || provider;
        model = audit.model || model;
        promptTokens += Number(audit.prompt_tokens) || 0;
        completionTokens += Number(audit.completion_tokens) || 0;
      } catch (error) {
        summary.skipped.push({ id: image.id, reason: String(error?.message || 'failed').slice(0, 120) });
      } finally {
        await fsp.rm(pngPath, { force: true }).catch(() => {});
      }
    }

    this.store.insertAiRun({
      id: runId,
      scope_json: JSON.stringify({ folder_id: folderId, image_ids: selected || null, limit, dry_run: !!dryRun }),
      provider,
      model,
      image_count: summary.scored,
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      latency_ms: Date.now() - startedAt,
      status: summary.scored ? 'ok' : 'empty',
      error: summary.skipped.length ? `${summary.skipped.length} skipped` : null
    });

    return summary;
  }
}
