import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  Check,
  Clock,
  Lock,
  Sparkles,
  Layers,
  Network,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Flame,
  AlertTriangle,
  Eye,
  Info,
  X,
} from 'lucide-react';
import { toFaDigits, toPersianCourseName } from '../utils/faDigits';
import { ELIGIBILITY_STATUS } from '../services/curriculum/canonicalSchema.js';

const STATUS_STYLE = {
  [ELIGIBILITY_STATUS.PASSED]: {
    badge: 'پاس',
    colorVar: 'var(--theme-color-success)',
    borderClass: 'border-success/45 bg-success/10',
    pillClass: 'bg-success-soft text-success',
  },
  [ELIGIBILITY_STATUS.ENROLLED]: {
    badge: 'در حال اخذ',
    colorVar: 'var(--theme-color-accent)',
    borderClass: 'border-accent/50 bg-accent/10',
    pillClass: 'bg-accent-soft text-accent',
  },
  [ELIGIBILITY_STATUS.AVAILABLE]: {
    badge: 'قابل اخذ',
    colorVar: 'var(--theme-color-primary)',
    borderClass: 'border-primary/50 bg-primary/10',
    pillClass: 'bg-primary-soft text-primary',
  },
  [ELIGIBILITY_STATUS.AVAILABLE_WITH_COREQ]: {
    badge: 'با هم‌نیاز',
    colorVar: 'var(--theme-color-info)',
    borderClass: 'border-info/50 bg-info/10',
    pillClass: 'bg-base-500/30 text-base-content',
  },
  [ELIGIBILITY_STATUS.AVAILABLE_VIA_FAILED_PREREQ]: {
    badge: 'شرط ردی',
    colorVar: 'var(--theme-color-warn)',
    borderClass: 'border-warning/50 bg-warning/10',
    pillClass: 'bg-base-500/30 text-warning',
  },
  [ELIGIBILITY_STATUS.CONFLICTED]: {
    badge: 'متضاد',
    colorVar: 'var(--theme-color-danger)',
    borderClass: 'border-danger/60 bg-danger/10',
    pillClass: 'bg-base-500/30 text-danger',
  },
  [ELIGIBILITY_STATUS.LOCKED]: {
    badge: 'قفل',
    colorVar: 'var(--theme-color-neutral)',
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
  const [viewFilter, setViewFilter] = useState('all'); // 'all' | 'eligible' | 'critical' | 'locked' | 'conflicted'
  const [edgeMode, setEdgeMode] = useState('focus'); // 'focus' | 'eligible' | 'all'
  const [highlightCritical, setHighlightCritical] = useState(true);
  const [selectedNodeCode, setSelectedNodeCode] = useState(null);
  const [hoveredNodeCode, setHoveredNodeCode] = useState(null);
  const [zoom, setZoom] = useState(1);

  const scrollViewportRef = useRef(null);
  const canvasRef = useRef(null);
  const cardRefs = useRef({});
  const [svgLines, setSvgLines] = useState([]);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });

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

  // ستون‌های واقعی DAG (بدون سقف ۴ ستون) یا دسته‌بندی‌های سرفصل ۲۸۴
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
      if (viewFilter === 'conflicted') return st === ELIGIBILITY_STATUS.CONFLICTED;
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

    // Fallback ساده در نبود ساختار DAG
    const allList = [...resolvedCourseMap.values()].filter(matchesFilter);
    return allList.length
      ? [{ id: 'layer-0', title: 'فهرست دروس چارت', desc: `${toFaDigits(allList.length)} درس`, courses: allList }]
      : [];
  }, [columnMode, categories, graph?.dagLayers, resolvedCourseMap, viewFilter, criticalSet]);

  // مجموعه گره‌های متصل به گره فعال برای برجسته‌سازی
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

  // محاسبه مختصات SVG برای تمام یال‌های انتخاب‌شده (بدون محدودیت ۱۶ یال)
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

    const allEdges = graph?.edges || [];
    const safeZoom = zoom > 0 ? zoom : 1;

    const visibleEdges = allEdges.filter((e) => {
      if (!cardRefs.current[e.from] || !cardRefs.current[e.to]) return false;
      if (activeCode) {
        return e.from === activeCode || e.to === activeCode;
      }
      if (edgeMode === 'all') return true;
      if (edgeMode === 'eligible') {
        const toCourse = resolvedCourseMap.get(e.to);
        const st = toCourse?.eligibilityStatus || toCourse?.status;
        const isTargetEligible =
          st === ELIGIBILITY_STATUS.AVAILABLE ||
          st === ELIGIBILITY_STATUS.AVAILABLE_WITH_COREQ ||
          st === ELIGIBILITY_STATUS.AVAILABLE_VIA_FAILED_PREREQ ||
          st === ELIGIBILITY_STATUS.ENROLLED;
        return isTargetEligible || (highlightCritical && criticalSet.has(e.from) && criticalSet.has(e.to));
      }
      // حالت 'focus' بدون گره انتخابی: مسیر بحرانی + یال‌های دروس مجاز برای ترم بعد
      const isCritEdge = highlightCritical && criticalSet.has(e.from) && criticalSet.has(e.to) && e.kind === 'prereq';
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

      const fromLeft = (r1.left - canvasRect.left) / safeZoom;
      const fromRight = (r1.right - canvasRect.left) / safeZoom;
      const fromTop = (r1.top - canvasRect.top) / safeZoom;
      const fromH = r1.height / safeZoom;

      const toLeft = (r2.left - canvasRect.left) / safeZoom;
      const toRight = (r2.right - canvasRect.left) / safeZoom;
      const toTop = (r2.top - canvasRect.top) / safeZoom;
      const toH = r2.height / safeZoom;

      let x1;
      let y1;
      let x2;
      let y2;
      let pathD;

      if (fromLeft > toRight - 8) {
        // جریان RTL استاندارد: پیش‌نیاز در ستون راست -> مقصد در ستون چپ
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
        // هم‌ستون (مثلاً هم‌نیازها در یک لایه)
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

      const isCrit = highlightCritical && criticalSet.has(e.from) && criticalSet.has(e.to) && e.kind === 'prereq';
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
  }, [graph?.edges, zoom, activeCode, edgeMode, resolvedCourseMap, highlightCritical, criticalSet]);

  useEffect(() => {
    const id = requestAnimationFrame(recomputeEdges);
    return () => cancelAnimationFrame(id);
  }, [recomputeEdges, columns, zoom]);

  useEffect(() => {
    const onResize = () => recomputeEdges();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [recomputeEdges]);

  const handleFitZoom = () => {
    const vp = scrollViewportRef.current;
    const cv = canvasRef.current;
    if (!vp || !cv || !cv.scrollWidth) {
      setZoom(1);
      return;
    }
    const fit = Math.max(0.55, Math.min(1, (vp.clientWidth - 16) / cv.scrollWidth));
    setZoom(Number(fit.toFixed(2)));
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
    return { stroke: 'var(--theme-color-primary)', dash: line.isCycleBackEdge ? '2 3' : undefined, width: 1.8, marker: 'arrow-prereq' };
  };

  return (
    <div className="space-y-2.5" dir="rtl">
      {/* نوار کنترل چیدمان، فیلتر وضعیت، زوم و مسیر بحرانی */}
      <div className="p-2.5 rounded-2xl bg-base-500/15 border border-base-500/30 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* حالت ستون‌بندی */}
          <div className="flex items-center gap-1 p-0.5 rounded-xl bg-base-500/25">
            <button
              type="button"
              onClick={() => setColumnMode('dag')}
              className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold flex items-center gap-1 cursor-pointer transition-all ${
                columnMode === 'dag' ? 'bg-primary text-primary-content shadow-xs' : 'text-neutral hover:text-base-content'
              }`}
            >
              <Network className="w-3 h-3" />
              <span>لایه DAG ({toFaDigits(graph?.dagLayers?.length || 1)})</span>
            </button>
            <button
              type="button"
              onClick={() => setColumnMode('categories')}
              className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold flex items-center gap-1 cursor-pointer transition-all ${
                columnMode === 'categories' ? 'bg-primary text-primary-content shadow-xs' : 'text-neutral hover:text-base-content'
              }`}
            >
              <Layers className="w-3 h-3" />
              <span>سرفصل‌های ۲۸۴</span>
            </button>
          </div>

          {/* کنترل زوم لمسی و دسکتاپ */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setHighlightCritical((v) => !v)}
              className={`px-2 py-1 rounded-lg text-[10.5px] font-bold flex items-center gap-1 cursor-pointer border transition-all ${
                highlightCritical
                  ? 'bg-accent-soft text-accent border-accent/40'
                  : 'bg-base-500/20 text-neutral border-base-500/30'
              }`}
            >
              <Flame className="w-3 h-3" />
              <span>مسیر بحرانی</span>
            </button>

            <div className="flex items-center gap-0.5 bg-base-500/25 rounded-xl p-0.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
                className="w-6 h-6 rounded-lg grid place-items-center text-neutral hover:text-base-content cursor-pointer"
                title="کوچک‌نمایی"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[10px] font-mono font-bold px-1 text-base-content">
                {toFaDigits(Math.round(zoom * 100))}٪
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.35, Number((z + 0.15).toFixed(2))))}
                className="w-6 h-6 rounded-lg grid place-items-center text-neutral hover:text-base-content cursor-pointer"
                title="بزرگ‌نمایی"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleFitZoom}
                className="px-1.5 h-6 rounded-lg text-[9.5px] font-bold text-neutral hover:text-base-content cursor-pointer flex items-center gap-0.5"
                title="تنظیم با عرض صفحه"
              >
                <Maximize2 className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        {/* ردیف فیلتر وضعیت و حالت یال‌ها */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-base-500/20">
          <div className="flex gap-1 overflow-x-auto no-scrollbar text-[10px]">
            {[
              { id: 'all', label: 'همه' },
              { id: 'eligible', label: 'قابل اخذ' },
              { id: 'critical', label: `مسیر بحرانی (${toFaDigits(criticalSet.size)})` },
              { id: 'locked', label: 'قفل' },
              { id: 'conflicted', label: 'متضاد' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setViewFilter(f.id)}
                className={`px-2 py-1 rounded-lg font-bold whitespace-nowrap cursor-pointer transition-all ${
                  viewFilter === f.id
                    ? 'bg-accent text-accent-content'
                    : 'bg-base-500/20 text-neutral hover:text-base-content'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 text-[10px]">
            <Eye className="w-3 h-3 text-neutral" />
            {[
              { id: 'focus', label: 'هوشمند' },
              { id: 'eligible', label: 'مسیر مجاز' },
              { id: 'all', label: 'همه یال‌ها' },
            ].map((em) => (
              <button
                key={em.id}
                type="button"
                onClick={() => setEdgeMode(em.id)}
                className={`px-2 py-0.5 rounded-lg font-bold cursor-pointer ${
                  edgeMode === em.id
                    ? 'bg-primary-soft text-primary border border-primary/35'
                    : 'bg-base-500/15 text-neutral hover:text-base-content'
                }`}
              >
                {em.label}
              </button>
            ))}
          </div>
        </div>

        {/* راهنمای خط و رنگ */}
        <div className="flex flex-wrap items-center gap-3 text-[9.5px] text-neutral pt-1 border-t border-base-500/15">
          <span className="flex items-center gap-1">
            <span className="w-4 h-0.5 inline-block" style={{ backgroundColor: 'var(--theme-color-primary)' }} />
            پیش‌نیاز
          </span>
          <span className="flex items-center gap-1">
            <span className="w-4 h-0.5 inline-block" style={{ backgroundColor: 'var(--theme-color-accent)' }} />
            مسیر بحرانی
          </span>
          <span className="flex items-center gap-1">
            <span className="w-4 border-t-2 border-dashed inline-block" style={{ borderColor: 'var(--theme-color-info)' }} />
            هم‌نیاز
          </span>
          <span className="flex items-center gap-1">
            <span className="w-4 border-t-2 border-dashed inline-block" style={{ borderColor: 'var(--theme-color-warn)' }} />
            هم‌نیاز با ردی
          </span>
          <span className="flex items-center gap-1">
            <span className="w-4 border-t-2 border-dotted inline-block" style={{ borderColor: 'var(--theme-color-danger)' }} />
            متضاد
          </span>
        </div>
      </div>

      {/* بوم اسکرول‌پذیر لمسی گراف */}
      <div
        ref={scrollViewportRef}
        className="relative overflow-auto rounded-2xl border border-base-500/30 bg-base-500/10 p-3 min-h-[300px] max-h-[54vh] touch-pan-x touch-pan-y"
        dir="rtl"
      >
        {columns.length === 0 ? (
          <div className="py-12 text-center text-[11.5px] text-neutral">
            درسی با این فیلتر برای نمایش در گراف یافت نشد.
          </div>
        ) : (
          <div
            ref={canvasRef}
            className="relative inline-flex items-start gap-7 min-w-max pb-4"
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: 'top right',
            }}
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
              <div key={col.id} className="w-[172px] shrink-0 space-y-2 relative z-20">
                <div className="px-2.5 py-2 rounded-xl bg-base border border-base-500/35 shadow-2xs sticky top-0 z-30">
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
                    const isCrit = highlightCritical && criticalSet.has(code);
                    const isDimmed = activeCode && !activeConnectedCodes.has(code);

                    return (
                      <div
                        key={code || c.name}
                        ref={(el) => {
                          if (el && code) cardRefs.current[code] = el;
                          else if (!el && code) delete cardRefs.current[code];
                        }}
                        onMouseEnter={() => setHoveredNodeCode(code)}
                        onMouseLeave={() => setHoveredNodeCode(null)}
                        onClick={() => {
                          if (selectedNodeCode === code) {
                            onSelectCourseDetails?.(c);
                          } else {
                            setSelectedNodeCode(code);
                          }
                        }}
                        className={`p-2 rounded-xl border transition-all cursor-pointer select-none relative ${
                          themeSt.borderClass
                        } ${isSelected || isHovered ? 'ring-2 ring-primary shadow-md scale-[1.02]' : ''} ${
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
                            {isCrit && (
                              <span
                                className="px-1 py-0.5 rounded bg-accent-soft text-accent font-bold flex items-center gap-0.5"
                                title="روی مسیر بحرانی فارغ‌التحصیلی"
                              >
                                <Flame className="w-2.5 h-2.5" />
                              </span>
                            )}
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

                        {c.isManualOverride && (
                          <span className="mt-1 inline-block text-[8.5px] font-bold text-accent">
                            ویرایش دستی
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* نوار شناور پایین گراف هنگام انتخاب گره برای بازکردن سریع کشوی جزئیات */}
      {activeCourse && (
        <div className="p-2.5 rounded-2xl bg-base border border-primary/35 shadow-sm flex items-center justify-between gap-2">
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
      )}
    </div>
  );
}
