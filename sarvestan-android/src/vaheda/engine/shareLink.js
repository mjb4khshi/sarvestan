/**
 * اشتراک‌گذاری برنامه «واحدا» از طریق لینک تعاملی (برای دوست) و تصویر گرافیکی جدول هفتگی و امتحانات
 * ۱۰۰٪ سمت کاربر و بدون نیاز به سرور
 */
import { DAY_KEYS, DAY_LABELS_FA, minutesToTime, makeSectionId } from './offeringsSchema.js';

function utf8ToBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  const b64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUtf8(b64url) {
  let b64 = String(b64url || '').replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  if (typeof atob === 'function') {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(b64, 'base64').toString('utf8');
}

/**
 * فشرده‌سازی سناریوی انتخاب واحد به توکن قابل ارسال در لینک
 */
export function encodeVahedaSharePayload({ title = 'برنامه پیشنهادی', sender = '', termId = '', sections = [] }) {
  const compact = {
    v: 1,
    t: String(title || '').slice(0, 48),
    f: String(sender || '').slice(0, 40),
    tm: String(termId || ''),
    s: (sections || []).map((sec) => ({
      c: sec.code,
      g: sec.group,
      n: sec.name,
      u: sec.units,
      p: sec.professor || '',
      sl: (sec.slots || []).map((sl) => [
        DAY_KEYS.indexOf(sl.day),
        sl.startMin,
        sl.endMin,
        sl.parity === 'even' ? 2 : sl.parity === 'odd' ? 1 : 0,
        sl.room || '',
      ]),
      ex: sec.exam?.date
        ? [sec.exam.date, sec.exam.startMin ?? -1, sec.exam.endMin ?? -1]
        : null,
    })),
  };
  return utf8ToBase64Url(JSON.stringify(compact));
}

/**
 * بازگشایی توکن لینک اشتراک‌گذاری دوست به لیست استاندارد OfferedSection
 */
export function decodeVahedaSharePayload(token) {
  if (!token) return null;
  try {
    const jsonStr = base64UrlToUtf8(token.trim());
    const parsed = JSON.parse(jsonStr);
    if (!parsed || !Array.isArray(parsed.s)) return null;

    const sections = parsed.s.map((item) => {
      const code = String(item.c || '');
      const group = String(item.g || '01');
      const id = makeSectionId(code, group);
      const slots = (item.sl || [])
        .map((arr) => {
          const day = DAY_KEYS[arr[0]];
          if (!day) return null;
          return {
            day,
            startMin: Number(arr[1]),
            endMin: Number(arr[2]),
            parity: arr[3] === 2 ? 'even' : arr[3] === 1 ? 'odd' : 'all',
            sessionType: 'theory',
            room: arr[4] || '',
          };
        })
        .filter(Boolean);

      const exam =
        Array.isArray(item.ex) && item.ex[0]
          ? {
              date: item.ex[0],
              startMin: item.ex[1] >= 0 ? item.ex[1] : null,
              endMin: item.ex[2] >= 0 ? item.ex[2] : null,
              room: '',
              raw: item.ex[0],
            }
          : null;

      return {
        id,
        code,
        group,
        codeGroup: `${code}_${group}`,
        name: item.n || 'درس',
        units: Number(item.u) || 0,
        practicalUnits: 0,
        capacity: 0,
        enrolled: 0,
        remaining: 1,
        waitlist: 0,
        gender: 'مختلط',
        professor: item.p || 'نامشخص',
        facultyName: 'اشتراک‌گذاری دوست',
        deptName: '',
        bucket: 'specialized',
        slots,
        scheduleRaw: '',
        exam,
        examRaw: exam?.date || '',
        restrictions: { raw: '', allowedFaculties: [], allowedDegrees: [], hasExplicitFacultyLimit: false, hasExplicitDegreeLimit: false },
        entryRestriction: '',
        coReqOrConflictRaw: '',
        offeringType: 'عادی',
        deliveryMode: 'حضوری',
        notes: '',
        source: 'friend_share',
      };
    });

    return {
      title: parsed.t || 'برنامه پیشنهادی دوست',
      sender: parsed.f || '',
      termId: parsed.tm || '',
      sections,
    };
  } catch (err) {
    console.warn('[Vaheda] Failed to decode share link:', err);
    return null;
  }
}

export function buildVahedaShareUrl(payload) {
  const token = encodeVahedaSharePayload(payload);
  const baseWeb =
    typeof window !== 'undefined' && /^https?:/.test(window.location.origin)
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://mjb4khshi.github.io/sarvestan/';
  return {
    token,
    webUrl: `${baseWeb}?vahedaShare=${token}`,
    deepLinkUrl: `sarvestan://vaheda-share?data=${token}`,
  };
}

export function extractVahedaShareTokenFromUrl(urlStr) {
  if (!urlStr) return null;
  try {
    const str = String(urlStr);
    const m = str.match(/[?&#](?:vahedaShare|data)=([A-Za-z0-9_-]+)/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

const POSTER_COLORS = ['#0ea5e9', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899', '#14b8a6', '#f97316', '#6366f1'];

/**
 * خروجی تصویر گرافیکی PNG از جدول هفتگی و برنامه امتحانات پیشنهادی «واحدا»
 */
export async function exportVahedaScheduleImage({
  title = 'برنامه پیشنهادی واحدا',
  sections = [],
  totalUnits = 0,
}) {
  if (typeof document === 'undefined') return null;

  const W = 1280;
  const headerH = 110;
  const gridTop = headerH + 20;
  const gridH = 560;
  const examsTop = gridTop + gridH + 34;
  const examsWithDate = sections
    .filter((s) => s.exam?.date)
    .sort((a, b) => String(a.exam.date).localeCompare(String(b.exam.date)));
  const examRowsH = Math.max(80, Math.ceil(examsWithDate.length / 2) * 52 + 44);
  const H = examsTop + examRowsH + 56;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // پس‌زمینه تیره مدرن
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#090d16');
  bgGrad.addColorStop(1, '#111827');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';

  // سربرگ
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px Vazirmatn, Tahoma, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`واحدا • ${title}`, W - 44, 52);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '17px Vazirmatn, Tahoma, sans-serif';
  ctx.fillText(`مجموع: ${totalUnits} واحد  •  ${sections.length} درس  •  ساخته‌شده با دستیار انتخاب واحد سروستان`, W - 44, 88);

  // جدول هفتگی (ساعت ۷:۳۰ تا ۲۰:۰۰)
  const padX = 44;
  const timeColW = 78;
  const colW = (W - padX * 2 - timeColW) / DAY_KEYS.length;
  const startMinDay = 7 * 60 + 30;
  const endMinDay = 20 * 60;
  const totalDayMins = endMinDay - startMinDay;
  const headRowH = 42;
  const bodyH = gridH - headRowH;

  // کادر جدول
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  ctx.strokeStyle = 'rgba(148,163,184,0.22)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(padX, gridTop, W - padX * 2, gridH, 18);
  ctx.fill();
  ctx.stroke();

  // عنوان روزها (از راست به چپ)
  ctx.font = 'bold 16px Vazirmatn, Tahoma, sans-serif';
  ctx.textAlign = 'center';
  DAY_KEYS.forEach((dayKey, idx) => {
    const x = W - padX - timeColW - (idx + 1) * colW;
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(DAY_LABELS_FA[dayKey], x + colW / 2, gridTop + headRowH / 2);
    ctx.strokeStyle = 'rgba(148,163,184,0.12)';
    ctx.beginPath();
    ctx.moveTo(x, gridTop);
    ctx.lineTo(x, gridTop + gridH);
    ctx.stroke();
  });

  // خطوط ساعت
  ctx.font = '13px monospace';
  ctx.textAlign = 'center';
  for (let hr = 8; hr <= 20; hr += 2) {
    const y = gridTop + headRowH + ((hr * 60 - startMinDay) / totalDayMins) * bodyH;
    ctx.strokeStyle = 'rgba(148,163,184,0.12)';
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(W - padX, y);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`${String(hr).padStart(2, '0')}:00`, W - padX - timeColW / 2, y);
  }

  // رسم کارت‌های کلاس
  sections.forEach((sec, sIdx) => {
    const color = POSTER_COLORS[sIdx % POSTER_COLORS.length];
    (sec.slots || []).forEach((sl) => {
      const dIdx = DAY_KEYS.indexOf(sl.day);
      if (dIdx < 0) return;
      const x = W - padX - timeColW - (dIdx + 1) * colW + 5;
      const y = gridTop + headRowH + ((Math.max(startMinDay, sl.startMin) - startMinDay) / totalDayMins) * bodyH + 2;
      const h = Math.max(36, ((Math.min(endMinDay, sl.endMin) - Math.max(startMinDay, sl.startMin)) / totalDayMins) * bodyH - 4);
      const w = colW - 10;

      ctx.fillStyle = `${color}2b`;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px Vazirmatn, Tahoma, sans-serif';
      ctx.textAlign = 'right';
      const titleTrim = sec.name.length > 20 ? `${sec.name.slice(0, 19)}…` : sec.name;
      ctx.fillText(titleTrim, x + w - 8, y + 15);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '11px Vazirmatn, Tahoma, sans-serif';
      ctx.fillText(`${minutesToTime(sl.startMin)}-${minutesToTime(sl.endMin)} | گ${sec.group}`, x + w - 8, y + 32);
    });
  });

  // بخش برنامه امتحانات
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 19px Vazirmatn, Tahoma, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('برنامه امتحانات پایان‌ترم', W - padX, examsTop + 12);

  if (examsWithDate.length === 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '15px Vazirmatn, Tahoma, sans-serif';
    ctx.fillText('تاریخ امتحانی ثبت نشده است.', W - padX, examsTop + 52);
  } else {
    const itemW = (W - padX * 2 - 20) / 2;
    examsWithDate.forEach((sec, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = col === 0 ? W - padX - itemW : padX;
      const y = examsTop + 36 + row * 52;
      const color = POSTER_COLORS[idx % POSTER_COLORS.length];

      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.strokeStyle = 'rgba(148,163,184,0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x, y, itemW, 42, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.fillRect(x + itemW - 5, y + 6, 4, 30);

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 14px Vazirmatn, Tahoma, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`${sec.name} (${sec.codeGroup})`, x + itemW - 14, y + 21);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '13px monospace';
      ctx.textAlign = 'left';
      const timePart = sec.exam.startMin !== null ? ` • ${minutesToTime(sec.exam.startMin)}` : '';
      ctx.fillText(`${sec.exam.date}${timePart}`, x + 12, y + 21);
    });
  }

  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) return resolve(null);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vaheda_${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      resolve(blob);
    }, 'image/png');
  });
}
