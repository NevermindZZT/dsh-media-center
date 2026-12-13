// 图片库：目录树、卡片网格、堆叠/RAW 切换、三档标记、连拍重算与删除确认。
const IMAGE_PAGE_SIZE = 120;

function ImageLibraryWorkbench({ isMobile, styles }) {
  const { inputStyle, buttonPrimaryStyle, buttonSecondaryStyle, modalOverlayStyle, modalCardStyle } = styles;
  const [folders, setFolders] = useState([]);
  const [selectedFolderId, setSelectedFolderId] = useState(null);
  const [cards, setCards] = useState([]);
  const [totalCards, setTotalCards] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [ratingFilter, setRatingFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [detail, setDetail] = useState(null);
  const [detailFormatId, setDetailFormatId] = useState(null);
  const [stackIndex, setStackIndex] = useState(0);
  const [importPath, setImportPath] = useState('');
  const [importing, setImporting] = useState(false);
  const [aiRunning, setAiRunning] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleteMode, setDeleteMode] = useState('all');
  const [showInfo, setShowInfo] = useState(true);
  const [zoom, setZoom] = useState(false);
  const stripRef = useRef(null);
  const [menuFolderId, setMenuFolderId] = useState(null);
  const [collapsedFolderIds, setCollapsedFolderIds] = useState(new Set());
  const [folderDialog, setFolderDialog] = useState(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importTab, setImportTab] = useState('browse');
  const [importDirSelection, setImportDirSelection] = useState(new Set());
  // 与视频库共用同一个目录浏览器（驱动器 / 快速位置 / 路径栏 / 列表），保证两处导入体验一致
  const { browserData: importBrowser, browserLoading: importBrowserLoading, navigate: navigateImportDir } = useDirectoryBrowser();

  const openFolderDialog = (mode, node) => {
    setMenuFolderId(null);
    setFolderDialog({ mode, parentId: node ? node.id : null, folderId: node ? node.id : null, name: mode === 'rename' && node ? node.name : '' });
  };

  const submitFolderDialog = async () => {
    const name = (folderDialog?.name || '').trim();
    if (!name) { setError('请输入分类名称'); return; }
    try {
      if (folderDialog.mode === 'create') {
        await call('/api/media-center/image-folders', { method: 'POST', body: { name, parent_id: folderDialog.parentId || null } });
      } else {
        await call('/api/media-center/image-folders/' + folderDialog.folderId, { method: 'PUT', body: { name } });
      }
      setFolderDialog(null);
      await loadFolders();
    } catch (e) { setError(e.message); }
  };

  const deleteFolder = async (node) => {
    if (!window.confirm('删除分类「' + node.name + '」？其中的图片会回到根目录，不会删除源文件。')) return;
    try {
      await call('/api/media-center/image-folders/' + node.id, { method: 'DELETE' });
      if (selectedFolderId === node.id) setSelectedFolderId(null);
      setMenuFolderId(null);
      await loadFolders();
      await loadImages();
      setNotice('已删除分类，图片已回到根目录');
    } catch (e) { setError(e.message); }
  };

  const folderMenuItem = (label, icon, onClick, danger = false) => h('div', {
    style: { ...contextMenuItemStyle, ...(danger ? { color: '#ef4444' } : {}) },
    onMouseEnter: event => { event.currentTarget.style.backgroundColor = danger ? 'rgba(239,68,68,0.1)' : 'var(--dsw-alias-bg-layer-2)'; },
    onMouseLeave: event => { event.currentTarget.style.backgroundColor = 'transparent'; },
    onClick: () => { setMenuFolderId(null); onClick(); }
  }, icon, label);

  const call = (url, options) => requestJSON(url, { ...options, label: '图片库' });

  const loadFolders = async () => {
    try {
      const data = await call('/api/media-center/image-folders');
      setFolders(data.folders || []);
    } catch (e) { setError(e.message); }
  };

  const loadImages = async ({ append = false } = {}) => {
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams();
      if (selectedFolderId) params.set('folder_id', selectedFolderId);
      if (query) params.set('query', query);
      if (ratingFilter) params.set('rating', ratingFilter);
      params.set('limit', String(IMAGE_PAGE_SIZE));
      if (append) params.set('offset', String(cards.length));
      const data = await call(`/api/media-center/images?${params.toString()}`);
      const incoming = data.cards || [];
      setCards(prev => (append ? [...prev, ...incoming] : incoming));
      setTotalCards(data.total_cards || 0);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    const closeMenus = () => setMenuFolderId(null);
    window.addEventListener('click', closeMenus);
    return () => window.removeEventListener('click', closeMenus);
  }, []);

  useEffect(() => { loadFolders(); }, []);
  useEffect(() => { loadImages(); setSelectedIds(new Set()); }, [selectedFolderId, ratingFilter]);

  const openDetail = async (imageId) => {
    try {
      const data = await call(`/api/media-center/images/${imageId}`);
      setDetail(data);
      setDetailFormatId(data.image.id);
      setStackIndex(data.stack ? data.stack.index : 0);
    } catch (e) { setError(e.message); }
  };

  const activeImage = (() => {
    if (!detail) return null;
    if (detailFormatId && detail.image.id === detailFormatId) return detail.image;
    const rendition = (detail.renditions || []).find(item => item.id === detailFormatId);
    return rendition || detail.image;
  })();

  // 底部胶片条沿用网格的堆叠语义：一个卡片一张缩略图，堆叠组只显示封面并标张数，
  // 组内成员在信息面板用 ‹ › 切换，避免把连拍拆成几十张缩略图。
  const stripEntries = cards.map(card => {
    const memberIds = card.kind === 'stack' && card.members?.length
      ? card.members.map(member => member.id)
      : [card.cover.id];
    return {
      id: card.cover.id,
      memberIds,
      file_name: card.cover.file_name,
      thumb_url: card.cover.thumb_url,
      count: card.count || memberIds.length
    };
  });
  const stripIndex = stripEntries.findIndex(entry => entry.memberIds.includes(activeImage?.id));

  const navigateImage = (delta) => {
    if (!stripEntries.length) return;
    const base = stripIndex >= 0 ? stripIndex : 0;
    const next = Math.min(stripEntries.length - 1, Math.max(0, base + delta));
    if (next === stripIndex) return;
    openDetail(stripEntries[next].id);
  };

  // 在同一个堆叠内部切换成员（胶片条里堆叠是合并成一张的）
  const navigateMember = (delta) => {
    if (!detail?.stack?.members?.length) return;
    const total = detail.stack.members.length;
    const next = (stackIndex + delta + total) % total;
    setStackIndex(next);
    const member = detail.stack.members[next];
    setDetail({ ...detail, image: member, renditions: member.renditions || [member] });
    setDetailFormatId(member.id);
  };

  const rate = async (rating) => {
    const ids = selectedIds.size ? [...selectedIds] : (activeImage ? [activeImage.id] : []);
    if (!ids.length) return;
    try {
      await call('/api/media-center/images/ratings', { method: 'POST', body: { image_ids: ids, rating } });
      setNotice(`已标记 ${ids.length} 张为${ratingLabel(rating)}`);
      await loadImages();
      if (activeImage) await openDetail(activeImage.id);
    } catch (e) { setError(e.message); }
  };

  const ratingLabel = (rating) => ({ good: '好片', normal: '普通', rejected: '废片', unrated: '未标记' }[rating] || rating);

  const toggleSelect = (imageId) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(imageId)) next.delete(imageId); else next.add(imageId);
      return next;
    });
  };

  const findFolderNode = (nodes, id) => {
    for (const node of nodes || []) {
      if (node.id === id) return node;
      const hit = findFolderNode(node.children, id);
      if (hit) return hit;
    }
    return null;
  };
  const targetFolder = selectedFolderId ? findFolderNode(folders, selectedFolderId) : null;
  const targetFolderEmpty = !!targetFolder && !targetFolder.source_dir_path
    && (targetFolder.imageCount || 0) === 0 && !(targetFolder.children || []).length;

  const openImportModal = () => {
    setShowImportModal(true);
    setImportTab('browse');
    setImportDirSelection(new Set());
    setError(''); setNotice('');
    navigateImportDir(null);
  };

  const toggleImportDir = (dirPath) => {
    setImportDirSelection(prev => {
      const next = new Set(prev);
      if (next.has(dirPath)) next.delete(dirPath); else next.add(dirPath);
      return next;
    });
  };

  const runImport = async (explicitPaths) => {
    const list = (Array.isArray(explicitPaths) ? explicitPaths : [explicitPaths])
      .map(item => String(item || '').trim())
      .filter(Boolean);
    if (!list.length) { setError('请选择要导入的目录'); return; }
    setImporting(true); setError(''); setNotice('');
    try {
      const data = await call('/api/media-center/images/import', {
        method: 'POST',
        body: { directory_paths: list, folder_id: selectedFolderId || null }
      });
      setShowImportModal(false);
      setImportDirSelection(new Set());
      setNotice(`导入 ${data.imported} 张（${list.length} 个目录），跳过重复 ${data.duplicated} 张，自动堆叠 ${data.stacks} 组`
        + (data.adopted_parent ? '，已并入当前相册' : ''));
      await loadFolders();
      if (!selectedFolderId && data.root_folder_id) setSelectedFolderId(data.root_folder_id);
      await loadImages();
    } catch (e) { setError(e.message); }
    finally { setImporting(false); }
  };

  const runAiCull = async () => {
    if (!selectedIds.size) { setError('请先选择要评估的照片'); return; }
    setAiRunning(true); setError(''); setNotice('');
    try {
      const data = await call('/api/media-center/images/ai-cull', {
        method: 'POST',
        body: { image_ids: [...selectedIds] }
      });
      setNotice(`AI 选片完成：好片 ${data.good}，普通 ${data.normal}，废片 ${data.rejected}，跳过 ${data.skipped.length}`);
      await loadImages();
      if (activeImage) await openDetail(activeImage.id);
    } catch (e) { setError(e.message); }
    finally { setAiRunning(false); }
  };

  const recomputeBursts = async () => {
    if (!selectedIds.size) { setError('请先选择要识别连拍的照片'); return; }
    try {
      const data = await call('/api/media-center/images/stacks/recompute', {
        method: 'POST', body: { image_ids: [...selectedIds] }
      });
      setSelectedIds(new Set());
      setNotice(`已在所选照片中识别出 ${data.stacks} 组连拍`);
      await loadImages();
    } catch (e) { setError(e.message); }
  };

  const stackSelected = async () => {
    if (selectedIds.size < 2) { setError('至少选择两张图片才能堆叠'); return; }
    try {
      await call('/api/media-center/image-stacks', { method: 'POST', body: { image_ids: [...selectedIds] } });
      setSelectedIds(new Set()); setNotice('已堆叠'); await loadImages();
    } catch (e) { setError(e.message); }
  };

  const openDelete = async () => {
    if (!selectedIds.size) { setError('请先选择要删除的图片'); return; }
    try {
      const data = await call('/api/media-center/images/delete-preview', {
        method: 'POST', body: { image_ids: [...selectedIds], mode: deleteMode }
      });
      setDeleteDialog(data); setDeleteConfirm('');
    } catch (e) { setError(e.message); }
  };

  const confirmDelete = async () => {
    try {
      const data = await call('/api/media-center/images/delete', {
        method: 'POST',
        body: { image_ids: [...selectedIds], mode: deleteMode, confirm_text: deleteConfirm }
      });
      setDeleteDialog(null); setSelectedIds(new Set()); setDetail(null);
      setNotice(`已删除 ${data.deleted_count} 个源文件${data.skipped.length ? `，跳过 ${data.skipped.length} 个` : ''}`);
      await loadImages();
    } catch (e) { setError(e.message); }
  };

  const dissolveStack = async () => {
    if (!detail || !detail.stack) return;
    try {
      await call('/api/media-center/image-stacks/' + detail.stack.id, { method: 'DELETE' });
      setNotice('已取消堆叠');
      await loadImages();
      await openDetail(activeImage ? activeImage.id : detail.image.id);
    } catch (e) { setError(e.message); }
  };

  useEffect(() => {
    const onKey = (event) => {
      if (!detail) return;
      if (event.key === 'Escape') { setDetail(null); return; }
      if (event.key === 'ArrowLeft') { event.preventDefault(); navigateImage(-1); }
      if (event.key === 'ArrowRight') { event.preventDefault(); navigateImage(1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // 切换图片时把胶片条里的当前项滚进可视范围
  useEffect(() => {
    const node = stripRef.current?.querySelector('[data-current="true"]');
    if (node) node.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [activeImage?.id]);

  const ratingColor = rating => ({ good: '#16a34a', normal: '#64748b', rejected: '#dc2626' }[rating] || 'transparent');

  const renderFolderNode = (node, depth = 0) => {
    const isSelected = selectedFolderId === node.id;
    const isMenuOpen = menuFolderId === node.id;
    const hasChildren = node.children && node.children.length > 0;
    const isCollapsed = collapsedFolderIds.has(node.id);

    return h('div', { key: node.id, style: { position: 'relative' } },
      h('div', {
        style: {
          padding: '7px 6px 7px ' + (6 + depth * 12) + 'px',
          cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          backgroundColor: isSelected ? 'rgba(37,99,235,0.12)' : 'transparent',
          color: isSelected ? '#2563eb' : 'var(--dsw-alias-label-primary)',
          borderRadius: 5, margin: '2px 4px', fontSize: 13, transition: 'background 0.15s ease'
        },
        onClick: () => setSelectedFolderId(node.id)
      },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 4, flex: 1, minWidth: 0, overflow: 'hidden' } },
          hasChildren
            ? h('button', {
                title: isCollapsed ? '展开子目录' : '折叠子目录',
                onClick: event => {
                  event.stopPropagation();
                  setCollapsedFolderIds(prev => {
                    const next = new Set(prev);
                    if (next.has(node.id)) next.delete(node.id); else next.add(node.id);
                    return next;
                  });
                },
                style: { background: 'none', border: 'none', padding: 2, cursor: 'pointer', color: 'var(--dsw-alias-label-secondary)', display: 'flex', alignItems: 'center', flexShrink: 0 }
              }, isCollapsed ? Icon.chevronRight({ size: 11 }) : Icon.chevronDown({ size: 11 }))
            : h('span', { style: { width: 15, flexShrink: 0 } }),
          h('span', { style: { flexShrink: 0, display: 'inline-flex', alignItems: 'center' } },
            Icon.folder({ size: 14, color: isSelected ? '#2563eb' : '#3b82f6' })),
          h('span', { title: node.name, style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: isSelected ? 600 : 400, flex: 1 } }, node.name)
        ),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 } },
          h('span', { style: { fontSize: 11, padding: '1px 5px', borderRadius: 10, backgroundColor: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-secondary)' } }, node.imageCount || 0),
          h('button', {
            title: '分类操作',
            onClick: event => { event.stopPropagation(); setMenuFolderId(isMenuOpen ? null : node.id); },
            style: { ...buttonGhostStyle, padding: '2px 4px' }
          }, Icon.moreVertical({ size: 13 }))
        )
      ),

      isMenuOpen && h('div', {
        style: { ...contextMenuStyle, top: 28, right: 10 },
        onClick: event => event.stopPropagation()
      },
        folderMenuItem('重命名分类', Icon.edit({ size: 12 }), () => openFolderDialog('rename', node)),
        folderMenuItem('新建子分类', Icon.plus({ size: 12 }), () => openFolderDialog('create', node)),
        folderMenuItem('删除分类', Icon.trash({ size: 12, color: '#ef4444' }), () => deleteFolder(node), true)
      ),

      hasChildren && !isCollapsed && h('div', null, node.children.map(child => renderFolderNode(child, depth + 1)))
    );
  };

  const renderTree = nodes => (nodes || []).map(node => renderFolderNode(node, 0));

  // 大图模式右侧信息面板：格式切换、标记、拍摄参数与完整 EXIF
  const renderImageInfo = () => h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10, padding: 12, overflowY: 'auto', minHeight: 0 } },
    h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
      (detail?.renditions || []).map(item => h('button', {
        key: item.id,
        style: item.id === detailFormatId ? { ...buttonPrimaryStyle, fontSize: 11 } : { ...buttonSecondaryStyle, fontSize: 11 },
        onClick: () => setDetailFormatId(item.id)
      }, item.format.toUpperCase()))
    ),
    h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
      ['good', 'normal', 'rejected', 'unrated'].map(rating => h('button', {
        key: rating,
        style: {
          ...buttonSecondaryStyle, fontSize: 11,
          borderColor: activeImage?.rating === rating ? ratingColor(rating) : undefined
        },
        onClick: () => rate(rating)
      }, ratingLabel(rating)))
    ),
    detail?.stack && h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
      h('span', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)' } },
        `堆叠 ${stackIndex + 1} / ${detail.stack.members.length}`),
      h('button', { type: 'button', style: { ...buttonSecondaryStyle, fontSize: 11 }, onClick: () => navigateMember(-1), title: '堆叠内上一张' }, '‹'),
      h('button', { type: 'button', style: { ...buttonSecondaryStyle, fontSize: 11 }, onClick: () => navigateMember(1), title: '堆叠内下一张' }, '›'),
      h('button', { type: 'button', style: { ...buttonSecondaryStyle, fontSize: 11 }, onClick: dissolveStack }, '取消堆叠')
    ),
    h('div', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)', lineHeight: 1.7 } },
      activeImage && [
        activeImage.captured_at ? `拍摄：${activeImage.captured_at.replace('T', ' ')}` : '拍摄时间未知',
        activeImage.camera_model ? `${activeImage.camera_model}${activeImage.lens ? ` · ${activeImage.lens}` : ''}` : null,
        [activeImage.iso ? `ISO ${activeImage.iso}` : null, activeImage.aperture ? `f/${activeImage.aperture}` : null, activeImage.shutter_text, activeImage.focal_length ? `${Math.round(activeImage.focal_length)}mm` : null].filter(Boolean).join(' · ') || null,
        activeImage.width && activeImage.height ? `${activeImage.width}×${activeImage.height}` : null
      ].filter(Boolean).map(line => h('div', { key: line }, line))
    ),
    (() => {
      const rows = activeImage ? [
        ['文件名', activeImage.file_name],
        ['格式', activeImage.format ? activeImage.format.toUpperCase() : null],
        ['尺寸', activeImage.width && activeImage.height ? activeImage.width + ' × ' + activeImage.height : null],
        ['文件大小', activeImage.file_size ? (activeImage.file_size / 1048576).toFixed(2) + ' MB' : null],
        ['拍摄时间', activeImage.captured_at ? activeImage.captured_at.replace('T', ' ') : null],
        ['相机', [activeImage.camera_make, activeImage.camera_model].filter(Boolean).join(' ')],
        ['镜头', activeImage.lens],
        ['光圈', activeImage.aperture ? 'f/' + activeImage.aperture : null],
        ['快门', activeImage.shutter_text],
        ['ISO', activeImage.iso],
        ['焦距', activeImage.focal_length ? Math.round(activeImage.focal_length) + ' mm' : null],
        ['等效焦距', activeImage.focal_length_35mm ? activeImage.focal_length_35mm + ' mm' : null],
        ['曝光补偿', activeImage.exposure_bias != null ? (activeImage.exposure_bias > 0 ? '+' : '') + activeImage.exposure_bias.toFixed(1) + ' EV' : null],
        ['闪光灯', activeImage.flash == null ? null : (activeImage.flash & 1 ? '已闪光' : '未闪光')],
        ['白平衡', activeImage.white_balance == null ? null : (activeImage.white_balance === 0 ? '自动' : '手动')],
        ['GPS', activeImage.gps_lat != null && activeImage.gps_lon != null ? activeImage.gps_lat + ', ' + activeImage.gps_lon : null],
        ['路径', activeImage.file_path]
      ].filter(row => row[1] !== null && row[1] !== undefined && row[1] !== '') : [];
      if (!rows.length) return null;
      return h('details', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)', borderTop: '1px solid var(--dsw-alias-border-l1)', paddingTop: 6 } },
        h('summary', { style: { cursor: 'pointer', color: 'var(--dsw-alias-label-primary)', fontSize: 12 } }, 'EXIF 与文件信息'),
        h('div', { style: { marginTop: 6, display: 'grid', gridTemplateColumns: '76px 1fr', rowGap: 3, columnGap: 8 } },
          rows.flatMap(([label, value]) => [
            h('span', { key: label + '-l', style: { opacity: 0.75 } }, label),
            h('span', { key: label + '-v', style: { wordBreak: 'break-all' } }, String(value))
          ])
        )
      );
    })()
  );

  // 大图模式：整块工作区换成「大图 + 底部胶片条」，与 Lightroom 的 Loupe 视图一致
  const renderLoupe = () => {
    const image = activeImage;
    return h('div', { style: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', backgroundColor: 'var(--dsw-alias-bg-base)' } },
      h('div', {
        style: {
          flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px',
          borderBottom: '1px solid var(--dsw-alias-border-l1)', backgroundColor: 'var(--dsw-alias-bg-layer-1)'
        }
      },
        h('button', { type: 'button', style: buttonSecondaryStyle, onClick: () => setDetail(null), title: '返回图片列表' }, '← 返回图库'),
        h('strong', {
          style: { flex: 1, fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
        }, image?.file_name || ''),
        h('span', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)', flexShrink: 0 } },
          `${stripIndex >= 0 ? stripIndex + 1 : 0} / ${stripEntries.length}`),
        detail?.stack && h('span', { style: { fontSize: 11, color: '#2563eb', flexShrink: 0 } },
          `堆叠 ${stackIndex + 1}/${detail.stack.members.length}`),
        h('button', {
          type: 'button', style: zoom ? buttonPrimaryStyle : buttonSecondaryStyle,
          onClick: () => setZoom(value => !value), title: '在适应窗口与 1:1 之间切换'
        }, zoom ? '适应窗口' : '1:1'),
        h('button', {
          type: 'button', style: showInfo ? buttonPrimaryStyle : buttonSecondaryStyle,
          onClick: () => setShowInfo(value => !value), title: '显示或隐藏拍摄信息'
        }, '信息'),
        h('button', {
          type: 'button', style: buttonSecondaryStyle, disabled: stripIndex <= 0,
          onClick: () => navigateImage(-1), title: '上一张（←）'
        }, '‹'),
        h('button', {
          type: 'button', style: buttonSecondaryStyle, disabled: stripIndex < 0 || stripIndex >= stripEntries.length - 1,
          onClick: () => navigateImage(1), title: '下一张（→）'
        }, '›')
      ),

      h('div', { style: { flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' } },
        h('div', {
          style: {
            flex: 1, minWidth: 0, display: 'flex', padding: 16, overflow: 'auto',
            alignItems: zoom ? 'flex-start' : 'center', justifyContent: zoom ? 'flex-start' : 'center',
            // 取景画布用深色底，和 Lightroom 的大图查看一致；四周留白由内边距控制
            backgroundColor: 'rgba(0, 0, 0, 0.9)'
          }
        },
          image?.preview_url
            ? h('img', {
              src: image.preview_url,
              alt: image.file_name,
              onClick: () => setZoom(value => !value),
              style: zoom
                ? { display: 'block', maxWidth: 'none', maxHeight: 'none', cursor: 'zoom-out' }
                : { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', cursor: 'zoom-in', boxShadow: '0 8px 30px rgba(0,0,0,0.45)' }
            })
            : h('div', { style: { fontSize: 13, color: 'rgba(255,255,255,0.72)' } },
              image?.preview_note === 'heic_unsupported' ? '当前 ffmpeg 不支持 HEIC 预览，可查看同组 JPEG' : '暂无预览')
        ),
        showInfo && !isMobile && h('aside', {
          style: {
            width: 320, flexShrink: 0, display: 'flex', flexDirection: 'column', minHeight: 0,
            borderLeft: '1px solid var(--dsw-alias-border-l1)', backgroundColor: 'var(--dsw-alias-bg-layer-1)'
          }
        }, renderImageInfo())
      ),

      h('div', {
        ref: stripRef,
        'aria-label': '胶片条',
        style: {
          flexShrink: 0, display: 'flex', gap: 6, padding: '8px 12px 10px', overflowX: 'auto',
          borderTop: '1px solid var(--dsw-alias-border-l1)', backgroundColor: 'var(--dsw-alias-bg-layer-1)'
        }
      },
        stripEntries.map(entry => {
          const current = entry.memberIds.includes(image?.id);
          return h('button', {
            key: entry.id,
            type: 'button',
            'data-current': current ? 'true' : 'false',
            title: entry.file_name,
            onClick: () => openDetail(entry.id),
            style: {
              flexShrink: 0, width: 84, height: 58, padding: 0, borderRadius: 4, overflow: 'hidden',
              position: 'relative', cursor: 'pointer', backgroundColor: 'var(--dsw-alias-bg-layer-2)',
              border: current ? '2px solid #2563eb' : '2px solid transparent',
              boxShadow: current ? '0 0 0 2px rgba(37,99,235,0.35)' : 'none',
              opacity: current ? 1 : 0.85
            }
          },
            h('img', {
              src: entry.thumb_url, alt: entry.file_name, loading: 'lazy',
              style: { width: '100%', height: '100%', objectFit: 'cover', display: 'block' }
            }),
            entry.count > 1 && h('span', {
              style: {
                position: 'absolute', top: 2, right: 2, padding: '0 4px', borderRadius: 3,
                backgroundColor: 'rgba(0,0,0,0.65)', color: '#ffffff', fontSize: 10, lineHeight: '14px'
              }
            }, entry.count)
          );
        })
      )
    );
  };


  const cardStyle = {
    border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 8, overflow: 'hidden',
    backgroundColor: 'var(--dsw-alias-bg-layer-1)', cursor: 'pointer', position: 'relative'
  };

  if (detail) return renderLoupe();

  return h('div', { style: { display: 'flex', gap: 10, height: '100%', minHeight: 0 } },
    h('aside', {
      style: {
        width: isMobile ? 150 : 220, flexShrink: 0, overflowY: 'auto',
        border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 8,
        backgroundColor: 'var(--dsw-alias-bg-layer-1)', display: 'flex', flexDirection: 'column'
      }
    },
      h('div', { style: { padding: 8, display: 'flex', flexDirection: 'column', gap: 6 } },
        h('button', {
          style: { ...buttonPrimaryStyle, width: '100%', justifyContent: 'center' },
          disabled: importing,
          onClick: openImportModal
        },
          Icon.upload({ size: 13, color: '#ffffff' }),
          importing ? '导入中…' : '导入图片目录'),
        h('button', {
          style: { ...buttonSecondaryStyle, width: '100%', justifyContent: 'center' },
          disabled: importing,
          onClick: () => openFolderDialog('create')
        },
          Icon.plus({ size: 13 }),
          '新建相册')
      ),
      h('div', {
        style: {
          padding: '6px 10px', cursor: 'pointer', fontSize: 12.5, fontWeight: 500,
          backgroundColor: selectedFolderId === null ? 'var(--dsw-alias-bg-layer-2)' : 'transparent'
        },
        onClick: () => setSelectedFolderId(null)
      }, '全部图片'),
      h('div', { style: { flex: 1, overflowY: 'auto' } }, renderTree(folders))
    ),

    h('main', { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 } },
      h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
        h('input', {
          style: { ...inputStyle, width: 200, fontSize: 12 },
          placeholder: '搜索文件名',
          value: query,
          onChange: event => setQuery(event.target.value),
          onKeyDown: event => { if (event.key === 'Enter') loadImages(); }
        }),
        h('select', {
          style: { ...inputStyle, fontSize: 12, width: 120 },
          value: ratingFilter,
          onChange: event => setRatingFilter(event.target.value)
        },
          h('option', { value: '' }, '全部标记'),
          h('option', { value: 'good' }, '好片'),
          h('option', { value: 'normal' }, '普通'),
          h('option', { value: 'rejected' }, '废片'),
          h('option', { value: 'unrated' }, '未标记')
        ),
        h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } },
          `${cards.length} / ${totalCards} 张卡片`),
        h('div', { style: { marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' } },
          h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, `已选 ${selectedIds.size}`),
          h('button', { style: buttonSecondaryStyle, onClick: () => rate('good') }, '好片'),
          h('button', { style: buttonSecondaryStyle, onClick: () => rate('normal') }, '普通'),
          h('button', { style: buttonSecondaryStyle, onClick: () => rate('rejected') }, '废片'),
          h('button', { style: buttonSecondaryStyle, onClick: stackSelected }, '堆叠'),
          h('button', {
            style: { ...buttonSecondaryStyle, opacity: selectedIds.size ? 1 : 0.5 },
            disabled: !selectedIds.size || aiRunning,
            onClick: runAiCull
          }, aiRunning ? 'AI 选片中…' : 'AI 选片'),
          h('button', {
            style: { ...buttonSecondaryStyle, opacity: selectedIds.size ? 1 : 0.5 },
            disabled: !selectedIds.size,
            onClick: recomputeBursts
          }, '识别连拍'),
          h('button', { style: { ...buttonSecondaryStyle, color: '#dc2626' }, onClick: openDelete }, '删除源文件')
        )
      ),
      (notice || error) && h('div', {
        style: { fontSize: 12, color: error ? '#dc2626' : '#16a34a' }
      }, error || notice),

      h('div', { style: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 8 } },
      h('div', {
        style: {
          flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexWrap: 'wrap',
          gap: 8, alignContent: 'flex-start'
        }
      },
        loading && h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, '加载中…'),
        cards.map(card => h('div', {
          key: card.card_id,
          style: {
            ...cardStyle,
            // 用 flex 布局而不是 grid 自动行：grid 的 auto 行会按内容最小高度收缩，
            // 导致 aspect-ratio 的缩略图被卡片裁掉、文件名看不到。
            flex: `1 1 ${isMobile ? 120 : 150}px`,
            minWidth: isMobile ? 110 : 140,
            maxWidth: isMobile ? 190 : 240,
            borderColor: selectedIds.has(card.cover.id) ? '#2563eb' : 'var(--dsw-alias-border-l1)'
          },
          onClick: () => openDetail(card.cover.id)
        },
          h('div', { style: { position: 'relative', width: '100%', aspectRatio: '4 / 3', overflow: 'hidden', backgroundColor: 'var(--dsw-alias-bg-layer-2)' } },
            h('div', {
              style: {
                position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 11, color: 'var(--dsw-alias-label-secondary)', padding: 6, textAlign: 'center'
              }
            }, card.cover.preview_note === 'heic_unsupported' ? 'HEIC 暂无预览' : '暂无预览'),
            h('img', {
              src: card.cover.thumb_url, loading: 'lazy', alt: card.cover.file_name,
              onError: event => { event.currentTarget.style.display = 'none'; },
              style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }
            }),
            h('span', {
              style: {
                position: 'absolute', top: 4, left: 4, width: 12, height: 12, borderRadius: 3,
                border: '2px solid #ffffff', backgroundColor: selectedIds.has(card.cover.id) ? '#2563eb' : 'rgba(0,0,0,0.25)'
              },
              onClick: event => { event.stopPropagation(); toggleSelect(card.cover.id); }
            }),
            card.count > 1 && h('span', {
              style: {
                position: 'absolute', top: 4, right: 4, padding: '1px 5px', borderRadius: 4,
                backgroundColor: 'rgba(0,0,0,0.62)', color: '#fff', fontSize: 10.5
              }
            }, `${card.count}`),
            card.cover.rating !== 'unrated' && h('span', {
              style: {
                position: 'absolute', bottom: 4, left: 4, width: 10, height: 10, borderRadius: '50%',
                backgroundColor: ratingColor(card.cover.rating), border: '2px solid #fff'
              }
            })
          ),
          h('div', { style: { padding: '5px 7px 6px', display: 'flex', flexDirection: 'column', gap: 2, minHeight: 40 } },
            h('div', {
              title: card.cover.file_name,
              style: { fontSize: 11.5, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--dsw-alias-label-primary)' }
            }, card.cover.file_name),
            h('div', {
              style: { fontSize: 10.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--dsw-alias-label-secondary)' }
            }, [card.cover.format?.toUpperCase(), card.cover.captured_at?.slice(0, 16).replace('T', ' ')].filter(Boolean).join(' · '))
          )
        ))
      ),
      h('div', { style: { display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, flexShrink: 0 } },
        cards.length < totalCards
          ? h('button', {
            style: { ...buttonSecondaryStyle, minWidth: 220 },
            disabled: loading,
            onClick: () => loadImages({ append: true })
          }, loading ? '加载中…' : `加载更多（已加载 ${cards.length} / ${totalCards} 张卡片）`)
          : totalCards > 0 && h('span', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)' } }, `已加载全部 ${totalCards} 张卡片`)
      )
      )
    ),

    showImportModal && renderAssetImportDialog({
      isMobile,
      overlayStyle: modalOverlayStyle,
      cardStyle: modalCardStyle,
      ariaLabel: '导入图片目录',
      children: h(React.Fragment, null,
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' } },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
            Icon.image({ size: 18, color: '#3b82f6' }),
            h('h3', { style: { margin: 0, fontSize: '15px', fontWeight: 600 } }, '导入图片目录')
          ),
          renderImportMethodTabs({
            active: importTab,
            onSelect: setImportTab,
            disabled: importing,
            secondaryStyle: buttonSecondaryStyle,
            primaryStyle: buttonPrimaryStyle
          })
        ),

        h('div', {
          style: {
            padding: '6px 10px',
            backgroundColor: 'rgba(37, 99, 235, 0.08)',
            border: '1px solid rgba(37, 99, 235, 0.25)',
            borderRadius: '5px',
            fontSize: '11px',
            color: 'var(--dsw-alias-label-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }
        },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
            h('span', { style: { color: '#3b82f6', fontWeight: 600 } }, '归属分类:'),
            h('span', null, targetFolder
              ? (targetFolderEmpty
                ? `相册「${targetFolder.name}」（空）：导入单个目录时，该目录的子文件夹直接成为相册下的分类`
                : `将作为「${targetFolder.name}」的子相册导入，每个目录各建一个子分类`)
              : '根目录：每个目录各建一个顶级相册')
          ),
          h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '10px' } },
            selectedFolderId ? '在左侧点击其他分类可切换' : ''
          )
        ),

        importing && h('div', {
          style: {
            padding: '8px 12px',
            backgroundColor: 'rgba(234, 179, 8, 0.12)',
            border: '1px solid rgba(234, 179, 8, 0.3)',
            borderRadius: '5px',
            color: '#eab308',
            fontSize: '12px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }
        },
          Icon.loader({ size: 14, color: '#eab308' }),
          `正在导入，请稍候… 当前目录文件较多时需要一点时间`
        ),

        importTab === 'browse' && h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px', flex: 1, overflow: 'hidden' } },
          renderBrowserShortcuts({ data: importBrowser, disabled: importing, secondaryStyle: buttonSecondaryStyle, onNavigate: navigateImportDir }),
          renderBrowserPathBar({ data: importBrowser, disabled: importing, secondaryStyle: buttonSecondaryStyle, onNavigate: navigateImportDir }),
          h('div', { style: browserPanelStyle(isMobile) },
            importBrowserLoading
              ? renderBrowserEmpty('正在读取目录...')
              : importBrowser
                ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '2px' } },
                    (importBrowser.folders || []).map(folder => {
                      const picked = importDirSelection.has(folder.path);
                      return renderBrowserFolderRow({
                        folder,
                        disabled: importing,
                        secondaryStyle: buttonSecondaryStyle,
                        active: picked,
                        onEnter: navigateImportDir,
                        leading: h('input', {
                          type: 'checkbox',
                          'aria-label': `选择目录 ${folder.name}`,
                          checked: picked,
                          disabled: importing,
                          onChange: () => toggleImportDir(folder.path),
                          style: { cursor: 'pointer', flexShrink: 0 }
                        })
                      });
                    }),
                    !(importBrowser.folders || []).length && renderBrowserEmpty('当前目录没有子文件夹，可直接导入此目录')
                  )
                : null
          ),
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' } },
            h('div', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } },
              importDirSelection.size
                ? `已勾选 ${importDirSelection.size} 个目录，将依次导入`
                : '勾选多个目录可一次导入，也可以直接导入当前目录'),
            h('div', { style: { display: 'flex', gap: '8px' } },
              h('button', { style: buttonSecondaryStyle, disabled: importing, onClick: () => setShowImportModal(false) }, '取消'),
              h('button', {
                style: buttonPrimaryStyle,
                disabled: importing || (!importDirSelection.size && !importBrowser),
                onClick: () => runImport(importDirSelection.size ? [...importDirSelection] : [importBrowser?.current_path])
              },
                importing ? Icon.loader({ size: 13, color: '#fff' }) : Icon.upload({ size: 13 }),
                importing
                  ? '导入处理中...'
                  : (importDirSelection.size ? `导入所选目录 (${importDirSelection.size})` : '导入当前目录'))
            )
          )
        ),

        importTab === 'manual' && h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
          h('div', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } },
            '输入要导入的本地文件夹绝对路径。系统会按多级子目录组织图片，并自动识别 RAW+JPEG 配对与连拍。'),
          h('input', {
            type: 'text',
            value: importPath,
            disabled: importing,
            style: { ...inputStyle, width: '100%' },
            placeholder: '例如 D:\\照片\\甘南旅游',
            onChange: event => setImportPath(event.target.value)
          }),
          h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px' } },
            h('button', { style: buttonSecondaryStyle, disabled: importing, onClick: () => setShowImportModal(false) }, '取消'),
            h('button', { style: buttonPrimaryStyle, disabled: importing, onClick: () => runImport([importPath]) },
              importing ? Icon.loader({ size: 13, color: '#fff' }) : Icon.upload({ size: 13 }),
              importing ? '导入处理中...' : '开始导入')
          )
        )
      )
    }),

    folderDialog && h('div', { style: modalOverlayStyle },
      h('div', { style: { ...modalCardStyle, width: 340 } },
        h('h3', { style: { margin: '0 0 8px', fontSize: 14 } }, folderDialog.mode === 'create'
          ? (folderDialog.parentId ? '新建子相册' : '新建相册')
          : '重命名分类'),
        h('input', {
          autoFocus: true,
          style: { ...inputStyle, width: '100%' },
          value: folderDialog.name,
          onChange: event => setFolderDialog({ ...folderDialog, name: event.target.value }),
          onKeyDown: event => { if (event.key === 'Enter') submitFolderDialog(); }
        }),
        h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10 } },
          h('button', { style: buttonSecondaryStyle, onClick: () => setFolderDialog(null) }, '取消'),
          h('button', { style: buttonPrimaryStyle, disabled: !(folderDialog.name || '').trim(), onClick: submitFolderDialog }, '确定')
        )
      )
    ),

    deleteDialog && h('div', { style: modalOverlayStyle },
      h('div', { style: { ...modalCardStyle, width: 420 } },
        h('h3', { style: { margin: '0 0 8px', fontSize: 14 } }, '删除原始文件'),
        h('div', { style: { fontSize: 12, lineHeight: 1.7, color: 'var(--dsw-alias-label-secondary)' } },
          h('div', null, `将删除 ${deleteDialog.count} 个文件，共 ${(deleteDialog.total_bytes / 1048576).toFixed(1)} MB。`),
          h('div', { style: { color: '#dc2626' } }, '此操作不可恢复。'),
          h('div', { style: { marginTop: 6 } }, `范围：${deleteMode === 'all' ? '整组文件' : deleteMode === 'raw' ? '仅 RAW' : '仅 JPEG/HEIC'}`)
        ),
        h('select', {
          style: { ...inputStyle, width: '100%', marginTop: 8 },
          value: deleteMode,
          onChange: event => { setDeleteMode(event.target.value); setDeleteDialog(null); openDelete(); }
        },
          h('option', { value: 'all' }, '整组文件'),
          h('option', { value: 'raw' }, '仅 RAW'),
          h('option', { value: 'jpeg' }, '仅 JPEG/HEIC')
        ),
        h('div', { style: { marginTop: 8, fontSize: 12 } }, `请输入 ${deleteDialog.count} 确认：`),
        h('input', {
          style: { ...inputStyle, width: '100%' },
          value: deleteConfirm,
          onChange: event => setDeleteConfirm(event.target.value)
        }),
        h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10 } },
          h('button', { style: buttonSecondaryStyle, onClick: () => setDeleteDialog(null) }, '取消'),
          h('button', {
            style: { ...buttonPrimaryStyle, backgroundColor: '#dc2626' },
            disabled: deleteConfirm !== String(deleteDialog.count),
            onClick: confirmDelete
          }, '确认删除')
        )
      )
    )
  );
}
