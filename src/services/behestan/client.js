/**
 * کلاینت API بهستان — همان endpoint های افزونه
 * همهٔ درخواست‌ها سریال و با تأخیر
 */

import { enqueuePost, nextSeq, serviceUrl } from './http';
import {
  getSid,
  getTicket,
  getStudentId,
  getUserId,
  getSelectedUniversity,
  isSessionAlive,
  updateTicket,
} from './session';
import {
  parseF1825,
  parseF1809,
  parseF1809PersonalDetails,
  parseF6524,
  parseF1814CurriculumStats,
  parseReport78Schedule,
  parseReport88Registration,
  parseReport88Meta,
  parseReport428Exams,
  parseReport77,
  parseReport284Curriculum,
  parseReport272Curriculum,
  parseLivePrereqProgram,
  parseReport107Rules,
  examsFromRegistration,
} from './parsers';
import { buildReport107FilterXml } from './sharedReportParsers';
export { buildReport107FilterXml };
import { estimateCurrentBehestanTermId } from '../calendarHelper';
import {
  buildReport102RequestXml,
  parseReport102Offerings,
} from '../../vaheda/adapters/kntuReport102Adapter.js';
import {
  updatePart,
  setScheduleForTerm,
  setExamsForTerm,
  enrichScheduleFromReport77,
  enrichScheduleFromExams,
  mergeCourses,
  mergeReport107Faculties,
  markSyncStatus,
  getSnapshot,
} from './store';
import devDataset from '../../data/devDatasetLoader.js';

const RP_BASE = (seq = nextSeq()) => ({
  ft: '0',
  f: '11147',
  seq: String(seq),
  subfrm: '',
  sid: getSid(),
  ct: '',
  sp: '{"UsrType":"0","TrmType":"2"}',
  loc: 'fa',
  ut: '0',
});

/** فعال‌سازی نشست پیش‌فرض میزکار بهستان (فرم ۱۱۱۳۰) */
export async function initDesktopSession() {
  return await navForm('11130', { ft: '0' });
}

const URLS = {
  get sys() { return serviceUrl('/frm/sys/sys.svc/'); },
  get f1825() { return serviceUrl('/frm/F1825_PROCESS_STDTOTALINFOTrmStat_BEH/F1825_PROCESS_STDTOTALINFOTrmStat_BEH.svc/'); },
  get f1825rr() { return serviceUrl('/frm/F1825_PROCESS_STDTOTALINFO_BEH/F1825_PROCESS_STDTOTALINFO_BEH.svc/'); },
  get f1809() { return serviceUrl('/frm/F1809_PROCESS_STD_Personally_BH/F1809_PROCESS_STD_Personally_BH.svc/'); },
  get f1809Details() { return serviceUrl('/frm/F1809_PROCESS_STD_Personally/F1809_PROCESS_STD_Personally.svc/'); },
  get f6524() { return serviceUrl('/frm/F6524_PROCESS_DASHBOARD_BEH/F6524_PROCESS_DASHBOARD_BEH.svc/'); },
  get f1814() { return serviceUrl('/frm/F1814_PROCESS_STDAllCrs/F1814_PROCESS_STDAllCrs.svc/'); },
  get viewReport() { return serviceUrl('/frm/BAS0237_CMP_ViewReport/BAS0237_CMP_ViewReport.svc/'); },
  get repMultiFilter() { return serviceUrl('/frm/BAS0203_CMP_REP_MultiFilter/BAS0203_CMP_REP_MultiFilter.svc/'); },
  get repSort() { return serviceUrl('/frm/BAS0203_CMP_Sort_REP_FILTER2/BAS0203_CMP_Sort_REP_FILTER2.svc/'); },
};

function parseJsonSafe(text) {
  try {
    const data = JSON.parse(text);
    if (data?.t) updateTicket(data.t);
    return data;
  } catch {
    return null;
  }
}

/** پیام خطای بهستان از پاسخ JSON */
export function extractBehestanError(data) {
  if (!data) return null;
  const errors = data?.msg?.errors;
  if (Array.isArray(errors) && errors.length) return String(errors[0]);
  const nested = data?.msg?.c?.[0]?.m?.[0]?.m;
  if (nested) return String(nested);
  return null;
}

/** باز کردن فرم با nav — قبل از هر svc فرم‌محور لازم است (توالی مرورگر) */
async function navForm(fid, { cmpId = null, fop = null, ft = '0' } = {}) {
  const r = { fid: String(fid), ft: String(ft), subfrm: '' };
  if (cmpId) r.CmpId = cmpId;
  const rp = {
    sp: '{"TrmType":"2","BrnNo":"0","BrnLimit":"0","UsrType":"0"}',
    loc: 'fa',
    ut: '0',
    b: '0',
    sid: getSid(),
  };
  if (fop) rp.fop = fop;
  try {
    const txt = await enqueuePost(URLS.sys, { r, act: 'nav', rp, t: getTicket() });
    const data = parseJsonSafe(txt);
    const err = extractBehestanError(data);
    if (err) console.warn('[client] nav', fid, err);
    return data;
  } catch (e) {
    console.warn('[client] nav warning:', fid, e?.message || e);
    return null;
  }
}

/** شناسهٔ AUW از کش پروفایل — از B1 گزارش ۸۸ یا شماره دانشجویی نشست می‌آید */
function getAuwId() {
  try {
    const p = JSON.parse(localStorage.getItem('sarvestan_live_profile') || 'null');
    return p?.auwId || p?.studentId || getStudentId() || '';
  } catch {
    return getStudentId() || '';
  }
}

/** merge ایمن پروفایل در کش — undefined/null خالی نباید قبلی را پاک کند */
function mergeProfile(partial) {
  let prev = null;
  try {
    prev = JSON.parse(localStorage.getItem('sarvestan_live_profile') || 'null');
  } catch {}
  const curSid = partial?.studentId || partial?.auwId || prev?.studentId || getStudentId();
  const isDev = !curSid || curSid === devDataset?.profile?.studentId;
  const fallback = isDev ? (devDataset?.profile || {}) : {};

  const clean = {};
  for (const [k, v] of Object.entries(partial || {})) {
    if (v !== undefined && v !== null && v !== '') clean[k] = v;
  }
  const basePrev = prev ? { ...prev } : {};
  const incomingSid = partial?.studentId || partial?.auwId;
  if (prev?.studentId && incomingSid && String(prev.studentId) !== String(incomingSid)) {
    delete basePrev.birthDate;
    delete basePrev.firstName;
  }
  updatePart({ profile: { ...fallback, ...basePrev, ...clean } });
}

/**
 * سنک با sid + تیکت کافی است.
 * شناسهٔ AUW بعد از گزارش ۸۸ در کش profile می‌نشیند.
 */
export function canSync() {
  return Boolean(getSid() && getTicket() && isSessionAlive());
}

/** گزارش ۸۸ — ثبت‌نام ترم جاری: برنامه + امتحانات + متادیتای دانشجو (AUW/نام/دانشکده) */
export async function fetchRegistration88(term = null) {
  // اگر ترم مشخص نشده باشد، فیلتر ارسال نمی‌شود تا بهستان ترم فعال جاری دانشجو را برگرداند
  const res = await fetchViewReport('88', term || null);
  if (res?.error) return res;
  const meta = parseReport88Meta(res.outpar);
  if (meta) {
    mergeProfile({
      auwId: meta.auwId || undefined,
      // شناسهٔ AUW همان شمارهٔ دانشجویی بهستان است — جایگزین کد ملی (نام کاربری SSO)
      studentId: meta.auwId || undefined,
      fullName: meta.fullName || undefined,
      faculty: meta.faculty || undefined,
      level: meta.level || undefined,
      major: meta.major || undefined,
      isLoggedIn: true,
    });
  }
  // ذخیره دروس در برنامه هفتگی و لیست دروس
  const termKey = res.termId || term || '4051';
  if (res.courses?.length) {
    setScheduleForTerm(termKey, res.courses, '88');
    mergeCourses(res.courses);
  }
  // امتحانات ترم جاری از C14 همین گزارش (۴۲۸ ترم جاری خالی است)
  const ex = examsFromRegistration(res.courses || [], termKey);
  if (ex.exams.length) setExamsForTerm(termKey, ex.exams);
  return { ...res, meta, termId: termKey };
}

/** F1825 — جامع دانشجو (توالی کامل مرورگر: nav → RR با c:110379 → act 20 با c:110381) */
export async function fetchStudentTotals() {
  const auwId = getAuwId();
  const t = getTicket();
  if (!auwId) {
    console.warn('[client] F1825 skipped — no auwId');
    return { error: 'شناسهٔ AUW نیست — گزارش ۸۸ اول زده شود', courses: [], finance: null, transcripts: [], profile: null };
  }

  let seq11147 = nextSeq();
  try {
    const navRes = await navForm('11147');
    if (navRes?.oaut?.rp?.seq) seq11147 = String(navRes.oaut.rp.seq);
  } catch (e) {
    console.warn('[client] nav 11147 warning:', e?.message || e);
  }

  try {
    await enqueuePost(URLS.f1825rr, {
      r: { ATxW: auwId },
      act: 'RR',
      rp: {
        ...RP_BASE(seq11147),
        ct: '',
        c: '110379',
        b: '0',
        sp: '{"TrmType":"2","BrnNo":"0","BrnLimit":"0","UsrType":"0"}',
      },
      t,
    });
  } catch (e) {
    console.warn('[client] F1825 RR step warning:', e?.message || e);
  }

  const txt = await enqueuePost(URLS.f1825, {
    r: { AUWo: auwId },
    act: '20',
    rp: {
      ...RP_BASE(seq11147),
      ct: '',
      c: '110381',
      sp: '{"TrmType":"2","UsrType":"0"}',
    },
    t,
  });
  const data = parseJsonSafe(txt);
  if (!data) return null;

  const apiErr = extractBehestanError(data);
  if (apiErr) {
    console.warn('[client] F1825 API error:', apiErr);
    return { error: apiErr, courses: [], finance: null, transcripts: [], profile: null };
  }

  const parsed = parseF1825(data);
  if (parsed.courses.length) mergeCourses(parsed.courses);
  if (parsed.finance) updatePart({ finance: parsed.finance });
  if (parsed.transcripts.length) updatePart({ transcripts: parsed.transcripts });
  if (parsed.profile) {
    mergeProfile({
      gpa: parsed.profile.gpa,
      totalUnitsPassed: parsed.profile.totalUnitsPassed,
      isLoggedIn: true,
    });
  }
  return parsed;
}

/** F1809 — عکس و نام (nav 11141 + c:110383 + AUWs=شناسهٔ AUW) */
export async function fetchPersonal() {
  const auwId = getAuwId();
  const studentId = getStudentId();
  const t = getTicket();
  let seq11141 = nextSeq();
  try {
    const navRes = await navForm('11141');
    if (navRes?.oaut?.rp?.seq) seq11141 = String(navRes.oaut.rp.seq);
  } catch (e) {
    console.warn('[client] nav 11141 warning:', e?.message || e);
  }
  const body = {
    r: { AUWs: auwId || studentId },
    act: '08',
    rp: { ...RP_BASE(seq11141), f: '11141', ct: '', c: '110383' },
    t,
  };
  const txt = await enqueuePost(URLS.f1809, body);
  const data = parseJsonSafe(txt);
  if (!data) return null;
  const apiErr = extractBehestanError(data);
  if (apiErr) return { error: apiErr };
  const parsed = parseF1809(data);
  // studentId را از پارس یا نشست (یا کد ملی) روی پروفایل می‌نویسیم
  let existingId = '';
  try {
    existingId = JSON.parse(localStorage.getItem('sarvestan_live_profile') || 'null')?.studentId || '';
  } catch {}
  mergeProfile({
    photo: parsed.photo || undefined,
    fullName: parsed.name || undefined,
    major: parsed.major || undefined,
    faculty: parsed.faculty || undefined,
    studentId: existingId || parsed.studentId || getStudentId() || undefined,
    gpa: parsed.gpa != null ? parsed.gpa : undefined,
    totalUnitsPassed: parsed.totalUnitsPassed != null ? parsed.totalUnitsPassed : undefined,
    isLoggedIn: true,
  });
  return parsed;
}

/** F1809_PROCESS_STD_Personally (فرم ۱۱۱۲۱) — استخراج بی‌صدای تاریخ تولد و نام کوچک */
export async function fetchPersonalDetails() {
  const auwId = getAuwId();
  if (!auwId) return null;

  let seq = nextSeq();
  const navRes = await navForm(11121, {
    cmpId: 110331,
    fop: `<row FTYPE="0" FID="11121"><Parm><row STDNO="${auwId}"/></Parm></row>`,
    ft: '0',
  });
  if (navRes?.oaut?.rp?.seq) seq = String(navRes.oaut.rp.seq);
  const navErr = extractBehestanError(navRes);
  if (navErr) return { error: navErr };

  const txt00 = await enqueuePost(URLS.f1809Details, {
    rp: { ...RP_BASE(seq), f: '11121', c: '110331' },
    r: {},
    act: '00',
    MaxHlp: 200,
    t: getTicket(),
  });
  const data00 = parseJsonSafe(txt00);
  if (!data00) return null;
  const err00 = extractBehestanError(data00);
  if (err00) return { error: err00 };

  const aheo = data00?.outpar?.AHeo || auwId;
  const aheoXml = String(data00?.outpar?.AHeo_xml || '');
  const descMatch = aheoXml.match(/ID_desc="([^"]*)"/);
  let fallbackName = '';
  let prevBirthDate = '';
  try {
    const p = JSON.parse(localStorage.getItem('sarvestan_live_profile') || 'null');
    fallbackName = p?.fullName || '';
    prevBirthDate = p?.birthDate || '';
  } catch {}
  const desc = descMatch ? descMatch[1] : fallbackName;

  const txt08 = await enqueuePost(URLS.f1809Details, {
    rp: { ...RP_BASE(seq), f: '11121', c: '110331' },
    r: {
      AHeo: aheo,
      AHeo_xml: `<row _LMustCI="1" _LkId="${aheo}" ID="${aheo}" ID_desc="${desc}" ID_tip="${aheo}"></row>`,
    },
    act: '08',
    MaxHlp: 200,
    t: getTicket(),
  });
  const data08 = parseJsonSafe(txt08);
  if (!data08) return null;
  const err08 = extractBehestanError(data08);
  if (err08) return { error: err08 };

  const parsed = parseF1809PersonalDetails(data08);
  if (parsed.birthDate || parsed.firstName) {
    mergeProfile({
      birthDate: parsed.birthDate || undefined,
      firstName: parsed.firstName || undefined,
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sarvBirthdayUpdated'));
    }
    if (parsed.birthDate && parsed.birthDate !== prevBirthDate) {
      import('../classAlarms')
        .then((m) => m.scheduleSpecialDayReminders?.())
        .catch(() => {});
    }
  }
  return parsed;
}

/** F6524 — گردش‌کار (AVsa = شناسهٔ کاربر UId — نه شمارهٔ دانشجویی) */
export async function fetchWorkflows() {
  const userId = getUserId();
  if (!userId) {
    console.warn('[client] F6524 skipped — no userId');
    return [];
  }
  const t = getTicket();
  const body = {
    r: { AVsa: userId, AVsl: '1', AVsm: '0', AW4r: '5', AW4s: '', AvD9: '', AxI9: '{}' },
    act: '24',
    rp: { ...RP_BASE(), f: '21122' },
    t,
  };
  await navForm('21122');
  const txt = await enqueuePost(URLS.f6524, body);
  const data = parseJsonSafe(txt);
  if (!data) return [];
  const workflows = parseF6524(data);
  if (workflows.length) updatePart({ workflows, announcements: workflows });
  return workflows;
}

/** F1814 — دو مرحله با nav مخصوص (fop + CmpId:110341) و AHug=شناسهٔ AUW */
export async function fetchCurriculumStats() {
  const auwId = getAuwId();
  if (!auwId) return null;
  const t = getTicket();
  await navForm(11126, {
    cmpId: 110341,
    fop: `<row FTYPE="0" FID="11126"><Parm><row STDNO="${auwId}"/></Parm></row>`,
  });
  const rp = { ...RP_BASE(), f: '11126' };
  const txt1 = await enqueuePost(URLS.f1814, { rp, t, r: {}, act: '00', MaxHlp: 200 });
  const j1 = parseJsonSafe(txt1);
  let ahug = auwId;
  if (j1?.outpar?.AHug) ahug = j1.outpar.AHug;

  let fullName = '';
  try {
    fullName = JSON.parse(localStorage.getItem('sarvestan_live_profile') || 'null')?.fullName || '';
  } catch {}

  const step2 = {
    rp,
    t,
    r: {
      AHug: ahug,
      AHug_xml: `<row _LMustCI="1" _LkId="${ahug}" ID="${ahug}" ID_desc="${fullName}" ID_tip="${ahug}"></row>`,
    },
    act: '08',
    MaxHlp: 200,
  };
  const txt2 = await enqueuePost(URLS.f1814, step2);
  const data = parseJsonSafe(txt2);
  if (!data) return null;
  const stats = parseF1814CurriculumStats(data);
  updatePart({ curriculumStats: stats });
  return stats;
}

/** نقشه گزارش‌های چارت و برنامه پیشنهادی زنده برای هر دانشگاه */
export const UNIVERSITY_CURRICULUM_REPORTS = {
  kntu: { curriculumForm: '284', curriculumBmv: '<Root/>', prereqForm: null },
  aut: { curriculumForm: '284', curriculumBmv: '<Root/>', prereqForm: null },
  iut: { curriculumForm: '284', curriculumBmv: '<Root/>', prereqForm: null },
  shahed: { curriculumForm: '284', curriculumBmv: '<Root/>', prereqForm: null },
  sbu: {
    curriculumForm: '272',
    curriculumBmv: '<Root><N id="2" ft="7" fs="0" M="0" F="0"/><N id="4" ft="7" fs="0" M="0" F="0"/><N id="6" ft="7" fs="0" M="0" F="0"/><N id="8" ft="7" fs="0" M="2" F="2"/><N id="20" ft="7" fs="0" M="2" F="2"/><N id="25" ft="7" fs="0" M="2" F="2"/><N id="30" ft="7" fs="0" M="1" F="1"/><N id="40" ft="7" fs="0"/><N id="41" ft="7" fs="0"/><N id="42" ft="7" fs="0"/></Root>',
    prereqForm: '271',
    prereqBmv: '<Root/>',
  },
  ut: {
    curriculumForm: '1272',
    curriculumBmv: '<Root><N id="2" ft="7" fs="0" M="0" F="0"/><N id="4" ft="7" fs="0" M="0" F="0"/><N id="6" ft="7" fs="0" M="0" F="0"/><N id="8" ft="7" fs="0" M="2" F="2"/><N id="18" ft="7" fs="0" M="2" F="2"/><N id="20" ft="7" fs="0" M="2" F="2"/><N id="40" ft="7" fs="0"/><N id="41" ft="7" fs="0"/><N id="42" ft="7" fs="0"/></Root>',
    prereqForm: '1225',
    prereqBmv: '<Root/>',
  },
};

/** ViewReport — 78 / 88 / 428 / 284 / 272 / 1272 / 271 / 1225 / 77 / 107 */
export async function fetchViewReport(formCode, termOrOptions, extraOptions = {}) {
  const opts =
    termOrOptions && typeof termOrOptions === 'object'
      ? { ...termOrOptions, ...extraOptions }
      : { term: termOrOptions ?? null, ...extraOptions };
  const term = opts.term ?? null;
  const bmuXml = opts.bmuXml || '<Root/>';
  const bmvXml =
    opts.customBmv ||
    opts.bmvXml ||
    (term ? `<Root><N id="4" ft="7" fs="0" M="${term}" F="${term}"/></Root>` : '<Root/>');
  const forceMultiFilterSort = Boolean(opts.forceMultiFilterSort);

  let seq = nextSeq();
  try {
    const navRes = await navForm(formCode, { ft: '1' });
    if (navRes?.oaut?.rp?.seq) {
      seq = String(navRes.oaut.rp.seq);
    }
    const navErr = extractBehestanError(navRes);
    if (navErr) {
      console.warn('[client] nav for ViewReport error:', formCode, navErr);
      return { error: navErr, courses: [], exams: [], termId: term, outpar: {} };
    }
  } catch (e) {
    console.warn('[client] nav for ViewReport warning:', formCode, e?.message || e);
  }

  // توالی MultiFilter (c:110001) و Sort (c:110067): اجباری روی 107 (همه دانشگاه‌ها) و گزارش‌های SBU/AUT/UT
  const currentUni = getSelectedUniversity();
  if (forceMultiFilterSort || currentUni === 'sbu' || currentUni === 'aut' || currentUni === 'ut' || currentUni === 'iut' || currentUni === 'shahed') {
    const filterRp = (c) => ({
      ft: '1',
      f: String(formCode),
      seq,
      subfrm: '0',
      sid: getSid(),
      ct: '',
      sp: '{"UsrType":"0","TrmType":"2"}',
      loc: 'fa',
      ut: '0',
      c,
    });
    try {
      parseJsonSafe(await enqueuePost(URLS.repMultiFilter, {
        rp: filterRp('110001'), t: getTicket(), r: { AFZ6: '0' }, act: '00', MaxHlp: 200,
      }));
      parseJsonSafe(await enqueuePost(URLS.repSort, {
        rp: filterRp('110067'), t: getTicket(), r: {}, act: '08', MaxHlp: 200,
      }));
    } catch (e) {
      console.warn('[client] report filter steps warning:', formCode, e?.message || e);
    }
  }

  const t = getTicket();
  const sid = getSid();
  const reqBody = {
    rp: {
      ft: '1',
      f: String(formCode),
      seq,
      subfrm: '0',
      sid,
      ct: '',
      sp: '{"UsrType":"0","TrmType":"2"}',
      loc: 'fa',
      ut: '0',
      c: 110015,
    },
    t,
    r: { Ra3: '0', BMu: bmuXml, BMv: bmvXml, AFek: '1' },
    act: '08',
    MaxHlp: 200,
  };

  const txt = await enqueuePost(URLS.viewReport, reqBody, {
    minDelay: 250,
    maxDelay: 600,
  });
  const data = parseJsonSafe(txt);
  if (!data) return { error: 'پاسخ نامعتبر از ViewReport', outpar: {} };

  const apiErr = extractBehestanError(data);
  if (apiErr) {
    console.warn('[client] ViewReport API error', formCode, apiErr);
    return { error: apiErr, courses: [], exams: [], termId: term, outpar: {} };
  }

  if (!data.outpar) return { error: 'outpar خالی', courses: [], exams: [], termId: term, outpar: {} };

  const outpar = data.outpar;

  if (String(formCode) === '78') {
    const parsed = parseReport78Schedule(outpar, term);
    const tid = parsed.termId || term || '4051';
    if (parsed.courses.length) {
      setScheduleForTerm(tid, parsed.courses, '78');
      const examObj = examsFromRegistration(parsed.courses, tid);
      if (examObj?.exams?.length) {
        setExamsForTerm(tid, examObj.exams);
      }
    }
    if (parsed.meta?.fullName || parsed.meta?.studentId) {
      mergeProfile({
        auwId: parsed.meta.auwId || undefined,
        studentId: parsed.meta.studentId || undefined,
        fullName: parsed.meta.fullName || undefined,
        faculty: parsed.meta.faculty || undefined,
        level: parsed.meta.level || undefined,
        major: parsed.meta.major || undefined,
        photo: parsed.meta.photo || undefined,
        enrolledUnits: parsed.meta.enrolledUnits || undefined,
        totalUnits: parsed.meta.totalUnits || undefined,
        isLoggedIn: true,
      });
    }
    return { ...parsed, outpar };
  }
  if (String(formCode) === '88') {
    const parsed = parseReport88Registration(outpar, term);
    if (parsed.courses.length) {
      setScheduleForTerm(parsed.termId || term || '4051', parsed.courses, '88');
      mergeCourses(parsed.courses);
    }
    return { ...parsed, outpar };
  }
  if (String(formCode) === '428') {
    const parsed = parseReport428Exams(outpar, term);
    if (parsed.exams.length) {
      const termKey = parsed.termId || term || '4051';
      setExamsForTerm(termKey, parsed.exams);
      enrichScheduleFromExams(termKey, parsed.exams);
    }
    return { ...parsed, outpar };
  }
  if (String(formCode) === '284') {
    // چارت درسی اختصاصی دانشجو (همهٔ رشته‌ها) — بدون هیچ هاردکد
    const report = parseReport284Curriculum(outpar);
    if (report) updatePart({ curriculumReport: report });
    return { report, outpar };
  }
  if (String(formCode) === '272' || String(formCode) === '1272') {
    const report = parseReport272Curriculum(outpar, String(formCode));
    if (report) {
      updatePart({ curriculumReport: report });
      if (report.birthDate) {
        let prevBirthDate = '';
        try {
          prevBirthDate = JSON.parse(localStorage.getItem('sarvestan_live_profile') || 'null')?.birthDate || '';
        } catch {}
        if (!prevBirthDate) {
          mergeProfile({ birthDate: report.birthDate });
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('sarvBirthdayUpdated'));
          }
          import('../classAlarms')
            .then((m) => m.scheduleSpecialDayReminders?.())
            .catch(() => {});
        }
      }
    }
    return { report, outpar };
  }
  if (String(formCode) === '271' || String(formCode) === '1225') {
    const graph = parseLivePrereqProgram(outpar, String(formCode));
    if (graph) updatePart({ prereqGraph: graph });
    return { graph, outpar };
  }
  if (String(formCode) === '77') {
    // وضعیت دروس، اساتید و لیست انتظار — غنی‌سازی برنامه هفتگی با نام استاد و واحد
    const parsed = parseReport77(outpar, term);
    if (parsed.courses.length) {
      const termKey = parsed.termId || term || '4051';
      updatePart({
        reg77: {
          termId: termKey,
          byCode: Object.fromEntries(
            parsed.courses.map((c) => [
              String(c.code),
              {
                regStatus: c.regStatus,
                name: c.name,
                units: c.units,
                group: c.group,
                professor: c.professor,
                type: c.type,
                statusRaw: c.statusRaw || '',
              },
            ]),
          ),
          courses: parsed.courses,
          waitlistUnits: parsed.waitlistUnits,
          waitlistCount: parsed.waitlistCount,
          enrolledUnits: parsed.enrolledUnits,
        },
      });
      enrichScheduleFromReport77(termKey, parsed.courses);
    }
    return { ...parsed, outpar };
  }
  if (String(formCode) === '107') {
    const parsed = parseReport107Rules(outpar, { facultyCode: opts.facultyCode });
    if (parsed?.faculties && Object.keys(parsed.faculties).length) {
      mergeReport107Faculties(parsed.faculties, currentUni);
    }
    return { ...parsed, outpar };
  }
  if (String(formCode) === '102') {
    return { outpar };
  }
  return { outpar };
}

export function computeNextBehestanTermId(termId) {
  const digits = String(termId || '').replace(/\D/g, '');
  if (digits.length < 4) return digits;
  const sem = Number(digits.slice(-1));
  const year = Number(digits.slice(0, -1));
  if (sem === 1) return `${year}2`;
  return `${year + 1}1`;
}

/** واکشی لیست کامل دروس ارائه‌شده ترم (گزارش ۱۰۲ بهستان) برای مینی‌اپ «واحدا» */
export async function fetchOfferedCourses102(termId = null) {
  const currentUni = getSelectedUniversity() || 'kntu';
  const currentTerm = estimateCurrentBehestanTermId() || '';
  const nextTerm = computeNextBehestanTermId(currentTerm);

  const tryFetch = async (t) => {
    const { bmuXml, bmvXml } = buildReport102RequestXml(t);
    const res = await fetchViewReport('102', {
      bmuXml,
      bmvXml,
      forceMultiFilterSort: true,
    });
    if (res?.error) {
      return { error: res.error, termId: t, universityId: currentUni, faculties: [], sections: [] };
    }
    const outpar = res?.outpar || res || {};
    return parseReport102Offerings(outpar, { termId: t, universityId: currentUni });
  };

  if (termId) {
    return tryFetch(termId);
  }

  // پیش‌فرض انتخاب واحد: ابتدا ترم آینده را می‌گیرد؛ اگر هنوز ارائه نشده بود، خودکار به ترم جاری فالبک می‌زند
  const nextRes = await tryFetch(nextTerm);
  if (nextRes?.sections?.length > 0) return nextRes;
  return tryFetch(currentTerm);
}

/** واکشی هدفمند گزارش ۱۰۷ فقط برای یک دانشکده با فیلتر BMu (کد دانشکده ۲رقمی) */
export async function fetchReport107ByFaculty(facultyCode) {
  let filter;
  try {
    filter = buildReport107FilterXml(facultyCode);
  } catch (e) {
    return { error: e?.message || 'کد دانشکده نامعتبر', faculties: {}, outpar: {} };
  }
  const res = await fetchViewReport('107', {
    bmuXml: filter.bmuXml,
    bmvXml: filter.bmvXml,
    forceMultiFilterSort: true,
    facultyCode: filter.facultyCode,
  });
  return { facultyCode: filter.facultyCode, ...res };
}
