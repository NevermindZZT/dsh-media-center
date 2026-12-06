import { jsonResponse, parseJsonBody } from '../../core/http.js';
import { streamImageFile } from '../../core/stream.js';

/**
 * 图片库 HTTP 接口。列表以卡片为单位（堆叠 / RAW+JPEG 组各算一张）。
 * 删除是唯一会写源文件的动作：必须显式传 confirm_text 且等于删除张数。
 */
export function createImageRouter(ctx) {
  const { imageService, imageAi } = ctx;
  const integer = (value, fallback, max) => {
    if (value == null || value === '') return fallback;
    if (!/^\d+$/.test(String(value))) throw new Error('invalid pagination');
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number > max) throw new Error('invalid pagination');
    return number;
  };

  return async function match({ req, res, parsedUrl, pathname, method }) {
    if (!pathname.startsWith('/api/media-center/images') && !pathname.startsWith('/api/media-center/image-stacks')) return false;
    if (!imageService) return jsonResponse(res, { success: false, error: '图片库不可用' }, 503);

    if (pathname === '/api/media-center/images' && method === 'GET') {
      const folderId = parsedUrl.searchParams.get('folder_id') || null;
      const result = imageService.list({
        folderId,
        query: parsedUrl.searchParams.get('query') || '',
        rating: parsedUrl.searchParams.get('rating') || '',
        sortBy: parsedUrl.searchParams.get('sort_by') || 'captured_at',
        sortDir: parsedUrl.searchParams.get('sort_dir') || 'desc',
        limit: integer(parsedUrl.searchParams.get('limit'), 60, 200),
        offset: integer(parsedUrl.searchParams.get('offset'), 0, 1000000)
      });
      return jsonResponse(res, { success: true, ...result });
    }

    if (pathname === '/api/media-center/images/import' && method === 'POST') {
      const body = await parseJsonBody(req);
      const result = await imageService.importDirectory({
        directoryPath: body.directory_path,
        parentFolderId: body.folder_id || null
      });
      return jsonResponse(res, { success: true, ...result });
    }

    if (pathname === '/api/media-center/images/stacks/recompute' && method === 'POST') {
      const body = await parseJsonBody(req);
      const stacks = await imageService.clusterBursts({
        folderId: body.folder_id || null,
        imageIds: Array.isArray(body.image_ids) && body.image_ids.length ? body.image_ids : null
      });
      return jsonResponse(res, { success: true, stacks });
    }

    if (pathname === '/api/media-center/images/ai-cull' && method === 'POST') {
      if (!imageAi) return jsonResponse(res, { success: false, error: 'AI 选片不可用' }, 503);
      const body = await parseJsonBody(req);
      const result = await imageAi.cull({
        folderId: body.folder_id || null,
        imageIds: Array.isArray(body.image_ids) && body.image_ids.length ? body.image_ids : null,
        limit: Number(body.limit) > 0 ? Number(body.limit) : 20,
        dryRun: body.dry_run === true
      });
      return jsonResponse(res, { success: true, ...result });
    }

    if (pathname === '/api/media-center/images/ratings' && method === 'POST') {
      const body = await parseJsonBody(req);
      const result = imageService.rate({ ids: body.image_ids, rating: body.rating });
      return jsonResponse(res, { success: true, ...result });
    }

    if (pathname === '/api/media-center/images/delete-preview' && method === 'POST') {
      const body = await parseJsonBody(req);
      return jsonResponse(res, { success: true, ...imageService.deletePreview({ ids: body.image_ids, mode: body.mode }) });
    }

    if (pathname === '/api/media-center/images/delete' && method === 'POST') {
      const body = await parseJsonBody(req);
      const result = await imageService.deleteOriginals({
        ids: body.image_ids, mode: body.mode, confirmText: body.confirm_text
      });
      return jsonResponse(res, { success: true, ...result });
    }

    if (pathname === '/api/media-center/image-stacks' && method === 'POST') {
      const body = await parseJsonBody(req);
      return jsonResponse(res, { success: true, ...imageService.stackImages({ ids: body.image_ids }) });
    }

    const stackMatch = pathname.match(/^\/api\/media-center\/image-stacks\/(stk_[0-9a-f]{32})$/);
    if (stackMatch && method === 'DELETE') {
      return jsonResponse(res, { success: true, ...imageService.dissolveStack(stackMatch[1]) });
    }

    const imageMatch = pathname.match(/^\/api\/media-center\/images\/(img_[0-9a-f]{32})(?:\/(thumb|preview))?$/);
    if (imageMatch) {
      const [, id, variant] = imageMatch;
      if (variant && method === 'GET') {
        const detail = imageService.detail(id);
        if (!detail) return jsonResponse(res, { success: false, error: '图片不存在' }, 404);
        const row = imageService.store.get(id);
        const file = variant === 'thumb' ? row.thumb_path : row.preview_path;
        if (!file) return jsonResponse(res, { success: false, error: '该格式暂无预览' }, 404);
        return streamImageFile(res, file);
      }
      if (method === 'GET') {
        const detail = imageService.detail(id);
        if (!detail) return jsonResponse(res, { success: false, error: '图片不存在' }, 404);
        return jsonResponse(res, { success: true, ...detail });
      }
      if (method === 'PUT') {
        const body = await parseJsonBody(req);
        const result = imageService.rate({ ids: [id], rating: body.rating });
        return jsonResponse(res, { success: true, ...result });
      }
    }

    return false;
  };
}
