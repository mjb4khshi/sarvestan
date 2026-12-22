/**
 * لایهٔ یکپارچهٔ HTTP بومی برای اندروید (CapacitorHttp) و دسکتاپ (Tauri plugin-http)
 * رابط خروجی دقیقاً هم‌شکل CapacitorHttp است ({ request, get, post }) تا تمام سرویس‌های
 * بهستان و گلستان ۱.۰ (علم و صنعت) بدون هیچ تغییری روی ویندوز/مک/لینوکس اجرا شوند.
 */

let cachedTauriFetch = null;

export function isTauriDesktop() {
  try {
    return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);
  } catch {
    return false;
  }
}

async function getTauriFetch() {
  if (cachedTauriFetch) return cachedTauriFetch;
  const mod = await import('@tauri-apps/plugin-http');
  cachedTauriFetch = mod.fetch;
  return cachedTauriFetch;
}

function bytesToBase64(buf) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < buf.length; i += chunk) {
    bin += String.fromCharCode(...buf.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function tauriRequest(opts = {}) {
  const tFetch = await getTauriFetch();
  const method = String(opts.method || 'GET').toUpperCase();
  const headers = {};
  for (const [k, v] of Object.entries(opts.headers || {})) {
    if (v === undefined || v === null) continue;
    // Allow explicit empty Origin (tells tauri-plugin-http to omit Origin), drop empty Cookie/etc.
    if (String(v) === '' && k.toLowerCase() !== 'origin') continue;
    headers[k] = String(v);
  }
  let body;

  if (method !== 'GET' && method !== 'HEAD' && opts.data !== undefined && opts.data !== null) {
    if (typeof opts.data === 'string') {
      body = opts.data;
    } else {
      body = JSON.stringify(opts.data);
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
        headers['Content-Type'] = 'application/json';
      }
    }
  }

  // tauri-plugin-http از maxRedirections: 0 برای غیرفعال‌کردن ریدایرکت استفاده می‌کند (redirect:'manual' نادیده گرفته می‌شود!)
  const res = await tFetch(opts.url, {
    method,
    headers,
    body,
    maxRedirections: opts.disableRedirects ? 0 : 10,
    connectTimeout: opts.connectTimeout || 20000,
  });

  const respHeaders = {};
  const nativeSetCookies =
    typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const fallbackSetCookies = [];
  res.headers.forEach((value, key) => {
    const lk = key.toLowerCase();
    if (lk === 'set-cookie') {
      fallbackSetCookies.push(value);
    } else {
      respHeaders[lk] = value;
    }
  });
  const setCookies = nativeSetCookies.length ? nativeSetCookies : fallbackSetCookies;
  if (setCookies.length) {
    respHeaders['set-cookie'] = setCookies.join(', ');
  }

  let data;
  const rt = String(opts.responseType || '').toLowerCase();
  if (rt === 'blob' || rt === 'base64' || rt === 'arraybuffer') {
    const buf = new Uint8Array(await res.arrayBuffer());
    data = bytesToBase64(buf);
  } else {
    const text = await res.text();
    data = text;
    const ct = respHeaders['content-type'] || '';
    if (ct.includes('application/json') || (text.startsWith('{') && text.endsWith('}'))) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
  }

  return {
    status: res.status,
    headers: respHeaders,
    data,
    url: res.url || opts.url,
  };
}

const tauriHttpAdapter = {
  request: (opts) => tauriRequest(opts),
  get: (opts) => tauriRequest({ ...opts, method: 'GET' }),
  post: (opts) => tauriRequest({ ...opts, method: 'POST' }),
};

/**
 * بازگرداندن کلاینت HTTP بومی فعال:
 * ۱. روی اندروید → CapacitorHttp
 * ۲. روی دسکتاپ Tauri → tauriHttpAdapter
 * ۳. روی مرورگر وب معمولی → null (استفاده از dev proxy)
 */
export function getNativeHttp() {
  try {
    const C = globalThis.Capacitor;
    if (C?.isNativePlatform?.() && C?.Plugins?.CapacitorHttp) {
      return C.Plugins.CapacitorHttp;
    }
  } catch {}

  if (isTauriDesktop()) {
    return tauriHttpAdapter;
  }

  return null;
}
