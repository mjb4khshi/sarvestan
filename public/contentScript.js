/**
 * Sarvestan - Behestan Modern Overlay & Live Content Script
 * Injected into: *://behestan.kntu.ac.ir/* and *://*.kntu.ac.ir/*
 */

console.log('[Sarvestan Extension] Content script loaded on Behestan.');

// ── تزریق مستقیم اینترسپتور به MAIN world در صورت نیاز ──
// ── وضعیت اعتبار بافت افزونه ──
// بعد از Reload/Update افزونه، بافتِ سابق Invalid می‌شود؛ نباید
// هر ۱.۲ ثانیه خطای تزریق/ذخیره اسپم شود — یک بار تشخیص، بعد سکوت
let sarvestanCtxInvalid = false;
function handleCtxError(e) {
  const msg = String((e && e.message) || e || '');
  if (msg.includes('Extension context invalidated')) {
    if (!sarvestanCtxInvalid) {
      sarvestanCtxInvalid = true;
      console.warn('[Sarvestan Extension] بافت افزونه منقضی شد (افزونه به‌روز شد) — یک بار صفحهٔ سامانه را رفرش کن (F5).');
    }
    return true;
  }
  return false;
}

function injectMainWorldInterceptor() {
  if (sarvestanCtxInvalid) return;
  if (document.getElementById('sarvestan-interceptor-script')) return;
  // اگر قبلاً در MAIN world فعال شده، فقط برای re-inject مجدد اگر نیاز بود
  try {
    const script = document.createElement('script');
    script.id = 'sarvestan-interceptor-script';
    script.src = chrome.runtime.getURL('behestanInterceptor.js');
    script.onload = () => script.remove();
    (document.head || document.documentElement).appendChild(script);
  } catch (err) {
    if (!handleCtxError(err)) {
      console.warn('[Sarvestan Extension] Script injection error:', err);
    }
  }
}
injectMainWorldInterceptor();

// ── ذخیره داده‌ها در حافظه محلی و chrome.storage ──
function normalizeCourseName(name) {
  if (!name) return '';
  return String(name)
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
    .replace(/\s+/g, ' ')
    .trim();
}

// واحد، نام استاندارد و استاد دروس F1825/۷۷/۴۲۸ روی برنامه هفتگی
function enrichScheduleFromCourses(courses) {
  if (!Array.isArray(courses) || !courses.length) return;
  const byCode = {};
  const byName = {};
  for (const c of courses) {
    if (c) {
      const prof = c.professor && c.professor !== 'ـ' && c.professor !== '؟'
        ? normalizeCourseName(c.professor)
        : null;
      const data = {
        units: c.units > 0 ? c.units : 0,
        name: c.name ? normalizeCourseName(c.name) : null,
        professor: prof,
        type: c.type || null
      };
      if (c.code) byCode[String(c.code)] = data;
      if (c.name) byName[normalizeCourseName(c.name)] = data;
    }
  }
  const schedule = readStorage('sarvestan_live_schedule', {}) || {};
  let changed = false;
  for (const termId of Object.keys(schedule)) {
    const list = schedule[termId];
    if (!Array.isArray(list)) continue;
    for (const course of list) {
      if (!course) continue;
      const hit = (course.code && byCode[String(course.code)]) ||
                  (course.name && byName[normalizeCourseName(course.name)]);
      if (!hit) continue;
      if (hit.units > 0 && course.units !== hit.units) {
        course.units = hit.units;
        changed = true;
      }
      if (hit.name) {
        const norm = normalizeCourseName(hit.name);
        if (norm && course.name !== norm) {
          course.name = norm;
          changed = true;
        }
      }
      if (hit.professor && (!course.professor || course.professor === 'ـ' || course.professor === '؟')) {
        course.professor = hit.professor;
        changed = true;
      }
      if (hit.type && (!course.type || course.type === 'ـ' || course.type === 'تخصصی')) {
        if (course.type !== hit.type) {
          course.type = hit.type;
          changed = true;
        }
      }
    }
  }
  if (changed) {
    saveStorage('sarvestan_live_schedule', schedule);
    forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'schedule', payload: schedule });
    console.log('[Sarvestan] schedule enriched with professors and units');
  }
}

// آخرین محتوای ذخیره‌شده برای هر کلید — جلوگیری از نوشتن تکراری بی‌فرق
// (هر نوشتن تکراری → chrome.storage.onChanged → ریرندر کامل داشبورد)
const lastSavedBytes = {};

function saveStorage(key, data) {
  try {
    if (key === 'sarvestan_live_profile') {
      data = sanitizeIdentityObject(data); // زبالهٔ عددی/جای‌نگه‌نما هرگز ذخیره نمی‌شود
    }
    const json = JSON.stringify(data);
    if (lastSavedBytes[key] === json) return; // تغییری نکرده — هیچ اقدامی
    lastSavedBytes[key] = json;
    if (typeof chrome !== 'undefined' && chrome.storage?.local && !sarvestanCtxInvalid) {
      chrome.storage.local.set({ [key]: data });
    }
    localStorage.setItem(key, json);
  } catch (e) {
    if (!handleCtxError(e)) {
      console.warn('[Sarvestan] saveStorage error:', e);
    }
  }
}

// ── چسبندگی شناسنامه — یک بار مقدار معنادار بگیر، کافیه ──
// سنک‌های بعدی (از گزارش‌های مختلف با شکل‌های ناقص مختلف) نباید نام/مقطع/دانشکده
// و اینا را مدام جایگزین کنند. جای خالی فقط با «مقدار معنادار» پر می‌شود.
const IDENTITY_PLACEHOLDERS = ['دانشجو', 'دانشجوی میهمان', 'ـ', 'غیرفعال'];
function isMeaningfulIdentity(field, v) {
  if (v === null || v === undefined) return false;
  const s = String(v).trim();
  if (!s || s === 'ـ' || IDENTITY_PLACEHOLDERS.includes(s)) return false;
  if (field === 'studentId') return /^[0-9]{7,10}$/.test(s);
  if (field === 'fullName') return s.length >= 3;
  if (field === 'totalUnitsPassed') return Number(s) > 0;
  if (field === 'gpa') return Number(s.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))) > 0;
  // متن‌های عددیِ خالص (مثل L1=16 که تعداد واحد است) مشخصات نیستند
  if (/^[0-9۰-۹]+(?:[.,][0-9۰-۹]+)?$/.test(s)) return false;
  return true;
}
const IDENTITY_FIELDS = ['fullName', 'studentName', 'studentId', 'faculty', 'major', 'degree', 'standing', 'term', 'photo', 'gpa', 'totalUnitsPassed'];
function mergeStickyProfile(prev, incoming, markLoggedIn = false) {
  const out = { ...(prev || {}) };
  for (const f of IDENTITY_FIELDS) {
    if (!incoming || !Object.prototype.hasOwnProperty.call(incoming, f)) continue;
    const cur = out[f];
    const next = incoming[f];
    if (isMeaningfulIdentity(f, cur)) {
      out[f] = cur; // قفل شد — سنک بعدی تغییرش نمی‌دهد
    } else if (isMeaningfulIdentity(f, next) || cur === undefined || cur === null) {
      out[f] = next;
    }
  }
  // level = degree (مقطع) — نمای رابط فیلد level را می‌خواند
  if (!isMeaningfulIdentity('degree', out.level) && isMeaningfulIdentity('degree', out.degree)) {
    out.level = out.degree;
  }
  if (markLoggedIn || out.isLoggedIn) out.isLoggedIn = true;
  return out;
}

// ضدعفونی شناسنامهٔ ذخیره‌شده — زباله‌های عددی (مثل major:'16' از ستون واحد گرید) و
// جای‌نگه‌نماها را از فیلدهای متنی هویتی می‌گیرد تا هیچ مسیر نوشتنی توان نگه‌داشتنشان را نداشته باشد
function sanitizeIdentityObject(p) {
  if (!p || typeof p !== 'object') return p;
  const out = { ...p };
  const badText = (v) => {
    const s = String(v ?? '').trim();
    return !s || s === 'ـ' || IDENTITY_PLACEHOLDERS.includes(s) ||
      /^[0-9۰-۹]+(?:[.,][0-9۰-۹]+)?$/.test(s);
  };
  for (const f of ['faculty', 'major', 'degree', 'standing', 'term']) {
    if (Object.prototype.hasOwnProperty.call(out, f) && badText(out[f])) out[f] = '';
  }
  // level همگام با degree (مقطع واقعی از گزارش ۸۸)
  if (badText(out.level) && !badText(out.degree)) out.level = out.degree;
  if (!badText(out.degree) && !badText(out.level)) out.level = out.degree;
  else if (badText(out.degree)) out.level = '';
  return out;
}

function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

const SUPPORTED_DOMAINS = ['kntu.ac.ir', 'aut.ac.ir', 'sbu.ac.ir', 'ut.ac.ir', 'iust.ac.ir'];

function getUniversityContext() {
  const hn = (window.location.hostname || '').toLowerCase();
  if (hn.includes('aut.ac.ir')) {
    return {
      id: 'aut',
      name: 'دانشگاه صنعتی امیرکبیر (پلی‌تکنیک تهران)',
      faculty: 'دانشگاه صنعتی امیرکبیر',
      systemName: 'سامانه بهستان امیرکبیر',
    };
  }
  if (hn.includes('sbu.ac.ir')) {
    return {
      id: 'sbu',
      name: 'دانشگاه شهید بهشتی',
      faculty: 'دانشگاه شهید بهشتی',
      systemName: 'سامانه آموزشی بهستان',
    };
  }
  if (hn.includes('ut.ac.ir')) {
    return {
      id: 'ut',
      name: 'دانشگاه تهران',
      faculty: 'دانشگاه تهران',
      systemName: 'سامانه گلستان / بهستان ۲',
    };
  }
  if (hn.includes('iust.ac.ir')) {
    return {
      id: 'iust',
      name: 'دانشگاه علم و صنعت ایران',
      faculty: 'دانشگاه علم و صنعت ایران',
      systemName: 'سامانه گلستان',
    };
  }
  return {
    id: 'kntu',
    name: 'دانشگاه صنعتی خواجه نصیرالدین طوسی',
    faculty: 'دانشگاه صنعتی خواجه نصیرالدین طوسی',
    systemName: 'سامانه بهستان',
  };
}

// تابع کمکی برای جمع‌آوری تمام مستندات فریم‌های در دسترس (همان مبدا)
function collectAccessibleDocs(win, depth = 0) {
  if (!win || depth > 4) return [];
  const docs = [];
  try {
    if (win.document) docs.push(win.document);
  } catch (e) {}
  try {
    const len = win.frames ? win.frames.length : 0;
    for (let i = 0; i < len; i++) {
      docs.push(...collectAccessibleDocs(win.frames[i], depth + 1));
    }
  } catch (e) {}
  return docs;
}

function getCookie(name) {
  try {
    const match = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

// ۱. استخراج مشخصات دانشجو از ساختار صفحات، فریم‌ها و حافظه محلی سامانه بهستان و گلستان
function scanBehestanDOM() {
  const uni = getUniversityContext();
  let studentName = null;
  let studentId = null;
  let photoUrl = null;
  let faculty = ''; // واقعی از گزارش ۸۸ (B4) می‌آید — اسم دانشگاه را به‌عنوان دانشکده جعل نکن
  let major = 'دانشجو';
  const degree = ''; // واقعی از گزارش ۸۸ (B6) می‌آید
  let foundStudentSignals = false;

  try {
    // الف: استخراج شماره دانشجویی از حافظه محلی یا session
    studentId = localStorage.getItem('un') ||
                localStorage.getItem('std') ||
                localStorage.getItem('stdno') ||
                localStorage.getItem('studentId') ||
                sessionStorage.getItem('un') ||
                sessionStorage.getItem('std') ||
                sessionStorage.getItem('stdno') || null;

    if (!studentId || studentId === 'ـ') {
      studentId = getCookie('un') || getCookie('std') || getCookie('studentId') || getCookie('stdno') || null;
    }

    // ب: پیمایش تمام فریم‌های در دسترس (صفحه جاری + زیرفریم‌ها)
    const allDocs = collectAccessibleDocs(window.top || window);

    for (const doc of allDocs) {
      if (!doc) continue;

      // بررسی المان کاربری نبولار
      const nbUser = doc.querySelector('nb-user');
      if (nbUser) {
        const n = nbUser.getAttribute('name') ||
                  nbUser.querySelector('.user-name')?.innerText?.trim() ||
                  nbUser.querySelector('.info-container .user-name')?.innerText?.trim();
        if (n && n.length > 2 && !studentName) studentName = n;

        const nbUserImg = nbUser.querySelector('.user-picture img');
        if (nbUserImg && nbUserImg.src && !nbUserImg.src.includes('blank-profile-picture') && !photoUrl) {
          photoUrl = nbUserImg.src;
        }
      }

      // المان‌های کاربری گلستان و بهستان
      if (!studentName) {
        const headerUserEl = doc.querySelector('.user-title, #lblUser, #userName, span[id*="User"], .header-user, .user-profile-name, #Fld_StdName, #lblStdName, [id*="StdName"], [id*="StudentName"]');
        if (headerUserEl && headerUserEl.innerText) {
          const rawName = headerUserEl.innerText.replace(/^(کاربر|دانشجو|نام)\s*[:\-]?\s*/, '').trim();
          if (rawName && rawName.length > 2 && !rawName.includes('ورود')) {
            studentName = rawName;
          }
        }
      }

      // استخراج شماره دانشجویی از اینپوت‌ها یا المان‌های اختصاصی
      if (!studentId || studentId === 'ـ') {
        const stdInp = doc.querySelector('#Fld_StdNo, #lblStdNo, [id*="StdNo"], [id*="StudentNo"], input[name="std"], input[name="AUWo"], input[name="un"]');
        if (stdInp) {
          const val = (stdInp.value || stdInp.innerText || '').replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).trim();
          const m = val.match(/\b\d{7,10}\b/);
          if (m) studentId = m[0];
        }
      }

      // بررسی متن بدنه فریم برای شماره دانشجویی و سیگنال‌های لاگین
      try {
        const rawText = doc.body ? doc.body.innerText : (doc.documentElement ? doc.documentElement.innerText : '');
        if (rawText) {
          const pageText = rawText.replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
          if (!studentId || studentId === 'ـ') {
            const stdMatch = pageText.match(/(?:شماره|کد)\s*(?:دانشجوی[یي]|دانشجو)?\s*[:\-]?\s*([0-9]{7,10})/i) ||
                             pageText.match(/\b(40[0-9]{5,8}|9[5-9][0-9]{5,8})\b/);
            if (stdMatch) studentId = stdMatch[1];
          }

          if (
            pageText.includes('دانشجو') ||
            pageText.includes('اطلاعات تحصیلی') ||
            pageText.includes('پرداخت بدهی') ||
            pageText.includes('پرگاربرد') ||
            pageText.includes('کارنامه') ||
            pageText.includes('خروج از سامانه') ||
            pageText.includes('پیشخوان خدمت') ||
            pageText.includes('گزارش های آموزش')
          ) {
            foundStudentSignals = true;
          }
        }
      } catch (_) {}
    }

    // ج: بررسی علائم فعال بودن سامانه بهستان/گلستان
    const isBehestan = SUPPORTED_DOMAINS.some((domain) => (window.location.hostname || '').toLowerCase().includes(domain));
    const hasCookies = Boolean(getCookie('sid') || getCookie('Ticket') || getCookie('ASP.NET_SessionId') || getCookie('JSESSIONID'));
    const hasValidStd = Boolean(studentId && studentId !== 'ـ');
    const hasValidName = Boolean(studentName && studentName !== 'دانشجوی میهمان' && studentName !== 'دانشجو');

    const isLoggedIn = isBehestan && (hasValidStd || hasValidName || foundStudentSignals || hasCookies);

    // د: عکس کاربر با پیشوند دامنه در صورت نسبی بودن
    if (photoUrl && photoUrl.startsWith('/')) {
      photoUrl = window.location.origin + photoUrl;
    }

    // ه: خواندن کش قبلی برای مقادیر موجود
    const cachedProfile = readStorage('sarvestan_live_profile', {});

    const finalStd = (hasValidStd)
      ? studentId
      : ((cachedProfile.studentId && cachedProfile.studentId !== 'ـ') ? cachedProfile.studentId : 'ـ');

    const finalName = studentName || cachedProfile.fullName || (isLoggedIn ? 'دانشجو' : 'دانشجوی میهمان');

    return {
      studentName: finalName,
      studentId: finalStd,
      faculty: cachedProfile.faculty || faculty,
      major: cachedProfile.major || major,
      degree: cachedProfile.degree || degree,
      term: cachedProfile.term || 'نیم‌سال اول تحصیلی ۰۵-۱۴۰۴ (۴۰۵۱)',
      totalUnitsPassed: cachedProfile.totalUnitsPassed || 0,
      gpa: cachedProfile.gpa || 'ـ',
      standing: cachedProfile.standing || 'ـ',
      photo: photoUrl || cachedProfile.photo || null,
      university: uni.id,
      universityName: uni.name,
      isLoggedIn: isLoggedIn
    };
  } catch (err) {
    console.warn('[Sarvestan] Session scan warning:', err);
    return {
      studentName: 'دانشجو',
      studentId: 'ـ',
      faculty,
      major,
      degree,
      term: 'نیم‌سال اول تحصیلی ۰۵-۱۴۰۴ (۴۰۵۱)',
      totalUnitsPassed: 0,
      gpa: 'ـ',
      standing: 'ـ',
      photo: null,
      university: uni.id,
      universityName: uni.name,
      isLoggedIn: false
    };
  }
}

// ── شنود داده‌های استخراج‌شده توسط behestanInterceptor ──
window.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.action === 'SARVESTAN_INTERCEPTED_DATA') {
    const { dataType, payload } = event.data;
    handleInterceptedData(dataType, payload);
  }
  if (event.data.action === 'SARVESTAN_SUBFRAME_DATA') {
    const { dataType, payload } = event.data;
    handleInterceptedData(dataType, payload);
  }
});

function handleInterceptedData(dataType, payload) {
  if (!dataType || !payload) return;

  // اگر در ساب‌فریم هستیم، به پنجره اصلی بفرست تا به آی‌فریم اورلی ارسال شود
  if (window.self !== window.top) {
    try {
      window.top.postMessage({
        action: 'SARVESTAN_SUBFRAME_DATA',
        dataType,
        payload
      }, '*');
    } catch (_) {}
  }
  // بعد از لاگاوت فقط پروفایل/نشست را برنگردان؛ داده گزارش‌ها را هنوز پردازش کن
  // (تا وقتی کاربر خودش گزارش ۷۸ را در بهستان باز کند یا بعد از unlock برنامه بیاید)
  const locked = isManualLogoutLockedSync();
  if (locked && (dataType === 'profile_update' || dataType === 'session_info')) {
    return;
  }

  switch (dataType) {
    case 'profile_update': {
      const currentProfile = readStorage('sarvestan_live_profile', scanBehestanDOM());
      const updated = mergeStickyProfile(currentProfile, payload, true);
      saveStorage('sarvestan_live_profile', updated);
      forwardToOverlay('INIT_LIVE_BEHESTAN_SESSION', updated);
      forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'profile_update', payload: updated });
      break;
    }
    case 'transcripts': {
      saveStorage('sarvestan_live_transcripts', payload);
      forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'transcripts', payload });
      break;
    }
    case 'courses': {
      saveStorage('sarvestan_live_courses', payload);
      forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'courses', payload });
      // غنی‌سازی برنامه هفتگی از دروس F1825 (واحد و نام نرمال)
      enrichScheduleFromCourses(payload);
      break;
    }
    case 'schedule_enrich': {
      if (payload && payload.courses) enrichScheduleFromCourses(payload.courses);
      break;
    }
    case 'finance': {
      saveStorage('sarvestan_live_finance', payload);
      forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'finance', payload });
      break;
    }
    case 'schedule': {
      // payload: { termId, courses: [] }
      const prevSchedule = readStorage('sarvestan_live_schedule', {}) || {};
      const termId = payload && payload.termId;
      const courses = (payload && payload.courses) || [];
      if (termId) {
        const next = { ...prevSchedule, [termId]: courses };
        saveStorage('sarvestan_live_schedule', next);
        forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'schedule', payload: next });
        console.log(
          '[Sarvestan] schedule saved term=' + termId +
          ' count=' + courses.length +
          ' names=' + courses.map(c => c.name).join(' | ')
        );
      }
      break;
    }
    case 'exams': {
      // payload: { termId, exams: [] }
      const prevExams = readStorage('sarvestan_live_exams', {}) || {};
      const examTerm = payload && payload.termId;
      const exams = (payload && payload.exams) || [];
      if (examTerm) {
        const next = { ...prevExams, [examTerm]: exams };
        saveStorage('sarvestan_live_exams', next);
        forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'exams', payload: next });
        // امتحانات حاوی اسامی قطعی اساتید دروس هستند؛ برنامه هفتگی را غنی‌سازی کن
        enrichScheduleFromCourses(exams);
        console.log('[Sarvestan] exams saved term=' + examTerm + ' count=' + exams.length);
      }
      break;
    }
    case 'reg77': {
      saveStorage('sarvestan_live_reg77', payload);
      forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'reg77', payload });
      if (payload && payload.courses) {
        enrichScheduleFromCourses(payload.courses);
      }
      break;
    }
    case 'curriculum_report': {
      saveStorage('sarvestan_live_curriculum_report', payload);
      forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'curriculumReport', payload });
      console.log('[Sarvestan] curriculum report saved:', payload?.sourceReport || '284');
      break;
    }
    case 'prereq_graph': {
      saveStorage('sarvestan_live_prereq_graph', payload);
      forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'prereqGraph', payload });
      console.log('[Sarvestan] prereq graph saved:', payload?.sourceReport || '271');
      break;
    }
    case 'report107_faculty': {
      const uniId = payload?.universityId || getUniversityContext()?.id || 'kntu';
      const incomingFacs = payload?.faculties || {};
      const prevIdx = readStorage('sarvestan_live_report107_index', null);
      const base =
        prevIdx && prevIdx.schemaVersion === 1 && prevIdx.universityId === uniId
          ? prevIdx
          : { schemaVersion: 1, universityId: uniId, faculties: {} };
      const nextFaculties = { ...(base.faculties || {}) };
      let updated = false;
      for (const [fc, bucket] of Object.entries(incomingFacs)) {
        if (!fc || !bucket || typeof bucket !== 'object') continue;
        nextFaculties[fc] = {
          ...bucket,
          fetchedAt: Number(bucket.fetchedAt) || Date.now(),
          courses: bucket.courses || {},
          courseCount: Object.keys(bucket.courses || {}).length,
        };
        updated = true;
      }
      if (updated) {
        const nextIdx = { schemaVersion: 1, universityId: uniId, faculties: nextFaculties };
        saveStorage('sarvestan_live_report107_index', nextIdx);
        forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'report107Index', payload: nextIdx });
        console.log('[Sarvestan] report 107 faculties merged:', Object.keys(incomingFacs).join(', '));
      }
      break;
    }
    case 'curriculum_stats': {
      saveStorage('sarvestan_live_curriculum_stats', payload);
      forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'curriculumStats', payload });
      console.log('[Sarvestan] curriculum stats saved');
      break;
    }
    case 'workflows': {
      saveStorage('sarvestan_live_workflows', payload);
      forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'workflows', payload });
      break;
    }
    case 'session_info': {
      const cur = readStorage('sarvestan_live_profile', scanBehestanDOM()) || {};
      const newStd = payload.studentId || payload.std;
      if (newStd && newStd !== 'ـ') {
        cur.studentId = newStd;
        cur.isLoggedIn = true;
      }
      if (payload.userId) cur.userId = payload.userId;
      saveStorage('sarvestan_live_profile', cur);
      forwardToOverlay('INIT_LIVE_BEHESTAN_SESSION', cur);
      forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'profile_update', payload: cur });
      break;
    }
  }
}

function forwardToOverlay(action, payload) {
  if (sarvestanOverlayIframe && sarvestanOverlayIframe.contentWindow) {
    try {
      sarvestanOverlayIframe.contentWindow.postMessage({ action, payload }, '*');
    } catch(e) {}
  }
}

// ذخیره مداوم نشست در کش امن افزونه
function syncStorage(session) {
  if (session && session.isLoggedIn) {
    const existing = readStorage('sarvestan_live_profile', {});
    const uni = getUniversityContext();
    const finalStd = (session.studentId && session.studentId !== 'ـ')
      ? session.studentId
      : ((existing.studentId && existing.studentId !== 'ـ') ? existing.studentId : 'ـ');

    const finalName = (session.studentName && session.studentName !== 'دانشجو' && session.studentName !== 'دانشجوی میهمان')
      ? session.studentName
      : (existing.fullName && existing.fullName !== 'دانشجو' && existing.fullName !== 'دانشجوی میهمان' ? existing.fullName : (session.studentName || existing.fullName || 'دانشجو'));

    const finalGpa = (session.gpa && session.gpa !== 'ـ') ? session.gpa : (existing.gpa || 'ـ');
    const finalUnits = (session.totalUnitsPassed && Number(session.totalUnitsPassed) > 0)
      ? session.totalUnitsPassed
      : (existing.totalUnitsPassed || 0);
    const finalStanding = (session.standing && session.standing !== 'ـ') ? session.standing : (existing.standing || 'ـ');

    const merged = {
      fullName: finalName,
      studentId: finalStd,
      faculty: session.faculty || existing.faculty,
      major: session.major || existing.major,
      degree: session.degree || existing.degree,
      term: session.term || existing.term,
      totalUnitsPassed: finalUnits,
      gpa: finalGpa,
      standing: finalStanding,
      photo: session.photo || existing.photo || null,
      university: session.university || existing.university || uni.id,
      universityName: session.universityName || existing.universityName || uni.name,
      isLoggedIn: true
    };

    saveStorage('sarvestan_live_profile', merged);
    saveStorage('sarvestan_selected_university', merged.university);
    // بدون مهر زمانی متغیر — تا هر ۱.۲ ثانیه نوشتنِ بی‌فرق و ریرندر رخ ندهد
    saveStorage('sarvestan_auth_status', { loggedIn: true });
  }
}

// ۲. مدیریت لایه و پنجره هوشمند سروستان روی سامانه بهستان
let sarvestanOverlayIframe = null;

function forwardAllCachedDataToOverlay(session) {
  forwardToOverlay('INIT_LIVE_BEHESTAN_SESSION', session);
  const sched = readStorage('sarvestan_live_schedule', null);
  if (sched) forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'schedule', payload: sched });
  const exams = readStorage('sarvestan_live_exams', null);
  if (exams) forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'exams', payload: exams });
  const trans = readStorage('sarvestan_live_transcripts', null);
  if (trans) forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'transcripts', payload: trans });
  const fin = readStorage('sarvestan_live_finance', null);
  if (fin) forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'finance', payload: fin });
  const courses = readStorage('sarvestan_live_courses', null);
  if (courses) forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'courses', payload: courses });
  const wf = readStorage('sarvestan_live_workflows', null);
  if (wf) forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'workflows', payload: wf });
  const stats = readStorage('sarvestan_live_curriculum_stats', null);
  if (stats) forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'curriculumStats', payload: stats });
  const rep284 = readStorage('sarvestan_live_curriculum_report', null);
  if (rep284) forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'curriculumReport', payload: rep284 });
  const prereqGraph = readStorage('sarvestan_live_prereq_graph', null);
  if (prereqGraph) forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'prereqGraph', payload: prereqGraph });
  const rep107 = readStorage('sarvestan_live_report107_index', null);
  if (rep107) forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'report107Index', payload: rep107 });
  const r77 = readStorage('sarvestan_live_reg77', null);
  if (r77) forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'reg77', payload: r77 });
  const curOv = readStorage('sarvestan_curriculum_overrides', null);
  if (curOv) forwardToOverlay('SARVESTAN_DATA_UPDATE', { dataType: 'curriculumOverrides', payload: curOv });
}

function toggleSarvestanOverlay() {
  const session = scanBehestanDOM();
  syncStorage(session);

  const queryParams = new URLSearchParams({
    mode: 'overlay',
    name: session.studentName || (session.isLoggedIn ? 'دانشجو' : 'دانشجوی میهمان'),
    std: session.studentId || 'ـ',
    gpa: session.gpa || 'ـ',
    units: String(session.totalUnitsPassed || 0),
    standing: session.standing || 'ـ',
    uni: session.university || 'kntu',
    loggedIn: session.isLoggedIn ? 'true' : 'false'
  });
  if (session.photo) {
    queryParams.set('photo', session.photo);
  }

  const overlayUrl = chrome.runtime.getURL(`index.html?${queryParams.toString()}`);

  if (!sarvestanOverlayIframe) {
    sarvestanOverlayIframe = document.createElement('iframe');
    sarvestanOverlayIframe.id = 'sarvestan-fullscreen-overlay';
    sarvestanOverlayIframe.src = overlayUrl;
    sarvestanOverlayIframe.style.cssText = `
      position: fixed !important;
      top: 0 !important;
      left: 0 !important;
      width: 100vw !important;
      height: 100vh !important;
      z-index: 2147483645 !important;
      border: none !important;
      margin: 0 !important;
      padding: 0 !important;
      background: transparent !important;
      display: block !important;
    `;

    sarvestanOverlayIframe.onload = () => {
      setTimeout(() => {
        forwardAllCachedDataToOverlay(session);
      }, 150);
    };

    const targetContainer = document.body || document.documentElement;
    if (targetContainer) {
      targetContainer.appendChild(sarvestanOverlayIframe);
    }
  } else {
    const isHidden = sarvestanOverlayIframe.style.display === 'none';
    sarvestanOverlayIframe.style.display = isHidden ? 'block' : 'none';
    if (isHidden) {
      forwardAllCachedDataToOverlay(session);
      try {
        window.postMessage({ action: 'SARVESTAN_REFRESH_SCHEDULE' }, '*');
        window.postMessage({ action: 'SARVESTAN_FORCE_SYNC_CMD' }, '*');
      } catch (_) {}
    }
  }
}

// بستن لایه و مدیریت پیام‌های ارسالی از داخل آی‌فریم
window.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.action === 'CLOSE_SARVESTAN_OVERLAY') {
    if (sarvestanOverlayIframe) {
      sarvestanOverlayIframe.style.display = 'none';
    }
    return;
  }
  if (
    event.data.action === 'SARVESTAN_FORCE_SYNC_CMD' ||
    event.data.action === 'SARVESTAN_REFRESH_SCHEDULE' ||
    event.data.action === 'SARVESTAN_REFRESH_CURRICULUM' ||
    event.data.action === 'SARVESTAN_FETCH_OFFERINGS_102'
  ) {
    try {
      window.postMessage({ action: event.data.action, source: 'sarvestan-overlay' }, '*');
    } catch (_) {}
    try {
      const session = scanBehestanDOM();
      forwardAllCachedDataToOverlay(session);
    } catch (_) {}
    return;
  }
  if (event.data.action === 'OPEN_BEHESTAN_FORM') {
    const fid = event.data.fid || event.data.code;
    openBehestanForm(fid);
    return;
  }
});

// ۳. تزریق دکمه‌ها در هدر و داک شناور
function injectHeaderButton() {
  if (document.getElementById('sarvestan-header-btn')) return;

  const headerActions = document.querySelector('nb-actions, .header-container, header, .actions-container, [class*="action"]');
  if (!headerActions) return;

  const headerBtn = document.createElement('div');
  headerBtn.id = 'sarvestan-header-btn';
  headerBtn.title = 'داشبورد هوشمند سروستان (سرو ۲.۰)';
  headerBtn.style.cssText = `
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    margin: 0 4px;
    border-radius: 10px;
    background: linear-gradient(135deg, #10b981 0%, #059669 100%);
    box-shadow: 0 2px 8px rgba(16, 185, 129, 0.4);
    cursor: pointer;
    transition: transform 0.2s, box-shadow 0.2s;
    z-index: 1000;
  `;

  headerBtn.innerHTML = `
    <svg viewBox="0 0 1080 1080" width="20" height="20" style="fill: #ffffff; filter: drop-shadow(0 1px 4px rgba(0,0,0,0.4)); display: block;">
      <path d="M540,167.08 C540,167.08 213.25,912.92 540,912.92 C866.75,912.92 540,167.08 540,167.08 Z"/>
    </svg>
  `;

  headerBtn.onmouseover = () => {
    headerBtn.style.transform = 'scale(1.08)';
    headerBtn.style.boxShadow = '0 4px 14px rgba(16, 185, 129, 0.6)';
  };
  headerBtn.onmouseout = () => {
    headerBtn.style.transform = 'scale(1)';
    headerBtn.style.boxShadow = '0 2px 8px rgba(16, 185, 129, 0.4)';
  };

  headerBtn.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleSarvestanOverlay();
  };

  headerActions.insertBefore(headerBtn, headerActions.firstChild);
}

function injectFloatingDock() {
  if (window.self !== window.top) return;
  if (document.getElementById('sarvestan-floating-dock')) return;

  const targetContainer = document.body || document.documentElement;
  if (!targetContainer) return;

  const dock = document.createElement('div');
  dock.id = 'sarvestan-floating-dock';
  dock.style.cssText = `
    position: fixed !important;
    bottom: 24px !important;
    left: 24px !important;
    z-index: 2147483640 !important;
    display: flex !important;
    align-items: center !important;
    gap: 8px !important;
    font-family: inherit !important;
    direction: rtl !important;
  `;

  const btn = document.createElement('button');
  btn.title = 'نمایش داشبورد مدرن، برنامه هفتگی، کارنامه و شهریه بهستان';
  btn.innerHTML = `
    <svg viewBox="0 0 1080 1080" width="22" height="22" style="fill: #10b981; filter: drop-shadow(0 2px 8px rgba(16,185,129,0.7)); shrink: 0; display: block;">
      <path d="M540,167.08 C540,167.08 213.25,912.92 540,912.92 C866.75,912.92 540,167.08 540,167.08 Z"/>
    </svg>
    <span style="font-weight: 800; font-size: 13.5px; color: #f8fafc; letter-spacing: -0.2px;">سروستان</span>
    <span style="font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 6px; background: rgba(16, 185, 129, 0.2); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.35); font-family: inherit;">رومیزی</span>
  `;
  btn.style.cssText = `
    background: rgba(15, 23, 42, 0.94) !important;
    color: #ffffff !important;
    padding: 8px 16px 8px 12px !important;
    border-radius: 9999px !important;
    border: 1px solid rgba(16, 185, 129, 0.45) !important;
    box-shadow: 0 12px 32px -4px rgba(0, 0, 0, 0.55), 0 0 20px -2px rgba(16, 185, 129, 0.3) !important;
    backdrop-filter: blur(16px) !important;
    -webkit-backdrop-filter: blur(16px) !important;
    cursor: pointer !important;
    display: inline-flex !important;
    align-items: center !important;
    gap: 8px !important;
    transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1) !important;
    outline: none !important;
  `;

  btn.onmouseover = () => {
    btn.style.transform = 'translateY(-2px) scale(1.03)';
    btn.style.borderColor = 'rgba(16, 185, 129, 0.75)';
    btn.style.boxShadow = '0 16px 36px -4px rgba(0, 0, 0, 0.65), 0 0 28px 0 rgba(16, 185, 129, 0.45)';
  };
  btn.onmouseout = () => {
    btn.style.transform = 'none';
    btn.style.borderColor = 'rgba(16, 185, 129, 0.45)';
    btn.style.boxShadow = '0 12px 32px -4px rgba(0, 0, 0, 0.55), 0 0 20px -2px rgba(16, 185, 129, 0.3)';
  };

  btn.onclick = () => {
    toggleSarvestanOverlay();
  };

  const openTabBtn = document.createElement('button');
  openTabBtn.innerHTML = `
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
      <polyline points="15 3 21 3 21 9"></polyline>
      <line x1="10" y1="14" x2="21" y2="3"></line>
    </svg>
  `;
  openTabBtn.title = 'باز کردن داشبورد در تب مستقل مرورگر';
  openTabBtn.style.cssText = `
    background: rgba(15, 23, 42, 0.94) !important;
    width: 38px !important;
    height: 38px !important;
    border-radius: 9999px !important;
    border: 1px solid rgba(56, 189, 248, 0.35) !important;
    cursor: pointer !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    backdrop-filter: blur(16px) !important;
    -webkit-backdrop-filter: blur(16px) !important;
    box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.45) !important;
    transition: all 0.25s ease !important;
    outline: none !important;
  `;

  openTabBtn.onmouseover = () => {
    openTabBtn.style.transform = 'translateY(-2px) scale(1.06)';
    openTabBtn.style.borderColor = 'rgba(56, 189, 248, 0.7)';
    openTabBtn.style.boxShadow = '0 12px 28px -4px rgba(56, 189, 248, 0.4)';
  };
  openTabBtn.onmouseout = () => {
    openTabBtn.style.transform = 'none';
    openTabBtn.style.borderColor = 'rgba(56, 189, 248, 0.35)';
    openTabBtn.style.boxShadow = '0 10px 25px -5px rgba(0, 0, 0, 0.45)';
  };

  openTabBtn.onclick = () => {
    if (typeof chrome !== 'undefined' && chrome.runtime) {
      chrome.runtime.sendMessage({ action: 'OPEN_SARVESTAN_DASHBOARD' });
    } else {
      window.open(chrome.runtime.getURL('index.html'), '_blank');
    }
  };

  dock.appendChild(btn);
  dock.appendChild(openTabBtn);
  targetContainer.appendChild(dock);
}

/**
 * باز کردن فرم در بهستان با POST act=nav (GET و fid خطای 405 می‌دهد)
 */
function openBehestanForm(fid) {
  if (!fid) return false;
  const sid = localStorage.getItem('sid') || '';
  const tRaw = localStorage.getItem('t') || '';
  let t = tRaw;
  if (t && String(t).trim().charAt(0) !== '{') {
    t = JSON.stringify({ Ticket: t, IdleTime: 5 });
  }

  const body = JSON.stringify({
    r: { fid: String(fid), ft: '1', subfrm: '' },
    act: 'nav',
    rp: {
      sp: '{"TrmType":"2","BrnNo":"0","BrnLimit":"0","UsrType":"0"}',
      loc: 'fa',
      ut: '0',
      b: '0',
      sid: sid
    },
    t: t
  });

  const origin = window.location.origin;
  return fetch(`${origin}/frm/sys/sys.svc/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body
  }).then(r => r.text()).then(txt => {
    console.log('[Sarvestan] nav response len', txt ? txt.length : 0);
    return true;
  }).catch(err => {
    console.warn('[Sarvestan] nav form error', fid, err);
    return false;
  });
}

// شنود از داشبورد (iframe) یا پیام داخل صفحه
window.addEventListener('message', (event) => {
  if (event.data && event.data.action === 'OPEN_NATIVE_BEHESTAN_FORM' && event.data.code) {
    openBehestanForm(event.data.code);
  }
});

// ۴. شنود پیام‌های ارسالی از بک‌گراند و تب داشبورد
if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.action === 'GET_BEHESTAN_DATA') {
      const data = scanBehestanDOM();
      syncStorage(data);
      sendResponse(data);
      return true;
    }
    if (msg.action === 'TOGGLE_SARVESTAN_OVERLAY') {
      toggleSarvestanOverlay();
      sendResponse({ status: 'OK' });
      return true;
    }
    if (msg.action === 'SWITCH_TO_CLASSIC_PAYMENT') {
      if (sarvestanOverlayIframe) {
        sarvestanOverlayIframe.style.display = 'none';
      }
      sendResponse({ status: 'OK' });
      return true;
    }
    if (msg.action === 'SARVESTAN_FORCE_SYNC') {
      try {
        // MAIN world ≠ ISOLATED world → فقط postMessage
        window.postMessage({
          action: 'SARVESTAN_FORCE_SYNC_CMD',
          source: 'sarvestan-content'
        }, '*');
        injectMainWorldInterceptor();
        const session = scanBehestanDOM();
        syncStorage(session);
        sendResponse({ status: 'FORCED', isLoggedIn: !!session.isLoggedIn });
      } catch (e) {
        sendResponse({ status: 'ERROR', error: String(e) });
      }
      return true;
    }
    if (msg.action === 'SARVESTAN_LOGOUT') {
      try { localStorage.setItem('sarvestan_manual_logout', '1'); } catch (_) {}
      window.postMessage({ action: 'SARVESTAN_LOGOUT', reason: msg.reason || 'user' }, '*');
      sendResponse({ status: 'LOGOUT_NOTED' });
      return true;
    }
    if (msg.action === 'SARVESTAN_REFRESH_SCHEDULE') {
      // فقط گزارش ۷۸ برای ترم‌های رایج — سریع و سبک
      try {
        window.postMessage({ action: 'SARVESTAN_REFRESH_SCHEDULE', reason: 'ui' }, '*');
        sendResponse({ status: 'REFRESH_SCHEDULE' });
      } catch (e) {
        sendResponse({ status: 'ERROR' });
      }
      return true;
    }
    if (msg.action === 'SARVESTAN_REFRESH_CURRICULUM') {
      try {
        window.postMessage({ action: 'SARVESTAN_REFRESH_CURRICULUM', reason: 'ui' }, '*');
        sendResponse({ status: 'REFRESH_CURRICULUM' });
      } catch (e) {
        sendResponse({ status: 'ERROR' });
      }
      return true;
    }
    if (msg.action === 'SARVESTAN_FETCH_REPORT_107') {
      try {
        window.postMessage({
          action: 'SARVESTAN_FETCH_REPORT_107',
          facultyCodes: Array.isArray(msg.facultyCodes) ? msg.facultyCodes : [],
          force: Boolean(msg.force),
        }, '*');
        sendResponse({ status: 'FETCH_107_QUEUED' });
      } catch (e) {
        sendResponse({ status: 'ERROR' });
      }
      return true;
    }
    if (msg.action === 'SARVESTAN_UNLOCK') {
      try { localStorage.removeItem('sarvestan_manual_logout'); } catch (_) {}
      window.postMessage({ action: 'SARVESTAN_UNLOCK', reason: 'user-reconnect' }, '*');
      // داده‌های بلافاصله بعد از unlock دوباره جاری شوند
      try {
        const session = scanBehestanDOM();
        syncStorage(session);
      } catch (_) {}
      sendResponse({ status: 'UNLOCKED' });
      return true;
    }
    if (msg.action === 'OPEN_BEHESTAN_FORM') {
      const fid = msg.fid || msg.code;
      openBehestanForm(fid).then((ok) => {
        sendResponse({ status: ok ? 'NAVIGATED' : 'ERROR', fid });
      });
      return true;
    }
  });
}

// ۵. حلقه همگام‌سازی و اطمینان از حضور المان‌ها پس از رندرهای دینامیک آنگولار
function isManualLogoutLockedSync() {
  try { return localStorage.getItem('sarvestan_manual_logout') === '1'; } catch (_) { return false; }
}

// قفل دائم در chrome.storage (فراتر از localStorage صفحه)
function ensureLogoutLockWatcher() {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
  chrome.storage.local.get('sarvestan_manual_logout', (res) => {
    if (res && res.sarvestan_manual_logout) {
      try { localStorage.setItem('sarvestan_manual_logout', '1'); } catch (_) {}
    }
  });
  if (chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes.sarvestan_manual_logout) return;
      if (changes.sarvestan_manual_logout.newValue) {
        try { localStorage.setItem('sarvestan_manual_logout', '1'); } catch (_) {}
        window.postMessage({ action: 'SARVESTAN_LOGOUT', reason: 'storage-lock' }, '*');
      }
    });
  }
}
ensureLogoutLockWatcher();

function ensureSarvestanActive() {
  if (sarvestanCtxInvalid) return; // بافت منقضی — قبلاً هشدار داده‌ایم
  try {
    injectMainWorldInterceptor();
    injectFloatingDock();
    injectHeaderButton();
    if (!isManualLogoutLockedSync()) {
      const session = scanBehestanDOM();
      syncStorage(session);
    }
  } catch (err) {
    if (!handleCtxError(err)) {
      console.warn('[Sarvestan] ensure error:', err);
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', ensureSarvestanActive);
} else {
  ensureSarvestanActive();
}

// پاس ضدعفونی بوت — زبالهٔ شناسنامهٔ موجود در استور (مثل major:'16') را یک بار بیرون می‌کشد
try {
  const bootProfile = readStorage('sarvestan_live_profile', null);
  if (bootProfile) {
    const cleaned = sanitizeIdentityObject(bootProfile);
    if (JSON.stringify(cleaned) !== JSON.stringify(bootProfile)) {
      saveStorage('sarvestan_live_profile', cleaned);
    }
  }
} catch (_) {}

setInterval(ensureSarvestanActive, 1200);
