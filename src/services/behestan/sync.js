/**
 * موتور سنک — سریع، با قطع فوری روی خطای نشست
 */

import { delay } from './http';
import {
  canSync,
  fetchStudentTotals,
  fetchPersonal,
  fetchPersonalDetails,
  fetchWorkflows,
  fetchCurriculumStats,
  fetchViewReport,
  fetchRegistration88,
  fetchReport107ByFaculty,
  UNIVERSITY_CURRICULUM_REPORTS,
} from './client';
import {
  markSyncStatus,
  getSnapshot,
  addLocalNote,
  getStaleOrMissingFaculties107,
  updatePart,
} from './store';
import { extractRequiredFacultyCodes } from '../adapter/behestan2CurriculumAdapter';
import { detectCurrentTermId, termIdToLabel } from './parsers';
import { estimateCurrentBehestanTermId, getFallbackTermCandidates } from '../calendarHelper';
import {
  isSessionAlive,
  saveManualSession,
  getStudentId,
  invalidateSession,
  setSelectedUniversity,
  getSelectedUniversity,
  isManualProfileSession,
} from './session';
import { mergeManualWithLiveSnapshot } from './manualMerge';
import { isExtensionRuntime } from '../extensionRuntime';

let running = false;
let lastRunAt = 0;
const COOLDOWN_MS = 4 * 1000;

/** آزاد کردن سنک گیرکرده — برای قطع اتصال یا دکمهٔ سنک دوباره */
export function resetSyncState() {
  running = false;
  lastRunAt = 0;
  try {
    markSyncStatus('idle');
  } catch {}
}

function isSessionError(text) {
  return /نشست|session|50216|49493|پایان رسيده|پایان رسیده|شناسايي نشست|شناسایی نشست|403|forbidden|access is denied/i.test(String(text || ''));
}

function clearDeadServerSession() {
  if (!globalThis.Capacitor?.isNativePlatform?.()) {
    try {
      fetch('/__sarvestan/session', { method: 'DELETE' }).catch(() => {});
    } catch {}
  }
}

export function getPrecedingTerms(term, count = 5) {
  const m = String(term || '').match(/^(\d{3})(\d)$/);
  if (!m) {
    const est = estimateCurrentBehestanTermId();
    return getPrecedingTerms(est, count);
  }
  let year = parseInt(m[1], 10);
  let sem = parseInt(m[2], 10);
  const terms = [];
  for (let i = 0; i < count; i++) {
    if (sem === 1) {
      year -= 1;
      sem = 2;
    } else {
      sem -= 1;
    }
    terms.push(`${year}${sem}`);
  }
  return terms;
}

export async function runFullSync({
  force = false,
  mergeMode = 'replace',
  beforeManualSnap = null,
  connectedUniId = '',
} = {}) {
  if (running) return { ok: false, reason: 'already-running' };
  if (!force && Date.now() - lastRunAt < COOLDOWN_MS) {
    return { ok: false, reason: 'cooldown' };
  }

  // پروفایل آزاد/دستی آفلاین: هیچ درخواست زنده‌ای به دانشگاه ارسال نشود
  if (isManualProfileSession()) {
    return { ok: false, reason: 'manual-profile' };
  }

  // در محیط افزونه داشبورد خودش هیچ fetchی نمی‌زند —
  // درخواست سنک با پیام به تب‌های باز سامانه دانشگاه می‌رود و اینترسپتور (همان origin) آن را اجرا می‌کند
  if (isExtensionRuntime()) {
    try {
      const { checkExtensionSync } = await import('../extensionBridge');
      const res = await checkExtensionSync();
      return { ok: Boolean(res?.ok), reason: res?.ok ? 'extension-tabs' : (res?.error || 'no-tabs') };
    } catch (e) {
      console.warn('[sync] extension bridge sync failed:', e?.message || e);
      return { ok: false, reason: 'extension-bridge-error', error: e };
    }
  }

  // روی وب، آخرین نشست ثبت شده در سرور را قبل از سنک بارگذاری کن
  if (!globalThis.Capacitor?.isNativePlatform?.()) {
    try {
      const s = await fetch('/__sarvestan/session').then((r) => r.json());
      if (s?.sid && s?.ticket) {
        const curUni = getSelectedUniversity();
        // نشست محلی زندهٔ دانشگاه دیگر را با فایل سرور بازنویسی نکن
        const localAliveElsewhere = isSessionAlive() && s.university && s.university !== curUni;
        if (!localAliveElsewhere) {
          if (s.university) setSelectedUniversity(s.university);
          saveManualSession({
            sid: s.sid,
            ticket: s.ticket,
            studentId: s.studentId || undefined,
            cookies: s.cookies || undefined,
            university: s.university || undefined,
          });
        }
      }
    } catch {}
  }

  if (!canSync() || !isSessionAlive()) {
    markSyncStatus('no-session');
    return { ok: false, reason: 'no-session' };
  }

  // گلستان ۱.۰ علم و صنعت: هیچ API بهستان ۲ ندارد و با postback وب‌فرم کار می‌کند
  if (getSelectedUniversity() === 'iust') {
    running = true;
    lastRunAt = Date.now();
    try {
      const { runIustSync } = await import('./iustSync');
      const iustRes = await runIustSync();
      if (mergeMode === 'fill_empty' && beforeManualSnap) {
        updatePart(
          mergeManualWithLiveSnapshot(
            beforeManualSnap,
            getSnapshot(),
            connectedUniId || 'iust',
          ),
        );
      }
      return iustRes;
    } catch (e) {
      markSyncStatus('error', { error: String(e?.message || e) });
      return { ok: false, reason: 'error', error: e };
    } finally {
      running = false;
    }
  }

  running = true;
  lastRunAt = Date.now();
  markSyncStatus('syncing', { error: undefined });

  // اسنپ‌شات قبل از سنک — برای اعلان تغییرات
  const beforeCourses = (getSnapshot()?.courses || []).map((c) => ({
    key: `${c.termId}|${c.code}`,
    name: c.name,
    regStatus: c.regStatus || '',
    grade: c.grade || '',
    units: c.units || 0,
  }));
  const beforeMap = new Map(beforeCourses.map((c) => [c.key, c]));

  const results = {
    schedule: 0,
    exams: 0,
    courses: 0,
    finance: false,
    profile: false,
    workflows: 0,
    curriculum: false,
    errors: [],
  };

  try {
    // ── گام اول: نام و مشخصات دانشجو از ثبت‌نام (گزارش ۸۸) ──
    let sessionDead = false;
    let r88 = null;

    try {
      // ابتدا بدون فیلتر ترم (term=null) تا بهستان ترم فعال جاری دانشجو را برگرداند
      r88 = await fetchRegistration88(null);
      if (!r88?.meta?.fullName && !r88?.courses?.length) {
        for (const fallbackTerm of getFallbackTermCandidates()) {
          const r88Fb = await fetchRegistration88(fallbackTerm);
          if (r88Fb?.meta?.fullName || r88Fb?.courses?.length) {
            r88 = r88Fb;
            break;
          }
        }
      }

      if (r88?.error) {
        if (isSessionError(r88.error)) sessionDead = true;
        results.errors.push(`۸۸: ${r88.error}`);
      } else {
        if (r88?.meta?.fullName) {
          results.profile = true;
        }
        if (r88?.courses?.length) {
          results.schedule += r88.courses.length;
        }
        if (r88?.meta?.fullName || r88?.courses?.length) {
          markSyncStatus('live', { phase: 'registration', lastResults: results });
        }
      }
    } catch (e) {
      console.warn('[sync] r88 error:', e?.message || e);
      if (isSessionError(e?.message)) sessionDead = true;
      results.errors.push(`۸۸: ${e?.message || e}`);
    }

    // تشخیص ترم جاری از گزارش ۸۸ یا دروس موجود
    const estTerm = estimateCurrentBehestanTermId();
    let currentTerm = r88?.termId || detectCurrentTermId(getSnapshot()?.courses || []) || estTerm;
    const prevTerms = getPrecedingTerms(currentTerm, 1);

    // ── گام دوم: برنامه هفتگی (گزارش ۷۸) ──
    for (const t of [...new Set([currentTerm, ...prevTerms])]) {
      try {
        const p78 = await fetchViewReport('78', t);
        if (p78?.error && isSessionError(p78.error)) {
          if (!results.profile && !results.schedule) {
            sessionDead = true;
            break;
          }
        }
        if (p78?.courses?.length) {
          results.schedule += p78.courses.length;
          markSyncStatus('live', { phase: 'schedule', lastResults: results });
        }
        if (p78?.meta?.fullName || p78?.meta?.studentId) {
          results.profile = true;
          markSyncStatus('live', { phase: 'profile', lastResults: results });
        }
      } catch (e) {
        console.warn(`[sync] p78 (${t}) error:`, e?.message || e);
      }
    }

    // ── گام سوم: عکس و مشخصات تکمیلی دانشجو (فرم F1809) ──
    try {
      const pData = await fetchPersonal();
      if (pData?.error && isSessionError(pData.error)) {
        if (!results.profile && !results.schedule) sessionDead = true;
      } else if (pData?.photo || pData?.name) {
        results.profile = true;
        markSyncStatus('live', { phase: 'profile', lastResults: results });
      }
    } catch (e) {
      console.warn('[sync] F1809 photo error:', e?.message || e);
    }

    if (sessionDead && !results.profile && !results.schedule) {
      markSyncStatus('error', {
        lastResults: results,
        error: 'نشست بهستان به پایان رسیده است. لطفاً دکمهٔ «ورود زندهٔ بهستان» را بزنید.',
      });
      return { ok: false, reason: 'session-expired', results };
    }

    // ── جامع دانشجو (F1825) — نمرات، معدل، واحدها، شهریه ──
    try {
      const totals = await fetchStudentTotals();
      if (totals?.error && isSessionError(totals.error)) {
        if (!results.profile && !results.schedule) sessionDead = true;
      } else if (totals?.error) {
        results.errors.push(totals.error);
      } else if (totals) {
        results.courses = totals.courses?.length || 0;
        results.finance = Boolean(totals.finance);
        if (totals.profile) results.profile = true;
        markSyncStatus('live', { phase: 'core', lastResults: results });
      }
    } catch (e) {
      console.warn('[sync] F1825 error:', e?.message || e);
      results.errors.push(`F1825: ${e?.message || e}`);
    }

    if (results.courses || results.schedule || results.finance || results.profile) {
      markSyncStatus('live', { phase: 'ready', lastResults: results });
      currentTerm = detectCurrentTermId(getSnapshot()?.courses || []) || currentTerm;
    }

    // ── وضعیت دروس (فرم ۷۷) — فقط برای چارت/معدل، نه برنامه ──
    try {
      const r77 = await fetchViewReport('77', currentTerm);
      if (r77?.courses?.length && !results.schedule) {
        results.schedule += r77.courses.length;
      }
      if (r77?.waitlistCount > 0) {
        addLocalNote(
          `لیست انتظار: ${r77.waitlistCount} درس (${r77.waitlistUnits} واحد)`,
          { title: 'در انتظار', color: 'warn' },
        );
      }
    } catch (e) {
      results.errors.push(`77: ${e?.message || e}`);
    }

    // ── تاریخچهٔ ترم‌ها ──
    const knownTerms = [
      ...new Set(
        (getSnapshot()?.courses || [])
          .map((c) => String(c?.termId || '').trim())
          .filter((t) => /^\d{4}$/.test(t)),
      ),
    ].sort().reverse();

    const historyTerms = [
      ...new Set([
        ...knownTerms.filter((t) => t !== currentTerm),
        ...getPrecedingTerms(currentTerm, 5),
      ]),
    ].slice(0, 6);

    // تاریخچه + وضعیت دروس
    for (const term of historyTerms) {
      try {
        const p = await fetchViewReport('78', term);
        if (p?.error && isSessionError(p.error)) break;
        if (p?.courses?.length) results.schedule += p.courses.length;
      } catch (e) {
        results.errors.push(`78/${term}: ${e?.message || e}`);
      }
    }

    // گزارش ۷۷ — وضعیت واقعی (ثبت‌نام / انتظار / حذف) ترم جاری
    // حذف شد تا برنامهٔ هفتگی مثل قبل بماند

    try {
      const ex = await fetchViewReport('428', currentTerm);
      if (ex?.exams?.length) results.exams += ex.exams.length;
    } catch {}

    try {
      await fetchViewReport('423', currentTerm);
    } catch {}

    // ── اعلان تغییرات نسبت به قبل ──
    const after = getSnapshot()?.courses || [];
    const notes = [];
    for (const c of after) {
      const key = `${c.termId}|${c.code}`;
      const prev = beforeMap.get(key);
      if (!prev) {
        if (c.termId === currentTerm && (c.onSchedule || c.isRegistration)) {
          notes.push(`درس جدید «${c.name}» به برنامه اضافه شد`);
        }
        continue;
      }
      if (prev.regStatus !== c.regStatus) {
        const label =
          c.regStatus === 'dropped'
            ? 'حذف اضطراری شد'
            : c.regStatus === 'waitlist'
              ? 'در انتظار قرار گرفت'
              : c.regStatus === 'registered'
                ? 'ثبت‌نام / روی برنامه شد'
                : c.regStatus;
        if (label) notes.push(`«${c.name}» ${label}`);
      }
      if (prev.grade !== c.grade && c.grade && c.grade !== 'ـ') {
        notes.push(`نمرهٔ «${c.name}» ثبت شد: ${c.grade}`);
      }
    }
    for (const prev of beforeCourses) {
      const key = prev.key;
      const now = after.find((c) => `${c.termId}|${c.code}` === key);
      if (!now && prev.regStatus === 'registered') {
        notes.push(`«${prev.name}» از برنامهٔ ترم جاری حذف شد`);
      }
    }
    if (notes.length > 0) {
      const summaryBody = notes.length === 1
        ? notes[0]
        : `تغییرات ثبت‌شده در ${notes.length} مورد:\n• ` + notes.slice(0, 10).join('\n• ');
      addLocalNote(summaryBody, { title: 'گزارش همگام‌سازی دروس', color: 'info' });
    }

    // ── فاز تکمیلی ──
    await delay(150);

    try {
      const wf = await fetchWorkflows();
      results.workflows = wf?.length || 0;
    } catch (e) {
      results.errors.push(`F6524: ${e?.message || e}`);
    }

    // گزارش چارت اختصاصی دانشگاه (284 برای خواجه‌نصیر/امیرکبیر، 272 برای بهشتی، 1272 برای تهران)
    const uniId = getSelectedUniversity();
    const uniChartCfg = UNIVERSITY_CURRICULUM_REPORTS[uniId] || UNIVERSITY_CURRICULUM_REPORTS.kntu;
    const snapBeforeChart = getSnapshot();
    const prevChart = snapBeforeChart?.curriculumReport;
    const needsChart =
      force ||
      !prevChart ||
      prevChart.schemaVersion !== 2 ||
      (prevChart.sourceReport && prevChart.sourceReport !== uniChartCfg.curriculumForm) ||
      (uniChartCfg.curriculumForm === '284' && !prevChart.programSignature) ||
      Date.now() - (Number(prevChart.fetchedAt) || 0) > 6 * 60 * 60 * 1000 ||
      results.courses > 0;

    let latestChart = prevChart;
    if (needsChart) {
      try {
        const rChart = await fetchViewReport(uniChartCfg.curriculumForm, null, {
          customBmv: uniChartCfg.curriculumBmv,
        });
        if (rChart?.report) {
          latestChart = rChart.report;
          results.curriculum = true;
        }
      } catch (e) {
        results.errors.push(`${uniChartCfg.curriculumForm}: ${e?.message || e}`);
      }
    }

    if (uniChartCfg.prereqForm) {
      const prevPrereq = snapBeforeChart?.prereqGraph;
      const needsPrereq =
        force ||
        !prevPrereq ||
        prevPrereq.sourceReport !== uniChartCfg.prereqForm ||
        Date.now() - (Number(prevPrereq.fetchedAt) || 0) > 6 * 60 * 60 * 1000;
      if (needsPrereq) {
        try {
          const rPrereq = await fetchViewReport(uniChartCfg.prereqForm, null, {
            customBmv: uniChartCfg.prereqBmv,
          });
          if (rPrereq?.graph) {
            results.curriculum = true;
          }
        } catch (e) {
          results.errors.push(`${uniChartCfg.prereqForm}: ${e?.message || e}`);
        }
      }
    }

    try {
      await fetchCurriculumStats();
      results.curriculum = true;
    } catch (e) {
      results.errors.push(`F1814: ${e?.message || e}`);
    }

    // واکشی هدفمند گزارش ۱۰۷ فقط برای دانشگاه‌های بدون گزارش برنامه پیشنهادی زنده (مثل خواجه‌نصیر/امیرکبیر)
    if (!uniChartCfg.prereqForm) {
      try {
        const snapNow = getSnapshot() || {};
        const requiredFaculties = extractRequiredFacultyCodes({
          curriculumReport: latestChart || snapNow.curriculumReport,
          courses: snapNow.courses || [],
          reg77: snapNow.reg77 || null,
          schedule: snapNow.schedule || null,
          profile: snapNow.profile || {},
        });
        const staleFaculties = getStaleOrMissingFaculties107(requiredFaculties, {
          universityId: uniId,
          force,
        });
        for (const fc of staleFaculties) {
          const r107 = await fetchReport107ByFaculty(fc);
          if (r107?.error) {
            if (isSessionError(r107.error)) break;
            console.warn('[sync] report 107 skipped for faculty', fc, r107.error);
          } else {
            results.curriculum = true;
            updatePart({ qrResolvedRules: null });
          }
          await delay(150);
        }
      } catch (e) {
        console.warn('[sync] report 107 warning:', e?.message || e);
      }
    }

    // استخراج بی‌صدای تاریخ تولد و نام کوچک (فرم ۱۱۱۲۱) — فقط اگر هنوز ذخیره نشده باشد
    try {
      const curProfile = getSnapshot()?.profile || {};
      if (!curProfile.birthDate || !curProfile.firstName) {
        await fetchPersonalDetails();
      }
    } catch {
      // بی‌صدا — در دانشگاه‌های غیرپشتیبان یا خطا هیچ پیامی نشان داده نشود
    }

    if (mergeMode === 'fill_empty' && beforeManualSnap) {
      updatePart(
        mergeManualWithLiveSnapshot(
          beforeManualSnap,
          getSnapshot(),
          connectedUniId || getSelectedUniversity(),
        ),
      );
    }

    const anyData = results.courses || results.schedule || results.finance || results.profile;
    if (anyData) {
      // شمارهٔ دانشجویی واقعی (از گزارش ۸۸) را به نشست هم بنویس — جایگزین کد ملی (نام کاربری)
      try {
        const p = JSON.parse(localStorage.getItem('sarvestan_live_profile') || 'null');
        if (p?.studentId && p.studentId !== getStudentId()) {
          saveManualSession({ studentId: p.studentId });
        }
      } catch {}
      markSyncStatus('live', { lastResults: results, error: undefined });
    } else {
      let errText = results.errors[0] || 'پاسخ خالی از بهستان';
      markSyncStatus('idle', { lastResults: results, error: errText });
    }

    return { ok: anyData, results };
  } catch (e) {
    console.warn('[sync] full error', e);
    markSyncStatus('error', { error: String(e?.message || e) });
    return { ok: false, reason: 'error', error: e };
  } finally {
    running = false;
    // اطمینان از اینکه UI از syncing بیرون می‌آید
    try {
      const st = JSON.parse(localStorage.getItem('sarvestan_live_sync_meta') || 'null');
      if (st?.status === 'syncing') markSyncStatus('idle');
    } catch {}
  }
}

export function isSyncing() {
  return running;
}
