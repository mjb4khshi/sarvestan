/**
 * سنک کامل داده‌های گلستان ۱.۰ علم و صنعت (golestan.iust.ac.ir)
 * بهستان ۲.۰ (.svc) روی این سامانه وجود ندارد؛ تمام داده‌ها از PostBack وب‌فرم و گزارش‌های XML می‌آید:
 *   - 0;11130 (منو): تازه‌سازی تیکت
 *   - 0;12310 (F1802 اطلاعات جامع): پروفایل، عکس دانشجو، معدل، واحدهای گذرانده، خلاصه همهٔ ترم‌ها و مالی
 *   - 0;10190 (F0546 مشخصات شخصی): تاریخ تولد، کد ملی، موبایل
 *   - 1;423  (نتیجه ثبت‌نام): دروس ترم جاری، اساتید، واحدها، زمان و مکان کلاس‌ها و تاریخ امتحان
 *   - 1;78   (برنامه هفتگی): فال‌بک/تکمیل ماتریس برنامه هفتگی
 *   - 1;428  (کارت امتحان): برنامه دقیق امتحانات پایان‌ترم + شماره صندلی/محل
 *   - 1;272  (تطبیق دروس فارغ‌التحصیلی): چارت کامل ۱۹ دسته‌ای + تمام دروس گذرانده و نمرات ترم‌های قبل
 */

import {
  fetchStudentInfo,
  fetchComprehensive1802,
  fetchFinance,
  runReport,
  parseReport423Registration,
  parseIustReport78,
  parseIustReport428,
  parseIustReport272,
  tableToCourses,
  tableToExams,
  openForm,
} from './golestan1';
import {
  updatePart,
  setScheduleForTerm,
  setExamsForTerm,
  mergeCourses,
  markSyncStatus,
  getSnapshot,
} from './store';
import { getStudentId, saveManualSession, clearSession } from './session';
import { detectCurrentTermId } from './parsers';
import { parseLivePrereqProgram } from './sharedReportParsers';

function mergeProfile(partial) {
  let prev = null;
  try {
    prev = JSON.parse(localStorage.getItem('sarvestan_live_profile') || 'null');
  } catch {}
  const clean = {};
  for (const [k, v] of Object.entries(partial || {})) {
    if (v !== undefined && v !== null && v !== '') clean[k] = v;
  }
  const basePrev = prev ? { ...prev } : {};
  if (prev?.studentId && partial?.studentId && String(prev.studentId) !== String(partial.studentId)) {
    delete basePrev.birthDate;
    delete basePrev.firstName;
  }
  updatePart({ profile: { ...basePrev, ...clean, university: 'iust', isLoggedIn: true } });
}

function isSessionProblem(msg) {
  return /VIEWSTATE|منقض|نشست|403|End Session|again|مجدد|AutoLogOff|کد24|کد56|احراز هويت|كارنكردن|کارنکردن/i.test(
    String(msg || ''),
  );
}

/** باز کردن منوی میزکار (0;11130) تا وضعیت و بلیط نشست تازه شود */
async function bootstrapTicket() {
  const state = await openForm('0;11130');
  if (state.page?.ticket) {
    saveManualSession({ ticket: state.page.ticket, userId: state.page.uid || undefined });
  }
  return state;
}

export async function runIustSync() {
  const results = {
    schedule: 0,
    exams: 0,
    courses: 0,
    transcripts: 0,
    curriculum: false,
    finance: false,
    profile: false,
    errors: [],
  };

  markSyncStatus('syncing', { error: undefined });

  try {
    await bootstrapTicket();
  } catch (e) {
    const msg = e?.message || String(e);
    results.errors.push(`menu: ${msg}`);
    console.warn('[iustSync menu bootstrap warning]', msg);
  }

  let knownStudentId = getStudentId() || getSnapshot()?.profile?.studentId || '';
  let latestTermFromComp = '';
  let fetchedTranscripts = [];

  // ── ۱. اطلاعات جامع دانشجو (F1802 / 0;12310): پروفایل + عکس + ترم‌ها + مالی ──
  if (knownStudentId) {
    try {
      const comp = await fetchComprehensive1802(knownStudentId);
      if (comp?.profile && (comp.profile.fullName || comp.profile.major || comp.profile.gpa)) {
        mergeProfile({
          ...comp.profile,
          studentId: knownStudentId,
        });
        results.profile = true;
      }
      if (comp?.transcripts?.length) {
        fetchedTranscripts = comp.transcripts;
        latestTermFromComp = comp.latestTermId || '';
        updatePart({ transcripts: fetchedTranscripts });
        results.transcripts = fetchedTranscripts.length;
      }
      if (comp?.finance) {
        updatePart({ finance: comp.finance });
        results.finance = true;
      }
      if (results.profile || results.transcripts) {
        markSyncStatus('live', { phase: 'comprehensive', lastResults: results });
      }
    } catch (e) {
      results.errors.push(`f1802: ${e?.message || e}`);
    }
  }

  // ── ۲. مشخصات شخصی تکمیلی (F0546 / 0;10190): تاریخ تولد، کدملی، موبایل ──
  try {
    const prevBirthDate = getSnapshot()?.profile?.birthDate || '';
    const info = await fetchStudentInfo();
    if (info?.fullName || info?.faculty || info?.major || info?.studentId || info?.birthDate) {
      if (info.studentId && !knownStudentId) {
        knownStudentId = info.studentId;
        saveManualSession({ studentId: info.studentId });
      }
      mergeProfile({
        fullName: info.fullName || undefined,
        faculty: info.faculty || undefined,
        studentId: info.studentId || knownStudentId || undefined,
        nationalId: info.nationalCode || undefined,
        birthDate: info.birthDate || undefined,
        fatherName: info.fatherName || undefined,
        mobile: info.mobile || undefined,
        email: info.email || undefined,
      });
      if (info.birthDate && info.birthDate !== prevBirthDate) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sarvBirthdayUpdated'));
        }
        import('../classAlarms')
          .then((m) => m.scheduleSpecialDayReminders?.())
          .catch(() => {});
      }
      results.profile = true;
      markSyncStatus('live', { phase: 'profile', lastResults: results });
    }
  } catch (e) {
    results.errors.push(`info: ${e?.message || e}`);
  }

  // ── ۳. گزارش ۴۲۳ (نتیجه ثبت‌نام — فوری با isb=4): برنامه، اساتید، واحدها و امتحانات ──
  const snapTerm = detectCurrentTermId(getSnapshot()?.courses || []);
  let currentTerm = latestTermFromComp || snapTerm || '';
  let examsFrom423 = [];

  try {
    const rep423 = await runReport('423', { term: currentTerm || null });
    const parsed423 = parseReport423Registration(rep423.xmlDat, rep423.termId || currentTerm);
    const termId = parsed423.termId || rep423.termId || currentTerm || '4051';
    if (parsed423.meta?.major || parsed423.meta?.level) {
      mergeProfile({
        major: parsed423.meta.major || undefined,
        level: parsed423.meta.level || undefined,
        studentId: parsed423.meta.studentId || knownStudentId || undefined,
      });
    }
    if (parsed423.courses.length) {
      setScheduleForTerm(termId, parsed423.courses, 'iust-423');
      mergeCourses(parsed423.courses);
      results.schedule += parsed423.courses.length;
      results.courses += parsed423.courses.length;
      currentTerm = termId;
      if (parsed423.exams.length) {
        examsFrom423 = parsed423.exams;
        setExamsForTerm(termId, parsed423.exams);
        results.exams = parsed423.exams.length;
      }
      markSyncStatus('live', { phase: 'report-423', lastResults: results });
    }
  } catch (e) {
    results.errors.push(`423: ${e?.message || e}`);
  }

  // ── ۴. گزارش ۷۸ (برنامه هفتگی — فال‌بک اگر ۴۲۳ خالی بود یا برای تکمیل برنامه) ──
  if (results.schedule === 0) {
    try {
      const rep78 = await runReport('78', { term: currentTerm || null });
      const parsed78 = parseIustReport78(rep78.xmlDat, rep78.termId || currentTerm);
      const courses78 = parsed78.courses?.length
        ? parsed78.courses
        : tableToCourses(rep78.tables, rep78.termId || currentTerm);
      const termId = parsed78.termId || rep78.termId || currentTerm || '4051';
      if (courses78.length) {
        setScheduleForTerm(termId, courses78, 'iust-78');
        mergeCourses(courses78);
        results.schedule += courses78.length;
        results.courses += courses78.length;
        currentTerm = termId;
        markSyncStatus('live', { phase: 'report-78', lastResults: results });
      }
    } catch (e) {
      results.errors.push(`78: ${e?.message || e}`);
    }
  }

  // ── ۵. گزارش ۴۲۸ (کارت امتحانات پایان‌ترم) ──
  try {
    const rep428 = await runReport('428', { term: currentTerm || null });
    const parsed428 = parseIustReport428(rep428.xmlDat, rep428.termId || currentTerm);
    const exams428 = parsed428.exams?.length
      ? parsed428.exams
      : tableToExams(rep428.tables, rep428.termId || currentTerm);
    const termId = parsed428.termId || rep428.termId || currentTerm || '4051';
    if (exams428.length) {
      // فقط اگر ۴۲۸ تاریخ واقعی داشت یا ۴۲۳ خالی بود جایگزین کن
      const withDates = exams428.filter((ex) => ex.examDate && /\d/.test(ex.examDate));
      if (withDates.length || !examsFrom423.length) {
        setExamsForTerm(termId, withDates.length ? withDates : exams428);
        results.exams = (withDates.length ? withDates : exams428).length;
      }
    }
    if (!results.finance && parsed428.debtRial !== null && parsed428.debtRial !== undefined) {
      const debtRial = parsed428.debtRial;
      updatePart({
        finance: {
          totalDebtRial: debtRial,
          totalDebtToman: Math.floor(debtRial / 10),
          status: debtRial > 0 ? 'بدهکار' : 'تسویه کامل',
          termsSummary: [],
          transactions: [],
        },
      });
      results.finance = true;
    }
  } catch (e) {
    results.errors.push(`428: ${e?.message || e}`);
  }

  // ── ۶. گزارش ۲۷۲ (تطبیق دروس دانشجو برای فارغ‌التحصیلی): چارت کامل + نمرات ترم‌های قبل ──
  try {
    const rep272 = await runReport('272');
    const { curriculumReport, passedCourses } = parseIustReport272(rep272.xmlDat);
    if (curriculumReport) {
      updatePart({ curriculumReport });
      results.curriculum = true;
      const officialName = String(curriculumReport.fullName || '').replace(/\s+/g, ' ').trim();
      if (curriculumReport.totalUnitsRequired || curriculumReport.passedUnits || officialName) {
        mergeProfile({
          fullName: officialName || undefined,
          firstName: officialName ? officialName.split(' ')[0] : undefined,
          totalUnitsRequired: curriculumReport.totalUnitsRequired || undefined,
          passedUnits: curriculumReport.passedUnits || undefined,
        });
      }
    }
    if (passedCourses.length) {
      mergeCourses(passedCourses);
      results.courses += passedCourses.length;

      // اتصال دروس گذرانده و جاری به transcripts تا صفحهٔ کارنامه ترم‌به‌ترم پر شود
      const allNow = getSnapshot()?.courses || [];
      if (fetchedTranscripts.length) {
        const enrichedTranscripts = fetchedTranscripts.map((tr) => ({
          ...tr,
          courses: allNow.filter((c) => String(c.termId) === String(tr.termId)),
        }));
        updatePart({ transcripts: enrichedTranscripts });
      }
    }
    if (results.curriculum) {
      markSyncStatus('live', { phase: 'report-272', lastResults: results });
    }
  } catch (e) {
    results.errors.push(`272: ${e?.message || e}`);
  }

  // ── ۶.۵ گزارش ۱۲۲۵ (برنامه پیشنهادی درسی — فوری با isb=4): گراف پیش‌نیاز، هم‌نیاز و معادل‌ها ──
  try {
    const rep1225 = await runReport('1225');
    const prereqGraph = parseLivePrereqProgram({ BMt: rep1225.xmlDat }, '1225');
    if (prereqGraph && Object.keys(prereqGraph.byCode || {}).length) {
      updatePart({ prereqGraph });
      results.prereqGraph = Object.keys(prereqGraph.byCode).length;
      markSyncStatus('live', { phase: 'report-1225', lastResults: results });
    }
  } catch (e) {
    results.errors.push(`1225: ${e?.message || e}`);
  }

  // ── ۷. مالی فال‌بک (F1312 / 0;15450) فقط اگر از F1802 دریافت نشد ──
  if (!results.finance) {
    try {
      const fin = await fetchFinance();
      if (fin.finance) {
        updatePart({ finance: fin.finance });
        results.finance = true;
      }
    } catch (e) {
      results.errors.push(`finance: ${e?.message || e}`);
    }
  }

  const anyData =
    results.schedule || results.courses || results.finance || results.profile || results.curriculum;
  if (anyData) {
    markSyncStatus('live', { lastResults: results, error: undefined });
  } else {
    const hasSessionProblem = results.errors.some((err) => isSessionProblem(err));
    if (hasSessionProblem) {
      clearSession();
      markSyncStatus('no-session', {
        lastResults: results,
        error: `نشست گلستان علم و صنعت منقضی شده است. لطفاً مجدداً وارد شوید.
${results.errors.slice(0, 3).map((e) => String(e).slice(0, 230)).join('\n')}`,
      });
      return { ok: false, reason: 'session-expired', results };
    }
    markSyncStatus('idle', {
      lastResults: results,
      error: results.errors[0] || 'پاسخی از گلستان علم و صنعت دریافت نشد',
    });
  }
  return { ok: Boolean(anyData), results };
}
