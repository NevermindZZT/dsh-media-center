// 弹层：重命名、批量移动、导入、设置与新建分类：从视频工作台拆出的纯渲染子组件，数据经 vm 传入。
function renderVideoModals(vm) {
  const { aiApiKeyInput, aiBaseUrlInput, aiCatalogWarning, aiConcurrency, aiMode, aiModelInput, aiPromptTemplate, aiProviderInput, aiProviders, aiReasoningInput, aiRetryCount, batchAiScope, batchTargetFolderId, browserData, browserLoading, buttonPrimaryStyle, buttonSecondaryStyle, cacheBusy, cacheUsage, clearPluginCache, currentSelectedFolder, defaultPromptText, ffmpegInput, ffprobeInput, flatFolderList, folders, handleBatchAiAnalyze, handleBatchMove, handleCreateFolder, handleImportSelectedFiles, handleRenameFolder, handleSaveSettings, handleScanDirectory, handleScanSelectedFolders, importNotice, importTab, inputStyle, isBatchAiAnalyzing, isImporting, isMobile, loadAiCatalog, loadBrowseDir, loadCacheUsage, loadFolders, loadShotAnalysisSettings, loadStatus, loadVideos, modalCardStyle, modalOverlayStyle, newFolderName, newFolderParentId, renamingFolder, scanDirPath, searchQuery, selectedAnalyzeableCount, selectedBrowserFiles, selectedBrowserFolders, selectedFolderId, selectedVideoIds, setAiApiKeyInput, setAiBaseUrlInput, setAiConcurrency, setAiMode, setAiModelInput, setAiPromptTemplate, setAiProviderInput, setAiReasoningInput, setAiRetryCount, setBatchAiScope, setBatchTargetFolderId, setFfmpegInput, setFfprobeInput, setImportTab, setNewFolderName, setNewFolderParentId, setRenamingFolder, setScanDirPath, setSettingsSection, setShotPrompt, setShowBatchAiScopeModal, setShowBatchMoveModal, setShowNewFolderModal, setShowScanModal, setShowSettingsModal, setSingleMoveVideoId, settingsSection, shotDefaultPrompt, shotPrompt, shotPromptError, shotPromptLoaded, showBatchAiScopeModal, showBatchMoveModal, showNewFolderModal, showScanModal, showSettingsModal, singleMoveVideoId, status, statusFilter, toggleBrowserFile, toggleBrowserFolder, toggleSelectAllBrowserFiles, toggleSelectAllBrowserFolders } = vm;
  return h(React.Fragment, null, renamingFolder && h('div', { style: modalOverlayStyle },
          h('div', { style: { ...modalCardStyle, width: isMobile ? '92vw' : '400px' } },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
              Icon.edit({ size: 18, color: '#3b82f6' }),
              h('h3', { style: { margin: 0, fontSize: '16px', fontWeight: 600 } }, '重命名分类目录')
            ),
            h('input', {
              type: 'text',
              value: renamingFolder.name,
              onChange: (e) => setRenamingFolder({ ...renamingFolder, name: e.target.value }),
              onKeyDown: (e) => {
                if (e.key === 'Enter') handleRenameFolder(renamingFolder.id, renamingFolder.name);
              },
              style: { ...inputStyle, width: '100%', marginTop: '6px' }
            }),
            h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '10px' } },
              h('button', {
                style: buttonSecondaryStyle,
                onClick: () => setRenamingFolder(null)
              }, '取消'),
              h('button', {
                style: buttonPrimaryStyle,
                onClick: () => handleRenameFolder(renamingFolder.id, renamingFolder.name)
              }, Icon.check({ size: 13 }), '确定修改')
            )
          )
        ),

        // 2. Batch Move Folder Modal
        showBatchMoveModal && h('div', { style: modalOverlayStyle },
          h('div', { style: { ...modalCardStyle, width: isMobile ? '92vw' : '420px' } },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
              Icon.move({ size: 18, color: '#3b82f6' }),
              h('h3', { style: { margin: 0, fontSize: '16px', fontWeight: 600 } },
                singleMoveVideoId ? '移动素材到分类' : `批量移动素材 (${selectedVideoIds.size}个)`
              )
            ),
            h('div', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } },
              '请选择目标分类目录（包含多级子场景）：'
            ),
            h('select', {
              value: batchTargetFolderId,
              onChange: (e) => setBatchTargetFolderId(e.target.value),
              style: { ...inputStyle, width: '100%', padding: '8px' }
            },
              h('option', { value: '' }, '根目录 (无特定分类)'),
              flatFolderList.map(f => h('option', { key: f.id, value: f.id }, f.name))
            ),
            h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '10px' } },
              h('button', {
                style: buttonSecondaryStyle,
                onClick: () => {
                  setShowBatchMoveModal(false);
                  setSingleMoveVideoId(null);
                }
              }, '取消'),
              h('button', {
                style: buttonPrimaryStyle,
                onClick: async () => {
                  if (singleMoveVideoId) {
                    await apiFetch(`/api/media-center/videos/${singleMoveVideoId}`, {
                      method: 'PUT',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ folder_id: batchTargetFolderId || null })
                    });
                    setShowBatchMoveModal(false);
                    setSingleMoveVideoId(null);
                    loadFolders();
                    loadVideos(selectedFolderId, searchQuery, statusFilter);
                  } else {
                    handleBatchMove();
                  }
                }
              }, Icon.check({ size: 13 }), '确定移动')
            )
          )
        ),

        showBatchAiScopeModal && h('div', { style: modalOverlayStyle },
          h('div', { role: 'dialog', 'aria-modal': true, 'aria-label': '选择批量 AI 分析范围', style: { ...modalCardStyle, width: isMobile ? '92vw' : '480px' } },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
              Icon.sparkles({ size: 18, color: '#3b82f6' }),
              h('h3', { style: { margin: 0, fontSize: '16px', fontWeight: 600 } }, '批量 AI 分析')
            ),
            h('div', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)', lineHeight: '1.6' } },
              `已选择 ${selectedVideoIds.size} 个视频：其中 ${selectedAnalyzedCount} 个已分析，${selectedAnalyzeableCount} 个未分析。`),
            h('label', { style: { display: 'flex', alignItems: 'flex-start', gap: '9px', padding: '10px', border: `1px solid ${batchAiScope === 'unanalyzed' ? 'var(--dsw-alias-border-l2)' : 'var(--dsw-alias-border-l1)'}`, borderRadius: '7px', cursor: 'pointer', backgroundColor: batchAiScope === 'unanalyzed' ? 'var(--dsw-alias-bg-layer-2)' : 'transparent' } },
              h('input', { type: 'radio', name: 'batch-ai-scope', checked: batchAiScope === 'unanalyzed', onChange: () => setBatchAiScope('unanalyzed'), style: { marginTop: '2px' } }),
              h('span', null, h('strong', { style: { display: 'block', fontSize: '13px' } }, `仅分析未分析过的视频 (${selectedAnalyzeableCount})`), h('span', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, '跳过已有分析结果的视频，适合导入后补齐分析。'))
            ),
            h('label', { style: { display: 'flex', alignItems: 'flex-start', gap: '9px', padding: '10px', border: `1px solid ${batchAiScope === 'all' ? 'var(--dsw-alias-border-l2)' : 'var(--dsw-alias-border-l1)'}`, borderRadius: '7px', cursor: 'pointer', backgroundColor: batchAiScope === 'all' ? 'var(--dsw-alias-bg-layer-2)' : 'transparent' } },
              h('input', { type: 'radio', name: 'batch-ai-scope', checked: batchAiScope === 'all', onChange: () => setBatchAiScope('all'), style: { marginTop: '2px' } }),
              h('span', null, h('strong', { style: { display: 'block', fontSize: '13px' } }, `分析全部所选视频 (${selectedVideoIds.size})`), h('span', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, '包括已分析视频；会重新生成候选并覆盖已有 AI 分析结果。'))
            ),
            h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' } },
              h('button', { type: 'button', style: buttonSecondaryStyle, onClick: () => setShowBatchAiScopeModal(false) }, '取消'),
              h('button', {
                type: 'button', style: buttonPrimaryStyle,
                disabled: isBatchAiAnalyzing || (batchAiScope === 'unanalyzed' ? selectedAnalyzeableCount === 0 : selectedVideoIds.size === 0),
                onClick: () => handleBatchAiAnalyze(batchAiScope)
              }, Icon.sparkles({ size: 13 }), batchAiScope === 'all' ? `分析全部 ${selectedVideoIds.size} 个` : `分析未分析 ${selectedAnalyzeableCount} 个`)
            )
          )
        ),

        // 3. Upgraded Import Modal with Parent Folder Display & Loading Feedback
        showScanModal && renderAssetImportDialog({
          isMobile, overlayStyle: modalOverlayStyle, cardStyle: modalCardStyle, ariaLabel: '导入视频素材',
          children: h(React.Fragment, null,
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' } },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
                Icon.upload({ size: 18, color: '#3b82f6' }),
                h('h3', { style: { margin: 0, fontSize: '15px', fontWeight: 600 } }, '导入视频素材')
              ),
              renderImportMethodTabs({active:importTab,onSelect:setImportTab,disabled:isImporting,secondaryStyle:buttonSecondaryStyle,primaryStyle:buttonPrimaryStyle})
            ),

            // Target Parent Folder Indicator (Fixes issue #2)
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
                h('span', null, currentSelectedFolder ? `将作为「${currentSelectedFolder.name}」的子目录导入` : '根目录 (作为顶级分类导入)')
              ),
              h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '10px' } },
                selectedFolderId ? '在左侧点击其他分类可切换' : ''
              )
            ),

            // Loading notification banner when importing
            isImporting && h('div', {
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
              importNotice || '正在处理中，请稍候...'
            ),

            // Tab 1: Visual Browser
            importTab === 'browse' && h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px', flex: 1, overflow: 'hidden' } },
              browserData && h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } },
                (browserData.drive_roots || []).map((d, i) =>
                  h('button', {
                    key: 'drive_' + i,
                    disabled: isImporting,
                    style: { ...buttonSecondaryStyle, padding: '3px 8px', fontSize: '11px' },
                    onClick: () => loadBrowseDir(d.path)
                  }, Icon.hardDrive({ size: 12 }), d.name)
                ),
                (browserData.quick_places || []).map((p, i) =>
                  h('button', {
                    key: 'quick_' + i,
                    disabled: isImporting,
                    style: { ...buttonSecondaryStyle, padding: '3px 8px', fontSize: '11px' },
                    onClick: () => loadBrowseDir(p.path)
                  }, Icon.folder({ size: 12 }), p.name)
                )
              ),

              browserData && h('div', {
                style: {
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 10px',
                  backgroundColor: 'var(--dsw-alias-bg-layer-2)',
                  borderRadius: '5px',
                  border: '1px solid var(--dsw-alias-border-l1)',
                  fontSize: '12px'
                }
              },
                browserData.parent_path && h('button', {
                  disabled: isImporting,
                  style: { ...buttonSecondaryStyle, padding: '2px 6px', fontSize: '11px' },
                  onClick: () => loadBrowseDir(browserData.parent_path)
                }, Icon.arrowUp({ size: 12 }), '上一级'),
                h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, '当前目录:'),
                h('span', {
                  style: {
                    fontWeight: 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    flex: 1
                  }
                }, browserData.current_path)
              ),

              // File & Folder Explorer View
              h('div', {
                style: {
                  flex: 1,
                  minHeight: isMobile ? '160px' : '220px',
                  maxHeight: '320px',
                  overflowY: 'auto',
                  border: '1px solid var(--dsw-alias-border-l1)',
                  borderRadius: '6px',
                  backgroundColor: 'var(--dsw-alias-bg-base)',
                  padding: '6px'
                }
              },
                browserLoading
                  ? h('div', { style: { padding: '20px', textAlign: 'center', color: 'var(--dsw-alias-label-secondary)', fontSize: '12px' } }, '正在读取目录...')
                  : browserData
                    ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '2px' } },
                        (browserData.folders || []).length > 0 && h('div', {
                          style:{padding:'6px 10px',backgroundColor:'var(--dsw-alias-bg-layer-2)',borderRadius:'4px',display:'flex',alignItems:'center',justifyContent:'space-between',fontSize:'11px'}
                        },
                          h('label',{style:{display:'inline-flex',alignItems:'center',gap:'6px',cursor:'pointer'}},
                            h('input',{type:'checkbox','aria-label':'选择当前目录所有子文件夹',disabled:isImporting||browserData.folders.length>50,checked:selectedBrowserFolders.size===browserData.folders.length,onChange:toggleSelectAllBrowserFolders,style:{cursor:'pointer'}}),
                            h('span',null,`选择子文件夹（${selectedBrowserFolders.size}/${browserData.folders.length}，最多50）`)
                          ),
                          selectedBrowserFolders.size>0&&h('span',{style:{color:'var(--dsw-alias-label-primary)',fontWeight:600}},`已选 ${selectedBrowserFolders.size} 个文件夹`)
                        ),
                        (browserData.folders || []).map(folder => {
                          const selected=selectedBrowserFolders.has(folder.path);
                          return h('div',{key:folder.path,style:{minHeight:'38px',padding:'0 4px',borderRadius:'4px',display:'flex',alignItems:'center',gap:'8px',backgroundColor:selected?'var(--dsw-alias-bg-layer-2)':'transparent',border:selected?'1px solid var(--dsw-alias-border-l2)':'1px solid transparent',fontSize:'13px'}},
                            h('input',{type:'checkbox','aria-label':`选择文件夹 ${folder.name}`,checked:selected,disabled:isImporting,onChange:()=>toggleBrowserFolder(folder.path),style:{cursor:'pointer',flexShrink:0}}),
                            h('button',{type:'button',disabled:isImporting,style:{...buttonSecondaryStyle,padding:'6px 10px',minHeight:'38px',fontSize:'13px',flex:1,textAlign:'left',display:'inline-flex',alignItems:'center',justifyContent:'space-between'},onClick:()=>loadBrowseDir(folder.path)},
                              h('span',{style:{display:'inline-flex',alignItems:'center',gap:'6px',minWidth:0}},Icon.folder({size:14,color:'var(--dsw-alias-label-secondary)'}),folder.name),
                              h('span',{style:{display:'inline-flex',alignItems:'center',gap:'3px',fontSize:'11px',color:'var(--dsw-alias-label-secondary)'}},'进入',Icon.chevronRight({size:11}))
                            )
                          );
                        }),
                        // Video Files Header with Select All
                        (browserData.video_files || []).length > 0 && h('div', {
                          style: {
                            padding: '6px 10px',
                            backgroundColor: 'var(--dsw-alias-bg-layer-2)',
                            borderRadius: '4px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            fontSize: '11px',
                            marginTop: (browserData.folders || []).length > 0 ? '6px' : '0',
                            marginBottom: '4px'
                          }
                        },
                          h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' } },
                            h('input', {
                              type: 'checkbox',
                              disabled: isImporting,
                              checked: (browserData.video_files || []).length > 0 && selectedBrowserFiles.size === browserData.video_files.length,
                              onChange: toggleSelectAllBrowserFiles,
                              style: { cursor: 'pointer' }
                            }),
                            h('span', { style: { fontWeight: 500 } },
                              `全选当前目录所有视频 (${selectedBrowserFiles.size}/${browserData.video_files.length})`
                            )
                          ),
                          selectedBrowserFiles.size > 0 && h('span', { style: { color: '#2563eb', fontWeight: 600 } },
                            `已选 ${selectedBrowserFiles.size} 项`
                          )
                        ),

                        // Video File Items with Multi-select Checkbox
                        (browserData.video_files || []).map(file => {
                          const isSelected = selectedBrowserFiles.has(file.path);
                          return h('div', {
                            key: file.path,
                            style: {
                              padding: '6px 10px',
                              borderRadius: '4px',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              backgroundColor: isSelected ? 'rgba(37, 99, 235, 0.12)' : 'transparent',
                              border: isSelected ? '1px solid rgba(37, 99, 235, 0.3)' : '1px solid transparent',
                              fontSize: '12px'
                            },
                            onMouseEnter: (e) => { if (!isSelected) e.currentTarget.style.backgroundColor = 'var(--dsw-alias-bg-layer-2)'; },
                            onMouseLeave: (e) => { if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent'; },
                            onClick: () => { if (!isImporting) toggleBrowserFile(file.path); }
                          },
                            h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: 0 } },
                              h('input', {
                                type: 'checkbox',
                                checked: isSelected,
                                disabled: isImporting,
                                onChange: () => {},
                                onClick: (e) => {
                                  e.stopPropagation();
                                  if (!isImporting) toggleBrowserFile(file.path);
                                },
                                style: { cursor: 'pointer', flexShrink: 0 }
                              }),
                              Icon.film({ size: 14, color: isSelected ? '#2563eb' : '#3b82f6' }),
                              h('span', {
                                title: file.name,
                                style: {
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                  color: isSelected ? '#2563eb' : 'var(--dsw-alias-label-primary)',
                                  fontWeight: isSelected ? 600 : 400
                                }
                              }, `${file.name} [${file.ext}]`)
                            ),
                            h('span', {
                              style: {
                                fontSize: '11px',
                                color: 'var(--dsw-alias-label-secondary)',
                                flexShrink: 0
                              }
                            }, formatFileSize(file.size))
                          );
                        }),
                        (browserData.folders.length === 0 && browserData.video_files.length === 0) &&
                          h('div', { style: { padding: '20px', textAlign: 'center', color: 'var(--dsw-alias-label-secondary)', fontSize: '12px' } }, '当前目录无视频或子文件夹')
                      )
                    : null
              ),

              // Action Toolbar
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px', flexWrap: 'wrap', gap: '6px' } },
                selectedBrowserFolders.size > 0
                  ? h('div', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-primary)', fontWeight: 600 } }, `已选 ${selectedBrowserFolders.size} 个子文件夹，将递归导入其中视频`)
                  : selectedBrowserFiles.size > 0
                    ? h('div', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-primary)', fontWeight: 600 } }, `已选 ${selectedBrowserFiles.size} 个视频文件`)
                    : h('div', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } }, '勾选视频文件或子文件夹，也可扫描当前文件夹及其子目录'),
                h('div', { style: { display: 'flex', gap: '8px' } },
                  h('button', {style:buttonSecondaryStyle,disabled:isImporting,onClick:()=>setShowScanModal(false)},'取消'),
                  selectedBrowserFolders.size > 0
                    ? h('button',{style:buttonPrimaryStyle,disabled:isImporting,onClick:handleScanSelectedFolders},isImporting?Icon.loader({size:13,color:'#fff'}):Icon.upload({size:13}),isImporting?'导入处理中...':`导入所选文件夹 (${selectedBrowserFolders.size}个)`)
                    : selectedBrowserFiles.size > 0
                      ? h('button',{style:buttonPrimaryStyle,disabled:isImporting,onClick:()=>handleImportSelectedFiles()},isImporting?Icon.loader({size:13,color:'#fff'}):Icon.upload({size:13}),isImporting?'导入处理中...':`导入所选视频 (${selectedBrowserFiles.size}个)`)
                      : h('button',{style:buttonPrimaryStyle,disabled:isImporting,onClick:()=>handleScanDirectory(browserData?browserData.current_path:null)},isImporting?Icon.loader({size:13,color:'#fff'}):Icon.upload({size:13}),isImporting?'扫描处理中...':'扫描导入当前文件夹')
                )
              )
            ),

            // Tab 2: Manual Path Input
            importTab === 'manual' && h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
              h('div', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } },
                '输入要扫描的本地物理文件夹绝对路径。系统会自动按多级子目录（如 甘南环线旅游 -> 扎尕那）进行组织，并抽取视频参数与故事板。'
              ),
              h('input', {
                type: 'text',
                value: scanDirPath,
                disabled: isImporting,
                onChange: (e) => setScanDirPath(e.target.value),
                placeholder: '例如: D:\\Footages\\甘南环线旅游',
                style: { ...inputStyle, padding: '8px', fontSize: '13px' }
              }),
              h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '10px' } },
                h('button', {
                  style: buttonSecondaryStyle,
                  disabled: isImporting,
                  onClick: () => setShowScanModal(false)
                }, '取消'),
                h('button', {
                  style: buttonPrimaryStyle,
                  disabled: isImporting,
                  onClick: () => handleScanDirectory(scanDirPath)
                },
                  isImporting ? Icon.loader({ size: 13, color: '#fff' }) : Icon.upload({ size: 13 }),
                  isImporting ? '扫描处理中...' : '开始扫描导入'
                )
              )
            )
          )
        }),

        // 4. Settings Modal
        showSettingsModal && h('div', { style: modalOverlayStyle },
          h('div', { style: { ...modalCardStyle, width: isMobile ? '96vw' : '980px', maxWidth: '96vw', height: isMobile ? '90vh' : 'min(820px,88vh)', padding: 0, gap: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' } },
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '16px 20px', borderBottom: '1px solid var(--dsw-alias-border-l1)', flexShrink: 0 } },
              h('div', null,
                h('h3', { style: { margin: 0, fontSize: '18px', fontWeight: 650, color: 'var(--dsw-alias-label-primary)' } }, '设置'),
                h('div', { style: { marginTop: '3px', fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, '媒体中心 · 分析、模型、提示词与缓存')
              ),
              h('button', { type: 'button', style: buttonSecondaryStyle, onClick: () => setShowSettingsModal(false) }, '关闭')
            ),
            h('div', { style: { display: 'flex', flexDirection: isMobile ? 'column' : 'row', flex: 1, minHeight: 0 } },
              h('nav', { 'aria-label': '设置分类', style: { width: isMobile ? '100%' : '190px', flexShrink: 0, padding: '10px', backgroundColor: 'var(--dsw-alias-bg-layer-2)', borderRight: isMobile ? 'none' : '1px solid var(--dsw-alias-border-l1)', borderBottom: isMobile ? '1px solid var(--dsw-alias-border-l1)' : 'none', display: 'flex', flexDirection: isMobile ? 'row' : 'column', gap: '4px', overflowX: isMobile ? 'auto' : 'visible' } },
                [['general', '通用设置', Icon.settings], ['ai', 'AI 与并发', Icon.sparkles], ['prompts', '分析提示词', Icon.edit], ['cache', '缓存管理', Icon.hardDrive]].map(([id, label, icon]) => h('button', {
                  key: id, type: 'button', onClick: () => setSettingsSection(id),
                  style: { display: 'flex', alignItems: 'center', gap: '9px', padding: '9px 10px', border: 'none', borderRadius: '6px', cursor: 'pointer', whiteSpace: 'nowrap', textAlign: 'left', width: isMobile ? 'auto' : '100%', backgroundColor: settingsSection === id ? 'var(--dsw-alias-bg-layer-1)' : 'transparent', color: settingsSection === id ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)', fontWeight: settingsSection === id ? 600 : 400, fontSize: '13px' }
                }, icon({ size: 15 }), label))
              ),
              h('div', { style: { flex: 1, minWidth: 0, overflowY: 'auto', padding: '18px 22px' } },
                settingsSection === 'general' && h('div', { style: { display: 'flex', flexDirection: 'column', gap: '16px' } },
                  h('div', null,
                    h('div', { style: { fontSize: '15px', fontWeight: 650, color: 'var(--dsw-alias-label-primary)' } }, '通用设置'),
                    h('div', { style: { marginTop: '4px', fontSize: '12px', color: 'var(--dsw-alias-label-secondary)', lineHeight: '1.55' } }, '配置本机媒体引擎。源视频、音频只作为只读引用，不会被复制或修改。')
                  ),
                  h('div', { style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '8px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' } },
                    h('div', null,
                      h('div', { style: { fontSize: '13px', fontWeight: 600 } }, '媒体引擎环境'),
                      h('div', { style: { marginTop: '3px', fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, '留空时自动从系统 PATH 检测 FFmpeg 与 FFprobe。修改后保存生效。')
                    ),
                    h('div', { style: { display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '12px' } },
                      h('label', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, 'FFmpeg 绝对路径',
                        h('input', { type: 'text', 'aria-label': 'FFmpeg 路径', value: ffmpegInput, onChange: (e) => setFfmpegInput(e.target.value), placeholder: 'C:\\ffmpeg\\bin\\ffmpeg.exe', style: { ...inputStyle, width: '100%', marginTop: '4px' } })),
                      h('label', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, 'FFprobe 绝对路径',
                        h('input', { type: 'text', 'aria-label': 'FFprobe 路径', value: ffprobeInput, onChange: (e) => setFfprobeInput(e.target.value), placeholder: 'C:\\ffmpeg\\bin\\ffprobe.exe', style: { ...inputStyle, width: '100%', marginTop: '4px' } }))
                    )
                  ),
                  h('div', { style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '8px', padding: '14px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' } },
                    h('div', null, h('div', { style: { fontSize: '13px', fontWeight: 600 } }, '当前运行环境'), h('div', { style: { marginTop: '3px', fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, status?.binaries?.ffmpeg ? 'FFmpeg 与 FFprobe 就绪' : '未检测到可用的 FFmpeg')),
                    h('button', { type: 'button', style: buttonSecondaryStyle, onClick: () => loadStatus() }, '重新检测')
                  )
                ),
                settingsSection === 'ai' && h('div', { style: { display: 'flex', flexDirection: 'column', gap: '16px' } },
                  h('div', null,
                    h('div', { style: { fontSize: '15px', fontWeight: 650 } }, 'AI 与并发'),
                    h('div', { style: { marginTop: '4px', fontSize: '12px', color: 'var(--dsw-alias-label-secondary)', lineHeight: '1.55' } }, '视觉模型仅用于视频故事板与镜头精读；音乐节奏、段落和切点由本地 DSP 计算，不调用图像模型。')
                  ),
                  h('div', { style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '8px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' } },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                      h('div', null, h('div', { style: { fontSize: '13px', fontWeight: 600 } }, '视觉模型'), h('div', { style: { marginTop: '3px', fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, '用于视频故事板与镜头精读；不用于音乐分析。')),
                      aiMode === 'dsh' && h('button', { type: 'button', style: buttonSecondaryStyle, onClick: loadAiCatalog }, '刷新 DSH 模型列表')
                    ),
                    aiCatalogWarning && h('div', { role: 'alert', style: { color: 'var(--dsw-alias-label-primary)', fontSize: '11px' } }, aiCatalogWarning),
                    h('label', { style: { fontSize: '11px' } }, '模型来源',
                      h('select', { value: aiMode, onChange: e => { setAiMode(e.target.value); setAiProviderInput(''); setAiModelInput(''); setAiReasoningInput(''); }, style: { ...inputStyle, width: '100%', marginTop: '4px' } },
                        h('option', { value: 'dsh' }, 'DSH 已配置模型'), h('option', { value: 'custom' }, '自定义 OpenAI 兼容端点'))),
                    aiMode === 'dsh' ? h('div', { style: { display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '12px' } },
                      h('label', { style: { fontSize: '11px' } }, 'DSH 服务商',
                        h('select', { value: aiProviderInput, onChange: e => { setAiProviderInput(e.target.value); setAiModelInput(''); setAiReasoningInput(''); }, style: { ...inputStyle, width: '100%', marginTop: '4px' } },
                          h('option', { value: '' }, '请选择服务商'), aiProviderInput && !aiProviders.some(p => p.id === aiProviderInput) && h('option', { value: aiProviderInput, disabled: true }, `${aiProviderInput}（当前不可用）`), aiProviders.map(p => h('option', { key: p.id, value: p.id }, p.name || p.id)))),
                      h('label', { style: { fontSize: '11px' } }, '模型',
                        h('select', { value: aiModelInput, onChange: e => { setAiModelInput(e.target.value); setAiReasoningInput(''); }, style: { ...inputStyle, width: '100%', marginTop: '4px' } },
                          h('option', { value: '' }, '请选择模型'), !(aiProviders.find(p => p.id === aiProviderInput)?.models || []).some(m => m.id === aiModelInput) && aiModelInput && h('option', { value: aiModelInput, disabled: true }, `${aiModelInput}（当前不可用）`),
                          (aiProviders.find(p => p.id === aiProviderInput)?.models || []).map(m => h('option', { key: m.id, value: m.id, disabled: Array.isArray(m.inputModalities) && !m.inputModalities.includes('image') }, `${m.name || m.id}${Array.isArray(m.inputModalities) ? (m.inputModalities.includes('image') ? '' : '（不支持图片）') : '（图片能力未声明）'}`)))),
                      h('label', { style: { fontSize: '11px' } }, '推理档位',
                        h('select', { value: aiReasoningInput, onChange: e => setAiReasoningInput(e.target.value), disabled: !aiModelInput || !(aiProviders.find(p => p.id === aiProviderInput)?.models || []).find(m => m.id === aiModelInput)?.reasoning?.efforts?.length, style: { ...inputStyle, width: '100%', marginTop: '4px' } },
                          h('option', { value: '' }, '请选择推理档位'), aiReasoningInput && !(aiProviders.find(p => p.id === aiProviderInput)?.models || []).find(m => m.id === aiModelInput)?.reasoning?.efforts?.some(e => e.id === aiReasoningInput) && h('option', { value: aiReasoningInput, disabled: true }, `${aiReasoningInput}（当前不可用）`),
                          ((aiProviders.find(p => p.id === aiProviderInput)?.models || []).find(m => m.id === aiModelInput)?.reasoning?.efforts || []).map(e => h('option', { key: e.id, value: e.id }, e.name || e.id)))),
                      h('div', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)', marginTop: '3px' } },
                        !aiModelInput ? '请先选择服务商和模型。' : (aiProviders.find(p => p.id === aiProviderInput)?.models || []).find(m => m.id === aiModelInput)?.reasoning_unavailable ? '无法读取模型能力，请刷新模型列表。' : (aiProviders.find(p => p.id === aiProviderInput)?.models || []).find(m => m.id === aiModelInput)?.reasoning?.efforts?.length ? '请求直接使用所选档位，不会自动换档重试。' : '该模型未声明可选择的推理档位。')
                    ) : h('div', { style: { display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '12px' } },
                      h('label', { style: { fontSize: '11px' } }, '自定义模型名称', h('input', { type: 'text', value: aiModelInput, onChange: e => setAiModelInput(e.target.value), style: { ...inputStyle, width: '100%', marginTop: '4px' } })),
                      h('label', { style: { fontSize: '11px' } }, 'API 基础端点', h('input', { type: 'text', value: aiBaseUrlInput, onChange: e => setAiBaseUrlInput(e.target.value), placeholder: 'https://example.com/v1', style: { ...inputStyle, width: '100%', marginTop: '4px' } })),
                      h('label', { style: { fontSize: '11px' } }, 'API Key（留空保留已有值）', h('input', { type: 'password', value: aiApiKeyInput, onChange: e => setAiApiKeyInput(e.target.value), autoComplete: 'new-password', style: { ...inputStyle, width: '100%', marginTop: '4px' } }))
                    )
                  ),
                  h('div', { style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '8px', padding: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', flexWrap: 'wrap' } },
                    h('div', { style: { maxWidth: '560px' } },
                      h('div', { style: { fontSize: '13px', fontWeight: 600 } }, '批量 AI 分析并发'),
                      h('div', { style: { marginTop: '3px', fontSize: '11px', color: 'var(--dsw-alias-label-secondary)', lineHeight: '1.55' } }, '同时请求远端图像模型的最大数量。模型并发能力强时可提高；过高会增加本机解码、内存与网络压力。')
                    ),
                    h('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px' } }, '最大并发',
                      h('input', { type: 'number', 'aria-label': 'AI 分析最大并发', min: 1, max: 8, step: 1, value: aiConcurrency, onChange: e => setAiConcurrency(e.target.value), style: { ...inputStyle, width: '90px' } }),
                      h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, '1–8'))
                  ),
                  h('div', { style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '8px', padding: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', flexWrap: 'wrap' } },
                    h('div', { style: { maxWidth: '560px' } },
                      h('div', { style: { fontSize: '13px', fontWeight: 600 } }, '失败自动重试'),
                      h('div', { style: { marginTop: '3px', fontSize: '11px', color: 'var(--dsw-alias-label-secondary)', lineHeight: '1.55' } }, '单条视频分析失败后自动重试的次数。重试仍失败时，卡片会保留最终失败原因。')
                    ),
                    h('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px' } }, '重试次数',
                      h('input', { type: 'number', 'aria-label': 'AI 分析失败重试次数', min: 0, max: 3, step: 1, value: aiRetryCount, onChange: e => setAiRetryCount(e.target.value), style: { ...inputStyle, width: '90px' } }),
                      h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, '0–3'))
                  )
                ),
                settingsSection === 'prompts' && h('div', { style: { display: 'flex', flexDirection: 'column', gap: '16px' } },
                  h('div', null, h('div', { style: { fontSize: '15px', fontWeight: 650 } }, '分析提示词'), h('div', { style: { marginTop: '4px', fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } }, '提示词影响模型对视频与镜头的理解；修改后点击“保存全部配置”生效。')),
                  h('div', { style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '8px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '8px' } },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } }, h('div', { style: { fontSize: '13px', fontWeight: 600 } }, 'AI 视频分析提示词'), h('button', { type: 'button', style: { ...buttonSecondaryStyle, padding: '3px 9px', fontSize: '11px' }, onClick: () => setAiPromptTemplate(defaultPromptText) }, '恢复默认')),
                    h('div', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, '支持变量：{{video_name}}, {{duration}}, {{resolution}}, {{fps}}, {{folder_name}}'),
                    h('textarea', { rows: 9, 'aria-label': 'AI 视频分析提示词', value: aiPromptTemplate, onChange: (e) => setAiPromptTemplate(e.target.value), style: { ...inputStyle, resize: 'vertical', lineHeight: '1.45', fontFamily: 'monospace', fontSize: '11px' } })
                  ),
                  h('div', { style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '8px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '8px' } },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } }, h('div', { style: { fontSize: '13px', fontWeight: 600 } }, '镜头深度分析提示词'), h('button', { type: 'button', style: { ...buttonSecondaryStyle, padding: '3px 9px', fontSize: '11px' }, disabled: !shotPromptLoaded, onClick: () => setShotPrompt(shotDefaultPrompt) }, '恢复默认')),
                    h('div', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, '仅影响单片段镜头精读。'),
                    shotPromptError && h('div', { role: 'alert', style: { fontSize: '11px', color: 'var(--dsw-alias-label-primary)' } }, shotPromptError, h('button', { type: 'button', style: buttonSecondaryStyle, onClick: loadShotAnalysisSettings }, '重试读取')),
                    h('textarea', { 'aria-label': '镜头深度分析提示词', rows: 9, value: shotPrompt, disabled: !shotPromptLoaded, onChange: e => setShotPrompt(e.target.value), style: { ...inputStyle, resize: 'vertical', lineHeight: '1.45', fontFamily: 'monospace', fontSize: '11px' } })
                  )
                ),
                settingsSection === 'cache' && h('div', { style: { display: 'flex', flexDirection: 'column', gap: '16px' } },
                  h('div', null, h('div', { style: { fontSize: '15px', fontWeight: 650 } }, '缓存管理'), h('div', { style: { marginTop: '4px', fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } }, '仅清理插件生成的衍生文件；源视频、音频和导出工程不受影响。')),
                  h('div', { style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '8px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' } },
                    h('div', { style: { fontSize: '13px', fontWeight: 600 } }, '缓存占用'),
                    h('div', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)', lineHeight: '1.8' } },
                      cacheUsage ? `故事板 ${formatFileSize(cacheUsage.storyboards)} · 兼容预览 ${formatFileSize(cacheUsage.previews)} · 关键帧 ${formatFileSize(cacheUsage.keyframes)} · 音乐特征 ${formatFileSize(cacheUsage.music_features)}` : '点击设置时统计缓存占用。',
                      cacheUsage && h('div', { style: { fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } }, `合计 ${formatFileSize(cacheUsage.total)}`)),
                    h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
                      h('button', { type: 'button', style: buttonSecondaryStyle, disabled: cacheBusy, onClick: () => clearPluginCache('previews') }, '仅清理兼容预览'),
                      h('button', { type: 'button', style: buttonSecondaryStyle, disabled: cacheBusy, onClick: () => clearPluginCache('all') }, '清理全部缓存'),
                      h('button', { type: 'button', style: buttonSecondaryStyle, disabled: cacheBusy, onClick: loadCacheUsage }, '刷新占用'))
                  ),
                  h('div', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, '清理故事板后，列表中的故事板会重置为未生成，可再次按需生成。')
                )
              )
            ),
            h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px', padding: '12px 20px', borderTop: '1px solid var(--dsw-alias-border-l1)', flexShrink: 0 } },
              h('button', { type: 'button', style: buttonSecondaryStyle, onClick: () => setShowSettingsModal(false) }, '取消'),
              h('button', { type: 'button', style: buttonPrimaryStyle, onClick: handleSaveSettings }, Icon.check({ size: 13 }), '保存全部配置')
            )
          )
        ),

        // 5. New Folder Modal
        showNewFolderModal && h('div', { style: modalOverlayStyle },
          h('div', { style: { ...modalCardStyle, width: isMobile ? '92vw' : '400px' } },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
              Icon.folderPlus({ size: 18, color: '#3b82f6' }),
              h('h3', { style: { margin: 0, fontSize: '16px', fontWeight: 600 } }, '新建分类目录')
            ),
            h('label', { style: { fontSize: '12px' } }, '分类名称:'),
            h('input', {
              type: 'text',
              value: newFolderName,
              onChange: (e) => setNewFolderName(e.target.value),
              placeholder: '如: 甘加秘境 / 人物特写',
              style: inputStyle
            }),
            h('label', { style: { fontSize: '12px' } }, '归属父目录 (留空为顶级项目):'),
            h('select', {
              value: newFolderParentId,
              onChange: (e) => setNewFolderParentId(e.target.value),
              style: inputStyle
            },
              h('option', { value: '' }, '顶级目录 (一级项目)'),
              flatFolderList.map(f => h('option', { key: f.id, value: f.id }, f.name))
            ),
            h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '10px' } },
              h('button', {
                style: buttonSecondaryStyle,
                onClick: () => setShowNewFolderModal(false)
              }, '取消'),
              h('button', {
                style: buttonPrimaryStyle,
                onClick: handleCreateFolder
              }, Icon.plus({ size: 13 }), '创建')
            )
          )
        ));
}
