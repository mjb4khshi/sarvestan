import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  Check,
  Clock,
  Lock,
  Sparkles,
  Layers,
  Network,
  Maximize2,
  Flame,
  AlertTriangle,
  Info,
  X,
} from 'lucide-react';
import { toFaDigits, toPersianCourseName } from '../utils/faDigits';
import { ELIGIBILITY_STATUS } from '../services/curriculum/canonicalSchema.js';

const MIN_SCALE = 0.35;
const MAX_SCALE = 1.6;
const DRAG_THRESHOLD_PX = 6;

const clampScale = (s) => Math.max(MIN_SCALE, Math.min(MAX_SCALE, s));

const STATUS_STYLE = {
  [ELIGIBILITY_STATUS.PASSED]: {
    badge: 'پاس',
    borderClass: 'border-success/45 bg-success/10',
    pillClass: 'bg-success-soft text-success',
  },
  [ELIGIBILITY_STATUS.ENROLLED]: {
    badge: 'در حال اخذ',
    borderClass: 'border-accent/50 bg-accent/10',
    pillClass: 'bg-accent-soft text-accent',
  },
  [ELIGIBILITY_STATUS.AVAILABLE]: {
    badge: 'قابل اخذ',
    borderClass: 'border-primary/50 bg-primary/10',
    pillClass: 'bg-primary-soft text-primary',
  },
  [ELIGIBILITY_STATUS.AVAILABLE_WITH_COREQ]: {
    badge: 'با هم‌نیاز',
    borderClass: 'border-info/50 bg-info/10',
    pillClass: 'bg-base-500/30 text-base-content',
  },
  [ELIGIBILITY_STATUS.AVAILABLE_VIA_FAILED_PREREQ]: {
    badge: 'شرط ردی',
    borderClass: 'border-warn/50 bg-warn/10',
    pillClass: 'bg-base-500/30 text-warn',
  },
  [ELIGIBILITY_STATUS.CONFLICTED]: {
    badge: 'متضاد',
    borderClass: 'border-danger/60 bg-danger/10',
    pillClass: 'bg-base-500/30 text-danger',
  },
  [ELIGIBILITY_STATUS.LOCKED]: {
    badge: 'قفل',
    borderClass: 'border-base-500/35 bg-base-500/15 opacity-80',
    pillClass: 'bg-base-500/30 text-neutral',
  },
};

export default function CurriculumGraphView({
  graph = null,
  coursesByCode = {},
  allCourses = [],
  categories = [],
  onSelectCourseDetails,
}) {
  const [columnMode, setColumnMode] = useState('dag'); // 'dag' | 'categories'
  const [viewFilter, setViewFilter] = useState('all'); // 'all' | 'eligible' | 'critical' | 'locked'
  const [selectedNodeCode, setSelectedNodeCode] = useState(null);
  const [hoveredNodeCode, setHoveredNodeCode] = useState(null);
  const [hasUserMoved, setHasUserMoved] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const viewportRef = useRef(null);
  const canvasRef = useRef(null);
  const cardRefs = useRef({});
  const viewRef = useRef({ tx: 0, ty: 0, scale: 1 });
  const dragStateRef = useRef(null);
  const pinchStateRef = useRef(null);
  const lastTapRef = useRef(0);
  const suppressClickRef = useRef(false);

  const [svgLines, setSvgLines] = useState([]);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });

  const applyTransform = useCallback((tx, ty, scale) => {
    viewRef.current = { tx, ty, scale };
    if (canvasRef.current) {
      canvasRef.current.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    }
  }, []);

  const resolvedCourseMap = useMemo(() => {
    const map = new Map();
    for (const c of allCourses || []) {
      if (c?.code) map.set(String(c.code), c);
    }
    for (const [code, c] of Object.entries(coursesByCode || {})) {
      if (c && !map.has(code)) map.set(code, c);
    }
    return map;
  }, [allCourses, coursesByCode]);

  const activeCode = selectedNodeCode || hoveredNodeCode;
  const activeCourse = activeCode ? resolvedCourseMap.get(activeCode) || null : null;

  const criticalSet = useMemo(
    () => new Set(graph?.criticalPathCodes || []),
    [graph?.criticalPathCodes],
  );

  const columns = useMemo(() => {
    const matchesFilter = (c) => {
      if (!c) return false;
      const st = c.eligibilityStatus || c.status;
      if (viewFilter === 'eligible') {
        return (
          st === ELIGIBILITY_STATUS.AVAILABLE ||
          st === ELIGIBILITY_STATUS.AVAILABLE_WITH_COREQ ||
          st === ELIGIBILITY_STATUS.AVAILABLE_VIA_FAILED_PREREQ
        );
      }
      if (viewFilter === 'critical') return criticalSet.has(c.code);
      if (viewFilter === 'locked') return st === ELIGIBILITY_STATUS.LOCKED;
      return true;
    };

    if (columnMode === 'categories' && categories?.length) {
      return categories
        .filter((cat) => (cat.courses || []).length > 0)
        .map((cat, idx) => {
          const courses = (cat.courses || [])
            .map((c) => resolvedCourseMap.get(String(c.code)) || c)
            .filter(matchesFilter);
          return {
            id: cat.id || `cat-${idx}`,
            title: cat.name || cat.title,
            desc: `${toFaDigits(courses.length)} درس`,
            courses,
          };
        })
        .filter((col) => col.courses.length > 0);
    }

    const layers = Array.isArray(graph?.dagLayers) && graph.dagLayers.length ? graph.dagLayers : null;
    if (layers) {
      return layers
        .map((layerCodes, idx) => {
          const courses = layerCodes
            .map((code) => resolvedCourseMap.get(String(code)))
            .filter(Boolean)
            .filter(matchesFilter);
          return {
            id: `layer-${idx}`,
            title: `لایه ${toFaDigits(idx + 1)}`,
            desc: idx === 0 ? 'ریشه و بدون پیش‌نیاز' : `عمق پیش‌نیاز ${toFaDigits(idx)}`,
            courses,
          };
        })
        .filter((col) => col.courses.length > 0);
    }

    const allList = [...resolvedCourseMap.values()].filter(matchesFilter);
    return allList.length
      ? [{ id: 'layer-0', title: 'فهرست دروس چارت', desc: `${toFaDigits(allList.length)} درس`, courses: allList }]
      : [];
  }, [columnMode, categories, graph?.dagLayers, resolvedCourseMap, viewFilter, criticalSet]);

  const activeConnectedCodes = useMemo(() => {
    const related = new Set();
    if (!activeCode) return related;
    related.add(activeCode);
    for (const e of graph?.edges || []) {
      if (e.from === activeCode) related.add(e.to);
      if (e.to === activeCode) related.add(e.from);
    }
    return related;
  }, [activeCode, graph?.edges]);

  // محاسبه مختصات یال‌های SVG فقط هنگام تغییر چیدمان یا فیلتر (هرگز در زمان Pan/Zoom)
  const recomputeEdges = useCallback(() => {
    const canvasEl = canvasRef.current;
    if (!canvasEl) {
      setSvgLines([]);
      return;
    }

    const canvasRect = canvasEl.getBoundingClientRect();
    const unscaledW = canvasEl.scrollWidth || canvasEl.offsetWidth || 0;
    const unscaledH = canvasEl.scrollHeight || canvasEl.offsetHeight || 0;
    setCanvasSize({ width: unscaledW, height: unscaledH });

    const safeScale = viewRef.current.scale > 0 ? viewRef.current.scale : 1;
    const allEdges = graph?.edges || [];

    const visibleEdges = allEdges.filter((e) => {
      if (!cardRefs.current[e.from] || !cardRefs.current[e.to]) return false;
      if (activeCode) {
        return e.from === activeCode || e.to === activeCode;
      }
      const isCritEdge = criticalSet.has(e.from) && criticalSet.has(e.to) && e.kind === 'prereq';
      const toCourse = resolvedCourseMap.get(e.to);
      const st = toCourse?.eligibilityStatus || toCourse?.status;
      const isNextReady =
        st === ELIGIBILITY_STATUS.AVAILABLE ||
        st === ELIGIBILITY_STATUS.AVAILABLE_WITH_COREQ ||
        st === ELIGIBILITY_STATUS.AVAILABLE_VIA_FAILED_PREREQ;
      return isCritEdge || isNextReady;
    });

    const computed = [];
    for (let idx = 0; idx < visibleEdges.length; idx++) {
      const e = visibleEdges[idx];
      const fromEl = cardRefs.current[e.from];
      const toEl = cardRefs.current[e.to];
      if (!fromEl || !toEl) continue;

      const r1 = fromEl.getBoundingClientRect();
      const r2 = toEl.getBoundingClientRect();

      const fromLeft = (r1.left - canvasRect.left) / safeScale;
      const fromRight = (r1.right - canvasRect.left) / safeScale;
      const fromTop = (r1.top - canvasRect.top) / safeScale;
      const fromH = r1.height / safeScale;

      const toLeft = (r2.left - canvasRect.left) / safeScale;
      const toRight = (r2.right - canvasRect.left) / safeScale;
      const toTop = (r2.top - canvasRect.top) / safeScale;
      const toH = r2.height / safeScale;

      let x1;
      let y1;
      let x2;
      let y2;
      let pathD;

      if (fromLeft > toRight - 8) {
        x1 = fromLeft;
        y1 = fromTop + fromH * 0.5;
        x2 = toRight;
        y2 = toTop + toH * 0.5;
        const dx = (x1 - x2) * 0.45;
        pathD = `M ${x1} ${y1} C ${x1 - dx} ${y1}, ${x2 + dx} ${y2}, ${x2} ${y2}`;
      } else if (fromRight < toLeft + 8) {
        x1 = fromRight;
        y1 = fromTop + fromH * 0.5;
        x2 = toLeft;
        y2 = toTop + toH * 0.5;
        const dx = (x2 - x1) * 0.45;
        pathD = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
      } else {
        x1 = fromLeft + 18;
        x2 = toLeft + 18;
        if (fromTop < toTop) {
          y1 = fromTop + fromH;
          y2 = toTop;
        } else {
          y1 = fromTop;
          y2 = toTop + toH;
        }
        const curveX = Math.max(8, Math.min(x1, x2) - 22);
        pathD = `M ${x1} ${y1} C ${curveX} ${y1}, ${curveX} ${y2}, ${x2} ${y2}`;
      }

      const isCrit = criticalSet.has(e.from) && criticalSet.has(e.to) && e.kind === 'prereq';
      computed.push({
        key: `${e.from}->${e.to}:${e.kind}:${idx}`,
        from: e.from,
        to: e.to,
        kind: e.kind,
        orGroupCount: e.orGroupCount || 1,
        isCycleBackEdge: Boolean(e.isCycleBackEdge),
        isCritical: isCrit,
        pathD,
        midX: (x1 + x2) / 2,
        midY: (y1 + y2) / 2,
      });
    }

    setSvgLines(computed);
  }, [graph?.edges, activeCode, resolvedCourseMap, criticalSet]);

  const fitToView = useCallback(() => {
    const vp = viewportRef.current;
    const cv = canvasRef.current;
    if (!vp || !cv || !cv.scrollWidth || !cv.scrollHeight) {
      applyTransform(0, 0, 1);
      setHasUserMoved(false);
      return;
    }
    const vpW = Math.max(200, vp.clientWidth - 20);
    const vpH = Math.max(200, vp.clientHeight - 20);
    const cw = cv.scrollWidth;
    const ch = cv.scrollHeight;
    const nextScale = clampScale(Math.min(vpW / cw, vpH / ch, 1));
    const tx = (vp.clientWidth - cw * nextScale) / 2;
    const ty = Math.max(10, (vp.clientHeight - ch * nextScale) / 2);
    applyTransform(tx, ty, nextScale);
    setHasUserMoved(false);
  }, [applyTransform]);

  // فیت خودکار فقط هنگام باز شدن یا تغییر چیدمان/فیلتر (هرگز روی هاور یا انتخاب درس)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      fitToView();
    });
    return () => cancelAnimationFrame(id);
  }, [fitToView, columns]);

  // محاسبه یال‌ها هنگام تغییر چیدمان/فیلتر/گره فعال
  useEffect(() => {
    const id = requestAnimationFrame(recomputeEdges);
    return () => cancelAnimationFrame(id);
  }, [recomputeEdges, columns]);

  useEffect(() => {
    const onResize = () => recomputeEdges();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [recomputeEdges]);

  // زوم نرم با چرخ ماوس و Pinch ترک‌پد حول موقعیت اشاره‌گر
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const rect = vp.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const { tx, ty, scale } = viewRef.current;
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.008 : 0.0018));
      const nextScale = clampScale(scale * factor);
      if (nextScale === scale) return;
      const ratio = nextScale / scale;
      const nextTx = mx - (mx - tx) * ratio;
      const nextTy = my - (my - ty) * ratio;
      applyTransform(nextTx, nextTy, nextScale);
      setHasUserMoved(true);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [applyTransform]);

  // کشیدن با ماوس (Desktop Pan) با آستانه ۶ پیکسل
  useEffect(() => {
    const onMouseMove = (e) => {
      const ds = dragStateRef.current;
      if (!ds) return;
      const dx = e.clientX - ds.startX;
      const dy = e.clientY - ds.startY;
      if (!ds.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
        ds.moved = true;
        setIsDragging(true);
        setHasUserMoved(true);
      }
      if (ds.moved) {
        applyTransform(ds.startTx + dx, ds.startTy + dy, viewRef.current.scale);
      }
    };
    const onMouseUp = () => {
      const ds = dragStateRef.current;
      if (!ds) return;
      if (ds.moved) {
        suppressClickRef.current = true;
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
      dragStateRef.current = null;
      setIsDragging(false);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [applyTransform]);

  const handleMouseDown = (e) => {
    if (e.button !== 0) return;
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startTx: viewRef.current.tx,
      startTy: viewRef.current.ty,
      moved: false,
    };
  };

  const handleTouchStart = (e) => {
    if (e.touches.length === 1) {
      const t = e.touches[0];
      pinchStateRef.current = null;
      dragStateRef.current = {
        startX: t.clientX,
        startY: t.clientY,
        startTx: viewRef.current.tx,
        startTy: viewRef.current.ty,
        moved: false,
      };
    } else if (e.touches.length === 2) {
      dragStateRef.current = null;
      const vp = viewportRef.current;
      if (!vp) return;
      const rect = vp.getBoundingClientRect();
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist0 = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY) || 1;
      const mx0 = (t1.clientX + t2.clientX) / 2 - rect.left;
      const my0 = (t1.clientY + t2.clientY) / 2 - rect.top;
      pinchStateRef.current = {
        dist0,
        mx0,
        my0,
        tx0: viewRef.current.tx,
        ty0: viewRef.current.ty,
        scale0: viewRef.current.scale,
      };
    }
  };

  const handleTouchMove = (e) => {
    if (e.touches.length === 2 && pinchStateRef.current) {
      const vp = viewportRef.current;
      if (!vp) return;
      const rect = vp.getBoundingClientRect();
      const ps = pinchStateRef.current;
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist1 = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY) || ps.dist0;
      const mx1 = (t1.clientX + t2.clientX) / 2 - rect.left;
      const my1 = (t1.clientY + t2.clientY) / 2 - rect.top;
      const nextScale = clampScale(ps.scale0 * (dist1 / ps.dist0));
      const nextTx = mx1 - ((ps.mx0 - ps.tx0) / ps.scale0) * nextScale;
      const nextTy = my1 - ((ps.my0 - ps.ty0) / ps.scale0) * nextScale;
      applyTransform(nextTx, nextTy, nextScale);
      setHasUserMoved(true);
      return;
    }
    if (e.touches.length === 1 && dragStateRef.current) {
      const ds = dragStateRef.current;
      const t = e.touches[0];
      const dx = t.clientX - ds.startX;
      const dy = t.clientY - ds.startY;
      if (!ds.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
        ds.moved = true;
        setHasUserMoved(true);
      }
      if (ds.moved) {
        applyTransform(ds.startTx + dx, ds.startTy + dy, viewRef.current.scale);
      }
    }
  };

  const handleTouchEnd = (e) => {
    if (e.touches.length === 0) {
      const ds = dragStateRef.current;
      if (ds && ds.moved) {
        suppressClickRef.current = true;
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      } else if (ds && !ds.moved && !pinchStateRef.current) {
        const isOnCard = Boolean(e.target?.closest?.('[data-graph-node="true"]'));
        if (!isOnCard) {
          const now = Date.now();
          if (now - lastTapRef.current < 280) {
            fitToView();
            lastTapRef.current = 0;
          } else {
            lastTapRef.current = now;
          }
        }
      }
      dragStateRef.current = null;
      pinchStateRef.current = null;
    } else if (e.touches.length === 1) {
      pinchStateRef.current = null;
      const t = e.touches[0];
      dragStateRef.current = {
        startX: t.clientX,
        startY: t.clientY,
        startTx: viewRef.current.tx,
        startTy: viewRef.current.ty,
        moved: false,
      };
    }
  };

  const getEdgeVisual = (line) => {
    if (line.kind === 'conflict') {
      return { stroke: 'var(--theme-color-danger)', dash: '3 4', width: 2, marker: 'arrow-conflict' };
    }
    if (line.kind === 'coreq_on_fail') {
      return { stroke: 'var(--theme-color-warn)', dash: '5 4', width: 2, marker: 'arrow-warn' };
    }
    if (line.kind === 'coreq') {
      return { stroke: 'var(--theme-color-info)', dash: '6 4', width: 2, marker: 'arrow-coreq' };
    }
    if (line.isCritical) {
      return { stroke: 'var(--theme-color-accent)', dash: undefined, width: 2.6, marker: 'arrow-critical' };
    }
    return {
      stroke: 'var(--theme-color-primary)',
      dash: line.isCycleBackEdge ? '2 3' : undefined,
      width: 1.8,
      marker: 'arrow-prereq',
    };
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-2" dir="rtl">
      {/* نوار کنترل تک‌ردیفه و خلوت بالای گراف */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar shrink-0 pb-0.5">
        <div className="flex items-center gap-1 shrink-0">
          {[
            { id: 'all', label: 'همه' },
            { id: 'eligible', label: 'قابل اخذ' },
            { id: 'critical', label: `بحرانی (${toFaDigits(criticalSet.size)})` },
            { id: 'locked', label: 'قفل' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setViewFilter(f.id)}
              className={`px-2.5 py-1.5 rounded-xl text-[10.5px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                viewFilter === f.id
                  ? 'bg-primary text-primary-content shadow-xs'
                  : 'bg-base-500/20 text-neutral hover:text-base-content'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-0.5 rounded-xl bg-base-500/20 shrink-0">
          <button
            type="button"
            onClick={() => setColumnMode('dag')}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              columnMode === 'dag' ? 'bg-base text-base-content shadow-xs' : 'text-neutral hover:text-base-content'
            }`}
          >
            <Network className="w-3 h-3" />
            <span>لایه‌ای</span>
          </button>
          <button
            type="button"
            onClick={() => setColumnMode('categories')}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              columnMode === 'categories' ? 'bg-base text-base-content shadow-xs' : 'text-neutral hover:text-base-content'
            }`}
          >
            <Layers className="w-3 h-3" />
            <span>سرفصلی</span>
          </button>
        </div>
      </div>

      {/* بوم Pan & Zoom خالص GPU بدون اسکرول داخلی */}
      <div
        ref={viewportRef}
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className={`relative flex-1 min-h-[280px] overflow-hidden rounded-2xl border border-base-500/30 bg-base-500/10 select-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        style={{ touchAction: 'none' }}
        dir="ltr"
      >
        {columns.length === 0 ? (
          <div className="h-full flex items-center justify-center text-[11.5px] text-neutral" dir="rtl">
            درسی با این فیلتر برای نمایش در گراف یافت نشد.
          </div>
        ) : (
          <div
            ref={canvasRef}
            className="relative inline-flex items-start gap-7 min-w-max p-3"
            style={{
              transformOrigin: '0 0',
              transform: `translate(${viewRef.current.tx}px, ${viewRef.current.ty}px) scale(${viewRef.current.scale})`,
            }}
            dir="rtl"
          >
            {/* لایه SVG یال‌ها */}
            <svg
              className="pointer-events-none absolute inset-0 z-10 overflow-visible"
              width={canvasSize.width || '100%'}
              height={canvasSize.height || '100%'}
            >
              <defs>
                {[
                  { id: 'arrow-prereq', color: 'var(--theme-color-primary)' },
                  { id: 'arrow-critical', color: 'var(--theme-color-accent)' },
                  { id: 'arrow-coreq', color: 'var(--theme-color-info)' },
                  { id: 'arrow-warn', color: 'var(--theme-color-warn)' },
                  { id: 'arrow-conflict', color: 'var(--theme-color-danger)' },
                ].map((m) => (
                  <marker
                    key={m.id}
                    id={m.id}
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill={m.color} />
                  </marker>
                ))}
              </defs>

              {svgLines.map((line) => {
                const vis = getEdgeVisual(line);
                const dimmed = activeCode && line.from !== activeCode && line.to !== activeCode;
                return (
                  <g key={line.key} style={{ opacity: dimmed ? 0.14 : activeCode ? 0.95 : 0.72 }}>
                    <path
                      d={line.pathD}
                      fill="none"
                      stroke={vis.stroke}
                      strokeWidth={vis.width}
                      strokeDasharray={vis.dash}
                      markerEnd={`url(#${vis.marker})`}
                    />
                    {line.orGroupCount > 1 && line.kind === 'prereq' && (
                      <g transform={`translate(${line.midX}, ${line.midY})`}>
                        <rect
                          x="-10"
                          y="-8"
                          width="20"
                          height="16"
                          rx="6"
                          fill="var(--theme-color-base)"
                          stroke={vis.stroke}
                          strokeWidth="1"
                        />
                        <text
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize="8.5"
                          fontWeight="800"
                          fill="var(--theme-color-base-content)"
                        >
                          یا
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>

            {/* ستون‌های لایه‌ها / سرفصل‌ها */}
            {columns.map((col) => (
              <div key={col.id} className="w-[168px] shrink-0 space-y-2 relative z-20">
                <div className="px-2.5 py-2 rounded-xl bg-base border border-base-500/35 shadow-2xs">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-black text-base-content truncate">{col.title}</span>
                    <span className="text-[9.5px] font-bold text-primary shrink-0">
                      {toFaDigits(col.courses.length)}
                    </span>
                  </div>
                  <p className="text-[9px] text-neutral truncate mt-0.5">{col.desc}</p>
                </div>

                <div className="space-y-2">
                  {col.courses.map((c) => {
                    const code = String(c.code || '');
                    const st = c.eligibilityStatus || c.status || ELIGIBILITY_STATUS.LOCKED;
                    const themeSt = STATUS_STYLE[st] || STATUS_STYLE[ELIGIBILITY_STATUS.LOCKED];
                    const isSelected = selectedNodeCode === code;
                    const isHovered = hoveredNodeCode === code;
                    const isCrit = criticalSet.has(code);
                    const isDimmed = activeCode && !activeConnectedCodes.has(code);

                    return (
                      <div
                        key={code || c.name}
                        data-graph-node="true"
                        ref={(el) => {
                          if (el && code) cardRefs.current[code] = el;
                          else if (!el && code) delete cardRefs.current[code];
                        }}
                        onMouseEnter={() => setHoveredNodeCode(code)}
                        onMouseLeave={() => setHoveredNodeCode(null)}
                        onClick={() => {
                          if (suppressClickRef.current) return;
                          if (selectedNodeCode === code) {
                            onSelectCourseDetails?.(c);
                          } else {
                            setSelectedNodeCode(code);
                          }
                        }}
                        className={`p-2 rounded-xl border transition-opacity cursor-pointer select-none relative ${
                          themeSt.borderClass
                        } ${isSelected || isHovered ? 'ring-2 ring-primary shadow-md' : ''} ${
                          isCrit && !isSelected ? 'ring-1 ring-accent/70' : ''
                        } ${isDimmed ? 'opacity-30' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-[10.5px] font-black text-base-content leading-tight line-clamp-2">
                            {toPersianCourseName(c.name)}
                          </span>
                          <span className="shrink-0 text-[9px] font-bold px-1 py-0.5 rounded bg-base/70 text-base-content">
                            {toFaDigits(c.units || 0)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-1 mt-1.5 text-[9px]">
                          <span className={`px-1.5 py-0.5 rounded-md font-bold ${themeSt.pillClass}`}>
                            {c.assumedPassed ? 'فرضی' : themeSt.badge}
                          </span>
                          <div className="flex items-center gap-1">
                            {isCrit && <Flame className="w-3 h-3 text-accent" title="مسیر بحرانی" />}
                            {st === ELIGIBILITY_STATUS.PASSED && <Check className="w-3 h-3 text-success" />}
                            {st === ELIGIBILITY_STATUS.ENROLLED && <Clock className="w-3 h-3 text-accent" />}
                            {st === ELIGIBILITY_STATUS.CONFLICTED && <AlertTriangle className="w-3 h-3 text-danger" />}
                            {st === ELIGIBILITY_STATUS.LOCKED && <Lock className="w-3 h-3 text-neutral" />}
                            {(st === ELIGIBILITY_STATUS.AVAILABLE ||
                              st === ELIGIBILITY_STATUS.AVAILABLE_WITH_COREQ ||
                              st === ELIGIBILITY_STATUS.AVAILABLE_VIA_FAILED_PREREQ) && (
                              <Sparkles className="w-3 h-3 text-primary" />
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* دکمه شناور ظریف بازگشت به دید کامل (فقط پس از زوم یا جابجایی دستی) */}
        {hasUserMoved && columns.length > 0 && (
          <button
            type="button"
            onClick={fitToView}
            dir="rtl"
            className="absolute bottom-3 left-3 z-30 px-2.5 py-1.5 rounded-xl bg-base/90 border border-base-500/45 shadow-lg text-[10.5px] font-bold text-base-content hover:text-primary flex items-center gap-1.5 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5 text-primary" />
            <span>بازگشت به دید کامل</span>
          </button>
        )}
      </div>

      {/* نوار جزئیات گره فعال یا راهنمای تک‌خطی */}
      {activeCourse ? (
        <div className="p-2.5 rounded-2xl bg-base border border-primary/35 shadow-sm flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <p className="text-[11.5px] font-black text-base-content truncate">
              {toPersianCourseName(activeCourse.name)}
              <span className="text-[10px] text-neutral font-normal mr-1.5">
                ({toFaDigits(activeCourse.code)})
              </span>
            </p>
            <p className="text-[10px] text-neutral truncate mt-0.5">
              {activeCourse.displayExpression
                ? `پیش‌نیاز: ${toPersianCourseName(activeCourse.displayExpression)}`
                : 'بدون پیش‌نیاز در کاتالوگ'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onSelectCourseDetails?.(activeCourse)}
              className="px-2.5 py-1.5 rounded-xl bg-primary text-primary-content text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Info className="w-3.5 h-3.5" />
              <span>جزئیات و ویرایش</span>
            </button>
            {selectedNodeCode && (
              <button
                type="button"
                onClick={() => setSelectedNodeCode(null)}
                className="w-7 h-7 rounded-xl bg-base-500/25 text-neutral hover:text-base-content grid place-items-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <p className="text-[10px] text-neutral text-center shrink-0">
          با لمس حرکت دهید · دو انگشت برای بزرگ‌نمایی · روی هر درس بزنید
        </p>
      )}
    </div>
  );
}
