/**
 * آداپتور سامانهٔ گلستان ۱.۰ (دانشگاه علم و صنعت — golestan.iust.ac.ir)
 *
 * در گلستان ۱.۰ همه چیز مبتنی بر PostBack وب‌فرم‌های ASP.NET است:
 *   - فرم منوی میزکار: 0;11130 (F0213_PROCESS_SYSMENU)
 *   - فرم مشخصات دانشجو: 0;10190 (F0546_PROCESS_STDREQINFO)
 *   - فرم پرداخت آنلاین: 0;15450 (F1312_PROCESS_STDPAYD_ONLINE)
 *   - فیلتر و نمایش گزارش‌ها: 1;<repId> (F0202_PROCESS_REP_FILTER)
 *
 * چرخهٔ ناوبری و نشست:
 *   ۱. نشست با کوکی‌های ASP.NET_SessionId و u, lt, su, ft, f, seq و ctck هدایت می‌شود.
 *   ۲. در بارگذاری هر فرم، SavAut مقداردهی کوکی‌ها و tck تازه را انجام می‌دهد.
 *   ۳. اکشن 00 فرم را مقداردهی و فیلترها (XmlVarPri) را برمی‌گرداند.
 *   ۴. اکشن 08 در فرم‌های داده‌ای (10190 و 15450) داده‌ها را در TxtMiddle برمی‌گرداند.
 *   ۵. اکشن 09 در فیلتر گزارش (F0202) گزارش را اجرا کرده و xmlDat و xmlStrc را بازمی‌گرداند.
 */

import { getUniversityOrigin, getSessionSnapshot, saveManualSession } from './session';
import { simplifyRoomName } from '../../utils/roomUtils';
import {
  cleanHtml,
  normalizeCourseName,
  normalizeDayName,
  normalizeTimeRange,
  normalizeRegStatus,
  termIdToLabel,
  faDigits,
  toNum,
  parseReport78Schedule,
  parseReport428Exams,
} from './parsers';
import { parseXmlGridRows, parseReport272Curriculum, cleanReportHtml } from './sharedReportParsers';
import { getNativeHttp, isTauriDesktop } from './nativeHttp';

const DEBUG_KEY = 'sarvestan_iust_debug';

function nativeHttp() {
  return getNativeHttp();
}

const FORM_PAGES = {
  '0;11130': '/Forms/F0213_PROCESS_SYSMENU/F0213_01_PROCESS_SYSMENU_Dat.aspx',
  '0;10190': '/Forms/F0546_PROCESS_STDREQINFO/F0546_01_PROCESS_STDREQINFO_Dat.aspx',
  '0;12310': '/Forms/F1802_PROCESS_MNG_STDJAMEHMON/F1802_01_PROCESS_MNG_STDJAMEHMON_Dat.aspx',
  '0;15450': '/Forms/F1312_PROCESS_STDPAYD_ONLINE/F1312_01_PROCESS_STDPAYD_ONLINE_Dat.aspx',
};
const REP_FILTER_PAGE = '/Forms/F0202_PROCESS_REP_FILTER/F0202_01_PROCESS_REP_FILTER_Dat.aspx';

/**
 * مهرهای زمانی fallback در صورت عدم ریدایرکت nav.aspx (به‌روزشده از HAR واقعی ۱۴۰۵)
 */
const FORM_LASTM = {
  '0;11130': '20261004131856',
  '0;10190': '20260420065430',
  '0;12310': '20260221101408',
  '0;15450': '20260420074446',
  rep: '20261004131852',
};

export function formPagePath(fid) {
  return FORM_PAGES[fid] || REP_FILTER_PAGE;
}

export function formLastm(fid) {
  if (fid && String(fid).startsWith('1;')) return FORM_LASTM.rep;
  return FORM_LASTM[fid] || FORM_LASTM.rep;
}

/** بلیط خام نشست */
function rawTicket() {
  const t = getSessionSnapshot()?.ticket || '';
  let s = String(t).trim();
  if (s.startsWith('{')) {
    try {
      s = JSON.parse(s)?.Ticket || '';
    } catch {
      s = '';
    }
  }
  if (s) return s;

  // فال‌بک ۱: خواندن مستقیم از کوکی نشست (ctck یا tck)
  const jar = jarOf() || lastJar;
  const m = jar.match(/(?:^|;\s*)(?:ctck|tck)=([^;]+)/i);
  if (m && m[1]) return m[1].trim();

  // فال‌بک ۲: توکن lt
  const ltM = jar.match(/(?:^|;\s*)lt=([^;]+)/i);
  if (ltM && ltM[1]) return ltM[1].trim();

  return '';
}

/** خواندن کوکی‌های نشست */
function jarOf() {
  const snap = getSessionSnapshot();
  return String(snap?.cookies || '');
}

function getHeaderCI(headers, name) {
  if (!headers || typeof headers !== 'object') return '';
  const target = String(name || '').toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (String(k).toLowerCase() === target && v != null) return String(v);
  }
  return '';
}

function mergeJar(base, rawSetCookie) {
  const jar = new Map();
  for (const p of String(base || '').split(';')) {
    const s = p.trim();
    const i = s.indexOf('=');
    if (i > 0) jar.set(s.slice(0, i).trim(), s.slice(i + 1));
  }
  const entries = Array.isArray(rawSetCookie)
    ? rawSetCookie
    : String(rawSetCookie || '').split(/,(?=\s*[A-Za-z0-9_.-]+=)/);
  for (const raw of entries) {
    const parts = String(raw || '').split(';').map((x) => x.trim()).filter(Boolean);
    if (!parts.length) continue;
    const eq = parts[0].indexOf('=');
    if (eq <= 0) continue;
    const key = parts[0].slice(0, eq).trim();
    const val = parts[0].slice(eq + 1);
    const expired = parts.slice(1).some((attr) => {
      if (/^max-age\s*=\s*0\b/i.test(attr)) return true;
      const em = attr.match(/^expires\s*=\s*(.+)$/i);
      if (em) {
        const ts = Date.parse(em[1]);
        if (!Number.isNaN(ts) && ts <= Date.now()) return true;
      }
      return false;
    });
    if (expired) {
      jar.delete(key);
    } else {
      jar.set(key, val);
    }
  }
  return [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
}

function cookiePresenceFlags(jar) {
  const keys = ['ASP.NET_SessionId', 'u', 'lt', 'su', 'ft', 'f', 'seq'];
  return keys
    .map((k) => {
      const m = String(jar || '').match(new RegExp(`(?:^|;\\s*)${k.replace(/\./g, '\\.')}=([^;]*)`, 'i'));
      return `${k === 'ASP.NET_SessionId' ? 'sid' : k}:${m && m[1].trim() !== '' ? 1 : 0}`;
    })
    .join(',');
}

let lastJar = '';
let lastHopInfo = '';

/**
 * گلستان ۱.۰ کوکی‌های نشست و فرم فعال را با SavAut در کلاینت می‌نویسد:
 * SavAut(u, su, ft, fid, ltck, tck, seq, nam, cchg, ut, actsign)
 */
export function applySavAutCookies(html, jar) {
  const m = String(html || '').match(
    /SavAut\s*\(\s*(-?\d+)\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*([^,]+),\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*([^,]+)/i,
  );
  if (!m) return jar;
  const uid = m[1];
  // اگر کاربر لاگ‌آف شده باشد (u = -999) کوکی نشست معتبر را تخریب نکنیم
  if (uid === '-999') return jar;

  const updates = {
    u: uid,
    su: m[2],
    ft: m[3].trim(),
    f: m[4].trim().replace(/['"]/g, ''),
    lt: m[5],
    tck: m[6],
    ctck: m[6],
    seq: m[7].trim(),
  };
  const map = new Map();
  for (const part of String(jar || '').split(';')) {
    const s = part.trim();
    const i = s.indexOf('=');
    if (i > 0) map.set(s.slice(0, i), s.slice(i + 1));
  }
  for (const [k, v] of Object.entries(updates)) {
    if (v !== undefined && v !== '') map.set(k, v);
  }
  return [...map].map(([k, v]) => `${k}=${v}`).join('; ');
}

/** به‌روزرسانی نشست با کوکی‌ها و بلیط تازه */
function persistJar(jar) {
  if (!jar) return;
  lastJar = jar;
  try {
    const tckMatch = jar.match(/(?:^|;\s*)(?:tck|ctck)=([^;]+)/i);
    const update = { cookies: jar };
    if (tckMatch && tckMatch[1]) {
      update.ticket = tckMatch[1].trim();
    }
    saveManualSession(update);
  } catch {}
}

/** اعمال فرم فعال در کوکی‌ها (ft و f) */
function applyFormCookies(fid, jar) {
  const m = String(fid).match(/^(\d+);(\d+)$/);
  if (!m) return jar;
  const map = new Map();
  for (const part of String(jar || '').split(';')) {
    const s = part.trim();
    const i = s.indexOf('=');
    if (i > 0) map.set(s.slice(0, i), s.slice(i + 1));
  }
  map.set('ft', m[1]);
  map.set('f', m[2]);
  return [...map].map(([k, v]) => `${k}=${v}`).join('; ');
}

/** خلاصهٔ بدنه برای لاگ */
function redactBody(body) {
  return String(body || '')
    .split('&')
    .map((kv) => {
      const i = kv.indexOf('=');
      const k = kv.slice(0, i);
      const v = kv.slice(i + 1);
      if (/__VIEWSTATE$|__EVENTVALIDATION$/i.test(k)) return `${k}=<${v.length}>`;
      return `${k}=${v.length > 120 ? v.slice(0, 120) + '...' : v}`;
    })
    .join('&')
    .slice(0, 1400);
}

/**
 * درخواست HTML به گلستان علم و صنعت
 */
export async function g1Fetch(fullPath, { method = 'GET', body = null, referer = '' } = {}) {
  const origin = getUniversityOrigin('iust');
  const http = nativeHttp();
  const jar = jarOf() || lastJar;
  const ref = referer || `${origin}/_Templates/Commander.htm`;

  if (http) {
    let curUrl = `${origin}${fullPath}`;
    let curMethod = method;
    let curBody = body;
    let curJar = jar;
    let res = null;

    let trace = '';
    for (let hop = 0; hop < 5; hop++) {
      const opts = {
        url: curUrl,
        method: curMethod,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'fa-IR,fa;q=0.9,en;q=0.8',
          Referer: ref,
          Cookie: curJar,
          ...(curMethod === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        },
        disableRedirects: true,
        shouldEncodeUrlParams: false,
        connectTimeout: 20000,
        readTimeout: 30000,
      };
      if (curMethod === 'POST') opts.data = curBody;
      res = await http.request(opts);
      trace += `${res.status}>`;
      const sc = getHeaderCI(res.headers, 'set-cookie');
      if (sc) curJar = mergeJar(curJar, sc);

      const loc = getHeaderCI(res.headers, 'location');
      if (res.status >= 300 && res.status < 400 && loc) {
        curUrl = /^https?:/i.test(loc)
          ? loc
          : `${origin}${loc.startsWith('/') ? '' : '/'}${loc}`;
        curMethod = 'GET';
        curBody = null;
        continue;
      }
      break;
    }

    const textOut = typeof res?.data === 'string' ? res.data : JSON.stringify(res?.data ?? '');
    lastHopInfo = `${trace}h:${res?.status}/${textOut.length} ${String(curUrl).replace(origin, '').split('?')[0].slice(-34)} ${cookiePresenceFlags(curJar)}`;
    let jarNext = applySavAutCookies(textOut, curJar);
    persistJar(jarNext);
    const sessionErr = checkGolestanSessionError(textOut);
    if (sessionErr) throw new Error(sessionErr);
    if ((res?.status || 0) >= 400) {
      throw new Error(`HTTP ${res.status}: گلستان علم و صنعت`);
    }
    return textOut;
  }

  const r = await fetch(`/iust-api${fullPath}`, {
    method,
    headers: {
      ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'X-Behestan-Cookie': jar,
      'X-IUST-Referer': ref,
      ...(method === 'POST' ? { 'X-IUST-Body': redactBody(body) } : {}),
    },
    body: method === 'POST' ? body : undefined,
    credentials: 'omit',
    mode: 'cors',
  });
  const text = await r.text();
  persistJar(applySavAutCookies(text, jar));
  const sessionErr = checkGolestanSessionError(text);
  if (sessionErr) throw new Error(sessionErr);
  if (!r.ok) {
    const detail = cleanHtml(text).replace(/\s+/g, ' ').slice(0, 400);
    throw new Error(`HTTP ${r.status}${detail ? ': ' + detail : ''}`);
  }
  return text;
}

/** بررسی خطای نشست یا خروج خودکار در پاسخ‌های گلستان ۱.۰ */
export function checkGolestanSessionError(html) {
  const text = String(html || '');
  if (/AutoLogOff|کد24|کد56|كارنكردن بيش از حد مجاز|کارنکردن بيش از حد مجاز|بروز اشكال در احراز هويت|SavAut\s*\(\s*-999/i.test(text)) {
    const errMatch = text.match(/ErrorArr\s*=\s*new\s*Array\(\s*['"]([^'"]+)['"]/i);
    let msg = errMatch ? errMatch[1].replace(/::AutoLogOff\(\)/i, '').trim() : '';
    if (!msg) msg = 'نشست منقضی شده است (لطفاً خارج شوید و مجدداً وارد شوید)';
    return msg;
  }
  return null;
}

/**
 * استخراج امن مقدار متغیرهای رشته‌ای جاوااسکریپت با پشتیبانی از escape مثل \'
 * (در گلستان ۱.۰ مقادیر xmlDat، T01XML، T02XML، T03XML، F15871 و XmlVarPri این‌طور تولید می‌شوند)
 */
export function extractJsStringVar(html, varName) {
  const text = String(html || '');
  const re = new RegExp(`(?:var\\s+|\\b)${varName}\\s*=\\s*(['"])`, 'gi');
  let best = '';
  let m;
  while ((m = re.exec(text)) !== null) {
    const quote = m[1];
    let i = m.index + m[0].length;
    let out = '';
    while (i < text.length) {
      const ch = text[i];
      if (ch === '\\' && i + 1 < text.length) {
        const nxt = text[i + 1];
        if (nxt === "'" || nxt === '"' || nxt === '\\') {
          out += nxt;
          i += 2;
          continue;
        }
        if (nxt === 'n') {
          out += '\n';
          i += 2;
          continue;
        }
        if (nxt === 'r') {
          out += '\r';
          i += 2;
          continue;
        }
        if (nxt === 't') {
          out += '\t';
          i += 2;
          continue;
        }
      }
      if (ch === quote) break;
      out += ch;
      i++;
    }
    if (out.length > best.length) best = out;
  }
  return best;
}

/** مقدار یک input از HTML (صرف‌نظر از ترتیب name و value) */
function hiddenValue(html, key) {
  const re = new RegExp(`<input\\b[^>]*\\bname="${key}"[^>]*>`, 'i');
  const tag = (String(html).match(re) || [])[0] || '';
  return (tag.match(/\bvalue="([^"]*)"/i) || [])[1] || '';
}

/** استخراج داده‌های وب‌فرم و متغیرهای SavAut */
export function parseWebForm(html) {
  const text = String(html || '');
  const vs = hiddenValue(text, '__VIEWSTATE');
  const ev = hiddenValue(text, '__EVENTVALIDATION');
  const vsg = hiddenValue(text, '__VIEWSTATEGENERATOR') || '6A475423';
  const hiddenTicket = hiddenValue(text, 'TicketTextBox');
  const urlTck = (text.match(/tck=([0-9A-Fa-f][0-9A-Fa-f-]{7,})/i) || [])[1] || '';
  const savM = text.match(
    /SavAut\s*\(\s*(-?\d+)\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*([^,]+),\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*([^,]+)/i,
  );

  const inputs = {};
  for (const tag of text.match(/<input\b[^>]*>/gi) || []) {
    const name = (tag.match(/name="([^"]+)"/i) || [])[1];
    if (!name || name in inputs) continue;
    const type = ((tag.match(/type="([^"]*)"/i) || [])[1] || 'text').toLowerCase();
    if (type === 'submit' || type === 'button' || type === 'image') continue;
    inputs[name] = (tag.match(/value="([^"]*)"/i) || [])[1] || '';
  }
  for (const block of text.match(/<select\b[\s\S]*?<\/select>/gi) || []) {
    const name = (block.match(/name="([^"]+)"/i) || [])[1];
    if (!name) continue;
    const sel = block.match(/<option\b[^>]*\bselected[^>]*>/i);
    const openTag = sel ? sel[0] : '';
    const inner = openTag ? block.slice(openTag.length, block.indexOf('</option>', openTag.length)) : '';
    inputs[name] = (openTag.match(/value="([^"]*)"/i) || [])[1] || cleanHtml(inner);
  }

  const isDataField = (n) => n === 'MaxHlp' || /^[A-Z]\d{5,6}$/.test(n);
  const fields = {};
  for (const [name, value] of Object.entries(inputs)) {
    if (/^__/.test(name) || !isDataField(name)) continue;
    fields[name] = cleanHtml(value);
  }

  const formAction = (text.match(/<form\b[^>]*action="([^"]*)"/i) || [])[1] || '';
  const actTck = (formAction.replace(/&amp;/g, '&').match(/tck=([0-9A-Fa-f][0-9A-Fa-f-]{7,})/i) || [])[1] || '';

  const ticket = (savM ? savM[6] : '') || inputs.TicketTextBox || hiddenTicket || actTck || urlTck;

  return {
    vs,
    ev,
    vsg,
    ticket,
    uid: savM ? savM[1] : '',
    su: savM ? savM[2] : '',
    ft: savM ? savM[3] : '',
    fid: savM ? String(savM[4]).trim().replace(/['"]/g, '') : '',
    lt: savM ? savM[5] : '',
    seq: savM ? String(savM[7]).trim() : '',
    fields,
    inputs,
    formAction: formAction.replace(/&amp;/g, '&'),
    xmlVarPri: extractJsStringVar(text, 'XmlVarPri') || (text.match(/XmlVarPri\s*=\s*'([^']*)'/i) || [])[1] || '',
    xmlVarPub: extractJsStringVar(text, 'XmlVarPub') || (text.match(/XmlVarPub\s*=\s*'([^']*)'/i) || [])[1] || '',
    xmlDat: extractJsStringVar(text, 'xmlDat'),
    html: text,
  };
}

function xmlAttr(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildTxtMiddle(fields, overrides = {}) {
  const merged = { ...fields, ...overrides };
  const attrs = Object.entries(merged)
    .filter(([k]) => k === 'MaxHlp' || /^[A-Z]\d{5,6}$/.test(k))
    .map(([k, v]) => ` ${k}="${xmlAttr(v)}"`);
  return attrs.length ? `<r${attrs.join('')}/>` : '<r/>';
}

function resolveFormAction(pageUrl, formAction) {
  const a = String(formAction || '').trim();
  if (!a) return pageUrl;
  if (/^https?:/i.test(a)) {
    try {
      const u = new URL(a);
      return `${u.pathname}${u.search}`;
    } catch {
      return pageUrl;
    }
  }
  const [base] = pageUrl.split('?');
  const dir = base.slice(0, base.lastIndexOf('/') + 1);
  if (a.startsWith('./')) return `${dir}${a.slice(2)}`;
  if (a.startsWith('/')) return a;
  return `${dir}${a}`;
}

const SERVER_ONLY_FIELDS = /^(OutFields|ErrorDSC|SuccDSC|xmlStrc|tbExcel)$/;

function postBody(page, { action, txtMiddle = '<r/>', ticket, xmlPri = '', xmlPub = '', xmlMoredi = '' }) {
  const values = {};
  for (const [name, value] of Object.entries(page.inputs || {})) {
    if (SERVER_ONLY_FIELDS.test(name)) continue;
    values[name] = value;
  }
  values.__VIEWSTATE = page.vs || '';
  values.__VIEWSTATEGENERATOR = page.vsg || '6A475423';
  values.__EVENTVALIDATION = page.ev || '';
  values.Fm_Action = String(action);
  values.TicketTextBox = ticket || page.ticket || rawTicket() || '';
  values.TxtMiddle = txtMiddle;

  if (xmlPri) values.XmlPriPrm = xmlPri;
  if (xmlPub) values.XmlPubPrm = xmlPub;
  if (xmlMoredi) values.XmlMoredi = xmlMoredi;

  // در HAR واقعی مرورگر، مقدار ex خالی ارسال می‌شود
  values.ex = '';

  return new URLSearchParams(values).toString();
}

export function pagePath(datPath, fid, tck, extra = '') {
  const rnd = Math.random();
  const lastm = formLastm(fid);
  const safeTck = tck || rawTicket() || '';
  const bl = fid === '0;11130' ? 'b=&l=' : 'b=0&l=0';
  return `${datPath}?r=${rnd}&fid=${fid}&${bl}&tck=${safeTck}${extra}&&lastm=${lastm}`;
}

function debugPush(entry) {
  try {
    if (globalThis.Capacitor?.isNativePlatform?.() || isTauriDesktop()) return;
    const list = JSON.parse(localStorage.getItem(DEBUG_KEY) || '[]');
    list.unshift({ ...entry, at: Date.now(), html: String(entry.html || '').slice(0, 60000) });
    localStorage.setItem(DEBUG_KEY, JSON.stringify(list.slice(0, 10)));
  } catch {}
}

/**
 * باز کردن یک فرم به همراه یک اکشن PostBack
 */
export async function openAndPost(fid, { action = '08', overrides = {}, referer = '' } = {}) {
  const state = await openForm(fid, { referer });
  const html = await postForm(state, { action, overrides });
  const next = parseWebForm(html);
  debugPush({ fid, action, url: state.url, html, stage: 'post' });
  if (next.ticket) {
    saveManualSession({ ticket: next.ticket });
  }
  return { ...state, html, page: state.page, posted: next, ticket: next.ticket || state.ticket };
}

/**
 * باز کردن فرم در گلستان ۱.۰ صرفاً با یک درخواست GET به AuthNav (nav.aspx)
 * سرور با ریدایرکت ۳۰۲ مستقیم صفحه _Dat.aspx با lastm زنده و تیکت تازه برمی‌گرداند.
 * (برخلاف قبل، دو بار GET نمی‌زنیم تا تیکت یک‌بارمصرف نسوزد!)
 */
export async function openForm(fid, { referer = '', init = true } = {}) {
  const origin = getUniversityOrigin('iust');
  const tck = rawTicket();
  // مهم: کوکی‌های ft/f/seq را قبل از پاسخ سرور دستکاری نکن!
  // در گلستان ۱.۰ سرور ft/f قبلی را در کوکی چک می‌کند و تغییر زودهنگام آن باعث کد ۵۶ (AutoLogOff) می‌شود.
  const dat = formPagePath(fid);
  const ref = referer || `${origin}/_Templates/Commander.htm`;

  const reqPath = pagePath(dat, fid, tck);
  let html = await g1Fetch(reqPath, { method: 'GET', referer: ref });
  let page = parseWebForm(html);

  // فال‌بک: اگر بدنهٔ فرم برنگشت، یک بار دیگر مسیر مستقیم _Dat.aspx را امتحان کن
  if (!page.vs && !page.xmlDat) {
    const fallbackUrl = pagePath(dat, fid, page.ticket || rawTicket());
    html = await g1Fetch(fallbackUrl, { method: 'GET', referer: ref });
    page = parseWebForm(html);
  }

  debugPush({ fid, url: reqPath, html, stage: 'open' });

  const resolvedUrl = resolveFormAction(dat, page.formAction) || pagePath(dat, fid, page.ticket || tck);
  if (page.ticket) saveManualSession({ ticket: page.ticket });

  if (!page.vs && !page.xmlDat) {
    throw new Error(`صفحهٔ فرم گلستان بازگشت نشد (VIEWSTATE خالی) — نشست منقضی است [${lastHopInfo}]`);
  }

  const state = {
    fid,
    url: resolvedUrl,
    page,
    ticket: page.ticket || tck,
    instantXmlDat: page.xmlDat && page.xmlDat.includes('<row') ? page.xmlDat : '',
  };

  // گزارش‌های isb=4 (مثل ۴۲۳ و ۱۲۲۵) همین اول در GET اول xmlDat کامل را برمی‌گردانند و نیاز به act=00 ندارند
  if (init && !state.instantXmlDat && page.vs) {
    const html0 = await postForm(state, { action: '00' });
    const page0 = parseWebForm(html0);
    debugPush({ fid, url: state.url, html: html0, stage: 'init' });
    if (page0.vs) {
      state.page = page0;
      state.url = resolveFormAction(state.url, page0.formAction) || state.url;
      state.ticket = page0.ticket || state.ticket;
      if (page0.ticket) saveManualSession({ ticket: page0.ticket });
    }
  }
  return state;
}

/**
 * ارسال POST به فرم بازشده
 */
export async function postForm(state, { action = '08', overrides = {}, xmlPri = '', xmlPub = '', xmlMoredi = '' } = {}) {
  const origin = getUniversityOrigin('iust');
  const txtMiddle = buildTxtMiddle(state.page.fields, overrides);
  const body = postBody(state.page, {
    action,
    txtMiddle,
    ticket: state.ticket,
    xmlPri,
    xmlPub,
    xmlMoredi,
  });
  return g1Fetch(resolveFormAction(state.url, state.page.formAction), {
    method: 'POST',
    body,
    referer: `${origin}${state.url}`,
  });
}

/**
 * تجزیهٔ مقادیر XML برچسب‌گذاری شده از فیلد TxtMiddle
 * مثال: <F15201 val="402000001" /><F51801 val="نام‌خانوادگی نام" />
 */
export function parseTxtMiddleXml(htmlOrTxt) {
  let xml = String(htmlOrTxt || '');
  if (/name="TxtMiddle"/i.test(xml) || /id="TxtMiddle"/i.test(xml)) {
    const tagM = xml.match(/<(?:input|textarea)\b[^>]*(?:name|id)="TxtMiddle"[^>]*>/i);
    const valM = tagM ? tagM[0].match(/\bvalue="([^"]*)"/i) : null;
    xml = valM
      ? valM[1]
          .replace(/&quot;/g, '"')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
      : '';
    // فال‌بک اگر خود تگ‌های &lt;F15201 val=&quot;...&quot; در بدنه صفحه آمده باشند
    if (!xml && /&lt;[A-Z]\d{4,5}\s+val=&quot;/i.test(String(htmlOrTxt || ''))) {
      xml = String(htmlOrTxt || '')
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>');
    }
  }
  const dict = {};
  for (const m of xml.matchAll(/<([A-Za-z0-9_]+)\s+val="([^"]*)"/gi)) {
    dict[m[1]] = cleanHtml(m[2]).replace(/\s+/g, ' ').trim();
  }
  return dict;
}

/**
 * تجزیهٔ جدول‌های HTML به {headers, rows}
 */
export function parseHtmlTables(html) {
  const tables = [];
  const tableRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
  let tm;
  while ((tm = tableRe.exec(String(html || '')))) {
    const body = tm[1];
    if (/<table\b/i.test(body)) continue;
    const rowsRaw = [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) => {
      const cells = [...r[1].matchAll(/<(td|th)\b([^>]*)>([\s\S]*?)<\/\1>/gi)].map((c) => ({
        text: cleanHtml(c[3]).replace(/\s+/g, ' ').trim(),
        tag: c[1].toLowerCase(),
        attrs: c[2] || '',
      }));
      return cells;
    });
    const filled = rowsRaw.filter((c) => c.length);
    if (filled.length < 2) continue;
    const first = filled[0];
    const looksHeader =
      first.every((c) => c.tag === 'th') ||
      (first.filter((c) => c.text).length >= 2 && filled.slice(1).some((r) => r.length === first.length));
    const headers = looksHeader ? first.map((c) => c.text) : [];
    const rows = (looksHeader ? filled.slice(1) : filled).map((r) => r.map((c) => c.text));
    tables.push({ headers, rows });
  }
  return tables.filter((t) => t.rows.length);
}

/**
 * تجزیهٔ ساختار گزارش گلستان ۱.۰ از xmlDat و xmlStrc
 */
export function parseGolestanReport(html) {
  const tables = [];

  try {
    const text = String(html || '');
    const rawDat =
      extractJsStringVar(text, 'xmlDat') ||
      (text.match(/name="xmlDat"[^>]*value="([^"]*)"/i) || [])[1] ||
      '';
    const rawStrc =
      extractJsStringVar(text, 'xmlStrc') ||
      (text.match(/name="xmlStrc"[^>]*value="([^"]*)"/i) || [])[1] ||
      '';

    if (rawDat && rawDat !== '<root></root>' && rawDat !== '<Root/>') {
      const headers = [];
      const colMap = [];

      if (rawStrc) {
        const colRegex = /<[^>]+idlable="4"[^>]*>/gi;
        const colNodes = [...rawStrc.matchAll(colRegex)];
        colNodes.forEach((node, idx) => {
          const s = node[0];
          const valM = s.match(/idvalue="([^"]*)"/i);
          const idM = s.match(/\bid="([^"]+)"/i);
          const title = valM ? cleanHtml(valM[1]).trim() : '';
          const key = idM ? idM[1] : `C${idx + 1}`;
          if (title) {
            headers.push(title);
            colMap.push({ key, title });
          }
        });
      }

      const rows = [];
      const rowMatches = [...rawDat.matchAll(/<(?:row|N)\b([^>]+)\/?>/gi)];
      for (const rm of rowMatches) {
        const attrStr = rm[1];
        const attrs = {};
        for (const am of attrStr.matchAll(/([A-Za-z0-9_]+)="([^"]*)"/gi)) {
          attrs[am[1]] = am[2];
        }
        if (colMap.length) {
          const row = colMap.map(({ key }) => cleanHtml(attrs[key] || '').replace(/\s+/g, ' ').trim());
          rows.push(row);
        } else {
          const cKeys = Object.keys(attrs)
            .filter((k) => /^C\d+$/i.test(k))
            .sort((a, b) => parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10));
          if (cKeys.length) {
            rows.push(cKeys.map((k) => cleanHtml(attrs[k] || '').replace(/\s+/g, ' ').trim()));
          }
        }
      }

      if (rows.length) {
        tables.push({ headers, rows });
      }
    }
  } catch (err) {
    console.warn('[parseGolestanReport xml error]', err);
  }

  // اضافه کردن جدول‌های HTML استاندارد
  try {
    const htmlTables = parseHtmlTables(html);
    for (const ht of htmlTables) {
      if (ht.rows.length) tables.push(ht);
    }
  } catch {}

  return tables;
}

/**
 * یافتن ایندکس ستون با نام فارسی
 */
export function columnIndex(headers, patterns, { exclude = [] } = {}) {
  const norm = (s) =>
    String(s || '')
      .replace(/[يى]/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/[\u200c\s]+/g, '')
      .trim();
  const cells = (headers || []).map(norm);
  const free = (i) => i >= 0 && !exclude.includes(i);

  for (const p of patterns) {
    const np = norm(p);
    const i = cells.findIndex((c, idx) => c === np && !exclude.includes(idx));
    if (free(i)) return i;
  }
  const byLength = [...patterns].sort((a, b) => norm(b).length - norm(a).length);
  for (const p of byLength) {
    const np = norm(p);
    if (np.length < 3) continue;
    const i = cells.findIndex((c, idx) => c.includes(np) && !exclude.includes(idx));
    if (free(i)) return i;
  }
  return -1;
}

/**
 * فرم ۰;۱۰۱۹۰ (F0546) — دریافت اطلاعات شخصی و تحصیلی دانشجو
 */
export function normalizeIustLastFirstName(raw) {
  const clean = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const parts = clean.split(' ');
  if (parts.length === 2) return `${parts[1]} ${parts[0]}`;
  return clean;
}

export async function fetchStudentInfo() {
  const { html } = await openAndPost('0;10190', { action: '08' });
  const dict = parseTxtMiddleXml(html);

  const fullName = normalizeIustLastFirstName(dict.F51801 || '');
  const faculty = dict.F61151 || '';
  const studentId = dict.F15201 || '';
  const nationalCode = dict.F15251 || '';
  const fatherName = dict.F15231 || '';
  const mobile = dict.E00161 || '';
  const email = dict.F20031 || '';
  const birthRaw = dict.F51803 || '';
  const birthDate = (birthRaw.match(/\d{4}\/\d{2}\/\d{2}/) || [])[0] || birthRaw;
  const militaryStatus = dict.F51804 || '';
  const gpa = dict.F63451 || '';

  return {
    fullName: fullName.replace(/\s+/g, ' '),
    faculty,
    major: faculty,
    studentId,
    nationalCode,
    fatherName,
    mobile,
    email,
    birthDate,
    militaryStatus,
    level: 'کارشناسی',
    entryYear: studentId ? studentId.slice(0, 3) : '',
    studentStatus: 'مشغول به تحصیل',
    gpa: gpa || '',
    raw: dict,
  };
}

/**
 * فرم ۰;۱۵۴۵۰ (F1312) — پرداخت‌های الکترونیکی و بدهی دانشجو
 */
export async function fetchFinance() {
  const { html } = await openAndPost('0;15450', { action: '08' });
  const dict = parseTxtMiddleXml(html);

  const debtRial = toNum(dict.F34101) || 0;
  const debtToman = Math.floor(debtRial / 10);
  const statusStr = dict.F51802 || '';
  const termId = dict.E41221 || '4051';
  const termDesc = dict.F57551 || '';

  // تراکنش‌های موجود در T01XML
  const transactions = [];
  const t01Match = html.match(/T01XML\s*=\s*'([^']*)'/i);
  if (t01Match && t01Match[1]) {
    for (const m of t01Match[1].matchAll(/<N\b([^>]+)\/?>/gi)) {
      const attrs = {};
      for (const am of m[1].matchAll(/([A-Za-z0-9_]+)="([^"]*)"/gi)) {
        attrs[am[1]] = am[2];
      }
      transactions.push({
        id: attrs.F0 || '',
        bank: attrs.F4 || '',
        amountRial: toNum(attrs.F6) || 0,
        amountToman: Math.floor((toNum(attrs.F6) || 0) / 10),
        status: attrs.F9 || '',
        date: cleanHtml(attrs.F10 || '').replace(/\s+/g, ' ').trim(),
        termId: attrs.F3 || termId,
      });
    }
  }

  const termsSummary = [
    {
      termId: termId.length === 4 ? termId : termId.slice(-4),
      termDesc,
      totalBillRial: debtRial,
      totalPaidRial: transactions.reduce((s, t) => s + (t.amountRial || 0), 0),
      debtRial,
      debtToman,
      status: debtRial > 0 ? (statusStr || 'بدهکار') : 'تسویه کامل',
    },
  ];

  return {
    finance: {
      totalDebtRial: debtRial,
      totalDebtToman: debtToman,
      status: debtRial > 0 ? (statusStr || 'بدهکار') : 'تسویه کامل',
      termsSummary,
      transactions,
    },
    raw: html,
  };
}

/**
 * ساخت بدنهٔ فیلتر گزارش XmlPriPrm با پارامترهای ارسالی
 * مهم: targetTerm فقط روی فیلتر ترم (uqid="15" یا id="F4350*") اعمال می‌شود؛
 * بقیهٔ فیلترها (در گزارش‌های ۴۲۸ و ۲۷۲) باید مقدار پیش‌فرض f خودشان را حفظ کنند!
 */
export function buildXmlPriPrm(xmlVarPri, targetTerm = null) {
  const nMatches = [...String(xmlVarPri || '').matchAll(/<N\b([^>]+)\/?>/gi)];
  if (!nMatches.length) {
    if (targetTerm) {
      return `<Root><N UQID="15" id="4" F="${targetTerm}" T="${targetTerm}"/></Root>`;
    }
    return '<Root/>';
  }
  const nodes = nMatches.map((m) => {
    const raw = m[1];
    const uqid = (raw.match(/\buqid="([^"]*)"/i) || [])[1] || '';
    const rawId = (raw.match(/\bid="([^"]*)"/i) || [])[1] || '';
    const caption = (raw.match(/\bc="([^"]*)"/i) || [])[1] || '';
    const id = rawId.length > 5 ? rawId.slice(5) : rawId;
    const defF = (raw.match(/\bf="([^"]*)"/i) || [])[1] || '';
    const defT = (raw.match(/\bt="([^"]*)"/i) || [])[1] || '';
    const isTermParam =
      uqid === '15' || /^F4350/i.test(rawId) || /ترم/.test(caption);
    const f = isTermParam && targetTerm ? String(targetTerm) : defF;
    const t = isTermParam && targetTerm ? String(targetTerm) : (defT || f);
    return `<N UQID="${uqid}" id="${id}" F="${xmlAttr(f)}" T="${xmlAttr(t)}"/>`;
  });
  return `<Root>${nodes.join('')}</Root>`;
}

/**
 * اجرای گزارش گلستان ۱.۰ (F0202_PROCESS_REP_FILTER)
 * - ۴۲۳: نتیجه ثبت‌نام (isb=4 — فوری در همان GET اول!)
 * - ۷۸: برنامه هفتگی
 * - ۴۲۸: کارت امتحان پایان‌ترم
 * - ۲۷۲: تطبیق دروس دانشجو برای فارغ‌التحصیلی (چارت کامل + تمام نمرات گذرانده!)
 */
export async function runReport(reportId, { term = null } = {}) {
  const fid = `1;${reportId}`;
  const state = await openForm(fid);

  // گزارش‌های isb=4 (مثل ۴۲۳ و ۱۲۲۵) در همان GET اول xmlDat کامل را برگردانده‌اند
  if (state.instantXmlDat) {
    const xmlDat = state.instantXmlDat;
    const rows = parseXmlGridRows(xmlDat);
    const detectedTerm = (rows[0]?.B1 && /^\d{4}$/.test(rows[0].B1)) ? rows[0].B1 : (term || '');
    const tables = parseGolestanReport(state.page.html);
    return { fid, html: state.page.html, xmlDat, tables, page: state.page, termId: detectedTerm };
  }

  // استخراج ترم پیش‌فرض فقط از گرهٔ ترم در XmlVarPri
  const termNodeM = String(state.page.xmlVarPri || '').match(/<N\b[^>]*(?:uqid="15"|id="F4350\d*")[^>]*\bf="(\d{4})"/i);
  const defTerm = (termNodeM && termNodeM[1]) || '';
  const targetTerm = term || defTerm || null;

  const xmlPri = buildXmlPriPrm(state.page.xmlVarPri, targetTerm);
  const html = await postForm(state, {
    action: '09',
    xmlPri,
    xmlPub: '<Root/>',
    xmlMoredi: '<Root/>',
  });

  const next = parseWebForm(html);
  if (next.ticket) saveManualSession({ ticket: next.ticket });
  debugPush({ fid, url: `report/${reportId}`, html, stage: 'report' });

  const xmlDat = next.xmlDat || extractJsStringVar(html, 'xmlDat');
  const tables = parseGolestanReport(html);
  return { fid, html, xmlDat, tables, page: next, termId: targetTerm || '' };
}

/** پارس فیلدهای JS صفحه F1802 (مانند F51851='نام‌خانوادگی نام') */
function parseJsFieldAssignments(html) {
  const dict = {};
  const text = String(html || '');
  for (const m of text.matchAll(/\b([A-Z]\d{4,5})\s*=\s*'([^']*)'/g)) {
    dict[m[1]] = cleanHtml(m[2]).replace(/\s+/g, ' ').trim();
  }
  return dict;
}

/** پارس یک جدول XML به شکل <Root><N .../></Root> (T01XML / T02XML / T03XML) */
function parseXmlNNodes(xml) {
  const list = [];
  for (const m of String(xml || '').matchAll(/<N\b([^>]+)\/?>/gi)) {
    const attrs = {};
    for (const am of m[1].matchAll(/([A-Za-z0-9_]+)="([^"]*)"/gi)) {
      attrs[am[1]] = cleanHtml(am[2]).replace(/\s+/g, ' ').trim();
    }
    list.push(attrs);
  }
  return list;
}

/**
 * تجزیه پاسخ اکشن 08 فرم 0;12310 (F1802 — اطلاعات جامع دانشجو)
 * شامل: پروفایل کامل، عکس دانشجو (F15871)، معدل کل، واحدهای گذرانده و خلاصه همهٔ ترم‌ها (T01XML)
 */
export function parseF1802Comprehensive(html) {
  const fields = parseJsFieldAssignments(html);
  const photoRaw = extractJsStringVar(html, 'F15871');
  const photo = photoRaw && /^data:image\//i.test(photoRaw) ? photoRaw : undefined;

  const t01Xml = extractJsStringVar(html, 'T01XML');
  const termNodes = parseXmlNNodes(t01Xml);
  const transcripts = termNodes
    .map((n) => {
      const termId = String(n.F4350 || '').replace(/[^\d]/g, '');
      if (!termId) return null;
      const termGpa = String(n.F4360 || '').trim();
      const cumGpa = String(n.CumGPA || '').trim();
      const passedUnits = toNum(n.F4370) ?? toNum(n.F4180) ?? 0;
      const totalPassedUnits = toNum(n.CumPas) ?? 0;
      const registeredUnits = toNum(n.F4365) ?? 0;
      const cumulativeRegisteredUnits = toNum(n.CumGet) ?? 0;
      const droppedUnits = toNum(n.F4375) ?? 0;
      const failedUnits = toNum(n.F4385) ?? 0;
      return {
        termId,
        termTitle: termIdToLabel(termId),
        termGpa: termGpa || 'ـ',
        cumulativeGpa: cumGpa || termGpa || 'ـ',
        passedUnits,
        totalPassedUnits,
        registeredUnits,
        cumulativeRegisteredUnits,
        droppedUnits,
        failedUnits,
        status: n.F4455 || '',
        standing: (toNum(termGpa) || 0) >= 17 ? 'ممتاز' : 'عادی',
        courses: [],
      };
    })
    .filter(Boolean);

  const facultyRaw = (fields.F61151 || '').replace(/\[[^\]]*\]/g, '').trim();
  const major = fields.F17551 || facultyRaw || '';
  const gpa = fields.F41701 || (transcripts.length ? transcripts[transcripts.length - 1].cumulativeGpa : '');
  const passedUnits = toNum(fields.F41801) ?? (transcripts.length ? transcripts[transcripts.length - 1].totalPassedUnits : undefined);

  const profile = {
    fullName: normalizeIustLastFirstName(fields.F51851 || ''),
    fatherName: fields.F34501 || '',
    studentStatus: fields.F43301 || 'مشغول به تحصیل',
    faculty: facultyRaw || major,
    major,
    level: fields.F41301 || 'کارشناسی',
    period: fields.F41351 || '',
    gpa: gpa || '',
    passedUnits,
    advisor: fields.F51852 || '',
    photo,
    university: 'iust',
  };

  const latestTermId = transcripts.length ? transcripts[transcripts.length - 1].termId : '';
  return { profile, transcripts, latestTermId, rawFields: fields };
}

/**
 * تجزیه پاسخ اکشن 15 فرم 0;12310 (F1802 — جزئیات مالی و دروس یک ترم)
 * T01XML: تراز مالی کل و بدهی (مثل "10,000,000بد")
 * T02XML: دروس آن ترم
 * T03XML: رسیدهای پرداخت الکترونیکی
 */
export function parseF1802TermDetail(html, termId = '') {
  const t01 = parseXmlNNodes(extractJsStringVar(html, 'T01XML'));
  const t02 = parseXmlNNodes(extractJsStringVar(html, 'T02XML'));
  const t03 = parseXmlNNodes(extractJsStringVar(html, 'T03XML'));

  // آخرین ردیف T01XML معمولاً جمع کل بدهی و پرداخت دانشجو در کل دوره است
  const summaryRow = t01.length ? t01[t01.length - 1] : null;
  let debtRial = 0;
  let totalBillRial = 0;
  let totalPaidRial = 0;
  let status = 'تسویه کامل';

  if (summaryRow) {
    totalBillRial = toNum(summaryRow.F7) || 0;
    totalPaidRial = toNum(summaryRow.F8) || 0;
    const rawBal = String(summaryRow.F9 || '');
    const balNum = toNum(rawBal) || 0;
    if (/بس/.test(rawBal)) {
      debtRial = 0;
      status = 'بستانکار';
    } else if (/بد/.test(rawBal) || balNum > 0) {
      debtRial = balNum;
      status = debtRial > 0 ? 'بدهکار' : 'تسویه کامل';
    } else if (totalBillRial > totalPaidRial) {
      debtRial = totalBillRial - totalPaidRial;
      status = 'بدهکار';
    }
  }

  const transactions = t03.map((n) => {
    const amountRial = toNum(n.F4) || 0;
    return {
      id: n.F1 || '',
      bank: n.F2 || '',
      date: (n.F3 || '').replace(/\./g, '/'),
      amountRial,
      amountToman: Math.floor(amountRial / 10),
      status: n.F5 || 'پرداخت الکترونیکی',
      termId,
    };
  });

  const debtToman = Math.floor(debtRial / 10);
  const finance = summaryRow
    ? {
        totalDebtRial: debtRial,
        totalDebtToman: debtToman,
        status,
        termsSummary: [
          {
            termId: termId || '4051',
            termDesc: termId ? termIdToLabel(termId) : '',
            totalBillRial,
            totalPaidRial,
            debtRial,
            debtToman,
            status,
          },
        ],
        transactions,
      }
    : null;

  const courses = t02
    .map((n) => {
      const codeGroup = String(n.F1 || '');
      const code = (codeGroup.match(/^(\d+)/) || [])[1] || '';
      const group = (codeGroup.match(/_(\d+)/) || [])[1] || '';
      const name = normalizeCourseName(n.F2 || '');
      if (!name) return null;
      return {
        id: code ? `${code}_${termId}` : `${name}_${termId}`,
        code,
        group,
        name,
        units: toNum(n.F3) || 0,
        type: n.F9 || '',
        termId,
        isLive: true,
        regStatus: 'registered',
      };
    })
    .filter(Boolean);

  return { finance, courses, transactions };
}

/**
 * دریافت اطلاعات جامع دانشجو از فرم 0;12310 (F1802)
 */
export async function fetchComprehensive1802(studentId) {
  const sid = String(studentId || '').trim();
  const state = await openForm('0;12310');
  const html08 = await postForm(state, {
    action: '08',
    overrides: { F41251: sid, F01951: '', F02001: '' },
  });
  const next08 = parseWebForm(html08);
  if (next08.ticket) saveManualSession({ ticket: next08.ticket });
  const comp = parseF1802Comprehensive(html08);

  let finance = null;
  const targetTerm = comp.latestTermId || '4051';
  if (next08.vs && targetTerm) {
    try {
      const state15 = {
        ...state,
        page: next08,
        url: resolveFormAction(state.url, next08.formAction) || state.url,
        ticket: next08.ticket || state.ticket,
      };
      const html15 = await postForm(state15, {
        action: '15',
        overrides: { F41251: sid, F01951: '', F02001: '', F43501: targetTerm },
      });
      const next15 = parseWebForm(html15);
      if (next15.ticket) saveManualSession({ ticket: next15.ticket });
      const det = parseF1802TermDetail(html15, targetTerm);
      finance = det.finance;
    } catch (e) {
      console.warn('[fetchComprehensive1802 act=15 warning]', e?.message || e);
    }
  }

  return { ...comp, finance };
}

/**
 * تجزیه گزارش ۱;۴۲۳ (نتیجه ثبت نام دانشجو در گلستان ۱.۰ علم و صنعت)
 * خروجی شامل دروس، واحد، استاد، تمام جلسات هفتگی با مکان دقیق و تاریخ/ساعت امتحان است.
 */
export function parseReport423Registration(xmlDat, termHint = '') {
  const rows = parseXmlGridRows(String(xmlDat || ''));
  if (!rows.length) return { termId: termHint || '', courses: [], exams: [], meta: null };

  const first = rows[0];
  const termId = (first.B1 && /^\d{4}$/.test(first.B1)) ? first.B1 : (termHint || '4051');
  const meta = {
    studentId: first.B2 || '',
    level: cleanReportHtml(first.B4 || ''),
    major: cleanReportHtml(first.B6 || ''),
    termId,
  };

  const courses = [];
  const exams = [];

  for (const row of rows) {
    const codeGroup = cleanReportHtml(row.C1 || '');
    const code = (codeGroup.match(/^(\d+)/) || [])[1] || '';
    const group = (codeGroup.match(/_(\d+)/) || [])[1] || '01';
    const name = normalizeCourseName(cleanReportHtml(row.C2 || ''));
    if (!name) continue;

    const units = toNum(cleanReportHtml(row.C3 || '')) || 0;
    const statusRaw = cleanReportHtml(row.C5 || '');
    const typeRaw = cleanReportHtml(row.C6 || '');
    const professor = normalizeCourseName(cleanReportHtml(row.C7 || '')) || 'ـ';
    const c8 = cleanReportHtml(row.C8 || '');

    // استخراج تمام جلسات کلاس: «درس(ت): یک شنبه 10:30-12:00 مکان: ...»
    const daySlots = [];
    const days = [];
    const slotRe = /درس\s*\([^)]*\)\s*:\s*([^،,]+?)(?=(?:[،,]\s*درس\s*\(|[،,]\s*امتحان|\s+امتحان|$))/gi;
    let sm;
    while ((sm = slotRe.exec(c8)) !== null) {
      const seg = sm[1].trim();
      const timeM = seg.match(/(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})/);
      if (!timeM) continue;
      const beforeTime = seg.slice(0, timeM.index).trim();
      const day = normalizeDayName(beforeTime);
      if (!day || day === 'ـ') continue;
      const afterTime = seg.slice(timeM.index + timeM[0].length);
      const hallM = afterTime.match(/مکان\s*:\s*(.+)$/);
      const rawHall = hallM ? hallM[1].replace(/[،,]\s*$/, '').trim() : '';
      const hall = simplifyRoomName(rawHall) || rawHall || 'ـ';
      const time = normalizeTimeRange(`${timeM[1]}-${timeM[2]}`);
      if (!days.includes(day)) days.push(day);
      if (!daySlots.some((s) => s.day === day && s.time === time)) {
        daySlots.push({ day, time, hall });
      }
    }

    // استخراج تاریخ و ساعت امتحان: «امتحان(1405.10.28) _ ساعت : 08:30-10:30»
    const examDateM = c8.match(/امتحان\s*\(\s*(\d{4}[./]\d{1,2}[./]\d{1,2})\s*\)/);
    const examTimeM = c8.match(/امتحان[\s\S]*?ساعت\s*:\s*(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})/);
    const examDateAscii = examDateM ? examDateM[1].replace(/\./g, '/') : '';
    const examDate = examDateAscii ? faDigits(examDateAscii) : 'ـ';
    const examTime = examTimeM ? normalizeTimeRange(`${examTimeM[1]}-${examTimeM[2]}`) : 'ـ';

    const course = {
      id: code ? `${code}_${termId}` : `${name}_${termId}`,
      code,
      group,
      name,
      units,
      type: typeRaw || 'ثبت‌نام',
      professor,
      days,
      daySlots,
      time: daySlots[0]?.time || 'ـ',
      hall: daySlots[0]?.hall || 'ـ',
      examDate,
      examTime,
      termId,
      isLive: true,
      isRegistration: true,
      onSchedule: daySlots.length > 0,
      regStatus: normalizeRegStatus(statusRaw, { onSchedule: daySlots.length > 0 }),
    };
    courses.push(course);

    if (examDateAscii) {
      exams.push({
        id: code || codeGroup || name,
        code,
        codeGroup,
        name,
        professor,
        examDate,
        examTime,
        hall: 'ـ',
        termId,
        isLive: true,
      });
    }
  }

  return { termId, courses, exams, meta };
}

/** تجزیه گزارش ۱;۷۸ علم و صنعت با پارسر مشترک ماتریس برنامه هفتگی */
export function parseIustReport78(xmlDat, termHint = '') {
  return parseReport78Schedule({ BMt: String(xmlDat || '') }, termHint);
}

/** تجزیه گزارش ۱;۴۲۸ علم و صنعت (کارت امتحان پایان‌ترم + مبلغ کل بدهی از M) */
export function parseIustReport428(xmlDat, termHint = '') {
  const res = parseReport428Exams({ BMt: String(xmlDat || '') }, termHint);
  const rows = parseXmlGridRows(String(xmlDat || ''));
  let debtRial = null;
  const mField = rows[0]?.M || '';
  const dm = cleanReportHtml(mField).match(/بدهی\s*:\s*([\d,۰-۹]+)/);
  if (dm) {
    debtRial = toNum(dm[1]);
  }
  return { ...res, debtRial };
}

/**
 * تجزیه گزارش ۱;۲۷۲ علم و صنعت (تطبیق دروس دانشجو برای فارغ‌التحصیلی)
 * علاوه بر چارت کامل (curriculumReport)، کل دروس گذرانده با نمره و ترم را برای سابقه تحصیلی استخراج می‌کند!
 */
export function parseIustReport272(xmlDat) {
  const report = parseReport272Curriculum({ BMt: String(xmlDat || '') }, '272');
  if (!report) return { curriculumReport: null, passedCourses: [] };

  const passedCourses = [];
  const seen = new Set();
  for (const cat of report.categories || []) {
    for (const c of cat.courses || []) {
      if (!c.isPassed && c.grade === null) continue;
      const termId = c.termId || '';
      const key = `${c.code || c.name}|${termId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      passedCourses.push({
        id: c.code ? `${c.code}_${termId || 'past'}` : `${c.name}_${termId || 'past'}`,
        code: c.code || '',
        name: normalizeCourseName(c.name || ''),
        units: c.takenUnits || c.units || 0,
        type: c.type || cat.title || '',
        termId,
        grade: c.grade !== null && c.grade !== undefined ? String(c.grade) : (c.status || 'قبول'),
        status: c.isPassed ? 'قبول' : (c.status || ''),
        regStatus: c.isPassed ? 'passed' : 'registered',
        isLive: true,
        onSchedule: false,
      });
    }
  }

  return { curriculumReport: report, passedCourses };
}

/**
 * تبدیل ردیف‌های جدول گزارش به دروس سامانه
 */
export function tableToCourses(tables, termId) {
  const courses = [];
  for (const t of tables || []) {
    const used = [];
    const take = (pats) => {
      const i = columnIndex(t.headers, pats, { exclude: used });
      if (i >= 0) used.push(i);
      return i;
    };

    const cCode = take(['كد درس', 'کد درس', 'شماره درس', 'کد']);
    const cName = take(['نام درس', 'عنوان درس', 'عنوان', 'درس']);
    if (cName < 0 && cCode < 0) continue;

    const cExamDate = take(['تاريخ امتحان', 'تاریخ امتحان', 'روز امتحان', 'امتحان']);
    const cExamTime = take(['ساعت امتحان']);
    const cDay = take(['روز', 'يوم', 'روز تشکیل']);
    const cTime = take(['ساعت', 'ساعت تشکیل']);
    const cHall = take(['مکان', 'مكان', 'سالن', 'نشانی', 'آدرس', 'محل تشکیل']);
    const cProf = take(['استاد', 'مدرس', 'استاد مسئول']);
    const cGroup = take(['گروه', 'گروہ']);
    const cUnits = take(['واحدي', 'واحدی', 'واحد', 'تعداد واحد']);
    const cGrade = take(['نمره نهايي', 'نمره نهایی', 'نمره']);
    const cStatus = take(['وضعيت', 'وضعیت', 'وضع', 'وضعیت درس']);

    for (const row of t.rows) {
      const name = String(row[cName] || '').trim();
      const code = String(row[cCode] || '').replace(/[^\d]/g, '');
      if (!name && !code) continue;
      if (name && !/[\u0600-\u06FF]/.test(name) && name.length < 3) continue;

      const days = cDay >= 0 ? [normalizeDayName(row[cDay])].filter(Boolean) : [];
      const realDays = days.filter((d) => d && d !== 'ـ' && /[\u0600-\u06FF]/.test(d));
      const timeRaw = cTime >= 0 ? String(row[cTime] || '') : '';
      const grade = cGrade >= 0 ? String(row[cGrade] || '').trim() : '';

      courses.push({
        id: code ? `${code}_${termId}` : `${name}_${termId}`,
        code: code || '',
        name: normalizeCourseName(name || code),
        group: cGroup >= 0 ? String(row[cGroup] || '').trim() : '',
        units: cUnits >= 0 ? toNum(String(row[cUnits] || '')) || 0 : 0,
        professor: cProf >= 0 ? String(row[cProf] || '').trim() || 'ـ' : 'ـ',
        days: realDays,
        daySlots: realDays.map((day) => ({ day, time: normalizeTimeRange(timeRaw) })),
        time: normalizeTimeRange(timeRaw) || 'ـ',
        hall: cHall >= 0 ? String(row[cHall] || '').trim() || 'ـ' : 'ـ',
        grade: grade || 'ـ',
        examDate: cExamDate >= 0 ? String(row[cExamDate] || '').trim() || 'ـ' : 'ـ',
        examTime: cExamTime >= 0 ? String(row[cExamTime] || '').trim() || 'ـ' : 'ـ',
        termId,
        isLive: true,
        onSchedule: realDays.length > 0,
        regStatus: normalizeRegStatus(cStatus >= 0 ? row[cStatus] : '', {
          onSchedule: realDays.length > 0,
          hasGrade: Boolean(grade && grade !== 'ـ'),
        }),
      });
    }
  }
  return courses;
}

/**
 * تبدیل جدول گزارش ۴۲۸ به امتحانات پایان ترم
 */
export function tableToExams(tables, termId) {
  const exams = [];
  for (const t of tables || []) {
    const used = [];
    const take = (pats) => {
      const i = columnIndex(t.headers, pats, { exclude: used });
      if (i >= 0) used.push(i);
      return i;
    };
    const cName = take(['نام درس', 'عنوان درس', 'درس']);
    const cDate = take(['تاريخ', 'تاریخ', 'روز', 'تاریخ امتحان', 'روز امتحان']);
    const cTime = take(['ساعت', 'ساعت امتحان']);
    const cHall = take(['مکان', 'مكان', 'سالن', 'نشانی', 'صندلی', 'شماره صندلی']);
    const cProf = take(['استاد', 'مدرس']);
    const cCode = take(['كد درس', 'کد درس', 'شماره درس']);
    if (cName < 0 || cDate < 0) continue;

    for (const row of t.rows) {
      const name = String(row[cName] || '').trim();
      const date = String(row[cDate] || '').trim();
      if (!name || !date || date === 'ـ' || !/\d{3,}/.test(date)) continue;
      exams.push({
        id: `${name}_${date}_${row[cTime] || ''}`,
        code: cCode >= 0 ? String(row[cCode] || '').replace(/[^\d]/g, '') : '',
        name: normalizeCourseName(name),
        date,
        time: cTime >= 0 ? normalizeTimeRange(String(row[cTime] || '')) : 'ـ',
        hall: cHall >= 0 ? String(row[cHall] || '').trim() || 'ـ' : 'ـ',
        professor: cProf >= 0 ? String(row[cProf] || '').trim() || 'ـ' : 'ـ',
        termId,
        isLive: true,
      });
    }
  }
  return exams;
}

export function readIustDebug() {
  try {
    return JSON.parse(localStorage.getItem(DEBUG_KEY) || '[]');
  } catch {
    return [];
  }
}

export function clearIustDebug() {
  try {
    localStorage.removeItem(DEBUG_KEY);
  } catch {}
}
