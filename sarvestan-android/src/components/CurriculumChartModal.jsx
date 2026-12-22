import { useState, useMemo, useEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import {
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Lock,
  Sparkles,
  Search,
  Share2,
  Download,
  Upload,
  Copy,
  Check,
  X,
  ChevronDown,
  Info,
  Layers,
  GraduationCap,
  Network,
  RefreshCw,
  AlertTriangle,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  FileJson,
  ListChecks,
  Trash2,
  MoreVertical,
} from 'lucide-react';
import { toFaDigits, toPersianCourseName } from '../utils/faDigits';
import { useTheme } from '../context/ThemeContext';
import CurriculumGraphView from './CurriculumGraphView';
import {
  buildCurriculumState,
  setManualCourseEquivalence,
  removeManualCourseEquivalence,
  setCourseStatusOverride,
  clearCourseStatusOverride,
  addCustomCurriculumCourse,
  removeCustomCurriculumCourse,
  togglePinnedElective,
  setCourseCategoryOverride,
  resetAllCurriculumOverrides,
} from '../services/curriculumEngine';
import { openLoginModal } from '../services/loginFlow';
import {
  ELIGIBILITY_STATUS,
  FALLBACK_MODES,
  REQUIREMENT_MODE,
} from '../services/curriculum/index.js';
import { extractRequiredFacultyCodes } from '../services/adapter/behestan2CurriculumAdapter.js';
import { getSnapshot, subscribeStore, getStaleOrMissingFaculties107 } from '../services/behestan/store.js';
import {
  fetchReport107ByFaculty,
  fetchViewReport,
  UNIVERSITY_CURRICULUM_REPORTS,
} from '../services/behestan/client.js';
import { getSelectedUniversity, isSessionAlive } from '../services/behestan/session.js';
const EXTENSION_BRIDGE_LOADERS = import.meta.glob('../services/extensionBridge.js');
import {
  exportAnonymousCurriculumTemplate,
  importAnonymousCurriculumTemplate,
} from '../services/dataTransfer.js';
import {
  renderCurriculumPoster,
  shareCanvas,
  canvasToDataUrl,
  saveCanvasImage,
  copyCanvasToClipboard,
} from '../services/shareImages';

const STATUS_BADGE_MAP = {
  [ELIGIBILITY_STATUS.PASSED]: { label: 'پاس‌شده', cls: 'bg-success-soft text-success' },
  [ELIGIBILITY_STATUS.ENROLLED]: { label: 'در حال اخذ', cls: 'bg-accent-soft text-accent' },
  [ELIGIBILITY_STATUS.AVAILABLE]: { label: 'قابل اخذ قطعی', cls: 'bg-primary-soft text-primary' },
  [ELIGIBILITY_STATUS.AVAILABLE_WITH_COREQ]: { label: 'قابل اخذ با هم‌نیاز', cls: 'bg-base-500/30 text-base-content' },
  [ELIGIBILITY_STATUS.AVAILABLE_VIA_FAILED_PREREQ]: { label: 'مجاز با شرط ردی', cls: 'bg-base-500/30 text-warn' },
  [ELIGIBILITY_STATUS.CONFLICTED]: { label: 'تداخل متضاد', cls: 'bg-base-500/30 text-danger' },
  [ELIGIBILITY_STATUS.LOCKED]: { label: 'قفل‌شده', cls: 'bg-base-500/25 text-neutral' },
};

const UNIVERSITY_REPORT_LABELS = {
  kntu: { chartCode: '۲۸۴', rulesCode: '۱۰۷', refreshLabel: 'به‌روزرسانی ۱۰۷', rulesName: 'گزارش ۱۰۷' },
  aut: { chartCode: '۲۸۴', rulesCode: '۱۰۷', refreshLabel: 'به‌روزرسانی ۱۰۷', rulesName: 'گزارش ۱۰۷' },
  iut: { chartCode: '۲۸۴', rulesCode: '۱۰۷', refreshLabel: 'به‌روزرسانی ۱۰۷', rulesName: 'گزارش ۱۰۷' },
  shahed: { chartCode: '۲۸۴', rulesCode: '۱۰۷', refreshLabel: 'به‌روزرسانی ۱۰۷', rulesName: 'گزارش ۱۰۷' },
  sbu: { chartCode: '۲۷۲', rulesCode: '۲۷۱', refreshLabel: 'به‌روزرسانی ۲۷۲ و ۲۷۱', rulesName: 'گزارش ۲۷۱' },
  ut: { chartCode: '۱۲۷۲', rulesCode: '۱۲۲۵', refreshLabel: 'به‌روزرسانی ۱۲۷۲ و ۱۲۲۵', rulesName: 'گزارش ۱۲۲۵' },
  iust: { chartCode: '۲۷۲', rulesCode: '۱۲۲۵', refreshLabel: 'به‌روزرسانی ۲۷۲ و ۱۲۲۵', rulesName: 'گزارش ۱۲۲۵', golestan1Only: true },
};

function DataSourcePill({ fallbackMode, isAnonymousTemplate, fetchedFaculties, uniMeta, hasPrereqForm }) {
  if (isAnonymousTemplate) {
    return (
      <span className="text-[9.5px] font-black px-2 py-0.5 rounded-lg bg-accent-soft text-accent border border-accent/30 shrink-0">
        قالب بی‌نام چارت
      </span>
    );
  }
  if (fallbackMode === FALLBACK_MODES.FULL_DYNAMIC) {
    return (
      <span className="text-[9.5px] font-black px-2 py-0.5 rounded-lg bg-success-soft text-success border border-success/30 shrink-0">
        {hasPrereqForm || uniMeta.golestan1Only
          ? `زنده ${uniMeta.chartCode} + ${uniMeta.rulesCode}`
          : `زنده ${uniMeta.chartCode} + ${uniMeta.rulesCode} (${toFaDigits((fetchedFaculties || []).length)} دانشکده)`}
      </span>
    );
  }
  if (fallbackMode === FALLBACK_MODES.QR_SNAPSHOT) {
    return (
      <span className="text-[9.5px] font-black px-2 py-0.5 rounded-lg bg-primary-soft text-primary border border-primary/30 shrink-0">
        اسنپ‌شات قوانین (QR)
      </span>
    );
  }
  if (fallbackMode === FALLBACK_MODES.REPORT_284_ONLY) {
    return (
      <span className="text-[9.5px] font-black px-2 py-0.5 rounded-lg bg-base-500/25 text-warn border border-warn/35 shrink-0">
        {uniMeta.golestan1Only ? `چارت ${uniMeta.chartCode}` : `فقط سرفصل ${uniMeta.chartCode}`}
      </span>
    );
  }
  return (
    <span className="text-[9.5px] font-black px-2 py-0.5 rounded-lg bg-base-500/25 text-neutral border border-base-500/35 shrink-0">
      آمار کارنامه
    </span>
  );
}

export default function CurriculumChartModal({
  isOpen,
  onClose,
  curriculumState,
  student,
}) {
  const { currentTheme } = useTheme();

  // تب‌ها: 'categories' | 'registration' | 'all' | 'graph'
  const [activeTab, setActiveTab] = useState('categories');
  const [simMode, setSimMode] = useState('current'); // 'current' | 'whatIfNextTerm'
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCatIds, setExpandedCatIds] = useState({});

  const [selectedCourseCode, setSelectedCourseCode] = useState(null);
  const [equivTargetCourse, setEquivTargetCourse] = useState(null);
  const [equivSearchQuery, setEquivSearchQuery] = useState('');
  const [curriculumTick, setCurriculumTick] = useState(0);

  // ابزار افزودن درس دستی
  const [customCourseOpen, setCustomCourseOpen] = useState(false);
  const [customForm, setCustomForm] = useState({
    name: '',
    code: '',
    units: 3,
    categoryName: '',
    prereqText: '',
    status: 'none',
  });

  // همگام‌سازی قوانین ۱۰۷، ایمپورت/اکسپورت قالب و تاییدیه‌های درون‌مودال (بدون alert/confirm)
  const [refreshing107, setRefreshing107] = useState(false);
  const [refresh107Progress, setRefresh107Progress] = useState(null); // { done, total, faculty }
  const [sessionExpiredAlert, setSessionExpiredAlert] = useState('');
  const [showAllFacultyElectives, setShowAllFacultyElectives] = useState(false);
  const [electiveSearchQuery, setElectiveSearchQuery] = useState('');
  const [includeElectivesInDag, setIncludeElectivesInDag] = useState(false);
  const [inlineNotice, setInlineNotice] = useState(null); // { tone: 'success'|'warn'|'danger'|'info', text }
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [pendingTemplateImport, setPendingTemplateImport] = useState(null);
  const templateInputRef = useRef(null);

  // پوستر گرافیکی
  const [posterPreview, setPosterPreview] = useState(null);
  const [posterOptions, setPosterOptions] = useState({
    layout: 'blueprint',
    anonymous: false,
    highlightCritical: true,
  });
  const [posterGenerating, setPosterGenerating] = useState(false);
  const [posterMsg, setPosterMsg] = useState('');
  const [copiedPoster, setCopiedPoster] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const toolsMenuRef = useRef(null);

  useBodyScrollLock(Boolean(isOpen));

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (posterPreview) setPosterPreview(null);
      else if (equivTargetCourse) setEquivTargetCourse(null);
      else if (customCourseOpen) setCustomCourseOpen(false);
      else if (selectedCourseCode) setSelectedCourseCode(null);
      else if (toolsMenuOpen) setToolsMenuOpen(false);
      else onClose?.();
    };
    const handleCloseTopModal = (e) => {
      e?.preventDefault?.();
      if (posterPreview) setPosterPreview(null);
      else if (equivTargetCourse) setEquivTargetCourse(null);
      else if (customCourseOpen) setCustomCourseOpen(false);
      else if (selectedCourseCode) setSelectedCourseCode(null);
      else if (toolsMenuOpen) setToolsMenuOpen(false);
      else onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('sarvCloseTopModal', handleCloseTopModal);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('sarvCloseTopModal', handleCloseTopModal);
    };
  }, [isOpen, posterPreview, equivTargetCourse, customCourseOpen, selectedCourseCode, toolsMenuOpen, onClose]);

  useEffect(() => {
    if (!toolsMenuOpen) return undefined;
    const handleClickOutside = (e) => {
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(e.target)) {
        setToolsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [toolsMenuOpen]);

  const showNotice = (text, tone = 'info') => {
    setInlineNotice({ text, tone });
    setTimeout(() => {
      setInlineNotice((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  useEffect(() => {
    const handleUpdate = () => setCurriculumTick((t) => t + 1);
    window.addEventListener('sarvestan:curriculum-update', handleUpdate);
    window.addEventListener('sarvestan_data_restored', handleUpdate);
    return () => {
      window.removeEventListener('sarvestan:curriculum-update', handleUpdate);
      window.removeEventListener('sarvestan_data_restored', handleUpdate);
    };
  }, []);

  const storeSnap = useSyncExternalStore(subscribeStore, getSnapshot, getSnapshot);
  const liveSnap = useMemo(() => {
    void curriculumTick;
    return storeSnap || {};
  }, [storeSnap, curriculumTick]);

  const effectiveCurriculum = useMemo(() => {
    const hasLiveStore =
      Boolean(liveSnap?.curriculumReport?.categories?.length) ||
      Boolean(liveSnap?.courses?.length) ||
      Boolean(liveSnap?.curriculumStats?.byType?.length);

    if (!hasLiveStore && curriculumState && curriculumState.allCourses?.length && simMode === 'current') {
      return curriculumState;
    }

    const coursesInput =
      (liveSnap?.courses?.length ? liveSnap.courses : null) ||
      (curriculumState?.userCourses?.length ? curriculumState.userCourses : []);

    return buildCurriculumState(
      coursesInput,
      liveSnap?.profile || student || {},
      liveSnap?.curriculumStats || null,
      liveSnap?.curriculumReport || null,
      {
        report107Index: liveSnap?.report107Index,
        prereqGraph: liveSnap?.prereqGraph,
        qrResolvedRules: liveSnap?.qrResolvedRules,
        reg77: liveSnap?.reg77,
        schedule: liveSnap?.schedule,
        curriculumOverrides: liveSnap?.curriculumOverrides,
        mode: simMode,
        includeElectivesInDag,
      },
      liveSnap?.prereqGraph,
    );
  }, [liveSnap, curriculumState, student, simMode, includeElectivesInDag]);

  const {
    meta = {},
    degreeTitle = 'برنامه آموزشی دانشجو',
    totalCredits = 0,
    passedCredits = 0,
    outsidePassedCredits = 0,
    totalTranscriptPassedCredits = 0,
    enrolledCredits = 0,
    inProgramEnrolledCredits = 0,
    outsideEnrolledCredits = 0,
    remainingCredits = 0,
    progressPercent = 0,
    availableCount = 0,
    lockedCount = 0,
    passedCount = 0,
    categories = [],
    allCourses = [],
    coursesByCode = {},
    eligibilityBuckets = {
      passed: [],
      enrolled: [],
      available: [],
      availableWithCoreq: [],
      availableViaFailedPrereq: [],
      conflicted: [],
      locked: [],
    },
    electivePool = [],
    secondaryElectivePool = [],
    pinnedElectives = [],
    outsideProgramCourses = [],
    graph = { nodes: [], edges: [], dagLayers: [], criticalPathCodes: [] },
  } = effectiveCurriculum || {};

  const fallbackMode = meta?.coverageStatus?.fallbackMode || FALLBACK_MODES.TRANSCRIPT_STATS_ONLY;
  const isAnonymousTemplate = Boolean(liveSnap?.curriculumReport?.isAnonymousTemplate);
  const fetchedFaculties = meta?.coverageStatus?.fetchedFaculties || [];
  const missingFaculties = meta?.coverageStatus?.missingFaculties || [];
  const assumedPassedUnits = meta?.assumedPassedUnits || 0;
  const assumedInProgramUnits = meta?.assumedInProgramUnits ?? assumedPassedUnits;
  const assumedOutsideUnits = meta?.assumedOutsideUnits ?? 0;

  const selectedCourse = useMemo(() => {
    if (!selectedCourseCode) return null;
    return (
      coursesByCode?.[selectedCourseCode] ||
      allCourses.find((c) => c.code === selectedCourseCode) ||
      electivePool.find((c) => c.code === selectedCourseCode) ||
      outsideProgramCourses.find((c) => c.code === selectedCourseCode) ||
      null
    );
  }, [selectedCourseCode, coursesByCode, allCourses, electivePool, outsideProgramCourses]);

  const availableUserCourses = useMemo(() => {
    const list = effectiveCurriculum?.userCourses || [];
    if (!equivSearchQuery.trim()) return list;
    const q = equivSearchQuery.trim().toLowerCase();
    return list.filter((c) => {
      const n = (c.name || '').toLowerCase();
      const code = String(c.code || '');
      return n.includes(q) || code.includes(q);
    });
  }, [effectiveCurriculum?.userCourses, equivSearchQuery]);

  const isExtEnv = (() => {
    try {
      const p = window.location.protocol;
      return p === 'chrome-extension:' || p === 'moz-extension:';
    } catch {
      return false;
    }
  })();

  const isSessionError = (msg) =>
    /sid|ticket|401|403|نشست|منقضی|unauthoriz|session|expired|login/i.test(String(msg || ''));

  const uniId = liveSnap?.profile?.university || student?.university || getSelectedUniversity() || 'kntu';
  const uniCfg = UNIVERSITY_CURRICULUM_REPORTS[uniId] || UNIVERSITY_CURRICULUM_REPORTS.kntu;
  const uniMeta = UNIVERSITY_REPORT_LABELS[uniId] || UNIVERSITY_REPORT_LABELS.kntu;
  const hasPrereqForm = Boolean(uniCfg?.prereqForm);

  // به‌روزرسانی چارت و قوانین پیش‌نیاز دانشگاه فعلی (۲۸۴/۱۰۷ یا ۲۷۲/۲۷۱ یا ۱۲۷۲/۱۲۲۵)
  const handleRefreshCurriculumRules = async () => {
    if (refreshing107) return;
    setRefreshing107(true);
    setSessionExpiredAlert('');
    setRefresh107Progress(null);
    try {
      if (uniId === 'iust' || uniMeta.golestan1Only) {
        if (!isSessionAlive()) {
          setSessionExpiredAlert('نشست گلستان علم و صنعت منقضی شده است.');
          return;
        }
        const [{ runReport, parseIustReport272 }, { parseLivePrereqProgram }, { updatePart }] = await Promise.all([
          import('../services/behestan/golestan1'),
          import('../services/behestan/sharedReportParsers'),
          import('../services/behestan/store'),
        ]);
        setRefresh107Progress({ done: 1, total: 2, faculty: uniMeta.chartCode });
        const rep272 = await runReport('272');
        const { curriculumReport } = parseIustReport272(rep272.xmlDat);
        if (curriculumReport) updatePart({ curriculumReport });

        setRefresh107Progress({ done: 2, total: 2, faculty: uniMeta.rulesCode });
        const rep1225 = await runReport('1225');
        const prereqGraph = parseLivePrereqProgram({ BMt: rep1225.xmlDat }, '1225');
        if (prereqGraph && Object.keys(prereqGraph.byCode || {}).length) {
          updatePart({ prereqGraph });
        }

        if (curriculumReport || prereqGraph) {
          setCurriculumTick((t) => t + 1);
          showNotice(`گزارش‌های ${uniMeta.chartCode} و ${uniMeta.rulesCode} با موفقیت به‌روز شد ✓`, 'success');
        } else {
          showNotice(`دریافت گزارش‌های ${uniMeta.chartCode} و ${uniMeta.rulesCode} ناموفق بود.`, 'warn');
        }
        return;
      }

      if (hasPrereqForm) {
        if (isExtEnv) {
          const loader = Object.values(EXTENSION_BRIDGE_LOADERS)[0];
          if (loader) {
            const { requestCurriculumRefresh } = await loader();
            const res = await requestCurriculumRefresh();
            if (res?.ok) {
              showNotice(`درخواست به‌روزرسانی گزارش‌های ${uniMeta.chartCode} و ${uniMeta.rulesCode} به تب بهستان ارسال شد.`, 'success');
            } else {
              setSessionExpiredAlert('تب فعالی از بهستان یافت نشد یا نشست منقضی شده است.');
            }
            return;
          }
        }

        if (!isSessionAlive()) {
          setSessionExpiredAlert('نشست بهستان منقضی شده است.');
          return;
        }

        setRefresh107Progress({ done: 1, total: 2, faculty: uniMeta.chartCode });
        const rChart = await fetchViewReport(uniCfg.curriculumForm, null, { customBmv: uniCfg.curriculumBmv });
        if (rChart?.error && isSessionError(rChart.error)) {
          setSessionExpiredAlert('نشست بهستان منقضی شده است.');
          return;
        }
        setRefresh107Progress({ done: 2, total: 2, faculty: uniMeta.rulesCode });
        const rPrereq = await fetchViewReport(uniCfg.prereqForm, null, { customBmv: uniCfg.prereqBmv });
        if (rPrereq?.error && isSessionError(rPrereq.error)) {
          setSessionExpiredAlert('نشست بهستان منقضی شده است.');
          return;
        }
        if (rChart?.report || rPrereq?.graph) {
          setCurriculumTick((t) => t + 1);
          showNotice(`گزارش‌های ${uniMeta.chartCode} و ${uniMeta.rulesCode} با موفقیت به‌روز شد ✓`, 'success');
        } else {
          showNotice(rPrereq?.error || rChart?.error || `دریافت گزارش‌های ${uniMeta.chartCode} و ${uniMeta.rulesCode} ناموفق بود.`, 'warn');
        }
        return;
      }

      const requiredFacs = extractRequiredFacultyCodes({
        curriculumReport: liveSnap?.curriculumReport,
        courses: liveSnap?.courses || [],
        reg77: liveSnap?.reg77 || null,
        schedule: liveSnap?.schedule || null,
        profile: liveSnap?.profile || student || {},
      });
      if (!requiredFacs.length) {
        showNotice(`هنوز کد درسی برای شناسایی دانشکده‌های ${uniMeta.rulesCode} دریافت نشده است.`, 'warn');
        return;
      }

      if (isExtEnv) {
        const loader = Object.values(EXTENSION_BRIDGE_LOADERS)[0];
        if (loader) {
          const { requestReport107Sync } = await loader();
          const res = await requestReport107Sync(requiredFacs, { force: true });
          if (res?.ok) {
            showNotice(`درخواست به‌روزرسانی ${uniMeta.rulesCode} برای ${toFaDigits(requiredFacs.length)} دانشکده به تب بهستان ارسال شد.`, 'success');
          } else {
            setSessionExpiredAlert('تب فعالی از بهستان یافت نشد یا نشست منقضی شده است.');
          }
          return;
        }
      }

      if (!isSessionAlive()) {
        setSessionExpiredAlert('نشست بهستان منقضی شده است.');
        return;
      }

      const staleOrAll = getStaleOrMissingFaculties107(requiredFacs, {
        universityId: uniId,
        force: true,
      });
      let okCount = 0;
      let errMsg = '';
      for (let i = 0; i < staleOrAll.length; i++) {
        const fc = staleOrAll[i];
        setRefresh107Progress({ done: i + 1, total: staleOrAll.length, faculty: fc });
        const res = await fetchReport107ByFaculty(fc);
        if (!res?.error) okCount++;
        else errMsg = res.error;
      }
      if (okCount > 0) {
        setCurriculumTick((t) => t + 1);
        showNotice(`قوانین ${uniMeta.rulesCode} برای ${toFaDigits(okCount)} دانشکده با موفقیت به‌روز شد ✓`, 'success');
      } else if (isSessionError(errMsg)) {
        setSessionExpiredAlert('نشست بهستان منقضی شده است.');
      } else {
        showNotice(errMsg || `${uniMeta.rulesName} در سامانه این دانشگاه در دسترس نبود.`, 'warn');
      }
    } catch (e) {
      if (isSessionError(e?.message || e)) {
        setSessionExpiredAlert('نشست بهستان منقضی شده است.');
      } else {
        showNotice(`خطا در به‌روزرسانی ${uniMeta.rulesCode}: ${e?.message || e}`, 'danger');
      }
    } finally {
      setRefreshing107(false);
      setRefresh107Progress(null);
    }
  };

  // خروجی قالب بی‌نام چارت
  const handleExportTemplate = async () => {
    try {
      const tpl = exportAnonymousCurriculumTemplate({
        curriculumReport: liveSnap?.curriculumReport,
        report107Index: liveSnap?.report107Index,
        qrResolvedRules: liveSnap?.qrResolvedRules,
        universityId: getSelectedUniversity(),
      });
      const json = JSON.stringify(tpl, null, 2);
      const prog = tpl.programSignature?.programCode || 'chart';
      const fileName = `sarvestan-chart-template-${prog}.json`;

      if (typeof window !== 'undefined' && window.Capacitor?.Plugins?.SarvestanShare?.shareFile) {
        await window.Capacitor.Plugins.SarvestanShare.shareFile({
          content: json,
          filename: fileName,
          mimeType: 'application/json',
          title: 'قالب بی‌نام چارت سروستان',
        });
      } else {
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        }, 800);
      }
      showNotice('قالب بی‌نام چارت (بدون نام، شماره دانشجویی، معدل و نمرات) ذخیره شد ✓', 'success');
    } catch (e) {
      showNotice(e?.message || 'امکان ساخت قالب بی‌نام وجود ندارد.', 'warn');
    }
  };

  const handleSelectTemplateFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt);
      if (parsed?.type !== 'sarvestan_curriculum_template' || !parsed?.blueprint284?.categories?.length) {
        showNotice('فایل انتخاب‌شده قالب معتبر چارت سروستان نیست.', 'danger');
        return;
      }
      if (meta?.hasManualOverrides) {
        setPendingTemplateImport(parsed);
      } else {
        const res = await importAnonymousCurriculumTemplate(parsed, { preserveManualOverrides: true });
        setCurriculumTick((t) => t + 1);
        showNotice(`قالب چارت با ${toFaDigits(res.categoriesCount)} سرفصل با موفقیت وارد شد ✓`, 'success');
      }
    } catch {
      showNotice('خطا در خواندن فایل JSON قالب چارت.', 'danger');
    }
  };

  const finalizeTemplateImport = async (preserveManualOverrides) => {
    if (!pendingTemplateImport) return;
    try {
      const res = await importAnonymousCurriculumTemplate(pendingTemplateImport, { preserveManualOverrides });
      setPendingTemplateImport(null);
      setCurriculumTick((t) => t + 1);
      showNotice(`قالب چارت با ${toFaDigits(res.categoriesCount)} سرفصل وارد شد ✓`, 'success');
    } catch (e) {
      showNotice(e?.message || 'خطا در ایمپورت قالب.', 'danger');
    }
  };

  // افزودن درس دستی
  const openAddCustomCourse = (defaultCatName = '') => {
    const firstValidCat = defaultCatName || categories.find((c) => !c.isOutside)?.name || '';
    setCustomForm({
      name: '',
      code: '',
      units: 3,
      categoryName: firstValidCat,
      prereqText: '',
      status: 'none',
    });
    setCustomCourseOpen(true);
  };

  const handleSubmitCustomCourse = (e) => {
    e.preventDefault();
    if (!customForm.name.trim()) {
      showNotice('نام درس دستی نمی‌تواند خالی باشد.', 'warn');
      return;
    }
    const prereqCodes = customForm.prereqText
      .split(/[,،\s]+/)
      .map((s) => s.trim())
      .filter((s) => /^\d{5,}|^MANUAL_/i.test(s));

    addCustomCurriculumCourse({
      name: customForm.name.trim(),
      code: customForm.code.trim() || undefined,
      units: Number(customForm.units) || 3,
      categoryName: customForm.categoryName,
      prereqCodes,
      status: customForm.status,
    });
    setCustomCourseOpen(false);
    showNotice(`درس «${customForm.name.trim()}» به چارت اضافه شد ✓`, 'success');
  };

  const filterCourse = (c) => {
    const st = c.eligibilityStatus || c.status;
    if (statusFilter === 'available' && st !== ELIGIBILITY_STATUS.AVAILABLE) return false;
    if (
      statusFilter === 'coreq_or_fail' &&
      st !== ELIGIBILITY_STATUS.AVAILABLE_WITH_COREQ &&
      st !== ELIGIBILITY_STATUS.AVAILABLE_VIA_FAILED_PREREQ
    ) {
      return false;
    }
    if (statusFilter === 'passed' && st !== ELIGIBILITY_STATUS.PASSED) return false;
    if (statusFilter === 'enrolled' && st !== ELIGIBILITY_STATUS.ENROLLED) return false;
    if (statusFilter === 'conflicted' && st !== ELIGIBILITY_STATUS.CONFLICTED) return false;
    if (statusFilter === 'locked' && st !== ELIGIBILITY_STATUS.LOCKED) return false;
    if (statusFilter === 'equivalent' && !c.isEquivalent) return false;
    if (statusFilter === 'manual' && !c.isManualOverride) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const nameMatch = (c.name || '').toLowerCase().includes(q);
      const codeMatch = String(c.code || '').includes(q);
      const equivMatch =
        c.equivInfo &&
        ((c.equivInfo.targetName || '').toLowerCase().includes(q) ||
          String(c.equivInfo.targetCode || '').includes(q));
      if (!nameMatch && !codeMatch && !equivMatch) return false;
    }
    return true;
  };

  // پوستر گرافیکی
  const handleGeneratePoster = async (overrideOpts = null) => {
    const opts = overrideOpts || posterOptions;
    setPosterGenerating(true);
    setPosterMsg('');
    try {
      const canvas = await renderCurriculumPoster({
        theme: currentTheme,
        curriculumState: effectiveCurriculum,
        student: student || liveSnap?.profile || {},
        options: opts,
      });
      const url = canvasToDataUrl(canvas);
      setPosterPreview({
        canvas,
        url,
        width: canvas.width,
        height: canvas.height,
        layout: opts.layout,
      });
    } catch (err) {
      console.error('[Poster Error]', err);
      showNotice('خطا در تولید پوستر چارت.', 'danger');
    } finally {
      setPosterGenerating(false);
    }
  };

  const handleUpdatePosterOption = (patch) => {
    const next = { ...posterOptions, ...patch };
    setPosterOptions(next);
    handleGeneratePoster(next);
  };

  const getPosterFileName = () =>
    posterPreview?.layout === 'story'
      ? 'sarvestan-curriculum-story.png'
      : 'sarvestan-curriculum-blueprint.png';

  const handleSharePoster = async () => {
    if (!posterPreview?.canvas) return;
    try {
      const res = await shareCanvas(posterPreview.canvas, {
        filename: getPosterFileName(),
        title: `چارت تحصیلی ${posterOptions.anonymous ? '' : (student?.fullName || '')} — سروستان`.trim(),
      });
      if (res === 'downloaded') setPosterMsg('تصویر با موفقیت ذخیره شد ✓');
    } catch (e) {
      setPosterMsg('خطا در اشتراک‌گذاری: ' + String(e?.message || e));
    }
  };

  const handleDownloadPoster = async () => {
    if (!posterPreview?.canvas) return;
    try {
      await saveCanvasImage(posterPreview.canvas, getPosterFileName());
      setPosterMsg('تصویر با موفقیت ذخیره شد ✓');
    } catch (e) {
      setPosterMsg('خطا در ذخیره تصویر: ' + String(e?.message || e));
    }
  };

  const handleCopyPoster = async () => {
    if (!posterPreview?.canvas) return;
    const ok = await copyCanvasToClipboard(posterPreview.canvas);
    if (ok) {
      setCopiedPoster(true);
      setPosterMsg('تصویر چارت در کلیپ‌بورد کپی شد ✓');
      setTimeout(() => setCopiedPoster(false), 2500);
    } else {
      setPosterMsg('مرورگر اجازه کپی مستقیم را نداد؛ از دانلود استفاده کنید.');
    }
  };

  if (!isOpen) return null;

  const isEmptyChart = categories.length === 0 && allCourses.length === 0 && outsideProgramCourses.length === 0;
  const readyForRegCount =
    eligibilityBuckets.available.length +
    eligibilityBuckets.availableWithCoreq.length +
    eligibilityBuckets.availableViaFailedPrereq.length;
  const emptyElectiveCategory = categories.find((c) => c.isElectivePoolOnly);

  const modalContent = (
    <div className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center p-0 sm:p-4" dir="rtl">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/75"
      />

      <motion.div
        initial={{ y: '100%', opacity: 0.5 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: '100%', opacity: 0.5 }}
        transition={{ type: 'spring', damping: 28, stiffness: 300 }}
        className="relative z-10 w-full max-w-[680px] lg:max-w-[920px] rounded-t-3xl sm:rounded-3xl bg-base border border-base-500/40 p-4 pb-[env(safe-area-inset-bottom,16px)] sm:p-5 shadow-2xl h-[92dvh] max-h-[92dvh] flex flex-col overflow-hidden"
      >
        <input
          ref={templateInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleSelectTemplateFile}
          className="hidden"
        />

        {/* ۱. هدر تک‌ردیفه و منوی ابزارها */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-base-500/30 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-accent-soft text-accent grid place-items-center shrink-0 border border-accent/20">
              <BookOpenCheck className="w-4.5 h-4.5 sm:w-5 sm:h-5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="text-[14px] sm:text-[15px] font-black text-base-content truncate">
                  چارت و انتخاب واحد
                </h3>
                <DataSourcePill
                  fallbackMode={fallbackMode}
                  isAnonymousTemplate={isAnonymousTemplate}
                  fetchedFaculties={fetchedFaculties}
                  uniMeta={uniMeta}
                  hasPrereqForm={hasPrereqForm}
                />
              </div>
              <p className="text-[10.5px] sm:text-[11px] text-neutral truncate mt-0.5">
                {degreeTitle} · {toFaDigits(totalCredits)} واحد مصوب
                {outsidePassedCredits > 0 && (
                  <span className="text-primary font-bold mr-1">
                    (شامل {toFaDigits(outsidePassedCredits)} و خارج برنامه)
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSimMode((m) => (m === 'current' ? 'whatIfNextTerm' : 'current'))}
              className={`px-2 sm:px-2.5 py-1.5 rounded-xl text-[10.5px] font-black flex items-center gap-1 cursor-pointer border transition-colors ${
                simMode === 'whatIfNextTerm'
                  ? 'bg-primary text-primary-content border-primary shadow-xs'
                  : 'bg-base-500/20 text-base-content border-base-500/35 hover:bg-base-500/30'
              }`}
              title="شبیه‌ساز ترم بعد (What-If)"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {simMode === 'whatIfNextTerm' ? 'شبیه‌ساز: فعال' : 'شبیه‌ساز ترم بعد'}
              </span>
              <span className="sm:hidden">{simMode === 'whatIfNextTerm' ? 'شبیه‌ساز ✓' : 'شبیه‌ساز'}</span>
            </button>

            <div className="relative" ref={toolsMenuRef}>
              <button
                type="button"
                onClick={() => setToolsMenuOpen((o) => !o)}
                className="w-8 h-8 rounded-xl bg-base-500/25 hover:bg-base-500/40 text-base-content border border-base-500/30 grid place-items-center cursor-pointer"
                title="ابزارهای چارت"
                aria-label="ابزارهای چارت"
              >
                <MoreVertical className="w-4 h-4" />
              </button>

              {toolsMenuOpen && (
                <div className="absolute left-0 top-10 z-30 w-48 rounded-2xl bg-base border border-base-500/45 shadow-2xl p-1.5 space-y-1 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      handleRefreshCurriculumRules();
                    }}
                    disabled={refreshing107}
                    className="w-full px-2.5 py-2 rounded-xl hover:bg-base-500/25 text-base-content flex items-center gap-2 cursor-pointer disabled:opacity-60 text-right"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-primary ${refreshing107 ? 'animate-spin' : ''}`} />
                    <span>{uniMeta.refreshLabel}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      handleExportTemplate();
                    }}
                    disabled={!categories.length}
                    className="w-full px-2.5 py-2 rounded-xl hover:bg-base-500/25 text-base-content flex items-center gap-2 cursor-pointer disabled:opacity-40 text-right"
                  >
                    <FileJson className="w-3.5 h-3.5 text-primary" />
                    <span>خروجی قالب بی‌نام</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      templateInputRef.current?.click();
                    }}
                    className="w-full px-2.5 py-2 rounded-xl hover:bg-base-500/25 text-base-content flex items-center gap-2 cursor-pointer text-right"
                  >
                    <Upload className="w-3.5 h-3.5 text-accent" />
                    <span>ایمپورت قالب</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      handleGeneratePoster();
                    }}
                    disabled={posterGenerating || isEmptyChart}
                    className="w-full px-2.5 py-2 rounded-xl hover:bg-base-500/25 text-base-content flex items-center gap-2 cursor-pointer disabled:opacity-40 text-right"
                  >
                    <Share2 className="w-3.5 h-3.5 text-accent" />
                    <span>ساخت پوستر</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-base-500/30 text-neutral hover:text-base-content grid place-items-center shrink-0 cursor-pointer"
              aria-label="بستن"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* اعلان درون‌مودال (بدون alert/confirm) */}
        <div className="space-y-1.5 shrink-0 pt-2">
          {inlineNotice && (
            <div
              className={`px-3 py-2 rounded-xl border text-[11px] font-bold flex items-center justify-between gap-2 ${
                inlineNotice.tone === 'success'
                  ? 'bg-success-soft border-success/35 text-success'
                  : inlineNotice.tone === 'danger'
                  ? 'bg-base-500/25 border-danger/50 text-danger'
                  : inlineNotice.tone === 'warn'
                  ? 'bg-base-500/25 border-warn/50 text-warn'
                  : 'bg-primary-soft border-primary/35 text-primary'
              }`}
            >
              <span>{inlineNotice.text}</span>
              <button type="button" onClick={() => setInlineNotice(null)} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {pendingTemplateImport && (
            <div className="p-2.5 rounded-2xl bg-primary-soft border border-primary/35 text-[11px] flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-base-content">
                تیک‌ها یا دروس دستی قبلی دارید. هنگام ایمپورت قالب جدید چه شود؟
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => finalizeTemplateImport(true)}
                  className="px-2.5 py-1 rounded-lg bg-primary text-primary-content font-bold cursor-pointer"
                >
                  حفظ تغییرات دستی
                </button>
                <button
                  type="button"
                  onClick={() => finalizeTemplateImport(false)}
                  className="px-2.5 py-1 rounded-lg bg-base-500/30 text-base-content font-bold cursor-pointer"
                >
                  پاکسازی و ایمپورت
                </button>
                <button
                  type="button"
                  onClick={() => setPendingTemplateImport(null)}
                  className="px-2 py-1 rounded-lg text-neutral cursor-pointer"
                >
                  انصراف
                </button>
              </div>
            </div>
          )}

          {confirmResetOpen && (
            <div className="p-2.5 rounded-2xl bg-base-500/20 border border-danger/45 text-[11px] flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-base-content">
                تمام تیک‌های دستی، دروس اضافه‌شده و اختیاری‌های پین‌شده پاک و به وضعیت رسمی برگردد؟
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    resetAllCurriculumOverrides();
                    setConfirmResetOpen(false);
                    showNotice('تمام تغییرات دستی چارت به حالت رسمی بازگشت ✓', 'success');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-base text-danger border border-danger/40 font-black cursor-pointer"
                >
                  تایید بازگشت
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  className="px-2.5 py-1 rounded-lg bg-base-500/30 text-base-content font-bold cursor-pointer"
                >
                  انصراف
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ۲. بدنه اصلی (در تب گراف بدون اسکرول داخلی تا بوم کل ارتفاع را پر کند) */}
        <div
          className={
            activeTab === 'graph' && !isEmptyChart
              ? 'flex-1 min-h-0 flex flex-col pt-2.5 overflow-hidden'
              : 'overflow-y-auto flex-1 py-3 space-y-3.5 pr-0.5 no-scrollbar'
          }
        >
          {/* کارت مدیریت هوشمند انقضای نشست (بدون ارور خشک) */}
          {sessionExpiredAlert && (
            <div className="p-3 rounded-2xl bg-base-500/20 border border-warn/45 space-y-2 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-warn font-black">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{sessionExpiredAlert}</span>
                </div>
                <button type="button" onClick={() => setSessionExpiredAlert('')} className="text-neutral cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isExtEnv ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const loader = Object.values(EXTENSION_BRIDGE_LOADERS)[0];
                      if (loader) {
                        const mod = await loader();
                        if (mod?.isBehestanOverlay?.()) {
                          mod.closeBehestanOverlay?.();
                          return;
                        }
                      }
                      window.open('https://golestan.kntu.ac.ir', '_blank');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-primary text-primary-content font-bold cursor-pointer"
                  >
                    رفرش و ورود در بهستان
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      openLoginModal?.();
                    }}
                    className="px-3 py-1.5 rounded-xl bg-primary text-primary-content font-bold cursor-pointer"
                  >
                    ورود مجدد به بهستان
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRefreshCurriculumRules}
                  className="px-3 py-1.5 rounded-xl bg-base-500/30 text-base-content font-bold cursor-pointer flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>تلاش مجدد</span>
                </button>
              </div>
            </div>
          )}

          {/* نوار پیشرفت زنده هنگام به‌روزرسانی چارت و قوانین */}
          {refreshing107 && !isEmptyChart && (
            <div className="p-2.5 rounded-2xl bg-primary-soft border border-primary/35 space-y-1.5 text-[11px] text-primary font-bold shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>
                    {refresh107Progress
                      ? (hasPrereqForm
                        ? `در حال دریافت گزارش ${refresh107Progress.faculty} (${toFaDigits(refresh107Progress.done)} از ${toFaDigits(refresh107Progress.total)})...`
                        : `در حال دریافت قوانین دانشکده ${toFaDigits(refresh107Progress.done)} از ${toFaDigits(refresh107Progress.total)}...`)
                      : `در حال دریافت قوانین ${uniMeta.rulesName}...`}
                  </span>
                </span>
                {refresh107Progress && (
                  <span className="font-mono text-[10px]">
                    {toFaDigits(Math.round((refresh107Progress.done / Math.max(1, refresh107Progress.total)) * 100))}٪
                  </span>
                )}
              </div>
              {refresh107Progress && (
                <div className="h-1.5 rounded-full bg-base/60 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-300"
                    style={{ width: `${Math.round((refresh107Progress.done / Math.max(1, refresh107Progress.total)) * 100)}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {/* بنر حالت What-If یا Fallback دانشگاه‌ها (در تب گراف موقتاً جمع می‌شوند) */}
          {activeTab !== 'graph' && simMode === 'whatIfNextTerm' && (
            <div className="p-2.5 rounded-2xl bg-primary-soft border border-primary/35 flex items-center gap-2 text-[11px] text-primary font-bold">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>
                شبیه‌ساز ترم بعد فعال است: دروس در حال اخذ این ترم به‌صورت فرضی «پاس» در نظر گرفته شده‌اند ({toFaDigits(assumedPassedUnits)} واحد فرضی) و پیش‌نیازهای ترم بعدی بازمحاسبه شدند.
              </span>
            </div>
          )}

          {activeTab !== 'graph' && !isEmptyChart && fallbackMode === FALLBACK_MODES.REPORT_284_ONLY && (
            <div className="p-2.5 rounded-2xl bg-base-500/20 border border-warn/40 flex items-center gap-2 text-[11px] text-base-content">
              <AlertTriangle className="w-4 h-4 shrink-0 text-warn" />
              <span>
                قوانین پیش‌نیاز و هم‌نیاز ({uniMeta.rulesName}) هنوز همگام‌سازی نشده یا در سامانه این دانشگاه در دسترس نیست؛ چارت بر اساس سرفصل‌های {uniMeta.chartCode} نمایش داده می‌شود.
              </span>
            </div>
          )}

          {activeTab !== 'graph' && !isEmptyChart && !hasPrereqForm && missingFaculties.length > 0 && fallbackMode === FALLBACK_MODES.FULL_DYNAMIC && (
            <div className="p-2 rounded-xl bg-base-500/15 border border-base-500/30 flex items-center justify-between gap-2 text-[10.5px] text-neutral">
              <span>
                قوانین دانشکده‌های ({toFaDigits(missingFaculties.join('، '))}) هنوز کش نشده‌اند.
              </span>
              <button
                type="button"
                onClick={handleRefreshCurriculumRules}
                className="text-primary font-bold cursor-pointer shrink-0"
              >
                دریافت
              </button>
            </div>
          )}

          {activeTab !== 'graph' && fallbackMode === FALLBACK_MODES.TRANSCRIPT_STATS_ONLY && !isEmptyChart && (
            <div className="p-2.5 rounded-2xl bg-base-500/20 border border-base-500/35 flex items-center gap-2 text-[11px] text-neutral">
              <Info className="w-4 h-4 shrink-0 text-primary" />
              <span>
                گزارش‌های {uniMeta.chartCode} و {uniMeta.rulesCode} برای این سامانه در دسترس نیستند؛ سوابق کارنامه و آمار واحدها نمایش داده می‌شود.
              </span>
            </div>
          )}

          {/* اسکلت بارگذاری در صورت خالی بودن چارت هنگام واکشی */}
          {isEmptyChart && refreshing107 ? (
            <div className="space-y-3 animate-pulse">
              <div className="sarv-card p-3.5 border border-base-500/30 space-y-2.5">
                <div className="flex justify-between">
                  <div className="h-4 w-32 rounded-lg bg-base-500/30" />
                  <div className="h-4 w-12 rounded-lg bg-base-500/30" />
                </div>
                <div className="h-2.5 rounded-full bg-base-500/25" />
                <div className="grid grid-cols-4 gap-1.5">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="h-14 rounded-xl bg-base-500/20" />
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-base-500/15">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-8 rounded-xl bg-base-500/25" />
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-20 rounded-2xl bg-base-500/20 border border-base-500/25" />
                ))}
              </div>
            </div>
          ) : isEmptyChart ? (
            <div className="p-6 rounded-3xl bg-base-500/15 border border-base-500/30 text-center space-y-3">
              <GraduationCap className="w-10 h-10 text-primary mx-auto opacity-85" />
              <div className="space-y-1">
                <h4 className="text-[14px] font-black text-base-content">
                  چارت این رشته هنوز بارگذاری نشده است
                </h4>
                <p className="text-[11.5px] text-neutral max-w-md mx-auto leading-relaxed">
                  اگر از نسخه وب بدون افزونه استفاده می‌کنید، می‌توانید قالب بی‌نام چارت رشته‌تان را ایمپورت کنید و دروس پاس‌شده را تیک بزنید، یا به‌صورت دستی دروس را اضافه کنید.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => templateInputRef.current?.click()}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-content text-[11.5px] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>ایمپورت قالب بی‌نام چارت (JSON)</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAddCustomCourse('')}
                  className="px-4 py-2 rounded-xl bg-base-500/30 text-base-content border border-base-500/40 text-[11.5px] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>افزودن درس دستی</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* کارت پیشرفت کل و کنترل بازگشت تغییرات دستی (در تب گراف جمع می‌شود) */}
              {activeTab !== 'graph' && (
              <div className="sarv-card p-3.5 bg-accent-soft/20 border border-accent/25">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <GraduationCap className="w-4.5 h-4.5 text-accent" />
                    <span className="text-[12.5px] font-black text-base-content">
                      پیشرفت کل چارت
                    </span>
                    {meta?.hasManualOverrides && (
                      <button
                        type="button"
                        onClick={() => setConfirmResetOpen(true)}
                        className="text-[9.5px] font-bold px-2 py-0.5 rounded-lg bg-base text-accent border border-accent/35 flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        <span>بازگردانی دستی‌ها</span>
                      </button>
                    )}
                  </div>
                  <span className="text-[13.5px] font-black text-accent font-mono">
                    {toFaDigits(progressPercent)}٪
                  </span>
                </div>

                <div className="h-2.5 rounded-full bg-base-500/35 overflow-hidden p-0.5">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-500"
                    style={{ width: `${Math.max(4, Math.min(100, progressPercent))}%` }}
                  />
                </div>

                <div className="grid grid-cols-4 gap-1.5 mt-2.5 text-center">
                  <div className="rounded-xl p-2 bg-base/75 border border-base-500/20">
                    <span className="text-[9.5px] text-neutral block">پاس‌شده</span>
                    <p className="text-[13.5px] font-black text-success mt-0.5">
                      {toFaDigits(passedCredits)}
                      {assumedPassedUnits > 0 && (
                        <span className="text-[9px] text-primary mr-1">(+{toFaDigits(assumedPassedUnits)})</span>
                      )}
                    </p>
                    {outsidePassedCredits > 0 && (
                      <span className="text-[8.5px] text-neutral block mt-0.5 leading-tight">
                        شامل {toFaDigits(outsidePassedCredits)} و خارج برنامه
                      </span>
                    )}
                  </div>
                  <div className="rounded-xl p-2 bg-base/75 border border-base-500/20">
                    <span className="text-[9.5px] text-neutral block">ترم جاری</span>
                    <p className="text-[13.5px] font-black text-accent mt-0.5">
                      {toFaDigits(enrolledCredits)}
                    </p>
                    {outsideEnrolledCredits > 0 && (
                      <span className="text-[8.5px] text-neutral block mt-0.5 leading-tight">
                        شامل {toFaDigits(outsideEnrolledCredits)} و خارج برنامه
                      </span>
                    )}
                  </div>
                  <div className="rounded-xl p-2 bg-base/75 border border-base-500/20">
                    <span className="text-[9.5px] text-neutral block">آماده انتخاب</span>
                    <p className="text-[13.5px] font-black text-primary mt-0.5">
                      {toFaDigits(readyForRegCount)}
                    </p>
                  </div>
                  <div className="rounded-xl p-2 bg-base/75 border border-base-500/20">
                    <span className="text-[9.5px] text-neutral block">باقیمانده</span>
                    <p className="text-[13.5px] font-black text-base-content mt-0.5">
                      {toFaDigits(remainingCredits)}
                    </p>
                  </div>
                </div>
              </div>
              )}

              {/* ۳. ناوبری ۴ تب اصلی (Sticky) */}
              <div className={activeTab === 'graph' ? 'shrink-0 pb-2' : 'sticky top-0 z-20 bg-base/95 pt-1 pb-2 -mx-0.5 px-0.5'}>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-base-500/20 border border-base-500/30">
                  {[
                    { id: 'categories', label: 'سرفصل‌ها', icon: Layers },
                    { id: 'registration', label: `انتخاب واحد (${toFaDigits(readyForRegCount)})`, icon: ListChecks },
                    { id: 'all', label: 'همه دروس', icon: BookOpenCheck },
                    { id: 'graph', label: 'گراف DAG', icon: Network },
                  ].map((tab) => {
                  const Icon = tab.icon;
                  const isAct = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`py-2 px-1 rounded-xl text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-all ${
                        isAct
                          ? 'bg-primary text-primary-content shadow-xs'
                          : 'text-neutral hover:text-base-content'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{tab.label}</span>
                    </button>
                  );
                })}
                </div>
              </div>

              {/* محتوای تب‌ها */}
              {activeTab === 'graph' && (
                <div className="flex-1 min-h-0 flex flex-col gap-1.5">
                  {electivePool.length > 0 && (
                    <div className="flex items-center justify-end shrink-0">
                      <button
                        type="button"
                        onClick={() => setIncludeElectivesInDag((v) => !v)}
                        className={`px-2.5 py-1 rounded-xl text-[10px] font-bold border transition-colors cursor-pointer ${
                          includeElectivesInDag
                            ? 'bg-accent-soft text-accent border-accent/40'
                            : 'bg-base-500/15 text-neutral border-base-500/30 hover:text-base-content'
                        }`}
                      >
                        {includeElectivesInDag ? 'پنهان‌کردن اختیاری‌ها در گراف' : 'نمایش اختیاری‌ها در گراف'}
                      </button>
                    </div>
                  )}
                  <CurriculumGraphView
                    graph={graph}
                    coursesByCode={coursesByCode}
                    allCourses={allCourses}
                    categories={categories}
                    onSelectCourseDetails={(c) => setSelectedCourseCode(c.code)}
                  />
                </div>
              )}

              {activeTab === 'categories' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-neutral">
                      سرفصل‌های مصوب {uniMeta.chartCode} و وضعیت تکمیل واحدها
                    </span>
                    <button
                      type="button"
                      onClick={() => openAddCustomCourse('')}
                      className="px-2.5 py-1 rounded-xl bg-primary-soft text-primary border border-primary/30 text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>افزودن درس دستی</span>
                    </button>
                  </div>

                  {categories.map((cat, idx) => {
                    const catId = cat.id || cat.name || String(idx);
                    const isExpanded = expandedCatIds[catId] ?? !cat.isOutside;
                    const maxU = cat.maxUnits || cat.minUnits || 0;
                    const pct = maxU > 0 ? Math.min(100, Math.round(((cat.passedUnits || 0) / maxU) * 100)) : 0;

                    return (
                      <div key={catId} className="rounded-2xl bg-base-500/15 border border-base-500/30 overflow-hidden">
                        <div className="p-3 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setExpandedCatIds((p) => ({ ...p, [catId]: !isExpanded }))}
                            className="flex-1 text-right flex items-center gap-2 min-w-0 cursor-pointer"
                          >
                            <ChevronDown
                              className={`w-4 h-4 text-neutral shrink-0 transition-transform ${
                                isExpanded ? 'rotate-180' : ''
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[12.5px] font-black text-base-content truncate">
                                  {cat.name || cat.title}
                                </span>
                                {cat.isElectivePoolOnly && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-accent-soft text-accent">
                                    استخر دانشکده {cat.pinnedUnits > 0 ? `(${toFaDigits(cat.pinnedUnits)} و پین)` : ''}
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-neutral mt-0.5">
                                {toFaDigits(cat.passedUnits || 0)} از {toFaDigits(cat.minUnits || 0)}
                                {cat.maxUnits > cat.minUnits ? ` تا ${toFaDigits(cat.maxUnits)}` : ''} واحد
                                {' · '}
                                {toFaDigits(cat.passedCourses || 0)} از {toFaDigits(cat.minCourses || 0)} درس
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[11px] font-black text-primary font-mono">
                              {toFaDigits(pct)}٪
                            </span>
                            <button
                              type="button"
                              onClick={() => openAddCustomCourse(cat.name)}
                              className="w-7 h-7 rounded-xl bg-base-500/25 hover:bg-primary-soft text-neutral hover:text-primary grid place-items-center cursor-pointer"
                              title="افزودن درس دستی به این سرفصل"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="px-3 pb-3 space-y-1.5 border-t border-base-500/20 pt-2">
                            {cat.isElectivePoolOnly && cat.courses.length === 0 ? (
                              <div className="p-2.5 rounded-xl bg-base/70 border border-base-500/25 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <span className="text-neutral">
                                  این سرفصل در گزارش {uniMeta.chartCode} فهرست ثابت ندارد؛ دروس مجاز آن در استخر انتخابی دانشکده موجود است.
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setActiveTab('registration')}
                                  className="px-2.5 py-1 rounded-lg bg-primary text-primary-content font-bold cursor-pointer"
                                >
                                  مشاهده استخر اختیاری ({toFaDigits(electivePool.length)})
                                </button>
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                {(cat.courses || []).map((c) => {
                                  const st = c.eligibilityStatus || c.status;
                                  const stMeta = STATUS_BADGE_MAP[st] || STATUS_BADGE_MAP[ELIGIBILITY_STATUS.LOCKED];
                                  return (
                                    <button
                                      key={c.code}
                                      type="button"
                                      onClick={() => setSelectedCourseCode(c.code)}
                                      className="p-3 rounded-xl bg-base/80 hover:bg-base border border-base-500/25 text-right flex flex-col gap-1.5 cursor-pointer transition-colors"
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <span className="text-[11.5px] font-black text-base-content line-clamp-1">
                                          {toPersianCourseName(c.name)}
                                        </span>
                                        <span className="text-[9.5px] font-bold text-neutral shrink-0">
                                          {toFaDigits(c.units)} و
                                        </span>
                                      </div>
                                      <div className="flex items-center justify-between gap-1.5 text-[9.5px]">
                                        <span className={`px-1.5 py-0.5 rounded font-bold ${stMeta.cls}`}>
                                          {c.assumedPassed ? 'فرضی ترم بعد' : stMeta.label}
                                        </span>
                                        {(c.isManualOverride || c.equivInfo || c.matchedByCatalogType) && (
                                          <span className="text-neutral font-bold truncate">
                                            {[
                                              c.matchedByCatalogType ? `تطبیق‌شده از ${uniMeta.rulesCode}` : '',
                                              c.isManualOverride ? 'دستی' : '',
                                              c.equivInfo ? 'معادل' : '',
                                            ]
                                              .filter(Boolean)
                                              .join(' · ')}
                                          </span>
                                        )}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* دروس ثبت‌نشده در ردیف‌های چارت */}
                  {outsideProgramCourses.length > 0 && (
                    <div className="rounded-2xl bg-base-500/15 border border-base-500/30 p-3 space-y-2">
                      <h4 className="text-[12px] font-black text-base-content">
                        دروس ثبت‌نشده در ردیف‌های {uniMeta.chartCode} ({toFaDigits(outsideProgramCourses.length)})
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {outsideProgramCourses.map((c) => {
                          const st = c.eligibilityStatus || c.status;
                          const stMeta = STATUS_BADGE_MAP[st] || STATUS_BADGE_MAP[ELIGIBILITY_STATUS.PASSED];
                          return (
                            <button
                              key={c.code}
                              type="button"
                              onClick={() => setSelectedCourseCode(c.code)}
                              className="p-2.5 rounded-xl bg-base/75 border border-base-500/25 text-right flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <p className="text-[11px] font-bold text-base-content truncate">
                                  {toPersianCourseName(c.name)}
                                </p>
                                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${stMeta.cls}`}>
                                    {c.assumedPassed ? 'فرضی ترم بعد' : stMeta.label}
                                  </span>
                                  {c.courseType && (
                                    <span className="px-1.5 py-0.5 rounded bg-base-500/25 text-neutral text-[9px] font-bold">
                                      {c.courseType}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <span className="text-[10px] text-neutral shrink-0">
                                {toFaDigits(c.units)} واحد
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'registration' && (
                <div className="space-y-3">
                  {/* دروس در حال اخذ ترم جاری */}
                  {eligibilityBuckets.enrolled.length > 0 && (
                    <div className="rounded-2xl bg-accent-soft/15 border border-accent/30 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-[12px] font-black text-base-content">
                          دروس در حال اخذ این ترم ({toFaDigits(eligibilityBuckets.enrolled.length)} درس · {toFaDigits(enrolledCredits)} واحد)
                        </h4>
                        <span className="text-[9.5px] px-2 py-0.5 rounded-lg bg-accent-soft text-accent font-bold">
                          ترم جاری
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {eligibilityBuckets.enrolled.map((c) => (
                          <button
                            key={c.code}
                            type="button"
                            onClick={() => setSelectedCourseCode(c.code)}
                            className="p-2 rounded-xl bg-base/80 hover:bg-base border border-accent/25 text-right flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="text-[11px] font-bold text-base-content truncate">
                              {toPersianCourseName(c.name)}
                            </span>
                            <span className="text-[9.5px] font-bold text-neutral shrink-0">
                              {toFaDigits(c.units)} و
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* گروه‌های اولویت‌دار انتخاب واحد */}
                  {[
                    {
                      title: 'قابل اخذ قطعی در ترم انتخاب واحد',
                      list: eligibilityBuckets.available,
                      badgeCls: 'bg-primary-soft text-primary',
                      subText: (c) => (c.overriddenNone ? `دارای مصوبه معافیت پیش‌نیاز (${uniMeta.rulesCode})` : 'تمامی پیش‌نیازها پاس شده'),
                    },
                    {
                      title: 'قابل اخذ همراه با هم‌نیاز',
                      list: eligibilityBuckets.availableWithCoreq,
                      badgeCls: 'bg-base-500/30 text-base-content',
                      subText: (c) =>
                        `هم‌نیاز الزامی: ${(c.requiredCoreqs || [])
                          .map((rc) => coursesByCode[rc]?.name || rc)
                          .join('، ')}`,
                    },
                    {
                      title: 'قابل اخذ با هم‌نیازی درس ردی گذشته',
                      list: eligibilityBuckets.availableViaFailedPrereq,
                      badgeCls: 'bg-base-500/30 text-warn',
                      subText: (c) =>
                        `هم‌نیاز با درس افتاده: ${(c.requiredFailedPrereqCoreqs || [])
                          .map((rc) => coursesByCode[rc]?.name || rc)
                          .join('، ')}`,
                    },
                    {
                      title: 'دروس دارای تداخل متضاد',
                      list: eligibilityBuckets.conflicted,
                      badgeCls: 'bg-base-500/30 text-danger',
                      subText: (c) =>
                        `متضاد با: ${(c.conflictsWith || []).map((x) => x.name || x.code).join('، ')}`,
                    },
                  ]
                    .filter((grp) => grp.list.length > 0)
                    .map((grp) => (
                      <div key={grp.title} className="space-y-1.5">
                        <h4 className="text-[12px] font-black text-base-content flex items-center justify-between">
                          <span>{grp.title}</span>
                          <span className={`text-[10px] px-2 py-0.5 rounded-lg font-bold ${grp.badgeCls}`}>
                            {toFaDigits(grp.list.length)} درس
                          </span>
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {grp.list.map((c) => (
                            <button
                              key={c.code}
                              type="button"
                              onClick={() => setSelectedCourseCode(c.code)}
                              className="p-2.5 rounded-xl bg-base-500/15 hover:bg-base-500/25 border border-base-500/25 text-right flex flex-col gap-1 cursor-pointer"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-[11.5px] font-black text-base-content truncate">
                                  {toPersianCourseName(c.name)}
                                </span>
                                <span className="text-[9.5px] font-bold text-neutral shrink-0">
                                  {toFaDigits(c.units)} و
                                </span>
                              </div>
                              <span className="text-[10px] text-neutral line-clamp-1">
                                {toPersianCourseName(grp.subText(c))}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}

                  {/* استخر دروس اختیاری / انتخابی دانشکده */}
                  {(() => {
                    const baseElectives = showAllFacultyElectives
                      ? [...electivePool, ...secondaryElectivePool]
                      : electivePool;
                    const eq = electiveSearchQuery.trim();
                    const visibleElectives = eq
                      ? baseElectives.filter(
                          (el) =>
                            String(el.name || '').includes(eq) ||
                            String(el.code || '').includes(eq),
                        )
                      : baseElectives;
                    return (
                  <div className="rounded-2xl bg-base-500/15 border border-accent/30 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-[12px] font-black text-base-content">
                          استخر دروس اختیاری ({toFaDigits(visibleElectives.length)})
                        </h4>
                        {emptyElectiveCategory && (
                          <p className="text-[10px] text-neutral mt-0.5">
                            نیاز سرفصل انتخابی: {toFaDigits(emptyElectiveCategory.remainingMinUnits)} واحد باقیمانده
                            {pinnedElectives.length > 0 && (
                              <span className="text-accent font-bold mr-1">
                                · {toFaDigits(pinnedElectives.reduce((s, p) => s + (p.units || 0), 0))} واحد پین‌شده
                              </span>
                            )}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {secondaryElectivePool.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowAllFacultyElectives((v) => !v)}
                            className="px-2 py-1 rounded-lg bg-base-500/25 text-base-content text-[10px] font-bold cursor-pointer"
                          >
                            {showAllFacultyElectives
                              ? 'فقط هم‌مقطع'
                              : `نمایش همه دروس دانشکده (+${toFaDigits(secondaryElectivePool.length)})`}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openAddCustomCourse(emptyElectiveCategory?.name || '')}
                          className="px-2 py-1 rounded-lg bg-accent-soft text-accent text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>درس دستی</span>
                        </button>
                      </div>
                    </div>

                    {baseElectives.length > 6 && (
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral" />
                        <input
                          type="text"
                          value={electiveSearchQuery}
                          onChange={(e) => setElectiveSearchQuery(e.target.value)}
                          placeholder="جستجوی سریع در دروس اختیاری (نام یا کد)..."
                          className="w-full pl-3 pr-8 py-1.5 rounded-xl bg-base/80 border border-base-500/30 text-[11px] text-base-content placeholder-neutral focus:outline-none focus:border-accent"
                        />
                      </div>
                    )}

                    {visibleElectives.length === 0 ? (
                      <p className="text-[11px] text-neutral">
                        {eq
                          ? 'درس اختیاری با این عبارت یافت نشد.'
                          : `در کاتالوگ کش‌شده فعلی درس اختیاری بازی یافت نشد (برای دریافت، «${uniMeta.refreshLabel}» را بزنید).`}
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[260px] overflow-y-auto pr-0.5 no-scrollbar">
                        {visibleElectives.map((el) => {
                          const stMeta = STATUS_BADGE_MAP[el.status] || STATUS_BADGE_MAP[ELIGIBILITY_STATUS.LOCKED];
                          return (
                            <div
                              key={el.code}
                              className={`p-2 rounded-xl border flex items-center justify-between gap-2 ${
                                el.isPinnedElective
                                  ? 'bg-accent-soft/40 border-accent/45'
                                  : 'bg-base/75 border-base-500/25'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setSelectedCourseCode(el.code)}
                                className="min-w-0 flex-1 text-right cursor-pointer"
                              >
                                <p className="text-[11px] font-black text-base-content truncate">
                                  {toPersianCourseName(el.name)}
                                </p>
                                <div className="flex items-center gap-1.5 text-[9.5px] mt-0.5">
                                  <span className={`px-1.5 py-0.5 rounded font-bold ${stMeta.cls}`}>
                                    {stMeta.label}
                                  </span>
                                  <span className="text-neutral">{toFaDigits(el.units)} و</span>
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => togglePinnedElective(el.code)}
                                title={el.isPinnedElective ? 'برداشتن از سرفصل انتخابی' : 'پین کردن برای سرفصل انتخابی'}
                                className={`w-7 h-7 rounded-lg grid place-items-center shrink-0 cursor-pointer ${
                                  el.isPinnedElective
                                    ? 'bg-accent text-accent-content'
                                    : 'bg-base-500/25 text-neutral hover:text-base-content'
                                }`}
                              >
                                {el.isPinnedElective ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                    );
                  })()}

                  {/* دروس قفل مرتب بر اساس نزدیک‌ترین مسیر باز شدن */}
                  {eligibilityBuckets.locked.length > 0 && (
                    <div className="space-y-1.5">
                      <h4 className="text-[12px] font-black text-base-content">
                        دروس قفل‌شده (مرتب بر اساس کمترین پیش‌نیاز باقیمانده)
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {[...eligibilityBuckets.locked]
                          .sort(
                            (a, b) =>
                              (a.lockInfo?.fastestPathMissingCount || 99) -
                              (b.lockInfo?.fastestPathMissingCount || 99),
                          )
                          .map((c) => (
                            <button
                              key={c.code}
                              type="button"
                              onClick={() => setSelectedCourseCode(c.code)}
                              className="p-2.5 rounded-xl bg-base-500/15 border border-base-500/25 text-right flex flex-col gap-1 cursor-pointer"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-[11px] font-bold text-base-content truncate">
                                  {toPersianCourseName(c.name)}
                                </span>
                                <span className="text-[9px] font-bold text-neutral shrink-0">
                                  {c.lockInfo?.rulesUnavailable
                                    ? `بدون ${uniMeta.rulesCode}`
                                    : `${toFaDigits(c.lockInfo?.fastestPathMissingCount || 0)} شرط مانده`}
                                </span>
                              </div>
                              {!c.lockInfo?.rulesUnavailable && c.lockInfo?.fastestPath?.length > 0 && (
                                <span className="text-[9.5px] text-neutral truncate">
                                  سریع‌ترین مسیر: {c.lockInfo.fastestPath.map((m) => m.name || m.code).join(' و ')}
                                </span>
                              )}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'all' && (
                <div className="space-y-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-neutral" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="جستجو در نام، کد درس یا معادل..."
                      className="w-full pl-3 pr-8 py-2 rounded-xl bg-base-500/20 border border-base-500/30 text-[11.5px] text-base-content placeholder-neutral focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar text-[10.5px]">
                    {[
                      { id: 'all', label: 'همه' },
                      { id: 'available', label: `قطعی (${toFaDigits(eligibilityBuckets.available.length)})` },
                      {
                        id: 'coreq_or_fail',
                        label: `هم‌نیاز/ردی (${toFaDigits(
                          eligibilityBuckets.availableWithCoreq.length +
                            eligibilityBuckets.availableViaFailedPrereq.length,
                        )})`,
                      },
                      { id: 'passed', label: `پاس (${toFaDigits(passedCount)})` },
                      { id: 'enrolled', label: `جاری (${toFaDigits(eligibilityBuckets.enrolled.length)})` },
                      { id: 'conflicted', label: `متضاد (${toFaDigits(eligibilityBuckets.conflicted.length)})` },
                      { id: 'locked', label: `قفل (${toFaDigits(lockedCount)})` },
                      { id: 'equivalent', label: 'معادل‌دار' },
                      { id: 'manual', label: 'ویرایش دستی' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setStatusFilter(f.id)}
                        className={`px-2.5 py-1 rounded-xl whitespace-nowrap font-bold cursor-pointer ${
                          statusFilter === f.id
                            ? 'bg-accent text-accent-content'
                            : 'bg-base-500/20 text-neutral hover:text-base-content'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {allCourses.filter(filterCourse).map((c) => {
                      const st = c.eligibilityStatus || c.status;
                      const stMeta = STATUS_BADGE_MAP[st] || STATUS_BADGE_MAP[ELIGIBILITY_STATUS.LOCKED];
                      return (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => setSelectedCourseCode(c.code)}
                          className="p-3 rounded-2xl bg-base-500/15 hover:bg-base-500/25 border border-base-500/20 text-right flex flex-col justify-between gap-1.5 cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-[12px] font-black text-base-content line-clamp-1">
                              {toPersianCourseName(c.name)}
                            </span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-base-500/25 text-neutral shrink-0">
                              {toFaDigits(c.units)} و
                            </span>
                          </div>
                          {c.prereqDisplay && (
                            <p className="text-[10px] text-neutral line-clamp-1">
                              پیش‌نیاز: {toPersianCourseName(c.prereqDisplay)}
                            </p>
                          )}
                          <div className="flex items-center justify-between text-[10px] pt-1 border-t border-base-500/15">
                            <span className="text-neutral truncate">{c.category}</span>
                            <span className={`px-1.5 py-0.5 rounded font-bold ${stMeta.cls}`}>
                              {c.assumedPassed ? 'فرضی ترم بعد' : stMeta.label}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </motion.div>

        {/* ۴. کشوی بازرس درس (Course Inspector Drawer) — هم‌تراز در Portal */}
        <AnimatePresence>
          {selectedCourse && (
            <div className="fixed inset-0 z-[1120] flex items-end sm:items-center justify-center p-0 sm:p-4">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setSelectedCourseCode(null)}
                className="absolute inset-0 bg-black/75"
              />
              <motion.div
                initial={{ y: '100%', opacity: 0.4 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: '100%', opacity: 0.4 }}
                transition={{ type: 'spring', damping: 28, stiffness: 310 }}
                className="relative z-10 w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-base border border-base-500/50 p-4 pb-[env(safe-area-inset-bottom,16px)] sm:pb-4 shadow-2xl max-h-[92dvh] flex flex-col space-y-3"
              >
                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-base-500/30 shrink-0">
                  <div className="min-w-0">
                    <h4 className="text-[14px] font-black text-base-content truncate">
                      {toPersianCourseName(selectedCourse.name)}
                    </h4>
                    <p className="text-[10.5px] text-neutral mt-0.5">
                      کد {toFaDigits(selectedCourse.code)} · {toFaDigits(selectedCourse.units)} واحد · {selectedCourse.category}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCourseCode(null)}
                    className="w-7 h-7 rounded-full bg-base-500/30 text-neutral hover:text-base-content grid place-items-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="overflow-y-auto flex-1 space-y-3 pr-0.5 no-scrollbar">
                  {/* کنترل ویرایش دستی غیرمخرب وضعیت */}
                  <div className="p-2.5 rounded-2xl bg-base-500/15 border border-base-500/25 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-base-content">تغییر وضعیت دستی (غیرمخرب):</span>
                      {selectedCourse.isManualOverride && (
                        <span className="text-[10px] font-bold text-accent">
                          رسمی: {STATUS_BADGE_MAP[selectedCourse.officialStatus]?.label || selectedCourse.officialStatus}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                      <button
                        type="button"
                        onClick={() => setCourseStatusOverride(selectedCourse.code, 'passed')}
                        className={`px-2.5 py-1 rounded-xl font-bold cursor-pointer border ${
                          selectedCourse.isManualOverride && selectedCourse.eligibilityStatus === ELIGIBILITY_STATUS.PASSED
                            ? 'bg-success text-success-content border-success'
                            : 'bg-base text-base-content border-base-500/30'
                        }`}
                      >
                        ✓ تیک پاس‌شده
                      </button>
                      <button
                        type="button"
                        onClick={() => setCourseStatusOverride(selectedCourse.code, 'enrolled')}
                        className={`px-2.5 py-1 rounded-xl font-bold cursor-pointer border ${
                          selectedCourse.isManualOverride && selectedCourse.eligibilityStatus === ELIGIBILITY_STATUS.ENROLLED
                            ? 'bg-accent text-accent-content border-accent'
                            : 'bg-base text-base-content border-base-500/30'
                        }`}
                      >
                        ⏳ در حال اخذ
                      </button>
                      {selectedCourse.isManualOverride && !selectedCourse.isCustomManualCourse && (
                        <button
                          type="button"
                          onClick={() => clearCourseStatusOverride(selectedCourse.code)}
                          className="px-2.5 py-1 rounded-xl bg-base-500/25 text-neutral hover:text-base-content font-bold cursor-pointer"
                        >
                          ↺ بازگشت به خودکار
                        </button>
                      )}
                      {selectedCourse.isCustomManualCourse && (
                        <button
                          type="button"
                          onClick={() => {
                            removeCustomCurriculumCourse(selectedCourse.code);
                            setSelectedCourseCode(null);
                            showNotice('درس دستی حذف شد ✓', 'info');
                          }}
                          className="px-2.5 py-1 rounded-xl bg-base-500/25 text-danger font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>حذف درس دستی</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* انتقال دستی به سرفصل دلخواه (برای دروس خارج از لیست ۲۸۴ یا منتقل‌شده) */}
                  {(!selectedCourse.inChart || selectedCourse.matchedCategoryOverride || selectedCourse.matchedByCatalogType) &&
                    categories.filter((cat) => !cat.isOutside).length > 0 && (
                      <div className="p-2.5 rounded-2xl bg-base-500/15 border border-base-500/25 space-y-2 text-[10.5px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-base-content">انتقال دستی به سرفصل چارت</span>
                          {selectedCourse.matchedCategoryOverride && (
                            <button
                              type="button"
                              onClick={() => {
                                setCourseCategoryOverride(selectedCourse.code, '');
                                showNotice('انتقال دستی سرفصل لغو شد', 'info');
                              }}
                              className="text-neutral hover:text-base-content font-bold cursor-pointer"
                            >
                              لغو انتقال
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {categories
                            .filter((cat) => !cat.isOutside)
                            .map((cat) => (
                              <button
                                key={cat.id || cat.name}
                                type="button"
                                onClick={() => {
                                  setCourseCategoryOverride(selectedCourse.code, cat.name);
                                  showNotice(`درس به سرفصل «${cat.name}» منتقل شد ✓`, 'success');
                                }}
                                className="px-2.5 py-1 rounded-xl bg-base border border-base-500/30 hover:border-primary/50 text-base-content font-bold cursor-pointer"
                              >
                                {cat.name}
                              </button>
                            ))}
                        </div>
                      </div>
                    )}

                  {/* سوابق واقعی درس */}
                  <div className="space-y-1">
                    <h5 className="text-[11.5px] font-black text-base-content">سابقه در کارنامه و ترم جاری</h5>
                    {selectedCourse.historySummary?.attempts?.length > 0 ? (
                      <div className="space-y-1">
                        {selectedCourse.historySummary.attempts.map((att, ai) => (
                          <div
                            key={ai}
                            className="p-2 rounded-xl bg-base-500/15 border border-base-500/20 flex items-center justify-between text-[10.5px]"
                          >
                            <span className="font-bold text-base-content">
                              ترم {toFaDigits(att.termId || 'نامشخص')}
                            </span>
                            <span className="text-neutral">
                              {att.status === 'passed' && `قبول (${att.grade != null ? toFaDigits(att.grade) : 'پاس'})`}
                              {att.status === 'failed' && `مردود واقعی (${att.grade != null ? toFaDigits(att.grade) : 'رد'})`}
                              {att.status === 'dropped' && 'حذف اضطراری / حذفی'}
                              {att.status === 'enrolled' && 'در حال اخذ ترم جاری'}
                              {att.status === 'pending' && 'در انتظار / لیست انتظار'}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[10.5px] text-neutral bg-base-500/10 p-2 rounded-xl">
                        سابقه‌ای در کارنامه رسمی برای این درس یا معادل‌هایش ثبت نشده است.
                      </p>
                    )}
                  </div>

                  {/* شاخه‌های منطقی پیش‌نیاز DNF */}
                  <div className="space-y-1.5">
                    <h5 className="text-[11.5px] font-black text-base-content flex items-center justify-between">
                      <span>شرایط پیش‌نیاز (منطق OR از AND)</span>
                      {selectedCourse.overriddenNone && (
                        <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-success-soft text-success">
                          معافیت صریح نظام
                        </span>
                      )}
                    </h5>
                    {(selectedCourse.prereqDnf || []).length === 0 ? (
                      <p className="text-[10.5px] text-neutral bg-base-500/10 p-2 rounded-xl">
                        {selectedCourse.overriddenNone
                          ? `مطابق ${uniMeta.rulesName}، این درس برای نظام شما فاقد پیش‌نیاز اعلام شده است.`
                          : 'پیش‌نیازی برای این درس ثبت نشده است.'}
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {selectedCourse.prereqDnf.map((cl, bIdx) => (
                          <div key={bIdx} className="p-2 rounded-xl bg-base-500/15 border border-base-500/25 space-y-1">
                            {selectedCourse.prereqDnf.length > 1 && (
                              <span className="text-[9.5px] font-black text-primary block">
                                شاخه {toFaDigits(bIdx + 1)} (هر کدام از شاخه‌ها کافی است):
                              </span>
                            )}
                            <div className="flex flex-wrap gap-1">
                              {cl.terms.map((t) => {
                                const peer = coursesByCode[t.code];
                                const isMet = peer?.eligibilityStatus === ELIGIBILITY_STATUS.PASSED;
                                return (
                                  <span
                                    key={`${t.code}:${t.mode}`}
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${
                                      isMet
                                        ? 'bg-success-soft text-success border-success/30'
                                        : 'bg-base text-base-content border-base-500/30'
                                    }`}
                                  >
                                    {toPersianCourseName(peer?.name || t.code)}
                                    {t.mode === REQUIREMENT_MODE.COREQ && ' (هم‌نیاز)'}
                                    {t.mode === REQUIREMENT_MODE.COREQ_ON_FAIL && ' (هم‌نیاز با ردی)'}
                                    {t.mode === REQUIREMENT_MODE.COREQ_ON_PREV_ATTEMPT && ' (هم‌نیاز با اخذ قبلی)'}
                                    {t.mode === REQUIREMENT_MODE.PASSED_OR_FAILED_IN_PAST && ' (اخذ قبلی)'}
                                    {t.mode === REQUIREMENT_MODE.STRICT_PASS_NO_WAIVER && ' (کنترل اکید)'}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* هم‌نیاز، متضاد و معادل */}
                  {(selectedCourse.coreqDnf?.length > 0 || selectedCourse.conflicts?.length > 0) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {selectedCourse.coreqDnf?.length > 0 && (
                        <div className="p-2.5 rounded-xl bg-base-500/15 border border-base-500/25">
                          <h6 className="text-[10.5px] font-black text-info mb-1">هم‌نیازها</h6>
                          <p className="text-[10px] text-base-content">
                            {selectedCourse.coreqDnf
                              .map((cl) => cl.terms.map((t) => coursesByCode[t.code]?.name || t.code).join(' و '))
                              .join(' یا ')}
                          </p>
                        </div>
                      )}
                      {selectedCourse.conflicts?.length > 0 && (
                        <div className="p-2.5 rounded-xl bg-base-500/15 border border-danger/35">
                          <h6 className="text-[10.5px] font-black text-danger mb-1">دروس متضاد</h6>
                          <p className="text-[10px] text-base-content">
                            {selectedCourse.conflicts.map((xc) => coursesByCode[xc]?.name || xc).join('، ')}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* معادل‌سازی و منبع آن */}
                  <div className="p-2.5 rounded-xl bg-base-500/15 border border-base-500/25 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h5 className="text-[11px] font-black text-base-content">معادل‌های درس</h5>
                      <div className="flex items-center gap-1.5">
                        {selectedCourse.equivSource === 'manual' && (
                          <button
                            type="button"
                            onClick={() => removeManualCourseEquivalence(selectedCourse)}
                            className="text-[10px] font-bold text-danger cursor-pointer"
                          >
                            حذف معادل دستی
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEquivSearchQuery('');
                            setEquivTargetCourse(selectedCourse);
                          }}
                          className="text-[10px] font-bold text-primary cursor-pointer"
                        >
                          + تطبیق دستی
                        </button>
                      </div>
                    </div>
                    {selectedCourse.equivInfo || selectedCourse.equivalents?.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {selectedCourse.equivInfo && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-primary-soft text-primary">
                            {toPersianCourseName(selectedCourse.equivInfo.targetName)} ({selectedCourse.equivInfo.source === 'report284' ? `رسمی ${uniMeta.chartCode}` : selectedCourse.equivInfo.source === 'manual' ? 'دستی' : `قانون ${uniMeta.rulesCode}`})
                          </span>
                        )}
                        {(selectedCourse.equivalents || []).map((eqCode) => (
                          <span key={eqCode} className="text-[10px] px-2 py-0.5 rounded-lg bg-base text-neutral border border-base-500/25">
                            {toPersianCourseName(coursesByCode[eqCode]?.name || eqCode)} ({toFaDigits(eqCode)})
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[10px] text-neutral">معادلی ثبت نشده است.</p>
                    )}
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* ۵. شیت افزودن درس دستی به چارت */}
        <AnimatePresence>
          {customCourseOpen && (
            <div className="fixed inset-0 z-[1120] flex items-end sm:items-center justify-center p-0 sm:p-4">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setCustomCourseOpen(false)}
                className="absolute inset-0 bg-black/75"
              />
              <motion.form
                initial={{ y: '100%', opacity: 0.4 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: '100%', opacity: 0.4 }}
                onSubmit={handleSubmitCustomCourse}
                className="relative z-10 w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-base border border-base-500/50 p-4 pb-[env(safe-area-inset-bottom,16px)] sm:pb-4 max-h-[92dvh] overflow-y-auto shadow-2xl space-y-3"
              >
                <div className="flex items-center justify-between pb-2 border-b border-base-500/30">
                  <h4 className="text-[13.5px] font-black text-base-content">افزودن درس دستی به چارت</h4>
                  <button
                    type="button"
                    onClick={() => setCustomCourseOpen(false)}
                    className="w-7 h-7 rounded-full bg-base-500/30 text-neutral grid place-items-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-2 text-[11.5px]">
                  <input
                    type="text"
                    required
                    value={customForm.name}
                    onChange={(e) => setCustomForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="نام درس (مثلاً طراحی الگوریتم)..."
                    className="w-full px-3 py-2 rounded-xl bg-base-500/20 border border-base-500/30 text-base-content"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={customForm.code}
                      onChange={(e) => setCustomForm((p) => ({ ...p, code: e.target.value }))}
                      placeholder="کد درس (اختیاری)"
                      className="w-full px-3 py-2 rounded-xl bg-base-500/20 border border-base-500/30 text-base-content"
                    />
                    <input
                      type="number"
                      min="0"
                      max="12"
                      step="1"
                      value={customForm.units}
                      onChange={(e) => setCustomForm((p) => ({ ...p, units: e.target.value }))}
                      placeholder="واحد"
                      className="w-full px-3 py-2 rounded-xl bg-base-500/20 border border-base-500/30 text-base-content"
                    />
                  </div>
                  <select
                    value={customForm.categoryName}
                    onChange={(e) => setCustomForm((p) => ({ ...p, categoryName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-base-500/20 border border-base-500/30 text-base-content"
                  >
                    <option value="">دسته پیش‌فرض</option>
                    {categories
                      .filter((c) => !c.isOutside)
                      .map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                  <input
                    type="text"
                    value={customForm.prereqText}
                    onChange={(e) => setCustomForm((p) => ({ ...p, prereqText: e.target.value }))}
                    placeholder="کد پیش‌نیازهای دستی (با کاما جدا کنید، اختیاری)"
                    className="w-full px-3 py-2 rounded-xl bg-base-500/20 border border-base-500/30 text-base-content"
                  />
                  <select
                    value={customForm.status}
                    onChange={(e) => setCustomForm((p) => ({ ...p, status: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-base-500/20 border border-base-500/30 text-base-content"
                  >
                    <option value="none">وضعیت خودکار (بر اساس پیش‌نیاز)</option>
                    <option value="passed">پاس‌شده (تیک دستی)</option>
                    <option value="enrolled">در حال اخذ ترم جاری</option>
                  </select>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-primary text-primary-content font-black text-[12px] cursor-pointer"
                >
                  افزودن به چارت
                </button>
              </motion.form>
            </div>
          )}
        </AnimatePresence>

        {/* ۶. شیت انتخاب درس کارنامه برای معادل دستی */}
        <AnimatePresence>
          {equivTargetCourse && (
            <div className="fixed inset-0 z-[1120] flex items-end sm:items-center justify-center p-0 sm:p-4">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setEquivTargetCourse(null)}
                className="absolute inset-0 bg-black/80"
              />
              <motion.div
                initial={{ y: '100%', opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: '100%', opacity: 0 }}
                className="relative z-10 w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-base border border-base-500/50 p-4 pb-[env(safe-area-inset-bottom,16px)] sm:pb-4 shadow-2xl max-h-[92dvh] flex flex-col space-y-3"
              >
                <div className="flex items-center justify-between pb-2 border-b border-base-500/30">
                  <div>
                    <h4 className="text-[13px] font-black text-base-content">انتخاب درس کارنامه برای معادل‌سازی</h4>
                    <p className="text-[10.5px] text-accent truncate max-w-[260px]">
                      معادل با: {toPersianCourseName(equivTargetCourse.name)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEquivTargetCourse(null)}
                    className="w-7 h-7 rounded-full bg-base-500/30 text-neutral grid place-items-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <input
                  type="text"
                  value={equivSearchQuery}
                  onChange={(e) => setEquivSearchQuery(e.target.value)}
                  placeholder="جستجو در نام یا کد درس‌های کارنامه..."
                  className="w-full px-3 py-2 rounded-xl bg-base-500/20 border border-base-500/30 text-[11.5px] text-base-content"
                />

                <div className="flex-1 overflow-y-auto space-y-1.5 no-scrollbar max-h-[48vh]">
                  {availableUserCourses.length > 0 ? (
                    availableUserCourses.map((uc, uidx) => (
                      <button
                        key={uc.code || uc.normalizedName || uidx}
                        type="button"
                        onClick={() => {
                          setManualCourseEquivalence(equivTargetCourse, uc);
                          setEquivTargetCourse(null);
                          showNotice('معادل دستی ثبت و گراف بازمحاسبه شد ✓', 'success');
                        }}
                        className="w-full p-2.5 rounded-xl bg-base-500/15 hover:bg-primary-soft border border-base-500/20 text-right flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-[11.5px] font-bold text-base-content truncate">
                            {toPersianCourseName(uc.name)}
                          </p>
                          <p className="text-[10px] text-neutral">
                            {uc.code ? `کد ${toFaDigits(uc.code)} · ` : ''}
                            {toFaDigits(uc.units || 3)} واحد
                          </p>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-success-soft text-success shrink-0">
                          {uc.gradeDisplay}
                        </span>
                      </button>
                    ))
                  ) : (
                    <p className="text-[11px] text-neutral text-center py-6">
                      درسی در کارنامه با این عبارت یافت نشد.
                    </p>
                  )}
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* ۷. پیش‌نمایش پوستر چارت */}
        <AnimatePresence>
          {posterPreview && (
            <div className="fixed inset-0 z-[1120] flex items-end sm:items-center justify-center p-0 sm:p-4">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setPosterPreview(null)}
                className="absolute inset-0 bg-black/80"
              />
              <motion.div
                initial={{ y: '25%', opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: '25%', opacity: 0 }}
                className="relative z-10 w-full max-w-[780px] rounded-t-3xl sm:rounded-3xl bg-base border border-base-500/50 p-4 pb-[env(safe-area-inset-bottom,16px)] sm:pb-4 shadow-2xl max-h-[92dvh] flex flex-col"
              >
                <div className="flex items-center justify-between pb-2.5 border-b border-base-500/30">
                  <h4 className="text-[13.5px] font-black text-base-content">
                    {posterPreview.layout === 'story' ? 'کارت استوری ۹:۱۶' : 'نقشه گراف کامل'} (
                    {toFaDigits(posterPreview.width || 2400)}×{toFaDigits(posterPreview.height || 1350)})
                  </h4>
                  <button
                    type="button"
                    onClick={() => setPosterPreview(null)}
                    className="w-7 h-7 rounded-full bg-base-500/30 text-neutral grid place-items-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* نوار کنترل فشرده پوستر */}
                <div className="flex flex-wrap items-center justify-between gap-2 py-2 border-b border-base-500/20 text-[10.5px] font-bold">
                  <div className="flex items-center gap-1 p-0.5 rounded-xl bg-base-500/20">
                    <button
                      type="button"
                      onClick={() => handleUpdatePosterOption({ layout: 'blueprint' })}
                      className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${
                        posterOptions.layout === 'blueprint'
                          ? 'bg-primary text-primary-content shadow-xs'
                          : 'text-neutral hover:text-base-content'
                      }`}
                    >
                      نقشه گراف کامل
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdatePosterOption({ layout: 'story' })}
                      className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${
                        posterOptions.layout === 'story'
                          ? 'bg-primary text-primary-content shadow-xs'
                          : 'text-neutral hover:text-base-content'
                      }`}
                    >
                      کارت استوری ۹:۱۶
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleUpdatePosterOption({ anonymous: !posterOptions.anonymous })}
                      className={`px-2.5 py-1 rounded-xl border cursor-pointer transition-colors ${
                        posterOptions.anonymous
                          ? 'bg-accent-soft text-accent border-accent/40'
                          : 'bg-base-500/15 text-neutral border-base-500/30 hover:text-base-content'
                      }`}
                    >
                      حالت ناشناس {posterOptions.anonymous ? '✓' : ''}
                    </button>

                    {posterOptions.layout === 'blueprint' && (
                      <button
                        type="button"
                        onClick={() => handleUpdatePosterOption({ highlightCritical: !posterOptions.highlightCritical })}
                        className={`px-2.5 py-1 rounded-xl border cursor-pointer transition-colors ${
                          posterOptions.highlightCritical
                            ? 'bg-primary-soft text-primary border-primary/40'
                            : 'bg-base-500/15 text-neutral border-base-500/30 hover:text-base-content'
                        }`}
                      >
                        مسیر بحرانی {posterOptions.highlightCritical ? '✓' : ''}
                      </button>
                    )}
                  </div>
                </div>

                <div className="relative flex-1 overflow-y-auto py-3">
                  {posterGenerating && (
                    <div className="absolute inset-0 z-10 bg-base/60 flex items-center justify-center rounded-2xl">
                      <span className="px-3 py-1.5 rounded-xl bg-base border border-base-500/40 text-[11px] font-bold text-primary flex items-center gap-1.5 shadow-lg">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>در حال بازطراحی پوستر...</span>
                      </span>
                    </div>
                  )}
                  <img
                    src={posterPreview.url}
                    alt="پوستر چارت تحصیلی سروستان"
                    className="w-full h-auto rounded-2xl border border-base-500/40 block"
                  />
                </div>
                {posterMsg && (
                  <p className="text-[11px] text-primary bg-primary-soft border border-primary/30 rounded-xl px-3 py-1.5 mb-2 text-center font-bold">
                    {posterMsg}
                  </p>
                )}
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-base-500/30">
                  <button
                    type="button"
                    onClick={handleSharePoster}
                    className="py-2 rounded-xl bg-primary text-primary-content font-bold text-[11.5px] flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>اشتراک</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadPoster}
                    className="py-2 rounded-xl bg-base-500/25 text-base-content border border-base-500/35 font-bold text-[11.5px] flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>دانلود</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyPoster}
                    className="py-2 rounded-xl bg-base-500/25 text-base-content border border-base-500/35 font-bold text-[11.5px] flex items-center justify-center gap-1 cursor-pointer"
                  >
                    {copiedPoster ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedPoster ? 'کپی شد' : 'کپی'}</span>
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
    </div>
  );

  if (typeof document === 'undefined') return modalContent;
  return createPortal(modalContent, document.body);
}
