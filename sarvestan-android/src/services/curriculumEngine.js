/**
 * موتور یکپارچه چارت تحصیلی (Facade روی هستهٔ خالص Canonical و آداپتورها)
 * ۱۰۰٪ پویا — هیچ دیتابیس استاتیک، نگاشت ترم هاردکد یا Map سراسری قابل میوتیشن ندارد.
 */

import { toPersianCourseName } from '../utils/faDigits.js';
import {
  ELIGIBILITY_STATUS,
  extractDigitsCode,
  normCanonicalText,
  normCourseTitleKey,
  evaluateCurriculum,
  validatePlannedBasket,
  computeTopologicalStages,
} from './curriculum/index.js';
import { adaptBehestan2ToCanonical } from './adapter/behestan2CurriculumAdapter.js';
import { adaptGolestan1ToCanonical } from './adapter/golestan1CurriculumAdapter.js';
import { getSnapshot, notifyStoreChange } from './behestan/store.js';
import { getSelectedUniversity, getUniversityName } from './behestan/session.js';
import { CURRICULUM_OVERRIDES_KEY } from '../constants/storageKeys.js';

export { computeTopologicalStages };

export function normName(name) {
  return normCanonicalText(name);
}

export function cleanPrereqText(text) {
  return normCanonicalText(text);
}

export function normSubjectKey(name) {
  return normCourseTitleKey(name);
}

export function resolveTotalDegreeCredits(
  profile = {},
  curriculumStats = null,
  passedAndEnrolled = 0,
  knownCategoryTotal = 0,
  curriculumReport = null,
) {
  const repReq = Number(curriculumReport?.totalUnitsRequired) || 0;
  if (repReq >= 25 && repReq <= 200) return Math.max(repReq, passedAndEnrolled);

  const profileReq = Number(profile?.totalUnitsRequired) || 0;
  if (profileReq >= 25 && profileReq <= 200) return Math.max(profileReq, passedAndEnrolled);

  const statsTotal = (curriculumStats?.byType || []).reduce(
    (s, x) => s + (Number(x.units) || parseFloat(x.units) || 0),
    0,
  );
  if (statsTotal > 0 && statsTotal >= passedAndEnrolled && statsTotal <= 200) {
    return statsTotal;
  }

  return Math.max(passedAndEnrolled, knownCategoryTotal, 0);
}

export const CATEGORY_COLORS = {
  پایه: 'primary',
  'دروس پایه': 'primary',
  'اصلی/پایه': 'primary',
  اصلی: 'accent',
  'دروس اصلی': 'accent',
  تخصصی: 'accent',
  'تخصصی الزامی': 'accent',
  'دروس تخصصی الزامی': 'accent',
  'دروس اصلی و تخصصی الزامی': 'accent',
  عمومی: 'info',
  'دروس عمومی': 'info',
  'دروس عمومی مشترک': 'info',
  سرویس: 'info',
  مهارتی: 'warning',
  'دروس مهارتی': 'warning',
  'دروس مهارتی و اشتغال‌پذیری': 'warning',
  'کارگاه آموزشی': 'warning',
  'تخصصی انتخابی': 'secondary',
  'دروس تخصصی انتخابی': 'secondary',
  'تخصصی اختیاری': 'secondary',
  اختیاری: 'secondary',
  'دروس اختیاری': 'secondary',
  سایر: 'neutral',
  'سایر دروس': 'neutral',
};

export function getCategoryColor(catName = '') {
  const norm = String(catName || '').trim();
  for (const [k, v] of Object.entries(CATEGORY_COLORS)) {
    if (norm === k || norm.includes(k)) return v;
  }
  return 'primary';
}

export const MANUAL_EQUIV_STORAGE_KEY = 'sarvestan_manual_equivalences';
export const CURRICULUM_OVERRIDES_STORAGE_KEY = CURRICULUM_OVERRIDES_KEY;

function safeReadLocal(key, fallback) {
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function getManualEquivalences() {
  return safeReadLocal(MANUAL_EQUIV_STORAGE_KEY, {});
}

export function saveManualEquivalences(map) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(MANUAL_EQUIV_STORAGE_KEY, JSON.stringify(map || {}));
    notifyStoreChange();
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sarvestan:curriculum-update'));
    }
  } catch (e) {
    console.error('[saveManualEquivalences error]', e);
  }
}

export function setManualCourseEquivalence(chartCourse, targetCourse) {
  if (!chartCourse || !targetCourse) return;
  const current = getManualEquivalences();
  const cKey = chartCourse.code ? String(chartCourse.code).trim() : normName(chartCourse.name);
  current[cKey] = {
    chartCode: chartCourse.code || null,
    chartName: chartCourse.name,
    targetCode: targetCourse.code || null,
    targetName: targetCourse.name || targetCourse.title,
    units: targetCourse.units || targetCourse.unit || chartCourse.units || 2,
    gradeDisplay: targetCourse.gradeDisplay || (targetCourse.grade ? String(targetCourse.grade) : 'قبول'),
    isPassed: targetCourse.isPassed !== false,
    termTaken: targetCourse.termTaken || targetCourse.termId || targetCourse.term || '',
    updatedAt: Date.now(),
  };
  saveManualEquivalences(current);
}

export function removeManualCourseEquivalence(chartCourse) {
  if (!chartCourse) return;
  const current = getManualEquivalences();
  const cKey = chartCourse.code ? String(chartCourse.code).trim() : normName(chartCourse.name);
  delete current[cKey];
  if (chartCourse.code) delete current[String(chartCourse.code).trim()];
  if (chartCourse.name) delete current[normName(chartCourse.name)];
  saveManualEquivalences(current);
}

// ── مدیریت لایه غیرمخرب ویرایش دستی چارت (تیک دستی، درس دستی، انتخابی پین‌شده) ──

const createDefaultOverrides = () => ({
  statusOverrides: {},
  customCourses: [],
  pinnedElectiveCodes: [],
  categoryOverrides: {},
});

export function getCurriculumOverrides() {
  const raw = safeReadLocal(CURRICULUM_OVERRIDES_STORAGE_KEY, null);
  if (!raw || typeof raw !== 'object') return createDefaultOverrides();
  return {
    statusOverrides: raw.statusOverrides && typeof raw.statusOverrides === 'object' ? { ...raw.statusOverrides } : {},
    customCourses: Array.isArray(raw.customCourses) ? [...raw.customCourses] : [],
    pinnedElectiveCodes: Array.isArray(raw.pinnedElectiveCodes) ? [...raw.pinnedElectiveCodes] : [],
    categoryOverrides: raw.categoryOverrides && typeof raw.categoryOverrides === 'object' ? { ...raw.categoryOverrides } : {},
  };
}

export function saveCurriculumOverrides(overrides) {
  if (typeof localStorage === 'undefined') return;
  try {
    const clean = {
      statusOverrides: overrides?.statusOverrides || {},
      customCourses: Array.isArray(overrides?.customCourses) ? overrides.customCourses : [],
      pinnedElectiveCodes: Array.isArray(overrides?.pinnedElectiveCodes) ? overrides.pinnedElectiveCodes : [],
      categoryOverrides: overrides?.categoryOverrides || {},
      updatedAt: Date.now(),
    };
    localStorage.setItem(CURRICULUM_OVERRIDES_STORAGE_KEY, JSON.stringify(clean));
    notifyStoreChange();
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sarvestan:curriculum-update'));
    }
  } catch (e) {
    console.error('[saveCurriculumOverrides error]', e);
  }
}

export function setCourseStatusOverride(courseCode, status) {
  const key = String(courseCode || '').trim();
  if (!key) return;
  const cur = getCurriculumOverrides();
  if (status === 'passed' || status === 'enrolled') {
    cur.statusOverrides[key] = status;
  } else {
    delete cur.statusOverrides[key];
  }
  saveCurriculumOverrides(cur);
}

export function clearCourseStatusOverride(courseCode) {
  setCourseStatusOverride(courseCode, null);
}

export function addCustomCurriculumCourse(courseObj) {
  if (!courseObj?.name) return;
  const cur = getCurriculumOverrides();
  const code = courseObj.code ? String(courseObj.code).trim() : `MANUAL_${Date.now()}`;
  cur.customCourses = [
    ...cur.customCourses.filter((c) => c.code !== code),
    {
      code,
      name: String(courseObj.name).trim(),
      units: Number(courseObj.units) || 3,
      categoryName: courseObj.categoryName || '',
      prereqCodes: Array.isArray(courseObj.prereqCodes) ? courseObj.prereqCodes : [],
      status: courseObj.status || 'none',
    },
  ];
  saveCurriculumOverrides(cur);
}

export function removeCustomCurriculumCourse(courseCode) {
  const key = String(courseCode || '').trim();
  if (!key) return;
  const cur = getCurriculumOverrides();
  cur.customCourses = cur.customCourses.filter((c) => c.code !== key);
  delete cur.statusOverrides[key];
  saveCurriculumOverrides(cur);
}

export function togglePinnedElective(courseCode) {
  const key = extractDigitsCode(courseCode) || String(courseCode || '').trim();
  if (!key) return;
  const cur = getCurriculumOverrides();
  const set = new Set(cur.pinnedElectiveCodes);
  if (set.has(key)) set.delete(key);
  else set.add(key);
  cur.pinnedElectiveCodes = [...set];
  saveCurriculumOverrides(cur);
}

export function setCourseCategoryOverride(courseCode, categoryName) {
  const key = extractDigitsCode(courseCode) || String(courseCode || '').trim();
  if (!key) return;
  const cur = getCurriculumOverrides();
  if (!cur.categoryOverrides || typeof cur.categoryOverrides !== 'object') {
    cur.categoryOverrides = {};
  }
  const cat = String(categoryName || '').trim();
  if (cat) {
    cur.categoryOverrides[key] = cat;
  } else {
    delete cur.categoryOverrides[key];
  }
  saveCurriculumOverrides(cur);
}

export function resetAllCurriculumOverrides() {
  saveCurriculumOverrides(createDefaultOverrides());
}

function adaptManualEquivObject(rawManual) {
  if (!rawManual) return [];
  if (Array.isArray(rawManual)) return rawManual;
  if (typeof rawManual === 'object') {
    return Object.entries(rawManual).map(([k, v]) => {
      if (v && typeof v === 'object') {
        return {
          courseCode: v.chartCode || k,
          courseName: v.chartName || k,
          equivCode: v.targetCode || '',
          equivName: v.targetName || '',
        };
      }
      return { courseCode: k, equivCode: String(v || '') };
    });
  }
  return [];
}

export function resolveLivePrereq(code, name = '', livePrereqGraph = null) {
  const graph = livePrereqGraph || (typeof window !== 'undefined' ? getSnapshot()?.prereqGraph : null);
  if (!graph?.byCode) return null;
  const normCode = extractDigitsCode(code);
  if (normCode && graph.byCode[normCode]) return graph.byCode[normCode];
  const normTitle = normCanonicalText(name);
  if (normTitle && graph.byName) {
    for (const [k, mappedCode] of Object.entries(graph.byName)) {
      if (normCanonicalText(k) === normTitle && graph.byCode[mappedCode]) {
        return graph.byCode[mappedCode];
      }
    }
  }
  return null;
}

/**
 * تبدیل خروجی Canonical به ساختار سازگار با مصرف‌کنندگان قدیمی و جدید UI
 */
export function buildCurriculumState(
  userCourses = [],
  profile = {},
  curriculumStats = null,
  curriculumReport = null,
  extraOptions = null,
  livePrereqGraph = null,
) {
  const snap = typeof window !== 'undefined' ? (getSnapshot() || {}) : {};
  const isLegacyManualOverride =
    extraOptions &&
    typeof extraOptions === 'object' &&
    !('report107Index' in extraOptions) &&
    !('qrResolvedRules' in extraOptions) &&
    !('prereqGraph' in extraOptions) &&
    !('mode' in extraOptions) &&
    !('curriculumOverrides' in extraOptions) &&
    !('manualEquivalences' in extraOptions);

  const opts = isLegacyManualOverride ? {} : (extraOptions || {});
  const manualEquivSource = isLegacyManualOverride
    ? extraOptions
    : (opts.manualEquivalences ?? getManualEquivalences());
  const curriculumOverrides =
    opts.curriculumOverrides !== undefined ? opts.curriculumOverrides : (snap.curriculumOverrides ?? getCurriculumOverrides());
  const resolvedPrereqGraph =
    livePrereqGraph !== undefined && livePrereqGraph !== null
      ? livePrereqGraph
      : (opts.prereqGraph !== undefined ? opts.prereqGraph : snap.prereqGraph);

  const uniId = opts.universityId || profile?.university || getSelectedUniversity() || 'kntu';

  const canonicalInput =
    uniId === 'iust' && !curriculumReport
      ? adaptGolestan1ToCanonical({
          courses: userCourses,
          schedule: opts.schedule ?? snap.schedule ?? null,
          curriculumStats,
          profile,
          universityId: 'iust',
        })
      : adaptBehestan2ToCanonical({
          curriculumReport,
          report107Index: opts.report107Index !== undefined ? opts.report107Index : snap.report107Index,
          prereqGraph: resolvedPrereqGraph,
          qrResolvedRules: opts.qrResolvedRules !== undefined ? opts.qrResolvedRules : snap.qrResolvedRules,
          courses: userCourses,
          reg77: opts.reg77 !== undefined ? opts.reg77 : snap.reg77,
          schedule: opts.schedule !== undefined ? opts.schedule : snap.schedule,
          curriculumStats,
          profile,
          universityId: uniId,
        });

  const evalResult = evaluateCurriculum({
    ...canonicalInput,
    profile,
    manualEquivalences: adaptManualEquivObject(manualEquivSource),
    curriculumOverrides,
    options: {
      mode: opts.mode || 'current',
      plannedCodes: opts.plannedCodes || [],
      includeElectivesInDag: Boolean(opts.includeElectivesInDag),
    },
  });

  // نگاشت فیلدهای سازگار با کامپوننت‌های UI و پوستر تصویری
  const allCourses = [];
  const manualEquivEntries = adaptManualEquivObject(manualEquivSource);
  const manualByChart = new Map();
  for (const me of manualEquivEntries) {
    const ck = extractDigitsCode(me.courseCode) || normName(me.courseName || '');
    if (ck) manualByChart.set(ck, me);
  }

  const decorateCourse = (c, catName = '') => {
    const termPrereqs = [];
    const seenPrereqCodes = new Set();
    for (const cl of c.prereqDnf || []) {
      for (const t of cl.terms || []) {
        if (seenPrereqCodes.has(t.code)) continue;
        seenPrereqCodes.add(t.code);
        termPrereqs.push({
          code: t.code,
          name: evalResult.coursesByCode[t.code]?.name || t.code,
          mode: t.mode,
          isPassed: evalResult.coursesByCode[t.code]?.status === ELIGIBILITY_STATUS.PASSED,
        });
      }
    }

    const legacyStatus =
      c.status === ELIGIBILITY_STATUS.PASSED || c.status === ELIGIBILITY_STATUS.ENROLLED
        ? c.status
        : c.status === ELIGIBILITY_STATUS.LOCKED || c.status === ELIGIBILITY_STATUS.CONFLICTED
        ? 'locked'
        : 'available';

    const bestGrade = c.historySummary?.bestGrade ?? null;
    const gradeDisplay =
      bestGrade != null
        ? String(bestGrade)
        : c.status === ELIGIBILITY_STATUS.PASSED
        ? (c.assumedPassed ? 'فرضی ترم بعد' : 'قبول')
        : null;

    const manualHit = manualByChart.get(c.code) || manualByChart.get(normName(c.name || ''));
    const officialEq = (curriculumReport?.officialEquivalences || []).find(
      (eq) => eq.courseCode === c.code,
    );
    const hasEquiv = Boolean(manualHit || officialEq || c.isPassedViaEquiv || (c.equivalents && c.equivalents.length));
    const equivSource = manualHit ? 'manual' : officialEq ? 'report284' : (c.equivalents?.length ? 'report107' : null);
    const equivInfo = manualHit
      ? {
          chartCode: c.code,
          chartName: c.name,
          targetCode: manualHit.equivCode,
          targetName: manualHit.equivName || evalResult.coursesByCode[manualHit.equivCode]?.name || manualHit.equivCode,
          source: 'manual',
        }
      : officialEq
      ? {
          chartCode: c.code,
          chartName: c.name,
          targetCode: officialEq.equivCode,
          targetName: officialEq.equivName || evalResult.coursesByCode[officialEq.equivCode]?.name || officialEq.equivCode,
          source: 'report284',
        }
      : c.matchedPassedCode && c.matchedPassedCode !== c.code
      ? {
          chartCode: c.code,
          chartName: c.name,
          targetCode: c.matchedPassedCode,
          targetName: evalResult.coursesByCode[c.matchedPassedCode]?.name || c.matchedPassedCode,
          source: 'report107',
        }
      : null;

    return {
      ...c,
      category: catName || c.categoryTitles?.[0] || c.courseType || 'درس دانشگاهی',
      eligibilityStatus: c.status,
      status: legacyStatus,
      grade: bestGrade,
      gradeDisplay,
      isEquivalent: hasEquiv,
      equivSource,
      equivInfo,
      prerequisites: termPrereqs,
      prereqDisplay: c.displayExpression || '',
    };
  };

  const enhancedCoursesByCode = {};
  for (const [cCode, c] of Object.entries(evalResult.coursesByCode)) {
    enhancedCoursesByCode[cCode] = decorateCourse(c);
  }

  const seenAllCodes = new Set();
  const categories = evalResult.categories.map((cat) => {
    const coursesMapped = (cat.courses || []).map((c) => {
      const uiCourse = decorateCourse(enhancedCoursesByCode[c.code] || c, cat.name);
      enhancedCoursesByCode[c.code] = uiCourse;
      if (!seenAllCodes.has(uiCourse.code)) {
        seenAllCodes.add(uiCourse.code);
        allCourses.push(uiCourse);
      }
      return uiCourse;
    });

    return {
      ...cat,
      title: cat.name,
      courses: coursesMapped,
    };
  });

  const outsideProgramCourses = (evalResult.outsideProgramCourses || []).map((c) => {
    const catLabel = c.isElectiveCandidate ? 'انتخابی دانشکده' : 'خارج از سرفصل مصوب';
    const uiCourse = decorateCourse(enhancedCoursesByCode[c.code] || c, catLabel);
    enhancedCoursesByCode[c.code] = uiCourse;
    if (!seenAllCodes.has(uiCourse.code)) {
      seenAllCodes.add(uiCourse.code);
      allCourses.push(uiCourse);
    }
    return uiCourse;
  });

  const decoratedBuckets = {};
  for (const [bKey, bList] of Object.entries(evalResult.eligibilityBuckets || {})) {
    decoratedBuckets[bKey] = (bList || []).map((c) => enhancedCoursesByCode[c.code] || decorateCourse(c));
  }

  const normalizedUserCourses = (userCourses || [])
    .filter((c) => c && c.name)
    .map((c) => ({
      code: extractDigitsCode(c.code) || c.code || null,
      name: c.name,
      normalizedName: normName(c.name),
      units: Number(c.units) || 3,
      gradeDisplay: c.grade != null && c.grade !== '' && c.grade !== 'ـ' ? String(c.grade) : (c.passed ? 'قبول' : 'در حال اخذ'),
      isPassed: Boolean(c.passed || Number(c.grade) >= 10),
      termTaken: c.termId || '',
    }));

  const inProgramPassedCredits = evalResult.meta.passedUnits || 0;
  const outsidePassedCredits = evalResult.meta.outsidePassedUnits || 0;
  const totalTranscriptPassedCredits =
    evalResult.meta.totalTranscriptPassedUnits ?? inProgramPassedCredits + outsidePassedCredits;
  const passedCredits = totalTranscriptPassedCredits;
  const enrolledCredits = evalResult.meta.enrolledUnits || 0;
  const inProgramEnrolledCredits = evalResult.meta.inProgramEnrolledUnits ?? 0;
  const outsideEnrolledCredits = evalResult.meta.outsideEnrolledUnits ?? 0;
  const assumedInProgramUnits = evalResult.meta.assumedInProgramUnits ?? 0;
  const assumedOutsideUnits = evalResult.meta.assumedOutsideUnits || 0;
  const assumedPassedUnits =
    evalResult.meta.assumedPassedUnits ?? assumedInProgramUnits + assumedOutsideUnits;
  const totalCredits = resolveTotalDegreeCredits(
    profile,
    curriculumStats,
    passedCredits + enrolledCredits,
    evalResult.meta.totalUnitsRequired,
    curriculumReport,
  );
  const remainingCredits = Math.max(0, totalCredits - passedCredits - enrolledCredits);
  const progressPercent = totalCredits > 0 ? Math.min(100, Math.round((passedCredits / totalCredits) * 100)) : 0;

  return {
    // قرارداد کامل جدید (فاز ۲ و ۳)
    ...evalResult,
    coursesByCode: enhancedCoursesByCode,
    categories,
    outsideProgramCourses,
    eligibilityBuckets: decoratedBuckets,
    allCourses,
    userCourses: normalizedUserCourses,
    // فیلدهای سازگار با UI / پوستر / مشاور هوش مصنوعی
    degreeTitle: toPersianCourseName(
      profile?.major ? `${profile.major} — ${profile.degree || 'کارشناسی'}` : 'برنامه آموزشی دانشجو',
    ),
    university: profile?.universityName || profile?.university || getUniversityName(uniId),
    studentName: profile?.fullName || curriculumReport?.fullName || '',
    studentId: profile?.studentId || curriculumReport?.studentId || '',
    gpa: profile?.gpa ?? curriculumReport?.gpa ?? null,
    totalCredits,
    inProgramPassedCredits,
    passedCredits,
    outsidePassedCredits,
    totalTranscriptPassedCredits,
    enrolledCredits,
    inProgramEnrolledCredits,
    outsideEnrolledCredits,
    assumedPassedUnits,
    assumedInProgramUnits,
    assumedOutsideUnits,
    remainingCredits,
    progressPercent,
    availableCount:
      evalResult.eligibilityBuckets.available.length +
      evalResult.eligibilityBuckets.availableWithCoreq.length +
      evalResult.eligibilityBuckets.availableViaFailedPrereq.length,
    lockedCount: evalResult.eligibilityBuckets.locked.length + evalResult.eligibilityBuckets.conflicted.length,
    passedCount: evalResult.eligibilityBuckets.passed.length,
    semesters: [],
    activeEquivalences: adaptManualEquivObject(manualEquivSource),
    manualEquivalences: manualEquivSource,
    curriculumOverrides,
    validateBasket: (plannedCodes) => validatePlannedBasket(evalResult, plannedCodes),
  };
}
