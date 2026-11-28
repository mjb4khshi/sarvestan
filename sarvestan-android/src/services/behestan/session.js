/**
 * نشست بهستان — sid / ticket / studentId
 * مهم‌ترین منبع: کش دستی (applySession)
 */
import {
  LIVE_DATA_KEYS,
  CUSTOM_SCHEDULE_KEYS,
  QR_RESOLVED_RULES_KEY,
} from '../../constants/storageKeys.js';

const MANUAL_KEY = 'sarvestan_mobile_session';

function loadManual() {
  try {
    const raw = localStorage.getItem(MANUAL_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveManualSession(partial, { replace = false } = {}) {
  const cur = replace ? {} : loadManual() || {};
  const clean = {};
  for (const [k, v] of Object.entries(partial || {})) {
    if (v !== undefined && v !== null && v !== 'null') {
      clean[k] = v;
    }
  }
  delete clean.expired;
  const next = replace ? clean : { ...cur, ...clean };
  delete next.expired;
  localStorage.setItem(MANUAL_KEY, JSON.stringify(next));
  return next;
}

/** ورود تازه: نشست قبلی را کامل جایگزین کن تا کوکی/کش خراب نماند */
export function beginFreshLoginSession() {
  clearSession();
}

/** alias برای ورود از UI */
export const applyManualSession = saveManualSession;

export function clearSession() {
  try {
    const m = loadManual();
    const curUni = m?.university || localStorage.getItem(UNI_KEY);
    localStorage.removeItem(MANUAL_KEY);
    if (curUni) localStorage.setItem(UNI_KEY, curUni);
  } catch {}
  try {
    localStorage.removeItem('sid');
    localStorage.removeItem('t');
    localStorage.removeItem('un');
    localStorage.removeItem('ut');
  } catch {}
}

/**
 * پاک کردن کامل دیتای زنده + نشست — برای «قطع و شروع دوباره»
 */
export function clearAllLive() {
  clearSession();
  try {
    const keys = new Set([
      ...LIVE_DATA_KEYS,
      ...CUSTOM_SCHEDULE_KEYS,
      QR_RESOLVED_RULES_KEY,
      'sarvestan_auth_status',
    ]);
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {}
}

export function normalizeTicket(t) {
  if (!t) return t;
  const s = String(t).trim();
  if (!s) return s;
  if (s.charAt(0) === '{') return s;
  return JSON.stringify({ Ticket: s, IdleTime: 5 });
}

export function getSid() {
  return loadManual()?.sid || null;
}

export function getTicket() {
  return normalizeTicket(loadManual()?.ticket || null);
}

export function updateTicket(newTicket) {
  if (!newTicket) return;
  const cur = loadManual() || {};
  const norm = normalizeTicket(newTicket);
  if (cur.ticket !== norm) {
    saveManualSession({ ticket: norm });
  }
}

export function getAssetUrl(path) {
  if (!path) return '';
  if (path.startsWith('data:') || path.startsWith('http:') || path.startsWith('https:')) return path;
  const clean = path.replace(/^\.?\//, '');
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
    try {
      return chrome.runtime.getURL(clean);
    } catch {}
  }
  return './' + clean;
}

export function getUniversityLogo(uniId) {
  const uni = UNIVERSITIES.find((u) => u.id === uniId) || UNIVERSITIES[0];
  return getAssetUrl(uni.logo);
}

export function getStudentId() {
  const manual = loadManual()?.studentId;
  if (manual && manual !== 'ـ') return manual;
  try {
    const prof = JSON.parse(localStorage.getItem('sarvestan_live_profile') || 'null');
    if (prof?.studentId && prof.studentId !== 'ـ') return prof.studentId;
  } catch {}
  return null;
}

export function getUserId() {
  return loadManual()?.userId || null;
}

export function invalidateSession() {
  try {
    const cur = loadManual() || {};
    if (cur.sid) {
      cur.expired = true;
      localStorage.setItem(MANUAL_KEY, JSON.stringify(cur));
    }
  } catch {}
}

export function isSessionAlive() {
  const m = loadManual();
  if (m?.expired) return false;
  if (m?.isLoggedIn) return true;
  const sid = getSid();
  const t = getTicket();
  if (Boolean(sid && t && String(t).length > 10)) return true;
  try {
    const auth = JSON.parse(localStorage.getItem('sarvestan_auth_status') || 'null');
    if (auth?.loggedIn) return true;
    const prof = JSON.parse(localStorage.getItem('sarvestan_live_profile') || 'null');
    if (prof?.isLoggedIn || (prof?.studentId && prof.studentId !== 'ـ')) return true;
  } catch {}
  return false;
}

export function getSessionSnapshot() {
  const m = loadManual() || {};
  let prof = null;
  try { prof = JSON.parse(localStorage.getItem('sarvestan_live_profile') || 'null'); } catch {}
  return {
    sid: getSid(),
    ticket: getTicket(),
    studentId: getStudentId() || prof?.studentId || null,
    userId: getUserId(),
    cookies: m?.cookies || null,
    university: getSelectedUniversity(),
    alive: isSessionAlive(),
  };
}

export const UNIVERSITIES = [
  {
    id: 'kntu',
    name: 'دانشگاه صنعتی خواجه نصیرالدین طوسی',
    shortName: 'خواجه نصیر',
    origin: 'https://behestan.kntu.ac.ir',
    lmsUrl: 'https://vc.kntu.ac.ir/',
    authMethod: 'sso',
    logo: getAssetUrl('kntu-logo.svg'),
    systemName: 'سامانه بهستان',
  },
  {
    id: 'aut',
    name: 'دانشگاه صنعتی امیرکبیر (پلی‌تکنیک تهران)',
    shortName: 'امیرکبیر',
    origin: 'https://portal.aut.ac.ir',
    lmsUrl: 'https://lms.aut.ac.ir/',
    authMethod: 'sso',
    logo: getAssetUrl('aut-logo.png'),
    systemName: 'سامانه بهستان امیرکبیر',
  },
  {
    id: 'sbu',
    name: 'دانشگاه شهید بهشتی',
    shortName: 'شهید بهشتی',
    origin: 'https://ems.sbu.ac.ir',
    lmsUrl: 'https://lms.sbu.ac.ir/',
    authMethod: 'direct_captcha',
    logo: getAssetUrl('sbu-logo.svg'),
    systemName: 'سامانه آموزشی بهستان',
  },
  {
    id: 'ut',
    name: 'دانشگاه تهران',
    shortName: 'دانشگاه تهران',
    origin: 'https://ems2.ut.ac.ir',
    lmsUrl: 'https://elearning.ut.ac.ir/',
    authMethod: 'sso',
    logo: getAssetUrl('ut-logo.svg'),
    systemName: 'سامانه گلستان / بهستان ۲',
  },
  {
    id: 'iust',
    name: 'دانشگاه علم و صنعت ایران',
    shortName: 'علم و صنعت',
    origin: 'https://golestan.iust.ac.ir',
    lmsUrl: 'https://lms.iust.ac.ir/',
    authMethod: 'direct_captcha',
    logo: getAssetUrl('iust-logo.png'),
    systemName: 'سامانه گلستان (به‌زودی)',
    disabled: true,
  },
];

const UNI_KEY = 'sarvestan_selected_university';

export function getSelectedUniversity() {
  try {
    const manual = loadManual();
    if (manual?.university && manual.university !== 'iust') return manual.university;
    const stored = localStorage.getItem(UNI_KEY);
    if (stored && stored !== 'iust') {
      return stored;
    }
    const profile = JSON.parse(localStorage.getItem('sarvestan_live_profile') || 'null');
    if (profile?.university && profile.university !== 'iust') return profile.university;
    if (profile?.faculty && /امیرکبیر|پلی‌تکنیک/i.test(profile.faculty)) return 'aut';
    if (profile?.faculty && /بهشتی/i.test(profile.faculty)) return 'sbu';
    if (profile?.faculty && /تهران|دانشکدگان/i.test(profile.faculty)) return 'ut';
    return 'kntu';
  } catch {
    return 'kntu';
  }
}

export function setSelectedUniversity(uniId) {
  try {
    localStorage.setItem(UNI_KEY, uniId);
    saveManualSession({ university: uniId });
  } catch {}
}

export function getUniversityOrigin(uniId = getSelectedUniversity()) {
  if (uniId === 'aut') return 'https://portal.aut.ac.ir';
  if (uniId === 'sbu') return 'https://ems.sbu.ac.ir';
  if (uniId === 'ut') return 'https://ems2.ut.ac.ir';
  if (uniId === 'iust') return 'https://golestan.iust.ac.ir';
  return 'https://behestan.kntu.ac.ir';
}

export function getUniversityName(uniId = getSelectedUniversity()) {
  const found = UNIVERSITIES.find((u) => u.id === uniId);
  return found?.name || 'دانشگاه صنعتی خواجه نصیرالدین طوسی';
}

export function getUniversityShortName(uniId = getSelectedUniversity()) {
  const found = UNIVERSITIES.find((u) => u.id === uniId);
  return found?.shortName || found?.name || 'خواجه نصیر';
}

export function getUniversityLmsUrl(uniId = getSelectedUniversity()) {
  const found = UNIVERSITIES.find((u) => u.id === uniId);
  return found?.lmsUrl || 'https://vc.kntu.ac.ir/';
}

export function getUniversitySystemName(uniId = getSelectedUniversity()) {
  const found = UNIVERSITIES.find((u) => u.id === uniId);
  return found?.systemName || 'سامانه بهستان';
}

export const BEHESTAN_ORIGIN = 'https://behestan.kntu.ac.ir';

