/**
 * مدیریت و محاسبهٔ سوابق تحصیلی و نمرات دستی (فقط برای حالت پروفایل آزاد)
 * خروجی دقیقاً هم‌شکل داده‌های زندهٔ بهستان (courses + transcripts) است تا
 * کارنامه، نمودار روند معدل، شبیه‌ساز، استوری‌ها و چارت درسی همگی خودکار هماهنگ شوند.
 */

export function toEnDigits(val) {
  return String(val ?? '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

export function normalizeManualTermId(raw) {
  const digits = toEnDigits(raw).replace(/\D/g, '');
  if (!digits) return '';
  // اگر کاربر کد ۵ رقمی مثل 14041 وارد کرد به فرمت استاندارد بهستان (4041) تبدیل کن
  if (digits.length === 5 && (digits.startsWith('14') || digits.startsWith('13'))) {
    return digits.slice(1);
  }
  return digits.slice(0, 4);
}

function normNameKey(s) {
  return toEnDigits(s)
    .trim()
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function parseGradeNumber(raw) {
  const clean = toEnDigits(raw).replace(/[٫,]/g, '.').replace(/[^\d.]/g, '');
  if (!clean) return null;
  const n = parseFloat(clean);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(20, Math.round(n * 100) / 100));
}

export function normalizeManualGradeEntry({
  status = 'passed', // 'passed' | 'failed' | 'registered' | 'dropped' | 'waitlist'
  grade = '',
} = {}) {
  const rawStatus = String(status || 'passed').toLowerCase();
  const numGrade =
    rawStatus === 'dropped' || rawStatus === 'waitlist' || rawStatus === 'registered' || rawStatus === 'enrolled'
      ? null
      : parseGradeNumber(grade);

  if (rawStatus === 'dropped') {
    return {
      regStatus: 'dropped',
      status: 'حذف اضطراری',
      passed: false,
      grade: '',
      includeInGpa: false,
    };
  }
  if (rawStatus === 'waitlist') {
    return {
      regStatus: 'waitlist',
      status: 'لیست انتظار',
      passed: false,
      grade: '',
      includeInGpa: false,
    };
  }
  if (rawStatus === 'registered' || rawStatus === 'enrolled') {
    return {
      regStatus: 'registered',
      status: 'در حال اخذ',
      passed: false,
      grade: '',
      includeInGpa: true,
    };
  }
  if (numGrade !== null) {
    const isPass = numGrade >= 10;
    return {
      regStatus: isPass ? 'passed' : 'failed',
      status: isPass ? 'قبول' : 'مردود',
      passed: isPass,
      grade: Number.isInteger(numGrade) ? String(numGrade) : numGrade.toFixed(2).replace(/0$/, ''),
      includeInGpa: true,
    };
  }
  if (rawStatus === 'failed') {
    return {
      regStatus: 'failed',
      status: 'مردود',
      passed: false,
      grade: '',
      includeInGpa: true,
    };
  }
  return {
    regStatus: 'passed',
    status: 'قبول',
    passed: true,
    grade: '',
    includeInGpa: true,
  };
}

function isTaCourse(c) {
  return Boolean(
    c &&
      (c.classType === 'ta' ||
        c.category === 'ta' ||
        /حل\s*تمرین|\bTA\b|تی[\s]*ای/i.test(String(c.name || c.title || ''))),
  );
}

function courseStateForTranscript(c) {
  const reg = String(c?.regStatus || '').toLowerCase();
  if (reg === 'dropped' || /حذف\s*اضطرار|حذف\s*شده/.test(String(c?.status || ''))) return 'dropped';
  if (reg === 'waitlist' || /انتظار/.test(String(c?.status || ''))) return 'waitlist';
  const g = parseGradeNumber(c?.grade);
  if (g !== null) return g >= 10 ? 'passed' : 'failed';
  if (reg === 'passed' || c?.passed === true || /قبول|گذرانده/.test(String(c?.status || ''))) return 'passed';
  if (reg === 'failed' || /مردود/.test(String(c?.status || ''))) return 'failed';
  return 'enrolled';
}

export function recomputeManualTranscripts(courses = []) {
  const byTerm = new Map();
  for (const c of Array.isArray(courses) ? courses : []) {
    if (!c || isTaCourse(c)) continue;
    const tid = normalizeManualTermId(c.termId || '');
    if (!tid) continue;
    if (!byTerm.has(tid)) byTerm.set(tid, []);
    byTerm.get(tid).push(c);
  }

  // صعودی مثل F1825 بهستان تا آخرین ترم در انتهای آرایه باشد
  const termIds = [...byTerm.keys()].sort();
  return termIds.map((termId) => {
    const list = byTerm.get(termId);
    let gradedPoints = 0;
    let gradedUnits = 0;
    let registeredUnits = 0;
    let passedUnits = 0;
    let droppedUnits = 0;

    for (const c of list) {
      const units = Math.max(0, Number(c.units) || 0);
      const st = courseStateForTranscript(c);
      if (st === 'dropped') {
        droppedUnits += units;
        continue;
      }
      if (st === 'waitlist') continue;
      registeredUnits += units;
      if (st === 'passed') passedUnits += units;
      const g = parseGradeNumber(c.grade);
      if (g !== null && c.includeInGpa !== false && units > 0) {
        gradedPoints += g * units;
        gradedUnits += units;
      }
    }

    return {
      termId,
      termGpa: gradedUnits > 0 ? (gradedPoints / gradedUnits).toFixed(2) : 'ـ',
      registeredUnits,
      passedUnits,
      droppedUnits,
      courses: list,
      isManualTranscript: true,
    };
  });
}

export function recomputeManualOverallStats(courses = []) {
  let gradedPoints = 0;
  let gradedUnits = 0;
  let passedUnits = 0;

  for (const c of Array.isArray(courses) ? courses : []) {
    if (!c || isTaCourse(c)) continue;
    const units = Math.max(0, Number(c.units) || 0);
    const st = courseStateForTranscript(c);
    if (st === 'dropped' || st === 'waitlist') continue;
    if (st === 'passed') passedUnits += units;
    const g = parseGradeNumber(c.grade);
    if (g !== null && c.includeInGpa !== false && units > 0) {
      gradedPoints += g * units;
      gradedUnits += units;
    }
  }

  return {
    gpa: gradedUnits > 0 ? (gradedPoints / gradedUnits).toFixed(2) : '',
    passedUnits,
    gradedUnits,
  };
}

export function listChartCoursesForAutocomplete(curriculumReport = null) {
  const cats = Array.isArray(curriculumReport?.categories) ? curriculumReport.categories : [];
  const seen = new Set();
  const out = [];
  for (const cat of cats) {
    const catTitle = String(cat?.title || cat?.name || '').trim();
    for (const c of Array.isArray(cat?.courses) ? cat.courses : []) {
      const name = String(c?.name || c?.title || '').trim();
      const code = toEnDigits(c?.code || '').trim();
      if (!name) continue;
      const key = `${code}|${normNameKey(name)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        code,
        name,
        units: Math.max(0, Number(c?.units) || 0),
        categoryTitle: catTitle,
      });
    }
  }
  return out;
}

function buildUpdatedStatsPatch(snap, nextCourses) {
  const nextTranscripts = recomputeManualTranscripts(nextCourses);
  const overall = recomputeManualOverallStats(nextCourses);
  const prevProfile = snap?.profile || {};
  const prevStats = snap?.curriculumStats || {};

  const nextProfile = { ...prevProfile };
  const nextStats = { ...prevStats };
  const hasAnyManualGrade = nextCourses.some((c) => c?.isManualGrade);

  // نگه داشتن مقدار پایهٔ واردشده در ویزارد تا بعد از حذف آخرین نمرهٔ تستی به همان مقدار برگردد (نه اینکه قفل شود)
  if (overall.gpa) {
    if (!nextProfile.isManualGpaComputed) {
      nextProfile.manualBaseGpa = prevProfile.gpa || '';
    }
    nextProfile.gpa = overall.gpa;
    nextProfile.isManualGpaComputed = true;
    nextStats.gpa = Number(overall.gpa) || overall.gpa;
  } else if (nextProfile.isManualGpaComputed) {
    const baseGpa = nextProfile.manualBaseGpa || '';
    nextProfile.gpa = baseGpa;
    delete nextProfile.isManualGpaComputed;
    if (baseGpa) nextStats.gpa = Number(baseGpa) || baseGpa;
    else delete nextStats.gpa;
  }

  if (overall.passedUnits > 0 || hasAnyManualGrade) {
    if (!nextProfile.isManualPassedComputed) {
      nextProfile.manualBasePassedUnits = prevProfile.passedUnits ?? 0;
    }
    nextProfile.passedUnits = overall.passedUnits;
    nextProfile.isManualPassedComputed = true;
    nextStats.passedUnits = overall.passedUnits;
  } else if (nextProfile.isManualPassedComputed) {
    const basePassed = Number(nextProfile.manualBasePassedUnits) || 0;
    nextProfile.passedUnits = basePassed > 0 ? basePassed : undefined;
    delete nextProfile.isManualPassedComputed;
    if (basePassed > 0) nextStats.passedUnits = basePassed;
    else delete nextStats.passedUnits;
  }

  return {
    courses: nextCourses,
    transcripts: nextTranscripts,
    profile: nextProfile,
    curriculumStats: nextStats,
  };
}

function sameCourseIdentity(a, b) {
  if (!a || !b) return false;
  if (a.id && b.id && String(a.id) === String(b.id)) return true;
  const tidA = normalizeManualTermId(a.termId);
  const tidB = normalizeManualTermId(b.termId);
  if (tidA !== tidB) return false;
  const codeA = toEnDigits(a.code || '').replace(/\D/g, '');
  const codeB = toEnDigits(b.code || '').replace(/\D/g, '');
  if (codeA && codeB && codeA === codeB) return true;
  const nameA = normNameKey(a.name || a.title);
  const nameB = normNameKey(b.name || b.title);
  return Boolean(nameA && nameB && nameA === nameB);
}

export function saveManualCourseToSnapshot(snap = {}, { termId, course, originalId = '' } = {}) {
  const tid = normalizeManualTermId(termId);
  const name = String(course?.name || '').trim();
  if (!tid) throw new Error('کد ترم معتبر نیست.');
  if (!name) throw new Error('نام درس الزامی است.');

  const code = toEnDigits(course?.code || '').trim();
  const units = Math.max(0, Number(toEnDigits(course?.units ?? 3)) || 0);
  const norm = normalizeManualGradeEntry({ status: course?.status, grade: course?.grade });

  const prevCourses = Array.isArray(snap?.courses) ? [...snap.courses] : [];
  const matchIdx = prevCourses.findIndex((c) => {
    if (originalId && c?.id && String(c.id) === String(originalId)) return true;
    return sameCourseIdentity(c, { id: course?.id, termId: tid, code, name });
  });

  const existing = matchIdx >= 0 ? prevCourses[matchIdx] : {};
  const record = {
    ...existing,
    id: existing?.id || course?.id || `manual_g_${tid}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    termId: tid,
    code,
    name,
    units,
    grade: norm.grade,
    regStatus: norm.regStatus,
    status: norm.status,
    passed: norm.passed,
    includeInGpa: norm.includeInGpa,
    isLive: true,
    isManualEntry: true,
    isManualGrade: true,
  };

  if (matchIdx >= 0) prevCourses[matchIdx] = record;
  else prevCourses.push(record);

  return buildUpdatedStatsPatch(snap, prevCourses);
}

export function deleteManualCourseFromSnapshot(snap = {}, { termId, courseId, courseName, courseCode } = {}) {
  const tid = normalizeManualTermId(termId);
  const prevCourses = Array.isArray(snap?.courses) ? snap.courses : [];
  const target = { id: courseId, termId: tid, name: courseName, code: courseCode };
  const nextCourses = prevCourses.filter((c) => {
    if (courseId && c?.id && String(c.id) === String(courseId)) return false;
    const sameTerm = normalizeManualTermId(c?.termId) === tid;
    if (!sameTerm) return true;
    const cCode = toEnDigits(c?.code || '').replace(/\D/g, '');
    const tCode = toEnDigits(courseCode || '').replace(/\D/g, '');
    if (tCode && cCode && cCode === tCode) return false;
    const cName = normNameKey(c?.name || c?.title);
    const tName = normNameKey(courseName);
    if (tName && cName && cName === tName) return false;
    return !sameCourseIdentity(c, target);
  });
  return buildUpdatedStatsPatch(snap, nextCourses);
}

export function deleteManualTermFromSnapshot(snap = {}, termId) {
  const tid = normalizeManualTermId(termId);
  const prevCourses = Array.isArray(snap?.courses) ? snap.courses : [];
  const nextCourses = prevCourses.filter((c) => normalizeManualTermId(c?.termId) !== tid);
  return buildUpdatedStatsPatch(snap, nextCourses);
}
