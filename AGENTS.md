# AGENTS.md - DSH 媒体中心插件核心约束与开发规范

本文档记录 `dsh-media-center` 插件的核心红线、技术选型约束、UI 交互规范以及面向 AI Agent 的设计要求。所有后续介入此项目的 Agent 必须严格遵守以下规范。

---

## 一、核心绝对安全红线 (Safety Guardrails)

### 🚨 物理源媒体文件只读（唯一例外：用户确认的图片删除）(Zero-Data-Loss Invariant)
1. **视频与音乐源文件绝对只读**：
   无论是用户点击“移出素材库”、删除分类目录、批量清理素材、还是 Agent 调用任何删除/清空工具，**绝对禁止**对视频、音乐源文件调用任何物理删除或修改 API（如 `fs.unlinkSync`, `fs.rmSync`, `fs.promises.unlink`）。
2. **图片删除是唯一例外，且必须同时满足全部条件**：
   - 只允许 `src/host/modules/image/` 的删除流程删除**用户明确选中的图片源文件**；
   - 必须由用户在界面手动触发，并输入与删除张数完全一致的确认文本（二次确认）；Agent 工具调用也必须原样传入该确认文本；
   - 删除前必须重新校验 `source_identity`（指纹变化即跳过）与路径归属（文件必须仍位于该分类登记的 `source_dir_path` 内），任一不满足则跳过并在结果中报告；
   - 每次删除写入 `image_delete_log` 审计（路径、体积、模式、批次、结果）；
   - 支持“整组 / 仅 RAW / 仅 JPEG/HEIC”三种范围，删除派生缓存但不触碰其他分类的文件。
3. **AI 只产出建议，永不删除**：AI 选片仅写入 `rating_source='ai'` 的建议标记，任何自动流程都不得调用删除 API。
4. **只读资产原则**：
   用户的视频、音乐及其他媒体资产可能是耗费巨大成本创作或取得的珍贵源文件。系统中的 `file_path` 字段仅作为引用指针。
5. **允许清理的范围**：
   数据库记录、`.dsh-media-center/cache/` 下由本插件生成的临时衍生缓存（故事板大图 `storyboards/`、分镜关键帧 `keyframes/`、兼容预览 `previews/`、音乐特征 `music-features/`、图片缩略图与预览 `images/`、导出的工程 `exports/`），以及上述第 2 条授权的图片源文件删除。

### 🛑 Git 提交与版本管理纪律规范 (Strict Commit & Versioning Rules)
1. **必须验证后方可提交**：
   严禁改动后私自执行 `git commit`！每次代码修改完成后，必须先在当前会话中呈现修改结果并由**用户亲自在 Web 界面或环境中验证**。
2. **严禁擅自修改版本号与打 Tag**：
   当用户下达“提交”、“提交改动”等常规指令时，**只执行普通的 `git add` 和 `git commit`**，**严禁擅自修改 package.json 版本号，严禁擅自创建 git tag**！
   只有在用户**明确要求“改动版本号为 X”或“打 tag X”**时，方可修改版本号并打标签。未获明确指令前，版本号与 Tag 保持原样不变。

---

## 二、架构与技术选型约束

1. **Node.js 内置标准库优先 (Node 24+)**：
   - 数据库层严格使用 Node.js 官方内置的 **`node:sqlite` (`DatabaseSync`)**。
   - 严禁引入 `better-sqlite3`、`sqlite3` 等依赖 node-gyp C++ 本地编译的第三方模块，以杜绝 Windows/macOS/Linux 跨平台编译失败或 Node 版本不兼容的问题。
2. **零外部运行依赖 (Zero-Runtime-Dependency)**：
   - Host 端完全基于 Node 24 原生 ESM。
   - Client 端直接利用 DSH 宿主环境通过 `window.__ModuleLoader__` 注入的 `React`，不引入多余臃肿的外部 runtime，秒速加载，即装即用。
   - 唯一例外是 Windows 剪映需要的原生 `.prproj` 导出桥：可选依赖本机 Python 3 + `py-premiere`，缺失时必须明确提示，不得影响 FCPXML / Premiere XML 等 Node 原生导出。
   - `.prproj` 导出遇到 VFR MP4/MOV（`stts` 多段帧时长，`py-premiere` 0.1.0 会抛 `NotImplementedError`）时，`prproj_builder.py` 在内存中计算适配的常量帧率与帧数；不转码、不改写源媒体，非 VFR 文件仍走上游原生读取。不得删除该兼容分支而只依赖升级依赖。
3. **数据存储路径规范**：
   - 数据库默认文件：`<DSH_HOME>/media-center/media_center.db`（`DSH_HOME` 缺省为 `~/.dsh`；可用 `DSH_MEDIA_CENTER_DATA_DIR` 或插件配置 `dataDir` 覆盖）。**禁止再以 `process.cwd()` / 启动目录决定插件数据目录**：DSH 可能由终端、GUI 启动器或远程 attach 以不同 cwd 拉起，同一 profile 必须共享同一份媒体库。`process.cwd()` 只允许作为目录选择器的默认浏览起点（`workspaceRoot`），与数据存放位置无关。
   - 固定目录尚无数据库时，首次启动由 `src/host/db/data-dir.js` 从旧的 `<cwd>/.dsh-media-center`、`~/.dsh-media-center` 中挑选记录最多的一份接管：同盘移动数据库与缓存并改写库内缓存路径（`storyboard_path` / `keyframe_path` / `thumb_path` / `preview_path`）；跨盘或目录被占用时只复制数据库并保留旧目录与缓存。旧版 `.dsh-video-manager/` 仍自动迁移，旧目录保留备份。
   - 衍生缓存默认目录：`<DSH_HOME>/media-center/cache/`。
   - 数据库快照目录：`<DSH_HOME>/media-center/backups/`，启动时最多每天生成一份并保留最近 7 份（`db/backup.js`，`VACUUM INTO`）。禁止删除或缩短该保留策略而不告知用户：目录树与标注一旦误删无法从源文件恢复。
   - 仍需更新工作区 `.gitignore` 排除旧的 `.dsh-media-center/` 与 `.dsh-video-manager/`，防止旧目录残留污染 Git 仓库。
4. **功能模块化与边界（核心结构约束）**：
   - Host 端按功能模块组织：`src/host/modules/{system,video,shot,music,project}/`，每个模块导出 `{ id, router, tools, describeError? }`。`api/router.js` 与 `tools/register-tools.js` 只做聚合，**禁止再往聚合层塞具体路由或工具定义**。
   - 跨功能共用的能力必须落在 `src/host/core/`（素材指纹 `source-identity`、HTTP、流式响应、用户可见文案白名单）。**严禁在单个模块里另写一份等价实现**——视频与音乐曾各写一套指纹规则，导致 NAS 重挂载的修复只落到一侧。
   - 所有表的建表与列迁移统一走 `src/host/db/schema.js`（并用 `PRAGMA user_version` 记录结构版本）；`database.js` 只负责连接与迁移编排，不再散落 DDL。模块专属表也在 `schema.js` 定义，store 构造时调用对应的 `ensure*Schema(db)`。
   - 分类目录按素材库隔离：`folders` 表用 `library` 列区分 `video` / `image`，`db.folders` 只读写视频库、`db.imageFolders` 只读写图片库。**禁止绕过仓储直接 `SELECT/UPDATE folders`**，也禁止把某个模块的目录操作接到另一侧的仓储上——历史上图片库复用视频目录树，导致在图片库删除一个“多出来的空目录”时把视频目录树整棵删掉。新增素材类型必须使用自己的 `library` 值并走自己的仓储实例。
   - URL 与工具命名遵循功能命名空间：音乐 `/music`、`media_center_music_*`；项目 `/projects`、`media_center_project_*`。禁止再新增 `/editing/` 前缀（旧路径只作为兼容别名）。
   - 客户端源码放在 `src/client/*.js`，修改后必须执行 `npm run build:client` 重新生成 `client.js`；**禁止直接手改 `client.js`**。发布流水线会执行 `npm run check:client` 校验二者一致。
   - 视频工作台的渲染已拆成 `41-video-left-column` / `42-video-grid` / `43-video-detail` / `44-video-modals` 四个 `renderX(vm)` 子组件：`MediaCenterWorkbench` 只保留状态与副作用，新增渲染逻辑请放进对应部件，不要继续塞回 `40-video.js`。
   - 新增素材类型（例如图片库）时：新增 `src/host/modules/<name>/` 并登记到 `modules/registry.js`，新增 `src/client/NN-<name>.js` 并重建 bundle，同时更新本文件与 `docs/ARCHITECTURE.md`。

---

## 三、目录组织与资产检索规范

1. **多级目录树组织**：
   - 必须支持至少两级目录层级（如：`一级项目: 甘南环线旅游 ➔ 二级场景: 扎尕那 / 甘加秘境`），并支持任意深度的多级子场景。
2. **父级目录自动递归汇总**：
   - 当用户在左侧目录树选中某父级目录时，**必须递归查询并展示该目录及其所有子孙目录中的全部视频素材**（使用 `getAllDescendantFolderIds` 实现 `IN (...)` 范围查询）。
   - 左侧目录树节点的数量徽标必须自底向上累加，准确反映该子树下包含的视频总数与分析进度。
3. **分类删除安全约定**：
   - 删除某个分类目录时，仅删除该目录记录，其内部的视频素材自动解除归属（归入根目录），绝不级联物理删除素材。
4. **图片库相册语义**：
   - 相册必须能由用户手动新建（顶级相册或子相册），再向其中导入一个或多个真实文件夹；导入的目录成为相册下的子分类，目录自身的子文件夹继续向下镜像。
   - 向**空相册**导入单个目录时由该相册接管目录：`source_dir_path` 指向它、子文件夹直接成为相册下的分类，不再多出一层同名节点；相册已有内容、或一次导入多个目录时，按目录名各建一个子分类。
   - 删除相册只改图片归属（回到根目录），绝不删除源文件；视频库与图片库之间的目录操作必须被拒绝（见 `folders.library`）。
5. **图片派生图按需生成**：
   - 导入只写元数据，**禁止**在导入流程里批量调用 ffmpeg 生成缩略图/预览——曾经每张照片跑两次全尺寸解码，导入几百张会卡几分钟。
   - 缩略图与预览由 `/images/:id/thumb`、`/images/:id/preview` 按需生成并缓存（`ensureDerived`，同图同档只跑一次、并发上限 3），生成失败写 `preview_note` 不再重试。
   - 方向：RAW 的内嵌预览不带 Orientation，必须按 `images.orientation` 自行旋转（`orientationFilter`，RAW 才能用方向后缀缓存名 `-o<n>`）；JPEG/TIFF/HEIC 交给 ffmpeg 自动旋转。改动映射前先用真实 RAW+JPEG 配对做像素比对验证。
   - 重复导入即断点续传：同一目录再次导入只补齐缺失文件（按 `file_path` 跳过已入库），不得产生重复目录节点；同一目录的并发导入复用同一在途任务并返回 `shared: true`。
6. **导入后自动故事板时长阈值**：
   - 设置键 `auto_storyboard_max_minutes`，默认 `2` 分钟，允许 0–1440（`0` 表示导入后不自动生成）；策略集中在 `src/host/media/auto-storyboard.js`，不得散落到各调用方。
   - 导入新视频或为已有重复项补齐缺失故事板时，只有 `duration <= 上限 × 60` 才进入自动故事板队列；严格超限的视频清空故事板引用并置 `storyboard_status='not_started'`（不计失败，计入 `storyboard_skipped`），仍算正常导入完成。
   - 启动恢复 `recoverPendingStoryboards` 同样跳过超限的 `pending/generating` 以及缓存文件丢失的 `ready` 记录，但**不得清除已有可用故事板的 `ready` 视频**。
   - 该阈值仅约束自动生成；用户手动「重新生成故事板」、手动触发 AI 分析等显式操作不受限制，也不得因超限而阻断。

---

## 四、UI 与交互设计规范 (UI & UX Guidelines)

1. **严禁使用 Emoji**：
   - 界面上所有图标必须使用全套 2px 矢量的 **`Icon.*` SVG 线性/填充组件**（Lucide 规范），保持专业克制的工业软件视觉品质，杜绝粗糙与不协调。
2. **DSH 官方主题变量规范**：
   - 绝不可使用未受支持的非标准变量（如 `--dsw-alias-bg-canvas`）或硬编码颜色（如 `#1e293b`、`#0f172a` 等）。
   - 必须严格遵循 `--dsw-alias-*` 主题变量：
     - 基础背景：`var(--dsw-alias-bg-base)`
     - 抬升表面与卡片：`var(--dsw-alias-bg-layer-1)`
     - 次级表面与输入框：`var(--dsw-alias-bg-layer-2)`
     - 分割线：`var(--dsw-alias-border-l1)`、强调线：`var(--dsw-alias-border-l2)`
     - 主文字：`var(--dsw-alias-label-primary)`、副文字：`var(--dsw-alias-label-secondary)`
   - ⚠️ **弹窗背景禁忌**：模态弹窗卡片背景必须采用 `var(--dsw-alias-bg-layer-1)`，**严禁使用 `--dsw-alias-bg-overlay`**（其在暗色主题下被宿主固定为浅灰 `#61666b`，会导致白字发虚看不清）。
3. **按钮高对比度原则**：
   - 主操作按钮（Primary Action）统一采用稳定高对比度的蓝色（`#2563eb`）搭配纯白文字（`#ffffff`），确保在任何深色、浅色主题下对比度均在 **5:1 以上**，杜绝“白底白字”。
   - 次要按钮采用 `var(--dsw-alias-bg-layer-2)` + `var(--dsw-alias-border-l2)` + `var(--dsw-alias-label-primary)`。
4. **阅读模式优先 (View Mode First)**：
   - 素材详情（分镜解析、音频提示、基础信息）**默认必须处于正常阅读浏览状态**，展示优美的排版段落、标签与小徽标，严禁默认将满屏输入框直接糊在用户眼前。
   - 用户必须通过点击明确的 **【✏️ 编辑】** 按钮才进入可修改表单，保存或取消后即刻恢复清爽阅读模式。
5. **操作菜单收敛原则 (More Menu `···`)**：
   - 目录项和素材卡片上不应直接常驻刺眼的红色删除按钮，统一收纳在 **`···` (更多操作)** 弹出菜单中（包含重命名、移动到分类、AI 重新切分、移出素材库）。
6. **文件 / 目录选择器统一原则**：
   - 任何「导入」「选择目录」入口都必须使用 `src/client/10-shared-ui.js` 里的共用浏览外壳：`renderBrowserShortcuts`（磁盘与常用位置）、`renderBrowserPathBar`（上一级与当前路径）、`browserPanelStyle`（列表面板）、`renderBrowserFolderRow`（目录行）、`renderBrowserEmpty`，状态用 `useDirectoryBrowser` + `renderAssetImportDialog` + `renderImportMethodTabs`。
   - **禁止**再写一个只接受绝对路径的输入框充当导入入口，也禁止各库各写一套浏览器——视频库与图片库必须长得一样、行为一样。

---

## 五、面向 AI Agent 的交互与工具调用指南

在 DSH 视频/媒体工作流中，素材发现与标注管理在插件工具中完成；创意讨论、最终选曲和时间线迭代仍由当前 DSH 会话 Agent 负责。音乐分析由本地 DSP 完成，输出 BPM/半速倍速候选、1/4 拍网格、小节强拍、段落结构和切点候选；不使用图像模型，也不把频谱图发给模型。

1. **找素材与素材证据**：
   - 使用 `media_center_search_shots` 搜索镜头，并用 `media_center_get_video({ video_id, include_shots:true, include_audio:true })` 查看完整分镜标注与时间范围；必要时先查看故事板或使用单片段精读候选。
   - 如果用户要求导入多个文件夹，使用视频资产库的“导入文件夹”浏览器多选当前目录的直接子文件夹；系统会将其建在左侧当前选中素材分类下，并递归导入所选目录中的视频。Agent 工具 `media_center_import_subfolders` 只能传用户明确选定的目录，不能猜测本地路径。
   - 分镜是既有文字标注，不代表本轮 AI 已观看原片；请在会话中如实标明未核验的内容。
2. **音乐与测量**：
   - 使用 `media_center_music_list` 检索本地音乐，`media_center_music_analyze` 分析整首音频（最多600秒）。返回 `bpm`、`tempo_candidates`、`beats.quarter_times`（1/4 拍网格）、`beats.downbeats`、`sections` 和 `cut_candidates`。
   - BPM、拍点、小节和段落都是 DSP 估计值；半速/倍速候选必须如实展示，不能声称是乐谱真值。拍点由动态规划节拍跟踪给出，会跟随局部变速，因此相邻拍间隔不是固定值；不要把它描述成恒定节拍的刚性网格。`cut_candidates` 只是建议，不得自动写入项目时间线。
   - 不再有 `media_center_edit_music_confirm_beats`、`media_center_edit_music_set_styles` 或 `media_center_edit_music_spectrogram_interpret`。不要调用图像模型分析音乐，也不要再引用频谱图图片。
   - Jamendo 只搜索元数据；它不是授权验证或自动下载。只有用户明确确认个人用途后，才能用 `media_center_music_confirm_personal` 记录其声明。
3. **会话内反复编排**：
   - Agent 在对话中根据用户创作需求、候选镜头、真实音乐元数据/测量摘要提出想法；展示后接受反馈并修改。此阶段不调用插件内的 AI 规划器，因为该规划器已移除。
   - 形成 EditProject v1 时，视频与音乐 source 只引用素材库 ID（不传绝对路径）；时间线使用项目整数帧，视频片段必须提供现有 `shot_id` 或连续 `shot_ids` 证据，音乐必须为一条且含权利状态声明。不要把 DSP 估计的拍点写成“已确认拍点”；可用 `media_center_project_compose` 按有序分镜自动计算时间线和帧边界，减少手工帧计算。
4. **预览与用户授权保存**：
   - 调用 `media_center_project_preview({ project })` 让插件核验工程结构、来源 ID、分镜范围、音乐成员、文件可用性和预览时源/标注快照。项目暂不持久化；工具返回规范化项目、警告和预览 ID。
   - 在 DSH 会话中向用户展示完整规范化项目和警告；只有用户明确要求保存后，才调用 `media_center_project_save({ preview_id, confirmed:true })`。保存只能提交该服务端预览 ID，不能替换内容。
   - 保存后的项目会出现在“项目库”，可用 `media_center_project_list` 查询、`media_center_project_update` 修订，或用 `media_center_project_export` 按项目 ID 导出 `.prproj` / FCPXML / Premiere XML，并可指定本机绝对导出目录。`.prproj` 依赖本机 Python 3 + `py-premiere`；剪映对导入格式的实际兼容性仍需用户验证，不得承诺直接打开。
