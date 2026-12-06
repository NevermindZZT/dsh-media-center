import crypto from 'node:crypto';

/** 多级分类目录：镜像、递归查询、重命名与安全删除。只读写本地数据库，不接触源媒体文件。 */
export class FolderRepository {
  constructor(db) {
    this.db = db;
  }

  ensureFolder(relativePath, sourceDirPath = null, baseParentId = null) {
    // relativePath e.g. "扎尕那" or "1004-洛克之路"
    const parts = relativePath.split(/[/\\]/).filter(Boolean);
    if (parts.length === 0) return null;

    let parentId = null;
    let accumulatedPath = '';
    let currentFolder = null;
    let baseLevel = 0;

    if (baseParentId) {
      const baseParent = this.db.prepare('SELECT * FROM folders WHERE id = ?').get(baseParentId);
      if (baseParent) {
        parentId = baseParent.id;
        accumulatedPath = baseParent.relative_path;
        baseLevel = baseParent.level;
      }
    }

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      accumulatedPath = accumulatedPath ? `${accumulatedPath}/${part}` : part;
      const level = baseLevel + i + 1;

      let row = this.db.prepare('SELECT * FROM folders WHERE relative_path = ?').get(accumulatedPath);
      if (!row) {
        const id = 'folder_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
        const sourcePath = (i === parts.length - 1) ? sourceDirPath : null;
        this.db.prepare(`
          INSERT INTO folders (id, parent_id, name, relative_path, source_dir_path, level)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(id, parentId, part, accumulatedPath, sourcePath, level);
        row = this.db.prepare('SELECT * FROM folders WHERE id = ?').get(id);
      }
      parentId = row.id;
      currentFolder = row;
    }
    return currentFolder;
  }

  getFolderTree() {
    const folders = this.db.prepare('SELECT * FROM folders ORDER BY level ASC, sort_order ASC, name ASC').all();
    const videoCounts = this.db.prepare(`
      SELECT folder_id, COUNT(*) as count,
             SUM(CASE WHEN status = 'analyzed' THEN 1 ELSE 0 END) as analyzed_count
      FROM videos
      GROUP BY folder_id
    `).all();

    let imageCounts = [];
    try {
      imageCounts = this.db.prepare('SELECT folder_id, COUNT(*) as count FROM images GROUP BY folder_id').all();
    } catch { imageCounts = []; }

    const countMap = {};
    for (const vc of videoCounts) {
      countMap[vc.folder_id] = { count: vc.count, analyzedCount: vc.analyzed_count, imageCount: 0 };
    }
    for (const ic of imageCounts) {
      const entry = countMap[ic.folder_id] || { count: 0, analyzedCount: 0, imageCount: 0 };
      entry.imageCount = ic.count;
      countMap[ic.folder_id] = entry;
    }

    const folderMap = new Map();
    const rootNodes = [];

    for (const f of folders) {
      const stats = countMap[f.id] || { count: 0, analyzedCount: 0, imageCount: 0 };
      const node = {
        ...f,
        videoCount: stats.count,
        analyzedCount: stats.analyzedCount,
        imageCount: stats.imageCount || 0,
        children: []
      };
      folderMap.set(f.id, node);
    }

    for (const f of folders) {
      const node = folderMap.get(f.id);
      if (f.parent_id && folderMap.has(f.parent_id)) {
        folderMap.get(f.parent_id).children.push(node);
      } else {
        rootNodes.push(node);
      }
    }

    // Rollup counts from children to parents so ancestors reflect the whole subtree
    const rollupCounts = (node) => {
      let totalCount = node.videoCount;
      let totalAnalyzed = node.analyzedCount;
      let totalImages = node.imageCount || 0;
      for (const child of node.children) {
        const childStats = rollupCounts(child);
        totalCount += childStats.count;
        totalAnalyzed += childStats.analyzed;
        totalImages += childStats.images;
      }
      node.videoCount = totalCount;
      node.analyzedCount = totalAnalyzed;
      node.imageCount = totalImages;
      return { count: totalCount, analyzed: totalAnalyzed, images: totalImages };
    };

    for (const root of rootNodes) {
      rollupCounts(root);
    }

    return rootNodes;
  }

  getAllDescendantFolderIds(rootFolderId) {
    const ids = [rootFolderId];
    const queue = [rootFolderId];
    const stmt = this.db.prepare('SELECT id FROM folders WHERE parent_id = ?');

    while (queue.length > 0) {
      const parentId = queue.shift();
      const children = stmt.all(parentId);
      for (const child of children) {
        ids.push(child.id);
        queue.push(child.id);
      }
    }
    return ids;
  }

  createFolder(name, parentId = null, sourceDirPath = null) {
    let relativePath = name;
    let level = 1;
    if (parentId) {
      const parent = this.db.prepare('SELECT * FROM folders WHERE id = ?').get(parentId);
      if (parent) {
        relativePath = `${parent.relative_path}/${name}`;
        level = parent.level + 1;
      }
    }
    const id = 'folder_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    this.db.prepare(`
      INSERT INTO folders (id, parent_id, name, relative_path, source_dir_path, level)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, parentId, name, relativePath, sourceDirPath, level);
    return this.db.prepare('SELECT * FROM folders WHERE id = ?').get(id);
  }

  deleteFolder(folderId) {
    this.db.prepare('DELETE FROM folders WHERE id = ?').run(folderId);
    return true;
  }

  renameFolder(folderId, newName) {
    const folder = this.db.prepare('SELECT * FROM folders WHERE id = ?').get(folderId);
    if (!folder || !newName || !newName.trim()) return null;

    const trimmedName = newName.trim();
    let newRelativePath = trimmedName;
    if (folder.parent_id) {
      const parent = this.db.prepare('SELECT relative_path FROM folders WHERE id = ?').get(folder.parent_id);
      if (parent) {
        newRelativePath = `${parent.relative_path}/${trimmedName}`;
      }
    }

    this.db.prepare('UPDATE folders SET name = ?, relative_path = ? WHERE id = ?').run(trimmedName, newRelativePath, folderId);

    // Recursively update children
    const updateDescendants = (parentId, parentPath) => {
      const children = this.db.prepare('SELECT id, name FROM folders WHERE parent_id = ?').all(parentId);
      for (const child of children) {
        const childPath = `${parentPath}/${child.name}`;
        this.db.prepare('UPDATE folders SET relative_path = ? WHERE id = ?').run(childPath, child.id);
        updateDescendants(child.id, childPath);
      }
    };
    updateDescendants(folderId, newRelativePath);

    return this.db.prepare('SELECT * FROM folders WHERE id = ?').get(folderId);
  }

}
