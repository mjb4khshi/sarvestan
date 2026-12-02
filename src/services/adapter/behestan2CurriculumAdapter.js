/**
 * آداپتور بهستان ۲.۰ -> قراردادهای استاندارد Canonical (مستقل از هستهٔ چارت)
 * مسئول تبدیل گزارش ۲۸۴، ایندکس ۱۰۷، اسنپ‌شات QR، سوابق F1825 و ترم جاری ۸۸/۷۷
 */

import {
  REQUIREMENT_MODE,
  extractDigitsCode,
  normCanonicalText,
  toAsciiDigits,
} from '../curriculum/canonicalSchema.js';
import { computeStaleOrMissingFaculties107 } from '../behestan/sharedReportParsers.js';

function getPassThreshold(profile = {}) {
  const level = normCanonicalText(profile?.level || '');
  if (/دکتری|phd|doctor/i.test(level)) return 14;
  if (/ارشد|کارشناسی\s*ارشد|master/i.test(level)) return 12;
  return 10;
}

/**
 * استخراج خودکار پیشوند ۲رقمی دانشکده‌های مورد نیاز از ۲۸۴ + کارنامه + ترم جاری + L4
 */
export function extractRequiredFacultyCodes({
  curriculumReport = null,
  courses = [],
  reg77 = null,
  schedule = null,
  profile = {},
} = {}) {
  const faculties = new Set();
  const addCode = (raw) => {
    const c = extractDigitsCode(raw);
    if (c.length >= 2) faculties.add(c.slice(0, 2));
  };

  if (curriculumReport?.programSignature?.facultyCode) {
    const fc = toAsciiDigits(curriculumReport.programSignature.facultyCode).replace(/[^\d]/g, '').slice(0, 2);
    if (/^\d{2}$/.test(fc) && fc !== '00') faculties.add(fc);
  }

  for (const cat of curriculumReport?.categories || []) {
    for (const c of cat?.courses || []) {
      addCode(c?.code);
      if (c?.equivCode) addCode(c.equivCode);
    }
  }
  for (const c of courses || []) addCode(c?.code);
  for (const c of reg77?.courses || []) addCode(c?.code);
  if (schedule && typeof schedule === 'object') {
    for (const list of Object.values(schedule)) {
      if (!Array.isArray(list)) continue;
      for (const c of list) addCode(c?.code);
    }
  }
  if (profile?.facultyCode) {
    const fc = toAsciiDigits(profile.facultyCode).replace(/[^\d]/g, '').slice(0, 2);
    if (/^\d{2}$/.test(fc) && fc !== '00') faculties.add(fc);
  }

  return [...faculties].sort();
}

function inferFallbackSignature(curriculumReport, courses = [], profile = {}) {
  if (curriculumReport?.programSignature?.programCode) {
    return curriculumReport.programSignature;
  }

  const freq = new Map();
  for (const cat of curriculumReport?.categories || []) {
    for (const c of cat?.courses || []) {
      const code = extractDigitsCode(c?.code);
      if (code.length >= 2) {
        const fc = code.slice(0, 2);
        freq.set(fc, (freq.get(fc) || 0) + 1);
      }
    }
  }
  let topFaculty = '00';
  let topCount = 0;
  for (const [fc, cnt] of freq.entries()) {
    if (cnt > topCount) {
      topFaculty = fc;
      topCount = cnt;
    }
  }

  let entryTerm = 0;
  const termNums = (courses || [])
    .map((c) => parseInt(toAsciiDigits(c?.termId || '').replace(/[^\d]/g, ''), 10))
    .filter((n) => n >= 3800 && n <= 4999);
  if (termNums.length) {
    entryTerm = Math.min(...termNums);
  } else {
    const sid = toAsciiDigits(curriculumReport?.studentId || profile?.studentId || '');
    const m = sid.match(/^(\d{3})/);
    if (m) entryTerm = Number(`${m[1]}1`);
  }

  const lvlNorm = normCanonicalText(profile?.level || '');
  const level = /ارشد|کارشناسی\s*ارشد/.test(lvlNorm) ? '5' : /دکتری/.test(lvlNorm) ? '7' : '3';

  return {
    raw: '',
    level,
    shift: '0',
    programCode: `${topFaculty}0000`,
    deptCode: `${topFaculty}0`,
    facultyCode: topFaculty,
    entryTerm,
    applyTerm: entryTerm,
  };
}

/**
 * تبدیل گزارش ۲۸۴ (یا آمار F1814 در غیاب ۲۸۴) به CanonicalCurriculumBlueprint
 */
export function adaptBlueprint({ curriculumReport = null, curriculumStats = null, courses = [], profile = {}, universityId = 'kntu' } = {}) {
  const signature = inferFallbackSignature(curriculumReport, courses, profile);

  if (curriculumReport && Array.isArray(curriculumReport.categories) && curriculumReport.categories.length > 0) {
    return {
      sourceType: 'blueprint_284',
      universityId,
      signature,
      totalUnitsRequired: Number(curriculumReport.totalUnitsRequired) || 0,
      categories: curriculumReport.categories.map((cat, idx) => ({
        id: `cat-${idx}`,
        name: cat.title || `دسته ${idx + 1}`,
        minCourses: Number(cat.minCourses) || 0,
        maxCourses: Number(cat.maxCourses) || Number(cat.minCourses) || 0,
        passedCourses: Number(cat.passedCourses) || 0,
        minUnits: Number(cat.minUnits) || 0,
        maxUnits: Number(cat.maxUnits) || Number(cat.minUnits) || 0,
        passedUnits: Number(cat.passedUnits) || 0,
        isOutside: Boolean(cat.isOutside),
        isElectivePoolOnly: Boolean(cat.isElectivePoolOnly),
        courses: (cat.courses || []).map((c) => ({
          code: extractDigitsCode(c.code),
          name: c.name || '',
          units: Number(c.units) || 0,
          passedInBlueprint: Boolean(c.isPassed),
          statusText: c.kind || c.status || '',
          officialEquivCode: c.equivCode ? extractDigitsCode(c.equivCode) : null,
          officialEquivName: c.equivName || '',
        })),
      })),
      officialEquivalences: curriculumReport.officialEquivalences || [],
      meta: {
        studentId: curriculumReport.studentId || profile?.studentId || '',
        fullName: curriculumReport.fullName || profile?.fullName || '',
        advisor: curriculumReport.advisor || profile?.advisor || '',
        gpa: curriculumReport.gpa ?? profile?.gpa ?? null,
        fetchedAt: curriculumReport.fetchedAt || null,
      },
    };
  }

  // Fallback بدون ۲۸۴: صرفاً اگر آمار سرفصل F1814 موجود بود
  const byType = Array.isArray(curriculumStats?.byType) ? curriculumStats.byType : [];
  if (byType.length > 0) {
    const totalFromStats = byType.reduce((sum, x) => sum + (Number(x.units) || parseFloat(x.units) || 0), 0);
    return {
      sourceType: 'stats_only',
      universityId,
      signature,
      totalUnitsRequired: Number(profile?.totalUnitsRequired) || totalFromStats || 0,
      categories: byType.map((t, idx) => ({
        id: `stats-${idx}`,
        name: t.type || t.title || `بخش ${idx + 1}`,
        minCourses: 0,
        maxCourses: 0,
        passedCourses: Number(t.count) || 0,
        minUnits: Number(t.units) || 0,
        maxUnits: Number(t.units) || 0,
        passedUnits: Number(t.units) || 0,
        isOutside: false,
        isElectivePoolOnly: false,
        courses: [],
      })),
      officialEquivalences: [],
      meta: {
        studentId: profile?.studentId || '',
        fullName: profile?.fullName || '',
        advisor: profile?.advisor || '',
        gpa: profile?.gpa ?? null,
        fetchedAt: null,
      },
    };
  }

  return {
    sourceType: 'none',
    universityId,
    signature,
    totalUnitsRequired: Number(profile?.totalUnitsRequired) || 0,
    categories: [],
    officialEquivalences: [],
    meta: {
      studentId: profile?.studentId || '',
      fullName: profile?.fullName || '',
      advisor: '',
      gpa: profile?.gpa ?? null,
      fetchedAt: null,
    },
  };
}

function buildCatalogFromLivePrereqGraph(prereqGraph, curriculumReport = null) {
  if (!prereqGraph?.byCode || typeof prereqGraph.byCode !== 'object') return null;
  const entries = Object.entries(prereqGraph.byCode);
  if (!entries.length) return null;

  const universalScope = {
    raw: '0_0_000000',
    level: '0',
    shift: '0',
    programCode: '000000',
    entryTerm: 0,
    applyTerm: 0,
  };
  const makeRule = (relType, targetsList, isCoreq = false) => ({
    relType,
    scope: universalScope,
    isExplicitNone: false,
    strictNoWaiver: false,
    targets: (targetsList || [])
      .map((target) => ({
        code: extractDigitsCode(target?.code),
        name: target?.name || '',
        mode: isCoreq ? REQUIREMENT_MODE.COREQ : REQUIREMENT_MODE.PASS_REQUIRED,
      }))
      .filter((t) => t.code),
  });

  const mergedCourses = {};
  for (const [rawCode, node] of entries) {
    const code = extractDigitsCode(node?.code || rawCode);
    if (!code) continue;
    const rules = [];
    if (node?.prereqs?.length) {
      const r = makeRule('prereq', node.prereqs, false);
      if (r.targets.length) rules.push(r);
    }
    if (node?.coreqs?.length) {
      const r = makeRule('coreq', node.coreqs, true);
      if (r.targets.length) rules.push(r);
    }
    if (node?.equivalences?.length) {
      const r = makeRule('equiv', node.equivalences, false);
      if (r.targets.length) rules.push(r);
    }
    if (node?.conflicts?.length) {
      const r = makeRule('conflict', node.conflicts, false);
      if (r.targets.length) rules.push(r);
    }
    mergedCourses[code] = {
      code,
      name: node?.name || '',
      units: Number(node?.units) || 0,
      courseType: node?.type || '',
      isElectiveCandidate: /انتخابی|اختیاری/.test(normCanonicalText(node?.type || '')),
      rules,
    };
  }

  // Fallback تطبیق نام از byName برای دروس چارت که کد متفاوتی دارند
  if (prereqGraph.byName && curriculumReport?.categories) {
    const normByName = new Map();
    for (const [k, mappedCode] of Object.entries(prereqGraph.byName)) {
      const nk = normCanonicalText(k);
      if (nk && mergedCourses[extractDigitsCode(mappedCode)]) {
        normByName.set(nk, extractDigitsCode(mappedCode));
      }
    }
    for (const cat of curriculumReport.categories) {
      for (const c of cat?.courses || []) {
        const cc = extractDigitsCode(c?.code);
        if (!cc || mergedCourses[cc]) continue;
        const matchedCode = normByName.get(normCanonicalText(c?.name || ''));
        if (matchedCode && mergedCourses[matchedCode]) {
          mergedCourses[cc] = { ...mergedCourses[matchedCode], code: cc };
        }
      }
    }
  }

  return mergedCourses;
}

/**
 * تبدیل ایندکس ۱۰۷، گراف زنده (۲۷۱/۱۲۲۵) یا اسنپ‌شات QR به CanonicalRuleCatalog
 */
export function adaptRuleCatalog({
  report107Index = null,
  prereqGraph = null,
  curriculumReport = null,
  qrResolvedRules = null,
  requiredFaculties = [],
  universityId = 'kntu',
} = {}) {
  const hasLive107 =
    report107Index &&
    report107Index.schemaVersion === 1 &&
    report107Index.universityId === universityId &&
    report107Index.faculties &&
    Object.keys(report107Index.faculties).length > 0;

  if (hasLive107) {
    const mergedCourses = {};
    const fetchedScopes = [];
    let maxFetchedAt = 0;

    for (const [fc, bucket] of Object.entries(report107Index.faculties || {})) {
      fetchedScopes.push(fc);
      if ((bucket?.fetchedAt || 0) > maxFetchedAt) maxFetchedAt = bucket.fetchedAt;
      for (const [code, entry] of Object.entries(bucket?.courses || {})) {
        mergedCourses[code] = entry;
      }
    }

    const missingScopes = computeStaleOrMissingFaculties107(report107Index, requiredFaculties, {
      universityId,
      ttlMs: Number.MAX_SAFE_INTEGER, // فقط غایب‌ها به عنوان missing گزارش می‌شوند
    });

    return {
      mode: 'full_catalog',
      fetchedScopes: fetchedScopes.sort(),
      missingScopes,
      fetchedAt: maxFetchedAt || null,
      courses: mergedCourses,
    };
  }

  const liveCourses = buildCatalogFromLivePrereqGraph(prereqGraph, curriculumReport);
  if (liveCourses) {
    return {
      mode: 'full_catalog',
      fetchedScopes: ['live_prereq'],
      missingScopes: [],
      fetchedAt: prereqGraph?.fetchedAt || null,
      courses: liveCourses,
    };
  }

  if (qrResolvedRules && qrResolvedRules.v === 1 && qrResolvedRules.rbc) {
    return {
      mode: 'resolved_snapshot',
      fetchedScopes: Array.isArray(qrResolvedRules.fs) ? qrResolvedRules.fs : [],
      missingScopes: Array.isArray(qrResolvedRules.ms) ? qrResolvedRules.ms : [],
      fetchedAt: qrResolvedRules.at || null,
      resolvedByCourse: qrResolvedRules.rbc || {},
      electiveSummaries: Array.isArray(qrResolvedRules.el)
        ? qrResolvedRules.el.map((item) =>
            Array.isArray(item)
              ? {
                  code: String(item[0] || ''),
                  name: item[1] || '',
                  units: Number(item[2]) || 0,
                  courseType: item[3] || '',
                }
              : item,
          )
        : [],
      extraNames: qrResolvedRules.en || {},
    };
  }

  return {
    mode: 'none',
    fetchedScopes: [],
    missingScopes: [...requiredFaculties],
    fetchedAt: null,
    courses: {},
  };
}

/**
 * تشخیص دروس غیررسمی/فرضی برنامه هفتگی (حل تمرین یا دروس دستی اضافه شده توسط کاربر)
 * این موارد نباید به چارت رسمی یا لیست دروس خارج از برنامه وارد شوند
 */
export function isNonAcademicScheduleRow(c) {
  if (!c) return true;
  const idStr = String(c.id || '');
  if (idStr.startsWith('ta_') || idStr.startsWith('custom_c_')) return true;
  if (c.classType === 'ta' || c.category === 'ta' || c.customAdded === true) return true;
  if (/حل\s*تمرین/.test(normCanonicalText(c.name || c.title || ''))) return true;
  return false;
}

/**
 * طبقه‌بندی تلاش‌های F1825 و ترم جاری ۸۸/۷۷ به CanonicalTranscriptHistory
 */
export function adaptTranscriptHistory({ courses = [], reg77 = null, schedule = null, profile = {} } = {}) {
  const passThreshold = getPassThreshold(profile);
  const attempts = [];

  const classifyCourseRow = (c, defaultEnrolled = false) => {
    if (isNonAcademicScheduleRow(c)) return null;
    const code = extractDigitsCode(c?.code);
    if (!code && !c?.name) return null;

    const rawSt = normCanonicalText(`${c?.regStatus || ''} ${c?.status || ''} ${c?.gradeMode || ''}`);
    const regSt = String(c?.regStatus || '').toLowerCase();

    // ۱. حذف اضطراری / پزشکی / تک‌درس -> هرگز جزو مردودی یا قبولی نیست
    if (
      regSt === 'dropped' ||
      /حذف\s*اضطرار|حذف\s*پزشک|حذف\s*تک|حذف\s*شده|حذف\s*ايثار|حذف\s*ایثار|cancell?ed|dropped|\bW\b/i.test(rawSt)
    ) {
      return { code, status: 'dropped', grade: null };
    }

    // ۲. لیست انتظار -> در انتظار تایید، نه اخذ قطعی
    if (regSt === 'waitlist' || /انتظار|wait\s*list|waitlist/.test(rawSt)) {
      return { code, status: 'pending', grade: null };
    }

    // ۳. استخراج نمره عددی (در صورت وجود)
    const rawGrade = toAsciiDigits(String(c?.grade ?? '')).trim();
    const numericMatch = rawGrade.match(/(\d+(?:\.\d+)?)/);
    const grade = numericMatch ? parseFloat(numericMatch[1]) : null;
    const hasNumericGrade = grade !== null && Number.isFinite(grade);

    // ۴. مردودی صریح یا نمره زیر حد قبولی
    if (
      /مردود|رد(?!\s*شدنی)|ناقبول|غایب\s*در\s*جلسه|عدم\s*کسب/.test(rawSt) ||
      (hasNumericGrade && grade < passThreshold)
    ) {
      return { code, status: 'failed', grade: hasNumericGrade ? grade : null };
    }

    // ۵. قبولی صریح یا نمره >= حد قبولی
    if (
      c?.passed === true ||
      regSt === 'passed' ||
      /قبول|گذرانده|معاف|معادل|تایید/.test(rawSt) ||
      (hasNumericGrade && grade >= passThreshold)
    ) {
      return { code, status: 'passed', grade: hasNumericGrade ? grade : null };
    }

    // ۶. در حال اخذ ترم جاری
    if (
      defaultEnrolled ||
      c?.isRegistration === true ||
      c?.onSchedule === true ||
      regSt === 'registered' ||
      /ثبت\s*نام|در\s*حال\s*اخذ|جاری/.test(rawSt)
    ) {
      return { code, status: 'enrolled', grade: null };
    }

    return { code, status: 'pending', grade: null };
  };

  const finalizedKeys = new Set();
  const droppedInReg77Keys = new Set();
  let maxCourseTermNum = 0;

  for (const c of courses || []) {
    if (isNonAcademicScheduleRow(c)) continue;
    const cls = classifyCourseRow(c, false);
    if (!cls) continue;
    const tid = toAsciiDigits(c.termId || '').trim();
    const tidNum = parseInt(tid.replace(/[^\d]/g, ''), 10) || 0;
    if (tidNum > maxCourseTermNum) maxCourseTermNum = tidNum;
    if (cls.code && tid && (cls.status === 'passed' || cls.status === 'failed' || cls.status === 'dropped')) {
      finalizedKeys.add(`${tid}|${cls.code}`);
    }
    attempts.push({
      code: cls.code,
      name: c.name || '',
      units: Number(c.units) || 0,
      termId: tid,
      grade: cls.grade,
      rawStatus: String(c.status || c.regStatus || ''),
      status: cls.status,
    });
  }

  for (const c of reg77?.courses || []) {
    if (isNonAcademicScheduleRow(c)) continue;
    const cls = classifyCourseRow(c, true);
    if (!cls) continue;
    const tid = toAsciiDigits(c.termId || reg77?.termId || '').trim();
    const tidNum = parseInt(tid.replace(/[^\d]/g, ''), 10) || 0;
    if (tidNum > maxCourseTermNum) maxCourseTermNum = tidNum;
    if (cls.code && tid && cls.status === 'dropped') {
      droppedInReg77Keys.add(`${tid}|${cls.code}`);
    }
    attempts.push({
      code: cls.code,
      name: c.name || '',
      units: Number(c.units) || 0,
      termId: tid,
      grade: cls.grade,
      rawStatus: String(c.statusRaw || c.regStatus || ''),
      status: cls.status,
    });
  }

  if (schedule && typeof schedule === 'object') {
    const schedTerms = Object.keys(schedule)
      .filter((k) => Array.isArray(schedule[k]) && schedule[k].length > 0)
      .sort();
    const regTerm = reg77?.termId ? toAsciiDigits(reg77.termId).trim() : '';
    const activeTerm = regTerm || schedTerms[schedTerms.length - 1] || '';
    const activeTermNum = parseInt(activeTerm.replace(/[^\d]/g, ''), 10) || 0;

    // تنها برنامهٔ جدیدترین/جاری‌ترین ترم را در نظر بگیر و از تکرار دروس پایان‌یافته/حذف‌شده جلوگیری کن
    if (
      activeTerm &&
      (activeTerm === regTerm || !maxCourseTermNum || activeTermNum >= maxCourseTermNum) &&
      Array.isArray(schedule[activeTerm])
    ) {
      for (const c of schedule[activeTerm]) {
        if (isNonAcademicScheduleRow(c)) continue;
        const cls = classifyCourseRow(c, true);
        if (!cls) continue;
        const key = `${activeTerm}|${cls.code}`;
        if (finalizedKeys.has(key) || droppedInReg77Keys.has(key)) continue;
        attempts.push({
          code: cls.code,
          name: c.name || '',
          units: Number(c.units) || 0,
          termId: activeTerm,
          grade: null,
          rawStatus: String(c.regStatus || 'schedule'),
          status: cls.status,
        });
      }
    }
  }

  return { attempts };
}

/**
 * تبدیل کامل داده‌های بهستان ۲ به ورودی استاندارد موتور چارت
 */
export function adaptBehestan2ToCanonical({
  curriculumReport = null,
  report107Index = null,
  prereqGraph = null,
  qrResolvedRules = null,
  courses = [],
  reg77 = null,
  schedule = null,
  curriculumStats = null,
  profile = {},
  universityId = 'kntu',
} = {}) {
  const requiredScopes = extractRequiredFacultyCodes({
    curriculumReport,
    courses,
    reg77,
    schedule,
    profile,
  });

  const blueprint = adaptBlueprint({
    curriculumReport,
    curriculumStats,
    courses,
    profile,
    universityId,
  });

  const catalog = adaptRuleCatalog({
    report107Index,
    prereqGraph,
    curriculumReport,
    qrResolvedRules,
    requiredFaculties: requiredScopes,
    universityId,
  });

  const history = adaptTranscriptHistory({
    courses,
    reg77,
    schedule,
    profile,
  });

  return { blueprint, catalog, history, requiredScopes };
}
