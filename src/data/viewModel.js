/**
 * تبدیل دادهٔ زندهٔ بهستان به ViewModel مخصوص UI
 * بدون mock — اگر دیتای زنده نباشد، ساختار خالی/ایمن برمی‌گرداند
 */
import {
  hasLiveData,
  getSummary,
  getCurrentTermSchedule,
  getSnapshot,
  getTodayClasses,
  getLocalNotes,
} from '../services/behestan/store.js';
import { termIdToLabel, detectCurrentTermId, isProjectCourse, isInternshipCourse } from '../services/behestan/parsers.js';
import { resolveTotalDegreeCredits, buildCurriculumState } from '../services/curriculumEngine.js';
import { toFaDigits, toFaDigits as faDigits, cleanPersianText } from '../utils/faDigits.js';
import { simplifyRoomName, formatRoomTag } from '../utils/roomUtils.js';
import { getStudentId, getSelectedUniversity } from '../services/behestan/session.js';
import { estimateCurrentBehestanTermId } from '../services/calendarHelper.js';
import devDataset from './devDatasetLoader.js';

function faNum(n, digits = 0) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 'ـ';
  return x.toLocaleString('fa-IR', { maximumFractionDigits: digits });
}

function todayPersianDay() {
  const day = new Date().getDay();
  const map = { 6: 'شنبه', 0: 'یکشنبه', 1: 'دوشنبه', 2: 'سه‌شنبه', 3: 'چهارشنبه', 4: 'پنجشنبه', 5: 'جمعه' };
  return map[day] || null;
}

const JS_DAY_TO_PERSIAN = {
  6: 'شنبه',
  0: 'یکشنبه',
  1: 'دوشنبه',
  2: 'سه‌شنبه',
  3: 'چهارشنبه',
  4: 'پنجشنبه',
  5: 'جمعه',
};

export function getPersianDayForOffset(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return JS_DAY_TO_PERSIAN[d.getDay()] || null;
}

export const COURSE_TONES = ['primary', 'info', 'success', 'secondary', 'accent', 'warn', 'danger'];

export function cleanCourseCode(code) {
  if (!code) return '';
  return String(code)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/_\d+$/, '')
    .replace(/\s+/g, '')
    .trim();
}

export function cleanCourseName(name) {
  if (!name) return '';
  return String(name)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧۸۹'.indexOf(d)))
    .replace(/[ي]/g, 'ی')
    .replace(/[ك]/g, 'ک')
    .replace(/^(?:ورود\s*به\s*)?فضای\s*مجازی(?:\s*درس)?\s*[:\-–—]?\s*/gi, '')
    .replace(/^کلاس\s*[:\-–—]\s*/gi, '')
    .replace(/‌/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getToneForCourse(courseOrNameOrCode, allCourses = null) {
  if (!courseOrNameOrCode) return COURSE_TONES[0];
  const raw = typeof courseOrNameOrCode === 'object' ? courseOrNameOrCode : { name: courseOrNameOrCode };
  if (raw.color) return raw.color;

  const targetList = (Array.isArray(allCourses) && allCourses.length > 0)
    ? allCourses
    : (getCurrentTermSchedule() || []);

  const cCode = cleanCourseCode(raw.code);
  const cName = cleanCourseName(raw.name || raw.course || raw.title || '');

  // تطبیق با ترتیب دروس ترم جاری تا رنگ درس در تمام بخش‌ها (جدول هفتگی، پلنر، ابزارها، امتحانات) کاملاً یکسان باشد
  if (Array.isArray(targetList) && targetList.length > 0) {
    const matched = targetList.find((sc) => {
      const scCode = cleanCourseCode(sc.code);
      const scName = cleanCourseName(sc.name || sc.course || sc.title || '');
      if (cCode && scCode && cCode === scCode) return true;
      if (cName && scName && (cName === scName || cName.includes(scName) || scName.includes(cName))) return true;
      return false;
    });
    if (matched?.color) return matched.color;
    if (matched) {
      const idx = targetList.indexOf(matched);
      if (idx >= 0) {
        return COURSE_TONES[idx % COURSE_TONES.length];
      }
    }
  }

  const s = cCode || cName || String(courseOrNameOrCode);
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = (hash << 5) - hash + s.charCodeAt(i);
    hash |= 0;
  }
  return COURSE_TONES[Math.abs(hash) % COURSE_TONES.length];
}

export function getCourseTone(nameOrCode, fallbackIndex = 0) {
  return getToneForCourse(nameOrCode);
}

export function parseClassTime(raw) {
  if (!raw) return { startHour: null, endHour: null };
  const s = String(raw)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const matches = [...s.matchAll(/(\d{1,2}):(\d{2})/g)];
  if (!matches.length) return { startHour: null, endHour: null };
  const h1 = parseInt(matches[0][1], 10) + parseInt(matches[0][2], 10) / 60;
  if (matches.length === 1) {
    return { startHour: h1, endHour: h1 + 1.5 };
  }
  const h2 = parseInt(matches[1][1], 10) + parseInt(matches[1][2], 10) / 60;
  return {
    startHour: Math.min(h1, h2),
    endHour: Math.max(h1, h2),
  };
}

function parseHour(raw) {
  if (!raw) return null;
  const s = String(raw)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const m = s.match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return parseInt(m[1], 10) + parseInt(m[2], 10) / 60;
}

const EMPTY_WEEK = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه'].map((day) => ({
  day,
  count: 0,
}));

const EMPTY_FINANCE = {
  balanceLabel: 'بدهی جاری',
  balance: '۰',
  currency: 'تومان',
  totalBillRial: 0,
  totalPaidRial: 0,
  debtToman: 0,
  isPaid: true,
  dateLabel: '',
  timeLabel: '',
  items: [],
};

const EMPTY_STUDENT = {
  fullName: '',
  studentId: '',
  college: '',
  major: '',
  level: '',
  term: '',
  greeting: 'سلام',
  photo: null,
};

const EMPTY_SUMMARY = {
  gpa: 'ـ',
  credits: '۰',
  unpaid: '۰',
  nextClassIn: '—',
};

const EMPTY_MATRIX = {
  days: ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه'],
  slots: [
    '۰۷:۳۰ – ۰۹:۰۰',
    '۰۹:۰۰ – ۱۰:۳۰',
    '۱۰:۳۰ – ۱۲:۰۰',
    '۱۳:۳۰ – ۱۵:۰۰',
    '۱۵:۰۰ – ۱۶:۳۰',
    '۱۶:۳۰ – ۱۸:۰۰',
  ],
  cells: {},
};

function emptyViewModel() {
  return {
    live: false,
    student: EMPTY_STUDENT,
    summary: EMPTY_SUMMARY,
    todayClasses: [],
    week: EMPTY_WEEK,
    weekHours: 0,
    announcements: [],
    localNotes: [],
    grades: [],
    finance: EMPTY_FINANCE,
    scheduleCourses: [],
    profile: null,
    termsData: [],
    curriculum: null,
    exams: [],
    nextClass: null,
    termLabel: '',
  };
}

// کش ویومدل: کلید = هویت اسنپ‌شات استور + باکت ۱۵ ثانیه‌ای.
// هر جابجایی منو یک رندر جدید می‌سازد اما اسنپ‌شات تغییر نکرده است؛
// بدون این کش، هر رندر یک محاسبهٔ کامل سنگین (تطبیق دروس×امتحانات×کارنامه) — کندی محسوس
const VM_BUCKET_MS = 15000;
let vmCache = null; // { snap, bucket, value }

export function getViewModel() {
  try {
    const snap = getSnapshot();
    const bucket = Math.floor(Date.now() / VM_BUCKET_MS);
    if (vmCache && vmCache.snap === snap && vmCache.bucket === bucket) {
      return vmCache.value;
    }
    const value = buildViewModel();
    vmCache = { snap, bucket, value };
    return value;
  } catch (e) {
    console.warn('[viewModel]', e);
    const value = emptyViewModel();
    vmCache = null; // خطا — دفعهٔ بعد دوباره تلاش کن
    return value;
  }
}

function buildViewModel() {
  if (!hasLiveData()) return emptyViewModel();

  const snap = getSnapshot();
  const sum = getSummary() || {};
  const profile = snap.profile || {};
  const day = todayPersianDay();
  const nowH = new Date().getHours() + new Date().getMinutes() / 60;
  const currentTerm = detectCurrentTermId(snap.courses || []) || estimateCurrentBehestanTermId();

  const rawSchedule = getCurrentTermSchedule(currentTerm) || [];
  const allCourses = rawSchedule.map((sc) => {
    const scCode = cleanCourseCode(sc.code);
    const scName = cleanCourseName(sc.name || sc.course || sc.title || '');
    const isTa =
      sc.classType === 'ta' ||
      sc.category === 'ta' ||
      String(sc.name || sc.course || sc.title || '').includes('حل تمرین');

    const matched = isTa
      ? null
      : (snap.courses || []).find((c) => {
          const cCode = cleanCourseCode(c.code);
          const cName = cleanCourseName(c.name || c.title || '');
          return (scCode && cCode && scCode === cCode) || (scName && cName && scName === cName);
        });
    // exams ترکیب {termId:[...]} استاندارد است (نسخه‌های قدیمی آرایه ذخیره می‌کردند)
    const flatExams = Array.isArray(snap.exams)
      ? snap.exams
      : Object.values(snap.exams || {}).filter(Array.isArray).flat();
    const matchedExam = isTa
      ? null
      : flatExams.find((e) => {
          const eCode = cleanCourseCode(e.code);
          const eName = cleanCourseName(e.name || e.title || '');
          return (scCode && eCode && scCode === eCode) || (scName && eName && scName === eName);
        });

    const prof =
      (sc.professor && sc.professor !== 'ـ' && sc.professor !== '؟')
        ? sc.professor
        : (matched?.professor && matched.professor !== 'ـ' && matched.professor !== '؟')
        ? matched.professor
        : (matchedExam?.professor && matchedExam.professor !== 'ـ' && matchedExam.professor !== '؟')
        ? matchedExam.professor
        : (isTa ? 'دستیار آموزشی / TA' : 'ـ');

    const units = isTa
      ? 0
      : (sc.units && Number(sc.units) > 0)
        ? Number(sc.units)
        : (matched?.units ? Number(matched.units) : 0);

    return {
      ...sc,
      professor: prof,
      units,
      classType: isTa ? 'ta' : (sc.classType || 'lecture'),
      category: isTa ? 'ta' : (sc.category || 'lecture'),
      includeInGpa: isTa ? false : (sc.includeInGpa !== false),
    };
  });
  const todayCourses = day ? getTodayClasses(day) : [];

  // مرتب‌سازی صعودی کلاس‌های امروز بر اساس ساعت شروع (از صبح تا عصر)
  todayCourses.sort((a, b) => {
    const ta = parseClassTime(a.time || a.classTimeRaw).startHour ?? 999;
    const tb = parseClassTime(b.time || b.classTimeRaw).startHour ?? 999;
    return ta - tb;
  });

  let foundUpcoming = false;
  const todayClasses = todayCourses.map((c, i) => {
    const { startHour, endHour } = parseClassTime(c.time || c.classTimeRaw);
    let status = 'later';
    if (startHour != null && endHour != null) {
      if (nowH >= endHour) {
        status = 'done'; // کلاس پایان یافته
      } else if (nowH >= startHour && nowH < endHour) {
        status = 'now'; // کلاس در جریان است
      } else if (nowH < startHour) {
        if (!foundUpcoming) {
          status = 'next'; // اولین کلاس پیش‌روی امروز
          foundUpcoming = true;
        } else {
          status = 'later'; // کلاس‌های بعدی امروز
        }
      }
    }
    return {
      id: c.id || c.code || `c${i}`,
      title: c.name,
      code: c.code ? faDigits(c.code) : '',
      time: c.time || c.classTimeRaw || 'ـ',
      room: c.hall ? (formatRoomTag(c.hall) || faDigits(c.hall)) : 'ـ',
      professor: c.professor,
      units: c.units,
      status,
      startHour,
      endHour,
      color: getToneForCourse(c, allCourses),
      absences: Number(c.absences) || 0,
      maxAbsences: c.maxAbsences != null ? Number(c.maxAbsences) : 3,
      course: c,
      virtualUrl: c.virtualUrl,
      hasVirtualClass: c.hasVirtualClass,
    };
  });

  const baseDays = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه'];
  const hasThu = allCourses.some(
    (c) => (Array.isArray(c.days) && c.days.includes('پنجشنبه')) || (Array.isArray(c.daySlots) && c.daySlots.some((s) => s.day === 'پنجشنبه')),
  );
  const hasFri = allCourses.some(
    (c) => (Array.isArray(c.days) && c.days.includes('جمعه')) || (Array.isArray(c.daySlots) && c.daySlots.some((s) => s.day === 'جمعه')),
  );
  const days = [...baseDays];
  if (hasThu) days.push('پنجشنبه');
  if (hasFri) days.push('جمعه');
  const rangeHours = (raw) => {
    if (!raw) return 1.5;
    const { startHour, endHour } = parseClassTime(raw);
    if (startHour != null && endHour != null) {
      const diff = Math.round((endHour - startHour) * 10) / 10;
      if (diff > 0.2) return diff;
    }
    return 1.5;
  };

  const getCourseHoursForDay = (c, targetDay) => {
    let hours = 0;
    if (Array.isArray(c.daySlots) && c.daySlots.length) {
      c.daySlots.forEach((slot) => {
        if (slot.day === targetDay) {
          hours += rangeHours(slot.time || c.classTimeRaw || c.time);
        }
      });
    } else if (Array.isArray(c.days) && c.days.includes(targetDay)) {
      hours += rangeHours(c.classTimeRaw || c.time);
    }
    return hours;
  };

  const week = days.map((d) => {
    const hours = Math.round(
      allCourses.reduce((sum, c) => sum + getCourseHoursForDay(c, d), 0) * 10
    ) / 10;
    const count = allCourses.filter(
      (c) => (Array.isArray(c.daySlots) && c.daySlots.some((s) => s.day === d)) || (Array.isArray(c.days) && c.days.includes(d)),
    ).length;
    return {
      day: d,
      hours,
      count,
    };
  });

  const weekHours = Math.round(week.reduce((s, d) => s + (d.hours || 0), 0) * 10) / 10;

  let nextClass =
    todayClasses.find((c) => c.status === 'now') ||
    todayClasses.find((c) => c.status === 'next') ||
    null;

  // اگر هیچ کلاسی برای ادامه امروز نمانده باشد، روزهای آینده را بررسی می‌کنیم تا واقعاً کلاس بعدی نمایش داده شود
  if (!nextClass) {
    for (let offset = 1; offset <= 7; offset++) {
      const targetDay = getPersianDayForOffset(offset);
      if (!targetDay) continue;
      const upcomingCourses = getTodayClasses(targetDay) || [];
      if (!upcomingCourses.length) continue;

      const sortedUpcoming = [...upcomingCourses].sort((a, b) => {
        const ta = parseClassTime(a.time || a.classTimeRaw).startHour ?? 999;
        const tb = parseClassTime(b.time || b.classTimeRaw).startHour ?? 999;
        return ta - tb;
      });

      const first = sortedUpcoming[0];
      const { startHour, endHour } = parseClassTime(first.time || first.classTimeRaw);
      const dayLabel = offset === 1 ? 'فردا' : (offset === 2 ? 'پس‌فردا' : targetDay);
      nextClass = {
        id: first.id || first.code || `upcoming_${offset}`,
        title: first.name,
        code: first.code ? faDigits(first.code) : '',
        time: first.time || first.classTimeRaw || 'ـ',
        room: first.hall ? (formatRoomTag(first.hall) || faDigits(first.hall)) : 'ـ',
        professor: first.professor,
        units: first.units,
        status: 'upcoming',
        startHour,
        endHour,
        color: getToneForCourse(first, allCourses),
        isUpcomingDay: true,
        offsetDays: offset,
        dayLabel,
      };
      break;
    }
  }

  const workflows = snap.workflows || snap.announcements || [];
  const localNotes = getLocalNotes().map((n) => ({
    id: n.id,
    title: n.title || 'گزارش همگام‌سازی',
    body: n.body || '',
    color: n.color === 'warn' ? 'warn' : 'info',
    at: n.at,
    local: true,
  }));
  // اعلانات رسمی آموزشی فقط شامل درخواست‌ها و اطلاعیه‌های دانشگاهی، بدون پیام‌های سیستمی همگام‌سازی
  const announcements = workflows.slice(0, 6).map((w, i) => ({
    id: w.id || `a${i}`,
    title: w.title || 'درخواست آموزشی',
    body: w.body || w.status || '',
    color: i % 2 === 0 ? 'info' : 'warn',
  }));

  // آخرین ترم دارای نمره یا کل دروس نمره‌دار (تا در استوری یا کارت‌ها، ترم خالی جاری نمایش داده نشود)
  const termsWithGrades = (snap.transcripts || []).filter(
    (t) => Array.isArray(t.courses) && t.courses.some((c) => c.grade && c.grade !== 'ـ' && c.grade !== '-'),
  );
  const latestGradedTerm = termsWithGrades.length ? termsWithGrades[termsWithGrades.length - 1] : null;
  const gradeCourses = latestGradedTerm?.courses?.length
    ? latestGradedTerm.courses
    : (snap.courses || []).filter((c) => c.grade && c.grade !== 'ـ' && c.grade !== '-').slice(0, 12);
  const grades = gradeCourses.map((c, i) => {
    const reg = String(c.regStatus || '');
    const isDropped = reg === 'dropped' || /حذف\s*اضطرار|حذف\s*شده/i.test(String(c.status || ''));
    const isWait = reg === 'waitlist' || /انتظار/i.test(String(c.status || ''));
    return {
      course: c.name,
      unit: c.units || 0,
      score: isDropped ? 'حذف' : isWait ? 'انتظار' : c.grade && c.grade !== 'ـ' ? faDigits(c.grade) : '—',
      status: isDropped ? 'حذف اضطراری' : isWait ? 'در انتظار' : c.grade && c.grade !== 'ـ' ? 'قطعی' : 'در حال',
      regStatus: reg || (isDropped ? 'dropped' : isWait ? 'waitlist' : c.grade ? 'passed' : 'enrolled'),
      color: isDropped
        ? 'danger'
        : isWait
          ? 'warn'
          : ['success', 'primary', 'info', 'warn'][i % 4],
    };
  });

  const fin = snap.finance;
  const termFin =
    fin?.termsSummary?.find((t) => t.termId === currentTerm) || fin?.termsSummary?.[0];
  const finance = {
    balanceLabel: 'بدهی جاری',
    balance: faNum(fin?.totalDebtToman ?? 0),
    currency: 'تومان',
    totalBillRial: termFin?.totalBillRial || 0,
    totalPaidRial: termFin?.totalPaidRial || 0,
    debtToman: fin?.totalDebtToman || 0,
    isPaid: (fin?.totalDebtRial || 0) === 0,
    dateLabel: new Date().toLocaleDateString('fa-IR'),
    timeLabel: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }),
    items: (() => {
      const byTerm = new Map();
      for (const t of fin?.termsSummary || []) {
        const key = t.termId || t.termTitle || 'x';
        if (byTerm.has(key)) {
          const p = byTerm.get(key);
          for (const k of [
            'totalBillRial',
            'totalPaidRial',
            'debtRial',
            'fixedTuitionRial',
            'variableTuitionRial',
            'insuranceRial',
          ]) {
            p[k] = (p[k] || 0) + (t[k] || 0);
          }
          p.debtToman = Math.floor((p.debtRial || 0) / 10);
        } else {
          byTerm.set(key, { ...t });
        }
      }
      return [...byTerm.values()].slice(0, 6).map((t, i) => {
        const bill = Number(t.totalBillRial) || 0;
        const paid = Number(t.totalPaidRial) || 0;
        // اگر پرداختی با صورت‌حساب برابر یا بیشتر باشد یا بدهی صفر باشد، قطعاً تسویه شده است
        const isSettled = (bill > 0 && paid >= bill) || (Number(t.debtRial) || 0) <= 0 || t.status === 'تسویه کامل';
        const calculatedDebtRial = bill > paid ? bill - paid : 0;
        const debtToman = isSettled
          ? 0
          : Math.floor((calculatedDebtRial > 0 ? calculatedDebtRial : (Number(t.debtRial) || 0)) / 10);
        const termName = termIdToLabel(t.termId);
        return {
          id: t.termId || `f${i}`,
          title: termName ? `${termName} (${faDigits(t.termId)})` : t.termTitle || `ترم ${faDigits(t.termId)}`,
          amount: isSettled ? '۰' : faNum(debtToman),
          status: isSettled ? 'تسویه کامل' : 'پرداخت‌نشده',
          color: isSettled ? 'success' : 'danger',
          breakdown: [
            { label: 'شهریه ثابت', rial: t.fixedTuitionRial || 0 },
            { label: 'شهریه متغیر', rial: t.variableTuitionRial || 0 },
            { label: 'بیمه', rial: t.insuranceRial || 0 },
            { label: 'کل صورتحساب', rial: t.totalBillRial || 0 },
            { label: 'پرداختی', rial: t.totalPaidRial || 0 },
          ].filter((x) => x.rial > 0),
        };
      });
    })(),
  };

  const devProf = devDataset?.profile || {};
  const currentSid = profile.studentId || profile.auwId || getStudentId() || '';
  const isDevStudent = !currentSid || currentSid === devProf.studentId;

  const fullName = profile.fullName || (isDevStudent ? devProf.fullName : '') || '';
  const resolvedStudentId = currentSid || (isDevStudent ? devProf.studentId : '');
  const rawFaculty = profile.faculty || (isDevStudent ? devProf.faculty : '') || '';
  const major = profile.major || (isDevStudent ? devProf.major : '') || '';
  const college = rawFaculty
    ? (rawFaculty.startsWith('دانشکده') ? rawFaculty : `دانشکده ${rawFaculty}`)
    : (major ? (major.startsWith('دانشکده') ? major : `دانشکده ${major.replace(/—.*$/, '').trim()}`) : '');

  let level = profile.level || (isDevStudent ? devProf.level : '') || '';
  // مقطع واقعی از گزارش ۸۸ (B6) به‌صورت degree ثبت می‌شود — الأولى از حدسِ رقم شمارهٔ دانشجویی
  if (!level && profile.degree && profile.degree !== 'ـ') {
    level = profile.degree;
  }
  if (!level && resolvedStudentId) {
    // حدسِ آخرِ محصول: فقط وقتی هیچ قرینهٔ واقعی نداریم
    const rawSid = String(resolvedStudentId).replace(/\D/g, '');
    if (rawSid.length >= 7) {
      const degDigit = rawSid.length === 8 ? rawSid[3] : rawSid[2];
      if (degDigit === '3') level = 'کارشناسی';
      else if (degDigit === '2') level = 'کارشناسی ارشد';
      else if (degDigit === '1') level = 'دکتری';
      else level = 'کارشناسی';
    } else {
      level = 'کارشناسی';
    }
  }
  const term = profile.term || (isDevStudent ? devProf.term : '') || '';
  const photo = profile.photo || (isDevStudent ? devProf.photo : null);

  // واحد اخذشدهٔ ترم جاری: فقط دروس ثبت‌شده — حذف اضطراری و در انتظار حساب نمی‌شوند
  const curriculum = getCurriculumView();
  const scheduleUnits = allCourses.reduce((s, c) => {
    const isTa =
      c.classType === 'ta' ||
      c.category === 'ta' ||
      String(c.name || c.title || '').includes('حل تمرین');
    if (isTa) return s;
    return (
      s +
      (parseNum(c.units ?? c.unit) ||
        (isProjectCourse(c.name || c.title) ? 3 : isInternshipCourse(c.name || c.title) ? 2 : 0))
    );
  }, 0);

  const liveTerms = buildTermsFromLive(snap);
  const activeTermUnits = Number(liveTerms[0]?.totalUnits) || 0;

  // استخراج واحد ترم جاری از کارنامه (F1825 transcripts)
  const currentTranscript = (snap.transcripts || []).find((t) => String(t.termId) === String(currentTerm));
  const transcriptUnits = parseNum(currentTranscript?.registeredUnits) || 0;

  // استخراج واحد از متادیتای گزارش ۷۸ یا پروفایل (در پروفایل آزاد، totalUnits کل دوره است نه واحد اخذشده ترم!)
  const profileUnits =
    parseNum(profile.enrolledUnits) ||
    (profile.isManualProfile ? 0 : parseNum(profile.totalUnits)) ||
    0;

  // واحدهای ثبت‌شده در snap.courses برای ترم جاری
  const currentCourses = (snap.courses || []).filter((c) => {
    if (String(c.termId) !== String(currentTerm)) return false;
    const isTa =
      c.classType === 'ta' ||
      c.category === 'ta' ||
      String(c.name || c.title || '').includes('حل تمرین');
    if (isTa) return false;
    return courseState(c) !== 'dropped' && courseState(c) !== 'waitlist';
  });
  const currentCoursesUnits = currentCourses.reduce(
    (s, c) => s + (parseNum(c.units) || (isProjectCourse(c.name || c.title) ? 3 : isInternshipCourse(c.name || c.title) ? 2 : 0)),
    0
  );

  // واحد اخذشدهٔ ترم جاری: اولویت قطعی با مقادیر معتبر ترم جاری
  let enrolledUnits =
    scheduleUnits > 0
      ? scheduleUnits
      : currentCoursesUnits > 0
        ? currentCoursesUnits
        : transcriptUnits > 0
          ? transcriptUnits
          : profileUnits > 0
            ? profileUnits
            : activeTermUnits > 0
              ? activeTermUnits
              : curriculum?.enrolledCredits || parseNum(sum.credits) || 0;

  const droppedCourses = (snap.courses || []).filter(
    (c) => c.termId === currentTerm && courseState(c) === 'dropped',
  );
  const waitlistCourses = (snap.courses || []).filter(
    (c) => c.termId === currentTerm && courseState(c) === 'waitlist',
  );

  return {
    live: true,
    student: {
      fullName: cleanPersianText(fullName),
      studentId: resolvedStudentId ? faDigits(resolvedStudentId) : '',
      college: cleanPersianText(college),
      major: cleanPersianText(major),
      level: cleanPersianText(level),
      term,
      greeting: fullName ? `سلام ${cleanPersianText(fullName.split(' ')[0])}` : 'سلام',
      photo,
    },
    summary: {
      gpa: sum.gpa && sum.gpa !== 'ـ' ? faDigits(sum.gpa) : 'ـ',
      credits: faNum(enrolledUnits || 0),
      rawCredits: Number(enrolledUnits) || 0,
      enrolledCredits: Number(enrolledUnits) || 0,
      unpaid: faNum(sum.unpaidRial != null ? sum.unpaid : 0),
      unpaidRial: sum.unpaidRial || 0,
      debtToman: fin?.totalDebtToman ?? (sum.unpaidRial ? Math.floor(sum.unpaidRial / 10) : 0),
      isPaid: (sum.unpaidRial || 0) <= 0 || (fin?.totalDebtRial || 0) <= 0,
      nextClassIn: nextClass?.isUpcomingDay
        ? `${nextClass.dayLabel} ${nextClass.time}`
        : nextClass?.time || '—',
      droppedCount: droppedCourses.length,
      waitlistCount: waitlistCourses.length,
    },
    droppedCourses: droppedCourses.map((c) => ({
      name: c.name,
      code: c.code,
      units: c.units || 0,
    })),
    waitlistCourses: waitlistCourses.map((c) => ({
      name: c.name,
      code: c.code,
      units: c.units || 0,
    })),
    weekHours,
    termLabel: termIdToLabel(currentTerm) || '',
    currentTerm,
    todayClasses,
    week,
    announcements,
    localNotes,
    grades,
    finance,
    scheduleCourses: allCourses.map((c, i) => ({
      ...c,
      color: c.color || getToneForCourse(c, allCourses),
    })),
    profile,
    termsData: liveTerms,
    curriculum,
    exams: getExamsView(),
    nextClass,
  };
}

function parseNum(v) {
  if (typeof v === 'number') return v;
  const s = String(v || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^\d.]/g, '');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function normalizeType(t) {
  const s = String(t || '').trim();
  if (!s || s === 'ـ') return 'سایر';
  if (/پایه|مقدماتی/i.test(s)) return 'پایه';
  if (/تخصصی الزامی/i.test(s)) return 'تخصصی الزامی';
  if (/تخصصی اختیاری|تخصصی انتخابی/i.test(s)) return 'تخصصی اختیاری';
  if (/تخصصی/i.test(s)) return 'تخصصی';
  if (/اصلی/i.test(s)) return 'اصلی';
  if (/عمومی/i.test(s)) return 'عمومی';
  if (/اختیاری/i.test(s)) return 'اختیاری';
  if (/کارورزی|کارآموزی|پروژه/i.test(s)) return 'پروژه';
  return s;
}

function courseState(c, activeTermId = estimateCurrentBehestanTermId()) {
  const reg = String(c.regStatus || '');
  if (reg === 'dropped') return 'dropped';
  if (reg === 'waitlist') return 'waitlist';
  const st = String(c.status || '');
  const gm = String(c.gradeMode || '');
  const rt = String(c.regType || '');
  if (/حذف\s*اضطرار|حذف\s*شده|حذف\s*ايثار|حذف\s*ایثار/i.test(`${st} ${reg} ${gm}`)) return 'dropped';
  if (/انتظار|ليست\s*انتظار|لیست\s*انتظار/i.test(`${st} ${reg} ${rt}`)) return 'waitlist';
  const g = parseNum(c.grade);
  if (g !== null && g >= 10) return 'passed';
  if (/نپذیرفته|مشروط|مردود/i.test(st) || reg === 'failed') return 'failed';
  if (g !== null && g > 0) return 'failed';
  if (reg === 'passed' || c.passed === true || /قبول|گذرانده/i.test(st)) return 'passed';
  // روی برنامهٔ ثبت‌نام یا برچسب ثبت‌شده → در حال اخذ
  if (c.onSchedule || c.isRegistration || reg === 'registered') return 'enrolled';
  // ترم جاری بدون نمره و بدون وضعیت — enrolled
  if (!c.grade && (c.termId === activeTermId || c.isRegistration)) return 'enrolled';
  return 'unknown';
}

/**
 * چارت و نقشه راه تحصیلی
 * محاسبه کاملاً پویا برای تمامی رشته‌ها بر اساس دیتای بهستان بدون هرگونه هاردکد
 */
export function getCurriculumView() {
  if (!hasLiveData()) return null;
  const snap = getSnapshot();
  const currentTerm = detectCurrentTermId(snap?.courses || []) || estimateCurrentBehestanTermId();
  const scheduleCourses = getCurrentTermSchedule(currentTerm) || [];

  const all = [...(snap.courses || [])];

  // ادغام دروس ثبت‌نام‌شدهٔ ترم جاری از برنامه هفتگی (گزارش ۷۸ و ۸۸) با کارنامه (بدون کلاس‌های TA و دروس دستی)
  for (const sc of scheduleCourses) {
    if (!sc) continue;
    const scId = String(sc.id || '');
    if (
      scId.startsWith('ta_') ||
      scId.startsWith('custom_c_') ||
      sc.classType === 'ta' ||
      sc.category === 'ta' ||
      sc.customAdded === true ||
      /حل\s*تمرین/.test(String(sc.name || sc.course || sc.title || ''))
    ) {
      continue;
    }
    const scCode = cleanCourseCode(sc.code);
    const scName = cleanCourseName(sc.name || sc.course || sc.title || '');

    const existing = all.find((c) => {
      const cCode = cleanCourseCode(c.code);
      const cName = cleanCourseName(c.name || c.title || '');
      const matchTerm = !c.termId || c.termId === currentTerm;
      const matchIdentity = (scCode && cCode && scCode === cCode) || (scName && cName && scName === cName);
      return matchTerm && matchIdentity;
    });

    if (existing) {
      if (!existing.grade && !existing.isPassed) {
        existing.isRegistration = true;
        existing.regStatus = existing.regStatus || 'registered';
        existing.onSchedule = true;
      }
    } else {
      all.push({
        ...sc,
        termId: currentTerm,
        isRegistration: true,
        regStatus: 'registered',
        status: 'در حال اخذ',
        onSchedule: true,
      });
    }
  }

  if (!all.length && !snap.curriculumReport) return null;

  return buildCurriculumState(all, snap.profile, snap.curriculumStats, snap.curriculumReport, {
    report107Index: snap.report107Index,
    prereqGraph: snap.prereqGraph,
    qrResolvedRules: snap.qrResolvedRules,
    reg77: snap.reg77,
    schedule: snap.schedule,
    curriculumOverrides: snap.curriculumOverrides,
  }, snap.prereqGraph);
}

function buildTermsFromLive(snap) {
  const currentTerm = detectCurrentTermId(snap?.courses || []) || estimateCurrentBehestanTermId();
  const scheduleCourses = getCurrentTermSchedule(currentTerm) || [];

  const allCourses = [...(snap.courses || [])];

  // ادغام دروس برنامه جاری در کارنامه برای اطمینان از حضور دروس بدون نمره مانند پروژه و کارآموزی
  for (const sc of scheduleCourses) {
    if (!sc) continue;
    const isTa =
      sc.classType === 'ta' ||
      sc.category === 'ta' ||
      String(sc.name || sc.course || sc.title || '').includes('حل تمرین');
    if (isTa) continue; // کلاس‌های حل تمرین در کارنامه یا شبیه‌ساز معدل وارد نمی‌شوند

    const scCode = cleanCourseCode(sc.code);
    const scName = cleanCourseName(sc.name || sc.course || sc.title || '');

    const existing = allCourses.find((c) => {
      const matchTerm = !c.termId || c.termId === currentTerm;
      const cCode = cleanCourseCode(c.code);
      const cName = cleanCourseName(c.name || c.title || '');
      return matchTerm && ((scCode && cCode && scCode === cCode) || (scName && cName && scName === cName));
    });

    if (existing) {
      if (!existing.units || Number(existing.units) === 0) {
        existing.units = sc.units || (isProjectCourse(sc.name) ? 3 : isInternshipCourse(sc.name) ? 2 : 0);
      }
    } else {
      allCourses.push({
        ...sc,
        termId: currentTerm,
        units: sc.units || (isProjectCourse(sc.name) ? 3 : isInternshipCourse(sc.name) ? 2 : 0),
        status: 'در حال اخذ',
        regStatus: 'registered',
      });
    }
  }

  let deletedList = [];
  try {
    if (typeof localStorage !== 'undefined') {
      const rawCurrent = localStorage.getItem('sarvestan_schedule_deleted_courses');
      const rawLegacy = localStorage.getItem('sarvestan_behestan_deleted_courses');
      const listA = rawCurrent ? JSON.parse(rawCurrent) : [];
      const listB = rawLegacy ? JSON.parse(rawLegacy) : [];
      deletedList = [
        ...(Array.isArray(listA) ? listA : []),
        ...(Array.isArray(listB) ? listB : []),
      ].filter((d) => {
        if (!d) return false;
        const isTa =
          d.classType === 'ta' ||
          d.category === 'ta' ||
          String(d.name || d.title || '').includes('حل تمرین');
        return !isTa;
      });
    }
  } catch {}

  const isTaCourseRecord = (c) =>
    Boolean(
      c &&
        (c.classType === 'ta' ||
          c.category === 'ta' ||
          /حل\s*تمرین|\bTA\b|تی[\s]*ای/i.test(String(c.name || c.title || '')))
    );

  const activeAllCourses = allCourses.filter((c) => {
    if (!c || isTaCourseRecord(c)) return false;
    if (!deletedList.length) return true;
    const cCode = cleanCourseCode(c.code);
    const cName = cleanCourseName(c.name || c.title || '');
    return !deletedList.some((d) => {
      if (d.id && c.id && d.id === c.id) return true;
      const dCode = cleanCourseCode(d.code);
      const dName = cleanCourseName(d.name || d.title || '');
      if (dCode && cCode && dCode === cCode) {
        if (!dName || dName === cName) return true;
      }
      return false;
    });
  });

  const transMap = new Map((snap.transcripts || []).map((t) => [String(t.termId), t]));
  const byTerm = new Map();
  for (const c of activeAllCourses) {
    const tid = c.termId || 'unknown';
    if (!byTerm.has(tid)) byTerm.set(tid, []);
    byTerm.get(tid).push(c);
  }
  const termIds = [...byTerm.keys()].sort().reverse();
  if (!termIds.length) return [];

  return termIds.map((tid, ti) => {
    const list = byTerm.get(tid);
    const tr = transMap.get(String(tid));
    const scored = list.filter((c) => {
      const st = courseState(c);
      if (st === 'dropped' || st === 'waitlist') return false;
      return parseNum(c.grade) !== null;
    });
    const passedList = list.filter((c) => courseState(c) === 'passed');
    const gpa =
      tr?.termGpa && tr.termGpa !== 'ـ'
        ? tr.termGpa
        : scored.length > 0
          ? (
              scored.reduce((s, c) => s + (parseNum(c.grade) || 0) * (c.units || 1), 0) /
              scored.reduce((s, c) => s + (c.units || 1), 0)
            ).toFixed(2)
          : 'ـ';

    const passedUnits =
      tr?.passedUnits != null
        ? tr.passedUnits
        : passedList.reduce((s, c) => s + (c.units || 0), 0);

    const calculatedTotal = list
      .filter((c) => courseState(c) !== 'dropped' && courseState(c) !== 'waitlist')
      .reduce((s, c) => s + (c.units || (isProjectCourse(c.name) ? 3 : isInternshipCourse(c.name) ? 2 : 0)), 0);

    const totalUnits =
      ti === 0
        ? Math.max(tr?.registeredUnits || 0, calculatedTotal)
        : (tr?.registeredUnits != null ? tr.registeredUnits : calculatedTotal);

    return {
      id: tid,
      name: termIdToLabel(tid) || `ترم ${faDigits(tid)}`,
      shortName: termIdToLabel(tid) || `ترم ${faDigits(tid)}`,
      gpa: faDigits(gpa),
      totalUnits,
      passedUnits,
      droppedUnits:
        tr?.droppedUnits != null
          ? tr.droppedUnits
          : list.filter((c) => courseState(c) === 'dropped').reduce((s, c) => s + (c.units || 0), 0),
      status: ti === 0 ? 'در حال ثبت نمرات' : 'تایید نهایی',
      courses: (() => {
        const usedIds = new Set();
        return list.map((c, i) => {
        const raw = c.grade && c.grade !== 'ـ' && c.grade !== '-' ? parseNum(c.grade) : null;
        const st = courseState(c);
        let status = 'در حال';
        let displayScore = '—';
        let color = 'warn';

        if (st === 'dropped') {
          status = 'حذف اضطراری';
          displayScore = 'حذف';
          color = 'danger';
        } else if (st === 'waitlist') {
          status = 'در انتظار';
          displayScore = 'انتظار';
          color = 'warn';
        } else if (raw != null) {
          status = 'قطعی';
          displayScore = faDigits(raw.toFixed(2));
          color = raw >= 10 ? 'success' : 'danger';
        } else if (c.status === 'قبول' || st === 'passed') {
          status = 'قطعی';
          displayScore = 'قبول';
          color = 'success';
        } else if (c.status === 'مردود' || st === 'failed') {
          status = 'قطعی';
          displayScore = 'مردود';
          color = 'danger';
        }

        // تطبیق با برنامه هفتگی برای رنگ سفارشی و وضعیت شبیه‌ساز معدل
        const sched = getCurrentTermSchedule(tid) || [];
        const schedCourse = sched.find((sc) => {
          if (!sc || isTaCourseRecord(sc)) return false;
          if (c.id && sc.id && String(c.id) === String(sc.id)) return true;
          if (c.code && sc.code && cleanCourseCode(c.code) === cleanCourseCode(sc.code)) return true;
          if (c.name && (sc.name || sc.title) && cleanCourseName(c.name) === cleanCourseName(sc.name || sc.title)) return true;
          return false;
        });

        const effectiveIncludeInGpa =
          schedCourse?.includeInGpa !== undefined
            ? schedCourse.includeInGpa
            : c.includeInGpa !== undefined
              ? c.includeInGpa
              : true;

        const effectiveColor = schedCourse?.color || c.color || color;

        const rawId = String(c.code || c.id || `c${i}`);
        const uniqueId = usedIds.has(rawId) ? `${rawId}_${i}` : rawId;
        usedIds.add(uniqueId);

        return {
          id: uniqueId,
          rawId: c.id || '',
          rawCode: c.code || '',
          code: c.code ? faDigits(c.code) : String(i + 1),
          course: c.name,
          unit: c.units || (isProjectCourse(c.name) ? 3 : isInternshipCourse(c.name) ? 2 : 0),
          score: raw,
          displayScore,
          status,
          color: effectiveColor,
          regStatus: st,
          includeInGpa: effectiveIncludeInGpa !== false,
        };
      });
      })(),
    };
  });
}

function parseRange(raw) {
  const s = String(raw || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const m = s.match(/(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})/);
  if (m) {
    const t1 = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    const t2 = parseInt(m[3], 10) * 60 + parseInt(m[4], 10);
    return {
      start: Math.min(t1, t2),
      end: Math.max(t1, t2),
    };
  }
  const single = s.match(/(\d{1,2}):(\d{2})/);
  if (single) {
    const t = parseInt(single[1], 10) * 60 + parseInt(single[2], 10);
    return { start: t, end: t + 90 };
  }
  return null;
}

function rangeOverlap(s1, e1, s2, e2) {
  const start = Math.max(s1, s2);
  const end = Math.min(e1, e2);
  return Math.max(0, end - start);
}

function fmtSlot(mins) {
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

function courseSlots(c) {
  if (Array.isArray(c.daySlots) && c.daySlots.length) return c.daySlots;
  if (Array.isArray(c.days) && c.days.length) {
    return c.days.map((d) => ({
      day: d,
      time: c.time || c.classTimeRaw || '',
      hall: c.hall || 'ـ',
    }));
  }
  return [];
}

const CANONICAL_SLOTS_KNTU = [
  { id: 'early', start: 420, end: 510, label: '۰۷:۰۰ – ۰۸:۳۰', optional: true },
  { id: 'slot-1', start: 450, end: 540, label: '۰۷:۳۰ – ۰۹:۰۰', optional: false },
  { id: 'slot-2', start: 540, end: 630, label: '۰۹:۰۰ – ۱۰:۳۰', optional: false },
  { id: 'slot-3', start: 630, end: 720, label: '۱۰:۳۰ – ۱۲:۰۰', optional: false },
  { id: 'lunch', start: 720, end: 810, label: '۱۲:۰۰ – ۱۳:۳۰', optional: true },
  { id: 'slot-4', start: 810, end: 900, label: '۱۳:۳۰ – ۱۵:۰۰', optional: false },
  { id: 'slot-5', start: 900, end: 990, label: '۱۵:۰۰ – ۱۶:۳۰', optional: false },
  { id: 'slot-6', start: 990, end: 1080, label: '۱۶:۳۰ – ۱۸:۰۰', optional: false },
  { id: 'evening', start: 1080, end: 1170, label: '۱۸:۰۰ – ۱۹:۳۰', optional: true },
];

const CANONICAL_SLOTS_AUT = [
  { id: 'slot-1', start: 465, end: 555, label: '۰۷:۴۵ – ۰۹:۱۵', optional: false },
  { id: 'slot-2', start: 555, end: 645, label: '۰۹:۱۵ – ۱۰:۴۵', optional: false },
  { id: 'slot-3', start: 645, end: 735, label: '۱۰:۴۵ – ۱۲:۱۵', optional: false },
  { id: 'lunch', start: 735, end: 810, label: '۱۲:۱۵ – ۱۳:۳۰', optional: true },
  { id: 'slot-4', start: 810, end: 900, label: '۱۳:۳۰ – ۱۵:۰۰', optional: false },
  { id: 'slot-5', start: 900, end: 990, label: '۱۵:۰۰ – ۱۶:۳۰', optional: false },
  { id: 'slot-6', start: 990, end: 1080, label: '۱۶:۳۰ – ۱۸:۰۰', optional: false },
  { id: 'evening', start: 1080, end: 1170, label: '۱۸:۰۰ – ۱۹:۳۰', optional: true },
];

// دانشگاه شاهد: پنج بازهٔ اختصاصی دوساعته — ۰۸:۰۰ تا ۱۹:۰۰ با تنفس نماز و ناهار ۱۲:۰۰ تا ۱۳:۰۰
const CANONICAL_SLOTS_SHAHED = [
  { id: 'slot-1', start: 480, end: 600, label: '۰۸:۰۰ – ۱۰:۰۰', optional: false },
  { id: 'slot-2', start: 600, end: 720, label: '۱۰:۰۰ – ۱۲:۰۰', optional: false },
  { id: 'slot-3', start: 780, end: 900, label: '۱۳:۰۰ – ۱۵:۰۰', optional: false },
  { id: 'slot-4', start: 900, end: 1020, label: '۱۵:۰۰ – ۱۷:۰۰', optional: false },
  { id: 'slot-5', start: 1020, end: 1140, label: '۱۷:۰۰ – ۱۹:۰۰', optional: false },
];

// ساعت تنفس نماز و ناهار به تفکیک دانشگاه
export function getLunchBreakLabel() {
  const uni = getSelectedUniversity();
  if (uni === 'shahed') return { start: '۱۲:۰۰', end: '۱۳:۰۰' };
  return { start: '۱۲:۳۰', end: '۱۳:۳۰' };
}

export function getScheduleMatrix() {
  if (!hasLiveData()) return EMPTY_MATRIX;
  const snap = getSnapshot();
  const currentTerm = detectCurrentTermId(snap?.courses || []) || estimateCurrentBehestanTermId();
  const courses = getCurrentTermSchedule(currentTerm);
  if (!courses.length) return EMPTY_MATRIX;

  const baseDays = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه'];
  const hasThu = courses.some((c) => courseSlots(c).some((s) => s.day === 'پنجشنبه'));
  const hasFri = courses.some((c) => courseSlots(c).some((s) => s.day === 'جمعه'));
  const days = [...baseDays];
  if (hasThu) days.push('پنجشنبه');
  if (hasFri) days.push('جمعه');

  // استخراج تمام بازه‌های زمانی کلاس‌ها برای تحلیل الگوی زمان‌بندی
  const allSlotRanges = [];
  for (const c of courses) {
    for (const s of courseSlots(c)) {
      const r = parseRange(s.time);
      if (r) allSlotRanges.push(r);
    }
  }

  // تشخیص خودکار دانشگاه یا الگوی ساعتی (امیرکبیر با دقایق ۴۵ و ۱۵ در برابر خواجه نصیر با ۳۰ و ۰۰)
  const selectedUni = getSelectedUniversity();
  const hasAutPattern = allSlotRanges.some((r) => {
    const sm = r.start % 60;
    return sm === 45 || sm === 15;
  });
  const isShahed = selectedUni === 'shahed';
  const isAut = !isShahed && (selectedUni === 'aut' || hasAutPattern);
  const canonicalDefs = isShahed ? CANONICAL_SLOTS_SHAHED : isAut ? CANONICAL_SLOTS_AUT : CANONICAL_SLOTS_KNTU;

  const isEarlyActive = allSlotRanges.some(
    (r) => r.start < (isAut ? 465 : 450) && rangeOverlap(r.start, r.end, 420, 510) >= 30,
  );
  const isLunchActive = allSlotRanges.some(
    (r) => rangeOverlap(r.start, r.end, isAut ? 735 : 720, 810) >= 35,
  );
  const isEveningActive = allSlotRanges.some(
    (r) => r.end > 1080 && rangeOverlap(r.start, r.end, 1080, 1170) >= 30,
  );

  const activeSlots = canonicalDefs.filter((sd) => {
    if (sd.id === 'early') return isEarlyActive;
    if (sd.id === 'lunch') return isLunchActive;
    if (sd.id === 'evening') return isEveningActive;
    return true;
  });

  const slots = activeSlots.map((sd) => sd.label);
  const cells = {};

  courses.forEach((c, ci) => {
    const tone = c.color || COURSE_TONES[ci % COURSE_TONES.length];
    for (const s of courseSlots(c)) {
      const di = days.indexOf(s.day);
      if (di < 0) continue;
      const r = parseRange(s.time);
      if (!r) continue;

      const duration = r.end - r.start;
      const overlaps = activeSlots.map((sd, idx) => ({
        idx,
        slotDef: sd,
        overlap: rangeOverlap(r.start, r.end, sd.start, sd.end),
        startDiff: Math.abs(sd.start - r.start),
      }));

      let matched = [];
      if (duration <= 105) {
        // کلاس‌های استاندارد (۷۵ تا ۹۰ یا ۱۰۰ دقیقه) دقیقاً به بهترین اسلات منطبق می‌شوند
        const best = overlaps.reduce((max, cur) => {
          if (cur.overlap > max.overlap) return cur;
          if (cur.overlap === max.overlap && cur.startDiff < max.startDiff) return cur;
          return max;
        }, overlaps[0]);
        matched = [{ idx: best.idx, isContinuation: false }];
      } else {
        // کلاس‌های چندساعته (کارگاه‌های ۳ ساعته، ۲ ساعته و...)
        const sortedOverlaps = overlaps.filter((x) => x.overlap >= 40).sort((a, b) => a.idx - b.idx);
        if (sortedOverlaps.length === 0) {
          const best = overlaps.reduce((max, cur) => (cur.overlap > max.overlap ? cur : max), overlaps[0]);
          matched = [{ idx: best.idx, isContinuation: false }];
        } else {
          matched = sortedOverlaps.map((item, i) => ({
            idx: item.idx,
            isContinuation: i > 0,
          }));
        }
      }

      for (const m of matched) {
        const item = {
          id: c.id || c.code || `course_${ci}`,
          code: c.code,
          title: c.name || c.title || 'درس',
          room: formatRoomTag(s.hall || c.hall) || s.hall || c.hall || 'ـ',
          professor: c.professor || 'ـ',
          time: s.time || c.time || '',
          color: c.color || tone,
          course: c,
          virtualUrl: c.virtualUrl,
          hasVirtualClass: c.hasVirtualClass,
          isContinuation: m.isContinuation,
          range: r,
        };

        const key = `${m.idx}-${di}`;
        if (!cells[key]) {
          cells[key] = {
            ...item,
            items: [item],
            hasConflict: false,
          };
        } else {
          const existingItems = cells[key].items || [cells[key]];
          const isDuplicate = existingItems.some(
            (x) =>
              (x.id && item.id && String(x.id) === String(item.id)) ||
              (x.code && item.code && String(x.code) === String(item.code) && x.title === item.title) ||
              (x.title === item.title && x.professor === item.professor),
          );
          if (!isDuplicate) {
            // تداخل واقعی فقط زمانی است که بازه زمانی دقیق دو درس با هم همپوشانی معنادار (حداقل ۲۰ دقیقه) داشته باشند
            const hasRealConflict = existingItems.some((x) => {
              if (x.isContinuation && item.isContinuation) return false;
              if (x.range && item.range) {
                return rangeOverlap(x.range.start, x.range.end, item.range.start, item.range.end) >= 20;
              }
              return true;
            });

            cells[key] = {
              ...cells[key],
              items: [...existingItems, item],
              hasConflict: hasRealConflict,
            };
          }
        }
      }
    }
  });

  return { days, slots, cells, isAut };
}

let _persianFmt = null;
function persianFmt() {
  if (!_persianFmt) {
    try {
      _persianFmt = new Intl.DateTimeFormat('en-u-ca-persian', {
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        timeZone: 'Asia/Tehran',
      });
    } catch {
      _persianFmt = null;
    }
  }
  return _persianFmt;
}

function gregToPersianParts(gy, gm, gd) {
  const fmt = persianFmt();
  if (!fmt) return null;
  try {
    const p = fmt.formatToParts(new Date(Date.UTC(gy, gm - 1, gd, 12)));
    const get = (k) => Number(p.find((x) => x.type === k)?.value || 0);
    if (!get('year')) return null;
    return [get('year'), get('month'), get('day')];
  } catch {
    return null;
  }
}

export function jalaliToDate(jy, jm, jd) {
  let y = Number(jy);
  let m = Number(jm);
  let d = Number(jd);
  if (!y || !m || !d) return null;
  let gy;
  if (y > 979) {
    gy = 1600;
    y -= 979;
  } else {
    gy = 621;
  }
  let days =
    365 * y +
    Math.floor(y / 33) * 8 +
    Math.floor(((y % 33) + 3) / 4) +
    78 +
    d +
    (m < 7 ? (m - 1) * 31 : (m - 7) * 30 + 186);
  gy += 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  const sal_a = [
    0,
    31,
    (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0 ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  let gm;
  for (gm = 0; gm < 13 && days >= sal_a[gm]; gm++) {
    days -= sal_a[gm];
  }
  const gd = days + 1;
  return new Date(gy, gm - 1, gd, 12, 0, 0);
}

function toLatinDigits(s) {
  return String(s || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

export function getExamsView() {
  try {
    const snap = getSnapshot();
    if (!snap) return [];
    const currentTerm = (snap.courses && detectCurrentTermId(snap.courses)) || estimateCurrentBehestanTermId();
    const allCourses = getCurrentTermSchedule(currentTerm) || [];
    const examsMap = snap.exams || {};

    const latestNonEmptyExamKey = Object.keys(examsMap)
      .filter((k) => Array.isArray(examsMap[k]) && examsMap[k].length > 0)
      .sort()
      .reverse()[0];

    const targetList =
      (Array.isArray(examsMap[currentTerm]) && examsMap[currentTerm].length ? examsMap[currentTerm] : null) ||
      (latestNonEmptyExamKey ? examsMap[latestNonEmptyExamKey] : null) ||
      [];

    // ادغام امتحانات ثبت‌شده یا ویرایش‌شده توسط کاربر
    const getCat = (e) =>
      e?.category ||
      e?.examType ||
      (String(e?.name || e?.course || '').includes('کوییز')
        ? 'quiz'
        : String(e?.name || e?.course || '').includes('میان')
        ? 'midterm'
        : 'final');

    const allExamsEntries = Object.values(examsMap).filter(Array.isArray).flat();
    const customExams = allExamsEntries.filter((e) => e && (e.customAdded || e.customEdited));

    const combinedList = [...targetList];
    for (const ce of customExams) {
      const ceCat = getCat(ce);
      const exists = combinedList.some((x) => {
        if (!x) return false;
        if (x.id && ce.id && String(x.id) === String(ce.id)) return true;
        if (getCat(x) !== ceCat) return false;
        if (ce.customAdded && x.id && ce.id && String(x.id) !== String(ce.id)) return false;
        return Boolean(x.code && ce.code && String(x.code) === String(ce.code));
      });
      if (!exists) {
        combinedList.push(ce);
      }
    }

    const list = combinedList.length > 0 ? combinedList : allExamsEntries;
    if (!Array.isArray(list) || !list.length) return [];

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return list
      .filter((e) => e && typeof e === 'object')
      .map((e, idx) => {
        const latin = toLatinDigits(e.examDate || '');
        const dm = latin.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
        if (!dm) return null;

        const jy = parseInt(dm[1], 10);
        const jm = parseInt(dm[2], 10);
        const jd = parseInt(dm[3], 10);
        const d = jalaliToDate(jy, jm, jd);
        if (!d || isNaN(d)) return null;

        // نرمال‌سازی هر دو تاریخ به ابتدای روز (ساعت ۰۰:۰۰:۰۰) جهت محاسبه دقیق و بدون خطای روزشمار
        const targetDate = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
        const todayDate = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0, 0);
        const daysLeft = Math.round((targetDate.getTime() - todayDate.getTime()) / 86400000);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        const isoDate = `${y}-${m}-${day}`;
        const jalaliParts = { year: jy, month: jm, day: jd };

        const courseCodeClean = String(e.courseCode || e.code || '').replace(/\D/g, '');
        const eNameNorm = String(e.name || e.course || '').trim();
        const matchedCourse = allCourses.find((c) => {
          if (c.classType === 'ta' || c.category === 'ta') return false;
          const cCodeClean = String(c.code || '').replace(/\D/g, '');
          if (cCodeClean && courseCodeClean && cCodeClean === courseCodeClean) return true;
          const cNameNorm = String(c.name || c.title || '').trim();
          return (
            cNameNorm &&
            eNameNorm &&
            (cNameNorm === eNameNorm || cNameNorm.includes(eNameNorm) || eNameNorm.includes(cNameNorm))
          );
        });

        const unitVal =
          Number(e.units ?? e.unit) ||
          Number(matchedCourse?.units ?? matchedCourse?.unit) ||
          (isProjectCourse(eNameNorm) ? 3 : isInternshipCourse(eNameNorm) ? 2 : 0);

        const category =
          e.category ||
          e.examType ||
          (eNameNorm.includes('کوییز') ? 'quiz' : eNameNorm.includes('میان') ? 'midterm' : 'final');

        return {
          id: e.id || e.code || `exam_${idx}`,
          course: e.name || e.course || '',
          code: e.code ? faDigits(e.code) : (matchedCourse?.code ? faDigits(matchedCourse.code) : ''),
          unit: unitVal,
          units: unitVal,
          category,
          instructor: e.professor || e.instructor || matchedCourse?.professor || 'ـ',
          day: e.day || '',
          examDate: e.examDate || 'ـ',
          examTime: e.examTime || 'ـ',
          room: formatRoomTag(e.hall || e.room) || e.hall || e.room || 'ـ',
          seat:
            e.chairNumber || e.seatNumber || (e.seat && e.seat !== '—' && e.seat !== 'ـ' ? e.seat : '')
              ? faDigits(e.chairNumber || e.seatNumber || e.seat)
              : '—',
          daysLeft,
          color: e.color || getToneForCourse(e, allCourses),
          isUrgent: daysLeft >= 0 && daysLeft <= 7,
          isCritical: daysLeft >= 0 && daysLeft <= 3,
          jalaliParts,
          isoDate,
        };
      })
      .filter((e) => Boolean(e && e.course && e.daysLeft !== null && e.isoDate))
      .sort((a, b) => {
        const aUpcoming = a.daysLeft >= 0;
        const bUpcoming = b.daysLeft >= 0;
        if (aUpcoming && !bUpcoming) return -1;
        if (!aUpcoming && bUpcoming) return 1;
        if (aUpcoming && bUpcoming) return a.daysLeft - b.daysLeft;
        return b.daysLeft - a.daysLeft;
      });
  } catch (e) {
    console.warn('[getExamsView]', e);
    return [];
  }
}
