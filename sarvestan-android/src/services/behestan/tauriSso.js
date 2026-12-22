/**
 * ورود مرکزی SSO بومی روی دسکتاپ ویندوز (Tauri v2)
 * از tauri-plugin-http (Rust reqwest) با مدیریت کوکی و ریدایرکت مستقیم استفاده می‌کند
 * و نیاز به هیچ سرور محلی (/__sarvestan/sso-login) ندارد.
 */

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function createHttpSession() {
  // نگهداری کوکی‌ها بر اساس دامنه
  const jars = new Map();

  function cookieHeaderFor(urlStr) {
    try {
      const host = new URL(urlStr).hostname.toLowerCase();
      const map = jars.get(host);
      if (!map || !map.size) return '';
      return [...map.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    } catch {
      return '';
    }
  }

  function storeCookies(urlStr, headers) {
    try {
      const host = new URL(urlStr).hostname.toLowerCase();
      if (!jars.has(host)) jars.set(host, new Map());
      const map = jars.get(host);
      const rawList =
        typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];
      if (!rawList.length) {
        headers.forEach((val, key) => {
          if (key.toLowerCase() === 'set-cookie') rawList.push(val);
        });
      }
      for (const raw of rawList) {
        const entries = String(raw).split(/,(?=\s*[A-Za-z0-9_.-]+=)/);
        for (const entry of entries) {
          const parts = entry.split(';').map((x) => x.trim()).filter(Boolean);
          if (!parts.length) continue;
          const eq = parts[0].indexOf('=');
          if (eq <= 0) continue;
          const key = parts[0].slice(0, eq).trim();
          const val = parts[0].slice(eq + 1).trim();
          const expired = parts.slice(1).some((attr) => {
            if (/^max-age\s*=\s*0\b/i.test(attr)) return true;
            const em = attr.match(/^expires\s*=\s*(.+)$/i);
            if (em) {
              const ts = Date.parse(em[1]);
              if (!Number.isNaN(ts) && ts <= Date.now()) return true;
            }
            return false;
          });
          if (expired) map.delete(key);
          else map.set(key, val);
        }
      }
    } catch {}
  }

  function cleanBehestanCookies(urlStr, sid) {
    const raw = cookieHeaderFor(urlStr);
    const out = new Map();
    for (const part of String(raw || '').split(';')) {
      const s = part.trim();
      const eq = s.indexOf('=');
      if (eq <= 0) continue;
      const k = s.slice(0, eq).trim();
      const v = s.slice(eq + 1).trim();
      if (
        /sso/i.test(k) ||
        k.startsWith('KC_') ||
        k.startsWith('KEYCLOAK_') ||
        k.startsWith('.AspNetCore') ||
        k.startsWith('idsrv') ||
        k.startsWith('SignInMessage') ||
        k.startsWith('__RequestVerification') ||
        k === 'AUTH_SESSION_ID' ||
        k === 'JSESSIONID' ||
        k === 'OAuth_Token_Request_State'
      ) {
        continue;
      }
      out.set(k, v);
    }
    if (sid && !out.has('ASP.NET_SessionId')) {
      out.set('ASP.NET_SessionId', String(sid));
    }
    return [...out.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  function cookieStringFor(urlStr) {
    return cookieHeaderFor(urlStr);
  }

  async function req(urlStr, opts = {}) {
    const { fetch: tFetch } = await import('@tauri-apps/plugin-http');
    let curUrl = urlStr;
    let method = (opts.method || 'GET').toUpperCase();
    let body = opts.body;
    let contentType = opts.contentType;
    let referer = opts.referer;

    for (let hop = 0; hop < 15; hop++) {
      const headers = {
        'User-Agent': UA,
        Accept: opts.accept || 'text/html,application/json,*/*',
      };
      const ck = cookieHeaderFor(curUrl);
      if (ck) headers.Cookie = ck;
      if (referer) headers.Referer = referer;
      if (method === 'POST') {
        headers['Content-Type'] = contentType || 'application/x-www-form-urlencoded';
        try {
          headers.Origin = new URL(curUrl).origin;
        } catch {}
      }

      // tauri-plugin-http از maxRedirections: 0 برای غیرفعال‌کردن ریدایرکت استفاده می‌کند (redirect:'manual' نادیده گرفته می‌شود!)
      const res = await tFetch(curUrl, {
        method,
        headers,
        body: method === 'POST' ? body : undefined,
        maxRedirections: 0,
        connectTimeout: 18000,
      });

      storeCookies(curUrl, res.headers);

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (loc) {
          const nextUrl = new URL(loc, curUrl).toString();
          if (opts.stopOnParam) {
            try {
              const paramVal = new URL(nextUrl).searchParams.get(opts.stopOnParam);
              if (paramVal) {
                return { status: res.status, url: nextUrl, body: '', headers: res.headers };
              }
            } catch {}
          }
          referer = curUrl;
          curUrl = nextUrl;
          if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === 'POST')) {
            method = 'GET';
            body = undefined;
          }
          continue;
        }
      }

      const text = await res.text();
      return { status: res.status, url: res.url || curUrl, body: text, headers: res.headers };
    }

    throw new Error('تعداد ریدایرکت‌های سامانه ورود بیش از حد مجاز شد');
  }

  return { req, cookieStringFor, cleanBehestanCookies };
}

/**
 * فعال‌سازی نشست کاری بهستان (frm/sys/sys.svc/ act=nav fid=11130)
 * دقیقاً هم‌رفتار با SsoLoginPlugin.java روی اندروید — دریافت شماره دانشجویی، userId و تیکت تازه
 */
async function activateBehestanSession(session, { origin, sid, ticket, fallbackStudentId }) {
  let currentTicket = typeof ticket === 'string' ? ticket : JSON.stringify(ticket);
  let studentId = fallbackStudentId || undefined;
  let userId = undefined;
  try {
    const navRes = await session.req(`${origin}/frm/sys/sys.svc/`, {
      method: 'POST',
      body: JSON.stringify({
        r: { fid: '11130', ft: '0', subfrm: '' },
        act: 'nav',
        rp: {
          sp: JSON.stringify({ BrnNo: '0', BrnLimit: '0', UsrType: '0', TrmType: '2' }),
          loc: 'fa',
          ut: '0',
          b: '0',
          sid: String(sid),
        },
        t: currentTicket,
      }),
      contentType: 'application/json',
      accept: 'application/json',
      referer: `${origin}/browser/fa/`,
    });
    const navJson = JSON.parse(navRes.body);
    if (navJson?.t) currentTicket = navJson.t;
    if (navJson?.outpar?.std) studentId = String(navJson.outpar.std);
    if (navJson?.outpar?.u) userId = String(navJson.outpar.u);
  } catch {}
  return { ticket: currentTicket, studentId, userId };
}

function parseHiddenInputs(html) {
  const out = {};
  for (const tag of String(html || '').match(/<input\b[^>]*>/gi) || []) {
    const type = (tag.match(/\btype=["']([^"']*)["']/i) || [])[1] || '';
    if (type.toLowerCase() !== 'hidden') continue;
    const name = (tag.match(/\bname=["']([^"']+)["']/i) || [])[1];
    const value = (tag.match(/\bvalue=["']([^"']*)["']/i) || [])[1] || '';
    if (name) out[name] = value.replace(/&amp;/g, '&');
  }
  return out;
}

function parseAccountsXml(data) {
  const grd = data?.rset?.grd;
  if (!Array.isArray(grd) || !grd.length) return null;
  const xml = grd[0]?.xml || '';
  const rows = [];
  for (const m of xml.matchAll(/<row\b([^>]+)\/?>/gi)) {
    const attrs = m[1];
    const g = (k) => (attrs.match(new RegExp(`\\b${k}="([^"]*)"`, 'i')) || [])[1] || '';
    const un = g('F1') || g('un') || g('C1');
    const title = g('F2') || g('C2') || g('name') || un;
    const ut = g('F3') || g('ut') || '1';
    if (un) rows.push({ UserNo: un, UserType: ut, DegreeName: title, userNo: un, userType: ut, label: title });
  }
  return rows.length > 1 ? rows : null;
}

async function finishOauth2Verify(session, { origin, verifyPath, code, rsc, options }) {
  try {
    await session.req(`${origin}/frm/loginapi/loginapi.svc/`, {
      method: 'POST',
      body: JSON.stringify({ r: {}, rp: {}, act: '00' }),
      contentType: 'application/json',
      accept: 'application/json',
      referer: `${origin}/browser/fa/`,
    });
  } catch {}

  const rObj = {
    code,
    ticket: '',
    l: '',
    p: '',
    d: '0',
    c: '',
    rsc: String(rsc || '112'),
  };
  if (options?.selectedUserNo) {
    rObj.un = String(options.selectedUserNo);
    rObj.ut = String(options.selectedUserType || '1');
  }

  const verify = await session.req(`${origin}${verifyPath || '/frmc/Authentication/oauth2/'}`, {
    method: 'POST',
    body: JSON.stringify({ act: '09', r: rObj, rp: {} }),
    contentType: 'application/json',
    accept: 'application/json',
    referer: `${origin}/`,
  });

  let data = null;
  try {
    data = JSON.parse(verify.body);
  } catch {
    return { ok: false, error: 'پاسخ سامانه احراز هویت بهستان نامعتبر بود' };
  }

  const accounts = parseAccountsXml(data);
  if (accounts && !options?.selectedUserNo) {
    return {
      ok: false,
      code: 'needs-account-selection',
      accounts,
      error: 'لطفاً حساب تحصیلی مورد نظر را انتخاب کنید',
    };
  }

  const sid = data?.oaut?.rp?.sid || data?.rp?.sid || '';
  const ticket = data?.t || '';
  if (!sid || !ticket) {
    const serverMsg = data?.msg || data?.err || data?.oaut?.msg || '';
    return {
      ok: false,
      error: serverMsg || 'دریافت نشست از بهستان ناموفق بود — لطفاً از ورود مستقیم با کپچا استفاده کنید.',
    };
  }

  const activated = await activateBehestanSession(session, {
    origin,
    sid,
    ticket,
    fallbackStudentId: data?.oaut?.rp?.un || options?.selectedUserNo || options?.username,
  });

  return {
    ok: true,
    sid: String(sid),
    ticket: activated.ticket,
    studentId: activated.studentId,
    userId: activated.userId,
    cookies: session.cleanBehestanCookies(origin, sid) || undefined,
    university: options?.uniId || 'kntu',
  };
}

export async function loginTauriSso(username, password, options = {}) {
  const uniId = options?.uniId || 'kntu';
  if (!username || !password) {
    return { ok: false, error: 'نام کاربری و رمز عبور الزامی است' };
  }

  const session = createHttpSession();

  try {
    // ── ۱. دانشگاه صنعتی خواجه نصیر (Keycloak SSO) ──
    if (uniId === 'kntu') {
      const origin = 'https://behestan.kntu.ac.ir';
      const state = 'st' + Date.now();
      const authUrl =
        'https://sso.kntu.ac.ir/realms/kntu/protocol/openid-connect/auth' +
        `?client_id=${encodeURIComponent('behestan.kntu.ac.ir')}` +
        `&redirect_uri=${encodeURIComponent('https://behestan.kntu.ac.ir/index.html')}` +
        `&response_type=code&scope=${encodeURIComponent('openid profile')}&state=${state}`;

      const page = await session.req(authUrl);
      const action = page.body.match(/action="([^"]+)"/i)?.[1]?.replace(/&amp;/g, '&');
      if (!action) {
        return { ok: false, error: 'فرم ورود مرکزی خواجه نصیر بارگذاری نشد — در صورت روشن بودن VPN آن را خاموش کنید.' };
      }

      const hidden = parseHiddenInputs(page.body);
      const formParams = new URLSearchParams({
        username: String(username).trim(),
        password: String(password),
        credentialId: '',
      });
      for (const [k, v] of Object.entries(hidden)) {
        if (k !== 'username' && k !== 'password') formParams.set(k, v);
      }
      if (!formParams.has('login')) formParams.set('login', 'Sign In');

      const actionUrl = new URL(action, page.url).toString();
      const loginRes = await session.req(actionUrl, {
        method: 'POST',
        body: formParams.toString(),
        contentType: 'application/x-www-form-urlencoded',
        referer: page.url,
        stopOnParam: 'code',
      });

      let code = null;
      try {
        code = new URL(loginRes.url).searchParams.get('code');
      } catch {}
      if (!code) {
        const m = loginRes.body.match(/[?&]code=([^&"'\s]+)/);
        if (m) code = decodeURIComponent(m[1]);
      }
      if (!code) {
        const err =
          loginRes.body.match(/kc-feedback-text[^>]*>\s*([^<]+)/i)?.[1]?.trim() ||
          (loginRes.body.includes('Invalid') ? 'نام کاربری یا رمز عبور اشتباه است' : '');
        return { ok: false, error: err || 'ورود مرکزی خواجه نصیر ناموفق بود' };
      }

      try { await session.req(loginRes.url); } catch {}
      return await finishOauth2Verify(session, {
        origin,
        verifyPath: '/frmc/Authentication/oauth2/',
        code,
        rsc: '112',
        options: { ...options, uniId: 'kntu', username },
      });
    }

    // ── ۲. دانشگاه تهران (IdentityServer4 SSO) ──
    if (uniId === 'ut') {
      const origin = 'https://ems2.ut.ac.ir';
      const authUrl =
        'https://sso1.ut.ac.ir/ApiContainer.SSO.RCL1/connect/authorize' +
        `?client_id=${encodeURIComponent('golestanSSO-xRwHTGSHGtjmLJbqr2k9GDSOoai-TCc.apigateway.ut.ac.ir')}` +
        `&redirect_uri=${encodeURIComponent('https://ems2.ut.ac.ir/index.html')}` +
        `&response_type=code&scope=openid&state=${Date.now()}`;

      const page1 = await session.req(authUrl);
      const tokenMatch =
        page1.body.match(/name=["']__RequestVerificationToken["']\s+type=["']hidden["']\s+value=["']([^"']+)["']/i) ||
        page1.body.match(/value=["']([^"']+)["']\s+name=["']__RequestVerificationToken["']/i);
      const token = tokenMatch ? tokenMatch[1] : '';
      const retM = page1.url.match(/[?&]ReturnUrl=([^&]+)/i);
      const returnUrl = retM ? decodeURIComponent(retM[1]) : '';
      if (!token) {
        return { ok: false, error: 'فرم ورود مرکزی دانشگاه تهران بارگذاری نشد.' };
      }

      const postParams = new URLSearchParams({
        ReturnUrl: returnUrl,
        captcha: '',
        Username: String(username).trim(),
        Password: String(password),
        RememberLogin: 'true',
        button: 'login',
        __RequestVerificationToken: token,
      });

      const loginRes = await session.req('https://sso1.ut.ac.ir/ApiContainer.SSO.RCL1/Account/login', {
        method: 'POST',
        body: postParams.toString(),
        contentType: 'application/x-www-form-urlencoded',
        referer: page1.url,
        stopOnParam: 'code',
      });

      let code = null;
      try { code = new URL(loginRes.url).searchParams.get('code'); } catch {}
      if (!code) {
        const m = loginRes.body.match(/[?&]code=([^&"'\s]+)/);
        if (m) code = decodeURIComponent(m[1]);
      }
      if (!code) {
        return { ok: false, error: 'نام کاربری یا رمز عبور دانشگاه تهران پذیرفته نشد — می‌توانید از روش ورود با کپچا استفاده کنید.' };
      }

      return await finishOauth2Verify(session, {
        origin,
        verifyPath: '/frmc/Authentication/oauth2/',
        code,
        rsc: '120',
        options: { ...options, uniId: 'ut', username },
      });
    }

    // ── ۳. دانشگاه صنعتی امیرکبیر و دانشگاه صنعتی اصفهان (CAS SSO) ──
    if (uniId === 'aut' || uniId === 'iut') {
      const casCfg =
        uniId === 'iut'
          ? {
              origin: 'https://behestan.iut.ac.ir',
              casBase: 'https://webauth.iut.ac.ir',
              rsc: '102',
              label: 'صنعتی اصفهان',
            }
          : {
              origin: 'https://portal.aut.ac.ir',
              casBase: 'https://accounts.aut.ac.ir',
              rsc: '101',
              label: 'امیرکبیر',
            };
      const origin = casCfg.origin;
      const serviceUrl = `${origin}/index.html?sso=${casCfg.rsc}`;
      const entryUrl = `${casCfg.casBase}/cas/login?service=${encodeURIComponent(serviceUrl)}`;
      const page1 = await session.req(entryUrl, {
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      });

      const execMatch =
        page1.body.match(/name=["']execution["']\s+value=["']([^"']+)["']/i) ||
        page1.body.match(/value=["']([^"']+)["']\s+name=["']execution["']/i);
      const execution = execMatch ? execMatch[1] : '';
      if (!execution) {
        return { ok: false, error: `فرم ورود احراز هویت مرکزی ${casCfg.label} بارگذاری نشد (توکن امنیتی یافت نشد).` };
      }

      const postParams = new URLSearchParams({
        username: String(username).trim(),
        password: String(password),
        execution,
        _eventId: 'submit',
        geolocation: '',
      });

      const formActionMatch = page1.body.match(/<form[^>]+action=["']([^"']+)["']/i);
      const rawAction = formActionMatch ? formActionMatch[1].replace(/&amp;/g, '&').trim() : '';
      const postUrl = rawAction
        ? new URL(rawAction, page1.url).toString()
        : `${casCfg.casBase}/cas/login`;

      const loginRes = await session.req(postUrl, {
        method: 'POST',
        body: postParams.toString(),
        contentType: 'application/x-www-form-urlencoded',
        referer: page1.url,
        stopOnParam: 'ticket',
      });

      let casTicket = null;
      try {
        casTicket = new URL(loginRes.url).searchParams.get('ticket');
      } catch {}
      if (!casTicket) {
        const tm = loginRes.body.match(/[?&]ticket=([^&"'\s]+)/);
        if (tm) casTicket = decodeURIComponent(tm[1]);
      }
      if (!casTicket) {
        const alerts = [...loginRes.body.matchAll(/class=["'][^"']*alert[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi)]
          .map((m) => m[1].replace(/<[^>]+>/g, '').trim())
          .filter((s) => s && !/portal|behestan/i.test(s));
        return {
          ok: false,
          error: alerts[0] || `نام کاربری یا رمز عبور ${casCfg.label} اشتباه است.`,
          code: 'bad-credentials',
        };
      }

      try {
        await session.req(`${origin}/frm/loginapi/loginapi.svc/`, {
          method: 'POST',
          body: JSON.stringify({ r: {}, rp: {}, act: '00' }),
          contentType: 'application/json',
          accept: 'application/json',
          referer: `${origin}/browser/fa/`,
        });
      } catch {}

      const verify = await session.req(`${origin}/frmc/Authentication/CAS/`, {
        method: 'POST',
        body: JSON.stringify({
          act: '09',
          r: {
            code: '',
            ticket: casTicket,
            l: '',
            p: '',
            d: '0',
            c: '',
            rsc: casCfg.rsc,
            ...(options?.selectedUserNo
              ? { un: String(options.selectedUserNo), ut: String(options.selectedUserType || '1') }
              : {}),
          },
          rp: {},
        }),
        contentType: 'application/json',
        accept: 'application/json',
        referer: `${origin}/browser/fa/?sso=${casCfg.rsc}&ticket=${encodeURIComponent(casTicket)}`,
      });

      let data = null;
      try {
        data = JSON.parse(verify.body);
      } catch {
        return { ok: false, error: `پاسخ احراز هویت بهستان ${casCfg.label} نامعتبر بود.` };
      }

      const accounts = parseAccountsXml(data);
      if (accounts && !options?.selectedUserNo) {
        return {
          ok: false,
          code: 'needs-account-selection',
          accounts,
          error: 'لطفاً حساب تحصیلی مورد نظر را انتخاب کنید',
        };
      }

      const sid = data?.oaut?.rp?.sid || data?.rp?.sid || '';
      const behestanTicket = data?.t || '';
      if (!sid || !behestanTicket) {
        const errs = data?.msg?.errors;
        return {
          ok: false,
          error: (Array.isArray(errs) && errs.join(' - ')) || `نشست از سامانه بهستان ${casCfg.label} دریافت نشد.`,
        };
      }

      const activated = await activateBehestanSession(session, {
        origin,
        sid,
        ticket: behestanTicket,
        fallbackStudentId: data?.oaut?.rp?.un || options?.selectedUserNo || String(username).trim(),
      });

      return {
        ok: true,
        sid: String(sid),
        ticket: activated.ticket,
        studentId: activated.studentId,
        userId: activated.userId,
        cookies: session.cleanBehestanCookies(origin, sid) || undefined,
        university: uniId,
      };
    }

    return {
      ok: false,
      error: 'برای این دانشگاه روی نسخهٔ رومیزی لطفاً از تب «ورود بهستان (کپچا)» استفاده کنید.',
    };
  } catch (err) {
    return {
      ok: false,
      error: `خطا در ارتباط با سامانه ورود مرکزی: ${err?.message || err}`,
    };
  }
}
