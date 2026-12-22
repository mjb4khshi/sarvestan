/**
 * ادغام هوشمند پروفایل آزاد (دستی) با داده‌های زندهٔ دانشگاه هنگام اتصال بعدی
 * حالت 'fill_empty': تمام مقادیر/دروس/برنامه/امتحانات/چارت واردشدهٔ کاربر حفظ می‌شوند
 * و فقط فیلدها و بخش‌های خالی از سامانه دانشگاه تکمیل می‌شوند.
 */

function isNonEmpty(val) {
  if (val === undefined || val === null) return false;
  if (typeof val === 'string') {
    const t = val.trim();
    return t.length > 0 && t !== 'ـ' && t !== '-' && t !== '—';
  }
  if (typeof val === 'number') return !Number.isNaN(val);
  if (Array.isArray(val)) return val.length > 0;
  return Boolean(val);
}

function normKey(s) {
  return String(s || '')
    .trim()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function itemIdentity(item) {
  const code = String(item?.code || '').trim();
  if (code) return `c:${code}`;
  const name = normKey(item?.name || item?.title || item?.course || '');
  return name ? `n:${name}` : '';
}

function mergeListKeepManual(manualList, liveList) {
  const manual = Array.isArray(manualList) ? manualList : [];
  const live = Array.isArray(liveList) ? liveList : [];
  if (!manual.length) return live;
  const seen = new Set(manual.map(itemIdentity).filter(Boolean));
  const extras = live.filter((item) => {
    const k = itemIdentity(item);
    if (!k) return true;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return [...manual, ...extras];
}

function mergeTermMapKeepManual(manualMap, liveMap) {
  const m = manualMap && typeof manualMap === 'object' && !Array.isArray(manualMap) ? manualMap : {};
  const l = liveMap && typeof liveMap === 'object' && !Array.isArray(liveMap) ? liveMap : {};
  const keys = new Set([...Object.keys(m), ...Object.keys(l)]);
  const out = {};
  for (const tid of keys) {
    const mList = Array.isArray(m[tid]) ? m[tid] : [];
    const lList = Array.isArray(l[tid]) ? l[tid] : [];
    out[tid] = mList.length ? mergeListKeepManual(mList, lList) : lList;
  }
  return out;
}

export function hasExistingManualData(snap) {
  if (!snap) return false;
  const p = snap.profile || {};
  const hasProfile =
    isNonEmpty(p.fullName) ||
    isNonEmpty(p.universityName) ||
    isNonEmpty(p.major) ||
    isNonEmpty(p.faculty) ||
    isNonEmpty(p.studentId) ||
    isNonEmpty(p.birthDate) ||
    isNonEmpty(p.gpa) ||
    (Number(p.passedUnits) > 0);
  const hasCourses = Array.isArray(snap.courses) && snap.courses.length > 0;
  const hasTranscripts = Array.isArray(snap.transcripts) && snap.transcripts.length > 0;
  const hasSchedule =
    snap.schedule &&
    typeof snap.schedule === 'object' &&
    Object.values(snap.schedule).some((arr) => Array.isArray(arr) && arr.length > 0);
  const hasExams =
    snap.exams &&
    typeof snap.exams === 'object' &&
    Object.values(snap.exams).some((arr) => Array.isArray(arr) && arr.length > 0);
  const hasChart = Boolean(snap.curriculumReport?.categories?.length);
  return hasProfile || hasCourses || hasTranscripts || hasSchedule || hasExams || hasChart;
}

export function mergeManualWithLiveSnapshot(beforeSnap = {}, afterSnap = {}, connectedUniId = '') {
  const prevProf = beforeSnap.profile || {};
  const nextProf = afterSnap.profile || {};

  const mergedProfile = { ...nextProf };
  const PRESERVE_KEYS = new Set([
    'fullName',
    'firstName',
    'major',
    'faculty',
    'college',
    'degree',
    'studentId',
    'birthDate',
    'photo',
    'gpa',
    'passedUnits',
    'totalUnits',
    'entryTerm',
    'currentTerm',
  ]);
  for (const k of PRESERVE_KEYS) {
    if (isNonEmpty(prevProf[k])) {
      mergedProfile[k] = prevProf[k];
    }
  }
  mergedProfile.isManualProfile = false;
  mergedProfile.isLoggedIn = true;
  if (connectedUniId && connectedUniId !== 'custom') {
    mergedProfile.university = connectedUniId;
    delete mergedProfile.universityName;
  }

  const prevStats = beforeSnap.curriculumStats || null;
  const nextStats = afterSnap.curriculumStats || null;
  let mergedStats = nextStats;
  if (prevStats && nextStats) {
    mergedStats = { ...nextStats };
    for (const [k, v] of Object.entries(prevStats)) {
      if (isNonEmpty(v) && (typeof v !== 'number' || v > 0)) {
        mergedStats[k] = v;
      }
    }
  } else if (prevStats) {
    mergedStats = prevStats;
  }

  const prevChart = beforeSnap.curriculumReport || null;
  const nextChart = afterSnap.curriculumReport || null;
  const mergedChart =
    Array.isArray(prevChart?.categories) && prevChart.categories.length > 0
      ? prevChart
      : nextChart;

  // Courses merge keyed by (termId + code/name)
  const prevCourses = Array.isArray(beforeSnap.courses) ? beforeSnap.courses : [];
  const nextCourses = Array.isArray(afterSnap.courses) ? afterSnap.courses : [];
  const courseSeen = new Set(
    prevCourses
      .map((c) => `${String(c?.termId || '')}|${itemIdentity(c)}`)
      .filter((k) => !k.endsWith('|'))
  );
  const mergedCourses = [...prevCourses];
  for (const c of nextCourses) {
    const id = `${String(c?.termId || '')}|${itemIdentity(c)}`;
    if (!id.endsWith('|') && courseSeen.has(id)) continue;
    if (!id.endsWith('|')) courseSeen.add(id);
    mergedCourses.push(c);
  }

  const prevTranscripts = Array.isArray(beforeSnap.transcripts) ? beforeSnap.transcripts : [];
  const nextTranscripts = Array.isArray(afterSnap.transcripts) ? afterSnap.transcripts : [];
  const transByTerm = new Map();
  for (const t of nextTranscripts) {
    if (t?.termId) transByTerm.set(String(t.termId), t);
  }
  for (const mt of prevTranscripts) {
    if (!mt?.termId) continue;
    const tid = String(mt.termId);
    const lt = transByTerm.get(tid);
    if (!lt) {
      transByTerm.set(tid, mt);
    } else {
      transByTerm.set(tid, {
        ...lt,
        termGpa: isNonEmpty(mt.termGpa) ? mt.termGpa : lt.termGpa,
        registeredUnits: mt.registeredUnits ?? lt.registeredUnits,
        passedUnits: mt.passedUnits ?? lt.passedUnits,
        courses: mergeListKeepManual(mt.courses, lt.courses),
      });
    }
  }
  const mergedTranscripts = [...transByTerm.values()].sort((a, b) =>
    String(a.termId || '').localeCompare(String(b.termId || '')),
  );

  return {
    profile: mergedProfile,
    schedule: mergeTermMapKeepManual(beforeSnap.schedule, afterSnap.schedule),
    exams: mergeTermMapKeepManual(beforeSnap.exams, afterSnap.exams),
    courses: mergedCourses,
    transcripts: mergedTranscripts,
    curriculumStats: mergedStats,
    curriculumReport: mergedChart,
  };
}
