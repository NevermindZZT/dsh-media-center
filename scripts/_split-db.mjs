import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const file = path.join(ROOT, 'src/host/db/database.js');
const lines = fs.readFileSync(file, 'utf8').split('\n');
const slice = (a, b) => lines.slice(a - 1, b).join('\n');

const REPOS = [
  {
    id: 'settings',
    className: 'SettingsRepository',
    title: '全局设置读写',
    file: 'settings-repository.js',
    from: 93, to: 115,
    methods: ['getSetting', 'setSetting', 'getAllSettings']
  },
  {
    id: 'folders',
    className: 'FolderRepository',
    title: '多级分类目录：镜像、递归查询、重命名与安全删除',
    file: 'folder-repository.js',
    from: 118, to: 283,
    methods: ['ensureFolder', 'getFolderTree', 'getAllDescendantFolderIds', 'createFolder', 'deleteFolder', 'renameFolder']
  },
  {
    id: 'videos',
    className: 'VideoRepository',
    title: '视频素材、分镜、音频与语义检索',
    file: 'video-repository.js',
    from: 285, to: 840,
    methods: [
      'upsertVideo', 'insertVideoIfAbsent', 'updateStoryboardState', 'setVideoStoryboard',
      'getPendingStoryboardVideos', 'getReadyStoryboardVideos', 'resetStoryboardCache',
      'getPendingCaptureTimes', 'updateCaptureTime', 'getVideoById', 'getVideoByPath',
      'getVideoImportRecord', 'listVideoImportRecords', 'queryVideos', 'countVideos',
      'deleteVideo', 'batchMoveVideos', 'batchDeleteVideos', 'getVideoShots', 'upsertShots',
      'getVideoAudio', 'upsertVideoAudio', 'searchShots'
    ]
  }
];

const dbDir = path.join(ROOT, 'src/host/db/repositories');
fs.mkdirSync(dbDir, { recursive: true });

for (const repo of REPOS) {
  const body = slice(repo.from, repo.to);
  const imports = [];
  if (/\bcrypto\./.test(body)) imports.push("import crypto from 'node:crypto';");
  if (/\bfs\./.test(body)) imports.push("import fs from 'node:fs';");
  if (/\bpath\./.test(body)) imports.push("import path from 'node:path';");

  const content = `${imports.length ? `${imports.join('\n')}\n\n` : ''}/** ${repo.title}。只读写本地数据库，不接触源媒体文件。 */
export class ${repo.className} {
  constructor(db) {
    this.db = db;
  }

${body}
}
`;
  fs.writeFileSync(path.join(dbDir, repo.file), content);
  console.log(`${repo.file}: ${repo.methods.length} methods, ${body.split('\n').length} lines`);
}

// 新的 database.js：连接、目录准备、迁移编排 + 仓储委托
const head = lines.slice(5, 23);            // 6..23：类声明到 this.initDb();
const middle = lines.slice(23, 90);         // 24..90：构造器收尾 + migrateLegacyData + ensureDirs + initDb
const wiring = [
  '',
  '    this.settings = new SettingsRepository(this.db);',
  '    this.folders = new FolderRepository(this.db);',
  '    this.videos = new VideoRepository(this.db);'
];
const delegators = [''];
for (const repo of REPOS) {
  delegators.push(`  // ---- ${repo.title}（委托给 ${repo.className}） ----`);
  for (const method of repo.methods) {
    delegators.push(`  ${method}(...args) { return this.${repo.id}.${method}(...args); }`);
  }
}
const imports = [
  "import { DatabaseSync } from 'node:sqlite';",
  "import fs from 'node:fs';",
  "import path from 'node:path';",
  "import { applySchema } from './schema.js';",
  "import { FolderRepository } from './repositories/folder-repository.js';",
  "import { SettingsRepository } from './repositories/settings-repository.js';",
  "import { VideoRepository } from './repositories/video-repository.js';"
];

const out = [
  ...imports,
  ...head,
  ...wiring,
  ...middle,
  ...delegators,
  '}',
  ''
].join('\n');
fs.writeFileSync(file, out);
console.log(`database.js -> ${out.split('\n').length} lines`);
