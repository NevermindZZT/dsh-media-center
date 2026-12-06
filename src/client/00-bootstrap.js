window.__ModuleLoader__.load({
  id: 'dsh-media-center',
  factory(require) {
    const React = require('react');
    const { useState, useEffect, useRef, useMemo, createElement: h } = React;

    // Chromium only reports HEVC support for a complete codec string; a bare hvc1 probe is falsely negative.
    const BROWSER_SUPPORTS_HEVC = (() => {
      if (typeof document === 'undefined') return false;
      const video = document.createElement('video');
      return ['video/mp4; codecs="hvc1.1.6.L153.B0"', 'video/mp4; codecs="hvc1.1.6.L120.90"', 'video/mp4; codecs="hev1.1.6.L120.90"']
        .some(codec => video.canPlayType(codec) !== '');
    })();
    // Chromium hardware HEVC is commonly 4:2:0 only. Rext / 4:2:2 / 4:4:4 needs the proxy fallback.
    function canPlayHevcDirectly(info) {
      if (!BROWSER_SUPPORTS_HEVC) return false;
      const codec = String(info?.codec || '').toUpperCase();
      if (!['HEVC', 'H265', 'H.265', 'HEV1'].includes(codec)) return false;
      if (/rext/i.test(String(info?.video_profile || ''))) return false;
      const pixFmt = String(info?.pix_fmt || '').toLowerCase();
      return pixFmt.includes('420');
    }

    // --- Responsive Hook for Mobile Screen Detection ---
    function useIsMobile(breakpoint = 840) {
      const [isMobile, setIsMobile] = useState(
        typeof window !== 'undefined' ? window.innerWidth < breakpoint : false
      );
      useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth < breakpoint);
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
      }, [breakpoint]);
      return isMobile;
    }

    // --- Official Vector SVG Icons (No Emojis) ---
    const Icon = {
      clapperboard: (props) => h('svg', {
        width: props?.size || 16, height: props?.size || 16, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('rect', { x: 2, y: 4, width: 20, height: 16, rx: 2 }),
        h('line', { x1: 2, y1: 8, x2: 22, y2: 8 }),
        h('line', { x1: 2, y1: 16, x2: 22, y2: 16 }),
        h('line', { x1: 6, y1: 4, x2: 6, y2: 8 }),
        h('line', { x1: 10, y1: 4, x2: 10, y2: 8 }),
        h('line', { x1: 14, y1: 4, x2: 14, y2: 8 }),
        h('line', { x1: 18, y1: 4, x2: 18, y2: 8 }),
        h('polygon', { points: '10 10 15 12 10 14', fill: props?.color || 'currentColor', stroke: 'none' })
      ),
      folder: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('path', { d: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z' })
      ),
      folderPlus: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('path', { d: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z' }),
        h('line', { x1: 12, y1: 11, x2: 12, y2: 17 }),
        h('line', { x1: 9, y1: 14, x2: 15, y2: 14 })
      ),
      film: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('rect', { x: 2, y: 2, width: 20, height: 20, rx: 2.18 }),
        h('line', { x1: 7, y1: 2, x2: 7, y2: 22 }),
        h('line', { x1: 17, y1: 2, x2: 17, y2: 22 }),
        h('line', { x1: 2, y1: 12, x2: 22, y2: 12 }),
        h('line', { x1: 2, y1: 7, x2: 7, y2: 7 }),
        h('line', { x1: 2, y1: 17, x2: 7, y2: 17 }),
        h('line', { x1: 17, y1: 17, x2: 22, y2: 17 }),
        h('line', { x1: 17, y1: 7, x2: 22, y2: 7 })
      ),
      play: (props) => h('svg', {
        width: props?.size || 12, height: props?.size || 12, viewBox: '0 0 24 24',
        fill: props?.fill || 'currentColor', stroke: props?.color || 'currentColor', strokeWidth: 2,
        strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('polygon', { points: '5 3 19 12 5 21 5 3' })
      ),
      settings: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('circle', { cx: 12, cy: 12, r: 3 }),
        h('path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z' })
      ),
      scissors: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('circle', { cx: 6, cy: 6, r: 3 }),
        h('circle', { cx: 6, cy: 18, r: 3 }),
        h('line', { x1: 20, y1: 4, x2: 8.12, y2: 15.88 }),
        h('line', { x1: 14.47, y1: 14.48, x2: 20, y2: 20 }),
        h('line', { x1: 8.12, y1: 8.12, x2: 12, y2: 12 })
      ),
      sparkles: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('path', { d: 'm12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z' }),
        h('path', { d: 'M5 3v4' }),
        h('path', { d: 'M19 17v4' }),
        h('path', { d: 'M3 5h4' }),
        h('path', { d: 'M17 19h4' })
      ),
      plus: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('line', { x1: 12, y1: 5, x2: 12, y2: 19 }),
        h('line', { x1: 5, y1: 12, x2: 19, y2: 12 })
      ),
      upload: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }),
        h('polyline', { points: '17 8 12 3 7 8' }),
        h('line', { x1: 12, y1: 3, x2: 12, y2: 15 })
      ),
      trash: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('polyline', { points: '3 6 5 6 21 6' }),
        h('path', { d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' }),
        h('line', { x1: 10, y1: 11, x2: 10, y2: 17 }),
        h('line', { x1: 14, y1: 11, x2: 14, y2: 17 })
      ),
      move: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('path', { d: 'm5 9-3 3 3 3' }),
        h('path', { d: 'm9 5 3-3 3 3' }),
        h('path', { d: 'm15 19 3 3 3-3' }),
        h('path', { d: 'm19 9 3 3-3 3' }),
        h('line', { x1: 2, y1: 12, x2: 22, y2: 12 }),
        h('line', { x1: 12, y1: 2, x2: 12, y2: 22 })
      ),
      arrowUpDown: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('path', { d: 'm7 15 5 5 5-5' }),
        h('path', { d: 'm7 9 5-5 5 5' })
      ),
      clock: (props) => h('svg', {
        width: props?.size || 12, height: props?.size || 12, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('circle', { cx: 12, cy: 12, r: 10 }),
        h('polyline', { points: '12 6 12 12 16 14' })
      ),
      check: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('polyline', { points: '20 6 9 17 4 12' })
      ),
      arrowLeft: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('line', { x1: 19, y1: 12, x2: 5, y2: 12 }),
        h('polyline', { points: '12 19 5 12 12 5' })
      ),
      moreVertical: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('circle', { cx: 12, cy: 12, r: 1.5, fill: 'currentColor' }),
        h('circle', { cx: 12, cy: 5, r: 1.5, fill: 'currentColor' }),
        h('circle', { cx: 12, cy: 19, r: 1.5, fill: 'currentColor' })
      ),
      moreHorizontal: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('circle', { cx: 12, cy: 12, r: 1.5, fill: 'currentColor' }),
        h('circle', { cx: 5, cy: 12, r: 1.5, fill: 'currentColor' }),
        h('circle', { cx: 19, cy: 12, r: 1.5, fill: 'currentColor' })
      ),
      chevronDown: (props) => h('svg', {
        width: props?.size || 13, height: props?.size || 13, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('polyline', { points: '6 9 12 15 18 9' })
      ),
      chevronRight: (props) => h('svg', {
        width: props?.size || 13, height: props?.size || 13, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('polyline', { points: '9 18 15 12 9 6' })
      ),
      music: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('path', { d: 'M9 18V5l12-2v13' }),
        h('circle', { cx: 6, cy: 18, r: 3 }),
        h('circle', { cx: 18, cy: 16, r: 3 })
      ),
      volumeX: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('polygon', { points: '11 5 6 9 2 9 2 15 6 15 11 19 11 5' }),
        h('line', { x1: 23, y1: 9, x2: 17, y2: 15 }),
        h('line', { x1: 17, y1: 9, x2: 23, y2: 15 })
      ),
      messageSquare: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' })
      ),
      hardDrive: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('line', { x1: 22, y1: 12, x2: 2, y2: 12 }),
        h('path', { d: 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z' }),
        h('line', { x1: 6, y1: 16, x2: 6.01, y2: 16 }),
        h('line', { x1: 10, y1: 16, x2: 10.01, y2: 16 })
      ),
      arrowUp: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('line', { x1: 12, y1: 19, x2: 12, y2: 5 }),
        h('polyline', { points: '5 12 12 5 19 12' })
      ),
      compass: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('circle', { cx: 12, cy: 12, r: 10 }),
        h('polygon', { points: '16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76' })
      ),
      edit: (props) => h('svg', {
        width: props?.size || 13, height: props?.size || 13, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('path', { d: 'M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7' }),
        h('path', { d: 'M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z' })
      ),
      image: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }),
        h('circle', { cx: 8.5, cy: 8.5, r: 1.5 }),
        h('path', { d: 'M21 15l-5-5L5 21' })
      ),
      grid: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('rect', { x: 3, y: 3, width: 7, height: 7 }),
        h('rect', { x: 14, y: 3, width: 7, height: 7 }),
        h('rect', { x: 14, y: 14, width: 7, height: 7 }),
        h('rect', { x: 3, y: 14, width: 7, height: 7 })
      ),
      zap: (props) => h('svg', {
        width: props?.size || 12, height: props?.size || 12, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
      },
        h('polygon', { points: '13 2 3 14 12 14 11 22 21 10 12 10 13 2' })
      ),
      loader: (props) => h('svg', {
        width: props?.size || 14, height: props?.size || 14, viewBox: '0 0 24 24', fill: 'none',
        stroke: props?.color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: {
          display: 'inline-block',
          verticalAlign: 'middle',
          flexShrink: 0,
          animation: 'spin 1s linear infinite'
        }
      },
        h('style', null, '@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }'),
        h('path', { d: 'M21 12a9 9 0 1 1-6.219-8.56' })
      )
    };

    // --- Format helpers ---
    function formatDuration(sec) {
      if (!sec) return '00:00';
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }

    function formatFileSize(bytes) {
      if (!bytes) return '0 B';
      const k = 1024;
      const sizes = ['B', 'KB', 'MB', 'GB'];
      const i = Math.floor(Math.log(bytes) / Math.log(k));
      return (bytes / Math.pow(k, i)).toFixed(1) + ' ' + sizes[i];
    }

    function formatDateTime(str, withSeconds = true) {
      if (!str) return '';
      const value = String(str).trim();
      // Zone-stamped metadata is an instant: render it in the viewer's local zone.
      if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
        const date = new Date(value);
        if (!Number.isFinite(date.getTime())) return '';
        const pad = (part) => String(part).padStart(2, '0');
        const local = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
        return withSeconds ? `${local}:${pad(date.getSeconds())}` : local;
      }
      // A recording timestamp without a zone is camera wall time, not UTC.
      const wallTime = value.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2}))?(?:\.\d+)?$/);
      if (!wallTime) return '';
      return `${wallTime[1]} ${wallTime[2]}${withSeconds ? `:${wallTime[3] || '00'}` : ''}`;
    }

    function captureTimePresentation(video, withSeconds = true) {
      const source = video?.captured_at_source;
      const time = /^(?:metadata:format\.|metadata:video\.)/.test(source || '')
        ? formatDateTime(video.captured_at, withSeconds)
        : '';
      if (time) {
        return { text: time, title: `拍摄时间: ${time}\n来源: ${source}` };
      }
      const text = source == null
        ? '拍摄时间待读取'
        : source === 'unavailable' ? '拍摄时间不可用' : '拍摄时间未知';
      return { text, title: text };
    }

    const SORT_STORAGE_KEY = 'dsh-media-center.sortRule';
    const MAX_MUSIC_ANALYSIS_SECONDS = 600;
    const MAX_MUSIC_IMPORT_BATCH = 50;
    const DEFAULT_SORT_RULE = 'captured_at_desc';
    const SORT_RULES = new Set([
      'captured_at_desc', 'captured_at_asc', 'created_at_desc', 'created_at_asc',
      'file_name_asc', 'file_name_desc', 'duration_desc', 'duration_asc'
    ]);
    const validateSortRule = (rule) => SORT_RULES.has(rule) ? rule : DEFAULT_SORT_RULE;

    const SHOT_ANALYSIS_FIELDS = [
      ['subject', '主体'], ['visual_description', '画面描述'], ['composition', '构图与光影'],
      ['shot_type', '景别'], ['camera_movement', '运镜'], ['quality_score', '评分'], ['tags', '标签']
    ];
    function shotAnalysisValue(value) {
      if (value === null || value === undefined || value === '') return '未提供';
      if (Array.isArray(value)) return value.length ? value.join('、') : '（空）';
      if (typeof value === 'object') return JSON.stringify(value);
      return String(value);
    }
    function shotRunBoundaryMatches(run, shot) {
      if (run?.start_time === null || run?.start_time === undefined || run?.end_time === null || run?.end_time === undefined) return false;
      const start = Number(run.start_time), end = Number(run.end_time);
      return Number.isFinite(start) && Number.isFinite(end) && start === Number(shot.start_time) && end === Number(shot.end_time);
    }

    const LIBRARY_TABS = [
      // Keep this registry data-driven so a future image library can join the same centered tab bar.
      { id: 'video', label: '视频库', shortLabel: '视频', icon: 'clapperboard' },
      { id: 'image', label: '图片库', shortLabel: '图片', icon: 'image' },
      { id: 'music', label: '音乐库', shortLabel: '音乐', icon: 'music' },
      { id: 'projects', label: '项目库', shortLabel: '项目', icon: 'film' }
    ];

    // --- Host API transport -------------------------------------------------
    // 客户端的所有请求都经由这里：统一前缀归一化、同源凭据与 JSON 错误语义，
    // 避免每个功能面板各写一套 fetch + res.ok 判断。
    const API_PREFIX = '/api/media-center';

    function apiUrl(path) {
      if (typeof path !== 'string') return path;
      if (path.startsWith('/api/')) return path;
      return `${API_PREFIX}${path.startsWith('/') ? path : `/${path}`}`;
    }

    function apiFetch(path, init) {
      return fetch(apiUrl(path), { credentials: 'same-origin', ...(init || {}) });
    }

    async function requestJSON(path, { method = 'GET', body, signal, headers, label = '服务' } = {}) {
      const init = { method, signal };
      if (body !== undefined) {
        init.headers = { 'Content-Type': 'application/json', ...(headers || {}) };
        init.body = typeof body === 'string' ? body : JSON.stringify(body);
      } else if (headers) {
        init.headers = headers;
      }
      const response = await apiFetch(path, init);
      let data;
      try { data = await response.json(); } catch { throw new Error(`${label}响应无效`); }
      if (!response.ok || data?.success === false) {
        const message = typeof data?.error === 'string' ? data.error : data?.error?.message;
        throw new Error(message || `${label}请求失败（${response.status}）`);
      }
      return data;
    }

