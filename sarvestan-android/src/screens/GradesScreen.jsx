import { memo, useState, useMemo, useEffect, useLayoutEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Calculator,
  RotateCcw,
  Sparkles,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  CheckSquare,
  Square,
  TrendingUp,
  Plus,
  Minus,
  Bot,
  Pencil,
  Trash2,
} from 'lucide-react';
import { getViewModel } from '../data/viewModel';
import { toFaDigits } from '../utils/faDigits';
import OdometerNumber from '../components/OdometerNumber';
import SarvCheckbox from '../components/SarvCheckbox';
import GpaTrendGraph from '../components/GpaTrendGraph';
import AiAdvisorPromptModal from '../components/AiAdvisorPromptModal';
import ManualTranscriptModal from '../components/ManualTranscriptModal';
import { getGpaStatusBadge } from '../utils/gpaBadge';
import { subscribeStore } from '../services/behestan';
import { getSnapshot, updatePart } from '../services/behestan/store';
import { isManualProfileSession } from '../services/behestan/session';
import { deleteManualTermFromSnapshot } from '../services/behestan/manualTranscripts';

function scoreColor(scoreVal, status) {
  if (status === 'حذف اضطراری') {
    return 'text-danger bg-danger-soft font-black';
  }
  if (status === 'در انتظار') {
    return 'text-warn bg-warn-soft font-black';
  }
  if (scoreVal === null || scoreVal === undefined || isNaN(scoreVal)) {
    return 'text-neutral bg-base-500/40';
  }
  const num = Number(scoreVal);
  if (num >= 17) return 'text-success bg-success-soft font-black';
  if (num >= 14) return 'text-primary bg-primary-soft font-black';
  if (num >= 12) return 'text-warn bg-warn-soft font-black';
  return 'text-danger bg-danger-soft font-black';
}

function GradesScreen({ onNavigate }) {
  const [storeVer, setStoreVer] = useState(0);
  useEffect(() => {
    const unsub = subscribeStore(() => setStoreVer((v) => v + 1));
    return unsub;
  }, []);

  const vm = useMemo(() => getViewModel(), [storeVer]);
  const isManual = useMemo(() => isManualProfileSession(), [storeVer]);
  const TERMS = useMemo(() => (vm.termsData?.length ? vm.termsData : []), [vm]);
  // ترم انتخاب‌شده — پیش‌فرض آخرین ترم جاری
  const [selectedTermId, setSelectedTermId] = useState(() => TERMS[0]?.id);
  const [manualModal, setManualModal] = useState({ open: false, mode: 'add-term', termId: '', course: null });
  const [confirmDeleteTerm, setConfirmDeleteTerm] = useState(false);

  useEffect(() => {
    if (TERMS.length && !TERMS.some((t) => t.id === selectedTermId)) {
      setSelectedTermId(TERMS[0].id);
    }
    setConfirmDeleteTerm(false);
  }, [TERMS, selectedTermId]);

  const activeTerm = useMemo(
    () => TERMS.find((t) => t.id === selectedTermId) || TERMS[0],
    [selectedTermId, TERMS],
  );
  const termTrackRef = useRef(null);
  const [termPill, setTermPill] = useState({ left: 0, width: 0, ready: false });

  useLayoutEffect(() => {
    const track = termTrackRef.current;
    if (!track) return;
    const activeBtn = track.querySelector('[data-active="true"]');
    if (!activeBtn) return;
    setTermPill({
      left: activeBtn.offsetLeft,
      width: activeBtn.offsetWidth,
      ready: true,
    });
  }, [selectedTermId, TERMS.length]);

  // آیا ترم انتخاب‌شده آخرین ترم جاری است؟
  const isLatestTerm = selectedTermId === TERMS[0]?.id;

  // وضعیت باز/بسته بودن محاسبه‌گر معدل
  const [calcOpen, setCalcOpen] = useState(true);

  // درسی که هم‌اکنون نمره آن به صورت دستی در حال تایپ است
  const [editingCourseId, setEditingCourseId] = useState(null);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [targetGpa, setTargetGpa] = useState('17.00');

  // وضعیت دروس شبیه‌سازی‌شده فقط برای آخرین ترم (نمره پیش‌فرض ۲۰ بر اساس درخواست کاربر)
  const [simCourses, setSimCourses] = useState(() => {
    const init = {};
    (TERMS[0]?.courses || []).forEach((c) => {
      init[c.id] = {
        included:
          c.status !== 'حذف اضطراری' &&
          c.status !== 'در انتظار' &&
          c.includeInGpa !== false,
        score: c.score ?? 20.0,
      };
    });
    return init;
  });

  // به‌روزرسانی زنده وضعیت دروس هنگام تغییر در داده‌های برنامه یا کش و هرس دروس حذف‌شده
  useEffect(() => {
    if (!TERMS[0]?.courses) return;
    const currentCourseIds = new Set(TERMS[0].courses.map((c) => c.id));
    setSimCourses((prev) => {
      const next = {};
      // حفظ دروس موجود که حذف نشده‌اند
      Object.keys(prev).forEach((id) => {
        if (currentCourseIds.has(id)) {
          next[id] = prev[id];
        }
      });
      // افزودن یا به‌روزرسانی دروس ترم جاری
      TERMS[0].courses.forEach((c) => {
        if (!next[c.id]) {
          next[c.id] = {
            included:
              c.status !== 'حذف اضطراری' &&
              c.status !== 'در انتظار' &&
              c.includeInGpa !== false,
            score: c.score ?? 20.0,
          };
        } else if (c.includeInGpa === false) {
          next[c.id] = { ...next[c.id], included: false };
        }
      });
      return next;
    });
  }, [TERMS]);

  // تاگل حذف/لحاظ کردن یک درس در محاسبه معدل
  const toggleCourseInclusion = (courseId) => {
    setSimCourses((prev) => {
      const current = prev[courseId] || { included: true, score: 20 };
      return {
        ...prev,
        [courseId]: { ...current, included: !current.included },
      };
    });
  };

  // تغییر نمره شبیه‌سازی‌شده درس (پشتیبانی از ارقام فارسی و اعشار دلخواه مثل ۱۹.۹۸)
  const handleScoreInput = (courseId, rawVal) => {
    const clean = String(rawVal)
      .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .replace(/٫/g, '.')
      .replace(/,/g, '.')
      .replace(/[^0-9.]/g, '');

    const num = parseFloat(clean);
    const score = Number.isFinite(num) ? Math.min(20, Math.max(0, num)) : 0;
    setSimCourses((prev) => {
      const current = prev[courseId] || { included: true, score: 20 };
      return {
        ...prev,
        [courseId]: { ...current, score, rawInput: rawVal },
      };
    });
  };

  const handleScoreBlur = (courseId) => {
    setSimCourses((prev) => {
      const current = prev[courseId];
      if (!current) return prev;
      return {
        ...prev,
        [courseId]: { ...current, rawInput: undefined },
      };
    });
  };

  // افزایش یا کاهش پله‌ای نمره با دکمه‌های چپ و راست
  const stepCourseScore = (courseId, delta) => {
    setSimCourses((prev) => {
      const current = prev[courseId] || { included: true, score: 20 };
      const base = current.score ?? 20;
      const next = Math.min(20, Math.max(0, base + delta));
      return {
        ...prev,
        [courseId]: { ...current, score: Math.round(next * 100) / 100, rawInput: undefined },
      };
    });
  };

  // ریست کردن شبیه‌ساز به نمرات اولیه آخرین ترم (بدون لحاظ کردن دروس حذف‌شده/در انتظار)
  const resetSimulator = () => {
    const init = {};
    (TERMS[0]?.courses || []).forEach((c) => {
      const isExcluded = c.isDropped || c.regStatus === 'dropped' || c.regStatus === 'waitlist';
      init[c.id] = {
        included: isExcluded ? false : (c.includeInGpa !== false),
        score: isExcluded ? null : (c.score ?? 20.0),
      };
    });
    setSimCourses(init);
  };

  // محاسبه زنده معدل ترم جاری با احتساب دروس لحاظ‌شده
  const calculatedTermGPA = useMemo(() => {
    let totalPoints = 0;
    let totalUnits = 0;

    (TERMS[0]?.courses || []).forEach((c) => {
      const sim = simCourses[c.id] || { included: true, score: c.score ?? 17 };
      if (sim.included && sim.score !== null && !isNaN(sim.score)) {
        totalPoints += sim.score * c.unit;
        totalUnits += c.unit;
      }
    });

    if (totalUnits === 0) return '۰٫۰۰';
    return (totalPoints / totalUnits).toFixed(2);
  }, [simCourses, TERMS]);

  // محاسبه زنده تعداد واحدهای لحاظ‌شده
  const calculatedUnits = useMemo(() => {
    let units = 0;
    (TERMS[0]?.courses || []).forEach((c) => {
      const sim = simCourses[c.id] || { included: true };
      if (sim.included) units += c.unit;
    });
    return units;
  }, [simCourses, TERMS]);

  // تخمین معدل کل بر اساس میانگین وزنی آخرین ترم شبیه‌سازی‌شده و ترم‌های قطعی گذشته
  const cumStats = useMemo(() => {
    let currPoints = 0;
    let currUnits = 0;

    // آخرین ترم شبیه‌سازی‌شده
    (TERMS[0]?.courses || []).forEach((c) => {
      const sim = simCourses[c.id] || { included: true, score: c.score ?? 17 };
      if (sim.included && sim.score !== null && !isNaN(sim.score)) {
        currPoints += sim.score * c.unit;
        currUnits += c.unit;
      }
    });

    let prevPoints = 0;
    let prevUnits = 0;

    // سایر ترم‌های گذشته (نمرات قطعی)
    for (let i = 1; i < TERMS.length; i++) {
      TERMS[i].courses.forEach((c) => {
        if (c.score !== null && !isNaN(c.score)) {
          prevPoints += c.score * c.unit;
          prevUnits += c.unit;
        }
      });
    }

    const totalPoints = currPoints + prevPoints;
    const totalUnits = currUnits + prevUnits;
    const gpa = totalUnits === 0 ? (vm.summary?.gpa || 'ـ') : (totalPoints / totalUnits).toFixed(2);
    return { currPoints, currUnits, prevPoints, prevUnits, totalUnits, gpa };
  }, [simCourses, TERMS, vm.summary?.gpa]);

  const calculatedCumulativeGPA = cumStats.gpa;

  const requiredTermGpa = useMemo(() => {
    const parsedTarget = parseFloat(String(targetGpa || '').replace(/[^\d.]/g, ''));
    if (isNaN(parsedTarget) || cumStats.currUnits <= 0) return null;
    const needed = (parsedTarget * cumStats.totalUnits - cumStats.prevPoints) / cumStats.currUnits;
    return { target: parsedTarget, needed };
  }, [targetGpa, cumStats]);

  return (
    <div className="px-4 pt-4 space-y-4 mobile-pad-bottom">
      {TERMS.length === 0 ? (
        <div className="sarv-card p-6 text-center space-y-3">
          <p className="text-[13.5px] font-bold text-base-content">
            {isManual ? 'هنوز ترم یا نمره‌ای ثبت نکرده‌ای' : 'کارنامه‌ای موجود نیست'}
          </p>
          <p className="text-[12px] text-neutral leading-relaxed">
            {isManual
              ? 'ترم‌های قبلی یا دروس ترم جاری را دستی اضافه کن تا معدل، نمودار روند و وضعیت چارت درسی به‌صورت خودکار محاسبه شود.'
              : 'بعد از همگام‌سازی با بهستان، نمرات اینجا نمایش داده می‌شود.'}
          </p>
          {isManual && (
            <button
              type="button"
              onClick={() => setManualModal({ open: true, mode: 'add-term', termId: '', course: null })}
              className="btn btn-primary !py-2.5 !px-5 text-[12.5px] font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              افزودن اولین ترم و نمره
            </button>
          )}
        </div>
      ) : (
      <>
      {/* انتخابگر تب‌های ترم‌های تحصیلی با انیمیشن جابجایی مستطیل زیرین (layoutId) */}
      <section className="space-y-1.5">
        <div className="flex items-center justify-between px-1 gap-2">
          <span className="text-[12px] font-bold text-base-content flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-primary" />
            انتخاب نیمسال تحصیلی
          </span>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-neutral font-bold">
              {toFaDigits(TERMS.length)} نیمسال موجود
            </span>
            {isManual && (
              <button
                type="button"
                onClick={() => setManualModal({ open: true, mode: 'add-term', termId: activeTerm?.id || '', course: null })}
                className="px-2.5 py-1 rounded-xl bg-primary-soft text-primary border border-primary/30 text-[10.5px] font-bold inline-flex items-center gap-1 hover:bg-primary/20 transition cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                ترم جدید
              </button>
            )}
          </div>
        </div>

        {/* محفظه ثابت لبه‌گرد بیرونی با اسکرول داخلی عناصر و پیل متحرک GPU */}
        <div className="w-full p-1 rounded-2xl bg-base-content/5 border border-base-content/10 overflow-x-auto no-scrollbar" data-no-swipe>
          <div ref={termTrackRef} className="relative inline-flex gap-1.5 min-w-full">
            {termPill.ready && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 bottom-0 left-0 z-0 rounded-xl bg-primary shadow-sm transition-[transform,width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  width: `${termPill.width}px`,
                  transform: `translate3d(${termPill.left}px, 0, 0)`,
                }}
              />
            )}
            {TERMS.map((t) => {
              const isSelected = selectedTermId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-active={isSelected ? 'true' : 'false'}
                  onClick={() => setSelectedTermId(t.id)}
                  className={`relative z-10 py-2 px-3.5 rounded-xl text-center transition-colors select-none outline-none shrink-0 flex-1 min-w-[96px] ${
                    isSelected
                      ? `${termPill.ready ? '' : 'bg-primary shadow-sm '}text-primary-content font-bold`
                      : 'text-neutral hover:text-base-content'
                  }`}
                >
                  <span className="relative z-10 block whitespace-nowrap">
                    <p className="text-[11.5px] leading-tight font-black">{toFaDigits(t.shortName)}</p>
                    <p className="text-[10px] font-mono mt-0.5 opacity-90 sarv-privacy">معدل: {toFaDigits(t.gpa)}</p>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* هیرو کارت نمرات ترم انتخابی با انیمیشن کیلومترشمار آنالوگ */}
      <motion.section
        key={selectedTermId}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="sarv-card p-5 relative overflow-hidden border border-primary-soft"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-black px-2.5 py-1 rounded-xl bg-primary text-primary-content shadow-sm">
            {toFaDigits(activeTerm.name)}
          </span>
          <div className="flex items-center gap-1.5">
            <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-lg bg-base-500/40 text-neutral">
              {activeTerm.status}
            </span>
            {isManual && (
              <button
                type="button"
                onClick={() => {
                  if (!confirmDeleteTerm) {
                    setConfirmDeleteTerm(true);
                    return;
                  }
                  const patch = deleteManualTermFromSnapshot(getSnapshot() || {}, activeTerm.id);
                  updatePart(patch);
                  setConfirmDeleteTerm(false);
                }}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 transition cursor-pointer ${
                  confirmDeleteTerm
                    ? 'bg-danger text-white shadow-sm'
                    : 'bg-danger-soft text-danger border border-danger/20'
                }`}
                title="حذف این ترم دستی"
              >
                <Trash2 className="w-3 h-3" />
                {confirmDeleteTerm ? 'تأیید حذف ترم' : 'حذف ترم'}
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 flex items-end justify-between">
          <div>
            <p className="text-[11px] text-neutral font-bold">معدل کارنامه ترم</p>
            {/* انیمیشن کیلومترشمار آنالوگ مکانیکی برای معدل */}
            <div className="mt-1 flex items-center gap-1 sarv-privacy">
              <OdometerNumber value={activeTerm.gpa} height={38} className="text-[36px] text-primary" />
            </div>
            <p
              className={`text-[11px] mt-2 flex items-center gap-1 font-bold ${
                getGpaStatusBadge(activeTerm.gpa)?.label === 'مشروط'
                  ? 'text-danger'
                  : getGpaStatusBadge(activeTerm.gpa)?.label === 'ممتاز'
                  ? 'text-warn'
                  : getGpaStatusBadge(activeTerm.gpa)?.label === 'معدل الف'
                  ? 'text-success'
                  : 'text-neutral'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              وضعیت ترم: {getGpaStatusBadge(activeTerm.gpa)?.label || 'عادی'}
            </p>
          </div>

          <div className="text-left space-y-1.5">
            <div className="rounded-2xl p-2.5 bg-info-soft border border-info-soft text-center min-w-[100px]">
              <p className="text-[10.5px] text-info font-bold">واحدهای گذرانده</p>
              <p className="text-[16px] font-black text-info font-mono mt-0.5">
                {toFaDigits(activeTerm.passedUnits)} از {toFaDigits(activeTerm.totalUnits)}
              </p>
            </div>
          </div>
        </div>
      </motion.section>

      {/* نمودار روند تغییرات معدل در طول ترم‌های تحصیلی */}
      <GpaTrendGraph
        terms={TERMS}
        selectedTermId={selectedTermId}
        onSelectTerm={(termId) => setSelectedTermId(termId)}
      />

      {/* بنر هوشمند مشاوره تحصیلی با هوش مصنوعی */}
      <button
        type="button"
        onClick={() => setAiModalOpen(true)}
        className="w-full sarv-card p-3.5 flex items-center justify-between gap-3 border border-base-500/35 hover:border-info/40 bg-base-500/10 hover:bg-base-500/20 text-right transition-all cursor-pointer group"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-2xl bg-info-soft text-info grid place-items-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
            <Bot className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="text-[13px] font-bold text-base-content truncate">
                مشاوره تحصیلی با هوش مصنوعی
              </p>
              <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-md bg-info-soft text-info shrink-0 whitespace-nowrap">
                پرامپت هوشمند
              </span>
            </div>
            <p className="text-[10.5px] text-neutral truncate mt-0.5">
              تحلیل معدل، سوابق و برنامه‌ریزی دروس برای ChatGPT، Claude و Gemini
            </p>
          </div>
        </div>
        <ChevronLeft className="w-4 h-4 text-neutral shrink-0 group-hover:text-info transition-colors" />
      </button>

      {/* ابزار محاسبه‌گر معدل کل و معدل ترم — فقط برای آخرین ترم تحصیلی */}
      {isLatestTerm ? (
        <section className="sarv-card p-4 border border-accent-soft">
          <div
            onClick={() => setCalcOpen(!calcOpen)}
            className="flex items-center justify-between cursor-pointer select-none"
          >
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-accent text-accent-content grid place-items-center shadow-sm">
                <Calculator className="w-4 h-4" />
              </span>
              <div>
                <h3 className="text-[13.5px] font-black text-base-content flex items-center gap-1.5">
                  محاسبه‌گر معدل ترم و کل
                  <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded-full bg-accent-soft text-accent">
                    ترم جاری
                  </span>
                </h3>
                <p className="text-[10.5px] text-neutral mt-0.5">
                  امکان حذف دروس و سناریوسازی زنده نمرات
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  resetSimulator();
                }}
                title="بازنشانی نمرات"
                className="w-7 h-7 rounded-lg bg-base-500/30 text-neutral hover:text-base-content grid place-items-center active:scale-90"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <span className="text-neutral">
                {calcOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </span>
            </div>
          </div>

          <AnimatePresence>
            {calcOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden"
              >
                {/* باکس نتایج محاسبه زنده با انیمیشن کیلومترشمار */}
                <div className="mt-3 pt-3 border-t border-base-500/30 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl p-2 bg-primary-soft border border-primary-soft">
                    <p className="text-[10px] text-primary font-bold">معدل شبیه‌ساز ترم</p>
                    <div className="mt-0.5 flex justify-center sarv-privacy">
                      <OdometerNumber value={calculatedTermGPA} height={20} className="text-[17px] text-primary" />
                    </div>
                  </div>
                  <div className="rounded-xl p-2 bg-info-soft border border-info-soft">
                    <p className="text-[10px] text-info font-bold">معدل کل پیش‌بینی</p>
                    <div className="mt-0.5 flex justify-center sarv-privacy">
                      <OdometerNumber value={calculatedCumulativeGPA} height={20} className="text-[17px] text-info" />
                    </div>
                  </div>
                  <div className="rounded-xl p-2 bg-secondary-soft border border-secondary-soft">
                    <p className="text-[10px] text-secondary font-bold">واحدهای موثر</p>
                    <div className="mt-0.5 flex justify-center items-center gap-1">
                      <OdometerNumber value={calculatedUnits} height={20} className="text-[17px] text-secondary" />
                      <span className="text-[9.5px] font-sans text-secondary">واحد</span>
                    </div>
                  </div>
                </div>

                {/* محاسبه‌گر معدل هدف (Target GPA) */}
                <div className="mt-2.5 p-2.5 rounded-xl bg-base-500/15 border border-base-500/30 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-base-content">هدف معدل کل:</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={targetGpa}
                      onChange={(e) => setTargetGpa(e.target.value)}
                      className="w-16 px-2 py-1 rounded-lg bg-base border border-base-500/50 text-center text-[12px] font-mono font-bold text-primary outline-none focus:border-primary"
                      placeholder="17.00"
                    />
                  </div>
                  {requiredTermGpa && (
                    <div className="text-[11px] font-bold text-left sarv-privacy">
                      {requiredTermGpa.needed > 20 ? (
                        <span className="text-danger">
                          نیازمند معدل {toFaDigits(requiredTermGpa.needed.toFixed(2))} در این ترم (بیش از ۲۰)
                        </span>
                      ) : requiredTermGpa.needed <= 0 ? (
                        <span className="text-success">هدف با نمره فعلی قابل دستیابی است</span>
                      ) : (
                        <span className="text-info">
                          معدل ترم لازم: <span className="font-mono font-black">{toFaDigits(requiredTermGpa.needed.toFixed(2))}</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* فهرست دروس با سوئیچ حذف/لحاظ و تنظیم نمره */}
                <div className="space-y-2 mt-3">
                  {(TERMS[0]?.courses || [])
                    .filter((c) => c && c.classType !== 'ta' && c.category !== 'ta' && !/حل\s*تمرین|\bTA\b|تی[\s]*ای/i.test(String(c.course || c.name || '')))
                    .map((c) => {
                    const sim = simCourses[c.id] || {
                      included: true,
                      score: c.score ?? 20.0,
                    };
                    const isIncluded = sim.included;

                    return (
                      <div
                        key={c.id}
                        className={`p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2.5 ${
                          isIncluded
                            ? 'bg-base-500/20 border-base-500/40'
                            : 'bg-base-500/5 border-dashed border-base-500/30 opacity-50'
                        }`}
                      >
                        {/* چک‌باکس با کامپوننت رسمی سرو و انیمیشن اصیل Sarv UI */}
                        <div className="flex items-center gap-2.5 text-right min-w-0 flex-1">
                          <SarvCheckbox
                            checked={isIncluded}
                            onChange={() => toggleCourseInclusion(c.id)}
                            variant="primary"
                          />
                          <div
                            onClick={() => toggleCourseInclusion(c.id)}
                            className="min-w-0 cursor-pointer select-none"
                          >
                            <p
                              className={`text-[12.5px] font-bold truncate transition-colors ${
                                isIncluded ? 'text-base-content hover:text-primary' : 'line-through text-neutral'
                              }`}
                            >
                              {c.course}
                            </p>
                            <p className="text-[10px] text-neutral">
                              {toFaDigits(c.unit)} واحد {isIncluded ? '· موثر در معدل' : '· حذف‌شده از محاسبه'}
                              {isIncluded && cumStats.totalUnits > 0 ? (
                                <span className="text-info font-mono mr-1.5">
                                  (۱ نمره ≈ +{toFaDigits((c.unit / cumStats.totalUnits).toFixed(3))})
                                </span>
                              ) : null}
                            </p>
                          </div>
                        </div>

                        {/* تغییر نمره با امکان تایپ دستی ارقام دلخواه (مثل ۱۹.۹۸) و دکمه‌های کم و زیاد */}
                        {isIncluded ? (
                          <div className="flex items-center gap-1 shrink-0 bg-base border border-base-500/60 rounded-xl p-0.5 shadow-xs">
                            {/* دکمه کاهش نمره (-) */}
                            <button
                              type="button"
                              onClick={() => stepCourseScore(c.id, -0.25)}
                              className="w-7 h-7 rounded-lg bg-base-500/30 hover:bg-base-500/60 text-base-content grid place-items-center active:scale-90 transition-all outline-none cursor-pointer"
                              title="کاهش نمره"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>

                            {/* نمایش نمره با فونت مونو تمیز و تبولار با امکان کلیک برای تایپ دستی مستقیم (مثلاً ۱۹.۹۸) */}
                            {editingCourseId === c.id ? (
                              <div className="w-[52px] px-1 text-center flex items-center justify-center">
                                <input
                                  type="text"
                                  autoFocus
                                  inputMode="decimal"
                                  value={
                                    sim.rawInput !== undefined
                                      ? sim.rawInput
                                      : Number.isInteger(sim.score)
                                      ? String(sim.score)
                                      : sim.score.toString()
                                  }
                                  onChange={(e) => handleScoreInput(c.id, e.target.value)}
                                  onBlur={() => {
                                    handleScoreBlur(c.id);
                                    setEditingCourseId(null);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      handleScoreBlur(c.id);
                                      setEditingCourseId(null);
                                    }
                                  }}
                                  onFocus={(e) => e.target.select()}
                                  className="w-full text-center text-[13.5px] font-black text-primary bg-transparent outline-none border-b border-primary font-mono transition-all selection:bg-primary/25 cursor-text"
                                  title="تایپ مستقیم نمره دلخواه (مثلاً ۱۹٫۹۸)"
                                />
                              </div>
                            ) : (
                              <div
                                onClick={() => setEditingCourseId(c.id)}
                                className="min-w-[48px] px-1.5 text-center flex items-center justify-center cursor-pointer hover:bg-base-500/20 rounded-lg transition-colors py-0.5"
                                title="برای ویرایش دستی نمره کلیک کنید"
                              >
                                <span className="text-[13.5px] font-black font-mono text-primary tabular-nums tracking-wide">
                                  {toFaDigits(sim.score.toFixed(2))}
                                </span>
                              </div>
                            )}

                            {/* دکمه افزایش نمره (+) */}
                            <button
                              type="button"
                              onClick={() => stepCourseScore(c.id, 0.25)}
                              className="w-7 h-7 rounded-lg bg-primary text-primary-content grid place-items-center hover:opacity-90 active:scale-90 transition-all outline-none shadow-xs cursor-pointer"
                              title="افزایش نمره"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[10px] text-neutral font-bold px-2 py-1 rounded-lg bg-base-500/30 shrink-0">
                            حذف‌شده
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      ) : null}

      {/* عناوین دروس و کارنامه رسمی برای ترم انتخابی */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1 gap-2">
          <h3 className="text-[13.5px] font-bold text-base-content flex items-center gap-1.5">
            <Award className="w-4 h-4 text-primary" />
            نمرات ثبت‌شده ({toFaDigits(activeTerm.shortName)})
          </h3>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-neutral font-mono font-bold">
              {toFaDigits(activeTerm.courses.length)} عنوان درس
            </span>
            {isManual && (
              <button
                type="button"
                onClick={() =>
                  setManualModal({
                    open: true,
                    mode: 'add-course',
                    termId: activeTerm.id,
                    course: null,
                  })
                }
                className="px-2.5 py-1 rounded-xl bg-primary-soft text-primary border border-primary/30 text-[10.5px] font-bold inline-flex items-center gap-1 hover:bg-primary/20 transition cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                افزودن درس
              </button>
            )}
          </div>
        </div>

        {activeTerm.courses.map((g, i) => (
          <motion.article
            key={g.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.03 * i }}
            className={`sarv-card p-3.5 flex items-center justify-between gap-3 hover:border-primary transition-colors border-r-4 ${
              g.status === 'حذف اضطراری'
                ? 'border-r-danger'
                : g.status === 'در انتظار'
                  ? 'border-r-warn'
                  : g.status === 'قطعی'
                    ? 'border-r-success'
                    : 'border-r-warn'
            }`}
          >
            <div className="min-w-0 flex-1">
              <h4 className="text-[13.5px] font-bold text-base-content truncate">{g.course}</h4>
              <div className="mt-1 flex items-center gap-2 text-[11px]">
                <span className="font-bold text-neutral">{toFaDigits(g.unit)} واحد</span>
                <span className="text-neutral/40">·</span>
                <span
                  className={`text-[9.5px] font-black px-2 py-0.5 rounded-full border ${
                    g.status === 'حذف اضطراری'
                      ? 'bg-danger-soft text-danger border-danger-soft'
                      : g.status === 'در انتظار'
                        ? 'bg-warn-soft text-warn border-warn-soft'
                        : g.status === 'قطعی'
                          ? 'bg-success-soft text-success border-success-soft'
                          : 'bg-warn-soft text-warn border-warn-soft'
                  }`}
                >
                  {g.status}
                </span>
              </div>
            </div>

            {/* جعبه نمره سالید */}
            <div className="flex items-center gap-1.5 shrink-0">
              {isManual && (
                <button
                  type="button"
                  onClick={() =>
                    setManualModal({
                      open: true,
                      mode: 'edit-course',
                      termId: activeTerm.id,
                      course: {
                        id: g.rawId || g.id,
                        code: g.rawCode || '',
                        name: g.course,
                        units: g.unit,
                        score: g.score,
                        regStatus: g.regStatus,
                      },
                    })
                  }
                  className="w-8 h-8 rounded-xl bg-base-500/20 hover:bg-primary-soft text-neutral hover:text-primary grid place-items-center transition cursor-pointer"
                  aria-label="ویرایش نمره درس"
                  title="ویرایش نمره و وضعیت درس"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
              <div
                className={`min-w-[56px] px-2.5 py-1 rounded-xl border text-center font-mono text-[15px] sarv-privacy ${scoreColor(
                  g.score,
                  g.status
                )}`}
              >
                {toFaDigits(g.displayScore)}
              </div>
            </div>
          </motion.article>
        ))}
      </section>
      </>
      )}

      <p className="text-center text-[10.5px] text-neutral pt-1 pb-2">
        {isManual
          ? 'سوابق تحصیلی و نمرات به‌صورت دستی و محلی ذخیره می‌شوند و در چارت درسی هم اعمال می‌شوند'
          : 'اطلاعات مستقیماً از فرم ۷۹ بهستان واکشی شده و کاملاً با توکن‌های سرو هماهنگ است'}
      </p>

      {/* مودال افزودن/ویرایش ترم و نمره دستی (فقط در پروفایل آزاد) */}
      {isManual && (
        <ManualTranscriptModal
          isOpen={manualModal.open}
          mode={manualModal.mode}
          initialTermId={manualModal.termId}
          initialCourse={manualModal.course}
          onClose={() => setManualModal((prev) => ({ ...prev, open: false }))}
          onSaved={(savedTermId) => {
            if (savedTermId) setSelectedTermId(savedTermId);
          }}
        />
      )}

      {/* مودال پرامپت مشاوره تحصیلی هوش مصنوعی */}
      <AiAdvisorPromptModal
        isOpen={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
      />
    </div>
  );
}

export default memo(GradesScreen);
