// 中栏：素材网格与筛选批处理：从视频工作台拆出的纯渲染子组件，数据经 vm 传入。
function renderVideoGrid(vm) {
  const { activeVideoMenuId, aiAnalyzingId, buttonDangerStyle, buttonGhostStyle, buttonPrimaryStyle, buttonSecondaryStyle, clearCompatiblePreview, contextMenuItemStyle, contextMenuStyle, handleAiAnalyze, handleBatchDelete, handleDeleteSingleVideo, hideVideoSummary, inputStyle, isBatchAiAnalyzing, isMobile, loadMoreVideos, loadVideoDetail, loadVideos, loadingMoreVideos, midColStyle, openBatchAiScope, openInSystemPlayer, parseSortRule, regenerateStoryboard, searchQuery, selectedFolderId, selectedVideo, selectedVideoIds, setActiveVideoMenuId, setBatchTargetFolderId, setSearchQuery, setShowBatchMoveModal, setSingleMoveVideoId, setSortRule, setStatusFilter, showVideoSummary, sortRule, sortRuleRef, status, statusFilter, summaryAnchor, summaryVideoId, toggleSelectAll, toggleVideoSelect, videoTotal, videos } = vm;
  return h('div', { style: midColStyle },
            // Filter Bar
            h('div', {
              style: {
                padding: '8px 12px',
                borderBottom: '1px solid var(--dsw-alias-border-l1)',
                display: 'flex',
                gap: '8px',
                alignItems: 'center',
                backgroundColor: 'var(--dsw-alias-bg-layer-1)',
                flexWrap: 'wrap'
              }
            },
              h('input', {
                type: 'text',
                placeholder: '搜索文件名、摘要、标签...',
                value: searchQuery,
                onChange: (e) => setSearchQuery(e.target.value),
                onKeyDown: (e) => { if (e.key === 'Enter') loadVideos(selectedFolderId, searchQuery, statusFilter); },
                style: { ...inputStyle, flex: 1, minWidth: '160px' }
              }),
              h('select', {
                value: statusFilter,
                onChange: (e) => {
                  setStatusFilter(e.target.value);
                  loadVideos(selectedFolderId, searchQuery, e.target.value);
                },
                style: { ...inputStyle, minWidth: '85px' }
              },
                h('option', { value: '' }, '全部状态'),
                h('option', { value: 'imported' }, '待分析'),
                h('option', { value: 'analyzed' }, '已分析')
              ),
              // Sort Selector
              h('div', {
                style: {
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  flexShrink: 0
                }
              },
                Icon.arrowUpDown({ size: 13, color: 'var(--dsw-alias-label-secondary)' }),
                h('select', {
                  value: sortRule,
                  onChange: (e) => {
                    const newRule = validateSortRule(e.target.value);
                    sortRuleRef.current = newRule;
                    setSortRule(newRule);
                    try {
                      window.localStorage.setItem(SORT_STORAGE_KEY, newRule);
                    } catch {
                      // Storage may be disabled; sorting still works for this mount.
                    }
                    const { sortBy: sBy, sortDir: sDir } = parseSortRule(newRule);
                    loadVideos(selectedFolderId, searchQuery, statusFilter, sBy, sDir);
                  },
                  title: '排序方式',
                  'aria-label': '排序方式',
                  style: {
                    ...inputStyle,
                    minWidth: isMobile ? '110px' : '150px',
                    cursor: 'pointer'
                  }
                },
                  h('option', { value: 'captured_at_desc' }, '拍摄时间 (最新)'),
                  h('option', { value: 'captured_at_asc' }, '拍摄时间 (最早)'),
                  h('option', { value: 'created_at_desc' }, '导入时间 (最新)'),
                  h('option', { value: 'created_at_asc' }, '导入时间 (最早)'),
                  h('option', { value: 'file_name_asc' }, '文件名 (A ➔ Z)'),
                  h('option', { value: 'file_name_desc' }, '文件名 (Z ➔ A)'),
                  h('option', { value: 'duration_desc' }, '视频时长 (长 ➔ 短)'),
                  h('option', { value: 'duration_asc' }, '视频时长 (短 ➔ 长)')
                )
              )
            ),

            // Batch Action Toolbar
            h('div', {
              style: {
                padding: '6px 12px',
                borderBottom: '1px solid var(--dsw-alias-border-l1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: selectedVideoIds.size > 0 ? 'rgba(37,99,235,0.08)' : 'transparent',
                fontSize: '12px',
                flexWrap: 'wrap',
                gap: '6px'
              }
            },
              h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' } },
                h('input', {
                  type: 'checkbox',
                  checked: videos.length > 0 && selectedVideoIds.size === videos.length,
                  onChange: toggleSelectAll
                }),
                h('span', null, `全选已加载 (${selectedVideoIds.size}/${videos.length})`)
              ),
              selectedVideoIds.size > 0 && h('div', { style: { display: 'flex', gap: '6px' } },
                h('button', {
                  style: buttonPrimaryStyle,
                  disabled: isBatchAiAnalyzing,
                  onClick: openBatchAiScope
                }, Icon.sparkles({ size: 12 }), isBatchAiAnalyzing ? '分析中...' : `批量 AI 分析 (${selectedVideoIds.size})`),
                h('button', {
                  style: buttonSecondaryStyle,
                  onClick: () => setShowBatchMoveModal(true)
                }, Icon.move({ size: 12 }), '移动'),
                h('button', {
                  style: buttonDangerStyle,
                  onClick: handleBatchDelete
                }, Icon.trash({ size: 12 }), '移出')
              )
            ),

            // Video Grid List
            h('div', {
              style: {
                flex: 1,
                overflowY: 'auto',
                padding: isMobile ? '8px' : '16px',
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(220px, 1fr))',
                gap: '12px',
                alignContent: 'start'
              }
            },
              videos.map(v => {
                const isSelected = selectedVideo && selectedVideo.id === v.id;
                const isChecked = selectedVideoIds.has(v.id);
                const isMenuOpen = activeVideoMenuId === v.id;
                const isCurrentAnalyzing = aiAnalyzingId === v.id || v.status === 'analyzing';
                const isQueued = v.status === 'queued';
                const captureTime = captureTimePresentation(v, false);

                return h('div', {
                  key: v.id,
                  onMouseEnter: e => showVideoSummary(e, v),
                  onMouseLeave: hideVideoSummary,
                  onFocus: e => showVideoSummary(e, v),
                  onBlur: e => { if (!e.currentTarget.contains(e.relatedTarget)) hideVideoSummary(); },
                  tabIndex: 0,
                  title: v.summary || undefined,
                  'aria-describedby': summaryVideoId === v.id && v.summary ? `video-summary-${v.id}` : undefined,
                  onKeyDown: e => { if (e.key === 'Escape') hideVideoSummary(); else if (e.key === 'Enter' && e.target === e.currentTarget) loadVideoDetail(v.id); },
                  onClick: () => loadVideoDetail(v.id),
                  style: {
                    backgroundColor: 'var(--dsw-alias-bg-layer-1)',
                    borderRadius: '8px',
                    border: `2px solid ${isSelected ? '#2563eb' : 'var(--dsw-alias-border-l1)'}`,
                    cursor: 'pointer',
                    overflow: 'visible',
                    display: 'flex',
                    flexDirection: isMobile ? 'row' : 'column',
                    position: 'relative',
                    transition: 'all 0.15s ease',
                    boxShadow: isSelected ? '0 4px 12px rgba(37,99,235,0.2)' : 'none'
                  }
                },
                  // Storyboard / Thumbnail
                  h('div', {
                    style: {
                      width: isMobile ? '130px' : '100%',
                      height: isMobile ? '95px' : '120px',
                      backgroundColor: 'rgba(0,0,0,0.5)',
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      borderRadius: isMobile ? '6px 0 0 6px' : '6px 6px 0 0',
                      flexShrink: 0
                    }
                  },
                    // Checkbox
                    h('input', {
                      type: 'checkbox',
                      checked: isChecked,
                      onClick: (e) => toggleVideoSelect(v.id, e),
                      style: {
                        position: 'absolute',
                        top: '6px',
                        left: '6px',
                        zIndex: 10,
                        cursor: 'pointer',
                        transform: 'scale(1.15)'
                      }
                    }),
                    // Storyboard image
                    v.storyboard_path
                      ? h('img', {
                          src: `/api/media-center/videos/${v.id}/storyboard?v=${encodeURIComponent(v.updated_at || '')}`,
                          style: { width: '100%', height: '100%', objectFit: 'cover' },
                          alt: v.file_name
                        })
                      : h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '11px' } },
                          v.storyboard_status === 'pending' ? '故事板等待处理' : v.storyboard_status === 'generating' ? '正在生成故事板…' :
                          v.storyboard_status === 'failed' ? '故事板生成失败' : v.storyboard_status === 'not_started' ? '故事板未生成' : '无故事板大图'),
                    v.storyboard_status && v.storyboard_status !== 'ready' && h('span', {
                      style: { position: 'absolute', top: '6px', right: '6px', padding: '2px 5px', borderRadius: '3px',
                        backgroundColor: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)', fontSize: '10px', zIndex: 5 }
                    }, v.storyboard_status === 'pending' ? '故事板排队' : v.storyboard_status === 'generating' ? '故事板生成中' : v.storyboard_status === 'not_started' ? '故事板未生成' : '故事板失败'),
                    // Duration badge
                    h('span', {
                      style: {
                        position: 'absolute',
                        bottom: '4px',
                        right: '4px',
                        backgroundColor: 'rgba(0,0,0,0.75)',
                        color: '#fff',
                        fontSize: '9px',
                        padding: '1px 4px',
                        borderRadius: '3px'
                      }
                    }, formatDuration(v.duration)),
                    // Status Badge (High-contrast on any thumbnail in both light & dark themes)
                    h('span', {
                      title: v.status === 'error' ? (v.ai_error || 'AI 分析失败') : undefined,
                      style: {
                        position: 'absolute',
                        bottom: '4px',
                        left: '4px',
                        backgroundColor: isCurrentAnalyzing
                          ? 'rgba(245, 158, 11, 0.9)'
                          : v.status === 'analyzed'
                            ? 'rgba(34, 197, 94, 0.9)'
                            : 'rgba(51, 65, 85, 0.88)', // Slate-700 solid dark gray, never white in light theme
                        color: '#ffffff',
                        border: '1px solid rgba(255, 255, 255, 0.18)',
                        fontSize: '9px',
                        padding: '1px 5px',
                        borderRadius: '3px',
                        fontWeight: 500,
                        backdropFilter: 'blur(2px)'
                      }
                    }, isQueued ? '排队中' : isCurrentAnalyzing ? '分析中...' : (v.status === 'analyzed' ? '已分析' : v.status === 'error' ? '分析失败' : '待分析'))
                  ),

                  summaryVideoId === v.id && !isMenuOpen && v.summary && h('div', {
                    role: 'tooltip', id: `video-summary-${v.id}`,
                    style: { position: 'fixed', top: summaryAnchor?.top ?? 0, left: summaryAnchor?.left ?? 0, width: summaryAnchor?.width ?? 300, zIndex: 60,
                      padding: '10px', borderRadius: '6px', border: '1px solid var(--dsw-alias-border-l2)',
                      backgroundColor: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
                      boxShadow: '0 4px 16px rgba(0,0,0,0.25)', fontSize: '12px', lineHeight: '1.5',
                      maxHeight: 'min(240px, 50vh)', overflow: 'hidden', overflowWrap: 'anywhere', pointerEvents: 'none' }
                  }, h('strong', { style: { display: 'block', marginBottom: '4px' } }, '视频摘要'), v.summary),

                  // Popup Menu
                  isMenuOpen && h('div', {
                    style: { ...contextMenuStyle, top: isMobile ? '24px' : '32px', right: '6px' },
                    onClick: (e) => e.stopPropagation()
                  },
                    h('div', {
                      style: { ...contextMenuItemStyle, opacity: (isQueued || isCurrentAnalyzing) ? 0.5 : 1, cursor: (isQueued || isCurrentAnalyzing) ? 'not-allowed' : 'pointer' },
                      'aria-disabled': isQueued || isCurrentAnalyzing,
                      onMouseEnter: (e) => e.currentTarget.style.backgroundColor = 'var(--dsw-alias-bg-layer-2)',
                      onMouseLeave: (e) => e.currentTarget.style.backgroundColor = 'transparent',
                      onClick: () => {
                        if (isQueued || isCurrentAnalyzing) return;
                        setActiveVideoMenuId(null);
                        handleAiAnalyze(v.id);
                      }
                    }, Icon.sparkles({ size: 12, color: '#3b82f6' }), isQueued ? '排队中' : isCurrentAnalyzing ? '分析中...' : v.status === 'error' ? '重试 AI 深度分析' : '直接 AI 深度分析'),
                    h('div', {
                      style: { ...contextMenuItemStyle, opacity: v.storyboard_status === 'generating' ? 0.5 : 1, cursor: v.storyboard_status === 'generating' ? 'not-allowed' : 'pointer' },
                      onMouseEnter: (e) => e.currentTarget.style.backgroundColor = 'var(--dsw-alias-bg-layer-2)',
                      onMouseLeave: (e) => e.currentTarget.style.backgroundColor = 'transparent',
                      onClick: () => {
                        if (v.storyboard_status === 'generating') return;
                        setActiveVideoMenuId(null);
                        regenerateStoryboard(v.id);
                      }
                    }, Icon.clapperboard({ size: 12 }), '重新生成故事板'),
                    h('div', {
                      style: contextMenuItemStyle,
                      onMouseEnter: (e) => e.currentTarget.style.backgroundColor = 'var(--dsw-alias-bg-layer-2)',
                      onMouseLeave: (e) => e.currentTarget.style.backgroundColor = 'transparent',
                      onClick: () => {
                        setActiveVideoMenuId(null);
                        clearCompatiblePreview(v.id);
                      }
                    }, Icon.film({ size: 12 }), '清除兼容预览缓存'),
                    h('div', {
                      style: contextMenuItemStyle,
                      onMouseEnter: (e) => e.currentTarget.style.backgroundColor = 'var(--dsw-alias-bg-layer-2)',
                      onMouseLeave: (e) => e.currentTarget.style.backgroundColor = 'transparent',
                      onClick: () => {
                        setActiveVideoMenuId(null);
                        openInSystemPlayer(v.id);
                      }
                    }, Icon.play({ size: 12 }), '用系统播放器打开'),
                    h('div', {
                      style: contextMenuItemStyle,
                      onMouseEnter: (e) => e.currentTarget.style.backgroundColor = 'var(--dsw-alias-bg-layer-2)',
                      onMouseLeave: (e) => e.currentTarget.style.backgroundColor = 'transparent',
                      onClick: () => {
                        setActiveVideoMenuId(null);
                        setSingleMoveVideoId(v.id);
                        setBatchTargetFolderId(v.folder_id || '');
                        setShowBatchMoveModal(true);
                      }
                    }, Icon.move({ size: 12 }), '移动到分类...'),
                    h('div', {
                      style: { ...contextMenuItemStyle, color: '#ef4444' },
                      onMouseEnter: (e) => e.currentTarget.style.backgroundColor = 'rgba(239,68,68,0.1)',
                      onMouseLeave: (e) => e.currentTarget.style.backgroundColor = 'transparent',
                      onClick: () => {
                        setActiveVideoMenuId(null);
                        handleDeleteSingleVideo(v.id, v.file_name);
                      }
                    }, Icon.trash({ size: 12, color: '#ef4444' }), '移出素材库')
                  ),

                  // Meta Info with Audit Pill
                  h('div', {
                    style: {
                      padding: '8px 10px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                      flex: 1,
                      overflow: 'hidden'
                    }
                  },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' } },
                      h('div', {
                        style: {
                          fontWeight: 600,
                          fontSize: '13px',
                          color: 'var(--dsw-alias-label-primary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          flex: 1
                        },
                        title: v.file_name
                      }, v.file_name),
                      h('button', {
                        title: '更多操作',
                        onClick: (e) => {
                          e.stopPropagation();
                          setActiveVideoMenuId(isMenuOpen ? null : v.id);
                        },
                        style: { ...buttonGhostStyle, padding: '2px 4px' }
                      }, Icon.moreVertical({ size: 13 }))
                    ),
                    h('div', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)', display: 'flex', gap: '8px' } },
                      h('span', null, `${v.width}x${v.height}`),
                      h('span', null, `${v.fps} fps`),
                      h('span', null, v.codec || 'MP4')
                    ),
                    h('div', {
                      style: {
                        fontSize: '11px',
                        color: 'var(--dsw-alias-label-secondary)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }
                    },
                      Icon.clock({ size: 10, color: 'var(--dsw-alias-label-secondary)' }),
                      h('span', { title: captureTime.title }, captureTime.text)
                    ),
                    // Audit Pill Badge
                    v.ai_model && h('div', {
                      style: {
                        fontSize: '10px',
                        color: '#3b82f6',
                        backgroundColor: 'rgba(59,130,246,0.08)',
                        border: '1px solid rgba(59,130,246,0.2)',
                        padding: '1px 5px',
                        borderRadius: '3px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        marginTop: '2px',
                        width: 'fit-content'
                      }
                    },
                      Icon.zap({ size: 10, color: '#3b82f6' }),
                      `${(v.ai_latency_ms ? v.ai_latency_ms / 1000 : 0).toFixed(1)}s`,
                      '·',
                      `${v.ai_total_tokens || 0} tok`,
                      '·',
                      v.ai_model
                    ),
                    (v.status === 'error' || v.ai_error) && h('div', {
                      title: v.ai_error || '旧版本未记录失败原因，可重试分析',
                      style: { fontSize: '10px', color: '#ef4444', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }
                    }, `失败原因：${v.ai_error || '旧版本未记录，可重试'}`),
                    v.folder_path && h('div', {
                      style: {
                        fontSize: '11px',
                        color: 'var(--dsw-alias-label-secondary)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        marginTop: '2px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }
                    },
                      Icon.folder({ size: 11 }),
                      v.folder_path
                    )
                  )
                );
              }),
              videos.length < videoTotal && h('div', { style: { gridColumn: '1 / -1', display: 'flex', justifyContent: 'center', padding: '8px 0 4px' } },
                h('button', { type: 'button', style: buttonSecondaryStyle, disabled: loadingMoreVideos, onClick: loadMoreVideos },
                  loadingMoreVideos ? '正在加载…' : `加载更多（已加载 ${videos.length} / ${videoTotal}）`))
            )
          );
}
