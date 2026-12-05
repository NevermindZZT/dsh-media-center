// music — 音乐库工作台：目录、详情、时间轴与频谱
    function MusicLibraryWorkbench({ isMobile, mobileTab, setMobileTab, layout, styles, onResizeStart, isDraggingRef }) {
      const [items,setItems]=useState([]);
      const [selectedId,setSelectedId]=useState('');
      const [profile,setProfile]=useState(null);
      const [analysis,setAnalysis]=useState(null);
      const [features,setFeatures]=useState(null);
      const [timelineView,setTimelineView]=useState({start:0,duration:0});
      const [cutMode,setCutMode]=useState('standard');
      const [overlay,setOverlay]=useState('cuts');
      const [playhead,setPlayhead]=useState(0);
      const canvasRef=useRef(null),audioRef=useRef(null),timelineDragRef=useRef(null);
      const stripsRef=useRef(null),evidenceRef=useRef({onsets:[]}),viewRef=useRef({start:0,duration:0}),wheelFrameRef=useRef(0);
      const [analysisId,setAnalysisId]=useState('');
      const [loading,setLoading]=useState(false);
      const [busy,setBusy]=useState('');
      const [error,setError]=useState('');
      const [notice,setNotice]=useState('');
      const [query,setQuery]=useState('');
      const [licenseFilter,setLicenseFilter]=useState('all');
      const [analysisFilter,setAnalysisFilter]=useState('all');
      const [filePath,setFilePath]=useState('');
      const [musicTitle,setMusicTitle]=useState('');
      const [artist,setArtist]=useState('');
      const [licenseNote,setLicenseNote]=useState('');
      const [browser,setBrowser]=useState(null);
      const [showBrowser,setShowBrowser]=useState(false);
      const [selectedAudioPaths,setSelectedAudioPaths]=useState(new Set());
      const [importProgress,setImportProgress]=useState({completed:0,total:0});
       const [showImportModal,setShowImportModal]=useState(false);
      const [importTab,setImportTab]=useState('browse');
      const [selectedDirectory,setSelectedDirectory]=useState('');
      const [collapsedDirectories,setCollapsedDirectories]=useState(new Set());
      const lock=useRef(false);
      const fieldStyle=styles?.inputStyle||{backgroundColor:'var(--dsw-alias-bg-layer-2)',color:'var(--dsw-alias-label-primary)',border:'1px solid var(--dsw-alias-border-l2)',borderRadius:'5px',padding:'7px 9px',fontSize:'12px',width:'100%',boxSizing:'border-box'};
      const secondary=styles?.buttonSecondaryStyle||{backgroundColor:'var(--dsw-alias-bg-layer-2)',color:'var(--dsw-alias-label-primary)',border:'1px solid var(--dsw-alias-border-l2)',borderRadius:'5px',padding:'6px 9px',fontSize:'12px',cursor:'pointer',minHeight:'34px'};
      const primary=styles?.buttonPrimaryStyle||{...secondary,backgroundColor:'#2563eb',border:'1px solid #2563eb',color:'#fff',fontWeight:600};
      const smallButton={...secondary,padding:'3px 7px',fontSize:'11px',minHeight:'26px'};
      const listPre={whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:'11px',color:'var(--dsw-alias-label-secondary)'};
      const call=async(url,options)=>{
        const response=await fetch(url,options);
        let data;try{data=await response.json();}catch{throw new Error('音乐库服务响应无效');}
        if(!response.ok||data?.success===false)throw new Error(data?.error||'音乐库操作失败');
        return data;
      };
      const loadLibrary=async(nextQuery=query,nextLicense=licenseFilter,keepSelected=true)=>{
        setLoading(true);setError('');
        try{
          const params=new URLSearchParams({limit:'100'});
          if(nextQuery.trim())params.set('query',nextQuery.trim());
          if(nextLicense!=='all')params.set('license_status',nextLicense);
          const data=await call(`/api/media-center/music?${params}`);
          const list=data.items||data.music?.items||[];setItems(list);
          if(!keepSelected||!list.some(item=>item.id===selectedId)){setSelectedId(list[0]?.id||'');setProfile(null);setAnalysisId('');}else if(selectedId)await loadProfile(selectedId);
        }catch(e){setError(e?.message||'无法读取音乐库');}
        finally{setLoading(false);}
      };
      const isLegacyMusicHostError=error=>/未知剪辑工作流操作/.test(error?.message||'');
      const extractProfile=data=>data?.profile||data?.analysis||(data&&(typeof data.status==='string'||'bpm' in data||'analysis_window' in data)?data:null);
       const loadFeatures=async(id,aid)=>{
         if(!id||!aid){setFeatures(null);return;}
         try{
           const response=await fetch(`/api/media-center/music/${encodeURIComponent(id)}/analysis/features?analysis_id=${encodeURIComponent(aid)}`);
           if(!response.ok)throw new Error('特征数据不可用');
           const buffer=await response.arrayBuffer();
           setFeatures({data:new Uint8Array(buffer),columns:Number(response.headers.get('x-feature-columns'))||0,
             bands:Number(response.headers.get('x-feature-bands'))||0,waveformBuckets:Number(response.headers.get('x-waveform-buckets'))||0});
         }catch{setFeatures(null);}
       };
      const loadProfile=async id=>{
        if(!id){setProfile(null);setAnalysis(null);setAnalysisId('');setFeatures(null);return;}
        setError('');
        try{
          const data=await call(`/api/media-center/music/${encodeURIComponent(id)}/analysis`);
          const loadedProfile=extractProfile(data);
          setProfile(loadedProfile);setAnalysis(loadedProfile);setAnalysisId(data.analysis_id||loadedProfile?.analysis_id||'');
          const featureAnalysisId=data.analysis_id||loadedProfile?.analysis_id||'';
          if(featureAnalysisId)await loadFeatures(id,featureAnalysisId);
          const duration=Number(loadedProfile?.analysis_window?.duration_seconds)||Number(items.find(item=>item.id===id)?.duration)||0;
          setTimelineView({start:0,duration:Math.max(1,duration)});
        }catch(e){
          if(isLegacyMusicHostError(e)){setProfile(null);setAnalysis(null);setAnalysisId('');setFeatures(null);setNotice('当前 Host 尚未加载新版音乐分析接口；重载插件/Host 后即可使用 BPM、段落和切点。');return;}
           if(/404|没有|尚无|不存在/.test(e?.message||'')){setProfile(null);setAnalysis(null);setAnalysisId('');setFeatures(null);return;}
          setError(e?.message||'无法读取音乐分析记录');
        }
      };
      useEffect(()=>{loadLibrary('', 'all',false);},[]);
      useEffect(()=>{if(selectedId)loadProfile(selectedId);},[selectedId]);
      const selected=items.find(item=>item.id===selectedId)||null;
      const musicDirectoryTree=(()=>{
        const root={id:'',name:'',count:0,children:[]},nodes=new Map([['',root]]);
        for(const item of items){
          const parts=String(item?.file_path||'').replace(/\\/g,'/').split('/').filter(Boolean);
          parts.pop();
          if(!parts.length){root.count++;continue;}
          let parentId='';
          for(const part of parts){
            const id=parentId?`${parentId}/${part}`:part;
            let node=nodes.get(id);
            if(!node){node={id,name:part,count:0,children:[]};nodes.set(id,node);nodes.get(parentId).children.push(node);}
            node.count++;
            parentId=id;
          }
        }
        for(const node of nodes.values())node.children.sort((a,b)=>a.name.localeCompare(b.name,'zh-CN'));
        return root.children;
      })();
      const directoryItems=items.filter(item=>{
        if(!selectedDirectory)return true;
        const parts=String(item?.file_path||'').replace(/\\/g,'/').split('/').filter(Boolean);parts.pop();
        const directory=parts.join('/');
        return directory===selectedDirectory||directory.startsWith(`${selectedDirectory}/`);
      });
      const selectMusicDirectory=id=>{
        const matching=items.filter(item=>{
          const parts=String(item?.file_path||'').replace(/\\/g,'/').split('/').filter(Boolean);parts.pop();
          const directory=parts.join('/');
          return !id||directory===id||directory.startsWith(`${id}/`);
        });
        setSelectedDirectory(id);
        if(!matching.some(item=>item.id===selectedId))setSelectedId(matching[0]?.id||'');
        if(isMobile)setMobileTab?.('videos');
      };
      const visibleItems=directoryItems.filter(item=>{
        const summary=item.analysis_summary||{};
        if(analysisFilter!=='all'&&(summary.status||'not_analyzed')!==analysisFilter)return false;
        return true;
      });
      const toggleMusicDirectory=(id,event)=>{
        event?.stopPropagation?.();
        setCollapsedDirectories(current=>{const next=new Set(current);if(next.has(id))next.delete(id);else next.add(id);return next;});
      };
      const renderMusicDirectory=(node,depth=0)=>{
        const selected=selectedDirectory===node.id,collapsed=collapsedDirectories.has(node.id),hasChildren=node.children.length>0;
        return h('div',{key:node.id,style:{position:'relative'}},
          h('div',{style:{display:'flex',alignItems:'center',gap:'4px',minHeight:'34px',padding:`3px 6px 3px ${6+depth*12}px`,margin:'2px 4px',borderRadius:'5px',backgroundColor:selected?'rgba(37,99,235,0.12)':'transparent'}},
            hasChildren?h('button',{type:'button','aria-label':collapsed?`展开目录 ${node.name}`:`折叠目录 ${node.name}`,onClick:event=>toggleMusicDirectory(node.id,event),style:{border:'none',background:'transparent',padding:'2px',color:'var(--dsw-alias-label-secondary)',cursor:'pointer',display:'flex',flexShrink:0}},collapsed?Icon.chevronRight({size:11}):Icon.chevronDown({size:11})):h('span',{style:{width:'15px',flexShrink:0}}),
            Icon.folder({size:14,color:selected?'#2563eb':'#3b82f6'}),
            h('button',{type:'button','aria-label':`选择目录 ${node.id}`,title:node.id,onClick:()=>selectMusicDirectory(node.id),style:{flex:1,minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',textAlign:'left',border:'none',background:'transparent',padding:'4px 2px',color:selected?'#2563eb':'var(--dsw-alias-label-primary)',fontSize:'12px',fontWeight:selected?600:400,cursor:'pointer'}},node.name),
            h('span',{style:{fontSize:'10px',padding:'1px 5px',borderRadius:'10px',backgroundColor:'var(--dsw-alias-bg-layer-2)',color:'var(--dsw-alias-label-secondary)',flexShrink:0}},String(node.count))
          ),
          hasChildren&&!collapsed&&node.children.map(child=>renderMusicDirectory(child,depth+1))
        );
      };
      const toggleAudioFile=audioPath=>{
        if(selectedAudioPaths.has(audioPath)){const next=new Set(selectedAudioPaths);next.delete(audioPath);setSelectedAudioPaths(next);return;}
        if(selectedAudioPaths.size>=MAX_MUSIC_IMPORT_BATCH){setError(`一次最多选择 ${MAX_MUSIC_IMPORT_BATCH} 个音频文件。`);return;}
        setSelectedAudioPaths(new Set([...selectedAudioPaths,audioPath]));setError('');
      };
      const toggleCurrentAudioFiles=()=>{
        const paths=(browser?.audio_files||[]).map(item=>item.path),allSelected=paths.length>0&&paths.every(audioPath=>selectedAudioPaths.has(audioPath));
        if(allSelected){const next=new Set(selectedAudioPaths);for(const audioPath of paths)next.delete(audioPath);setSelectedAudioPaths(next);return;}
        const missing=paths.filter(audioPath=>!selectedAudioPaths.has(audioPath));
        if(selectedAudioPaths.size+missing.length>MAX_MUSIC_IMPORT_BATCH){setError(`批量导入最多 ${MAX_MUSIC_IMPORT_BATCH} 个音频；请分批选择。`);return;}
        setSelectedAudioPaths(new Set([...selectedAudioPaths,...missing]));setError('');
      };
      const browse=async dir=>{
        setBusy('browse');setError('');
        try{
          const url=dir?`/api/media-center/fs/browse?dir=${encodeURIComponent(dir)}`:'/api/media-center/fs/browse';
          const data=await call(url);setBrowser(data);setShowBrowser(true);
        }catch(e){setError(e?.message||'无法浏览本地目录');}
        finally{setBusy('');}
      };
      const importMusic=async()=>{
        const paths=importTab==='browse'&&selectedAudioPaths.size?[...selectedAudioPaths]:filePath.trim()?[filePath.trim()]:[];
        if(!paths.length){setError('请先选择一个或多个本地音频文件，或输入单个绝对路径。');return;}
        if(paths.length>MAX_MUSIC_IMPORT_BATCH){setError(`一次最多导入 ${MAX_MUSIC_IMPORT_BATCH} 个音频文件。`);return;}
        if(lock.current)return;lock.current=true;setBusy('import');setImportProgress({completed:0,total:paths.length});setError('');setNotice('');
        const imported=[],failed=[];
        try{
          for(const [index,sourcePath] of paths.entries()){
            try{
              const result=await call('/api/media-center/music',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({file_path:sourcePath,title:paths.length===1?musicTitle.trim():'',artist:paths.length===1?artist.trim():'',license_status:'unknown',license_note:licenseNote.trim()})});
              imported.push({music:result.music,created:result.created!==false});
            }catch(error){failed.push({path:sourcePath,message:error?.message||'导入失败'});}
            finally{setImportProgress({completed:index+1,total:paths.length});}
          }
          if(imported.length){
            setFilePath('');setSelectedAudioPaths(new Set());setMusicTitle('');setArtist('');setShowBrowser(false);setShowImportModal(false);
            const created=imported.filter(item=>item.created).length,existing=imported.length-created;
            setNotice(`批量导入完成：新增 ${created} 条${existing?`，已有记录 ${existing} 条`:''}；源文件未复制或修改。`);
            await loadLibrary(query,licenseFilter,false);
            const lastMusic=imported.at(-1)?.music;if(lastMusic?.id)setSelectedId(lastMusic.id);
          }
          if(failed.length){
            const names=failed.slice(0,3).map(item=>`${item.path.split(/[\\/]/).at(-1)||item.path}：${item.message}`);
            setError(`导入失败 ${failed.length} 条：${names.join('；')}${failed.length>3?'；其余失败项已省略':''}`);
          }else if(!imported.length)setError('没有成功导入音频引用。');
        }finally{lock.current=false;setBusy('');}
      };
      const confirmPersonal=async()=>{
        if(!selectedId||!window.confirm('请确认你有权将这首音乐用于个人分享。此操作只记录你的声明，不代表插件或平台核验版权。继续？'))return;
        setBusy('rights');setError('');
        try{
          await call(`/api/media-center/music/${encodeURIComponent(selectedId)}/confirm-personal`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmed:true,license_note:licenseNote.trim()})});
          setNotice('个人用途声明已记录；该声明未经独立核验。');await loadLibrary(query,licenseFilter,true);
        }catch(e){setError(e?.message||'无法记录许可声明');}
        finally{setBusy('');}
      };
      const analyze=async()=>{
        if(!selectedId)return;
        const duration=Math.min(Number(selected?.duration)||MAX_MUSIC_ANALYSIS_SECONDS,MAX_MUSIC_ANALYSIS_SECONDS);
        setBusy('analyze');setError('');setNotice('');
        try{
          const result=await call(`/api/media-center/music/${encodeURIComponent(selectedId)}/analyze`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({durationSeconds:duration})});
          const analyzedProfile=extractProfile(result);
          const analyzedId=result.analysis_id||analyzedProfile?.analysis_id||'';
          setAnalysisId(analyzedId);setProfile(analyzedProfile);setAnalysis(analyzedProfile);
          setTimelineView({start:0,duration:Math.max(1,Number(analyzedProfile?.analysis_window?.duration_seconds)||duration)});
          if(analyzedId)await loadFeatures(selectedId,analyzedId);
          setNotice('DSP 分析完成：已生成 BPM、1/4 拍网格、段落和切点建议。');
          await loadLibrary(query,licenseFilter,true);
        }catch(e){if(isLegacyMusicHostError(e))setNotice('当前 Host 尚未加载新版音乐分析接口；请重载插件/Host 后再分析。');else setError(e?.message||'音乐分析失败');}
        finally{setBusy('');}
      };
      const removeMusic=async()=>{
        if(!selectedId||!window.confirm('仅从音乐库移除这条引用；不会删除或修改磁盘源文件。继续？'))return;
        setBusy('remove');setError('');
        try{await call(`/api/media-center/music/${encodeURIComponent(selectedId)}`,{method:'DELETE'});setSelectedId('');setProfile(null);setAnalysisId('');await loadLibrary(query,licenseFilter,false);}
        catch(e){setError(e?.message||'移除音乐记录失败');}
        finally{setBusy('');}
      };
      const activeRights=selected?.license_status==='personal_confirmed';
       const sourceCurrent=selected?.source_status==='current';
      const busyLabel=busy==='import'?`正在导入 ${importProgress.completed}/${importProgress.total}`:{browse:'正在浏览',rights:'正在记录声明',analyze:'正在测量',remove:'正在移除'}[busy];
      const clock=value=>{const total=Math.max(0,Math.floor(Number(value)||0));return `${Math.floor(total/60)}:${String(total%60).padStart(2,'0')}`;};
      const analysisAudio=selected&&sourceCurrent?h('audio',{ref:audioRef,controls:true,preload:'metadata','aria-label':`试听 ${selected.title||selected.file_name}`,src:`/api/media-center/music/${encodeURIComponent(selected.id)}/stream`,onTimeUpdate:e=>setPlayhead(e.currentTarget.currentTime||0),style:{width:'100%'}}):null;
      const cutScoreFloor={slow:0.82,standard:0.66,fast:0.5,extreme:0}[cutMode]||0.66;
      const editingCuts=(()=>{
        const points=(analysis?.cut_candidates||[]).filter(cut=>cut.type==='change');
        const filtered=points.length?points.filter(point=>point.score>=cutScoreFloor):[];
        const source=filtered.length?filtered:(analysis?.sections||[]).slice(1).map(section=>({time:section.start}));
        return source.map((point,index)=>({time:point.time,index:index+1}));
      })();
      const seekTo=time=>{
        const target=Math.max(0,Math.min(Number(selected?.duration)||Infinity,Number(time)||0));
        if(audioRef.current)audioRef.current.currentTime=target;
        setPlayhead(target);
      };
      const drawTimeline=()=>{
        const canvas=canvasRef.current;if(!canvas)return;
        const width=Math.max(320,canvas.clientWidth||800);
        const height=Math.max(120,Math.round(canvas.clientHeight||150));
        const dpr=Math.min(2,window.devicePixelRatio||1);
        if(canvas.width!==Math.round(width*dpr)||canvas.height!==Math.round(height*dpr)){canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);}
        const ctx=canvas.getContext('2d');if(!ctx)return;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
        const style=getComputedStyle(canvas);const background=style.getPropertyValue('--dsw-alias-bg-base').trim()||'#0f1115';
        const text=style.getPropertyValue('--dsw-alias-label-secondary').trim()||'#9aa4b2';
        ctx.fillStyle=background;ctx.fillRect(0,0,width,height);
        const total=Number(analysis?.analysis_window?.duration_seconds)||Number(selected?.duration)||timelineView.duration||1;
        const viewStart=Math.max(0,Math.min(total-1,timelineView.start||0));
        const viewDuration=Math.max(1,Math.min(total-viewStart,timelineView.duration||total));
        const xOf=time=>(time-viewStart)/viewDuration*width;
        canvas.dataset.viewStart=String(Number(viewStart.toFixed(3)));canvas.dataset.viewDuration=String(Number(viewDuration.toFixed(3)));
        canvas.dataset.beats=String((analysis?.beats?.times||[]).length);canvas.dataset.downbeats=String((analysis?.beats?.downbeats||[]).length);
        const yRibbon=4,ribbonHeight=18,yWave=26,waveHeight=32,ySpec=64,yRuler=height-12,specHeight=Math.max(36,Math.round(yRuler-4-ySpec));
        const sectionColors={low:'#0f766e',medium:'#475569',high:'#2563eb'};
        const sections=analysis?.sections||[];
        for(const section of sections){
          const x1=Math.max(0,xOf(section.start)),x2=Math.min(width,xOf(section.end));
          if(x2<=x1)continue;ctx.fillStyle=sectionColors[section.energy]||sectionColors.medium;ctx.globalAlpha=0.7;ctx.fillRect(x1,yRibbon,Math.max(1,x2-x1),ribbonHeight);ctx.globalAlpha=1;
          if(x2-x1>44){ctx.fillStyle='#fff';ctx.font='10px sans-serif';ctx.fillText(section.label,x1+5,yRibbon+12);}
        }
        const strips=stripsRef.current;
        if(strips&&strips.spec){
          const fps=strips.fps;
          const sx=Math.max(0,Math.min(strips.columns-1,viewStart*fps));
          const sw=Math.max(1,Math.min(strips.columns-sx,viewDuration*fps));
          ctx.drawImage(strips.spec,sx,0,sw,strips.bands,0,ySpec,width,specHeight);
          const wsx=Math.max(0,Math.min(strips.buckets-1,viewStart/total*strips.buckets));
          const wsw=Math.max(1,Math.min(strips.buckets-wsx,viewDuration/total*strips.buckets));
          ctx.drawImage(strips.wave,wsx,0,wsw,strips.wave.height,0,yWave,width,waveHeight);
        }else if(!features?.data?.length){
          ctx.fillStyle=text;ctx.font='11px sans-serif';ctx.fillText(analysis?'特征数据尚未加载':'运行分析后显示波形与频谱',12,yWave+waveHeight-4);
        }
        const beats=analysis?.beats||{};
        const onsets=evidenceRef.current.onsets;
        const bars=beats.downbeats||[];
        if(overlay!=='cuts'&&bars.length){
          ctx.strokeStyle='rgba(245,158,11,0.22)';ctx.lineWidth=1;ctx.beginPath();
          for(const time of bars){
            if(time<viewStart||time>viewStart+viewDuration)continue;const x=xOf(time);
            ctx.moveTo(x,ySpec);ctx.lineTo(x,yRuler);
          }
          ctx.stroke();
        }
        if(overlay==='all'&&onsets.length){
          ctx.strokeStyle='rgba(103,232,249,0.16)';ctx.lineWidth=1;ctx.beginPath();
          for(const time of onsets){
            if(time<viewStart||time>viewStart+viewDuration)continue;const x=xOf(time);
            ctx.moveTo(x,ySpec);ctx.lineTo(x,yRuler);
          }
          ctx.stroke();
        }
        const cutsInView=editingCuts.filter(cut=>cut.time>=viewStart&&cut.time<=viewStart+viewDuration);
        const cutStepPx=cutsInView.length>1?(cutsInView[1].time-cutsInView[0].time)/viewDuration*width:width;
        ctx.strokeStyle='rgba(34,211,238,0.9)';ctx.lineWidth=1.5;ctx.beginPath();
        for(const cut of cutsInView){const x=xOf(cut.time);ctx.moveTo(x,yWave);ctx.lineTo(x,yRuler);}
        ctx.stroke();
        ctx.fillStyle='#22d3ee';
        for(const cut of cutsInView){const x=xOf(cut.time);ctx.beginPath();ctx.moveTo(x,ySpec-2);ctx.lineTo(x-3.5,ySpec-9);ctx.lineTo(x+3.5,ySpec-9);ctx.closePath();ctx.fill();}
        if(cutStepPx>=26){
          ctx.font='9px sans-serif';
          for(const cut of cutsInView){
            const x=xOf(cut.time);const label=String(cut.index);const labelWidth=ctx.measureText(label).width;
            ctx.fillStyle='rgba(2,6,23,0.72)';ctx.fillRect(x+2,ySpec+1,labelWidth+6,12);
            ctx.fillStyle='#a5f3fc';ctx.fillText(label,x+5,ySpec+10);
          }
        }
        ctx.strokeStyle='rgba(226,232,240,0.25)';ctx.beginPath();ctx.moveTo(0,yRuler);ctx.lineTo(width,yRuler);ctx.stroke();
        ctx.fillStyle=text;ctx.font='10px sans-serif';
        for(let i=0;i<=4;i++){const time=viewStart+viewDuration*i/4;ctx.fillText(clock(time),Math.min(width-34,i/4*width+2),Math.min(height-2,yRuler+12));}
        const playX=xOf(playhead);
        if(playX>=0&&playX<=width){ctx.strokeStyle='#ef4444';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(playX,yRibbon);ctx.lineTo(playX,yRuler);ctx.stroke();}
      };
      useEffect(()=>{viewRef.current=timelineView;},[timelineView]);
      useEffect(()=>{
        if(!features?.data?.length||!features.columns||!features.bands){stripsRef.current=null;return;}
        const columns=features.columns,bands=features.bands,featureBytes=columns*bands;
        const spec=document.createElement('canvas');spec.width=columns;spec.height=bands;
        const sctx=spec.getContext('2d');
        if(!sctx){stripsRef.current=null;return;}
        const image=sctx.createImageData(columns,bands);
        const lows=new Uint8Array(bands),highs=new Uint8Array(bands);
        for(let band=0;band<bands;band++){
          const histogram=new Uint32Array(256);
          for(let column=0;column<columns;column++)histogram[features.data[column*bands+band]]++;
          let seen=0,low=0,high=255;
          const lowTarget=columns*0.08,highTarget=columns*0.92;
          for(let value=0;value<256;value++){seen+=histogram[value];if(seen>=lowTarget){low=value;break;}}
          seen=0;
          for(let value=0;value<256;value++){seen+=histogram[value];if(seen>=highTarget){high=value;break;}}
          lows[band]=low;highs[band]=Math.max(low+8,high);
        }
        for(let column=0;column<columns;column++){
          for(let band=0;band<bands;band++){
            const raw=features.data[column*bands+band];
            const value=Math.max(0,Math.min(1,(raw-lows[band])/(highs[band]-lows[band])));
            const index=(column+(bands-1-band)*columns)*4;
            image.data[index]=Math.round(8+235*value*value);
            image.data[index+1]=Math.round(24+200*value);
            image.data[index+2]=Math.round(96+150*(1-value));
            image.data[index+3]=255;
          }
        }
        sctx.putImageData(image,0,0);
        const wave=new Int8Array(features.data.buffer,features.data.byteOffset+featureBytes,features.data.length-featureBytes);
        const buckets=features.waveformBuckets||Math.max(1,Math.floor(wave.length/2));
        const waveCanvas=document.createElement('canvas');waveCanvas.width=Math.max(1,buckets);waveCanvas.height=64;
        const wctx=waveCanvas.getContext('2d');
        if(wctx){
          wctx.fillStyle='#93c5fd';
          for(let bucket=0;bucket<buckets;bucket++){
            const min=Math.max(-1,Math.min(1,wave[bucket*2]/128)),max=Math.max(-1,Math.min(1,wave[bucket*2+1]/128));
            const y1=32-min*31,y2=32-max*31;
            wctx.fillRect(bucket,Math.min(y1,y2),1,Math.max(1,Math.abs(y2-y1)));
          }
        }
        stripsRef.current={spec,wave:waveCanvas,buckets,bands,columns,fps:features.fps||20};
      },[features]);
      useEffect(()=>{evidenceRef.current.onsets=(analysis?.cut_candidates||[]).filter(cut=>cut.type==='onset').map(cut=>cut.time);},[analysis]);
      useEffect(()=>{drawTimeline();},[analysis,features,timelineView,playhead,cutMode,overlay]);
      useEffect(()=>{const canvas=canvasRef.current;if(!canvas)return;const observer=new ResizeObserver(()=>drawTimeline());observer.observe(canvas);return()=>observer.disconnect();},[analysis,features,timelineView,playhead,cutMode,overlay]);
      useEffect(()=>{
        const canvas=canvasRef.current;if(!canvas)return;
        const onWheel=event=>{
          event.preventDefault();
          const total=Number(analysis?.analysis_window?.duration_seconds)||Number(selected?.duration)||1;
          const view=viewRef.current;
          const current=Math.max(1,Math.min(total,view.duration||total));
          const rect=canvas.getBoundingClientRect();
          const ratio=Math.max(0,Math.min(1,(event.clientX-rect.left)/(rect.width||1)));
          let next;
          if(!event.ctrlKey&&Math.abs(event.deltaX)>Math.abs(event.deltaY)){
            const delta=event.deltaX/(rect.width||1)*current;
            next={start:Math.max(0,Math.min(total-current,(view.start||0)+delta)),duration:current};
          }else{
            const factor=event.deltaY>0?1.25:0.8;
            const duration=Math.max(1.5,Math.min(total,current*factor));
            if(Math.abs(duration-current)<0.01)return;
            const anchor=(view.start||0)+ratio*current;
            next={start:Math.max(0,Math.min(total-duration,anchor-ratio*duration)),duration};
          }
          viewRef.current=next;
          if(!wheelFrameRef.current)wheelFrameRef.current=requestAnimationFrame(()=>{wheelFrameRef.current=0;setTimelineView(viewRef.current);});
        };
        canvas.addEventListener('wheel',onWheel,{passive:false});
        return ()=>{canvas.removeEventListener('wheel',onWheel);if(wheelFrameRef.current){cancelAnimationFrame(wheelFrameRef.current);wheelFrameRef.current=0;}};
      },[analysis,selected]);
      const musicBodyStyle={...(layout?.bodyStyle||{display:'flex',flex:1,minHeight:0,overflow:'hidden',position:'relative'}),flexDirection:'column',flexWrap:'nowrap',alignContent:'stretch'};
      const musicTopRowStyle={display:'flex',flexDirection:isMobile?'column':'row',flex:isMobile?'0 0 auto':'1 1 auto',minHeight:isMobile?'0':'180px',minWidth:0,overflow:isMobile?'visible':'hidden'};
      const musicLeftStyle={...(layout?.leftColStyle||{width:isMobile?'100%':'220px',minWidth:isMobile?'100%':'170px',display:'flex',flexDirection:'column',backgroundColor:'var(--dsw-alias-bg-layer-1)',overflowY:'auto',overflowX:'hidden'}),flexShrink:0,minHeight:0,height:isMobile?'auto':'100%'};
      const musicMiddleStyle={...(layout?.midColStyle||{flex:1,width:isMobile?'100%':'auto',display:'flex',flexDirection:'column',backgroundColor:'var(--dsw-alias-bg-base)',overflow:'hidden'}),height:isMobile?'auto':'100%',minWidth:0,minHeight:isMobile?'0':'100%'};
      const musicRightStyle={...(layout?.rightColStyle||{width:'100%',display:'flex',flexDirection:'column',backgroundColor:'var(--dsw-alias-bg-layer-1)',overflowY:'auto'}),flex:isMobile?'1 1 auto':'0 0 auto',flexShrink:0,height:'auto',maxHeight:isMobile?'none':'48%',minWidth:0,minHeight:0,boxSizing:'border-box'};
      const musicMobileLabels=[{id:'folders',label:'目录',icon:Icon.folder({size:13})},{id:'videos',label:`音乐列表 (${visibleItems.length})`,icon:Icon.music({size:13})},{id:'detail',label:'音乐详情',icon:Icon.hardDrive({size:13})}];
      const busyStatus=!!busyLabel&&h('div',{role:'status',style:{padding:'6px 12px',fontSize:'11px',color:'var(--dsw-alias-label-secondary)',borderBottom:'1px solid var(--dsw-alias-border-l1)'}},busyLabel);
      const closeImport=()=>{setShowImportModal(false);setShowBrowser(false);setSelectedAudioPaths(new Set());setFilePath('');setError('');};
      const importDialog=showImportModal&&renderAssetImportDialog({
        isMobile,overlayStyle:styles?.modalOverlayStyle,cardStyle:styles?.modalCardStyle,ariaLabel:'导入本地音乐',
        children:h(React.Fragment,null,
          h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:'8px'}},
            h('div',{style:{display:'flex',alignItems:'center',gap:'8px'}},Icon.music({size:18,color:'#3b82f6'}),h('strong',{style:{fontSize:'15px',fontWeight:600}},'导入本地音乐')),
            renderImportMethodTabs({active:importTab,onSelect:next=>{setImportTab(next);setShowBrowser(false);},disabled:busy==='import',secondaryStyle:secondary,primaryStyle:primary})
          ),
          h('div',{style:{padding:'8px 10px',backgroundColor:'var(--dsw-alias-bg-layer-2)',border:'1px solid var(--dsw-alias-border-l1)',borderRadius:'5px',fontSize:'11px',color:'var(--dsw-alias-label-secondary)'}},'支持一次勾选最多 50 个音频文件；批量时各曲目使用嵌入元数据或文件名，手动标题/作者仅用于单文件。这里只登记本地引用，不复制、移动、修改或删除源文件。许可状态是用户声明，不代表插件核验版权。'),
          error&&h('div',{role:'alert',style:{padding:'8px 10px',border:'1px solid var(--dsw-alias-border-l2)',borderRadius:'5px',fontSize:'12px'}},error),
          importTab==='browse'
            ? h('div',{style:{display:'flex',flexDirection:'column',gap:'8px',minHeight:0}},
                h('label',{style:{fontSize:'12px',display:'flex',flexDirection:'column',gap:'5px'}},'音频文件',
                  h('div',{style:{display:'flex',gap:'8px',alignItems:'center'}},
                    h('input',{type:'text','aria-label':'本地音频绝对路径',value:selectedAudioPaths.size?`已选 ${selectedAudioPaths.size} 个音频文件`:filePath,onChange:e=>setFilePath(e.target.value),readOnly:selectedAudioPaths.size>0,placeholder:'可选择多个本地音频文件',style:{...fieldStyle,flex:1}}),
                    h('button',{type:'button',style:secondary,disabled:!!busy,onClick:()=>browse()},Icon.folder({size:13}),'浏览')
                  )
                ),
                showBrowser&&browser&&h('div',{style:{border:'1px solid var(--dsw-alias-border-l1)',borderRadius:'6px',padding:'8px',maxHeight:'240px',overflowY:'auto',display:'flex',flexDirection:'column',gap:'4px',backgroundColor:'var(--dsw-alias-bg-base)'}},
                  h('div',{style:{display:'flex',alignItems:'center',gap:'6px',padding:'6px 8px',backgroundColor:'var(--dsw-alias-bg-layer-2)',borderRadius:'5px',fontSize:'11px'}},
                    browser.parent_path&&h('button',{type:'button',style:secondary,disabled:!!busy,onClick:()=>browse(browser.parent_path)},Icon.arrowUp({size:12}),'上一级'),
                    h('span',{style:{color:'var(--dsw-alias-label-secondary)',flexShrink:0}},'当前目录'),
                    h('span',{title:browser.current_path,style:{fontWeight:600,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',flex:1}},browser.current_path)
                  ),
                  h('div',{style:{display:'flex',flexWrap:'wrap',gap:'5px'}},
                    ...(browser.drive_roots||[]).map(item=>h('button',{key:`drive-${item.path}`,type:'button',style:{...secondary,padding:'3px 8px',fontSize:'11px'},disabled:!!busy,onClick:()=>browse(item.path)},Icon.hardDrive({size:12}),item.name)),
                    ...(browser.quick_places||[]).map(item=>h('button',{key:`quick-${item.path}`,type:'button',style:{...secondary,padding:'3px 8px',fontSize:'11px'},disabled:!!busy,onClick:()=>browse(item.path)},Icon.folder({size:12}),item.name))
                  ),
                  ...(browser.folders||[]).map(item=>h('button',{key:`folder-${item.path}`,type:'button',style:{...secondary,minHeight:'38px',textAlign:'left',justifyContent:'flex-start'},disabled:!!busy,onClick:()=>browse(item.path)},Icon.folder({size:14}),`目录：${item.name}`)),
                  (browser.audio_files||[]).length>0&&h('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'8px',padding:'6px 8px',backgroundColor:'var(--dsw-alias-bg-layer-2)',borderRadius:'5px',fontSize:'11px'}},
                    h('label',{style:{display:'inline-flex',alignItems:'center',gap:'6px',cursor:'pointer'}},
                      h('input',{type:'checkbox','aria-label':'选择当前目录全部音频',checked:browser.audio_files.length>0&&browser.audio_files.every(item=>selectedAudioPaths.has(item.path)),disabled:!!busy,onChange:toggleCurrentAudioFiles}),
                      `选择当前目录音频 (${browser.audio_files.length})`
                    ),
                    h('span',{style:{color:'var(--dsw-alias-label-secondary)'}},`${selectedAudioPaths.size}/${MAX_MUSIC_IMPORT_BATCH} 已选`)
                  ),
                  ...(browser.audio_files||[]).map(item=>{
                    const selectedAudio=selectedAudioPaths.has(item.path);
                    return h('label',{key:`audio-${item.path}`,style:{minHeight:'38px',padding:'5px 8px',borderRadius:'5px',border:selectedAudio?'1px solid var(--dsw-alias-border-l2)':'1px solid transparent',backgroundColor:selectedAudio?'var(--dsw-alias-bg-layer-2)':'transparent',display:'flex',alignItems:'center',gap:'8px',cursor:'pointer'}},
                      h('input',{type:'checkbox','aria-label':`选择音频 ${item.name}`,checked:selectedAudio,disabled:!!busy,onChange:()=>toggleAudioFile(item.path)}),
                      Icon.music({size:14,color:selectedAudio?'#2563eb':'#3b82f6'}),
                      h('span',{title:item.name,style:{flex:1,minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',fontSize:'12px'}},item.name),
                      h('span',{style:{fontSize:'10px',color:'var(--dsw-alias-label-secondary)',flexShrink:0}},item.ext||'音频')
                    );
                  }),
                  !(browser.folders||[]).length&&!(browser.audio_files||[]).length&&h('div',{style:{padding:'14px',textAlign:'center',fontSize:'12px',color:'var(--dsw-alias-label-secondary)'}},'当前目录没有支持的音频文件或子目录')
                )
              )
            : h('label',{style:{fontSize:'12px',display:'flex',flexDirection:'column',gap:'6px'}},'音频文件绝对路径',h('input',{type:'text','aria-label':'本地音频绝对路径',value:filePath,onChange:e=>setFilePath(e.target.value),placeholder:'例如：D:\\Music\\track.wav',style:fieldStyle})),
          h('label',{style:{fontSize:'12px',display:'flex',flexDirection:'column',gap:'5px'}},'标题（可选）',h('input',{type:'text','aria-label':'音乐标题',value:musicTitle,onChange:e=>setMusicTitle(e.target.value),style:fieldStyle})),
          h('label',{style:{fontSize:'12px',display:'flex',flexDirection:'column',gap:'5px'}},'作者（可选）',h('input',{type:'text','aria-label':'音乐作者',value:artist,onChange:e=>setArtist(e.target.value),style:fieldStyle})),
          h('label',{style:{fontSize:'12px',display:'flex',flexDirection:'column',gap:'5px'}},'许可备注（可选）',h('textarea',{'aria-label':'个人用途许可备注',value:licenseNote,onChange:e=>setLicenseNote(e.target.value),placeholder:'记录你的授权依据；这不是插件的版权核验。',rows:3,style:fieldStyle})),
          h('div',{style:{display:'flex',justifyContent:'flex-end',gap:'8px',borderTop:'1px solid var(--dsw-alias-border-l1)',paddingTop:'10px'}},
            h('button',{type:'button',style:secondary,disabled:busy==='import',onClick:closeImport},'取消'),
            h('button',{type:'button',style:primary,disabled:!!busy||(!selectedAudioPaths.size&&!filePath.trim()),onClick:importMusic},busy==='import'?`正在导入 ${importProgress.completed}/${importProgress.total}…`:selectedAudioPaths.size?`导入所选音频 (${selectedAudioPaths.size})`:'导入音乐引用')
          )
        )
      });
      return h('div',{style:{width:'100%',flex:1,minHeight:0,display:'flex',flexDirection:'column',overflow:'hidden'},'aria-label':'音乐库页面'},
        renderLibrarySectionHeader({icon:Icon.music,title:'本地音乐库',description:`${items.length} 条音频资产`,actions:h('button',{type:'button','aria-label':'导入音乐',style:primary,disabled:!!busy,onClick:()=>{setError('');setShowImportModal(true);setShowBrowser(false);setImportTab('browse');setSelectedAudioPaths(new Set());setFilePath('');}},Icon.upload({size:13}),'导入音乐')}),
        renderMobilePanelNavigation({isMobile,active:mobileTab,onSelect:setMobileTab,labels:musicMobileLabels}),
        !showImportModal&&error&&h('div',{role:'alert',style:{margin:'8px 12px 0',padding:'8px',border:'1px solid var(--dsw-alias-border-l2)',borderRadius:'5px',fontSize:'12px'}},error),
        !showImportModal&&notice&&h('div',{role:'status',style:{margin:'8px 12px 0',padding:'8px',border:'1px solid var(--dsw-alias-border-l1)',borderRadius:'5px',fontSize:'12px'}},notice),
        busyStatus,
        h('div',{style:musicBodyStyle},
          h('div',{style:musicTopRowStyle},
          h('aside',{style:musicLeftStyle,'aria-label':'音乐来源目录'},
            h('div',{style:{padding:'12px 12px 8px',display:'flex',alignItems:'center',justifyContent:'space-between',borderBottom:'1px solid var(--dsw-alias-border-l1)'}},
              h('strong',{style:{fontSize:'12px',display:'inline-flex',alignItems:'center',gap:'7px'}},Icon.folder({size:14,color:'#3b82f6'}),'来源目录'),
              h('span',{style:{fontSize:'10px',color:'var(--dsw-alias-label-secondary)'}},`${items.length} 首`)
            ),
            h('button',{type:'button','aria-label':'显示全部音乐',onClick:()=>selectMusicDirectory(''),style:{display:'flex',alignItems:'center',gap:'7px',margin:'6px 5px',padding:'7px 8px',border:'none',borderRadius:'5px',backgroundColor:selectedDirectory===''?'rgba(37,99,235,0.12)':'transparent',color:selectedDirectory===''?'#2563eb':'var(--dsw-alias-label-primary)',fontSize:'12px',fontWeight:selectedDirectory===''?600:400,textAlign:'left',cursor:'pointer'}},Icon.grid({size:14,color:'#3b82f6'}),'全部音乐',h('span',{style:{marginLeft:'auto',fontSize:'10px',color:'var(--dsw-alias-label-secondary)'}},String(items.length))),
            h('div',{role:'tree','aria-label':'音乐文件夹',style:{flex:1,minHeight:0,overflowY:'auto',paddingBottom:'8px'}},
              musicDirectoryTree.map(node=>renderMusicDirectory(node)),
              !musicDirectoryTree.length&&h('div',{style:{padding:'12px',fontSize:'11px',color:'var(--dsw-alias-label-secondary)'}},items.length?'尚无可用来源目录信息':'导入音乐后将按源文件夹显示目录')
            )
          ),
          !isMobile&&renderColumnSplitter({onResizeStart,isDraggingRef}),
          h('main',{style:musicMiddleStyle,'aria-label':'音乐内容区'},
            h('div',{style:{padding:'10px 12px',borderBottom:'1px solid var(--dsw-alias-border-l1)',backgroundColor:'var(--dsw-alias-bg-layer-1)',display:'flex',flexDirection:'column',gap:'8px',flexShrink:0}},
              h('div',{style:{display:'flex',alignItems:'center',gap:'7px',flexWrap:'wrap'}},
                h('input',{type:'search','aria-label':'搜索音乐库',value:query,onChange:e=>setQuery(e.target.value),onKeyDown:e=>{if(e.key==='Enter')loadLibrary();},placeholder:'搜索标题、作者或文件名',style:{...fieldStyle,flex:1,minWidth:'160px'}}),
                h('button',{type:'button',style:secondary,disabled:loading,onClick:()=>loadLibrary()},'搜索')
              ),
              h('div',{style:{display:'grid',gridTemplateColumns:isMobile?'1fr':'1fr 1fr',gap:'6px'}},
                h('select',{'aria-label':'授权状态筛选',value:licenseFilter,onChange:e=>setLicenseFilter(e.target.value),style:fieldStyle},h('option',{value:'all'},'全部授权状态'),h('option',{value:'unknown'},'授权未知'),h('option',{value:'personal_confirmed'},'用户声明个人用途')),
                h('select',{'aria-label':'音乐分析状态筛选',value:analysisFilter,onChange:e=>setAnalysisFilter(e.target.value),style:fieldStyle},h('option',{value:'all'},'全部分析状态'),h('option',{value:'not_analyzed'},'未分析'),h('option',{value:'ok'},'已分析'),h('option',{value:'low_confidence'},'低置信度'),h('option',{value:'stale'},'源文件变更'),h('option',{value:'no_audio'},'无音轨'),h('option',{value:'error'},'分析失败'))
              ),
              h('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',fontSize:'11px',color:'var(--dsw-alias-label-secondary)'}},
                h('span',null,selectedDirectory?`目录：${selectedDirectory.replaceAll('/',' / ')}`:'全部来源目录'),
                h('span',null,`${visibleItems.length} / ${directoryItems.length} 首`)
              )
            ),
            h('div',{style:{flex:1,minHeight:0,overflowY:'auto',padding:isMobile?'8px':'12px',display:'grid',gridTemplateColumns:isMobile?'1fr':'repeat(auto-fill,minmax(210px,1fr))',alignContent:'start',gap:'12px'}},
              loading&&h('div',{role:'status',style:{gridColumn:'1 / -1',padding:'10px',fontSize:'12px',color:'var(--dsw-alias-label-secondary)'}},'读取音乐目录…'),
              ...visibleItems.map(item=>{
                const summary=item.analysis_summary||{},active=selectedId===item.id,bpm=summary.bpm;
                const title=item.title||item.file_name;
                return h('button',{key:item.id,type:'button','aria-label':`选择音乐 ${title}`,style:{padding:0,borderRadius:'7px',border:active?'1px solid var(--dsw-alias-border-l2)':'1px solid var(--dsw-alias-border-l1)',backgroundColor:active?'var(--dsw-alias-bg-layer-2)':'var(--dsw-alias-bg-layer-1)',color:'var(--dsw-alias-label-primary)',cursor:'pointer',textAlign:'left',overflow:'hidden',display:'flex',flexDirection:'column',minWidth:0},onClick:()=>{setSelectedId(item.id);if(isMobile)setMobileTab?.('detail');}},
                  h('div',{style:{width:'100%',height:'42px',backgroundColor:'var(--dsw-alias-bg-layer-2)',display:'flex',alignItems:'center',justifyContent:'space-between',padding:'0 10px',boxSizing:'border-box'}},
                    Icon.music({size:18,color:'#3b82f6'}),
                    h('span',{style:{fontSize:'10px',color:'var(--dsw-alias-label-secondary)'}},summary.status==='ok'?'已分析':summary.status==='not_analyzed'||!summary.status?'未分析':'需重测')),
                  h('div',{style:{display:'flex',flexDirection:'column',gap:'2px',padding:'7px 9px 8px',minWidth:0}},
                    h('strong',{style:{fontSize:'12px',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}},title),
                    h('span',{style:{fontSize:'11px',color:'var(--dsw-alias-label-secondary)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}},`${item.artist||item.source_name||'作者未提供'} · ${item.duration!=null&&Number.isFinite(Number(item.duration))?Number(item.duration).toFixed(1)+' 秒':'时长未知'}`),
                    h('span',{style:{fontSize:'10px',color:'var(--dsw-alias-label-secondary)'}},bpm?`${bpm} BPM · ${summary.section_count||0} 段`:'尚无节奏分析')
                  )
                );
              }),
              !loading&&visibleItems.length===0&&h('div',{style:{gridColumn:'1 / -1',padding:'24px 12px',textAlign:'center',fontSize:'12px',color:'var(--dsw-alias-label-secondary)'}},'没有符合筛选条件的音乐')
            ),
          ),
          ),
          h('aside',{style:{...musicRightStyle,width:'100%',maxWidth:'100%',borderTop:'1px solid var(--dsw-alias-border-l1)',padding:isMobile?'10px':'8px 14px 10px',gap:'6px'},'aria-label':'音乐详情'},
            !selected&&h('div',{style:{padding:'28px 10px',textAlign:'center',fontSize:'12px',color:'var(--dsw-alias-label-secondary)'}},'从左侧选择音乐，查看波形、段落和切点。'),
            selected&&h(React.Fragment,null,
              h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',gap:'10px',flexWrap:'wrap'}},
                h('div',{style:{minWidth:0,flex:'1 1 320px'}},
                  h('div',{style:{display:'flex',alignItems:'baseline',gap:'8px',flexWrap:'wrap'}},
                    h('strong',{style:{fontSize:'15px',overflowWrap:'anywhere'}},selected.title||selected.file_name),
                    h('span',{style:{fontSize:'11px',color:'var(--dsw-alias-label-secondary)'}},`${selected.artist||selected.source_name||'作者未提供'} · ${selected.duration?Number(selected.duration).toFixed(1)+' 秒':'时长未知'} · ${activeRights?'用户声明个人用途':'授权未知'}`)),
                  h('div',{style:{fontSize:'11px',color:'var(--dsw-alias-label-secondary)',marginTop:'2px'}},
                    analysis?`${analysis.bpm??'—'} BPM · 置信度 ${Math.round((analysis.bpm_confidence||0)*100)}% · ${analysis.meter?.beats_per_bar||4}/4 · ${analysis.sections.length} 段 · ${analysis.beats.quarter_times.length} 个 1/4 拍点 · 候选 ${analysis.tempo_candidates.map(item=>item.bpm).join(' / ')} BPM`:'尚未分析')),
                h('div',{style:{display:'flex',gap:'6px',flexWrap:'wrap'}},
                  h('button',{type:'button',style:primary,disabled:!!busy||!sourceCurrent,onClick:analyze},busy==='analyze'?'分析中…':analysis?'重新分析':'分析音乐'),
                  h('button',{type:'button',style:secondary,disabled:!!busy,onClick:removeMusic},'移除'))),
              h('div',{style:{display:'flex',alignItems:'center',gap:'8px',flexWrap:'wrap'}},
                h('div',{style:{flex:'1 1 320px',minWidth:0}},analysisAudio),
                h('div',{style:{display:'flex',gap:'5px',alignItems:'center',flexWrap:'wrap'}},
                  h('button',{type:'button',style:smallButton,onClick:()=>{const total=Number(analysis?.analysis_window?.duration_seconds)||Number(selected?.duration)||1;const next=Math.max(2,Math.min(total,(timelineView.duration||total)*0.7));const center=(timelineView.start||0)+(timelineView.duration||total)/2;setTimelineView({start:Math.max(0,Math.min(total-next,center-next/2)),duration:next});}},'放大'),
                  h('button',{type:'button',style:smallButton,onClick:()=>{const total=Number(analysis?.analysis_window?.duration_seconds)||Number(selected?.duration)||1;const next=Math.min(total,(timelineView.duration||total)*1.4);const center=(timelineView.start||0)+(timelineView.duration||total)/2;setTimelineView({start:Math.max(0,Math.min(total-next,center-next/2)),duration:next});}},'缩小'),
                  h('button',{type:'button',style:smallButton,onClick:()=>setTimelineView({start:0,duration:Number(analysis?.analysis_window?.duration_seconds)||Number(selected?.duration)||1})},'显示全曲'),
                  h('select',{'aria-label':'叠加信息',value:overlay,onChange:e=>setOverlay(e.target.value),style:{...fieldStyle,width:'150px'}},h('option',{value:'cuts'},'只显示卡点'),h('option',{value:'bars'},'卡点 + 小节'),h('option',{value:'all'},'卡点 + 小节 + 起音')),
                  h('select',{'aria-label':'切点密度',value:cutMode,onChange:e=>setCutMode(e.target.value),style:{...fieldStyle,width:'120px'}},h('option',{value:'slow'},'少（强变化）'),h('option',{value:'standard'},'中'),h('option',{value:'fast'},'多'),h('option',{value:'extreme'},'全部变化点')))),
              !sourceCurrent&&h('div',{role:'alert',style:{fontSize:'11px',color:'var(--dsw-alias-label-secondary)'}},'源文件缺失或身份已变化；请重新导入后再分析。'),
              !activeRights&&h('div',{style:{display:'flex',alignItems:'center',gap:'8px',flexWrap:'wrap',fontSize:'11px',color:'var(--dsw-alias-label-secondary)'}},
                h('span',null,'当前只有授权未知状态。'),
                h('button',{type:'button',style:secondary,disabled:!!busy||!sourceCurrent,onClick:confirmPersonal},'确认个人使用权限')),
              h('canvas',{ref:canvasRef,'aria-label':'音乐波形、频谱、段落与拍点时间轴',style:{width:'100%',height:isMobile?'132px':'150px',display:'block',border:'1px solid var(--dsw-alias-border-l1)',borderRadius:'8px',cursor:'grab',touchAction:'none'},
                onMouseDown:e=>{timelineDragRef.current={x:e.clientX,start:viewRef.current.start||0,moved:false};},
                onMouseMove:e=>{const drag=timelineDragRef.current;if(!drag)return;const width=e.currentTarget.clientWidth||1;const total=Number(analysis?.analysis_window?.duration_seconds)||Number(selected?.duration)||1;const view=viewRef.current;const duration=view.duration||total;const delta=(e.clientX-drag.x)/width*duration;if(Math.abs(e.clientX-drag.x)>3)drag.moved=true;const next={start:Math.max(0,Math.min(total-duration,drag.start-delta)),duration};viewRef.current=next;setTimelineView(next);},
                onMouseUp:e=>{const drag=timelineDragRef.current;timelineDragRef.current=null;if(drag&&!drag.moved){const rect=e.currentTarget.getBoundingClientRect();const ratio=Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width));const view=viewRef.current;const span=view.duration||Number(analysis?.analysis_window?.duration_seconds)||0;const target=(view.start||0)+ratio*span;const tolerance=6/(rect.width||1)*span;let snapped=target;for(const cut of editingCuts){if(Math.abs(cut.time-target)<=tolerance){snapped=cut.time;break;}}seekTo(snapped);}},
                onMouseLeave:()=>{timelineDragRef.current=null;}}),
              analysis&&h('div',{style:{display:'flex',alignItems:'center',gap:'12px',flexWrap:'wrap',fontSize:'10px',color:'var(--dsw-alias-label-secondary)'}},
                h('span',null,'色带 = 段落结构'),h('span',null,'青色竖线 + 编号 = 建议卡点（段落切换 / 能量跃迁 / 强起音，已吸附拍点）'),h('span',null,`共 ${editingCuts.length} 个卡点`),h('span',null,'主滚轮缩放 · 侧滚平移 · 拖动平移'))
          ))),
          importDialog
      );
    }

    // --- Project Library (saved edit projects) ---
