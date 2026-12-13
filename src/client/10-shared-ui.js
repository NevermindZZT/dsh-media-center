// shared-ui — 页签、页头、移动端导航、分栏与通用弹层的共享渲染函数
    function LibraryPageTabs({ active, onSelect, isMobile }) {
      return h('div', {
        role: 'tablist',
        'aria-label': '媒体中心页面',
        style: {
          display: 'inline-flex', alignItems: 'center', gap: '3px', padding: '3px',
          border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '7px',
          backgroundColor: 'var(--dsw-alias-bg-layer-2)', whiteSpace: 'nowrap'
        }
      }, LIBRARY_TABS.map(tab => {
        const TabIcon = Icon[tab.icon];
        const selected = active === tab.id;
        return h('button', {
          key: tab.id, type: 'button', role: 'tab',
          'aria-label': `切换到${tab.label}`, 'aria-selected': selected,
          onClick: () => onSelect(tab.id),
          style: {
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
            minHeight: '34px', padding: isMobile ? '5px 8px' : '5px 11px',
            border: selected ? '1px solid var(--dsw-alias-border-l2)' : '1px solid transparent',
            borderRadius: '5px',
            backgroundColor: selected ? 'var(--dsw-alias-bg-layer-1)' : 'transparent',
            color: 'var(--dsw-alias-label-primary)', fontSize: '12px',
            fontWeight: selected ? 600 : 400, cursor: 'pointer'
          }
        }, TabIcon({ size: 14 }), isMobile ? tab.shortLabel : tab.label);
      }));
    }

    function renderMediaLibraryHeader({ active, onSelect, isMobile, status, onSettings, buttonStyle }) {
      const binaries = status?.binaries;
      return h('header', {
        'aria-label': '媒体中心通用标题栏',
        style: {
          minHeight: isMobile ? '48px' : '54px', flexShrink: 0,
          borderBottom: '1px solid var(--dsw-alias-border-l1)',
          display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
          alignItems: 'center', gap: isMobile ? '4px' : '10px',
          padding: isMobile ? '0 7px' : '0 14px',
          backgroundColor: 'var(--dsw-alias-bg-layer-1)', position: 'relative', zIndex: 20
        }
      },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: isMobile ? '5px' : '8px', minWidth: 0 } },
          Icon.hardDrive({ size: isMobile ? 17 : 19, color: '#3b82f6' }),
          h('strong', { style: { fontSize: isMobile ? '12px' : '14px', fontWeight: 650, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, '媒体中心'),
          !isMobile && binaries && h('span', {
            style: {
              fontSize: '10px', padding: '2px 6px', borderRadius: '4px', whiteSpace: 'nowrap',
              backgroundColor: 'var(--dsw-alias-bg-layer-2)',
              color: binaries.available ? '#22c55e' : '#eab308',
              border: `1px solid ${binaries.available ? '#22c55e' : '#eab308'}`
            }
          }, binaries.available ? 'FFmpeg 就绪' : 'FFmpeg 未配置')
        ),
        h('div', { style: { justifySelf: 'center', minWidth: 0, display: 'flex', justifyContent: 'center' } },
          LibraryPageTabs({ active, onSelect, isMobile })
        ),
        h('div', { style: { justifySelf: 'end', display: 'flex', alignItems: 'center', minWidth: 0 } },
          h('button', {
            type: 'button', 'aria-label': '媒体中心设置', title: '设置', style: buttonStyle,
            onClick: onSettings
          }, Icon.settings({ size: 13 }), !isMobile && '设置')
        )
      );
    }

    function renderLibrarySectionHeader({ icon, title, description, actions }) {
      return h('div', {
        style: {
          minHeight: '48px', flexShrink: 0, padding: '0 14px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px',
          borderBottom: '1px solid var(--dsw-alias-border-l1)',
          backgroundColor: 'var(--dsw-alias-bg-layer-1)'
        }
      },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 } },
          icon({ size: 17, color: '#3b82f6' }),
          h('strong', { style: { fontSize: '14px', whiteSpace: 'nowrap' } }, title),
          description && h('span', {
            style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
          }, description)
        ),
        actions && h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 } }, actions)
      );
    }

    function renderMobilePanelNavigation({ isMobile, active, onSelect, labels }) {
      if (!isMobile) return null;
      return h('div', {
        'aria-label': '当前媒体库面板',
        style: {
          display: 'flex', flexShrink: 0, backgroundColor: 'var(--dsw-alias-bg-layer-1)',
          borderBottom: '1px solid var(--dsw-alias-border-l1)', padding: '4px 8px', gap: '6px'
        }
      }, labels.map(tab => {
        const selected = active === tab.id;
        return h('button', {
          key: tab.id, type: 'button', 'aria-pressed': selected,
          onClick: () => onSelect(tab.id),
          style: {
            flex: 1, minWidth: 0, padding: '7px 4px', border: 'none', borderRadius: '5px',
            backgroundColor: selected ? '#2563eb' : 'var(--dsw-alias-bg-layer-2)',
            color: selected ? '#ffffff' : 'var(--dsw-alias-label-primary)',
            fontSize: '12px', fontWeight: selected ? 600 : 400, cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px'
          }
        }, tab.icon, h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, tab.label));
      }));
    }

    function renderColumnSplitter({ onResizeStart, isDraggingRef }) {
      return h('div', {
        'aria-label': '调整目录栏宽度',
        style: { width: '5px', backgroundColor: 'transparent', cursor: 'col-resize', flexShrink: 0, zIndex: 10 },
        onMouseEnter: e => { e.currentTarget.style.backgroundColor = '#2563eb'; },
        onMouseLeave: e => { if (!isDraggingRef?.current) e.currentTarget.style.backgroundColor = 'transparent'; },
        onMouseDown: onResizeStart
      });
    }

    function renderLibraryColumnLayout({ bodyStyle, isMobile, onResizeStart, isDraggingRef, columns }) {
      return h('div', { style: bodyStyle },
        columns[0],
        !isMobile && renderColumnSplitter({ onResizeStart, isDraggingRef }),
        ...columns.slice(1)
      );
    }

    function renderImportMethodTabs({ active, onSelect, disabled, secondaryStyle, primaryStyle }) {
      return h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
        h('button', {
          type: 'button', style: active === 'browse' ? primaryStyle : secondaryStyle, disabled,
          onClick: () => onSelect('browse')
        }, Icon.compass({ size: 13 }), '图形化选择'),
        h('button', {
          type: 'button', style: active === 'manual' ? primaryStyle : secondaryStyle, disabled,
          onClick: () => onSelect('manual')
        }, Icon.edit({ size: 13 }), '手动填路径')
      );
    }

    function renderAssetImportDialog({ isMobile, overlayStyle, cardStyle, ariaLabel, children }) {
      const overlay = overlayStyle || {
        position: 'fixed', inset: 0, backgroundColor: 'rgba(0, 0, 0, 0.65)', backdropFilter: 'blur(3px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 3000
      };
      const card = cardStyle || {
        width: isMobile ? '95vw' : '660px', maxWidth: '95vw', maxHeight: isMobile ? '90vh' : '85vh',
        backgroundColor: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
        padding: isMobile ? '14px' : '20px', borderRadius: '10px',
        border: '1px solid var(--dsw-alias-border-l2)', boxShadow: '0 20px 40px rgba(0,0,0,0.5)',
        display: 'flex', flexDirection: 'column', gap: '12px', overflow: 'hidden'
      };
      return h('div', { style: overlay }, h('div', { style: card, role: 'dialog', 'aria-modal': true, 'aria-label': ariaLabel || '导入媒体资源' },
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px', flex: 1, minHeight: 0, overflowY: 'auto' } }, children)
      ));
    }

    // ---- 文件浏览 / 选择器共用外壳 ----
    // 视频库的“导入素材/目录”与图片库的“导入图片目录”必须长得一样、行为一样，
    // 因此驱动器、快速位置、路径栏、列表容器与目录行都收敛到这一处，禁止各库另写一份。

    function browserShortcutStyle(secondaryStyle) {
      return { ...secondaryStyle, padding: '3px 8px', fontSize: '11px' };
    }

    function browserPathBarStyle() {
      return {
        display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 10px',
        backgroundColor: 'var(--dsw-alias-bg-layer-2)', borderRadius: '5px',
        border: '1px solid var(--dsw-alias-border-l1)', fontSize: '12px'
      };
    }

    function browserPanelStyle(isMobile) {
      return {
        flex: 1, minHeight: isMobile ? '160px' : '220px', maxHeight: '320px', overflowY: 'auto',
        border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '6px',
        backgroundColor: 'var(--dsw-alias-bg-base)', padding: '6px'
      };
    }

    function browserFolderRowStyle(active) {
      return {
        minHeight: '38px', padding: '0 4px', borderRadius: '4px', display: 'flex',
        alignItems: 'center', gap: '8px', fontSize: '13px',
        backgroundColor: active ? 'var(--dsw-alias-bg-layer-2)' : 'transparent',
        border: active ? '1px solid var(--dsw-alias-border-l2)' : '1px solid transparent'
      };
    }

    function browserFolderButtonStyle(secondaryStyle) {
      return {
        ...secondaryStyle, padding: '6px 10px', minHeight: '38px', fontSize: '13px',
        flex: 1, textAlign: 'left', display: 'inline-flex', alignItems: 'center', justifyContent: 'space-between'
      };
    }

    function renderBrowserShortcuts({ data, disabled, secondaryStyle, onNavigate }) {
      if (!data) return null;
      return h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } },
        (data.drive_roots || []).map((drive, index) =>
          h('button', {
            key: 'drive_' + index,
            type: 'button',
            disabled,
            style: browserShortcutStyle(secondaryStyle),
            onClick: () => onNavigate(drive.path)
          }, Icon.hardDrive({ size: 12 }), drive.name)
        ),
        (data.quick_places || []).map((place, index) =>
          h('button', {
            key: 'quick_' + index,
            type: 'button',
            disabled,
            style: browserShortcutStyle(secondaryStyle),
            onClick: () => onNavigate(place.path)
          }, Icon.folder({ size: 12 }), place.name)
        )
      );
    }

    function renderBrowserPathBar({ data, disabled, secondaryStyle, onNavigate, trailing }) {
      if (!data) return null;
      return h('div', { style: browserPathBarStyle() },
        data.parent_path && h('button', {
          type: 'button',
          disabled,
          style: { ...secondaryStyle, padding: '2px 6px', fontSize: '11px' },
          onClick: () => onNavigate(data.parent_path)
        }, Icon.arrowUp({ size: 12 }), '上一级'),
        h('span', { style: { color: 'var(--dsw-alias-label-secondary)', flexShrink: 0 } }, '当前目录:'),
        h('span', {
          title: data.current_path,
          style: { fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }
        }, data.current_path),
        trailing
      );
    }

    function renderBrowserFolderRow({ folder, disabled, secondaryStyle, active = false, leading, onEnter, trailing }) {
      return h('div', { key: folder.path, style: browserFolderRowStyle(active) },
        leading,
        h('button', {
          type: 'button',
          disabled,
          title: folder.path,
          style: browserFolderButtonStyle(secondaryStyle),
          onClick: () => onEnter(folder.path)
        },
          h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px', minWidth: 0 } },
            Icon.folder({ size: 14, color: 'var(--dsw-alias-label-secondary)' }),
            h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, folder.name)),
          trailing !== undefined
            ? trailing
            : h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } },
                '进入', Icon.chevronRight({ size: 11 }))
        )
      );
    }

    function renderBrowserEmpty(text) {
      return h('div', { style: { padding: '20px', textAlign: 'center', color: 'var(--dsw-alias-label-secondary)', fontSize: '12px' } }, text);
    }

    /** 目录浏览状态：视频库与图片库共用，返回当前目录数据与跳转函数。 */
    function useDirectoryBrowser() {
      const [browserData, setBrowserData] = useState(null);
      const [browserLoading, setBrowserLoading] = useState(false);
      const navigate = async (dirPath) => {
        setBrowserLoading(true);
        try {
          const url = dirPath
            ? `/api/media-center/fs/browse?dir=${encodeURIComponent(dirPath)}`
            : '/api/media-center/fs/browse';
          const res = await apiFetch(url);
          const data = await res.json();
          if (data.success) setBrowserData(data);
        } catch (error) {
          console.error('Failed to browse directory', error);
        } finally {
          setBrowserLoading(false);
        }
      };
      return { browserData, browserLoading, navigate };
    }

    // 目录树/卡片共用的弹出菜单样式（视频库与图片库共用）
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
