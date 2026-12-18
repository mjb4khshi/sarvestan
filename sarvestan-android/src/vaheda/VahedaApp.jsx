import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, LayoutGroup } from 'framer-motion';
import { toFaDigits, toPersianCourseName } from '../utils/faDigits.js';
import {
  X,
  Sparkles,
  Search,
  Calendar,
  ListChecks,
  Zap,
  RefreshCw,
  Plus,
  Share2,
  Image as ImageIcon,
  Copy,
  Check,
  Lock,
  Unlock,
  AlertTriangle,
  Wrench,
  Pin,
  Ban,
  ShieldCheck,
  Trash2,
  BookOpen,
  Info,
  SlidersHorizontal,
  ThumbsUp,
  ThumbsDown,
  RotateCcw,
} from 'lucide-react';
import { useSarvestanData } from '../hooks/useSarvestanData';
import { buildCurriculumState } from '../services/curriculumEngine';
import { getSelectedUniversity } from '../services/behestan/session';
import {
  DAY_KEYS,
  DAY_LABELS_FA,
  minutesToTime,
  normalizeForSearch,
  checkStudentRestrictionMatch,
} from './engine/offeringsSchema.js';
import { getOfferingsAdapter } from './adapters/offeringsRegistry.js';
import {
  loadOfferings,
  saveOfferings,
  loadScenarios,
  saveScenarios,
  loadPrefs,
  savePrefs,
  loadOverrides,
  saveOverrides,
  loadBasket,
  saveBasket,
  loadPrefMatrix,
  savePrefMatrix,
  applyOverridesToSection,
  suggestMaxUnitsFromTranscripts,
} from './engine/vahedaStore.js';
import {
  FEATURE_KEYS,
  buildInitialMatrixFromPrefs,
  computeAffinityMatch,
  updatePreferenceMatrix,
} from './engine/recommenderMatrix.js';
import {
  detectScheduleConflicts,
  scoreSchedule,
  generateAutoSchedules,
  generateFullAutoTermSchedules,
  findEmergencySolutions,
} from './engine/vahedaSolver.js';
import {
  buildVahedaShareUrl,
  decodeVahedaSharePayload,
  exportVahedaScheduleImage,
} from './engine/shareLink.js';
import VahedaTimetable from './components/VahedaTimetable.jsx';
import {
  ManualOverrideModal,
  AddManualCourseModal,
  FriendShareImportModal,
} from './components/VahedaModals.jsx';

const TABS = [
  { id: 'catalog', label: 'بانک دروس', Icon: BookOpen },
  { id: 'auto', label: 'چینش هوشمند', Icon: Sparkles },
  { id: 'timetable', label: 'جدول و امتحانات', Icon: Calendar },
  { id: 'live', label: 'اجرای زنده و اضطرار', Icon: Zap },
];

const BUCKET_FILTERS = [
  { id: 'smart', label: 'مجاز برای من' },
  { id: 'specialized', label: 'تخصصی دانشکده' },
  { id: 'general', label: 'معارف و عمومی' },
  { id: 'basic', label: 'علوم پایه' },
  { id: 'all', label: 'همه دانشکده‌ها' },
];

function isProjectOrInternshipName(name = '') {
  return /کارآموزی|پروژه|سمینار|پایان\s*نامه/.test(String(name));
}

function isLabOrWorkshopName(name = '') {
  return /آزمایشگاه|کارگاه|\bآز\b|آز\s/.test(String(name));
}

function isSportCourseName(name = '') {
  return /تربیت\s*بدنی|ورزش/.test(String(name));
}

/**
 * نرمال‌سازی عنوان پایه درس برای تطبیق دقیق کارنامه با ارائه
 * مثال: «اندیشه اسلامی 1 (مبدا و معاد)» === «اندیشه اسلامی ۱»
 */
function normalizeCourseBaseKey(name = '') {
  return normalizeForSearch(
    String(name || '')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/（[^）]*）/g, ' ')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\bیک\b/g, '1')
      .replace(/\bدو\b/g, '2')
      .replace(/\bسه\b/g, '3')
      .replace(/\bچهار\b/g, '4')
  );
}

function SarvSwitch({ checked, onChange, label, sublabel = '' }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      onClick={() => onChange(!checked)}
      className="flex items-center justify-between gap-3 w-full text-right py-1.5 px-2.5 rounded-2xl bg-base-500/10 hover:bg-base-500/15 border border-base-500/20 transition cursor-pointer"
    >
      <div className="min-w-0">
        <span className="text-[11.5px] font-bold text-base-content block">{label}</span>
        {sublabel && <span className="text-[10px] text-neutral block">{sublabel}</span>}
      </div>
      <span
        className={`relative inline-flex h-5.5 w-10 shrink-0 items-center rounded-full transition-colors duration-200 ${
          checked ? 'bg-primary' : 'bg-base-500/40'
        }`}
      >
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 500, damping: 32 }}
          className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm ${
            checked ? '-translate-x-5' : '-translate-x-1'
          }`}
        />
      </span>
    </button>
  );
}

export default function VahedaApp({
  isOpen,
  onClose,
  initialShareToken = null,
  onFetchOfferingsLive = null,
}) {
  const { data, profile, transcripts, courses, curriculumStats } = useSarvestanData();
  const curriculumReport = data?.curriculumReport || null;
  const prereqGraph = data?.prereqGraph || null;
  const report107Index = data?.report107Index || null;

  const uniId = profile?.university || getSelectedUniversity() || 'kntu';
  const adapter = getOfferingsAdapter(uniId);

  const [activeTab, setActiveTab] = useState('catalog');
  const [offerings, setOfferings] = useState(() => loadOfferings());
  const [scenarios, setScenarios] = useState(() => loadScenarios());
  const [activeScenarioId, setActiveScenarioId] = useState(() => loadScenarios()[0]?.id || 'plan_a');
  const [prefs, setPrefs] = useState(() => {
    const saved = loadPrefs();
    const suggestedMax = suggestMaxUnitsFromTranscripts(transcripts);
    return saved.quizCompleted ? saved : { ...saved, maxUnits: suggestedMax };
  });
  const [overrides, setOverrides] = useState(() => loadOverrides());
  const [basket, setBasket] = useState(() => loadBasket());
  const [prefMatrix, setPrefMatrix] = useState(() => loadPrefMatrix() || buildInitialMatrixFromPrefs(loadPrefs()));

  // فیلترهای بانک دروس
  const [bucketFilter, setBucketFilter] = useState('smart');
  const [facultyFilter, setFacultyFilter] = useState('all');
  const [onlyEligibleChart, setOnlyEligibleChart] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(60);

  // وضعیت‌های رابط کاربری
  const [fetchingLive, setFetchingLive] = useState(false);
  const [toast, setToast] = useState('');
  const [editingSection, setEditingSection] = useState(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [autoPlans, setAutoPlans] = useState([]);
  const [copiedId, setCopiedId] = useState('');
  const [panicTargetId, setPanicTargetId] = useState(null);
  const [sharedImportPayload, setSharedImportPayload] = useState(null);
  const [quizExpanded, setQuizExpanded] = useState(() => !loadPrefs().quizCompleted);

  const showToast = useCallback((text) => {
    setToast(text);
    setTimeout(() => setToast(''), 3500);
  }, []);

  // شنود به‌روزرسانی ارائه دروس از اکستنشن یا کلاینت اندروید
  useEffect(() => {
    const onExternalOfferings = () => {
      const fresh = loadOfferings();
      if (fresh) setOfferings(fresh);
    };
    window.addEventListener('vahedaOfferingsUpdated', onExternalOfferings);
    return () => window.removeEventListener('vahedaOfferingsUpdated', onExternalOfferings);
  }, []);

  // بازگشایی لینک اشتراک‌گذاری دوست در صورت وجود
  useEffect(() => {
    if (!initialShareToken) return;
    const decoded = decodeVahedaSharePayload(initialShareToken);
    if (decoded?.sections?.length) {
      setSharedImportPayload(decoded);
    }
  }, [initialShareToken]);

  // ذخیره خودکار تغییرات در استوریج ایزوله واحدا
  useEffect(() => { saveScenarios(scenarios); }, [scenarios]);
  useEffect(() => { savePrefs(prefs); }, [prefs]);
  useEffect(() => { saveOverrides(overrides); }, [overrides]);
  useEffect(() => { saveBasket(basket); }, [basket]);
  useEffect(() => { savePrefMatrix(prefMatrix); }, [prefMatrix]);

  // ارزیابی چارت و پیش‌نیازها در حالت What-If (با فرض پاس شدن دروس ترم جاری)
  const curriculumEval = useMemo(() => {
    try {
      return buildCurriculumState(
        courses || [],
        profile || {},
        curriculumStats || null,
        curriculumReport || null,
        {
          mode: 'whatIfNextTerm',
          universityId: uniId,
          prereqGraph,
          report107Index,
        },
        prereqGraph
      );
    } catch {
      return null;
    }
  }, [courses, profile, curriculumStats, curriculumReport, uniId, prereqGraph, report107Index]);

  // فهرست جامع تمام دروس پاس‌شده و ترم جاری (از کارنامه، لیست دروس و چارت — حتی دروس خارج از چارت مثل اندیشه ۱)
  const passedHistoryIndex = useMemo(() => {
    const codes = new Set();
    const names = new Set();

    const addCourse = (c) => {
      if (!c) return;
      const status = String(c.status || c.regStatus || '').toLowerCase();
      const gradeNum = Number(c.grade ?? c.bestGrade ?? c.score);
      const isDropped = Boolean(c.isDropped) || /حذف|اضطراری|غیبت/.test(status);
      if (isDropped) return;

      const isPassedOrCurrent =
        status === 'passed' ||
        status === 'enrolled' ||
        status === 'current' ||
        status.includes('قبول') ||
        status.includes('ثبت') ||
        status.includes('جاری') ||
        (Number.isFinite(gradeNum) && gradeNum >= 10);

      if (!isPassedOrCurrent) return;
      const code = String(c.code || c.courseCode || '').replace(/\D/g, '');
      const baseName = normalizeCourseBaseKey(c.name || c.title || '');
      if (code) codes.add(code);
      if (baseName) names.add(baseName);
    };

    (courses || []).forEach(addCourse);
    (transcripts || []).forEach((t) => {
      if (Array.isArray(t?.courses)) t.courses.forEach(addCourse);
    });
    (curriculumEval?.allCourses || []).forEach((c) => {
      if (c.status === 'passed' || c.status === 'enrolled') addCourse(c);
    });
    (curriculumEval?.outsideProgramCourses || []).forEach((c) => {
      if (c.status === 'passed' || c.status === 'enrolled') addCourse(c);
    });

    return { codes, names };
  }, [courses, transcripts, curriculumEval]);

  // نقشه وضعیت چارت هر کد درس (مجاز / پاس‌شده / قفل پیش‌نیاز / گلوگاه)
  const chartStatusByCode = useMemo(() => {
    const map = new Map();
    const byNameMap = new Map();
    const criticalCodes = new Set();
    const eligibleCodes = [];
    const list = curriculumEval?.allCourses || Object.values(curriculumEval?.coursesByCode || {});
    for (const c of list) {
      const code = String(c.code || '').replace(/\D/g, '');
      const nameKey = normalizeForSearch(c.name || c.title || '');
      if (code) map.set(code, c);
      if (nameKey && !byNameMap.has(nameKey)) byNameMap.set(nameKey, c);
      if (
        c.status === 'available' ||
        c.status === 'available_with_coreq' ||
        c.status === 'available_via_failed_prereq'
      ) {
        if (code) eligibleCodes.push(code);
      }
      if ((c.dependentsCount || c.unlocksCount || 0) >= 2 || c.isCriticalPath) {
        if (code) criticalCodes.add(code);
      }
    }
    return { map, byNameMap, criticalCodes, eligibleCodes };
  }, [curriculumEval]);

  // ترکیب دروس ارائه‌شده (بهستان + دستی) با اعمال اصلاحات دستی (Overrides)
  const allSections = useMemo(() => {
    const base = Array.isArray(offerings?.sections) ? offerings.sections : [];
    const manual = Array.isArray(overrides.manualSections) ? overrides.manualSections : [];
    const merged = [...manual, ...base];
    const seen = new Set();
    const out = [];
    for (const raw of merged) {
      if (!raw?.id || seen.has(raw.id)) continue;
      seen.add(raw.id);
      out.push(applyOverridesToSection(raw, overrides));
    }
    return out;
  }, [offerings, overrides]);

  const sectionsById = useMemo(() => {
    const m = new Map();
    allSections.forEach((s) => m.set(s.id, s));
    return m;
  }, [allSections]);

  const activeScenario = useMemo(
    () => scenarios.find((s) => s.id === activeScenarioId) || scenarios[0],
    [scenarios, activeScenarioId]
  );

  const selectedSections = useMemo(
    () => (activeScenario?.sectionIds || []).map((id) => sectionsById.get(id)).filter(Boolean),
    [activeScenario, sectionsById]
  );

  const totalUnits = useMemo(
    () => selectedSections.reduce((acc, s) => acc + (Number(s.units) || 0), 0),
    [selectedSections]
  );

  const conflictReport = useMemo(
    () => detectScheduleConflicts(selectedSections, overrides),
    [selectedSections, overrides]
  );

  const currentScore = useMemo(
    () =>
      scoreSchedule(selectedSections, prefs, {
        criticalCodes: chartStatusByCode.criticalCodes,
        pinnedIds: new Set(basket.pinnedSectionIds),
      }),
    [selectedSections, prefs, chartStatusByCode.criticalCodes, basket.pinnedSectionIds]
  );

  const updateActiveScenario = useCallback(
    (updater) => {
      setScenarios((prev) =>
        prev.map((sc) => (sc.id === activeScenario.id ? updater(sc) : sc))
      );
    },
    [activeScenario?.id]
  );

  const toggleSectionInScenario = (sec) => {
    updateActiveScenario((sc) => {
      const exists = sc.sectionIds.includes(sec.id);
      if (exists) {
        return {
          ...sc,
          sectionIds: sc.sectionIds.filter((id) => id !== sec.id),
          lockedIds: (sc.lockedIds || []).filter((id) => id !== sec.id),
        };
      }
      // جایگزینی گروه قبلی همین کد درس در صورت وجود
      const withoutSameCode = sc.sectionIds.filter((id) => sectionsById.get(id)?.code !== sec.code);
      return {
        ...sc,
        sectionIds: [...withoutSameCode, sec.id],
      };
    });
  };

  // ارزیابی وضعیت یک گروه درسی نسبت به کارنامه، چارت، محدودیت C15 و اصلاحات دستی
  const evaluateSectionBadge = useCallback(
    (sec) => {
      const isIgnored = overrides.ignoredPrereqs.includes(sec.code);
      const baseName = normalizeCourseBaseKey(sec.name);
      const isAlreadyPassed =
        passedHistoryIndex.codes.has(sec.code) ||
        (baseName && passedHistoryIndex.names.has(baseName));

      const chartItem =
        chartStatusByCode.map.get(sec.code) ||
        chartStatusByCode.byNameMap.get(normalizeForSearch(sec.name)) ||
        chartStatusByCode.byNameMap.get(baseName);
      const restr = checkStudentRestrictionMatch(sec, profile);

      if (isAlreadyPassed || chartItem?.status === 'passed') {
        return { kind: 'passed', label: 'پاس شده / ترم جاری', tone: 'neutral', blocked: false };
      }
      if (isIgnored) {
        return { kind: 'overridden', label: 'اصلاح دستی (مجاز)', tone: 'info', blocked: false };
      }
      if (!restr.allowed) {
        return { kind: 'restricted', label: restr.reason, tone: 'warn', blocked: true };
      }
      if (chartItem?.status === 'locked' || chartItem?.status === 'conflicted') {
        return {
          kind: 'prereq_locked',
          label: chartItem.status === 'conflicted' ? 'تضاد در چارت' : 'پیش‌نیاز پاس نشده',
          tone: 'danger',
          blocked: true,
        };
      }
      if (
        chartItem?.status === 'available_with_coreq' ||
        chartItem?.status === 'available_via_failed_prereq'
      ) {
        return { kind: 'coreq', label: 'مجاز با هم‌نیاز', tone: 'warn', blocked: false };
      }
      if (chartItem?.status === 'available') {
        return {
          kind: 'eligible',
          label: chartStatusByCode.criticalCodes.has(sec.code) ? 'مجاز (گلوگاه چارت)' : 'مجاز در چارت',
          tone: 'success',
          blocked: false,
        };
      }
      return { kind: 'open', label: '', tone: 'neutral', blocked: false };
    },
    [overrides.ignoredPrereqs, passedHistoryIndex, chartStatusByCode, profile]
  );

  // فیلتر هوشمند بانک دروس
  const filteredSections = useMemo(() => {
    const q = normalizeForSearch(searchQuery);
    return allSections.filter((sec) => {
      if (facultyFilter !== 'all' && sec.facultyName !== facultyFilter) return false;

      if (bucketFilter === 'smart') {
        const restr = checkStudentRestrictionMatch(sec, profile);
        const inChart = chartStatusByCode.map.has(sec.code);
        const isIgnored = overrides.ignoredPrereqs.includes(sec.code);
        if (!restr.allowed && !inChart && !isIgnored) return false;
      } else if (bucketFilter === 'specialized') {
        const restr = checkStudentRestrictionMatch(sec, profile);
        if (sec.bucket !== 'specialized' || !restr.allowed) return false;
      } else if (bucketFilter === 'general') {
        if (sec.bucket !== 'general') return false;
      } else if (bucketFilter === 'basic') {
        if (sec.bucket !== 'basic') return false;
      }

      if (onlyEligibleChart) {
        const badge = evaluateSectionBadge(sec);
        if (badge.kind !== 'eligible' && badge.kind !== 'coreq' && badge.kind !== 'overridden') {
          return false;
        }
      }

      if (q) {
        const hay = normalizeForSearch(
          `${sec.name} ${sec.codeGroup} ${sec.professor} ${sec.facultyName} ${sec.notes}`
        );
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [
    allSections,
    facultyFilter,
    bucketFilter,
    onlyEligibleChart,
    searchQuery,
    profile,
    chartStatusByCode,
    overrides.ignoredPrereqs,
    evaluateSectionBadge,
  ]);

  const handleLiveFetch = async () => {
    if (fetchingLive) return;
    setFetchingLive(true);
    try {
      if (typeof onFetchOfferingsLive === 'function') {
        const dataset = await onFetchOfferingsLive(uniId);
        if (dataset?.sections?.length) {
          saveOfferings(dataset);
          setOfferings(dataset);
          showToast(`${dataset.sections.length} گروه درسی ارائه‌شده دریافت و ذخیره شد.`);
          return;
        }
      }
      // درخواست از افزونه مرورگر در حالت اوورلی
      if (typeof window !== 'undefined') {
        window.postMessage({ action: 'SARVESTAN_FETCH_OFFERINGS_102' }, '*');
        showToast('درخواست دریافت لیست دروس ارائه‌شده (گزارش ۱۰۲) ارسال شد...');
      }
    } catch (err) {
      showToast(err?.message || 'خطا در دریافت لیست دروس ارائه‌شده');
    } finally {
      setFetchingLive(false);
    }
  };

  const handleRunAutoScheduler = () => {
    if (allSections.length === 0) {
      showToast('ابتدا لیست دروس ارائه‌شده را از بهستان دریافت کن.');
      return;
    }

    // اگر کاربر درس الزامی مشخص کرده باشد، دقیقاً همان‌ها را می‌چیند؛
    // وگرنه به‌صورت کاملاً خودکار از بین دروس مجاز چارت + دروس مجاز ارائه، بهترین برنامه‌های کامل ترم را می‌سازد!
    const reqCodes = basket.requiredCodes || [];
    let plans = [];
    let eligibleUniqueCount = 0;

    if (reqCodes.length > 0) {
      plans = generateAutoSchedules({
        allSections,
        requiredCodes: reqCodes,
        backupCodes: basket.backupCodes,
        pinnedSectionIds: basket.pinnedSectionIds,
        excludedSectionIds: basket.excludedSectionIds,
        prefs,
        overrides,
        criticalCodes: chartStatusByCode.criticalCodes,
        maxResults: 6,
      });
    } else {
      // استخراج خودکار دروس مجاز (غیر پاس‌شده، مجاز طبق C15 و بدون قفل پیش‌نیاز + دروس اختیاری صرفاً از دانشکده خود دانشجو)
      const studentFacTokens = normalizeForSearch(profile?.faculty || profile?.department || profile?.major || '')
        .replace(/دانشکده|مهندسی|علوم|گروه/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3);

      const isFromOwnFaculty = (sec) => {
        if (studentFacTokens.length === 0) return false;
        const normFac = normalizeForSearch(sec.facultyName || '');
        return studentFacTokens.some((tok) => normFac.includes(tok));
      };

      const eligibleSections = allSections.filter((sec) => {
        const badge = evaluateSectionBadge(sec);
        if (badge.kind === 'passed' || badge.blocked) return false;
        if (!prefs.includeProjectsAndInternships && isProjectOrInternshipName(sec.name)) return false;
        if (!prefs.includeLabsAndWorkshops && isLabOrWorkshopName(sec.name)) return false;
        if (!prefs.includeSports && isSportCourseName(sec.name)) return false;
        if (chartStatusByCode.map.size > 0) {
          return (
            badge.kind === 'eligible' ||
            badge.kind === 'coreq' ||
            badge.kind === 'overridden' ||
            sec.bucket === 'general' ||
            (badge.kind === 'open' && sec.bucket === 'specialized' && isFromOwnFaculty(sec))
          );
        }
        return true;
      });

      eligibleUniqueCount = new Set(eligibleSections.map((s) => s.code)).size;

      plans = generateFullAutoTermSchedules({
        eligibleSections: eligibleSections.length > 0 ? eligibleSections : allSections,
        requiredCodes: [],
        pinnedSectionIds: basket.pinnedSectionIds,
        excludedSectionIds: basket.excludedSectionIds,
        prefs,
        overrides,
        criticalCodes: chartStatusByCode.criticalCodes,
        maxResults: 6,
      });
    }

    // غنی‌سازی و رتبه‌بندی برنامه‌ها با ماتریس علایق کاربر (Recommender Matrix)
    const enrichedPlans = plans
      .map((p) => {
        const affinity = computeAffinityMatch(prefMatrix, p.sections, {
          criticalCodes: chartStatusByCode.criticalCodes,
        });
        return {
          ...p,
          affinity,
          finalRankScore: p.totalScore + affinity.scoreBonus,
        };
      })
      .sort((a, b) => b.finalRankScore - a.finalRankScore);

    setAutoPlans(enrichedPlans);
    if (enrichedPlans.length === 0) {
      showToast('ترکیب بدون تداخلی یافت نشد؛ بازه واحد یا خط قرمزها را بررسی کن.');
    } else {
      const topUnits = enrichedPlans[0]?.totalUnits || 0;
      showToast(
        eligibleUniqueCount > 0
          ? `${toFaDigits(enrichedPlans.length)} برنامه از بین ${toFaDigits(eligibleUniqueCount)} درس مجاز (تا ${toFaDigits(topUnits)} واحد) ساخته شد.`
          : `${toFaDigits(enrichedPlans.length)} برنامه پیشنهادی ساخته شد.`
      );
    }
  };

  const handlePlanFeedback = (plan, feedback) => {
    const nextMatrix = updatePreferenceMatrix(prefMatrix, plan.sections, feedback, {
      criticalCodes: chartStatusByCode.criticalCodes,
    });
    setPrefMatrix(nextMatrix);
    setAutoPlans((prev) =>
      prev
        .map((p) => {
          const affinity = computeAffinityMatch(nextMatrix, p.sections, {
            criticalCodes: chartStatusByCode.criticalCodes,
          });
          return { ...p, affinity, finalRankScore: p.totalScore + affinity.scoreBonus };
        })
        .sort((a, b) => b.finalRankScore - a.finalRankScore)
    );
    showToast(
      feedback > 0
        ? 'ماتریس علایق شما با این سبک برنامه تقویت شد 👍'
        : 'ماتریس علایق شما به‌روزرسانی شد؛ سبک‌های مشابه امتیاز کمتری می‌گیرند 👎'
    );
  };

  const handleShareFriendLink = async () => {
    if (selectedSections.length === 0) {
      showToast('ابتدا چند درس به برنامه اضافه کن.');
      return;
    }
    const { webUrl } = buildVahedaShareUrl({
      title: activeScenario?.name || 'برنامه پیشنهادی',
      sender: profile?.fullName || profile?.firstName || '',
      termId: offerings?.termId || '',
      sections: selectedSections,
    });
    try {
      if (navigator.share) {
        await navigator.share({
          title: `واحدا • ${activeScenario?.name}`,
          text: 'برنامه پیشنهادی انتخاب واحد من در سروستان (باز کن و درس‌های دلخواهت را تیک بزن):',
          url: webUrl,
        });
        return;
      }
    } catch {}
    try {
      await navigator.clipboard.writeText(webUrl);
      showToast('لینک اشتراک‌گذاری با دوست در حافظه کپی شد!');
    } catch {
      showToast('لینک ساخته شد.');
    }
  };

  const handleExportPng = async () => {
    if (selectedSections.length === 0) {
      showToast('ابتدا چند درس به برنامه اضافه کن.');
      return;
    }
    await exportVahedaScheduleImage({
      title: activeScenario?.name || 'برنامه پیشنهادی',
      sections: selectedSections,
      totalUnits,
    });
    showToast('تصویر جدول هفتگی و امتحانات ذخیره شد.');
  };

  const emergencySolutions = useMemo(() => {
    if (!panicTargetId) return null;
    return findEmergencySolutions({
      failedSectionId: panicTargetId,
      currentSections: selectedSections,
      lockedSectionIds: activeScenario?.lockedIds || [],
      fullSectionIds: activeScenario?.fullIds || [],
      allSections,
      backupCodes: basket.backupCodes,
      eligibleChartCodes: chartStatusByCode.eligibleCodes,
      prefs,
      overrides,
      criticalCodes: chartStatusByCode.criticalCodes,
    });
  }, [
    panicTargetId,
    selectedSections,
    activeScenario,
    allSections,
    basket.backupCodes,
    chartStatusByCode,
    prefs,
    overrides,
  ]);

  // مرتب‌سازی اولویت‌دار برای روز انتخاب واحد (دروس گلوگاهی و کم‌ظرفیت بالاتر)
  const prioritizedLiveSections = useMemo(() => {
    return [...selectedSections].sort((a, b) => {
      const aLocked = (activeScenario?.lockedIds || []).includes(a.id) ? 1 : 0;
      const bLocked = (activeScenario?.lockedIds || []).includes(b.id) ? 1 : 0;
      if (aLocked !== bLocked) return aLocked - bLocked;
      const aCrit = chartStatusByCode.criticalCodes.has(a.code) ? 1 : 0;
      const bCrit = chartStatusByCode.criticalCodes.has(b.code) ? 1 : 0;
      if (aCrit !== bCrit) return bCrit - aCrit;
      return (a.remaining ?? 99) - (b.remaining ?? 99);
    });
  }, [selectedSections, activeScenario, chartStatusByCode.criticalCodes]);

  if (!isOpen) return null;

  const modalContent = (
    <div
      dir="rtl"
      className="fixed inset-0 z-[110] bg-base text-base-content flex flex-col overflow-hidden"
    >
      {/* هدر مینی‌اپ واحدا */}
      <header className="shrink-0 bg-base-100 border-b border-base-500/30 px-3 sm:px-5 py-2.5 pt-[calc(env(safe-area-inset-top,0px)+10px)]">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-primary text-primary-content font-black text-sm grid place-items-center shadow-sm shrink-0">
              و
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-sm sm:text-base font-black text-base-content truncate">واحدا</h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/15 text-primary">
                  دستیار انتخاب واحد
                </span>
              </div>
              <p className="text-[10.5px] text-neutral truncate">
                محیط ایزوله • {toFaDigits(totalUnits)} از {toFaDigits(prefs.maxUnits)} واحد • امتیاز برنامه: {toFaDigits(currentScore.totalScore)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleExportPng}
              className="p-2 rounded-xl bg-base-500/15 hover:bg-base-500/30 text-base-content cursor-pointer"
              title="خروجی عکس جدول و امتحانات"
            >
              <ImageIcon className="w-4 h-4 text-primary" />
            </button>
            <button
              type="button"
              onClick={handleShareFriendLink}
              className="px-2.5 py-2 rounded-xl bg-primary/15 hover:bg-primary/25 text-primary text-xs font-bold flex items-center gap-1 cursor-pointer"
              title="اشتراک‌گذاری لینک تعاملی با دوست"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">ارسال به دوست</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-base-500/15 hover:bg-base-500/30 text-neutral hover:text-base-content cursor-pointer"
              title="بستن واحدا"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* نوار سناریوها و تب‌ها */}
        <div className="max-w-5xl mx-auto mt-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {scenarios.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setActiveScenarioId(sc.id)}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold shrink-0 cursor-pointer transition ${
                  sc.id === activeScenario?.id
                    ? 'bg-primary text-primary-content shadow-xs'
                    : 'bg-base-500/15 text-neutral hover:text-base-content'
                }`}
              >
                {sc.name} ({toFaDigits(sc.sectionIds.length)})
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                const nextId = `plan_${Date.now()}`;
                const nextName = `برنامه ${String.fromCharCode(65 + scenarios.length)}`;
                setScenarios((prev) => [
                  ...prev,
                  { id: nextId, name: nextName, sectionIds: [], lockedIds: [], fullIds: [], createdAt: Date.now() },
                ]);
                setActiveScenarioId(nextId);
              }}
              className="px-2 py-1 rounded-xl border border-dashed border-base-500/40 text-[11px] font-bold text-neutral hover:text-base-content shrink-0 cursor-pointer"
            >
              + سناریو
            </button>
          </div>

          <LayoutGroup id="vahedaMainTabs">
            <div className="sarv-seg relative grid grid-cols-4 gap-1 p-1 rounded-2xl bg-base-500/15">
              {TABS.map(({ id, label, Icon }) => {
                const isActive = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`relative px-2 py-1.5 rounded-xl text-[10.5px] sm:text-xs font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                      isActive ? 'text-primary' : 'text-neutral hover:text-base-content'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="vahedaActiveTabPill"
                        transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                        className="absolute inset-0 rounded-xl bg-base shadow-xs border border-base-500/30 z-0"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-1 truncate">
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{label}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </LayoutGroup>
        </div>
      </header>

      {/* پیام وضعیت */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[140] px-4 py-2 rounded-2xl bg-base-100 border border-primary/40 shadow-xl text-xs font-bold text-base-content">
          {toast}
        </div>
      )}

      {/* بدنه اصلی اسکرول‌شونده */}
      <main className="flex-1 overflow-y-auto p-3 sm:p-5">
        <div className="max-w-5xl mx-auto space-y-4 pb-10">
          {/* ==================== تب ۱: بانک دروس ==================== */}
          {activeTab === 'catalog' && (
            <>
              {/* نوار منبع داده و واکشی */}
              <div className="sarv-card p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="space-y-0.5">
                  <p className="text-xs font-black text-base-content">
                    لیست دروس ارائه‌شده ({toFaDigits(allSections.length)} گروه
                    {offerings?.termId ? ` • ترم ${toFaDigits(offerings.termId)}` : ''})
                  </p>
                  <p className="text-[10.5px] text-neutral">
                    {adapter?.supportsLiveFetch
                      ? 'واکشی مستقیم گزارش ۱۰۲ بهستان برای دانشگاه شما فعال است.'
                      : 'برای دانشگاه شما می‌توانید دروس را دستی یا با فایل JSON وارد کنید (آداپتور اختصاصی به‌زودی).'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {adapter?.supportsLiveFetch && (
                    <button
                      type="button"
                      disabled={fetchingLive}
                      onClick={handleLiveFetch}
                      className="px-3 py-2 rounded-xl bg-primary text-primary-content text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${fetchingLive ? 'animate-spin' : ''}`} />
                      <span>دریافت از بهستان (۱۰۲)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setAddModalOpen(true)}
                    className="px-3 py-2 rounded-xl bg-base-500/20 hover:bg-base-500/30 text-base-content text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-primary" />
                    <span>افزودن دستی / JSON</span>
                  </button>
                </div>
              </div>

              {/* فیلتر هوشمند دانشکده و جستجو */}
              <div className="sarv-card p-3.5 space-y-2.5">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {BUCKET_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setBucketFilter(f.id);
                        setVisibleLimit(60);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold shrink-0 cursor-pointer transition ${
                        bucketFilter === f.id
                          ? 'bg-primary text-primary-content'
                          : 'bg-base-500/15 text-neutral hover:text-base-content'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="relative sm:col-span-2">
                    <Search className="w-4 h-4 text-neutral absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="جستجوی نام درس، کد، استاد یا ملاحظات..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pr-9 pl-3 py-2 rounded-xl bg-base-500/15 border border-base-500/25 text-xs focus:outline-none focus:border-primary"
                    />
                  </div>
                  <select
                    value={facultyFilter}
                    onChange={(e) => setFacultyFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-base-500/15 border border-base-500/25 text-xs text-base-content"
                  >
                    <option value="all">همه دانشکده‌ها ({toFaDigits(offerings?.faculties?.length || 0)})</option>
                    {(offerings?.faculties || []).map((fac) => (
                      <option key={fac.name} value={fac.name}>
                        {toPersianCourseName(fac.name)}
                      </option>
                    ))}
                  </select>
                </div>

                <SarvSwitch
                  checked={onlyEligibleChart}
                  onChange={setOnlyEligibleChart}
                  label="فقط نمایش دروس مجاز چارت من (با فرض پاس شدن ترم جاری)"
                />
              </div>

              {/* لیست کارت‌های دروس ارائه‌شده */}
              {filteredSections.length === 0 ? (
                <div className="sarv-card p-8 text-center space-y-2">
                  <p className="text-sm font-black text-base-content">درسی با این فیلتر یافت نشد</p>
                  <p className="text-xs text-neutral">
                    اگر هنوز لیست ارائه را دریافت نکرده‌ای، دکمه «دریافت از بهستان» یا «افزودن دستی» را بزن.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredSections.slice(0, visibleLimit).map((sec) => {
                    const inScenario = (activeScenario?.sectionIds || []).includes(sec.id);
                    const isRequired = basket.requiredCodes.includes(sec.code);
                    const isBackup = basket.backupCodes.includes(sec.code);
                    const isPinned = basket.pinnedSectionIds.includes(sec.id);
                    const isExcluded = basket.excludedSectionIds.includes(sec.id);
                    const badge = evaluateSectionBadge(sec);

                    return (
                      <div
                        key={sec.id}
                        className={`sarv-card p-3.5 border transition space-y-2 ${
                          inScenario
                            ? 'border-primary bg-primary/5'
                            : isExcluded
                            ? 'opacity-55 border-danger/30'
                            : 'border-base-500/25'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs sm:text-sm font-black text-base-content">
                                {toPersianCourseName(sec.name)}
                              </span>
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-base-500/20">
                                {toFaDigits(sec.codeGroup)}
                              </span>
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-base-500/15 text-neutral">
                                {toFaDigits(sec.units)} واحد
                              </span>
                              {sec._isPatched && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-info-soft text-info">
                                  اصلاح دستی
                                </span>
                              )}
                              {badge.label && (
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                                    badge.tone === 'success'
                                      ? 'bg-success-soft text-success'
                                      : badge.tone === 'danger'
                                      ? 'bg-danger/15 text-danger'
                                      : badge.tone === 'warn'
                                      ? 'bg-warn-soft text-warn'
                                      : badge.tone === 'info'
                                      ? 'bg-info-soft text-info'
                                      : 'bg-base-500/15 text-neutral'
                                  }`}
                                >
                                  {badge.label}
                                </span>
                              )}
                            </div>

                            <p className="text-[11px] text-neutral">
                              استاد: <strong className="text-base-content">{toPersianCourseName(sec.professor)}</strong> •{' '}
                              {toPersianCourseName(sec.facultyName)} • ظرفیت: {toFaDigits(sec.enrolled)}/{toFaDigits(sec.capacity)} ({sec.gender})
                            </p>

                            {sec.slots.length > 0 && (
                              <p className="text-[11px] text-base-content/90">
                                کلاس:{' '}
                                {sec.slots
                                  .map(
                                    (sl) =>
                                      `${DAY_LABELS_FA[sl.day]} ${toFaDigits(`${minutesToTime(sl.startMin)}-${minutesToTime(sl.endMin)}`)}${
                                        sl.parity === 'even' ? ' (زوج)' : sl.parity === 'odd' ? ' (فرد)' : ''
                                      }${sl.room ? ` [${toFaDigits(sl.room)}]` : ''}`
                                  )
                                  .join(' ، ')}
                              </p>
                            )}

                            {sec.exam?.date && (
                              <p className="text-[11px] text-neutral">
                                امتحان:{' '}
                                <span className="font-mono text-primary font-bold" dir="ltr">
                                  {toFaDigits(sec.exam.date)}
                                </span>
                                {sec.exam.startMin !== null &&
                                  ` (${toFaDigits(`${minutesToTime(sec.exam.startMin)}-${minutesToTime(sec.exam.endMin)}`)})`}
                              </p>
                            )}

                            {/* نمایش ملاحظات، محدودیت اخذ و ورودی */}
                            {(sec.notes || sec.entryRestriction || sec.restrictions?.raw) && (
                              <div className="p-2 rounded-xl bg-base-500/10 text-[10.5px] text-neutral space-y-0.5">
                                {sec.notes && (
                                  <p className="flex items-start gap-1 text-base-content/85">
                                    <Info className="w-3 h-3 text-primary shrink-0 mt-0.5" />
                                    <span>ملاحظات: {sec.notes}</span>
                                  </p>
                                )}
                                {sec.entryRestriction && <p>ورودی: {sec.entryRestriction}</p>}
                                {sec.restrictions?.raw && (
                                  <p className="opacity-80">محدودیت اخذ: {sec.restrictions.raw}</p>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* اکشن‌های کارت درس */}
                        <div className="flex items-center justify-between gap-1.5 flex-wrap pt-1 border-t border-base-500/15">
                          <div className="flex items-center gap-1 flex-wrap">
                            <button
                              type="button"
                              onClick={() => toggleSectionInScenario(sec)}
                              className={`px-3 py-1.5 rounded-xl text-[11px] font-black cursor-pointer transition ${
                                inScenario
                                  ? 'bg-danger/15 text-danger'
                                  : 'bg-primary text-primary-content'
                              }`}
                            >
                              {inScenario ? 'حذف از برنامه' : '+ انتخاب در برنامه'}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setBasket((b) => ({
                                  ...b,
                                  requiredCodes: isRequired
                                    ? b.requiredCodes.filter((c) => c !== sec.code)
                                    : [...b.requiredCodes, sec.code],
                                  backupCodes: b.backupCodes.filter((c) => c !== sec.code),
                                }))
                              }
                              className={`px-2.5 py-1.5 rounded-xl text-[10.5px] font-bold cursor-pointer ${
                                isRequired
                                  ? 'bg-success text-white'
                                  : 'bg-base-500/15 text-neutral hover:text-base-content'
                              }`}
                            >
                              {isRequired ? 'الزامی ✓' : 'الزامی چینش'}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setBasket((b) => ({
                                  ...b,
                                  backupCodes: isBackup
                                    ? b.backupCodes.filter((c) => c !== sec.code)
                                    : [...b.backupCodes, sec.code],
                                  requiredCodes: b.requiredCodes.filter((c) => c !== sec.code),
                                }))
                              }
                              className={`px-2.5 py-1.5 rounded-xl text-[10.5px] font-bold cursor-pointer ${
                                isBackup
                                  ? 'bg-warn text-black'
                                  : 'bg-base-500/15 text-neutral hover:text-base-content'
                              }`}
                            >
                              {isBackup ? 'ذخیره ✓' : 'درس ذخیره'}
                            </button>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setBasket((b) => ({
                                  ...b,
                                  pinnedSectionIds: isPinned
                                    ? b.pinnedSectionIds.filter((id) => id !== sec.id)
                                    : [...b.pinnedSectionIds, sec.id],
                                }))
                              }
                              className={`p-1.5 rounded-lg cursor-pointer ${
                                isPinned ? 'bg-primary/20 text-primary' : 'bg-base-500/15 text-neutral'
                              }`}
                              title="پین کردن این استاد/گروه در چینش خودکار"
                            >
                              <Pin className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setBasket((b) => ({
                                  ...b,
                                  excludedSectionIds: isExcluded
                                    ? b.excludedSectionIds.filter((id) => id !== sec.id)
                                    : [...b.excludedSectionIds, sec.id],
                                }))
                              }
                              className={`p-1.5 rounded-lg cursor-pointer ${
                                isExcluded ? 'bg-danger/20 text-danger' : 'bg-base-500/15 text-neutral'
                              }`}
                              title="خط قرمز (حذف این گروه از پیشنهادها)"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingSection(sec)}
                              className="px-2 py-1.5 rounded-lg bg-base-500/15 hover:bg-base-500/30 text-[10.5px] font-bold text-base-content flex items-center gap-1 cursor-pointer"
                              title="اصلاح دستی ساعت یا نادیده گرفتن خطای پیش‌نیاز"
                            >
                              <Wrench className="w-3 h-3 text-primary" />
                              <span>اصلاح دستی</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {filteredSections.length > visibleLimit && (
                    <button
                      type="button"
                      onClick={() => setVisibleLimit((v) => v + 60)}
                      className="w-full py-2.5 rounded-2xl bg-base-500/15 hover:bg-base-500/25 text-xs font-bold text-base-content cursor-pointer"
                    >
                      نمایش موارد بیشتر ({filteredSections.length - visibleLimit} گروه باقی‌مانده)
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {/* ==================== تب ۲: چینش هوشمند و پرسشنامه ۵ سواله ==================== */}
          {activeTab === 'auto' && (
            <div className="space-y-4">
              {/* پرسشنامه اختیاری ۵ سواله ترجیحات */}
              <div className="sarv-card p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-primary" />
                    <h3 className="text-xs sm:text-sm font-black text-base-content">
                      پرسشنامه ۵ سواله ترجیحات انتخاب واحد (اختیاری)
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuizExpanded((v) => !v)}
                    className="text-xs font-bold text-primary cursor-pointer"
                  >
                    {quizExpanded ? 'جمع کردن' : 'ویرایش ترجیحات'}
                  </button>
                </div>

                {quizExpanded && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-neutral block">
                        ۱. ساعت طلایی کلاس‌ها
                      </label>
                      <select
                        value={prefs.timePreference}
                        onChange={(e) =>
                          setPrefs((p) => ({ ...p, timePreference: e.target.value, quizCompleted: true }))
                        }
                        className="w-full p-2 rounded-xl bg-base-500/15 text-xs"
                      >
                        <option value="any">فرقی ندارد</option>
                        <option value="morning">صبح‌خیز (ترجیحاً قبل از ساعت ۱۳)</option>
                        <option value="midday">میان‌روز (۹:۳۰ تا ۱۶:۳۰، بدون کلاس ۸ صبح)</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-neutral block">
                        ۲. تراکم روزهای هفته
                      </label>
                      <select
                        value={prefs.dayCompactness}
                        onChange={(e) =>
                          setPrefs((p) => ({ ...p, dayCompactness: e.target.value, quizCompleted: true }))
                        }
                        className="w-full p-2 rounded-xl bg-base-500/15 text-xs"
                      >
                        <option value="compact">فشرده (روزهای کمتر و روزهای آزاد بیشتر)</option>
                        <option value="balanced">متعادل</option>
                        <option value="spread">پخش و سبک در کل هفته</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-neutral block">
                        ۳. فاصله بین کلاس‌ها (Gap)
                      </label>
                      <select
                        value={prefs.gapPreference}
                        onChange={(e) =>
                          setPrefs((p) => ({ ...p, gapPreference: e.target.value, quizCompleted: true }))
                        }
                        className="w-full p-2 rounded-xl bg-base-500/15 text-xs"
                      >
                        <option value="no_gap">پشت‌سرهم بدون معطلی</option>
                        <option value="short_break">با زمان تنفس/ناهار (۳۰ تا ۹۰ دقیقه)</option>
                        <option value="any">فرقی ندارد</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-neutral block">
                        ۴. روز آزاد دلخواه
                      </label>
                      <select
                        value={prefs.preferredFreeDay}
                        onChange={(e) =>
                          setPrefs((p) => ({ ...p, preferredFreeDay: e.target.value, quizCompleted: true }))
                        }
                        className="w-full p-2 rounded-xl bg-base-500/15 text-xs"
                      >
                        <option value="none">بدون ترجیح خاص</option>
                        {DAY_KEYS.map((d) => (
                          <option key={d} value={d}>
                            {DAY_LABELS_FA[d]} خالی باشد
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-neutral block">
                        ۵. حساسیت به فاصله بین امتحانات
                      </label>
                      <select
                        value={prefs.examSpacing}
                        onChange={(e) =>
                          setPrefs((p) => ({ ...p, examSpacing: e.target.value, quizCompleted: true }))
                        }
                        className="w-full p-2 rounded-xl bg-base-500/15 text-xs"
                      >
                        <option value="at_least_1_day">حداقل ۱ روز فاصله بین امتحانات</option>
                        <option value="at_least_2_days">حداقل ۲ روز فاصله بین امتحانات</option>
                        <option value="no_overlap">فقط هم‌زمان نباشند</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-neutral block">
                        سقف واحد مجاز (پیشنهاد از معدل: {toFaDigits(suggestMaxUnitsFromTranscripts(transcripts))})
                      </label>
                      <input
                        type="number"
                        min="6"
                        max="26"
                        value={prefs.maxUnits}
                        onChange={(e) =>
                          setPrefs((p) => ({ ...p, maxUnits: Number(e.target.value) || 20 }))
                        }
                        className="w-full p-2 rounded-xl bg-base-500/15 text-xs font-mono"
                        dir="ltr"
                      />
                    </div>

                    <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                      <SarvSwitch
                        checked={prefs.includeProjectsAndInternships}
                        onChange={(val) =>
                          setPrefs((p) => ({ ...p, includeProjectsAndInternships: val }))
                        }
                        label="کارآموزی و پروژه"
                        sublabel="پروژه، کارآموزی و سمینار"
                      />
                      <SarvSwitch
                        checked={prefs.includeLabsAndWorkshops}
                        onChange={(val) =>
                          setPrefs((p) => ({ ...p, includeLabsAndWorkshops: val }))
                        }
                        label="آزمایشگاه و کارگاه"
                        sublabel="دروس عملی و آزمایشگاهی"
                      />
                      <SarvSwitch
                        checked={prefs.includeSports}
                        onChange={(val) =>
                          setPrefs((p) => ({ ...p, includeSports: val }))
                        }
                        label="ورزش و تربیت بدنی"
                        sublabel="تربیت بدنی ۱ و ورزش"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* ماتریس علایق زنده (Recommender Matrix) */}
              <div className="sarv-card p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-black text-base-content">
                      ماتریس علایق شما (سیستم توصیه‌گر)
                    </h4>
                    <p className="text-[10px] text-neutral">
                      با هر بار زدن 👍 یا 👎 روی برنامه‌ها، وزن ویژگی‌های دلخواهت یاد گرفته می‌شود ({toFaDigits(prefMatrix?.feedbackCount || 0)} بازخورد)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPrefMatrix(buildInitialMatrixFromPrefs(prefs));
                      showToast('ماتریس علایق به تنظیمات پرسشنامه بازنشانی شد.');
                    }}
                    className="px-2 py-1 rounded-lg bg-base-500/15 hover:bg-base-500/25 text-[10.5px] font-bold text-neutral flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>بازنشانی</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {FEATURE_KEYS.slice(0, 4).map(({ key, label }) => {
                    const w = Number(prefMatrix?.weights?.[key]) || 0;
                    const pct = Math.round(((w + 1) / 2) * 100);
                    return (
                      <div key={key} className="p-2 rounded-xl bg-base-500/10 space-y-1">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="font-bold text-base-content truncate">{label}</span>
                          <span className="font-mono text-primary font-black">{toFaDigits(pct)}٪</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-base-500/25 overflow-hidden">
                          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* اجرای چینش خودکار */}
              <div className="sarv-card p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h4 className="text-xs font-black text-base-content">
                      {basket.requiredCodes.length > 0
                        ? `چینش بر اساس ${toFaDigits(basket.requiredCodes.length)} درس الزامی`
                        : 'چینش کاملاً خودکار کل ترم از روی چارت شما'}
                    </h4>
                    <p className="text-[10.5px] text-neutral">
                      دروس ذخیره: {toFaDigits(basket.backupCodes.length)} • پین‌شده: {toFaDigits(basket.pinnedSectionIds.length)} • خط قرمز:{' '}
                      {toFaDigits(basket.excludedSectionIds.length)}
                    </p>
                  </div>
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    onClick={handleRunAutoScheduler}
                    className="px-4 py-2 rounded-xl bg-primary text-primary-content text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>تولید بهترین برنامه‌ها</span>
                  </motion.button>
                </div>

                {autoPlans.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    {autoPlans.map((plan, idx) => (
                      <motion.div
                        key={idx}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.18, delay: idx * 0.04 }}
                        className="p-3.5 rounded-2xl bg-base-500/10 border border-base-500/25 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-black text-base-content">
                            پیشنهاد #{toFaDigits(idx + 1)} ({toFaDigits(plan.totalUnits)} واحد)
                          </span>
                          <div className="flex items-center gap-1">
                            {plan.affinity?.matchPercent && (
                              <span className="text-[10.5px] font-black px-2 py-0.5 rounded-full bg-success-soft text-success">
                                {toFaDigits(plan.affinity.matchPercent)}٪ تطابق
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handlePlanFeedback(plan, 1)}
                              className="p-1 rounded-lg bg-base-500/15 hover:bg-success-soft hover:text-success cursor-pointer transition"
                              title="پسندیدم (تقویت این سبک در ماتریس علایق)"
                            >
                              <ThumbsUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePlanFeedback(plan, -1)}
                              className="p-1 rounded-lg bg-base-500/15 hover:bg-danger/15 hover:text-danger cursor-pointer transition"
                              title="نپسندیدم (کاهش وزن این سبک در ماتریس علایق)"
                            >
                              <ThumbsDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {plan.affinity?.topReasons?.length > 0 && (
                          <div className="flex items-center gap-1 flex-wrap">
                            {plan.affinity.topReasons.map((r) => (
                              <span key={r} className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-md bg-primary/10 text-primary">
                                ✓ {r}
                              </span>
                            ))}
                          </div>
                        )}
                        <p className="text-[10.5px] text-neutral">
                          روزهای آزاد: {plan.freeDays.map((d) => DAY_LABELS_FA[d]).join('، ') || 'ندارد'} • گپ کل:{' '}
                          {toFaDigits(plan.totalGapMinutes)} دقیقه
                        </p>
                        <div className="space-y-1 text-[11px]">
                          {plan.sections.map((s) => (
                            <div key={s.id} className="flex items-center justify-between gap-2">
                              <span className="truncate font-bold text-base-content">
                                {toPersianCourseName(s.name)}
                              </span>
                              <span className="text-[10px] font-mono text-neutral shrink-0">
                                {toFaDigits(s.codeGroup)} ({toPersianCourseName(s.professor).split(' ')[0]})
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              updateActiveScenario((sc) => ({
                                ...sc,
                                sectionIds: plan.sections.map((s) => s.id),
                                lockedIds: [],
                              }));
                              setActiveTab('timetable');
                              showToast(`پیشنهاد #${toFaDigits(idx + 1)} روی ${activeScenario.name} اعمال شد.`);
                            }}
                            className="py-1.5 rounded-xl bg-primary text-primary-content text-[11px] font-bold cursor-pointer"
                          >
                            اعمال روی برنامه فعلی
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const newId = `plan_${Date.now()}_${idx}`;
                              setScenarios((prev) => [
                                ...prev,
                                {
                                  id: newId,
                                  name: `پیشنهاد #${toFaDigits(idx + 1)}`,
                                  sectionIds: plan.sections.map((s) => s.id),
                                  lockedIds: [],
                                  fullIds: [],
                                  createdAt: Date.now(),
                                },
                              ]);
                              setActiveScenarioId(newId);
                              setActiveTab('timetable');
                            }}
                            className="py-1.5 rounded-xl bg-base-500/20 text-base-content text-[11px] font-bold cursor-pointer"
                          >
                            ذخیره سناریو جدید
                          </button>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== تب ۳: جدول هفتگی و امتحانات ==================== */}
          {activeTab === 'timetable' && (
            <VahedaTimetable
              sections={selectedSections}
              conflictReport={conflictReport}
              onEditSection={(sec) => setEditingSection(sec)}
              onIgnoreConflictPair={(pairKey) => {
                setOverrides((prev) => ({
                  ...prev,
                  ignoredConflictPairs: [...new Set([...prev.ignoredConflictPairs, pairKey])],
                }));
                showToast('این تداخل به‌صورت دستی نادیده گرفته شد.');
              }}
              onRemoveSection={(sec) => toggleSectionInScenario(sec)}
            />
          )}

          {/* ==================== تب ۴: حالت اجرای زنده و اضطرار (Panic Mode) ==================== */}
          {activeTab === 'live' && (
            <div className="space-y-4">
              <div className="sarv-card p-3.5 border border-primary/30 bg-primary/5 flex items-start gap-2.5">
                <Zap className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="font-black text-base-content">
                    حالت اجرای زنده و اضطرار روز انتخاب واحد
                  </p>
                  <p className="text-[11px] text-neutral leading-relaxed">
                    کدها به ترتیب اولویت (دروس گلوگاهی و کم‌ظرفیت بالاتر) مرتب شده‌اند. هر درسی را در بهستان ثبت کردی{' '}
                    <strong>«ثبت شد (قفل)»</strong> بزن؛ اگر گروهی پر شد، دکمه قرمز <strong>«پر شد!»</strong> را بزن تا
                    واحدا بدون دست زدن به دروس قفل‌شده، فوری بهترین جایگزین یا بازچینی را پیشنهاد دهد.
                  </p>
                </div>
              </div>

              {prioritizedLiveSections.length === 0 ? (
                <div className="sarv-card p-8 text-center text-xs text-neutral">
                  ابتدا دروس برنامه را از تب «بانک دروس» یا «چینش هوشمند» انتخاب کن.
                </div>
              ) : (
                <div className="space-y-2">
                  {prioritizedLiveSections.map((sec, idx) => {
                    const isLocked = (activeScenario?.lockedIds || []).includes(sec.id);
                    return (
                      <div
                        key={sec.id}
                        className={`sarv-card p-3.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                          isLocked ? 'border-success/50 bg-success-soft/40' : 'border-base-500/30'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="w-5 h-5 rounded-full bg-base-500/20 text-[10px] font-black grid place-items-center">
                              {toFaDigits(idx + 1)}
                            </span>
                            <span className="text-xs sm:text-sm font-black text-base-content">
                              {toPersianCourseName(sec.name)}
                            </span>
                            <span className="text-xs font-mono font-black px-2 py-0.5 rounded-lg bg-primary/15 text-primary" dir="ltr">
                              {toFaDigits(sec.codeGroup)}
                            </span>
                            {isLocked && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-success text-white">
                                ثبت‌شده (قفل)
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-neutral">
                            {toPersianCourseName(sec.professor)} • {toFaDigits(sec.units)} واحد • باقی‌مانده: {toFaDigits(sec.remaining)} نفر
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(sec.codeGroup);
                                setCopiedId(sec.id);
                                setTimeout(() => setCopiedId(''), 1500);
                              } catch {}
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-base-500/20 hover:bg-base-500/35 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            {copiedId === sec.id ? (
                              <Check className="w-3.5 h-3.5 text-success" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 text-primary" />
                            )}
                            <span>{copiedId === sec.id ? 'کپی شد' : 'کپی کد'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              updateActiveScenario((sc) => ({
                                ...sc,
                                lockedIds: isLocked
                                  ? (sc.lockedIds || []).filter((id) => id !== sec.id)
                                  : [...(sc.lockedIds || []), sec.id],
                              }))
                            }
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer ${
                              isLocked
                                ? 'bg-success text-white'
                                : 'bg-base-500/20 text-base-content'
                            }`}
                          >
                            {isLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                            <span>{isLocked ? 'ثبت شد' : 'ثبت شد؟'}</span>
                          </button>

                          {!isLocked && (
                            <button
                              type="button"
                              onClick={() => setPanicTargetId(sec.id)}
                              className="px-3 py-1.5 rounded-xl bg-danger text-white text-xs font-black flex items-center gap-1 cursor-pointer hover:brightness-110"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>پر شد!</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* پنل راه‌حل‌های اضطراری ۳ سطحی */}
              {panicTargetId && emergencySolutions && (
                <div className="sarv-card p-4 border-2 border-danger/50 bg-danger/5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-black text-danger flex items-center gap-1.5">
                      <Zap className="w-4 h-4" />
                      <span>راه‌حل‌های اضطراری برای: {sectionsById.get(panicTargetId)?.name}</span>
                    </h4>
                    <button
                      type="button"
                      onClick={() => setPanicTargetId(null)}
                      className="p-1 rounded-lg text-neutral cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* سطح ۱: تعویض بی‌دردسر */}
                  {emergencySolutions.zeroRipple.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-black text-success">
                        سطح ۱: تعویض فوری گروه (بدون هیچ تداخل یا تغییری در بقیه برنامه)
                      </p>
                      {emergencySolutions.zeroRipple.map((sol, i) => (
                        <div
                          key={i}
                          className="p-2.5 rounded-xl bg-base border border-success/30 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-base-content">
                              گروه {sol.replacement.group} ({sol.replacement.codeGroup}) — {sol.replacement.professor}
                            </p>
                            <p className="text-[10.5px] text-neutral">
                              امتیاز برنامه جدید: {sol.totalScore} • باقی‌مانده: {sol.replacement.remaining}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              updateActiveScenario((sc) => ({
                                ...sc,
                                sectionIds: sol.nextSections.map((s) => s.id),
                                fullIds: [...new Set([...(sc.fullIds || []), panicTargetId])],
                              }));
                              setPanicTargetId(null);
                              showToast(`بلافاصله به گروه ${sol.replacement.group} جایگزین شد.`);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-success text-white font-black text-[11px] shrink-0 cursor-pointer"
                          >
                            اعمال فوری
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* سطح ۲: بازچینی حداقل‌تغییر */}
                  {emergencySolutions.minimalRipple.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-black text-warn">
                        سطح ۲: بازچینی با فقط ۱ جابه‌جایی (بدون دست زدن به دروس ثبت‌شده)
                      </p>
                      {emergencySolutions.minimalRipple.map((sol, i) => (
                        <div
                          key={i}
                          className="p-2.5 rounded-xl bg-base border border-warn/35 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <p className="font-bold text-base-content">
                              این درس ← گروه {sol.replacement.group} ({sol.replacement.professor})
                            </p>
                            <p className="text-[10.5px] text-warn font-bold">
                              + جابه‌جایی {sol.movedCourse.from.name} از گروه {sol.movedCourse.from.group} به{' '}
                              {sol.movedCourse.to.group}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              updateActiveScenario((sc) => ({
                                ...sc,
                                sectionIds: sol.nextSections.map((s) => s.id),
                                fullIds: [...new Set([...(sc.fullIds || []), panicTargetId])],
                              }));
                              setPanicTargetId(null);
                              showToast('بازچینی اضطراری اعمال شد.');
                            }}
                            className="px-3 py-1.5 rounded-xl bg-warn text-black font-black text-[11px] shrink-0 cursor-pointer"
                          >
                            اعمال بازچینی
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* سطح ۳: جایگزینی با درس ذخیره یا درس مجاز چارت */}
                  {emergencySolutions.backupSwaps.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-black text-primary">
                        سطح ۳: جایگزینی با درس ذخیره یا درس مجاز چارت (بی‌تداخل)
                      </p>
                      {emergencySolutions.backupSwaps.map((sol, i) => (
                        <div
                          key={i}
                          className="p-2.5 rounded-xl bg-base border border-primary/30 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-base-content">
                              {sol.replacement.name} ({sol.replacement.codeGroup}) • {sol.replacement.units} واحد
                            </p>
                            <p className="text-[10.5px] text-neutral">
                              {sol.isExplicitBackup ? 'از لیست دروس ذخیره شما' : 'پیشنهاد مجاز از چارت'} •{' '}
                              {sol.replacement.professor}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              updateActiveScenario((sc) => ({
                                ...sc,
                                sectionIds: sol.nextSections.map((s) => s.id),
                                fullIds: [...new Set([...(sc.fullIds || []), panicTargetId])],
                              }));
                              setPanicTargetId(null);
                              showToast(`با درس «${sol.replacement.name}» جایگزین شد.`);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-primary text-primary-content font-black text-[11px] shrink-0 cursor-pointer"
                          >
                            جایگزین کن
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {emergencySolutions.zeroRipple.length === 0 &&
                    emergencySolutions.minimalRipple.length === 0 &&
                    emergencySolutions.backupSwaps.length === 0 && (
                      <p className="text-xs text-neutral">
                        جایگزین بی‌تداخلی یافت نشد؛ می‌توانی این درس را موقتاً حذف کنی یا از تب «بانک دروس» درس دیگری برداری.
                      </p>
                    )}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* مودال‌های داخلی واحدا */}
      {editingSection && (
        <ManualOverrideModal
          section={editingSection}
          isPrereqIgnored={overrides.ignoredPrereqs.includes(editingSection.code)}
          hasPatch={Boolean(overrides.sectionPatches[editingSection.id])}
          onSavePatch={(secId, patch) => {
            setOverrides((prev) => ({
              ...prev,
              sectionPatches: { ...prev.sectionPatches, [secId]: patch },
            }));
            showToast('اصلاح دستی ذخیره شد.');
          }}
          onResetPatch={(secId) => {
            setOverrides((prev) => {
              const next = { ...prev.sectionPatches };
              delete next[secId];
              return { ...prev, sectionPatches: next };
            });
            showToast('به مقدار اصلی بهستان بازنشانی شد.');
          }}
          onToggleIgnorePrereq={(code) => {
            setOverrides((prev) => ({
              ...prev,
              ignoredPrereqs: prev.ignoredPrereqs.includes(code)
                ? prev.ignoredPrereqs.filter((c) => c !== code)
                : [...prev.ignoredPrereqs, code],
            }));
          }}
          onClose={() => setEditingSection(null)}
        />
      )}

      {addModalOpen && (
        <AddManualCourseModal
          onAddSection={(sec) => {
            setOverrides((prev) => ({
              ...prev,
              manualSections: [sec, ...(prev.manualSections || []).filter((x) => x.id !== sec.id)],
            }));
            showToast(`درس «${sec.name}» به لیست ارائه اضافه شد.`);
          }}
          onImportJson={(sectionsList) => {
            const dataset = {
              termId: '',
              universityId: uniId,
              sourceReport: 'json_import',
              fetchedAt: Date.now(),
              faculties: [...new Set(sectionsList.map((s) => s.facultyName).filter(Boolean))].map((name) => ({
                code: '',
                name,
              })),
              sections: sectionsList,
            };
            saveOfferings(dataset);
            setOfferings(dataset);
            showToast(`${sectionsList.length} گروه درسی از فایل JSON وارد شد.`);
          }}
          onClose={() => setAddModalOpen(false)}
        />
      )}

      {sharedImportPayload && (
        <FriendShareImportModal
          sharedPayload={sharedImportPayload}
          getCourseStatusForReceiver={(sec) => {
            const b = evaluateSectionBadge(sec);
            if (b.kind === 'passed') return { badge: 'قبلاً پاس کرده‌ای', tone: 'warn' };
            if (b.kind === 'prereq_locked') return { badge: 'پیش‌نیاز پاس نشده', tone: 'danger' };
            const conflicts = detectScheduleConflicts([...selectedSections, sec], overrides);
            if (conflicts.hasHardConflict) return { badge: 'تداخل با برنامه فعلی تو', tone: 'warn' };
            return { badge: 'قابل اضافه کردن بدون تداخل', tone: 'success' };
          }}
          onImportSections={(chosenSections, mode) => {
            // ذخیره دروس اشتراک‌گذاری‌شده در لیست دستی در صورت نبود در لیست ارائه فعلی
            setOverrides((prev) => {
              const existingIds = new Set(allSections.map((s) => s.id));
              const missing = chosenSections.filter((s) => !existingIds.has(s.id));
              return missing.length > 0
                ? { ...prev, manualSections: [...missing, ...(prev.manualSections || [])] }
                : prev;
            });

            if (mode === 'new_scenario') {
              const newId = `friend_${Date.now()}`;
              setScenarios((prev) => [
                ...prev,
                {
                  id: newId,
                  name: sharedImportPayload.title || 'برنامه دوست',
                  sectionIds: chosenSections.map((s) => s.id),
                  lockedIds: [],
                  fullIds: [],
                  createdAt: Date.now(),
                },
              ]);
              setActiveScenarioId(newId);
            } else {
              updateActiveScenario((sc) => {
                const chosenCodes = new Set(chosenSections.map((s) => s.code));
                const kept = sc.sectionIds.filter((id) => !chosenCodes.has(sectionsById.get(id)?.code));
                return {
                  ...sc,
                  sectionIds: [...kept, ...chosenSections.map((s) => s.id)],
                };
              });
            }
            setActiveTab('timetable');
            showToast(`${chosenSections.length} درس از برنامه دوست وارد شد.`);
          }}
          onClose={() => setSharedImportPayload(null)}
        />
      )}
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}
