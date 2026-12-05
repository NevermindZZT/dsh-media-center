// 右栏：素材详情工作台：从视频工作台拆出的纯渲染子组件，数据经 vm 传入。
function renderVideoDetail(vm) {
  const { activeTab, activeVideoMenuId, aiAnalyzingId, applyingShotRun, applyingShotRunRef, buttonDangerStyle, buttonPrimaryStyle, buttonSecondaryStyle, contextMenuItemStyle, contextMenuStyle, editingAudio, editingMeta, editingRef, editingShots, flatFolderList, handleAiAnalyze, handleDeleteSingleVideo, handleJumpToShot, handleSaveAudio, handleSaveMeta, handleSaveShots, handleShotDeepAnalysis, hasActiveShotAnalysis, inputStyle, isEditingAudio, isEditingMeta, isEditingShots, isMobile, loadShotRuns, loadVideoDetail, newTagInput, openInSystemPlayer, openShotRun, previewInfo, renderShotAnalysis, rightColStyle, selectedVideo, setActiveTab, setActiveVideoMenuId, setBatchTargetFolderId, setEditingAudio, setEditingMeta, setEditingShots, setIsEditingAudio, setIsEditingMeta, setIsEditingShots, setMobileTab, setNewTagInput, setOpenShotRun, setShowBatchMoveModal, setSingleMoveVideoId, shotLocksRef, shotRunLoading, startCompatiblePreview, status, videoRef } = vm;
  return h('div', { style: rightColStyle },
            selectedVideo
              ? h('div', { style: { display: 'flex', flexDirection: 'column', height: '100%' } },
                  // Mobile Header with Return Button
                  isMobile && h('div', {
                    style: {
                      padding: '6px 10px',
                      backgroundColor: 'var(--dsw-alias-bg-layer-2)',
                      borderBottom: '1px solid var(--dsw-alias-border-l1)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px'
                    }
                  },
                    h('button', {
                      style: { ...buttonSecondaryStyle, padding: '4px 8px', fontSize: '11px' },
                      onClick: () => setMobileTab('videos')
                    }, Icon.arrowLeft({ size: 12 }), '返回素材列表'),
                    h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } }, '当前预览与分析')
                  ),
                  // Video Player
                  h('div', {
                    style: {
                      width: '100%',
                      height: isMobile ? '180px' : '200px',
                      backgroundColor: '#000',
                      position: 'relative'
                    }
                  },
                    previewInfo?.required && previewInfo.status !== 'ready'
                      ? h('div', { style: { height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '12px', color: '#fff', fontSize: '12px', textAlign: 'center' } },
                          previewInfo.status === 'generating'
                            ? h(React.Fragment, null, Icon.loader({ size: 18, color: '#fff' }), '正在生成浏览器兼容预览（H.264），完成后自动播放…')
                            : previewInfo.status === 'failed'
                              ? h(React.Fragment, null, '兼容预览生成失败，可重试。',
                                  h('button', { type: 'button', style: buttonSecondaryStyle, onClick: () => startCompatiblePreview() }, '重试生成'))
                              : h(React.Fragment, null, `此视频编码为 ${previewInfo.codec || 'HEVC'}，当前浏览器无法直接播放。`,
                                  h('button', { type: 'button', style: buttonPrimaryStyle, onClick: () => startCompatiblePreview() }, '生成兼容预览')))
                      : h('video', {
                          ref: videoRef,
                          src: previewInfo?.required
                            ? `/api/media-center/videos/${selectedVideo.id}/stream?preview=1&v=${encodeURIComponent(selectedVideo.updated_at || '')}`
                            : `/api/media-center/videos/${selectedVideo.id}/stream`,
                          controls: true,
                          style: { width: '100%', height: '100%' }
                        })
                  ),
                  // Detail Header & More Menu
                  h('div', {
                    style: {
                      padding: '8px 12px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      borderBottom: '1px solid var(--dsw-alias-border-l1)',
                      position: 'relative'
                    }
                  },
                    h('div', { style: { fontWeight: 600, fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: isMobile ? '240px' : '320px' } },
                      selectedVideo.file_name
                    ),
                    h('button', {
                      title: '素材选项',
                      onClick: (e) => {
                        e.stopPropagation();
                        setActiveVideoMenuId(activeVideoMenuId === 'detail_menu' ? null : 'detail_menu');
                      },
                      style: { ...buttonSecondaryStyle, padding: '4px 8px' }
                    }, Icon.moreHorizontal({ size: 14 })),

                    // Detail Popup Menu
                    activeVideoMenuId === 'detail_menu' && h('div', {
                      style: { ...contextMenuStyle, top: '34px', right: '12px' },
                      onClick: (e) => e.stopPropagation()
                    },
                      h('div', {
                        style: contextMenuItemStyle,
                        onMouseEnter: (e) => e.currentTarget.style.backgroundColor = 'var(--dsw-alias-bg-layer-2)',
                        onMouseLeave: (e) => e.currentTarget.style.backgroundColor = 'transparent',
                        onClick: () => {
                          setActiveVideoMenuId(null);
                          openInSystemPlayer(selectedVideo.id);
                        }
                      }, Icon.play({ size: 12 }), '用系统播放器打开原视频'),
                      h('div', {
                        style: contextMenuItemStyle,
                        onMouseEnter: (e) => e.currentTarget.style.backgroundColor = 'var(--dsw-alias-bg-layer-2)',
                        onMouseLeave: (e) => e.currentTarget.style.backgroundColor = 'transparent',
                        onClick: () => {
                          setActiveVideoMenuId(null);
                          setSingleMoveVideoId(selectedVideo.id);
                          setBatchTargetFolderId(selectedVideo.folder_id || '');
                          setShowBatchMoveModal(true);
                        }
                      }, Icon.move({ size: 12 }), '移动到分类...'),
                      h('div', {
                        style: { ...contextMenuItemStyle, color: '#ef4444' },
                        onMouseEnter: (e) => e.currentTarget.style.backgroundColor = 'rgba(239,68,68,0.1)',
                        onMouseLeave: (e) => e.currentTarget.style.backgroundColor = 'transparent',
                        onClick: () => {
                          setActiveVideoMenuId(null);
                          handleDeleteSingleVideo(selectedVideo.id, selectedVideo.file_name);
                        }
                      }, Icon.trash({ size: 12, color: '#ef4444' }), '移出素材库')
                    )
                  ),

                  // Tab Buttons (Clean, without "可编辑" text)
                  h('div', {
                    style: {
                      display: 'flex',
                      borderBottom: '1px solid var(--dsw-alias-border-l1)',
                      backgroundColor: 'var(--dsw-alias-bg-layer-2)'
                    }
                  },
                    ['shots', 'audio', 'meta'].map(tab => {
                      const labels = { shots: '分镜解析', audio: '音频与提示', meta: '基础信息' };
                      const isTabActive = activeTab === tab;
                      return h('button', {
                        key: tab,
                        onClick: () => setActiveTab(tab),
                        style: {
                          flex: 1,
                          padding: '9px 0',
                          border: 'none',
                          borderBottom: isTabActive ? '2px solid #2563eb' : 'none',
                          backgroundColor: 'transparent',
                          color: isTabActive ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)',
                          fontWeight: isTabActive ? 600 : 400,
                          fontSize: '12px',
                          cursor: 'pointer'
                        }
                      }, labels[tab]);
                    })
                  ),

                  // Tab Content Box
                  h('div', { style: { flex: 1, overflowY: 'auto', padding: '12px' } },
                    // Tab 1: Shots
                    activeTab === 'shots' && h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
                      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                        h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } },
                          `共 ${editingShots.length} 个分镜镜头`
                        ),
                        h('div', { style: { display: 'flex', gap: '6px' } },
                          !isEditingShots
                            ? h('button', {
                                style: buttonSecondaryStyle,
                                disabled: !!applyingShotRun,
                                onClick: () => { if (!applyingShotRunRef.current) setIsEditingShots(true); }
                              }, Icon.edit({ size: 12 }), '编辑分镜')
                            : h('button', {
                                style: buttonSecondaryStyle,
                                onClick: () => {
                                  const newIndex = editingShots.length + 1;
                                  const lastShot = editingShots[editingShots.length - 1];
                                  const start = lastShot ? lastShot.end_time : 0;
                                  setEditingShots([
                                    ...editingShots,
                                    {
                                      shot_index: newIndex,
                                      start_time: start,
                                      end_time: start + 3,
                                      shot_type: '中景',
                                      camera_movement: '固定',
                                      subject: '',
                                      visual_description: '',
                                      quality_score: 3.5
                                    }
                                  ]);
                                }
                              }, Icon.plus({ size: 12 }), '新增分镜'),
                          h('button', {
                            style: buttonPrimaryStyle,
                            disabled: aiAnalyzingId === selectedVideo.id || selectedVideo.status === 'analyzing' || selectedVideo.status === 'queued',
                            onClick: () => handleAiAnalyze(selectedVideo.id)
                          },
                            Icon.sparkles({ size: 12 }),
                            selectedVideo.status === 'queued' ? '排队中' : (aiAnalyzingId === selectedVideo.id || selectedVideo.status === 'analyzing') ? '分析中...' : 'AI 深度分析'
                          )
                        )
                      ),

                      // Shots List
                      editingShots.map((shot, idx) =>
                        h('div', {
                          key: idx,
                          style: {
                            minWidth: 0,
                            width: '100%',
                            boxSizing: 'border-box',
                            backgroundColor: 'var(--dsw-alias-bg-layer-2)',
                            border: '1px solid var(--dsw-alias-border-l1)',
                            borderRadius: '6px',
                            padding: isMobile ? '10px' : '12px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '8px'
                          }
                        },
                          // Header line
                          h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: '7px', minWidth: 0, width: '100%' } },
                            isEditingShots
                              ? h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
                                  h('span', { style: { fontWeight: 600, fontSize: '12px' } }, `镜头 #${shot.shot_index}`),
                                  h('input', {
                                    type: 'number',
                                    value: shot.start_time,
                                    step: 0.1,
                                    onChange: (e) => {
                                      const updated = [...editingShots];
                                      updated[idx].start_time = parseFloat(e.target.value) || 0;
                                      setEditingShots(updated);
                                    },
                                    style: { ...inputStyle, width: '56px', padding: '2px 4px' }
                                  }),
                                  h('span', null, '-'),
                                  h('input', {
                                    type: 'number',
                                    value: shot.end_time,
                                    step: 0.1,
                                    onChange: (e) => {
                                      const updated = [...editingShots];
                                      updated[idx].end_time = parseFloat(e.target.value) || 0;
                                      setEditingShots(updated);
                                    },
                                    style: { ...inputStyle, width: '56px', padding: '2px 4px' }
                                  }),
                                  h('span', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, '秒')
                                )
                              : h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', minWidth: 0, width: '100%' } },
                                  h('span', { style: { fontWeight: 600, fontSize: '12px', color: 'var(--dsw-alias-label-primary)', minWidth: 0, overflowWrap: 'anywhere' } },
                                    `镜头 #${shot.shot_index} · ${formatDuration(shot.start_time)} – ${formatDuration(shot.end_time)}`
                                  ),
                                  h('span', {
                                    style: {
                                      fontSize: '10px',
                                      padding: '1px 5px',
                                      borderRadius: '3px',
                                      backgroundColor: 'rgba(59, 130, 246, 0.15)',
                                      color: '#3b82f6'
                                    }
                                  }, shot.shot_type || '中景'),
                                  h('span', {
                                    style: {
                                      fontSize: '10px',
                                      padding: '1px 5px',
                                      borderRadius: '3px',
                                      backgroundColor: 'var(--dsw-alias-bg-base)',
                                      color: 'var(--dsw-alias-label-secondary)'
                                    }
                                  }, shot.camera_movement || '固定'),
                                  shot.quality_score && h('span', {
                                    style: {
                                      fontSize: '10px',
                                      padding: '1px 5px',
                                      borderRadius: '3px',
                                      backgroundColor: 'rgba(34, 197, 94, 0.15)',
                                      color: '#22c55e'
                                    }
                                  }, `★ ${shot.quality_score}`)
                                ),
                            h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', width: '100%', minWidth: 0 } },
                              h('button', {
                                type: 'button',
                                style: { ...buttonPrimaryStyle, padding: '5px 9px', fontSize: '11px', minHeight: '30px', whiteSpace: 'nowrap' },
                                onClick: () => handleJumpToShot(shot.start_time)
                              }, Icon.play({ size: 11, fill: '#fff', color: '#fff' }), '播放片段'),
                              !isEditingShots && h('button', {
                                type: 'button',
                                style: { ...buttonSecondaryStyle, padding: '5px 9px', fontSize: '11px', minHeight: '30px', whiteSpace: 'nowrap' },
                                disabled: !shot.id || editingRef.current || !!applyingShotRun || !!shotRunLoading[shot.id] || hasActiveShotAnalysis(shot.id),
                                title: shot.id ? '对当前镜头时间范围进行精读' : '请先保存镜头',
                                onClick: () => handleShotDeepAnalysis(selectedVideo.id, shot.id)
                              }, Icon.sparkles({ size: 11 }), hasActiveShotAnalysis(shot.id) ? '分析中' : '深度分析'),
                              !isEditingShots && h('button', {
                                type: 'button',
                                style: { ...buttonSecondaryStyle, padding: '5px 9px', fontSize: '11px', minHeight: '30px', whiteSpace: 'nowrap' },
                                disabled: !shot.id,
                                onClick: () => {
                                  if (!openShotRun[shot.id] && !shotLocksRef.current.has(shot.id)) loadShotRuns(selectedVideo.id, shot.id);
                                  setOpenShotRun(current => ({ ...current, [shot.id]: !current[shot.id] }));
                                }
                              }, openShotRun[shot.id] ? '收起结果' : '分析记录'),
                              isEditingShots && h('button', {
                                style: { ...buttonDangerStyle, padding: '2px 6px', fontSize: '10px' },
                                onClick: () => {
                                  setEditingShots(editingShots.filter((_, i) => i !== idx));
                                }
                              }, Icon.trash({ size: 9 }))
                            )
                          ),

                          // Edit inputs
                          isEditingShots && h('div', { style: { display: 'flex', gap: '6px' } },
                            h('select', {
                              value: shot.shot_type || '中景',
                              onChange: (e) => {
                                const updated = [...editingShots];
                                updated[idx].shot_type = e.target.value;
                                setEditingShots(updated);
                              },
                              style: { ...inputStyle, flex: 1, padding: '3px 6px' }
                            },
                              ['特写', '大特写', '中景', '全景', '远景', '大远景'].map(st => h('option', { key: st, value: st }, `景别: ${st}`))
                            ),
                            h('select', {
                              value: shot.camera_movement || '固定',
                              onChange: (e) => {
                                const updated = [...editingShots];
                                updated[idx].camera_movement = e.target.value;
                                setEditingShots(updated);
                              },
                              style: { ...inputStyle, flex: 1, padding: '3px 6px' }
                            },
                              ['固定', '推镜头', '拉镜头', '摇镜头', '移镜头', '跟镜头', '航拍俯瞰推镜头', '升降镜头'].map(cm => h('option', { key: cm, value: cm }, `运镜: ${cm}`))
                            ),
                            h('input', {
                              type: 'number',
                              placeholder: '评分',
                              step: 0.1, min: 1, max: 5,
                              value: shot.quality_score || 3.5,
                              onChange: (e) => {
                                const updated = [...editingShots];
                                updated[idx].quality_score = parseFloat(e.target.value) || 3;
                                setEditingShots(updated);
                              },
                              style: { ...inputStyle, width: '60px', padding: '3px 6px' }
                            })
                          ),

                          // Description
                          isEditingShots
                            ? h('textarea', {
                                rows: 2,
                                value: shot.visual_description || '',
                                placeholder: '画面详细内容描述与情节...',
                                onChange: (e) => {
                                  const updated = [...editingShots];
                                  updated[idx].visual_description = e.target.value;
                                  setEditingShots(updated);
                                },
                                style: { ...inputStyle, resize: 'vertical', lineHeight: '1.4' }
                              })
                            : h('div', {
                                style: {
                                  fontSize: '12px',
                                  color: 'var(--dsw-alias-label-primary)',
                                  lineHeight: '1.5',
                                  marginTop: '2px'
                                }
                              }, shot.visual_description || '暂无详细描述'),
                          !isEditingShots && shot.id && openShotRun[shot.id] && renderShotAnalysis(shot, selectedVideo.id)
                        )
                      ),

                      // Edit mode action buttons
                      isEditingShots && h('div', { style: { display: 'flex', gap: '8px', marginTop: '6px' } },
                        h('button', {
                          style: { ...buttonSecondaryStyle, flex: 1, justifyContent: 'center' },
                          onClick: () => {
                            setIsEditingShots(false);
                            loadVideoDetail(selectedVideo.id);
                          }
                        }, '取消'),
                        h('button', {
                          style: { ...buttonPrimaryStyle, flex: 2, justifyContent: 'center' },
                          onClick: handleSaveShots
                        }, Icon.check({ size: 14 }), '保存分镜修改')
                      )
                    ),

                    // Tab 2: Audio & Cues
                    activeTab === 'audio' && editingAudio && h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
                      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                        h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } }, '音频特征与字幕解析'),
                        !isEditingAudio && h('button', {
                          style: buttonSecondaryStyle,
                          onClick: () => setIsEditingAudio(true)
                        }, Icon.edit({ size: 12 }), '编辑音频')
                      ),

                      // Audio Overview
                      isEditingAudio
                        ? h('div', { style: { display: 'flex', gap: '8px' } },
                            h('div', { style: { flex: 1 } },
                              h('label', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, '音乐节奏 BPM:'),
                              h('input', {
                                type: 'number',
                                value: editingAudio.bpm > 0 ? editingAudio.bpm : '',
                                placeholder: '未知',
                                onChange: (e) => setEditingAudio({ ...editingAudio, bpm: e.target.value === '' ? null : Number(e.target.value) }),
                                style: { ...inputStyle, width: '100%', marginTop: '3px' }
                              })
                            ),
                            h('div', { style: { flex: 1 } },
                              h('label', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, '配乐类型:'),
                              h('select', {
                                value: editingAudio.bgm_type || '无',
                                onChange: (e) => setEditingAudio({ ...editingAudio, bgm_type: e.target.value }),
                                style: { ...inputStyle, width: '100%', marginTop: '3px' }
                              },
                                ['无', '纯人声', '背景音乐', '环境音', '民族交响配乐', '电子鼓点'].map(m => h('option', { key: m, value: m }, m))
                              )
                            ),
                            h('div', { style: { flex: 1 } },
                              h('label', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, '音乐情绪:'),
                              h('input', {
                                type: 'text',
                                value: editingAudio.bgm_mood || '',
                                onChange: (e) => setEditingAudio({ ...editingAudio, bgm_mood: e.target.value }),
                                style: { ...inputStyle, width: '100%', marginTop: '3px' }
                              })
                            )
                          )
                        : h('div', {
                            style: {
                              display: 'flex',
                              gap: '12px',
                              backgroundColor: 'var(--dsw-alias-bg-layer-2)',
                              padding: '10px 12px',
                              borderRadius: '6px',
                              fontSize: '12px'
                            }
                          },
                            h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } },
                              Icon.music({ size: 14, color: '#3b82f6' }),
                              `节奏 BPM: ${editingAudio.bpm > 0 ? `${editingAudio.bpm}（来源未确认）` : '未知'}`
                            ),
                            h('span', null, `配乐: ${editingAudio.bgm_type || '无'}`),
                            h('span', null, `情绪: ${editingAudio.bgm_mood || '自然'}`)
                          ),

                      // Silence intervals
                      h('div', {
                        style: {
                          fontWeight: 600,
                          fontSize: '12px',
                          marginTop: '6px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '5px'
                        }
                      },
                        Icon.volumeX({ size: 13, color: '#ef4444' }),
                        '静音停顿区间 (Silence Intervals)'
                      ),
                      (selectedVideo.audio?.silence_intervals || []).length > 0
                        ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px' } },
                            selectedVideo.audio.silence_intervals.map((si, i) =>
                              h('span', {
                                key: i,
                                style: {
                                  fontSize: '11px',
                                  padding: '2px 6px',
                                  backgroundColor: 'rgba(239, 68, 68, 0.15)',
                                  color: '#ef4444',
                                  border: '1px solid rgba(239, 68, 68, 0.3)',
                                  borderRadius: '3px'
                                }
                              }, `${si.start}s - ${si.end}s (${si.duration}s)`)
                            )
                          )
                        : h('div', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, '无明显停顿区间'),

                      // Transcripts
                      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px' } },
                        h('div', {
                          style: {
                            fontWeight: 600,
                            fontSize: '12px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '5px'
                          }
                        },
                          Icon.messageSquare({ size: 13, color: '#3b82f6' }),
                          '语音字幕转录 (Transcripts)'
                        ),
                        isEditingAudio && h('button', {
                          style: { ...buttonSecondaryStyle, padding: '2px 8px', fontSize: '11px' },
                          onClick: () => {
                            const current = editingAudio.transcripts || [];
                            const last = current[current.length - 1];
                            const start = last ? last.end : 0;
                            setEditingAudio({
                              ...editingAudio,
                              transcripts: [...current, { start, end: start + 2, text: '', speaker: '旁白' }]
                            });
                          }
                        }, Icon.plus({ size: 11 }), '新增字幕行')
                      ),

                      // Transcripts list
                      (editingAudio.transcripts || []).length > 0
                        ? editingAudio.transcripts.map((t, i) =>
                            isEditingAudio
                              ? h('div', {
                                  key: i,
                                  style: {
                                    display: 'flex',
                                    gap: '4px',
                                    alignItems: 'center',
                                    backgroundColor: 'var(--dsw-alias-bg-layer-2)',
                                    padding: '6px',
                                    borderRadius: '4px'
                                  }
                                },
                                  h('input', {
                                    type: 'number',
                                    value: t.start,
                                    step: 0.1,
                                    onChange: (e) => {
                                      const trans = [...editingAudio.transcripts];
                                      trans[i].start = parseFloat(e.target.value) || 0;
                                      setEditingAudio({ ...editingAudio, transcripts: trans });
                                    },
                                    style: { ...inputStyle, width: '50px', padding: '2px 4px' }
                                  }),
                                  h('span', null, '-'),
                                  h('input', {
                                    type: 'number',
                                    value: t.end,
                                    step: 0.1,
                                    onChange: (e) => {
                                      const trans = [...editingAudio.transcripts];
                                      trans[i].end = parseFloat(e.target.value) || 0;
                                      setEditingAudio({ ...editingAudio, transcripts: trans });
                                    },
                                    style: { ...inputStyle, width: '50px', padding: '2px 4px' }
                                  }),
                                  h('input', {
                                    type: 'text',
                                    value: t.text || '',
                                    placeholder: '说话内容字幕...',
                                    onChange: (e) => {
                                      const trans = [...editingAudio.transcripts];
                                      trans[i].text = e.target.value;
                                      setEditingAudio({ ...editingAudio, transcripts: trans });
                                    },
                                    style: { ...inputStyle, flex: 1, padding: '2px 6px' }
                                  }),
                                  h('button', {
                                    style: { ...buttonDangerStyle, padding: '2px 5px' },
                                    onClick: () => {
                                      setEditingAudio({
                                        ...editingAudio,
                                        transcripts: editingAudio.transcripts.filter((_, idx) => idx !== i)
                                      });
                                    }
                                  }, Icon.trash({ size: 10 }))
                                )
                              : h('div', {
                                  key: i,
                                  style: {
                                    fontSize: '12px',
                                    color: 'var(--dsw-alias-label-primary)',
                                    padding: '6px 10px',
                                    backgroundColor: 'var(--dsw-alias-bg-layer-2)',
                                    borderRadius: '5px',
                                    lineHeight: '1.4'
                                  }
                                },
                                  h('span', { style: { color: '#3b82f6', fontWeight: 500, marginRight: '6px' } }, `[${formatDuration(t.start)}]`),
                                  t.text
                                )
                          )
                        : h('div', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, '暂无语音转录字幕'),

                      isEditingAudio && h('div', { style: { display: 'flex', gap: '8px', marginTop: '6px' } },
                        h('button', {
                          style: { ...buttonSecondaryStyle, flex: 1, justifyContent: 'center' },
                          onClick: () => {
                            setIsEditingAudio(false);
                            loadVideoDetail(selectedVideo.id);
                          }
                        }, '取消'),
                        h('button', {
                          style: { ...buttonPrimaryStyle, flex: 2, justifyContent: 'center' },
                          onClick: handleSaveAudio
                        }, Icon.check({ size: 14 }), '保存音频修改')
                      )
                    ),

                    // Tab 3: Meta, Audit & Notes
                    activeTab === 'meta' && editingMeta && h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
                      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                        h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } }, '视频资产属性与备注'),
                        !isEditingMeta && h('button', {
                          style: buttonSecondaryStyle,
                          onClick: () => setIsEditingMeta(true)
                        }, Icon.edit({ size: 12 }), '编辑信息')
                      ),

                      // AI Analysis Audit Card
                      selectedVideo.ai_model && h('div', {
                        style: {
                          backgroundColor: 'rgba(59, 130, 246, 0.08)',
                          border: '1px solid rgba(59, 130, 246, 0.25)',
                          borderRadius: '6px',
                          padding: '10px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px',
                          fontSize: '11px'
                        }
                      },
                        h('div', { style: { fontWeight: 600, color: '#3b82f6', display: 'flex', alignItems: 'center', gap: '5px' } },
                          Icon.zap({ size: 13, color: '#3b82f6' }),
                          'AI 深度分析审计报告'
                        ),
                        h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px', color: 'var(--dsw-alias-label-primary)' } },
                          h('div', null, h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, '分析模型: '), selectedVideo.ai_model),
                          h('div', null, h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, '执行耗时: '), `${((selectedVideo.ai_latency_ms || 0) / 1000).toFixed(2)} 秒`),
                          h('div', null, h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, 'Token 消耗: '), `${selectedVideo.ai_total_tokens || 0} tokens`),
                          h('div', null, h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, '输入 / 输出: '), `${selectedVideo.ai_prompt_tokens || 0} / ${selectedVideo.ai_completion_tokens || 0}`)
                        ),
                        selectedVideo.ai_analyzed_at && h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '10px' } },
                          `分析时间: ${selectedVideo.ai_analyzed_at.replace('T', ' ').slice(0, 19)}`
                        )
                      ),

                      isEditingMeta
                        ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
                            h('div', null,
                              h('label', { style: { fontSize: '12px', fontWeight: 500 } }, '视频显示名称:'),
                              h('input', {
                                type: 'text',
                                value: editingMeta.file_name || '',
                                onChange: (e) => setEditingMeta({ ...editingMeta, file_name: e.target.value }),
                                style: { ...inputStyle, width: '100%', marginTop: '4px' }
                              })
                            ),
                            h('div', null,
                              h('label', { style: { fontSize: '12px', fontWeight: 500 } }, '所属分类目录:'),
                              h('select', {
                                value: editingMeta.folder_id || '',
                                onChange: (e) => setEditingMeta({ ...editingMeta, folder_id: e.target.value }),
                                style: { ...inputStyle, width: '100%', marginTop: '4px' }
                              },
                                h('option', { value: '' }, '根目录 (无特定分类)'),
                                flatFolderList.map(f => h('option', { key: f.id, value: f.id }, f.name))
                              )
                            ),
                            h('div', null,
                              h('label', { style: { fontSize: '12px', fontWeight: 500 } }, '全片画面与剧情概要 (Summary):'),
                              h('textarea', {
                                rows: 3,
                                value: editingMeta.summary || '',
                                placeholder: 'AI 或人工填写的全片情节与画面摘要...',
                                onChange: (e) => setEditingMeta({ ...editingMeta, summary: e.target.value }),
                                style: { ...inputStyle, width: '100%', marginTop: '4px', resize: 'vertical' }
                              })
                            ),
                            h('div', null,
                              h('label', { style: { fontSize: '12px', fontWeight: 500 } }, '剪辑备忘与人工备注 (User Notes):'),
                              h('textarea', {
                                rows: 2,
                                value: editingMeta.user_notes || '',
                                placeholder: '剪辑构思、音乐搭配、注意事项等备忘...',
                                onChange: (e) => setEditingMeta({ ...editingMeta, user_notes: e.target.value }),
                                style: { ...inputStyle, width: '100%', marginTop: '4px', resize: 'vertical' }
                              })
                            ),
                            // Tags
                            h('div', null,
                              h('label', { style: { fontSize: '12px', fontWeight: 500 } }, '业务标签 (Tags):'),
                              h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px', margin: '6px 0' } },
                                (editingMeta.tags || []).map((t, idx) =>
                                  h('span', {
                                    key: idx,
                                    style: {
                                      fontSize: '11px',
                                      padding: '2px 8px',
                                      backgroundColor: 'var(--dsw-alias-bg-layer-2)',
                                      border: '1px solid var(--dsw-alias-border-l1)',
                                      borderRadius: '12px',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px'
                                    }
                                  },
                                    t,
                                    h('span', {
                                      style: { cursor: 'pointer', color: '#f87171', fontWeight: 'bold' },
                                      onClick: () => {
                                        setEditingMeta({
                                          ...editingMeta,
                                          tags: editingMeta.tags.filter((_, i) => i !== idx)
                                        });
                                      }
                                    }, '×')
                                  )
                                )
                              ),
                              h('div', { style: { display: 'flex', gap: '6px' } },
                                h('input', {
                                  type: 'text',
                                  placeholder: '输入标签回车添加...',
                                  value: newTagInput,
                                  onChange: (e) => setNewTagInput(e.target.value),
                                  onKeyDown: (e) => {
                                    if (e.key === 'Enter' && newTagInput.trim()) {
                                      setEditingMeta({
                                        ...editingMeta,
                                        tags: [...new Set([...(editingMeta.tags || []), newTagInput.trim()])]
                                      });
                                      setNewTagInput('');
                                    }
                                  },
                                  style: { ...inputStyle, flex: 1 }
                                }),
                                h('button', {
                                  style: buttonSecondaryStyle,
                                  onClick: () => {
                                    if (newTagInput.trim()) {
                                      setEditingMeta({
                                        ...editingMeta,
                                        tags: [...new Set([...(editingMeta.tags || []), newTagInput.trim()])]
                                      });
                                      setNewTagInput('');
                                    }
                                  }
                                }, '添加标签')
                              )
                            ),
                            h('div', { style: { display: 'flex', gap: '8px', marginTop: '6px' } },
                              h('button', {
                                style: { ...buttonSecondaryStyle, flex: 1, justifyContent: 'center' },
                                onClick: () => {
                                  setIsEditingMeta(false);
                                  loadVideoDetail(selectedVideo.id);
                                }
                              }, '取消'),
                              h('button', {
                                style: { ...buttonPrimaryStyle, flex: 2, justifyContent: 'center' },
                                onClick: handleSaveMeta
                              }, Icon.check({ size: 14 }), '保存基本信息与备注')
                            )
                          )
                        : h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px' } },
                            h('div', { style: { padding: '8px 10px', backgroundColor: 'var(--dsw-alias-bg-layer-2)', borderRadius: '6px' } },
                              h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '11px', marginBottom: '3px' } }, '全片剧情与画面摘要 (Summary)'),
                              h('div', { style: { lineHeight: '1.5' } }, selectedVideo.summary || '暂无全局摘要，可点击上方「AI 深度分析」或「编辑」手动补充')
                            ),
                            h('div', { style: { padding: '8px 10px', backgroundColor: 'var(--dsw-alias-bg-layer-2)', borderRadius: '6px' } },
                              h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '11px', marginBottom: '3px' } }, '剪辑备忘与人工备注 (User Notes)'),
                              h('div', { style: { lineHeight: '1.5' } }, selectedVideo.user_notes || '暂无备注信息')
                            ),
                            h('div', { style: { padding: '8px 10px', backgroundColor: 'var(--dsw-alias-bg-layer-2)', borderRadius: '6px' } },
                              h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '11px', marginBottom: '4px' } }, '业务标签 (Tags)'),
                              (selectedVideo.tags || []).length > 0
                                ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px' } },
                                    selectedVideo.tags.map((t, idx) =>
                                      h('span', {
                                        key: idx,
                                        style: {
                                          fontSize: '11px',
                                          padding: '2px 8px',
                                          backgroundColor: 'var(--dsw-alias-bg-base)',
                                          border: '1px solid var(--dsw-alias-border-l1)',
                                          borderRadius: '12px'
                                        }
                                      }, t)
                                    )
                                  )
                                : h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '11px' } }, '暂无标签')
                            ),
                            // Technical Parameters Card
                            h('div', {
                              style: {
                                backgroundColor: 'var(--dsw-alias-bg-layer-2)',
                                padding: '10px',
                                borderRadius: '6px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '6px',
                                fontSize: '11px',
                                color: 'var(--dsw-alias-label-secondary)'
                              }
                            },
                              h('div', null, h('strong', null, '物理绝对路径 (不可篡改): '), h('span', { style: { wordBreak: 'break-all', color: 'var(--dsw-alias-label-primary)' } }, selectedVideo.file_path)),
                              h('div', null, h('strong', null, '文件大小: '), formatFileSize(selectedVideo.file_size)),
                              h('div', null, h('strong', null, '分辨率与帧率: '), `${selectedVideo.width}x${selectedVideo.height} @ ${selectedVideo.fps} fps`),
                              h('div', null, h('strong', null, '编码与码率: '), `${selectedVideo.codec} (${Math.round((selectedVideo.bitrate || 0) / 1000)} kbps)`),
                              h('div', null, h('strong', null, '所属分类目录: '), selectedVideo.folder_path || '根目录'),
                              h('div', { title: captureTimePresentation(selectedVideo).title }, h('strong', null, '拍摄时间: '), captureTimePresentation(selectedVideo).text),
                              h('div', null, h('strong', null, '导入时间: '), formatDateTime(selectedVideo.created_at, true) || '未知')
                            )
                          )
                    )
                  )
                )
              : h('div', {
                  style: {
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--dsw-alias-label-secondary)',
                    fontSize: '13px'
                  }
                }, '请在素材列表中选择一个视频')
          );
}
