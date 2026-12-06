// video — 视频库主工作台：目录树、网格、详情、批处理、设置与导入弹窗
    function MediaCenterWorkbench() {
      // Responsive state (mobile: < 840px)
      const isMobile = useIsMobile(840);
      const [mobileTab, setMobileTab] = useState('videos'); // 'folders' | 'videos' | 'detail'

      // Left sidebar resizable width (desktop)
      const [sidebarWidth, setSidebarWidth] = useState(260);
      const isDraggingRef = useRef(false);

      // Folder collapse state
      const [collapsedFolderIds, setCollapsedFolderIds] = useState(new Set());

      // Data state
      const [status, setStatus] = useState(null);
      const [folders, setFolders] = useState([]);
      const [videos, setVideos] = useState([]);
      const [videoTotal, setVideoTotal] = useState(0);
      const [loadingMoreVideos, setLoadingMoreVideos] = useState(false);
      const [selectedFolderId, setSelectedFolderId] = useState(null);
      const [selectedVideo, setSelectedVideo] = useState(null);
      const [previewInfo, setPreviewInfo] = useState(null);
      const [loading, setLoading] = useState(false);
      const [searchQuery, setSearchQuery] = useState('');
      const [statusFilter, setStatusFilter] = useState('');
      const viewRef = useRef({ folderId: null, query: '', status: '', videoId: null });
      const requestVersions = useRef({ folders: 0, videos: 0, detail: 0 });
      const editingRef = useRef(false);
      const [sortRule, setSortRule] = useState(() => {
        try {
          return validateSortRule(window.localStorage.getItem(SORT_STORAGE_KEY));
        } catch {
          return DEFAULT_SORT_RULE;
        }
      });
      const sortRuleRef = useRef(sortRule);
      sortRuleRef.current = sortRule;

      const parseSortRule = (rule) => {
        const validatedRule = validateSortRule(rule);
        const lastUnderscore = validatedRule.lastIndexOf('_');
        const field = validatedRule.slice(0, lastUnderscore);
        const dir = validatedRule.slice(lastUnderscore + 1);
        return { sortBy: field, sortDir: dir };
      };

      // Batch selection state
      const [selectedVideoIds, setSelectedVideoIds] = useState(new Set());
      const [showBatchMoveModal, setShowBatchMoveModal] = useState(false);
      const [batchTargetFolderId, setBatchTargetFolderId] = useState('');

      // UI state
      const [activeTab, setActiveTab] = useState('shots'); // 'shots' | 'audio' | 'meta'
      const [showSettingsModal, setShowSettingsModal] = useState(false);
      const [cacheUsage, setCacheUsage] = useState(null);
      const [cacheBusy, setCacheBusy] = useState(false);
      const [activeLibrary,setActiveLibrary]=useState('video');
      const [showScanModal, setShowScanModal] = useState(false);
      const [showNewFolderModal, setShowNewFolderModal] = useState(false);

      // Folder Action Popup state
      const [activeFolderMenuId, setActiveFolderMenuId] = useState(null);
      const [renamingFolder, setRenamingFolder] = useState(null); // { id, name }
      const [newSubFolderParentId, setNewSubFolderParentId] = useState(null);

      // Video Card Action Popup state
      const [activeVideoMenuId, setActiveVideoMenuId] = useState(null);
      const [summaryVideoId, setSummaryVideoId] = useState(null);
      const [summaryAnchor, setSummaryAnchor] = useState(null);
      const [singleMoveVideoId, setSingleMoveVideoId] = useState(null);

      // Import Loading state (Prevents repeated submission and gives immediate feedback)
      const [isImporting, setIsImporting] = useState(false);
      const importLockRef = useRef(false);
      const [importNotice, setImportNotice] = useState('');
      const [importProgress, setImportProgress] = useState(() => {
        try {
          const id = window.sessionStorage.getItem('dsh-media-center-active-import');
          if (id) return { id, status: 'running' };
          const pending = JSON.parse(window.localStorage.getItem('dsh-media-center-pending-import') || 'null');
          if (pending?.url) return { status: 'interrupted', total: null };
          return null;
        } catch { return null; }
      });
      const [pendingImport, setPendingImport] = useState(() => {
        try { return JSON.parse(window.localStorage.getItem('dsh-media-center-pending-import') || 'null'); } catch { return null; }
      });

      // AI Analysis Running States
      const [aiAnalyzingId, setAiAnalyzingId] = useState(null);
      const [isBatchAiAnalyzing, setIsBatchAiAnalyzing] = useState(false);
      const [showBatchAiScopeModal, setShowBatchAiScopeModal] = useState(false);
      const [batchAiScope, setBatchAiScope] = useState('unanalyzed');

      // Editing states for Right Panel
      const [isEditingShots, setIsEditingShots] = useState(false);
      const [isEditingAudio, setIsEditingAudio] = useState(false);
      const [isEditingMeta, setIsEditingMeta] = useState(false);
      editingRef.current = isEditingShots || isEditingAudio || isEditingMeta;

      const [editingMeta, setEditingMeta] = useState(null);
      const [editingShots, setEditingShots] = useState([]);
      const [editingAudio, setEditingAudio] = useState(null);
      const [newTagInput, setNewTagInput] = useState('');

      // Per-shot deep-analysis drafts are kept separate from editable shot data.
      const [shotRuns, setShotRuns] = useState({});
      const [openShotRun, setOpenShotRun] = useState({});
      const [shotRunLoading, setShotRunLoading] = useState({});
      const [shotRunError, setShotRunError] = useState({});
      const [shotSelectedFields, setShotSelectedFields] = useState({});
      const [applyingShotRun, setApplyingShotRun] = useState(null);
      const shotLocksRef = useRef(new Set());
      const shotRunVersionsRef = useRef({});
      const applyingShotRunRef = useRef(null);
      const [shotPrompt, setShotPrompt] = useState('');
      const [shotDefaultPrompt, setShotDefaultPrompt] = useState('');
      const [shotPromptError, setShotPromptError] = useState('');
      const [shotPromptLoaded, setShotPromptLoaded] = useState(false);
      const shotPromptInitialRef = useRef('');
      const shotPromptVersionRef = useRef(0);

      // Form & Browser states
      const [ffmpegInput, setFfmpegInput] = useState('');
      const [ffprobeInput, setFfprobeInput] = useState('');
      const [scanDirPath, setScanDirPath] = useState('');
      const [newFolderName, setNewFolderName] = useState('');
      const [newFolderParentId, setNewFolderParentId] = useState('');

      // AI Settings form states
      const [aiBaseUrlInput, setAiBaseUrlInput] = useState('');
      const [aiApiKeyInput, setAiApiKeyInput] = useState('');
      const [aiModelInput, setAiModelInput] = useState('');
      const [aiReasoningInput, setAiReasoningInput] = useState('');
      const [aiConcurrency, setAiConcurrency] = useState(3);
      const [aiRetryCount, setAiRetryCount] = useState(1);
      const [settingsSection, setSettingsSection] = useState('general');
      const [aiMode, setAiMode] = useState('dsh');
      const [aiProviderInput, setAiProviderInput] = useState('');
      const [aiProviders, setAiProviders] = useState([]);
      const [aiCatalogWarning, setAiCatalogWarning] = useState('');
      const [aiPromptTemplate, setAiPromptTemplate] = useState('');
      const [defaultPromptText, setDefaultPromptText] = useState('');

      // Visual Filesystem Browser state (supports multi-selection)
      const [importTab, setImportTab] = useState('browse'); // 'browse' | 'manual'
      const [browserData, setBrowserData] = useState(null);
      const [browserLoading, setBrowserLoading] = useState(false);
      const [selectedBrowserFiles, setSelectedBrowserFiles] = useState(new Set()); // Set of selected filePaths
      const [selectedBrowserFolders, setSelectedBrowserFolders] = useState(new Set()); // Set of checked child folder paths

      // Workbench root & Video Player refs
      const workbenchRef = useRef(null);
      const videoRef = useRef(null);
      const selectedVideoIdRef = useRef(null);

      // Close open context menus on global click
      useEffect(() => {
        const handleClickOutside = () => {
          setActiveFolderMenuId(null);
          setActiveVideoMenuId(null);
        };
        window.addEventListener('click', handleClickOutside);
        return () => window.removeEventListener('click', handleClickOutside);
      }, []);

      // Sidebar drag-to-resize listener with accurate relative clientX calculation
      useEffect(() => {
        const handleMouseMove = (e) => {
          if (!isDraggingRef.current || !workbenchRef.current) return;
          const rect = workbenchRef.current.getBoundingClientRect();
          // Accurately calculate relative position from workbench left edge!
          const relativeX = e.clientX - rect.left;
          const newW = Math.max(180, Math.min(600, relativeX));
          setSidebarWidth(newW);
        };
        const handleMouseUp = () => {
          if (isDraggingRef.current) {
            isDraggingRef.current = false;
            document.body.style.userSelect = '';
          }
        };
        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);
        return () => {
          window.removeEventListener('mousemove', handleMouseMove);
          window.removeEventListener('mouseup', handleMouseUp);
        };
      }, []);

      // Flatten folder list for dropdowns
      const flatFolderList = useMemo(() => {
        const list = [];
        const traverse = (items, prefix = '') => {
          for (const item of items) {
            const label = prefix ? `${prefix} / ${item.name}` : item.name;
            list.push({ id: item.id, name: label });
            if (item.children && item.children.length > 0) {
              traverse(item.children, label);
            }
          }
        };
        traverse(folders);
        return list;
      }, [folders]);

      // Currently selected folder object
      const currentSelectedFolder = useMemo(() => {
        if (!selectedFolderId) return null;
        const findNode = (items) => {
          for (const item of items) {
            if (item.id === selectedFolderId) return item;
            if (item.children && item.children.length > 0) {
              const res = findNode(item.children);
              if (res) return res;
            }
          }
          return null;
        };
        return findNode(folders);
      }, [folders, selectedFolderId]);

      // 1. Load System Status
      const loadStatus = async () => {
        try {
          const res = await apiFetch('/api/media-center/status');
          const data = await res.json();
          if (data.success) {
            setStatus(data);
            if (data.settings) {
              setFfmpegInput(data.settings.ffmpeg_path || '');
              setFfprobeInput(data.settings.ffprobe_path || '');
            }
          }
        } catch (e) {
          console.error('Failed to load status', e);
        }
      };

      // 2. Load Folder Tree
      const loadFolders = async () => {
        const version = ++requestVersions.current.folders;
        try {
          const res = await apiFetch('/api/media-center/folders');
          const data = await res.json();
          if (data.success && version === requestVersions.current.folders) {
            setFolders(data.folders || []);
          }
        } catch (e) {
          console.error('Failed to load folders', e);
        }
      };

      // 3. Load Videos
      const loadVideos = async (folderId, query, status, sBy = null, sDir = null) => {
        viewRef.current = { ...viewRef.current, folderId, query, status };
        const version = ++requestVersions.current.videos;
        const detailVersion = requestVersions.current.detail;
        setLoading(true);
        try {
          const parsedSort = parseSortRule(sortRuleRef.current);
          const finalSortBy = sBy !== null ? sBy : parsedSort.sortBy;
          const finalSortDir = sDir !== null ? sDir : parsedSort.sortDir;

          let url = '/api/media-center/videos?limit=200';
          if (folderId) url += `&folder_id=${encodeURIComponent(folderId)}`;
          if (query) url += `&query=${encodeURIComponent(query)}`;
          if (status) url += `&status=${encodeURIComponent(status)}`;
          if (finalSortBy) url += `&sort_by=${encodeURIComponent(finalSortBy)}`;
          if (finalSortDir) url += `&sort_dir=${encodeURIComponent(finalSortDir)}`;
          const res = await apiFetch(url);
          const data = await res.json();
          if (data.success && version === requestVersions.current.videos) {
            setVideos(data.videos || []);
            setVideoTotal(Number(data.total) || (data.videos || []).length);
            const currentId = viewRef.current.videoId;
            const missing = !currentId || !data.videos.some(v => v.id === currentId);
            if (missing && !editingRef.current && detailVersion === requestVersions.current.detail) {
              if (data.videos.length && !isMobile) {
                loadVideoDetail(data.videos[0].id);
              } else if (!data.videos.length) {
                viewRef.current.videoId = null;
                ++requestVersions.current.detail;
                setSelectedVideo(null);
              }
            }
          }
        } catch (e) {
          console.error('Failed to load videos', e);
        } finally {
          if (version === requestVersions.current.videos) setLoading(false);
        }
      };

      // 3.1 Load the next page of videos
      const loadMoreVideos = async () => {
        if (loadingMoreVideos || videos.length >= videoTotal) return;
        const view = { ...viewRef.current };
        const offset = videos.length;
        const parsedSort = parseSortRule(sortRuleRef.current);
        setLoadingMoreVideos(true);
        try {
          let url = `/api/media-center/videos?limit=200&offset=${offset}`;
          if (view.folderId) url += `&folder_id=${encodeURIComponent(view.folderId)}`;
          if (view.query) url += `&query=${encodeURIComponent(view.query)}`;
          if (view.status) url += `&status=${encodeURIComponent(view.status)}`;
          if (parsedSort.sortBy) url += `&sort_by=${encodeURIComponent(parsedSort.sortBy)}`;
          if (parsedSort.sortDir) url += `&sort_dir=${encodeURIComponent(parsedSort.sortDir)}`;
          const res = await apiFetch(url);
          const data = await res.json();
          if (view.folderId !== viewRef.current.folderId || view.query !== viewRef.current.query || view.status !== viewRef.current.status) return;
          if (data.success) {
            setVideoTotal(Number(data.total) || 0);
            setVideos(current => {
              const known = new Set(current.map(v => v.id));
              return [...current, ...(data.videos || []).filter(v => !known.has(v.id))];
            });
          }
        } catch (e) {
          console.error('Failed to load more videos', e);
        } finally {
          setLoadingMoreVideos(false);
        }
      };

      // 4. Load Single Video Detail and sync editing form
      const loadVideoDetail = async (videoId, silent = false) => {
        if (silent && (editingRef.current || viewRef.current.videoId !== videoId)) return;
        if (!silent) viewRef.current.videoId = videoId;
        const version = ++requestVersions.current.detail;
        try {
          const res = await apiFetch(`/api/media-center/videos/${videoId}`);
          const data = await res.json();
          if (data.success && data.video && version === requestVersions.current.detail &&
              viewRef.current.videoId === videoId && (!silent || !editingRef.current)) {
            setSelectedVideo(data.video);
            setEditingMeta({
              file_name: data.video.file_name,
              folder_id: data.video.folder_id || '',
              summary: data.video.summary || '',
              user_notes: data.video.user_notes || '',
              tags: Array.isArray(data.video.tags) ? [...data.video.tags] : []
            });
            setEditingShots(Array.isArray(data.video.shots) ? JSON.parse(JSON.stringify(data.video.shots)) : []);
            setEditingAudio(data.video.audio ? JSON.parse(JSON.stringify(data.video.audio)) : {
              bpm: null, bgm_type: '无', bgm_mood: '自然', transcripts: []
            });
            setIsEditingShots(false);
            setIsEditingAudio(false);
            setIsEditingMeta(false);
            if (isMobile && !silent) {
              setMobileTab('detail');
            }
          }
        } catch (e) {
          console.error('Failed to load video detail', e);
        }
      };

      const refreshCurrentView = async () => {
        const current = viewRef.current;
        await Promise.all([
          loadFolders(),
          loadVideos(current.folderId, current.query, current.status),
          current.videoId ? loadVideoDetail(current.videoId, true) : Promise.resolve()
        ]);
      };
      const refreshCurrentViewRef = useRef(refreshCurrentView);
      refreshCurrentViewRef.current = refreshCurrentView;

      useEffect(() => {
        if (!importProgress?.id || !['queued', 'running', 'initializing', 'scanning', 'importing', 'storyboarding'].includes(importProgress.status)) return;
        let cancelled = false, timer;
        importLockRef.current = true;
        setIsImporting(true);
        const poll = async () => {
          try {
            const response = await apiFetch(`/api/media-center/import-jobs/${encodeURIComponent(importProgress.id)}`);
            if (response.status === 404) {
              if (!cancelled) {
                setImportProgress({ status: 'interrupted', error: '后台任务已不可查询；可从此处继续本次导入。' });
                importLockRef.current = false; setIsImporting(false);
                try { window.sessionStorage.removeItem('dsh-media-center-active-import'); } catch {}
                await refreshCurrentViewRef.current();
              }
              return;
            }
            const data = await response.json();
            if (!response.ok || !data.success || !data.job) throw new Error(data.error || '无法读取导入进度');
            if (cancelled) return;
            setImportProgress(data.job);
            const active = ['queued', 'running', 'initializing', 'scanning', 'importing', 'storyboarding'].includes(data.job.status);
            if (!active) {
              importLockRef.current = false; setIsImporting(false);
              try { window.sessionStorage.removeItem('dsh-media-center-active-import'); } catch {}
              if (['completed', 'completed_with_errors'].includes(data.job.status)) clearPendingImport();
            }
            await refreshCurrentViewRef.current();
            if (!cancelled && active) timer = setTimeout(poll, 1200);
          } catch (error) {
            if (!cancelled) { setImportProgress(current => ({ ...current, status: 'connection_error', error: error.message || '无法读取导入进度；任务可能仍在后台运行。' })); }
          }
        };
        timer = setTimeout(poll, 500);
        return () => { cancelled = true; clearTimeout(timer); };
      }, [importProgress?.id, importProgress?.status]);

      useEffect(() => {
        if (!videos.some(v => ['pending', 'generating'].includes(v.storyboard_status))) return;
        const timer = setInterval(() => { refreshCurrentViewRef.current(); }, 3000);
        return () => clearInterval(timer);
      }, [videos]);

      useEffect(() => {
        if (!summaryVideoId) return;
        const hide = () => { setSummaryVideoId(null); setSummaryAnchor(null); };
        window.addEventListener('scroll', hide, true);
        window.addEventListener('resize', hide);
        return () => { window.removeEventListener('scroll', hide, true); window.removeEventListener('resize', hide); };
      }, [summaryVideoId]);

      useEffect(() => {
        selectedVideoIdRef.current = selectedVideo?.id || null;
      }, [selectedVideo?.id]);

      useEffect(() => {
        const id = selectedVideo?.id;
        setPreviewInfo(null);
        if (!id) return;
        let cancelled = false;
        apiFetch(`/api/media-center/videos/${encodeURIComponent(id)}/preview`)
          .then(response => response.json())
          .then(data => {
            if (cancelled || !data.success) return;
            if (data.preview?.required && canPlayHevcDirectly(data.preview)) {
              setPreviewInfo({ ...data.preview, required: false, status: 'direct' });
              return;
            }
            setPreviewInfo(data.preview);
          })
          .catch(() => { if (!cancelled) setPreviewInfo({ required: false, status: 'unknown' }); });
        return () => { cancelled = true; };
      }, [selectedVideo?.id, selectedVideo?.codec]);

      const loadCacheUsage = async () => {
        try {
          const response = await apiFetch('/api/media-center/cache');
          const data = await response.json();
          if (data.success) setCacheUsage(data.usage || null);
        } catch {}
      };
      const clearPluginCache = async (scope) => {
        if (cacheBusy) return;
        if (!window.confirm(scope === 'previews' ? '仅清理兼容预览缓存？源视频与故事板不受影响。' : '清理故事板、预览、关键帧和音乐特征缓存？源视频不受影响，故事板需要重新生成。')) return;
        setCacheBusy(true);
        try {
          const response = await apiFetch('/api/media-center/cache/clear', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scope }) });
          const data = await response.json();
          if (!response.ok || !data.success) throw new Error(data.error || '清理缓存失败');
          setCacheUsage(data.usage || null);
          await refreshCurrentViewRef.current();
        } catch (error) { alert('清理缓存失败：' + (error.message || '未知错误')); }
        finally { setCacheBusy(false); }
      };

      // 5. Load AI Settings
      const loadAiCatalog = async () => {
        try {
          const response = await apiFetch('/api/media-center/ai-models');
          const catalog = await response.json();
          if (!response.ok || !catalog.success) throw new Error('无法加载 DSH 模型列表');
          setAiProviders(catalog.providers || []);
          setAiCatalogWarning(catalog.errors?.length ? '部分服务商的模型列表获取失败，请检查 DSH 模型配置。' : '');
        } catch (e) {
          setAiCatalogWarning('无法获取 DSH 模型列表：' + e.message);
        }
      };
      const loadAiSettings = async () => {
        try {
          const res = await apiFetch('/api/media-center/ai-settings');
          const data = await res.json();
          if (data.success) {
            setAiMode(data.mode || 'dsh');
            setAiProviderInput(data.provider || '');
            setAiBaseUrlInput(data.base_url || '');
            setAiModelInput(data.model || '');
            setAiReasoningInput(data.reasoning_effort || '');
            setAiConcurrency(Number(data.concurrency) || 3);
            setAiRetryCount(data.retry_count == null ? 1 : Number(data.retry_count));
            setAiPromptTemplate(data.custom_prompt || data.default_prompt || '');
            setDefaultPromptText(data.default_prompt || '');
          }
          await loadAiCatalog();
        } catch (e) {
          setAiCatalogWarning('无法获取 DSH 模型列表：' + e.message);
        }
      };

      const loadShotAnalysisSettings = async () => {
        const version = ++shotPromptVersionRef.current;
        setShotPromptLoaded(false);
        setShotPromptError('');
        try {
          const response = await apiFetch('/api/media-center/shot-analysis-settings');
          const data = await response.json();
          if (!response.ok || !data.success || typeof data.prompt !== 'string' || typeof data.default_prompt !== 'string') {
            throw new Error(data.error || '无法读取镜头深度分析提示词');
          }
          if (version !== shotPromptVersionRef.current) return;
          setShotPrompt(data.prompt);
          setShotDefaultPrompt(data.default_prompt);
          shotPromptInitialRef.current = data.prompt;
          setShotPromptLoaded(true);
        } catch (error) {
          if (version === shotPromptVersionRef.current) setShotPromptError(error.message || '读取提示词失败');
        }
      };
      const saveShotAnalysisSettings = async () => {
        if (!shotPromptLoaded) throw new Error('镜头深度分析提示词尚未加载，未保存设置');
        if (shotPrompt === shotPromptInitialRef.current) return;
        const response = await apiFetch('/api/media-center/shot-analysis-settings', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: shotPrompt })
        });
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.error || '保存镜头深度分析提示词失败');
        shotPromptInitialRef.current = shotPrompt;
      };

      // 6. Load Local Filesystem Directory for Browser
      const loadBrowseDir = async (dirPath) => {
        setBrowserLoading(true);
        setSelectedBrowserFiles(new Set());
        setSelectedBrowserFolders(new Set());
        try {
          const url = dirPath
            ? `/api/media-center/fs/browse?dir=${encodeURIComponent(dirPath)}`
            : `/api/media-center/fs/browse`;
          const res = await apiFetch(url);
          const data = await res.json();
          if (data.success) {
            setBrowserData(data);
            setScanDirPath(data.current_path);
          }
        } catch (e) {
          console.error('Failed to browse directory', e);
        } finally {
          setBrowserLoading(false);
        }
      };

      // Toggle select for one video file in browser
      const toggleBrowserFile = (filePath) => {
        const next = new Set(selectedBrowserFiles);
        if (next.has(filePath)) next.delete(filePath);
        else next.add(filePath);
        setSelectedBrowserFiles(next);
        setSelectedBrowserFolders(new Set());
      };

      // Toggle select all video files in current browsing directory
      const toggleSelectAllBrowserFiles = () => {
        const allFiles = (browserData && browserData.video_files) || [];
        if (allFiles.length === 0) return;
        setSelectedBrowserFolders(new Set());
        if (selectedBrowserFiles.size === allFiles.length) {
          setSelectedBrowserFiles(new Set());
        } else {
          setSelectedBrowserFiles(new Set(allFiles.map(f => f.path)));
        }
      };
      const toggleBrowserFolder = folderPath => {
        const next=new Set(selectedBrowserFolders);
        if(next.has(folderPath))next.delete(folderPath);
        else {if(next.size>=50){alert('一次最多选择 50 个子文件夹。');return;}next.add(folderPath);}
        setSelectedBrowserFolders(next);
        setSelectedBrowserFiles(new Set());
      };
      const toggleSelectAllBrowserFolders = () => {
        const folders=browserData?.folders||[];
        if(!folders.length)return;
        if(folders.length>50){alert('当前目录子文件夹超过 50 个，请手动选择需要导入的文件夹。');return;}
        setSelectedBrowserFiles(new Set());
        setSelectedBrowserFolders(selectedBrowserFolders.size===folders.length?new Set():new Set(folders.map(folder=>folder.path)));
      };

      useEffect(() => {
        loadStatus();
        loadFolders();
        loadVideos(null, '', '');
        loadAiSettings();
      }, []);

      useEffect(() => {
        if (!isBatchAiAnalyzing && !isImporting && !aiAnalyzingId) return;
        let stopped = false;
        let timer;
        const poll = async () => {
          await refreshCurrentViewRef.current();
          if (!stopped) timer = setTimeout(poll, 2000);
        };
        timer = setTimeout(poll, 700);
        return () => { stopped = true; clearTimeout(timer); };
      }, [isBatchAiAnalyzing, isImporting, aiAnalyzingId]);

      const handleFolderSelect = (folderId) => {
        setSelectedFolderId(folderId);
        setSelectedVideoIds(new Set());
        loadVideos(folderId, searchQuery, statusFilter);
        if (isMobile) {
          setMobileTab('videos');
        }
      };

      // Toggle folder collapse
      const toggleFolderCollapse = (folderId, e) => {
        e.stopPropagation();
        const next = new Set(collapsedFolderIds);
        if (next.has(folderId)) next.delete(folderId);
        else next.add(folderId);
        setCollapsedFolderIds(next);
      };

      const hasActiveShotAnalysis = shotId => shotLocksRef.current.has(shotId) ||
        (shotRuns[shotId] || []).some(run => run.status === 'running' || run.status === 'queued');
      const shotAnalysisUrl = (videoId, shotId, suffix) =>
        `/api/media-center/videos/${encodeURIComponent(videoId)}/shots/${encodeURIComponent(shotId)}/${suffix}`;
      const loadShotRuns = async (videoId, shotId) => {
        const version = (shotRunVersionsRef.current[shotId] || 0) + 1;
        shotRunVersionsRef.current[shotId] = version;
        setShotRunLoading(current => ({ ...current, [shotId]: true }));
        setShotRunError(current => ({ ...current, [shotId]: '' }));
        try {
          const response = await apiFetch(shotAnalysisUrl(videoId, shotId, 'deep-analyses'));
          const data = await response.json();
          if (!response.ok || !data.success || !Array.isArray(data.runs)) throw new Error(data.error || '读取分析记录失败');
          if (shotRunVersionsRef.current[shotId] === version) setShotRuns(current => ({ ...current, [shotId]: data.runs }));
        } catch (error) {
          if (shotRunVersionsRef.current[shotId] === version) setShotRunError(current => ({ ...current, [shotId]: error.message || '读取分析记录失败' }));
        } finally {
          if (shotRunVersionsRef.current[shotId] === version) setShotRunLoading(current => ({ ...current, [shotId]: false }));
        }
      };
      const handleShotDeepAnalysis = async (videoId, shotId) => {
        if (!videoId || !shotId || editingRef.current || hasActiveShotAnalysis(shotId) || applyingShotRunRef.current) return;
        shotLocksRef.current.add(shotId);
        const version = (shotRunVersionsRef.current[shotId] || 0) + 1;
        shotRunVersionsRef.current[shotId] = version;
        setOpenShotRun(current => ({ ...current, [shotId]: true }));
        setShotRunLoading(current => ({ ...current, [shotId]: true }));
        setShotRunError(current => ({ ...current, [shotId]: '' }));
        try {
          const response = await apiFetch(shotAnalysisUrl(videoId, shotId, 'deep-analysis'), { method: 'POST' });
          const data = await response.json();
          if (!response.ok || !data.success || !data.run) throw new Error(data.error || '镜头分析失败');
          if (shotRunVersionsRef.current[shotId] === version) {
            setShotRuns(current => ({ ...current, [shotId]: [data.run, ...(current[shotId] || []).filter(run => run.id !== data.run.id)] }));
            setShotSelectedFields(current => ({ ...current, [data.run.id]: [] }));
          }
        } catch (error) {
          if (shotRunVersionsRef.current[shotId] === version) setShotRunError(current => ({ ...current, [shotId]: error.message || '镜头分析失败' }));
        } finally {
          shotLocksRef.current.delete(shotId);
          if (shotRunVersionsRef.current[shotId] === version) setShotRunLoading(current => ({ ...current, [shotId]: false }));
        }
      };
      const handleApplyShotRun = async (videoId, shot, run, fields) => {
        if (!fields.length || editingRef.current || applyingShotRunRef.current || hasActiveShotAnalysis(shot.id) ||
            !run?.baseline || fields.some(field => !Object.hasOwn(run.baseline, field) || JSON.stringify(run.baseline[field] ?? null) !== JSON.stringify(shot[field] ?? null)) ||
            viewRef.current.videoId !== videoId || !run?.id || run.status !== 'completed' ||
            !shotRunBoundaryMatches(run, shot)) return;
        applyingShotRunRef.current = run.id;
        setApplyingShotRun(run.id);
        setShotRunError(current => ({ ...current, [shot.id]: '' }));
        try {
          const response = await apiFetch(`/api/media-center/shot-analysis/${encodeURIComponent(run.id)}/apply`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields })
          });
          const data = await response.json();
          if (!response.ok || !data.success) throw new Error(data.error || '应用分析结果失败');
          setShotSelectedFields(current => ({ ...current, [run.id]: [] }));
          if (viewRef.current.videoId === videoId && !editingRef.current) await loadVideoDetail(videoId, true);
          await loadShotRuns(videoId, shot.id);
        } catch (error) {
          setShotRunError(current => ({ ...current, [shot.id]: error.message || '应用分析结果失败' }));
        } finally {
          applyingShotRunRef.current = null;
          setApplyingShotRun(null);
        }
      };

      const renderShotAnalysis = (shot, videoId) => {
        const runs = shotRuns[shot.id] || [];
        const error = shotRunError[shot.id];
        const loading = shotRunLoading[shot.id];
        return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '1px solid var(--dsw-alias-border-l1)', paddingTop: '8px', minWidth: 0 } },
          loading && h('div', { role: 'status', style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } },
            shotLocksRef.current.has(shot.id) ? '镜头分析中，请稍候；不会自动修改原有标注。' : '正在读取镜头分析记录…'),
          error && h('div', { role: 'alert', style: { fontSize: '11px', color: 'var(--dsw-alias-label-primary)' } }, `镜头分析：${error}`),
          !loading && !runs.length && !error && h('div', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, '暂无镜头深度分析记录。'),
          runs.map(run => {
            const candidate = run.candidate && typeof run.candidate === 'object' ? run.candidate : {};
            const baseline = run.baseline && typeof run.baseline === 'object' ? run.baseline : null;
            const selected = shotSelectedFields[run.id] || [];
            const boundaryStale = !shotRunBoundaryMatches(run, shot);
            const conflictFields = selected.filter(field => !baseline || !Object.hasOwn(baseline, field) || JSON.stringify(baseline[field] ?? null) !== JSON.stringify(shot[field] ?? null));
            const audit = run.audit || {};
            const tokenValue = v => v === null || v === undefined ? '未提供' : String(v);
            return h('section', { key: run.id, style: { border: '1px solid var(--dsw-alias-border-l1)', backgroundColor: 'var(--dsw-alias-bg-layer-1)', borderRadius: '6px', padding: '8px', display: 'flex', flexDirection: 'column', gap: '7px', minWidth: 0 } },
              h('div', { style: { fontSize: '12px', fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } },
                `镜头精读 · ${run.status === 'completed' ? '已生成候选' : run.status === 'applied' ? '已应用' : run.status === 'failed' ? '分析失败' : run.status === 'running' ? '分析中' : (run.status || '状态未知')}`),
              h('div', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } },
                `分析范围：${run.start_time ?? '未知'} – ${run.end_time ?? '未知'} 秒；当前范围：${shot.start_time} – ${shot.end_time} 秒`),
              boundaryStale && h('div', { role: 'alert', style: { fontSize: '11px', color: 'var(--dsw-alias-label-primary)' } }, '此结果的时间范围与当前镜头不一致或无法确认，不能应用；请重新分析。'),
              run.status === 'applied' && h('div', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } },
                `已应用字段：${Array.isArray(run.applied_fields) && run.applied_fields.length ? run.applied_fields.map(field => SHOT_ANALYSIS_FIELDS.find(([key]) => key === field)?.[1] || field).join('、') : '未提供'}`),
              run.error_message && h('div', { role: 'alert', style: { fontSize: '11px', color: 'var(--dsw-alias-label-primary)' } }, `失败原因：${run.error_message}`),
              run.storyboard_path && run.id && h('img', { src: `/api/media-center/shot-analysis/${encodeURIComponent(run.id)}/storyboard`, alt: '镜头采样故事板', style: { display: 'block', width: '100%', height: 'auto', borderRadius: '4px' } }),
              Array.isArray(run.sample_times) && run.sample_times.length > 0 && h('div', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)', overflowWrap: 'anywhere' } }, `采样时间（原视频秒数）：${run.sample_times.map(t => typeof t === 'number' ? t.toFixed(2) : String(t)).join('、')}`),
              (run.status === 'completed' || run.status === 'applied') && SHOT_ANALYSIS_FIELDS.filter(([field]) => Object.hasOwn(candidate, field)).map(([field, label]) => {
                const checked = selected.includes(field);
                return h('label', { key: field, style: { display: 'flex', gap: '7px', alignItems: 'flex-start', fontSize: '11px', color: 'var(--dsw-alias-label-primary)', minWidth: 0 } },
                  h('input', { type: 'checkbox', checked, disabled: run.status !== 'completed' || editingRef.current || !!applyingShotRun || hasActiveShotAnalysis(shot.id) || boundaryStale,
                    onChange: e => setShotSelectedFields(current => ({ ...current, [run.id]: e.target.checked ? [...new Set([...(current[run.id] || []), field])] : (current[run.id] || []).filter(item => item !== field) })) }),
                  h('span', { style: { minWidth: 0, overflowWrap: 'anywhere', lineHeight: '1.5' } },
                    h('strong', null, label), h('br'), `当前：${shotAnalysisValue(shot[field])}`, h('br'), `候选：${shotAnalysisValue(candidate[field])}`)
                );
              }),
              conflictFields.length > 0 && h('div', { role: 'alert', style: { fontSize: '11px', color: 'var(--dsw-alias-label-primary)' } }, '所选字段自分析后已被修改，请重新分析后再应用，避免覆盖人工修改。'),
              candidate.uncertainty != null && h('div', { style: { fontSize: '11px', overflowWrap: 'anywhere' } }, h('strong', null, '不确定性：'), shotAnalysisValue(candidate.uncertainty)),
              candidate.editing_suggestions != null && h('div', { style: { fontSize: '11px', overflowWrap: 'anywhere' } }, h('strong', null, '剪辑建议：'), shotAnalysisValue(candidate.editing_suggestions)),
              h('div', { style: { fontSize: '10px', color: 'var(--dsw-alias-label-secondary)', overflowWrap: 'anywhere' } },
                `服务商：${audit.provider || '未提供'} · 模型：${audit.model || '未提供'} · 推理档位：${audit.reasoning_effort || '未提供'} · 耗时：${audit.latency_ms == null ? '未提供' : `${(Number(audit.latency_ms) / 1000).toFixed(2)} 秒`} · Token（输入/输出/总计）：${tokenValue(audit.prompt_tokens)} / ${tokenValue(audit.completion_tokens)} / ${tokenValue(audit.total_tokens)} · 分析时间：${audit.finished_at || audit.analyzed_at || run.finished_at || '未提供'}`),
              run.status === 'completed' && h('button', {
                type: 'button', style: buttonSecondaryStyle,
                disabled: editingRef.current || !!applyingShotRun || hasActiveShotAnalysis(shot.id) || boundaryStale || !selected.length || conflictFields.length > 0,
                onClick: () => handleApplyShotRun(videoId, shot, run, selected)
              }, applyingShotRun === run.id ? '正在应用…' : `应用选中字段（${selected.length}）`)
            );
          })
        );
      };

      useEffect(() => {
        if (!selectedVideo?.id) return;
        const videoId = selectedVideo.id;
        const pending = (selectedVideo.shots || []).filter(shot =>
          openShotRun[shot.id] && !shotLocksRef.current.has(shot.id) && !shotRunLoading[shot.id] &&
          (shotRuns[shot.id] || []).some(run => run.status === 'running' || run.status === 'queued'));
        if (!pending.length) return;
        const timer = setTimeout(() => {
          for (const shot of pending) loadShotRuns(videoId, shot.id);
        }, 2000);
        return () => clearTimeout(timer);
      }, [selectedVideo?.id, selectedVideo?.shots, openShotRun, shotRuns, shotRunLoading]);

      // Direct Multi-modal AI Video Analysis
      const handleAiAnalyze = async (videoId) => {
        if (!videoId) return;
        const video = videos.find(v => v.id === videoId) || (selectedVideo?.id === videoId ? selectedVideo : null);
        if (video && (video.status === 'queued' || video.status === 'analyzing')) return;
        setAiAnalyzingId(videoId);
        try {
          const res = await apiFetch(`/api/media-center/videos/${videoId}/ai-analyze`, { method: 'POST' });
          const data = await res.json();
          if (data.success) {
            const audit = data.audit;
            const sec = (audit.latency_ms / 1000).toFixed(2);
            alert(`AI 分析完成！\n- 视觉模型: ${audit.model}\n- 分析耗时: ${sec} 秒\n- Token 消耗: ${audit.total_tokens} (输入: ${audit.prompt_tokens}, 输出: ${audit.completion_tokens})`);
            await refreshCurrentViewRef.current();
          } else {
            alert('AI 分析失败: ' + (data.error || '未知错误'));
          }
        } catch (e) {
          alert('AI 分析请求异常: ' + e.message);
        } finally {
          setAiAnalyzingId(null);
          await refreshCurrentViewRef.current();
        }
      };

      // Batch AI Video Analysis
      const openBatchAiScope = () => {
        const ids = Array.from(selectedVideoIds);
        if (ids.length === 0 || isBatchAiAnalyzing) return;
        if (videos.some(v => ids.includes(v.id) && (v.status === 'queued' || v.status === 'analyzing'))) {
          alert('所选素材中包含排队中或分析中的视频，请勿重复提交。');
          return;
        }
        setBatchAiScope('unanalyzed');
        setShowBatchAiScopeModal(true);
      };
      const handleBatchAiAnalyze = async (scope = 'unanalyzed') => {
        const selected = Array.from(selectedVideoIds);
        if (selected.length === 0 || isBatchAiAnalyzing) return;
        if (videos.some(v => selected.includes(v.id) && (v.status === 'queued' || v.status === 'analyzing'))) {
          alert('所选素材中包含排队中或分析中的视频，请勿重复提交。');
          return;
        }
        const analyzed = new Set(videos.filter(v => selected.includes(v.id) && v.status === 'analyzed').map(v => v.id));
        const ids = scope === 'all' ? selected : selected.filter(id => !analyzed.has(id));
        if (ids.length === 0) {
          alert('所选素材均已分析完成；如需重新分析，请选择“分析全部”。');
          return;
        }
        setShowBatchAiScopeModal(false);
        setIsBatchAiAnalyzing(true);
        setVideos(current => current.map(v => ids.includes(v.id) ? { ...v, status: 'queued' } : v));
        setSelectedVideo(current => current && ids.includes(current.id) ? { ...current, status: 'queued' } : current);
        try {
          const res = await apiFetch('/api/media-center/videos/batch-ai-analyze', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ video_ids: ids })
          });
          const data = await res.json();
          if (data.success) {
            const failures = (data.results || []).filter(result => !result.success);
            const failureText = failures.length ? `\n失败 ${failures.length} 个：\n${failures.map(r => `${r.video_id}: ${r.error || '未知错误'}`).join('\n')}` : '';
            setSelectedVideoIds(current => new Set([...current].filter(id => !ids.includes(id))));
            await refreshCurrentViewRef.current();
            alert(`批量 AI 分析完成！\n共提交 ${data.total} 个视频，成功完成 ${data.succeeded} 个！${failureText}`);
          } else {
            alert('批量分析失败: ' + data.error);
          }
        } catch (e) {
          alert('批量分析请求异常: ' + e.message);
        } finally {
          setIsBatchAiAnalyzing(false);
          await refreshCurrentViewRef.current();
        }
      };

      // Save AI Settings
      const handleSaveAiSettings = async () => {
        try {
          const res = await apiFetch('/api/media-center/ai-settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: aiMode,
              provider: aiProviderInput,
              base_url: aiBaseUrlInput,
              api_key: aiMode === 'custom' ? (aiApiKeyInput || undefined) : undefined,
              model: aiModelInput,
              reasoning_effort: aiMode === 'dsh' ? aiReasoningInput : undefined,
              concurrency: Number(aiConcurrency),
              retry_count: Number(aiRetryCount),
              prompt_template: aiPromptTemplate
            })
          });
          const data = await res.json();
          if (!res.ok || !data.success) throw new Error(data.error || '保存 AI 设置失败');
          setAiApiKeyInput('');
          return true;
        } catch (e) {
          alert('保存 AI 设置失败: ' + e.message);
          return false;
        }
      };

      // Folder Rename
      const handleRenameFolder = async (folderId, newName) => {
        if (!newName || !newName.trim()) return;
        try {
          const res = await apiFetch(`/api/media-center/folders/${folderId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: newName.trim() })
          });
          const data = await res.json();
          if (data.success) {
            setRenamingFolder(null);
            loadFolders();
            loadVideos(selectedFolderId, searchQuery, statusFilter);
          }
        } catch (e) {
          alert('重命名分类失败: ' + e.message);
        }
      };

      // Folder Delete
      const handleDeleteFolder = async (folderId, folderName) => {
        if (!confirm(`确定要删除分类「${folderName}」吗？\n\n该分类下的视频将自动归入根目录，绝不会删除物理磁盘上的原始视频文件。`)) {
          return;
        }
        try {
          const res = await apiFetch(`/api/media-center/folders/${folderId}`, { method: 'DELETE' });
          const data = await res.json();
          if (data.success) {
            if (selectedFolderId === folderId) {
              setSelectedFolderId(null);
            }
            loadFolders();
            loadVideos(null, searchQuery, statusFilter);
          }
        } catch (e) {
          alert('删除分类失败: ' + e.message);
        }
      };

      // Single Video Remove (Safe: never deletes original file)
      const handleDeleteSingleVideo = async (videoId, fileName) => {
        if (!confirm(`确定要从素材库移出视频「${fileName}」吗？\n\n注意：此操作仅移出素材库记录，保留缓存和原始视频文件。`)) {
          return;
        }
        try {
          const res = await apiFetch(`/api/media-center/videos/${videoId}`, { method: 'DELETE' });
          const data = await res.json();
          if (data.success) {
            if (selectedVideo && selectedVideo.id === videoId) {
              viewRef.current.videoId = null;
              ++requestVersions.current.detail;
              setSelectedVideo(null);
              if (isMobile) setMobileTab('videos');
            }
            loadFolders();
            loadVideos(selectedFolderId, searchQuery, statusFilter);
          } else {
            alert('移出失败: ' + (data.error || '未知错误'));
          }
        } catch (e) {
          alert('移出失败: ' + e.message);
        }
      };

      // Batch Delete
      const handleBatchDelete = async () => {
        const ids = Array.from(selectedVideoIds);
        if (ids.length === 0) return;
        if (!confirm(`确定要批量移出选中的 ${ids.length} 个视频吗？\n\n注意：此操作仅清除素材库记录，保留缓存和原始视频文件！`)) {
          return;
        }
        try {
          const res = await apiFetch('/api/media-center/videos/batch-delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ video_ids: ids })
          });
          const data = await res.json();
          if (data.success) {
            setSelectedVideoIds(new Set());
            viewRef.current.videoId = null;
            ++requestVersions.current.detail;
            setSelectedVideo(null);
            loadFolders();
            loadVideos(selectedFolderId, searchQuery, statusFilter);
          }
        } catch (e) {
          alert('批量移出失败: ' + e.message);
        }
      };

      // Batch Move
      const handleBatchMove = async () => {
        const ids = Array.from(selectedVideoIds);
        if (ids.length === 0) return;
        try {
          const res = await apiFetch('/api/media-center/videos/batch-move', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              video_ids: ids,
              target_folder_id: batchTargetFolderId || null
            })
          });
          const data = await res.json();
          if (data.success) {
            setShowBatchMoveModal(false);
            setSelectedVideoIds(new Set());
            loadFolders();
            loadVideos(selectedFolderId, searchQuery, statusFilter);
          }
        } catch (e) {
          alert('批量移动失败: ' + e.message);
        }
      };

      // Save Edited Meta Info
      const handleSaveMeta = async () => {
        if (!selectedVideo || !editingMeta) return;
        try {
          const res = await apiFetch(`/api/media-center/videos/${selectedVideo.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(editingMeta)
          });
          const data = await res.json();
          if (data.success) {
            setIsEditingMeta(false);
            loadVideoDetail(selectedVideo.id);
            loadVideos(selectedFolderId, searchQuery, statusFilter);
            loadFolders();
          }
        } catch (e) {
          alert('保存失败: ' + e.message);
        }
      };

      // Save Edited Shots
      const handleSaveShots = async () => {
        if (!selectedVideo) return;
        try {
          const res = await apiFetch('/api/media-center/shots', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              video_id: selectedVideo.id,
              shots: editingShots
            })
          });
          const data = await res.json();
          if (data.success) {
            setIsEditingShots(false);
            loadVideoDetail(selectedVideo.id);
          }
        } catch (e) {
          alert('保存分镜失败: ' + e.message);
        }
      };

      // Save Edited Audio Info
      const handleSaveAudio = async () => {
        if (!selectedVideo || !editingAudio) return;
        try {
          const res = await apiFetch('/api/media-center/audio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              video_id: selectedVideo.id,
              ...editingAudio
            })
          });
          const data = await res.json();
          if (data.success) {
            setIsEditingAudio(false);
            loadVideoDetail(selectedVideo.id);
          }
        } catch (e) {
          alert('保存音频失败: ' + e.message);
        }
      };

      const handleSaveSettings = async () => {
        if (!shotPromptLoaded) {
          alert('镜头深度分析提示词尚未加载，请重试后再保存。');
          return;
        }
        try {
          const res = await apiFetch('/api/media-center/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ffmpeg_path: ffmpegInput, ffprobe_path: ffprobeInput })
          });
          const data = await res.json();
          if (data.success) {
            if (!await handleSaveAiSettings()) return;
            await saveShotAnalysisSettings();
            setShowSettingsModal(false);
            loadStatus();
          }
        } catch (e) {
          alert('保存设置失败: ' + e.message);
        }
      };

      const rememberPendingImport = (url, body) => {
        const pending = { url, body, saved_at: new Date().toISOString() };
        setPendingImport(pending);
        try { window.localStorage.setItem('dsh-media-center-pending-import', JSON.stringify(pending)); } catch {}
      };
      const clearPendingImport = () => {
        setPendingImport(null);
        try { window.localStorage.removeItem('dsh-media-center-pending-import'); } catch {}
      };
      const startVideoImport = async (url, body) => {
        if (importLockRef.current) return;
        importLockRef.current = true;
        setIsImporting(true);
        setShowScanModal(false);
        setImportNotice('');
        rememberPendingImport(url, body);
        setImportProgress({ status: 'starting', total: null, completed: 0 });
        try {
          const response = await apiFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
          const data = await response.json();
          if (!response.ok || !data.success || !data.job?.id) throw new Error(data.error || '无法启动导入任务');
          try { window.sessionStorage.setItem('dsh-media-center-active-import', data.job.id); } catch {}
          setImportProgress(data.job);
          await refreshCurrentViewRef.current();
          if (['completed', 'completed_with_errors'].includes(data.job.status)) {
            clearPendingImport();
            importLockRef.current = false; setIsImporting(false);
            try { window.sessionStorage.removeItem('dsh-media-center-active-import'); } catch {}
          }
        } catch (error) {
          setImportProgress({ status: 'failed', error: error.message || '导入启动失败' });
          importLockRef.current = false;
          setIsImporting(false);
          await refreshCurrentViewRef.current();
        }
      };
      const cancelVideoImport = async () => {
        if (!importProgress?.id) return;
        try {
          const response = await apiFetch(`/api/media-center/import-jobs/${encodeURIComponent(importProgress.id)}`, { method: 'POST' });
          const data = await response.json();
          if (!response.ok || !data.success) throw new Error(data.error || '无法中断导入');
          setImportProgress(data.job);
        } catch (error) { setImportProgress(current => ({ ...current, error: error.message || '无法中断导入' })); }
      };
      const resumeVideoImport = async () => {
        if (!pendingImport?.url) return;
        await startVideoImport(pendingImport.url, pendingImport.body);
      };
      const regenerateStoryboard = async (videoId) => {
        try {
          const response = await apiFetch(`/api/media-center/videos/${encodeURIComponent(videoId)}/storyboard`, { method: 'POST' });
          const data = await response.json();
          if (!response.ok || !data.success) throw new Error(data.error || '无法重新生成故事板');
          setVideos(current => current.map(video => video.id === videoId ? { ...video, storyboard_status: 'generating', storyboard_error: null } : video));
        } catch (error) { alert('重新生成故事板失败：' + (error.message || '未知错误')); }
      };
      const clearCompatiblePreview = async (videoId) => {
        try {
          await apiFetch(`/api/media-center/videos/${encodeURIComponent(videoId)}/preview`, { method: 'DELETE' });
          if (selectedVideo?.id === videoId) setPreviewInfo(current => current?.required ? { ...current, status: 'missing' } : current);
        } catch {}
      };
      const openInSystemPlayer = async (videoId) => {
        try {
          const response = await apiFetch(`/api/media-center/videos/${encodeURIComponent(videoId)}/open`, { method: 'POST' });
          const data = await response.json();
          if (!response.ok || !data.success) throw new Error(data.error || '无法打开系统播放器');
        } catch (error) { alert('打开原视频失败：' + (error.message || '请检查源文件是否可用')); }
      };
      const startCompatiblePreview = async (videoId = selectedVideo?.id) => {
        if (!videoId) return;
        setPreviewInfo(current => current?.required ? { ...current, status: 'generating' } : current);
        try {
          const response = await apiFetch(`/api/media-center/videos/${encodeURIComponent(videoId)}/preview`, { method: 'POST' });
          const data = await response.json();
          if (!response.ok || !data.success) throw new Error(data.error || '无法生成兼容预览');
          setPreviewInfo(data.preview);
          const poll = async () => {
            const statusResponse = await apiFetch(`/api/media-center/videos/${encodeURIComponent(videoId)}/preview`);
            const statusData = await statusResponse.json();
            if (!statusData.success) return;
            setPreviewInfo(current => selectedVideoIdRef.current === videoId || !current ? statusData.preview : current);
            if (['missing', 'generating'].includes(statusData.preview?.status)) setTimeout(poll, 2000);
          };
          setTimeout(poll, 1500);
        } catch (error) {
          setPreviewInfo(current => ({ ...current, status: 'failed', error: error.message || '兼容预览生成失败' }));
        }
      };

      // Scan directory with feedback & parent_id propagation
      const handleScanDirectory = async (customPath) => {
        if (importLockRef.current) return;
        const targetPath = (customPath || scanDirPath || '').trim();
        if (!targetPath) return;

        await startVideoImport('/api/media-center/folders/scan', { directory_path: targetPath, parent_id: selectedFolderId || null });
      };

      const handleScanSelectedFolders = async () => {
        const directoryPaths=Array.from(selectedBrowserFolders);
        if(importLockRef.current||!directoryPaths.length||!browserData?.current_path)return;
        if(directoryPaths.length>50){alert('一次最多选择 50 个子文件夹。');return;}
        if(!window.confirm(`将递归导入 ${directoryPaths.length} 个所选文件夹中的所有视频，并把它们作为当前素材分类的子分类。源视频不会复制或修改。继续？`))return;
        setSelectedBrowserFolders(new Set());
        await startVideoImport('/api/media-center/folders/scan-selected', {
          parent_directory_path: browserData.current_path, directory_paths: directoryPaths, parent_id: selectedFolderId || null
        });
      };

      // Import selected video files directly (supports multiple / select all)
      const handleImportSelectedFiles = async (filePathsOverride) => {
        const targetPaths = filePathsOverride || Array.from(selectedBrowserFiles);
        if (importLockRef.current || !targetPaths || targetPaths.length === 0) return;

        setSelectedBrowserFiles(new Set());
        await startVideoImport('/api/media-center/videos/import-files', { file_paths: targetPaths, folder_id: selectedFolderId || null });
      };

      const handleCreateFolder = async () => {
        if (!newFolderName.trim()) return;
        try {
          const res = await apiFetch('/api/media-center/folders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: newFolderName.trim(), parent_id: newFolderParentId || null })
          });
          const data = await res.json();
          if (data.success) {
            setShowNewFolderModal(false);
            setNewFolderName('');
            loadFolders();
          }
        } catch (e) {
          alert('创建分类失败: ' + e.message);
        }
      };

      const handleJumpToShot = (startTime) => {
        if (videoRef.current) {
          videoRef.current.currentTime = startTime;
          videoRef.current.play();
        }
      };

      // --- Precise Theme Styles with Guaranteed High Contrast ---
      const buttonPrimaryStyle = {
        padding: '5px 12px',
        fontSize: '12px',
        backgroundColor: '#2563eb', // Fixed solid high-contrast blue
        border: 'none',
        color: '#ffffff', // Crisp white text
        borderRadius: '5px',
        cursor: 'pointer',
        fontWeight: 500,
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        flexShrink: 0
      };

      const buttonSecondaryStyle = {
        padding: '5px 10px',
        fontSize: '12px',
        backgroundColor: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-border-l2)',
        color: 'var(--dsw-alias-label-primary)',
        borderRadius: '5px',
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        flexShrink: 0
      };

      const buttonGhostStyle = {
        padding: '4px 6px',
        fontSize: '12px',
        backgroundColor: 'transparent',
        border: 'none',
        color: 'var(--dsw-alias-label-secondary)',
        borderRadius: '4px',
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0
      };

      const buttonDangerStyle = {
        padding: '5px 10px',
        fontSize: '12px',
        backgroundColor: 'rgba(239, 68, 68, 0.12)',
        border: '1px solid rgba(239, 68, 68, 0.3)',
        color: '#ef4444',
        borderRadius: '5px',
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        flexShrink: 0
      };

      const workbenchStyle = {
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        width: '100%',
        backgroundColor: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-primary)',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        overflow: 'hidden'
      };

      const bodyStyle = {
        display: 'flex',
        flex: 1,
        overflow: 'hidden',
        position: 'relative'
      };

      // Desktop Resizable vs Mobile column styles
      const leftColStyle = {
        width: isMobile ? '100%' : `${sidebarWidth}px`,
        minWidth: isMobile ? '100%' : '180px',
        maxWidth: isMobile ? '100%' : '500px',
        borderRight: isMobile ? 'none' : '1px solid var(--dsw-alias-border-l1)',
        display: (!isMobile || mobileTab === 'folders') ? 'flex' : 'none',
        flexDirection: 'column',
        backgroundColor: 'var(--dsw-alias-bg-layer-1)',
        height: '100%',
        overflowY: 'auto',
        overflowX: 'hidden'
      };

      const midColStyle = {
        flex: 1,
        width: isMobile ? '100%' : 'auto',
        display: (!isMobile || mobileTab === 'videos') ? 'flex' : 'none',
        flexDirection: 'column',
        borderRight: isMobile ? 'none' : '1px solid var(--dsw-alias-border-l1)',
        backgroundColor: 'var(--dsw-alias-bg-base)',
        overflow: 'hidden',
        height: '100%'
      };

      const rightColStyle = {
        width: isMobile ? '100%' : '440px',
        display: (!isMobile || mobileTab === 'detail') ? 'flex' : 'none',
        flexDirection: 'column',
        backgroundColor: 'var(--dsw-alias-bg-layer-1)',
        overflowY: 'auto',
        height: '100%'
      };

      const inputStyle = {
        padding: '6px 10px',
        backgroundColor: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-border-l2)',
        color: 'var(--dsw-alias-label-primary)',
        borderRadius: '5px',
        fontSize: '12px',
        outline: 'none',
        width: '100%',
        maxWidth: '100%',
        minWidth: 0,
        boxSizing: 'border-box'
      };

      const modalOverlayStyle = {
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 2000
      };

      const modalCardStyle = {
        width: isMobile ? '95vw' : '660px',
        maxWidth: '95vw',
        maxHeight: isMobile ? '90vh' : '85vh',
        backgroundColor: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-label-primary)',
        padding: isMobile ? '14px' : '20px',
        borderRadius: '10px',
        border: '1px solid var(--dsw-alias-border-l2)',
        boxShadow: '0 20px 40px rgba(0,0,0,0.5)',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        overflow: 'hidden'
      };

      const contextMenuStyle = {
        position: 'absolute',
        backgroundColor: 'var(--dsw-alias-bg-layer-1)',
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: '6px',
        boxShadow: '0 8px 24px rgba(0,0,0,0.3)',
        zIndex: 1000,
        minWidth: '150px',
        display: 'flex',
        flexDirection: 'column',
        padding: '4px 0',
        overflow: 'hidden'
      };

      const contextMenuItemStyle = {
        padding: '7px 12px',
        fontSize: '12px',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        color: 'var(--dsw-alias-label-primary)',
        backgroundColor: 'transparent'
      };

      // Checkbox helper
      const toggleVideoSelect = (id, e) => {
        e.stopPropagation();
        const next = new Set(selectedVideoIds);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        setSelectedVideoIds(next);
      };

      const toggleSelectAll = () => {
        if (selectedVideoIds.size === videos.length && videos.length > 0) {
          setSelectedVideoIds(new Set());
        } else {
          setSelectedVideoIds(new Set(videos.map(v => v.id)));
        }
      };

      // Render Folder Recursive Tree (with Collapse/Expand & Icon Shrink Protection)
      const renderFolderNode = (folder, depth = 0) => {
        const isSelected = selectedFolderId === folder.id;
        const isMenuOpen = activeFolderMenuId === folder.id;
        const hasChildren = folder.children && folder.children.length > 0;
        const isCollapsed = collapsedFolderIds.has(folder.id);

        return h('div', { key: folder.id, style: { position: 'relative' } },
          h('div', {
            style: {
              padding: `7px 6px 7px ${6 + depth * 12}px`,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: isSelected ? 'rgba(37,99,235,0.12)' : 'transparent',
              color: isSelected ? '#2563eb' : 'var(--dsw-alias-label-primary)',
              borderRadius: '5px',
              margin: '2px 4px',
              fontSize: '13px',
              transition: 'background 0.15s ease'
            },
            onClick: () => handleFolderSelect(folder.id)
          },
            // Left block: Collapse arrow + Folder icon + Text (Guaranteed flexShrink: 0 on icons!)
            h('div', {
              style: {
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                flex: 1,
                minWidth: 0,
                overflow: 'hidden'
              }
            },
              // Expand/Collapse Triangle
              hasChildren
                ? h('button', {
                    title: isCollapsed ? '展开子目录' : '折叠子目录',
                    onClick: (e) => toggleFolderCollapse(folder.id, e),
                    style: {
                      background: 'none',
                      border: 'none',
                      padding: '2px',
                      cursor: 'pointer',
                      color: 'var(--dsw-alias-label-secondary)',
                      display: 'flex',
                      alignItems: 'center',
                      flexShrink: 0
                    }
                  },
                    isCollapsed ? Icon.chevronRight({ size: 11 }) : Icon.chevronDown({ size: 11 })
                  )
                : h('span', { style: { width: '15px', flexShrink: 0 } }),
              // Fixed-size Folder Icon (Never squeezed out!)
              h('span', { style: { flexShrink: 0, display: 'inline-flex', alignItems: 'center' } },
                Icon.folder({ size: 14, color: isSelected ? '#2563eb' : '#3b82f6' })
              ),
              // Name with ellipsis and title tooltip
              h('span', {
                title: folder.name,
                style: {
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontWeight: isSelected ? 600 : 400,
                  flex: 1
                }
              }, folder.name)
            ),

            // Right block: Counts + More Menu Button
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '3px', flexShrink: 0 } },
              h('span', {
                style: {
                  fontSize: '11px',
                  padding: '1px 5px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--dsw-alias-bg-layer-2)',
                  color: 'var(--dsw-alias-label-secondary)'
                }
              }, `${folder.analyzedCount}/${folder.videoCount}`),
              h('button', {
                title: '分类操作',
                onClick: (e) => {
                  e.stopPropagation();
                  setActiveFolderMenuId(isMenuOpen ? null : folder.id);
                },
                style: { ...buttonGhostStyle, padding: '2px 4px' }
              }, Icon.moreVertical({ size: 13 }))
            )
          ),

          // Folder Popup Menu
          isMenuOpen && h('div', {
            style: { ...contextMenuStyle, top: '28px', right: '10px' },
            onClick: (e) => e.stopPropagation()
          },
            h('div', {
              style: contextMenuItemStyle,
              onMouseEnter: (e) => e.currentTarget.style.backgroundColor = 'var(--dsw-alias-bg-layer-2)',
              onMouseLeave: (e) => e.currentTarget.style.backgroundColor = 'transparent',
              onClick: () => {
                setActiveFolderMenuId(null);
                setRenamingFolder({ id: folder.id, name: folder.name });
              }
            }, Icon.edit({ size: 12 }), '重命名分类'),
            h('div', {
              style: contextMenuItemStyle,
              onMouseEnter: (e) => e.currentTarget.style.backgroundColor = 'var(--dsw-alias-bg-layer-2)',
              onMouseLeave: (e) => e.currentTarget.style.backgroundColor = 'transparent',
              onClick: () => {
                setActiveFolderMenuId(null);
                setNewFolderParentId(folder.id);
                setShowNewFolderModal(true);
              }
            }, Icon.plus({ size: 12 }), '新建子分类'),
            h('div', {
              style: { ...contextMenuItemStyle, color: '#ef4444' },
              onMouseEnter: (e) => e.currentTarget.style.backgroundColor = 'rgba(239,68,68,0.1)',
              onMouseLeave: (e) => e.currentTarget.style.backgroundColor = 'transparent',
              onClick: () => {
                setActiveFolderMenuId(null);
                handleDeleteFolder(folder.id, folder.name);
              }
            }, Icon.trash({ size: 12, color: '#ef4444' }), '删除分类')
          ),

          // Render Children when NOT collapsed
          hasChildren && !isCollapsed &&
            h('div', null, folder.children.map(child => renderFolderNode(child, depth + 1)))
        );
      };

      const selectedAnalyzedCount = videos.filter(v => selectedVideoIds.has(v.id) && v.status === 'analyzed').length;
      const selectedAnalyzeableCount = Math.max(0, selectedVideoIds.size - selectedAnalyzedCount);

      const showVideoSummary = (event, video) => {
        if (!video?.summary) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const width = Math.min(330, Math.max(220, rect.width));
        const estimatedHeight = 220;
        const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 12));
        let top = rect.bottom + 8;
        if (top + estimatedHeight > window.innerHeight - 12) top = Math.max(12, rect.top - estimatedHeight - 8);
        setSummaryVideoId(video.id);
        setSummaryAnchor({ top, left, width });
      };
      const hideVideoSummary = () => {
        setSummaryVideoId(null);
        setSummaryAnchor(null);
      };

      const workbenchVm = { activeTab, activeVideoMenuId, aiAnalyzingId, aiApiKeyInput, aiBaseUrlInput, aiCatalogWarning, aiConcurrency, aiMode, aiModelInput, aiPromptTemplate, aiProviderInput, aiProviders, aiReasoningInput, aiRetryCount, applyingShotRun, applyingShotRunRef, batchAiScope, batchTargetFolderId, browserData, browserLoading, buttonDangerStyle, buttonGhostStyle, buttonPrimaryStyle, buttonSecondaryStyle, cacheBusy, cacheUsage, clearCompatiblePreview, clearPluginCache, contextMenuItemStyle, contextMenuStyle, currentSelectedFolder, defaultPromptText, editingAudio, editingMeta, editingRef, editingShots, ffmpegInput, ffprobeInput, flatFolderList, folders, handleAiAnalyze, handleBatchAiAnalyze, handleBatchDelete, handleBatchMove, handleCreateFolder, handleDeleteSingleVideo, handleFolderSelect, handleImportSelectedFiles, handleJumpToShot, handleRenameFolder, handleSaveAudio, handleSaveMeta, handleSaveSettings, handleSaveShots, handleScanDirectory, handleScanSelectedFolders, handleShotDeepAnalysis, hasActiveShotAnalysis, hideVideoSummary, importNotice, importTab, inputStyle, isBatchAiAnalyzing, isEditingAudio, isEditingMeta, isEditingShots, isImporting, isMobile, leftColStyle, loadAiCatalog, loadBrowseDir, loadCacheUsage, loadFolders, loadMoreVideos, loadShotAnalysisSettings, loadShotRuns, loadStatus, loadVideoDetail, loadVideos, loadingMoreVideos, midColStyle, modalCardStyle, modalOverlayStyle, newFolderName, newFolderParentId, newTagInput, openBatchAiScope, openInSystemPlayer, openShotRun, parseSortRule, previewInfo, regenerateStoryboard, renamingFolder, renderFolderNode, renderShotAnalysis, rightColStyle, scanDirPath, searchQuery, selectedAnalyzeableCount, selectedBrowserFiles, selectedBrowserFolders, selectedFolderId, selectedVideo, selectedVideoIds, setActiveTab, setActiveVideoMenuId, setAiApiKeyInput, setAiBaseUrlInput, setAiConcurrency, setAiMode, setAiModelInput, setAiPromptTemplate, setAiProviderInput, setAiReasoningInput, setAiRetryCount, setBatchAiScope, setBatchTargetFolderId, setEditingAudio, setEditingMeta, setEditingShots, setFfmpegInput, setFfprobeInput, setImportTab, setIsEditingAudio, setIsEditingMeta, setIsEditingShots, setMobileTab, setNewFolderName, setNewFolderParentId, setNewTagInput, setOpenShotRun, setRenamingFolder, setScanDirPath, setSearchQuery, setSettingsSection, setShotPrompt, setShowBatchAiScopeModal, setShowBatchMoveModal, setShowNewFolderModal, setShowScanModal, setShowSettingsModal, setSingleMoveVideoId, setSortRule, setStatusFilter, settingsSection, shotDefaultPrompt, shotLocksRef, shotPrompt, shotPromptError, shotPromptLoaded, shotRunLoading, showBatchAiScopeModal, showBatchMoveModal, showNewFolderModal, showScanModal, showSettingsModal, showVideoSummary, singleMoveVideoId, sortRule, sortRuleRef, startCompatiblePreview, status, statusFilter, summaryAnchor, summaryVideoId, toggleBrowserFile, toggleBrowserFolder, toggleSelectAll, toggleSelectAllBrowserFiles, toggleSelectAllBrowserFolders, toggleVideoSelect, videoRef, videoTotal, videos };

      return h('div', { ref: workbenchRef, style: workbenchStyle },
        renderMediaLibraryHeader({
          active: activeLibrary,
          onSelect: tab => { setActiveLibrary(tab); setShowSettingsModal(false); setShowScanModal(false); setShowBatchMoveModal(false); setShowNewFolderModal(false); setShowBatchAiScopeModal(false); setRenamingFolder(null); },
          isMobile, status,
          onSettings: () => { loadAiSettings(); loadShotAnalysisSettings(); loadCacheUsage(); setShowSettingsModal(true); },
          buttonStyle: buttonSecondaryStyle
        }),
        importProgress && h('div', {          role: 'status', 'aria-live': 'polite', 'aria-label': '视频导入进度',
          style: { position: 'absolute', right: '16px', bottom: '16px', zIndex: 80, width: 'min(360px, calc(100% - 32px))',
            padding: '12px', borderRadius: '8px', backgroundColor: 'var(--dsw-alias-bg-layer-1)',
            border: '1px solid var(--dsw-alias-border-l2)', color: 'var(--dsw-alias-label-primary)',
            boxShadow: '0 4px 16px rgba(0,0,0,0.25)', fontSize: '12px' }
        },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'center' } },
            h('strong', null, ['starting', 'initializing', 'scanning'].includes(importProgress.status) ? '正在统计待导入视频…' :
              importProgress.status === 'connection_error' ? '进度连接中断' : importProgress.status === 'failed' ? '导入失败' :
              importProgress.status === 'cancelled' || importProgress.status === 'interrupted' ? '导入已中断' :
              importProgress.status === 'cancelling' ? '正在中断导入…' :
              ['queued', 'running', 'importing', 'storyboarding'].includes(importProgress.status) ? '视频导入中' :
              importProgress.status === 'completed_with_errors' ? '导入完成（部分失败）' : '视频导入完成'),
            !['starting', 'initializing', 'scanning', 'queued', 'running', 'importing', 'storyboarding', 'cancelling'].includes(importProgress.status) && h('button', {
              type: 'button', style: buttonSecondaryStyle, onClick: () => {
                importLockRef.current = false; setIsImporting(false);
                try { window.sessionStorage.removeItem('dsh-media-center-active-import'); } catch {}
                setImportProgress(null);
              }, 'aria-label': '关闭导入进度'
            }, '关闭')
          ),
          h('div', { style: { display: 'flex', gap: '6px', marginTop: '8px' } },
            ['queued', 'running', 'initializing', 'scanning', 'importing', 'storyboarding'].includes(importProgress.status) && !importProgress.cancel_requested && h('button', {
              type: 'button', style: buttonSecondaryStyle, onClick: cancelVideoImport, 'aria-label': '中断视频导入'
            }, '中断导入'),
            importProgress.cancel_requested && h('span', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, '正在停止当前处理…'),
            ['cancelled', 'interrupted', 'failed', 'connection_error'].includes(importProgress.status) && pendingImport && h('button', {
              type: 'button', style: buttonPrimaryStyle, onClick: resumeVideoImport, 'aria-label': '继续上次视频导入'
            }, '继续导入'),
            (importProgress.status === 'cancelled' || importProgress.status === 'interrupted') && pendingImport && h('button', {
              type: 'button', style: buttonSecondaryStyle, onClick: () => { clearPendingImport(); setImportProgress(null); }
            }, '放弃本次导入')
          ),
          importProgress.total_known === false && h('div', { style: { marginTop: '7px' } }, `正在扫描，已发现 ${importProgress.discovered || 0} 个视频${importProgress.requested_count ? `（已选择 ${importProgress.requested_count} 项）` : ''}…`),
          importProgress.total != null && importProgress.total_known !== false && h('div', { style: { marginTop: '7px', lineHeight: '1.6' } },
            `发现 ${importProgress.total} 个视频 · 需导入 ${importProgress.importable ?? '计算中'} 个`,
            h('br'), `已判定 ${importProgress.processed || 0} · 全流程完成 ${importProgress.completed || 0}`,
            h('br'), `新增 ${importProgress.inserted || 0} · 已存在 ${importProgress.duplicates || 0}${importProgress.input_duplicates ? ` · 重复选择 ${importProgress.input_duplicates}` : ''} · 失败 ${importProgress.failed || 0}`,
            h('br'), `故事板 ${importProgress.storyboard_done || 0}/${importProgress.storyboard_total || 0}${importProgress.storyboard_failed ? ` · 失败 ${importProgress.storyboard_failed}` : ''}`
          ),
          importProgress.total_known !== false && Number.isFinite(importProgress.percent) && h('progress', { max: 100, value: Math.max(0, Math.min(100, importProgress.percent)),
            'aria-label': '导入及故事板进度', style: { display: 'block', width: '100%', marginTop: '8px' } }),
          importProgress.error && h('div', { style: { color: 'var(--dsw-alias-state-error-primary)', marginTop: '6px', overflowWrap: 'anywhere' } }, importProgress.error),
          Array.isArray(importProgress.items) && importProgress.items.some(item => item.error_code) && h('details', { style: { marginTop: '6px' } },
            h('summary', { style: { cursor: 'pointer' } }, '查看失败项'),
            h('div', { style: { maxHeight: '120px', overflowY: 'auto', overflowWrap: 'anywhere' } },
              importProgress.items.filter(item => item.error_code).map((item, index) => h('div', { key: `${item.video_id || item.file_name || 'item'}-${index}` }, `${item.file_name || '视频'}：${item.error_code}`)))
          ),
          importProgress.items_omitted > 0 && h('div', { style: { marginTop: '4px', color: 'var(--dsw-alias-label-secondary)' } }, `进度明细已截断，另有 ${importProgress.items_omitted} 项未显示。`),
          importProgress.status === 'connection_error' && importProgress.id && h('button', { type: 'button', style: buttonSecondaryStyle,
            onClick: () => { importLockRef.current = true; setIsImporting(true); setImportProgress(current => ({ ...current, status: 'running', error: null })); } }, '重试读取进度')
        ),
        !importProgress && pendingImport && h('div', { role: 'status', 'aria-label': '未完成的视频导入', style: { position: 'absolute', right: '16px', bottom: '16px', zIndex: 79, display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', borderRadius: '8px', backgroundColor: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l2)', boxShadow: '0 4px 16px rgba(0,0,0,0.25)', fontSize: '12px', color: 'var(--dsw-alias-label-primary)' } },
          '有未完成的视频导入',
          h('button', { type: 'button', style: buttonPrimaryStyle, onClick: resumeVideoImport, 'aria-label': '继续上次视频导入' }, '继续导入'),
          h('button', { type: 'button', style: buttonSecondaryStyle, onClick: () => clearPendingImport() }, '忽略')
        ),
        activeLibrary === 'image' && h(ImageLibraryWorkbench, {
          isMobile,
          styles: { inputStyle, buttonPrimaryStyle, buttonSecondaryStyle, modalOverlayStyle, modalCardStyle }
        }),
        activeLibrary === 'music' && h(MusicLibraryWorkbench, {
              isMobile, mobileTab, setMobileTab, isDraggingRef,
              layout: { bodyStyle, leftColStyle, midColStyle, rightColStyle },
              styles: { inputStyle, buttonPrimaryStyle, buttonSecondaryStyle, modalOverlayStyle, modalCardStyle },
              onResizeStart: e => { isDraggingRef.current = true; document.body.style.userSelect = 'none'; e.preventDefault(); }
            }),
        activeLibrary === 'projects' && h(ProjectLibraryWorkbench, {
              active: true, isMobile,
              styles: { inputStyle, buttonPrimaryStyle, buttonSecondaryStyle, modalOverlayStyle, modalCardStyle }
            }),
        h(React.Fragment, null,
        activeLibrary === 'video' && renderLibrarySectionHeader({
          icon: Icon.clapperboard, title: '视频素材库', description: `${videos.length < videoTotal ? `已加载 ${videos.length} / ${videoTotal}` : videoTotal} 条素材`
        }),

        activeLibrary === 'video' && renderMobilePanelNavigation({isMobile,active:mobileTab,onSelect:setMobileTab,labels:[
          {id:'folders',label:'分类目录',icon:Icon.folder({size:13})},
          {id:'videos',label:`素材列表 (${videos.length}/${videoTotal})`,icon:Icon.grid({size:13})},
          {id:'detail',label:'视频详情',icon:Icon.film({size:13})}
        ]}),

        activeLibrary === 'video' && renderLibraryColumnLayout({bodyStyle,isMobile,isDraggingRef,onResizeStart:e=>{isDraggingRef.current=true;document.body.style.userSelect='none';e.preventDefault();},columns:[
          // Left Column: Folders
          renderVideoLeftColumn(workbenchVm),

          // Middle Column: Video Grid with Batch Operations & Audit Tags
          renderVideoGrid(workbenchVm),

          // Right Column: Detail Workstation
          renderVideoDetail(workbenchVm),
          ]}),


        // 1. Rename Folder Modal
          renderVideoModals(workbenchVm),

        )
      );
    }

    // --- Panel Icon for sidebar.panellist ---
