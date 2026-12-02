/**
 * تصویر اشتراک‌گذاری استوری سروستان — هماهنگ با هویت بصری Sarv Design و ارقام کاملاً فارسی
 */
import { toFaDigits, toPersianCourseName } from '../utils/faDigits.js';
import { formatRoomTag } from '../utils/roomUtils.js';
import { getScheduleMatrix, getViewModel, getToneForCourse } from '../data/viewModel.js';
import { computeTopologicalStages, normName } from './curriculumEngine.js';
import { getUniversityName, getUniversityShortName, getSelectedUniversity } from './behestan/session.js';
import { getCurrentTermSchedule } from './behestan/store.js';
import { isBatModeActive } from './batMode.js';

const DAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه'];

function parseTimeMinutes(str) {
  const s = String(str || '')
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

function hexToRgba(hex, a = 1) {
  let h = String(hex || '').replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return `rgba(0,0,0,${a})`;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}

function darken(hex, amount = 0.35) {
  let h = String(hex || '#0066a4').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const num = parseInt(h, 16);
  let r = (num >> 16) & 255;
  let g = (num >> 8) & 255;
  let b = num & 255;
  r = Math.round(r * (1 - amount));
  g = Math.round(g * (1 - amount));
  b = Math.round(b * (1 - amount));
  return `#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

export function buildPalette(theme) {
  let docStyle = null;
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    try {
      docStyle = window.getComputedStyle(document.documentElement);
    } catch {}
  }
  const getVar = (name, fallback) => {
    if (docStyle) {
      const v = docStyle.getPropertyValue(name)?.trim();
      if (v) return v;
    }
    return fallback;
  };

  const isLight =
    theme?.mode === 'light' ||
    (typeof document !== 'undefined' &&
      document.documentElement?.getAttribute('data-theme')?.includes('light'));

  const primary = theme?.primary || getVar('--theme-color-primary', '#0066a4');
  const base = isLight
    ? (theme?.base && theme.base !== '#ffffff' ? theme.base : '#f4f6f8')
    : (theme?.base || getVar('--theme-color-base', '#0b1220'));
  const surface = isLight ? '#ffffff' : getVar('--theme-color-base-500', '#111827');
  const surface2 = isLight ? '#e2e8f0' : getVar('--theme-color-neutral-dark', '#1f2937');
  const content = isLight ? '#0f172a' : getVar('--theme-color-base-content', '#f8fafc');
  const muted = isLight ? '#64748b' : getVar('--theme-color-neutral', '#94a3b8');

  return {
    primary,
    primaryDark: darken(primary, 0.28),
    base,
    surface,
    surface2,
    content,
    muted,
    success: getVar('--theme-color-success', isLight ? '#16a34a' : '#22c55e'),
    info: getVar('--theme-color-info', isLight ? '#0284c7' : '#38bdf8'),
    warn: getVar('--theme-color-warn', isLight ? '#d97706' : '#fbbf24'),
    danger: getVar('--theme-color-danger', isLight ? '#dc2626' : '#ef4444'),
    accent: getVar('--theme-color-accent', isLight ? '#9333ea' : '#c084fc'),
    secondary: getVar('--theme-color-secondary', isLight ? '#4f46e5' : '#818cf8'),
    isLight,
    white: '#ffffff',
  };
}

function roundRect(ctx, x, y, w, h, r = 0) {
  let tl = 0, tr = 0, br = 0, bl = 0;
  if (typeof r === 'number') {
    tl = tr = br = bl = r;
  } else if (r && typeof r === 'object') {
    tl = Number(r.tl) || 0;
    tr = Number(r.tr) || 0;
    br = Number(r.br) || 0;
    bl = Number(r.bl) || 0;
  }
  const maxR = Math.min(Math.abs(w) / 2, Math.abs(h) / 2);
  tl = Math.max(0, Math.min(tl, maxR));
  tr = Math.max(0, Math.min(tr, maxR));
  br = Math.max(0, Math.min(br, maxR));
  bl = Math.max(0, Math.min(bl, maxR));

  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, [tl, tr, br, bl]);
    ctx.closePath();
    return;
  }

  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  if (tr > 0) ctx.arcTo(x + w, y, x + w, y + tr, tr);
  else ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - br);
  if (br > 0) ctx.arcTo(x + w, y + h, x + w - br, y + h, br);
  else ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + bl, y + h);
  if (bl > 0) ctx.arcTo(x, y + h, x, y + h - bl, bl);
  else ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + tl);
  if (tl > 0) ctx.arcTo(x, y, x + tl, y, tl);
  else ctx.lineTo(x, y);
  ctx.closePath();
}

/**
 * رسم نشان اختصاصی سرو (برگ و سرو کشیده خواجه نصیر)
 */
export function drawSarvLogo(ctx, cx, cy, size, color = '#ffffff') {
  ctx.save();
  ctx.translate(cx, cy);
  const scale = size / 1080;
  ctx.scale(scale, scale);
  ctx.translate(-540, -540);
  const path = new Path2D('M540,167.08 C540,167.08 213.25,912.92 540,912.92 C866.75,912.92 540,167.08 540,167.08 Z');
  ctx.fillStyle = color;
  ctx.fill(path);
  ctx.restore();
}

/**
 * رسم لوگوی اختصاصی شوالیه تاریکی (بیضی طلایی + خفاش بتمن)
 */
export function drawBatmanLogo(ctx, cx, cy, width, height) {
  ctx.save();
  ctx.translate(cx, cy);
  const origW = 122.13;
  const origH = 69.89;
  const scale = Math.min(width / origW, height / origH);
  ctx.scale(scale, scale);
  ctx.translate(-origW / 2, -origH / 2);

  // ۱. بیضی زرین پس‌زمینه
  const p1 = new Path2D('M121.06,35c0,18.71-26.86,33.88-60,33.88S1.06,53.66,1.06,35s26.87-33.89,60-33.89,60,15.17,60,33.89Z');
  ctx.fillStyle = '#f7dd30';
  ctx.fill(p1);

  // ۲. خفاش مشکی مرکزی و لبه پیرامونی
  const p2 = new Path2D('M51.72,24.46c-14.49,5.37-21.86-8-14.49-15.74-11.75,3-30.86,11.49-30.86,25.63,0,12.83,12.49,20.09,21.49,23.22-8.68-10.74,3.25-19.16,13.7-7.41C49.69,35.73,59.28,56.44,61,59.58h0c1.71-3.14,11.31-23.85,19.44-9.42,10.45-11.75,22.38-3.33,13.7,7.41,9-3.13,21.49-10.39,21.49-23.22,0-14.14-19.11-22.63-30.86-25.63,7.37,7.74,0,21.11-14.49,15.74-1.67-2-2.75-6.11-2.75-18.24-1.94,1.26-3.33,5.71-3.45,6a12,12,0,0,0-6.15,0c-.12-.32-1.51-4.77-3.45-6,0,12.13-1.08,16.25-2.75,18.24ZM122.13,35c0,9.76-6.93,18.56-18.12,24.88-11,6.22-26.2,10.06-42.95,10.06S29.13,66.05,18.12,59.83C6.92,53.51,0,44.71,0,35S6.92,16.39,18.12,10.07C29.13,3.85,44.32,0,61.06,0S93,3.85,104,10.07C115.2,16.39,122.13,25.18,122.13,35ZM103,58c10.52-5.94,17-14.09,17-23s-6.51-17.1-17-23c-10.7-6-25.52-9.78-41.91-9.78s-31.2,3.74-41.9,9.78C8.64,17.85,2.13,26,2.13,35S8.64,52,19.16,58c10.7,6.05,25.52,9.79,41.9,9.79S92.27,64,103,58Z');
  ctx.fillStyle = '#000000';
  ctx.fill(p2);

  ctx.restore();
}

/**
 * رسم سیلوئت خفاش برای واترمارک‌ها و برچسب‌های اتمسفریک
 */
export function drawBatSilhouette(ctx, cx, cy, width, color = 'rgba(255, 255, 255, 0.05)', rotation = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  if (rotation) ctx.rotate(rotation);
  const origW = 122.13;
  const origH = 69.89;
  const scale = width / origW;
  ctx.scale(scale, scale);
  ctx.translate(-origW / 2, -origH / 2);

  const batPath = new Path2D('M51.72,24.46c-14.49,5.37-21.86-8-14.49-15.74-11.75,3-30.86,11.49-30.86,25.63,0,12.83,12.49,20.09,21.49,23.22-8.68-10.74,3.25-19.16,13.7-7.41C49.69,35.73,59.28,56.44,61,59.58h0c1.71-3.14,11.31-23.85,19.44-9.42,10.45-11.75,22.38-3.33,13.7,7.41,9-3.13,21.49-10.39,21.49-23.22,0-14.14-19.11-22.63-30.86-25.63,7.37,7.74,0,21.11-14.49,15.74-1.67-2-2.75-6.11-2.75-18.24-1.94,1.26-3.33,5.71-3.45,6a12,12,0,0,0-6.15,0c-.12-.32-1.51-4.77-3.45-6,0,12.13-1.08,16.25-2.75,18.24Z');
  ctx.fillStyle = color;
  ctx.fill(batPath);

  ctx.restore();
}

/**
 * رسم واترمارک‌های اتمسفریک خفاش در پس‌زمینه پوستر
 */
function drawBatWatermarks(ctx, W, H, isLight) {
  const batColor = isLight ? 'rgba(0, 0, 0, 0.04)' : 'rgba(247, 221, 48, 0.045)';
  const batColorAlt = isLight ? 'rgba(0, 0, 0, 0.025)' : 'rgba(255, 255, 255, 0.03)';

  const bats = [
    { x: W * 0.12, y: H * 0.22, size: 75, angle: -0.16, color: batColor },
    { x: W * 0.17, y: H * 0.28, size: 48, angle: -0.22, color: batColorAlt },
    { x: W * 0.23, y: H * 0.18, size: 38, angle: -0.10, color: batColorAlt },
    { x: W * 0.88, y: H * 0.35, size: 85, angle: 0.14, color: batColor },
    { x: W * 0.93, y: H * 0.42, size: 52, angle: 0.20, color: batColorAlt },
    { x: W * 0.50, y: H * 0.56, size: 220, angle: -0.04, color: batColorAlt }, // نماد بزرگ گاتهام در پس‌زمینه میانی
    { x: W * 0.34, y: H * 0.82, size: 68, angle: 0.11, color: batColor },
    { x: W * 0.74, y: H * 0.79, size: 78, angle: -0.13, color: batColor },
  ];

  bats.forEach((b) => {
    drawBatSilhouette(ctx, b.x, b.y, b.size, b.color, b.angle);
  });
}

function wrapText(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

async function ensureFont() {
  try {
    if (typeof document !== 'undefined') {
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }
      if (document.fonts?.load) {
        await Promise.allSettled([
          document.fonts.load('bold 26px Arad'),
          document.fonts.load('bold 18px Arad'),
          document.fonts.load('bold 15px Arad'),
          document.fonts.load('14px Arad'),
          document.fonts.load('13px Arad'),
          document.fonts.load('12px Arad'),
          document.fonts.load('bold 32px Arad'),
        ]);
      }
    }
  } catch {}
}

function newCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function drawHeader(ctx, W, p, title, subtitle) {
  // پس‌زمینه فلت مدرن هماهنگ با اپلیکیشن
  ctx.fillStyle = p.base;
  ctx.fillRect(0, 0, W, ctx.canvas.height);

  // نوار برند سروستان در بالا
  ctx.fillStyle = p.surface;
  roundRect(ctx, 40, 36, W - 80, 116, 24);
  ctx.fill();
  ctx.strokeStyle = p.surface2;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // باکس آیکون اصیل سرو
  ctx.fillStyle = hexToRgba(p.primary, 0.15);
  roundRect(ctx, 58, 54, 80, 80, 20);
  ctx.fill();
  drawSarvLogo(ctx, 98, 94, 48, p.primary);

  // عنوان و توضیحات هدر
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = p.content;
  ctx.font = 'bold 30px Arad, "Arad", sans-serif';
  ctx.fillText(title, W - 76, 88);

  ctx.font = '18px Arad, "Arad", sans-serif';
  ctx.fillStyle = p.muted;
  ctx.fillText(subtitle, W - 76, 124);
}

function drawFooter(ctx, W, H, p) {
  const footerY = H - 64;
  ctx.fillStyle = p.surface;
  roundRect(ctx, 60, footerY - 22, W - 120, 50, 16);
  ctx.fill();
  ctx.strokeStyle = p.surface2;
  ctx.lineWidth = 1;
  ctx.stroke();

  // لینک و برند سروستان
  const brandText = 'ساخته‌شده با سروستان · mjb4khshi.github.io/sarvestan';
  ctx.font = 'bold 16px Arad, "Arad", sans-serif';
  const textW = ctx.measureText(brandText).width;

  drawSarvLogo(ctx, W / 2 + textW / 2 + 20, footerY + 3, 20, p.primary);

  ctx.fillStyle = p.content;
  ctx.textAlign = 'center';
  ctx.fillText(brandText, W / 2, footerY + 9);
  ctx.textAlign = 'right';
}


/**
 * تولید تصویر پوستر افقی برنامه هفتگی به صورت تایم‌لاین پیوسته — طراحی اختصاصی، چشم‌نواز و مدرن
 */
async function renderScheduleTimelineImage({ canvas, ctx, W, H, p, vm }) {
  const student = vm?.student || {};
  const currentTermLabel = vm?.termLabel || 'نیمسال تحصیلی جاری';
  const isBat = isBatModeActive();

  // پس‌زمینه فلت هماهنگ با تم
  ctx.fillStyle = p.base;
  ctx.fillRect(0, 0, W, H);

  // واترمارک‌های ظریف خفاش در حالت بتمن
  if (isBat) {
    drawBatWatermarks(ctx, W, H, p.isLight);
  }

  // نوار برند و مشخصات دانشجو در بالای پوستر افقی
  const topX = 36;
  const topY = 24;
  const topW = W - 72; // 1848px
  const topH = 92;

  ctx.fillStyle = p.surface;
  roundRect(ctx, topX, topY, topW, topH, 20);
  ctx.fill();
  if (p.isLight) {
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.05)';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    ctx.strokeStyle = p.surface2;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // نشان سروستان / بتمن در سمت راست
  const logoBoxSize = 64;
  const logoX = topX + topW - logoBoxSize - 16;
  const logoY = topY + (topH - logoBoxSize) / 2;
  if (isBat) {
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, logoX, logoY, logoBoxSize, logoBoxSize, 16);
    ctx.fill();
    ctx.strokeStyle = '#f7dd30';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    drawBatmanLogo(ctx, logoX + logoBoxSize / 2, logoY + logoBoxSize / 2, 48, 28);
  } else {
    ctx.fillStyle = p.primary;
    roundRect(ctx, logoX, logoY, logoBoxSize, logoBoxSize, 16);
    ctx.fill();
    drawSarvLogo(ctx, logoX + logoBoxSize / 2, logoY + logoBoxSize / 2, 40, '#ffffff');
  }

  // عنوان و بج‌های سروستان در سمت راست (بدون واژه‌های اضافی)
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = p.content;
  ctx.font = 'bold 23px Arad, "Arad", sans-serif';
  ctx.fillText('برنامه هفتگی نیمسال', logoX - 16, topY + 38);

  const tagY = topY + 68;
  const badgeText = isBat ? 'نسخه گاتهام' : 'سروستان همراه';
  ctx.font = 'bold 12px Arad, "Arad", sans-serif';
  const textW = ctx.measureText(badgeText).width;
  const badgeW = textW + (isBat ? 30 : 16);
  const badgeH = 22;
  const badgeX = logoX - 16 - badgeW;
  const badgeY = tagY - 16;

  ctx.fillStyle = isBat ? 'rgba(247, 221, 48, 0.16)' : hexToRgba(p.primary, 0.14);
  roundRect(ctx, badgeX, badgeY, badgeW, badgeH, 6);
  ctx.fill();
  if (isBat) {
    ctx.strokeStyle = 'rgba(247, 221, 48, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // رسم آیکون وکتوری خفاش بجای ایموجی
    drawBatSilhouette(ctx, badgeX + badgeW - 12, badgeY + badgeH / 2, 13, '#eab308');
  }

  ctx.fillStyle = isBat ? '#eab308' : p.primary;
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, isBat ? (badgeX + (badgeW - 12) / 2) : (badgeX + badgeW / 2), badgeY + 15);

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = p.muted;
  ctx.font = '13px Arad, "Arad", sans-serif';
  ctx.fillText(currentTermLabel, badgeX - 12, tagY);

  // استخراج دروس و روزها
  const rawCourses = getCurrentTermSchedule() || vm?.scheduleCourses || [];
  const courses = Array.isArray(rawCourses) ? rawCourses : [];
  const DAY_ORDER = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
  const activeDaysSet = new Set(['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه']);
  const schedules = {};
  DAY_ORDER.forEach((d) => {
    schedules[d] = [];
  });

  let totalClassesCount = 0;
  let minStartMins = 8 * 60;
  let maxEndMins = 16 * 60;

  courses.forEach((c) => {
    const slots = Array.isArray(c.daySlots) && c.daySlots.length
      ? c.daySlots
      : Array.isArray(c.days) && c.days.length
      ? c.days.map((d) => ({ day: d, time: c.time || c.classTimeRaw || '', hall: c.hall || '' }))
      : [];

    const assignedColor = c.color || getToneForCourse(c, courses) || 'primary';

    slots.forEach((s) => {
      if (!s.day) return;
      if (s.day === 'پنجشنبه' || s.day === 'جمعه') {
        activeDaysSet.add(s.day);
      }
      const range = parseTimeMinutes(s.time || c.time);
      if (range) {
        totalClassesCount++;
        if (range.start < minStartMins) minStartMins = range.start;
        if (range.end > maxEndMins) maxEndMins = range.end;

        const cleanRoom = s.hall && s.hall !== 'ـ' && s.hall !== '-' ? formatRoomTag(s.hall) || s.hall : (c.hall && c.hall !== 'ـ' && c.hall !== '-' ? formatRoomTag(c.hall) || c.hall : '');
        const cleanProf = s.professor && s.professor !== 'ـ' && s.professor !== '-' ? s.professor : (c.professor && c.professor !== 'ـ' && c.professor !== '-' ? c.professor : '');

        schedules[s.day].push({
          course: c,
          slot: s,
          range,
          title: c.name || c.title || 'درس',
          professor: cleanProf,
          room: cleanRoom,
          units: Number(c.units ?? c.unit) || 0,
          color: assignedColor,
          time: s.time || c.time || '',
        });
      }
    });
  });

  const activeDays = DAY_ORDER.filter((d) => activeDaysSet.has(d));

  // محاسبه بازه زمانی هوشمند بر اساس ساعات واقعی کلاس‌های دانشجو
  const START_HOUR = minStartMins < 8 * 60 ? 7 : 8;
  const END_HOUR = Math.min(20, Math.max(17, Math.ceil((maxEndMins + 20) / 60)));
  const TOTAL_HOURS = END_HOUR - START_HOUR;

  // واحدهای اخذشده و آمار کلی
  const schedUnits = courses.reduce((sum, c) => sum + (Number(c.units ?? c.unit) || 0), 0);
  const appUnitsRaw = vm?.summary?.rawCredits ?? vm?.summary?.credits;
  let enrolledUnits = 0;
  if (typeof appUnitsRaw === 'number' && appUnitsRaw > 0) {
    enrolledUnits = appUnitsRaw;
  } else if (appUnitsRaw) {
    const parsed = parseInt(String(appUnitsRaw).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)), 10);
    if (!isNaN(parsed) && parsed > 0) enrolledUnits = parsed;
  }
  enrolledUnits = Math.max(enrolledUnits || 0, schedUnits || 0, Number(vm?.curriculum?.enrolledCredits) || 0);

  const statsText = `${toFaDigits(totalClassesCount)} جلسه ${isBat ? 'غار' : 'کلاس'} در هفته · ${toFaDigits(enrolledUnits)} واحد اخذشده`;
  ctx.font = 'bold 13.5px Arad, "Arad", sans-serif';
  const textStatsW = ctx.measureText(statsText).width;
  const statsW = textStatsW + (isBat ? 48 : 32);
  const statsX = W / 2 - statsW / 2;
  ctx.fillStyle = isBat ? 'rgba(247, 221, 48, 0.12)' : hexToRgba(p.primary, 0.12);
  roundRect(ctx, statsX, topY + (topH - 34) / 2, statsW, 34, 10);
  ctx.fill();
  ctx.strokeStyle = isBat ? 'rgba(247, 221, 48, 0.38)' : hexToRgba(p.primary, 0.28);
  ctx.lineWidth = 1;
  ctx.stroke();

  if (isBat) {
    // رسم آیکون وکتوری خفاش بجای ایموجی در نوار آمار
    drawBatSilhouette(ctx, statsX + statsW - 18, topY + topH / 2, 17, '#eab308');
  }

  ctx.fillStyle = isBat ? '#eab308' : p.primary;
  ctx.textAlign = 'center';
  ctx.fillText(statsText, isBat ? (statsX + (statsW - 16) / 2) : (W / 2), topY + topH / 2 + 5);

  // مشخصات دانشجو در سمت چپ
  const profX = topX + 24;
  const profY = topY + 16;
  ctx.direction = 'rtl';
  ctx.textAlign = 'left';
  ctx.fillStyle = p.content;
  ctx.font = 'bold 21px Arad, "Arad", sans-serif';
  const studentName = student.fullName || 'دانشجو';
  ctx.fillText(studentName, profX, profY + 24);

  if (isBat) {
    const nameW = ctx.measureText(studentName).width;
    const batTag = 'محافظ گاتهام';
    ctx.font = 'bold 11px Arad, "Arad", sans-serif';
    const tagTextW = ctx.measureText(batTag).width;
    const tagW = tagTextW + 32;
    const tagH = 22;
    const tagX = profX + nameW + 12;
    const tagY = profY + 8;
    ctx.fillStyle = 'rgba(247, 221, 48, 0.16)';
    roundRect(ctx, tagX, tagY, tagW, tagH, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(247, 221, 48, 0.4)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // رسم آیکون وکتوری خفاش داخل تگ دانشجو بجای ایموجی
    drawBatSilhouette(ctx, tagX + tagW - 12, tagY + tagH / 2, 13, '#eab308');

    ctx.fillStyle = '#eab308';
    ctx.textAlign = 'center';
    ctx.fillText(batTag, tagX + (tagW - 12) / 2, tagY + 15);
  }

  ctx.direction = 'rtl';
  ctx.textAlign = 'left';
  ctx.fillStyle = p.muted;
  ctx.font = '13.5px Arad, "Arad", sans-serif';
  const stdInfo = [student.major, student.college || getUniversityName(), isBat ? 'Wayne Tech' : ''].filter(Boolean).join(' · ');
  ctx.fillText(stdInfo, profX, profY + 50);

  // ── هندسه بدنه تایم‌لاین ──
  const gridTop = 132;
  const gridLeft = 36;
  const gridW = W - 72; // 1848px
  const headerH = 46;
  const gap = 8;
  const footerH = 42;
  const footerMarginBottom = 22;
  const footerY = H - footerMarginBottom - footerH; // 1016
  const gapAboveFooter = 20;
  const rowsTop = gridTop + headerH + gap; // 186
  const availableH = footerY - gapAboveFooter - rowsTop; // 810px

  const timeColW = 114;
  const dayColW = Math.floor((gridW - timeColW - activeDays.length * gap) / activeDays.length);
  const timeX = gridLeft + gridW - timeColW;

  // سرستون ساعت در سمت راست (RTL)
  ctx.fillStyle = p.surface;
  roundRect(ctx, timeX, gridTop, timeColW, headerH, 14);
  ctx.fill();
  if (p.isLight) {
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.05)';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    ctx.strokeStyle = p.surface2;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = p.muted;
  ctx.font = 'bold 14px Arad, "Arad", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(isBat ? 'ساعت غار' : 'ساعت کلاس', timeX + timeColW / 2, gridTop + 29);

  // سرستون‌های روزهای هفته
  activeDays.forEach((dayName, di) => {
    const dayX = timeX - (di + 1) * dayColW - (di + 1) * gap;
    const dayClasses = schedules[dayName] || [];

    ctx.fillStyle = p.surface;
    roundRect(ctx, dayX, gridTop, dayColW, headerH, 14);
    ctx.fill();
    if (p.isLight) {
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.05)';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      ctx.strokeStyle = p.surface2;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // نام روز در سمت راست
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = p.content;
    ctx.font = 'bold 16px Arad, "Arad", sans-serif';
    ctx.fillText(dayName, dayX + dayColW - 16, gridTop + 29);

    // بج تعداد کلاس‌های روز در سمت چپ
    if (dayClasses.length > 0) {
      const badgeStr = `${toFaDigits(dayClasses.length)} ${isBat ? 'غار' : 'کلاس'}`;
      ctx.font = 'bold 11px Arad, "Arad", sans-serif';
      const bw = ctx.measureText(badgeStr).width + 16;
      ctx.fillStyle = hexToRgba(p.primary, 0.16);
      roundRect(ctx, dayX + 12, gridTop + 11, bw, 24, 7);
      ctx.fill();
      ctx.fillStyle = p.primary;
      ctx.textAlign = 'center';
      ctx.fillText(badgeStr, dayX + 12 + bw / 2, gridTop + 27);
    } else {
      ctx.font = '11px Arad, "Arad", sans-serif';
      ctx.fillStyle = isBat ? '#eab308' : p.muted;
      ctx.textAlign = 'left';
      ctx.fillText(isBat ? 'بدون غار' : 'بدون کلاس', dayX + 14, gridTop + 28);
    }
  });

  // ستون ساعت عمودی (خط‌کش شیک و با کیفیت)
  const pxPerHour = availableH / TOTAL_HOURS;
  const pxPerMin = pxPerHour / 60;

  ctx.fillStyle = p.surface;
  roundRect(ctx, timeX, rowsTop, timeColW, availableH, 16);
  ctx.fill();
  if (p.isLight) {
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.05)';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    ctx.strokeStyle = p.surface2;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  for (let h = START_HOUR; h <= END_HOUR; h++) {
    const y = rowsTop + (h - START_HOUR) * pxPerHour;

    // کپسول زیبا برای ساعت
    const hourStr = toFaDigits(String(h).padStart(2, '0') + ':۰۰');
    const pillW = 68;
    const pillH = 22;
    const pillY = Math.min(rowsTop + availableH - pillH - 6, Math.max(rowsTop + 6, y - pillH / 2));

    ctx.fillStyle = p.isLight ? 'rgba(0, 0, 0, 0.035)' : 'rgba(255, 255, 255, 0.06)';
    roundRect(ctx, timeX + (timeColW - pillW) / 2, pillY, pillW, pillH, 7);
    ctx.fill();

    ctx.fillStyle = p.content;
    ctx.font = 'bold 12px Arad, "Arad", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(hourStr, timeX + timeColW / 2, pillY + 15);
  }

  const toneMap = {
    primary: p.primary,
    info: p.info,
    success: p.success,
    warn: p.warn,
    danger: p.danger,
    accent: p.accent,
    secondary: p.secondary,
  };
  const resolveTone = (colorVal) => {
    if (!colorVal) return p.primary;
    const str = String(colorVal).trim();
    if (str.startsWith('#') || str.startsWith('rgb')) return str;
    return toneMap[str] || p.primary;
  };

  // رسم ستون‌های هر روز و کارت‌های درسی
  activeDays.forEach((dayName, di) => {
    const dayX = timeX - (di + 1) * dayColW - (di + 1) * gap;
    const dayClasses = schedules[dayName] || [];

    // کادر ستون روز
    ctx.fillStyle = p.surface;
    roundRect(ctx, dayX, rowsTop, dayColW, availableH, 14);
    ctx.fill();
    if (p.isLight) {
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.05)';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      ctx.strokeStyle = p.surface2;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.save();
    roundRect(ctx, dayX, rowsTop, dayColW, availableH, 14);
    ctx.clip();

    // رسم کارت‌های درسی با استایل دقیق و هماهنگ با کارت‌های اصلی جدول
    dayClasses.forEach((item) => {
      const topPx = rowsTop + (Math.max(START_HOUR * 60, item.range.start) - START_HOUR * 60) * pxPerMin;
      const durationMins = Math.max(30, item.range.end - item.range.start);
      const heightPx = Math.max(52, durationMins * pxPerMin - 4);
      const cardW = dayColW - 10;
      const cardX = dayX + 5;
      const cardY = topPx + 2;
      const tone = resolveTone(item.color);

      // پس‌زمینه فلت کارت هماهنگ با کارت‌های جدول اصلی
      ctx.fillStyle = hexToRgba(tone, p.isLight ? 0.10 : 0.16);
      roundRect(ctx, cardX, cardY, cardW, heightPx, 14);
      ctx.fill();

      // حاشیه ظریف دور کارت
      ctx.strokeStyle = hexToRgba(tone, p.isLight ? 0.22 : 0.45);
      ctx.lineWidth = p.isLight ? 0.8 : 1;
      ctx.stroke();

      // بج ساعت کلاس در گوشه بالا چپ
      const timeStr = toFaDigits(item.time);
      ctx.font = 'bold 11px Arad, "Arad", sans-serif';
      const badgeW = ctx.measureText(timeStr).width + 16;
      const badgeH = 24;
      ctx.fillStyle = hexToRgba(tone, 0.22);
      roundRect(ctx, cardX + 12, cardY + 12, badgeW, badgeH, 6);
      ctx.fill();
      ctx.fillStyle = tone;
      ctx.textAlign = 'center';
      ctx.fillText(timeStr, cardX + 12 + badgeW / 2, cardY + 28);

      // عنوان درس با فونت آراد بولد در بالا راست
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillStyle = p.content;
      ctx.font = 'bold 16px Arad, "Arad", sans-serif';
      const lines = wrapText(ctx, item.title || '', cardW - badgeW - 32, 2);
      lines.forEach((ln, lxi) => {
        ctx.fillText(ln, cardX + cardW - 14, cardY + 30 + lxi * 24);
      });

      // ردیف پایین: استاد و شماره کلاس
      if (heightPx >= 58) {
        const botY = cardY + heightPx - 16;

        if (item.professor && item.professor !== 'ـ') {
          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.fillStyle = p.muted;
          ctx.font = '13px Arad, "Arad", sans-serif';
          ctx.fillText(item.professor, cardX + cardW - 14, botY);
        }

        const roomStr = item.room && item.room !== 'ـ' ? formatRoomTag(item.room) || item.room : '';
        if (roomStr) {
          ctx.font = 'bold 11px Arad, "Arad", sans-serif';
          const rw = ctx.measureText(roomStr).width + 16;
          ctx.fillStyle = hexToRgba(tone, 0.16);
          roundRect(ctx, cardX + 12, botY - 18, rw, 24, 5);
          ctx.fill();

          ctx.direction = 'rtl';
          ctx.textAlign = 'center';
          ctx.fillStyle = p.content;
          ctx.fillText(roomStr, cardX + 12 + rw / 2, botY - 1);
        }
      }
    });

    ctx.restore();
  });

  // ── فوتر رسمی ──
  const footerX = topX;
  const footerW = topW;
  ctx.fillStyle = p.surface;
  roundRect(ctx, footerX, footerY, footerW, footerH, 14);
  ctx.fill();
  if (p.isLight) {
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.05)';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    ctx.strokeStyle = p.surface2;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  const footerBrand = isBat
    ? 'پروتکل شوالیه تاریکی · ساخته‌شده با سروستان · mjb4khshi.github.io/sarvestan'
    : 'ساخته‌شده با سروستان · mjb4khshi.github.io/sarvestan';
  ctx.font = 'bold 14px Arad, "Arad", sans-serif';
  const fbW = ctx.measureText(footerBrand).width;
  if (isBat) {
    drawBatmanLogo(ctx, W / 2 + fbW / 2 + 20, footerY + footerH / 2, 24, 14);
  } else {
    drawSarvLogo(ctx, W / 2 + fbW / 2 + 18, footerY + footerH / 2, 18, p.primary);
  }
  ctx.fillStyle = p.content;
  ctx.textAlign = 'center';
  ctx.fillText(footerBrand, W / 2, footerY + footerH / 2 + 5);

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = isBat ? '#eab308' : p.muted;
  ctx.font = '12px Arad, "Arad", sans-serif';
  if (isBat) {
    const termW = ctx.measureText(currentTermLabel).width;
    drawBatSilhouette(ctx, footerX + footerW - 20 - 7, footerY + footerH / 2, 13, '#eab308');
    ctx.fillText(currentTermLabel, footerX + footerW - 38, footerY + footerH / 2 + 5);
  } else {
    ctx.fillText(currentTermLabel, footerX + footerW - 20, footerY + footerH / 2 + 5);
  }

  ctx.direction = 'rtl';
  ctx.textAlign = 'left';
  ctx.fillStyle = p.muted;
  ctx.fillText(isBat ? `${getUniversityName()} · Wayne Enterprises` : getUniversityName(), footerX + 20, footerY + footerH / 2 + 5);

  return canvas;
}

/**
 * تولید تصویر پوستر افقی برنامه هفتگی — کاملاً فلت، هماهنگ با هویت بصری Sarv Design و کارت‌های متناسب
 */
export async function renderScheduleImage({ theme, view } = {}) {
  await ensureFont();
  const p = buildPalette(theme);
  const W = 1920;
  const H = 1080;
  const canvas = newCanvas(W, H);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas در دسترس نیست');

  const vm = getViewModel();
  const selectedUni = getSelectedUniversity();
  const isAut = selectedUni === 'aut';

  // اگر دانشگاه امیرکبیر باشد یا نمای تایم‌لاین درخواست شده باشد، پوستر تایم‌لاین پیوسته تولید کن
  if (isAut || view === 'timeline') {
    return renderScheduleTimelineImage({ canvas, ctx, W, H, p, vm });
  }

  const student = vm?.student || {};
  const currentTermLabel = vm?.termLabel || 'نیمسال تحصیلی جاری';
  const isBat = isBatModeActive();

  // پس‌زمینه فلت مدرن بدون گرادیان
  ctx.fillStyle = p.base;
  ctx.fillRect(0, 0, W, H);

  // واترمارک‌های ظریف خفاش در حالت بتمن
  if (isBat) {
    drawBatWatermarks(ctx, W, H, p.isLight);
  }

  // نوار برند و مشخصات دانشجو در بالای پوستر افقی (دقیقاً هم‌عرض و هم‌تراز با ستون‌های جدول)
  const topX = 36;
  const topY = 24;
  const topW = W - 72; // 1848px
  const topH = 92;

  ctx.fillStyle = p.surface;
  roundRect(ctx, topX, topY, topW, topH, 20);
  ctx.fill();
  if (p.isLight) {
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.05)';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    ctx.strokeStyle = p.surface2;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // سمت راست: نشان سروستان / بتمن + عنوان پوستر
  const logoBoxSize = 64;
  const logoX = topX + topW - logoBoxSize - 16;
  const logoY = topY + (topH - logoBoxSize) / 2;
  if (isBat) {
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, logoX, logoY, logoBoxSize, logoBoxSize, 16);
    ctx.fill();
    ctx.strokeStyle = '#f7dd30';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    drawBatmanLogo(ctx, logoX + logoBoxSize / 2, logoY + logoBoxSize / 2, 48, 28);
  } else {
    ctx.fillStyle = p.primary;
    roundRect(ctx, logoX, logoY, logoBoxSize, logoBoxSize, 16);
    ctx.fill();
    drawSarvLogo(ctx, logoX + logoBoxSize / 2, logoY + logoBoxSize / 2, 40, '#ffffff');
  }

  // عنوان و بج‌های سروستان در سمت راست
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = p.content;
  ctx.font = 'bold 23px Arad, "Arad", sans-serif';
  ctx.fillText('برنامه هفتگی نیمسال', logoX - 16, topY + 38);

  // برچسب‌ها زیر عنوان (بج سروستان همراه + ترم تحصیلی جاری)
  const tagY = topY + 68;
  const badgeText = isBat ? 'نسخه گاتهام' : 'سروستان همراه';
  ctx.font = 'bold 12px Arad, "Arad", sans-serif';
  const textW = ctx.measureText(badgeText).width;
  const badgeW = textW + (isBat ? 30 : 16);
  const badgeH = 22;
  const badgeX = logoX - 16 - badgeW;
  const badgeY = tagY - 16;

  ctx.fillStyle = isBat ? 'rgba(247, 221, 48, 0.16)' : hexToRgba(p.primary, 0.14);
  roundRect(ctx, badgeX, badgeY, badgeW, badgeH, 6);
  ctx.fill();
  if (isBat) {
    ctx.strokeStyle = 'rgba(247, 221, 48, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // رسم آیکون وکتوری خفاش بجای ایموجی
    drawBatSilhouette(ctx, badgeX + badgeW - 12, badgeY + badgeH / 2, 13, '#eab308');
  }

  ctx.fillStyle = isBat ? '#eab308' : p.primary;
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, isBat ? (badgeX + (badgeW - 12) / 2) : (badgeX + badgeW / 2), badgeY + 15);

  // برچسب ترم جاری (بلافاصله سمت چپ بج با فاصله متناسب)
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = p.muted;
  ctx.font = '13px Arad, "Arad", sans-serif';
  ctx.fillText(currentTermLabel, badgeX - 12, tagY);

  // آمار کلی جلسات در وسط نوار بالا
  const { days, slots, cells } = getScheduleMatrix();
  const totalClasses = Object.keys(cells).length;

  // دریافت مستقیم تعداد واحدهای اخذشده از دیتای خود برنامه
  const schedCourses = vm?.scheduleCourses || [];
  const schedUnits = schedCourses.reduce((sum, c) => sum + (Number(c.units ?? c.unit) || 0), 0);
  const appUnitsRaw = vm?.summary?.rawCredits ?? vm?.summary?.credits;
  let enrolledUnits = 0;
  if (typeof appUnitsRaw === 'number' && appUnitsRaw > 0) {
    enrolledUnits = appUnitsRaw;
  } else if (appUnitsRaw) {
    const parsed = parseInt(
      String(appUnitsRaw).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)),
      10,
    );
    if (!isNaN(parsed) && parsed > 0) {
      enrolledUnits = parsed;
    }
  }
  enrolledUnits = Math.max(
    enrolledUnits || 0,
    schedUnits || 0,
    Number(vm?.curriculum?.enrolledCredits) || 0,
    Number(vm?.termsData?.[0]?.totalUnits) || 0
  );

  const statsText = `${toFaDigits(totalClasses)} جلسه ${isBat ? 'غار' : 'کلاس'} در هفته · ${toFaDigits(enrolledUnits)} واحد اخذشده`;
  ctx.font = 'bold 13.5px Arad, "Arad", sans-serif';
  const textStatsW = ctx.measureText(statsText).width;
  const statsW = textStatsW + (isBat ? 48 : 32);
  const statsX = W / 2 - statsW / 2;
  ctx.fillStyle = isBat ? 'rgba(247, 221, 48, 0.12)' : hexToRgba(p.primary, 0.12);
  roundRect(ctx, statsX, topY + (topH - 34) / 2, statsW, 34, 10);
  ctx.fill();
  ctx.strokeStyle = isBat ? 'rgba(247, 221, 48, 0.38)' : hexToRgba(p.primary, 0.28);
  ctx.lineWidth = 1;
  ctx.stroke();

  if (isBat) {
    // رسم آیکون وکتوری خفاش بجای ایموجی در نوار آمار
    drawBatSilhouette(ctx, statsX + statsW - 18, topY + topH / 2, 17, '#eab308');
  }

  ctx.fillStyle = isBat ? '#eab308' : p.primary;
  ctx.textAlign = 'center';
  ctx.fillText(statsText, isBat ? (statsX + (statsW - 16) / 2) : (W / 2), topY + topH / 2 + 5);

  // مشخصات دانشجو در سمت چپ (بدون مربع آواتار و بدون کد دانشجویی)
  const profX = topX + 24;
  const profY = topY + 16;

  // متن نام و رشته دانشجو
  ctx.direction = 'rtl';
  ctx.textAlign = 'left';
  ctx.fillStyle = p.content;
  ctx.font = 'bold 21px Arad, "Arad", sans-serif';
  const studentName = student.fullName || 'دانشجو';
  ctx.fillText(studentName, profX, profY + 24);

  if (isBat) {
    const nameW = ctx.measureText(studentName).width;
    const batTag = 'محافظ گاتهام';
    ctx.font = 'bold 11px Arad, "Arad", sans-serif';
    const tagTextW = ctx.measureText(batTag).width;
    const tagW = tagTextW + 32;
    const tagH = 22;
    const tagX = profX + nameW + 12;
    const tagY = profY + 8;
    ctx.fillStyle = 'rgba(247, 221, 48, 0.16)';
    roundRect(ctx, tagX, tagY, tagW, tagH, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(247, 221, 48, 0.4)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // رسم آیکون وکتوری خفاش داخل تگ دانشجو بجای ایموجی
    drawBatSilhouette(ctx, tagX + tagW - 12, tagY + tagH / 2, 13, '#eab308');

    ctx.fillStyle = '#eab308';
    ctx.textAlign = 'center';
    ctx.fillText(batTag, tagX + (tagW - 12) / 2, tagY + 15);
  }

  ctx.direction = 'rtl';
  ctx.textAlign = 'left';
  ctx.fillStyle = p.muted;
  ctx.font = '13.5px Arad, "Arad", sans-serif';
  const stdInfo = [
    student.major,
    student.college || getUniversityName(),
    isBat ? 'Wayne Tech' : '',
  ].filter(Boolean).join(' · ');
  ctx.fillText(stdInfo, profX, profY + 50);

  // ── هندسه و ماتریس جدول افقی ──
  // عرض کل محتوا: 1848 پیکسل (از x=36 تا x=1884 دقیقاً هم‌تراز با هدر و فوتر)
  const gridTop = 132;
  const gridLeft = 36;
  const gridW = W - 72; // 1848px
  const headerH = 44;
  const timeColW = 148;
  const gap = 8;
  // پشتیبانی داینامیک از ۵ تا ۷ روز (شنبه تا پنجشنبه/جمعه) بدون سرریز افقی
  const dayCount = Math.max(5, Array.isArray(days) ? days.length : 5);
  const dayColW = Math.floor((gridW - timeColW - dayCount * gap) / dayCount);
  const timeX = gridLeft + gridW - timeColW; // 36 + 1848 - 148 = 1736

  // سرستون ستون ساعت (سمت راست جدول در RTL: از 1736 تا 1884)
  ctx.fillStyle = p.surface;
  roundRect(ctx, timeX, gridTop, timeColW, headerH, 14);
  ctx.fill();
  if (p.isLight) {
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.05)';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    ctx.strokeStyle = p.surface2;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.fillStyle = p.muted;
  ctx.font = 'bold 15px Arad, "Arad", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(isBat ? 'ساعت غار' : 'ساعت کلاس', timeX + timeColW / 2, gridTop + 28);

  // سرستون‌های ۵ روز هفته (شنبه تا چهارشنبه از راست به چپ)
  days.forEach((dayName, di) => {
    const dayX = timeX - (di + 1) * dayColW - (di + 1) * gap;

    const dayClassesCount = Object.keys(cells).filter((k) => {
      const parts = String(k).split('-').map(Number);
      return parts.length >= 2 && parts[1] === di;
    }).length;

    ctx.fillStyle = p.surface;
    roundRect(ctx, dayX, gridTop, dayColW, headerH, 14);
    ctx.fill();
    if (p.isLight) {
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.05)';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      ctx.strokeStyle = p.surface2;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // نام روز
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = p.content;
    ctx.font = 'bold 16px Arad, "Arad", sans-serif';
    ctx.fillText(dayName, dayX + dayColW - 18, gridTop + 28);

    // بج تعداد درس‌های این روز
    if (dayClassesCount > 0) {
      const badgeStr = `${toFaDigits(dayClassesCount)} ${isBat ? 'غار' : 'درس'}`;
      ctx.font = 'bold 11px Arad, "Arad", sans-serif';
      const bw = ctx.measureText(badgeStr).width + 14;
      ctx.fillStyle = hexToRgba(p.primary, 0.16);
      roundRect(ctx, dayX + 14, gridTop + 10, bw, 24, 8);
      ctx.fill();
      ctx.fillStyle = p.primary;
      ctx.textAlign = 'center';
      ctx.fillText(badgeStr, dayX + 14 + bw / 2, gridTop + 26);
    }
  });

  // سطرهای زمانی (Time slots) با تفکیک و فاصله مناسب از فوتر
  const footerH = 42;
  const footerMarginBottom = 22;
  const footerY = H - footerMarginBottom - footerH; // 1080 - 22 - 42 = 1016
  const gapAboveFooter = 20; // فاصله مناسب جدول از فوتر
  const rowsTop = gridTop + headerH + gap; // 132 + 44 + 8 = 184
  const availableH = footerY - gapAboveFooter - rowsTop; // 1016 - 20 - 184 = 812
  const maxRows = Math.max(1, slots.length);
  const rowH = Math.floor((availableH - (maxRows - 1) * gap) / maxRows);
  const isCompact = rowH < 115;

  if (!slots.length) {
    ctx.fillStyle = p.muted;
    ctx.font = '22px Arad, "Arad", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('در حال حاضر برنامه‌ای در این ترم ثبت نشده است', W / 2, H / 2);
  }

  const toneMap = {
    primary: p.primary,
    info: p.info,
    success: p.success,
    warn: p.warn,
    danger: p.danger,
    accent: p.accent,
    secondary: p.secondary,
  };

  const resolveTone = (colorVal) => {
    if (!colorVal) return p.primary;
    const str = String(colorVal).trim();
    if (str.startsWith('#') || str.startsWith('rgb')) return str;
    return toneMap[str] || p.primary;
  };

  for (let r = 0; r < maxRows; r++) {
    const y = rowsTop + r * (rowH + gap);

    // کادر ساعت در سمت راست (Time cell)
    ctx.fillStyle = p.surface;
    roundRect(ctx, timeX, y, timeColW, rowH, 16);
    ctx.fill();
    if (p.isLight) {
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.05)';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      ctx.strokeStyle = p.surface2;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.fillStyle = p.content;
    const timeParts = String(slots[r] || '').split(/[-–]/);
    if (timeParts.length >= 2) {
      const centerY = y + rowH / 2;
      const fs = isCompact ? 15 : 18;
      ctx.font = `bold ${fs}px Arad, "Arad", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(toFaDigits(timeParts[0].trim()), timeX + timeColW / 2, centerY - (isCompact ? 10 : 13));
      ctx.fillStyle = p.muted;
      ctx.font = `${isCompact ? 10.5 : 12}px Arad, "Arad", sans-serif`;
      ctx.fillText('تا', timeX + timeColW / 2, centerY + (isCompact ? 3 : 5));
      ctx.fillStyle = p.content;
      ctx.font = `bold ${fs}px Arad, "Arad", sans-serif`;
      ctx.fillText(toFaDigits(timeParts[1].trim()), timeX + timeColW / 2, centerY + (isCompact ? 19 : 25));
    } else {
      ctx.font = `bold ${isCompact ? 14 : 18}px Arad, "Arad", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(toFaDigits(slots[r] || ''), timeX + timeColW / 2, y + rowH / 2 + 6);
    }

    // خانه‌های مربوط به روزها
    for (let c = 0; c < days.length; c++) {
      const dayX = timeX - (c + 1) * dayColW - (c + 1) * gap;

      const list = [];
      const base = `${r}-${c}`;
      if (cells[base]) {
        if (Array.isArray(cells[base].items) && cells[base].items.length) {
          list.push(...cells[base].items);
        } else {
          list.push(cells[base]);
        }
      }
      for (let n = 2; n < 8; n++) {
        if (cells[`${base}-${n}`]) {
          if (Array.isArray(cells[`${base}-${n}`].items)) {
            list.push(...cells[`${base}-${n}`].items);
          } else {
            list.push(cells[`${base}-${n}`]);
          }
        }
      }

      // خانه خالی — بدون هیچ خط اضافه و شلوغی (خلوت و مدرن)
      if (!list.length) {
        if (!p.isLight) {
          ctx.fillStyle = hexToRgba(p.surface, 0.25);
          roundRect(ctx, dayX, y, dayColW, rowH, 14);
          ctx.fill();
        } else {
          // در حالت روشن، کادر بسیار محو و بدون خط حاشیه (بدون استروک)
          ctx.fillStyle = 'rgba(0, 0, 0, 0.025)';
          roundRect(ctx, dayX, y, dayColW, rowH, 14);
          ctx.fill();
        }
        continue;
      }

      // کارت‌های درس متناسب، هم‌ارتفاع با نگهدارنده سطر (rowH) و بدون نوار کناری
      if (list.length === 1) {
        const cell = list[0];
        const cardX = dayX;
        const cy = y;
        const cardW = dayColW;
        const cardH = rowH;
        const tone = resolveTone(cell.color);

        // پس‌زمینه فلت کارت درس هماهنگ و هم‌اندازه با جایگاه سطر
        ctx.fillStyle = hexToRgba(tone, p.isLight ? 0.10 : 0.16);
        roundRect(ctx, cardX, cy, cardW, cardH, 14);
        ctx.fill();

        // حاشیه ظریف دور کارت
        ctx.strokeStyle = hexToRgba(tone, p.isLight ? 0.22 : 0.45);
        ctx.lineWidth = p.isLight ? 0.8 : 1;
        ctx.stroke();

        // بج نوع برگزاری (حضوری / حل تمرین / مجازی) در گوشه بالا-چپ کارت
        const isTaCell = cell.classType === 'ta' || cell.category === 'ta' || String(cell.title || '').includes('حل تمرین');
        const isVirtualCell = Boolean(cell.isVirtual || cell.virtualUrl || /مجازی|الکترونیک/i.test(String(cell.room || '')));
        const typeLabel = isTaCell ? 'حل تمرین' : isVirtualCell ? 'مجازی' : 'حضوری';
        const badgeW = isTaCell ? (isCompact ? 46 : 54) : (isCompact ? 40 : 48);
        const badgeH = isCompact ? 18 : 22;
        ctx.fillStyle = hexToRgba(tone, 0.22);
        roundRect(ctx, cardX + 12, cy + (isCompact ? 8 : 12), badgeW, badgeH, 6);
        ctx.fill();
        ctx.fillStyle = tone;
        ctx.font = `bold ${isCompact ? 10 : 11}px Arad, "Arad", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(typeLabel, cardX + 12 + badgeW / 2, cy + (isCompact ? 22 : 28));

        // عنوان درس با فونت آراد بولد و اندازه متناسب
        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.fillStyle = p.content;
        ctx.font = `bold ${isCompact ? 14 : 16}px Arad, "Arad", sans-serif`;
        const lines = wrapText(ctx, cell.title || '', cardW - badgeW - 32, 2);
        lines.forEach((ln, lxi) => {
          ctx.fillText(ln, cardX + cardW - 14, cy + (isCompact ? 24 : 30) + lxi * (isCompact ? 20 : 24));
        });

        // ردیف پایین: استاد و شماره کلاس
        const botY = cy + cardH - (isCompact ? 10 : 16);

        if (cell.professor && cell.professor !== 'ـ') {
          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.fillStyle = p.muted;
          ctx.font = `${isCompact ? 11.5 : 13}px Arad, "Arad", sans-serif`;
          ctx.fillText(cell.professor, cardX + cardW - 14, botY);
        }

        const roomStr = formatRoomTag(cell.room);
        if (roomStr) {
          ctx.font = `bold ${isCompact ? 10.5 : 12}px Arad, "Arad", sans-serif`;
          let profW = 0;
          if (cell.professor && cell.professor !== 'ـ') {
            ctx.font = `${isCompact ? 11.5 : 13}px Arad, "Arad", sans-serif`;
            profW = ctx.measureText(cell.professor).width;
          }
          ctx.font = `bold ${isCompact ? 10.5 : 12}px Arad, "Arad", sans-serif`;

          // جلوگیری قاطع از هم‌پوشانی بج اتاق با نام استاد (حداقل فاصله ایمن ۱۶ پیکسل)
          const maxRw = profW > 0 ? Math.max(26, cardW - 14 - profW - 16) : (cardW - 28);
          let displayRoom = roomStr;
          let rw = ctx.measureText(displayRoom).width + (isCompact ? 12 : 16);
          if (rw > maxRw && maxRw > 30) {
            while (displayRoom.length > 2 && ctx.measureText(displayRoom + '…').width + (isCompact ? 12 : 16) > maxRw) {
              displayRoom = displayRoom.slice(0, -1);
            }
            displayRoom = displayRoom.trim() + '…';
            rw = ctx.measureText(displayRoom).width + (isCompact ? 12 : 16);
          }

          if (rw <= maxRw || profW === 0) {
            const rh = isCompact ? 19 : 24;
            ctx.fillStyle = hexToRgba(tone, 0.16);
            roundRect(ctx, cardX + 12, botY - (isCompact ? 14 : 18), rw, rh, 5);
            ctx.fill();

            ctx.direction = 'rtl';
            ctx.textAlign = 'center';
            ctx.fillStyle = p.content;
            ctx.fillText(displayRoom, cardX + 12 + rw / 2, botY - 1);
          }
        }
      } else {
        // چند درس در یک اسلات زمانی (تقسیم ارتفاع سطر میان درس‌ها)
        const gapBetween = 4;
        const cardH = Math.floor((rowH - (list.length - 1) * gapBetween) / list.length);
        list.forEach((cell, li) => {
          const cy = y + li * (cardH + gapBetween);
          const cardX = dayX;
          const cardW = dayColW;
          const tone = resolveTone(cell.color);

          ctx.fillStyle = hexToRgba(tone, p.isLight ? 0.10 : 0.16);
          roundRect(ctx, cardX, cy, cardW, cardH, 10);
          ctx.fill();

          ctx.strokeStyle = hexToRgba(tone, p.isLight ? 0.22 : 0.45);
          ctx.lineWidth = p.isLight ? 0.8 : 1;
          ctx.stroke();

          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.fillStyle = p.content;
          ctx.font = 'bold 13.5px Arad, "Arad", sans-serif';
          const isTaMulti = cell.classType === 'ta' || cell.category === 'ta' || String(cell.title || '').includes('حل تمرین');
          const isVirtMulti = Boolean(cell.isVirtual || cell.virtualUrl || /مجازی|الکترونیک/i.test(String(cell.room || '')));
          const multiTag = isTaMulti ? ' [TA]' : isVirtMulti ? ' [مجازی]' : '';
          const title = (cell.title || '').slice(0, multiTag ? 21 : 26) + multiTag;
          ctx.fillText(title, cardX + cardW - 10, cy + 20);

          const botY = cy + cardH - 10;
          let profW = 0;
          if (cell.professor && cell.professor !== 'ـ') {
            ctx.fillStyle = p.muted;
            ctx.font = '11px Arad, "Arad", sans-serif';
            profW = ctx.measureText(cell.professor).width;
            ctx.fillText(cell.professor, cardX + cardW - 10, botY);
          }
          const roomStr = formatRoomTag(cell.room);
          if (roomStr) {
            ctx.direction = 'rtl';
            ctx.textAlign = 'left';
            ctx.fillStyle = p.content;
            ctx.font = 'bold 11px Arad, "Arad", sans-serif';
            const maxRw = profW > 0 ? Math.max(20, cardW - 10 - profW - 16) : (cardW - 20);
            let displayRoom = roomStr;
            if (ctx.measureText(displayRoom).width > maxRw && maxRw > 30) {
              while (displayRoom.length > 2 && ctx.measureText(displayRoom + '…').width > maxRw) {
                displayRoom = displayRoom.slice(0, -1);
              }
              displayRoom = displayRoom.trim() + '…';
            }
            ctx.fillText(displayRoom, cardX + 10, botY);
          }
        });
      }
    }
  }

  // ── نوار فوتر مدرن با لینک سایت (هم‌تراز با هدر و جدول در x=36 تا x=1884) ──
  const footerX = 36;
  const footerW = W - 72; // 1848px
  ctx.fillStyle = p.surface;
  roundRect(ctx, footerX, footerY, footerW, footerH, 14);
  ctx.fill();
  if (p.isLight) {
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.05)';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    ctx.strokeStyle = p.surface2;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  const footerBrand = isBat
    ? 'پروتکل شوالیه تاریکی · ساخته‌شده با سروستان · mjb4khshi.github.io/sarvestan'
    : 'ساخته‌شده با سروستان · mjb4khshi.github.io/sarvestan';
  ctx.font = 'bold 14px Arad, "Arad", sans-serif';
  const fbW = ctx.measureText(footerBrand).width;

  if (isBat) {
    drawBatmanLogo(ctx, W / 2 + fbW / 2 + 20, footerY + footerH / 2, 24, 14);
  } else {
    drawSarvLogo(ctx, W / 2 + fbW / 2 + 18, footerY + footerH / 2, 18, p.primary);
  }

  ctx.fillStyle = p.content;
  ctx.textAlign = 'center';
  ctx.fillText(footerBrand, W / 2, footerY + footerH / 2 + 5);

  // سمت راست فوتر: ترم تحصیلی
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = isBat ? '#eab308' : p.muted;
  ctx.font = '12px Arad, "Arad", sans-serif';
  if (isBat) {
    drawBatSilhouette(ctx, footerX + footerW - 20 - 7, footerY + footerH / 2, 13, '#eab308');
    ctx.fillText(currentTermLabel, footerX + footerW - 38, footerY + footerH / 2 + 5);
  } else {
    ctx.fillText(currentTermLabel, footerX + footerW - 20, footerY + footerH / 2 + 5);
  }

  // سمت چپ فوتر: نام دانشگاه پویا
  ctx.direction = 'rtl';
  ctx.textAlign = 'left';
  ctx.fillStyle = p.muted;
  ctx.fillText(isBat ? `${getUniversityName()} · Wayne Enterprises` : getUniversityName(), footerX + 20, footerY + footerH / 2 + 5);

  return canvas;
}

/**
 * تولید تصویر استوری معدل (طراحی مینیمال، مدرن و هماهنگ با تم)
 * فقط یک صفحه زیبا و خلوت با رنگ تم، فونت بسیار درشت معدل کل، و نشان سرو به همراه تبلیغ سروستان
 */
export async function renderGpaStoryImage({ theme } = {}) {
  await ensureFont();
  const p = buildPalette(theme);
  const W = 1080;
  const H = 1920;
  const canvas = newCanvas(W, H);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas در دسترس نیست');

  const vm = getViewModel();
  const student = vm?.student || {};
  const currentTermLabel = vm?.termLabel || 'نیمسال تحصیلی جاری';

  // ۱. پس‌زمینه فلت متناسب با رنگ تم
  ctx.fillStyle = p.base;
  ctx.fillRect(0, 0, W, H);

  // هاله نوری بسیار ملایم در پشت عدد معدل در مرکز صفحه
  const radGlow = ctx.createRadialGradient(W / 2, H / 2 - 140, 50, W / 2, H / 2 - 140, 580);
  radGlow.addColorStop(0, hexToRgba(p.primary, p.isLight ? 0.12 : 0.24));
  radGlow.addColorStop(1, hexToRgba(p.base, 0));
  ctx.fillStyle = radGlow;
  ctx.fillRect(0, 0, W, H);

  // مشخصات دانشجو در بالای صفحه به صورت یک کپسول شناور شیک
  const studentTitle = student.fullName || 'دانشجو';
  const subText = [student.major, currentTermLabel].filter(Boolean).join(' · ');
  const pillText = subText ? `${studentTitle} · ${subText}` : studentTitle;

  ctx.font = 'bold 22px Arad, "Arad", sans-serif';
  const pillW = Math.min(W - 120, ctx.measureText(pillText).width + 56);
  const pillH = 54;
  const pillY = 160;

  ctx.fillStyle = hexToRgba(p.surface, p.isLight ? 0.8 : 0.5);
  roundRect(ctx, (W - pillW) / 2, pillY, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(p.surface2, 0.7);
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = p.content;
  ctx.fillText(pillText, W / 2, pillY + 35);

  // ۲. بخش مرکزی: عنوان و عدد فوق‌العاده درشت معدل کل
  const terms = vm?.termsData || [];
  const gradedTerms = terms.filter((t) => t.gpa && t.gpa !== 'ـ' && t.gpa !== '-');
  const latestGraded = gradedTerms[0] || terms[0];
  const overallGpa = vm?.summary?.gpa && vm.summary.gpa !== 'ـ' && vm.summary.gpa !== '-'
    ? vm.summary.gpa
    : latestGraded?.gpa || '—';

  const numOverallGpa = parseFloat(String(overallGpa).replace(/[^\d.]/g, '')) || 0;
  const isHonor = numOverallGpa >= 17;

  const gpaCenterY = H / 2 - 100;

  // عنوان «مـعـدل کـل»
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = p.muted;
  ctx.font = 'bold 36px Arad, "Arad", sans-serif';
  ctx.fillText('مـعـدل کـل', W / 2, gpaCenterY - 140);

  // عدد بسیار درشت و چشم‌نواز معدل
  ctx.save();
  ctx.shadowColor = hexToRgba(p.primary, 0.45);
  ctx.shadowBlur = 45;
  ctx.shadowOffsetY = 12;

  ctx.fillStyle = p.isLight ? p.primary : '#ffffff';
  ctx.font = 'bold 180px Arad, "Arad", sans-serif';
  ctx.fillText(toFaDigits(overallGpa), W / 2, gpaCenterY + 40);
  ctx.restore();

  // بج وضعیت تحصیلی زیر عدد معدل
  const badgeLabel = isHonor
    ? '★ دانشجوی رتبه الف (ممتاز) ★'
    : numOverallGpa >= 14
      ? '✓ وضعیت تحصیلی: عادی و مطلوب'
      : 'ثبت در سامانه جامع آموزشی دانشگاه';
  ctx.font = 'bold 20px Arad, "Arad", sans-serif';
  const bw = ctx.measureText(badgeLabel).width + 48;
  const bh = 54;
  const badgeY = gpaCenterY + 90;

  ctx.fillStyle = isHonor
    ? hexToRgba(p.success, 0.18)
    : hexToRgba(p.primary, 0.15);
  roundRect(ctx, (W - bw) / 2, badgeY, bw, bh, bh / 2);
  ctx.fill();
  ctx.strokeStyle = isHonor
    ? hexToRgba(p.success, 0.4)
    : hexToRgba(p.primary, 0.35);
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = isHonor ? p.success : p.primary;
  ctx.fillText(badgeLabel, W / 2, badgeY + 35);

  // ۳. بخش پایینی: نشان سرو و تبلیغ سروستان («و زیرشم سرو و تبلیغ سروستان»)
  const brandSectionY = H - 440;

  // نشان اختصاصی سرو در کادر شکیل با گوشه‌های نرم
  const logoBoxSize = 96;
  const logoBoxX = (W - logoBoxSize) / 2;
  const logoBoxY = brandSectionY;

  ctx.fillStyle = hexToRgba(p.primary, 0.15);
  roundRect(ctx, logoBoxX, logoBoxY, logoBoxSize, logoBoxSize, 28);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(p.primary, 0.35);
  ctx.lineWidth = 1.5;
  ctx.stroke();

  drawSarvLogo(ctx, W / 2, logoBoxY + logoBoxSize / 2, 54, p.primary);

  // نام برند سروستان با فونت چشم‌نواز
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = p.content;
  ctx.font = 'bold 38px Arad, "Arad", sans-serif';
  ctx.fillText('سـروستـان', W / 2, logoBoxY + logoBoxSize + 56);

  // شعار تبلیغاتی سروستان
  ctx.fillStyle = p.muted;
  ctx.font = '20px Arad, "Arad", sans-serif';
  ctx.fillText(`دستیار هوشمند و مدرن دانشجویان ${getUniversityShortName()}`, W / 2, logoBoxY + logoBoxSize + 96);

  // کپسول آدرس سایت سروستان برای تبلیغ و دسترسی
  const promoUrl = 'mjb4khshi.github.io/sarvestan';
  ctx.font = 'bold 20px Arad, monospace';
  const urlWidth = ctx.measureText(promoUrl).width + 52;
  const urlBoxY = logoBoxY + logoBoxSize + 128;
  const urlBoxH = 48;

  ctx.fillStyle = hexToRgba(p.primary, 0.12);
  roundRect(ctx, (W - urlWidth) / 2, urlBoxY, urlWidth, urlBoxH, urlBoxH / 2);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(p.primary, 0.35);
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.direction = 'ltr';
  ctx.textAlign = 'center';
  ctx.fillStyle = p.primary;
  ctx.fillText(promoUrl, W / 2, urlBoxY + 31);

  return canvas;
}

function getSharePlugin() {
  try {
    return globalThis.Capacitor?.Plugins?.SarvestanShare || null;
  } catch {
    return null;
  }
}

/**
 * ذخیره مستقیم بوم در گالری (در اندروید) یا دانلود در وب
 */
export async function saveCanvasImage(canvas, filename = 'sarvestan.png') {
  const p = getSharePlugin();
  if (p?.saveToGallery && canvas) {
    try {
      const base64 = canvas.toDataURL('image/png', 0.95);
      const res = await p.saveToGallery({ base64, filename });
      return res;
    } catch (e) {
      console.warn('[saveCanvasImage native]', e);
    }
  }

  const blob = await new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), 'image/png', 0.95);
    } catch {
      resolve(null);
    }
  });
  if (!blob) throw new Error('امکان آماده‌سازی باینری تصویر وجود ندارد');
  return downloadBlob(blob, filename);
}

/**
 * دانلود مستقیم باینری بومی (با پشتیبانی از ذخیره بومی در اندروید)
 */
export function downloadBlob(blob, filename = 'sarvestan.png') {
  const p = getSharePlugin();
  if (p?.saveToGallery && blob) {
    try {
      const reader = new FileReader();
      reader.onloadend = () => {
        p.saveToGallery({ base64: reader.result, filename }).catch((e) => {
          console.warn('[downloadBlob native]', e);
        });
      };
      reader.readAsDataURL(blob);
      return;
    } catch (e) {
      console.warn('[downloadBlob native]', e);
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * کپی مستقیم در کلیپ‌بورد سیستم‌عامل (با پشتیبانی از افزونه نیتیو در اندروید)
 */
export async function copyCanvasToClipboard(canvas) {
  const p = getSharePlugin();
  if (p?.copyToClipboard && canvas) {
    try {
      const base64 = canvas.toDataURL('image/png', 0.95);
      await p.copyToClipboard({ base64, filename: 'sarvestan_clip.png' });
      return true;
    } catch (e) {
      console.warn('[copyCanvasToClipboard native]', e);
    }
  }

  const blob = await new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), 'image/png', 0.95);
    } catch {
      resolve(null);
    }
  });
  if (!blob) throw new Error('امکان آماده‌سازی باینری تصویر وجود ندارد');

  if (typeof navigator !== 'undefined' && navigator.clipboard?.write) {
    const item = new ClipboardItem({ 'image/png': blob });
    await navigator.clipboard.write([item]);
    return true;
  }
  throw new Error('کلیپ‌بورد توسط مرورگر پشتیبانی نمی‌شود');
}

/**
 * اشتراک‌گذاری از طریق نیتیو اندروید یا Web Share API با فال‌بک خودکار به دانلود/ذخیره
 */
export async function shareCanvas(canvas, { filename = 'sarvestan.png', title = 'سروستان' } = {}) {
  const p = getSharePlugin();
  if (p?.share && canvas) {
    try {
      const base64 = canvas.toDataURL('image/png', 0.95);
      await p.share({ base64, filename, title });
      return 'shared';
    } catch (e) {
      console.warn('[shareCanvas native]', e);
    }
  }

  const blob = await new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), 'image/png', 0.95);
    } catch {
      resolve(null);
    }
  });
  if (!blob) throw new Error('ساخت باینری تصویر ناموفق بود');

  const file = new File([blob], filename, { type: 'image/png' });
  try {
    if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title, text: title });
      return 'shared';
    }
  } catch (e) {
    if (e?.name === 'AbortError') return 'cancelled';
  }

  // فال‌بک به ذخیره / دانلود
  await downloadBlob(blob, filename);
  return 'downloaded';
}

export function canvasToDataUrl(canvas) {
  try {
    return canvas.toDataURL('image/png', 0.94);
  } catch {
    return '';
  }
}

function resolveTone(toneName, pal) {
  if (!pal) return '#0ea5e9';
  const map = {
    primary: pal.primary,
    info: pal.info,
    success: pal.success,
    secondary: pal.secondary,
    accent: pal.accent,
    warn: pal.warn,
    danger: pal.danger,
  };
  return map[toneName] || pal.primary || '#0ea5e9';
}

/**
 * ساخت پوستر شیک استوری مطالعه روزانه — طراحی مینیمال، مدرن و هماهنگ با تم سروستان (بدون گرادیانت و با توازن عمودی کامل)
 */
export async function renderStudyStoryImage({ stats, student, theme }) {
  await ensureFont();
  const pal = buildPalette(theme);

  const W = 1080;
  const H = 1920;
  const canvas = newCanvas(W, H);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas در دسترس نیست');

  const vm = getViewModel();
  const scheduleCourses = vm?.scheduleCourses || [];

  // ۱. پس‌زمینه فلت متناسب با تم
  ctx.fillStyle = pal.base;
  ctx.fillRect(0, 0, W, H);

  // هاله نوری بسیار ملایم در مرکز پوستر
  const radGlow = ctx.createRadialGradient(W / 2, 580, 50, W / 2, 580, 560);
  radGlow.addColorStop(0, hexToRgba(pal.primary, pal.isLight ? 0.12 : 0.22));
  radGlow.addColorStop(1, hexToRgba(pal.base, 0));
  ctx.fillStyle = radGlow;
  ctx.fillRect(0, 0, W, H);

  // ۲. هدر برند سروستان در بالای پوستر
  const headerX = 50;
  const headerY = 56;
  const headerW = W - 100;
  const headerH = 116;

  ctx.fillStyle = pal.surface;
  roundRect(ctx, headerX, headerY, headerW, headerH, 24);
  ctx.fill();
  ctx.strokeStyle = pal.surface2;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // باکس آیکون رسمی سرو
  ctx.fillStyle = hexToRgba(pal.primary, 0.15);
  roundRect(ctx, headerX + 20, headerY + 18, 80, 80, 20);
  ctx.fill();
  drawSarvLogo(ctx, headerX + 60, headerY + 58, 48, pal.primary);

  // عنوان و تاریخ هدر
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = pal.content;
  ctx.font = 'bold 30px Arad, "Arad", sans-serif';
  ctx.fillText('سروستان · گزارش مطالعه و تمرکز', headerX + headerW - 28, headerY + 50);

  const todayFa = new Date().toLocaleDateString('fa-IR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  ctx.font = '17px Arad, "Arad", sans-serif';
  ctx.fillStyle = pal.muted;
  ctx.fillText(todayFa, headerX + headerW - 28, headerY + 88);

  // مشخصات دانشجو در کپسول شناور
  const studentName = student?.fullName || 'دانشجو';
  const majorText = student?.major ? ` · ${student.major}` : '';
  const infoPill = `${studentName}${majorText}`;
  ctx.font = 'bold 20px Arad, "Arad", sans-serif';
  const pillW = Math.min(W - 140, ctx.measureText(infoPill).width + 60);
  const pillH = 46;
  const pillY = 200;

  ctx.fillStyle = hexToRgba(pal.surface, pal.isLight ? 0.85 : 0.5);
  roundRect(ctx, (W - pillW) / 2, pillY, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(pal.surface2, 0.65);
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.content;
  ctx.fillText(infoPill, W / 2, pillY + 30);

  // ۳. بخش مرکزی: عدد بسیار درشت و چشم‌نواز مطالعه (مشابه استایل پوستر معدل)
  const heroCenterY = 470;

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.muted;
  ctx.font = 'bold 28px Arad, "Arad", sans-serif';
  ctx.fillText('مـیـزان مـطـالـعـه و تـمـرکـز امـروز', W / 2, heroCenterY - 110);

  const todayHrs = toFaDigits(stats?.todayHours || '۰');
  ctx.fillStyle = pal.isLight ? pal.primary : '#ffffff';
  ctx.font = 'bold 155px Arad, "Arad", sans-serif';
  ctx.fillText(todayHrs, W / 2, heroCenterY + 40);

  ctx.fillStyle = pal.muted;
  ctx.font = 'bold 26px Arad, "Arad", sans-serif';
  const todayMins = toFaDigits(stats?.todayMinutes || 0);
  ctx.fillText(`ساعت تمرکز خالص (معادل ${todayMins} دقیقه)`, W / 2, heroCenterY + 95);

  // کپسول وضعیت زیر عدد
  const badgeText = stats?.streak > 1
    ? `★ پیوستگی مطالعه: ${toFaDigits(stats.streak)} روز متوالی در اوج تمرکز ★`
    : '✓ تعهد به انجام تکالیف و آمادگی تحصیلی';
  ctx.font = 'bold 19px Arad, "Arad", sans-serif';
  const bw = ctx.measureText(badgeText).width + 48;
  const by = heroCenterY + 125;

  ctx.fillStyle = hexToRgba(pal.primary, pal.isLight ? 0.12 : 0.2);
  roundRect(ctx, (W - bw) / 2, by, bw, 42, 21);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(pal.primary, 0.35);
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = pal.primary;
  ctx.fillText(badgeText, W / 2, by + 28);

  // ۴. شبکه ۲×۲ کارت‌های کلیدی عملکرد (پیوستگی، ساعات کل، سشن‌ها، تسک‌ها)
  const gridY = 690;
  const colW = (W - 130) / 2;
  const rowH = 105;
  const gap = 20;

  const metrics = [
    {
      title: 'پیوستگی فعال',
      value: `${toFaDigits(stats?.streak ?? 0)} روز پیاپی`,
      sub: 'پیوستگی مداوم در مطالعه',
      tone: pal.accent,
      icon: '🔥',
    },
    {
      title: 'مجموع مطالعه کل ترم',
      value: `${toFaDigits(stats?.totalHours || '۰')} ساعت`,
      sub: 'زمان انباشته دانشگاهی',
      tone: pal.info,
      icon: '⏱',
    },
    {
      title: 'تعداد جلسات تمرکز',
      value: `${toFaDigits(stats?.totalSessions || 0)} نشست مطالعه`,
      sub: 'پومودورو و آزاد',
      tone: pal.primary,
      icon: '🎯',
    },
    {
      title: 'تکالیف تحویل‌شده',
      value: `${toFaDigits(stats?.totalTasksDone || 0)} تکلیف`,
      sub: `از مجموع ${toFaDigits(stats?.totalTasks || 0)} مورد`,
      tone: pal.success,
      icon: '✓',
    },
  ];

  metrics.forEach((m, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = col === 0 ? W - 50 - colW : 50;
    const y = gridY + row * (rowH + gap);

    ctx.fillStyle = pal.surface;
    roundRect(ctx, x, y, colW, rowH, 24);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(m.tone, pal.isLight ? 0.35 : 0.45);
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = m.tone;
    ctx.font = 'bold 24px Arad, "Arad", sans-serif';
    ctx.fillText(`${m.icon} ${m.value}`, x + colW - 22, y + 42);

    ctx.fillStyle = pal.content;
    ctx.font = 'bold 16px Arad, "Arad", sans-serif';
    ctx.fillText(m.title, x + colW - 22, y + 70);

    ctx.fillStyle = pal.muted;
    ctx.font = '13px Arad, "Arad", sans-serif';
    ctx.fillText(m.sub, x + colW - 22, y + 92);
  });

  // ۵. بخش تفکیک دروس و تکالیف ترم جاری (پرکننده متوازن نیمه دوم پوستر)
  const coursesStartY = 960;
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = pal.content;
  ctx.font = 'bold 28px Arad, "Arad", sans-serif';
  ctx.fillText('دروس و برنامه‌های تحصیلی نیمسال جاری:', W - 55, coursesStartY);

  // آماده‌سازی دروس: اگر سشنی ثبت شده باشد از byCourse، وگرنه از دروس رسمی برنامه بهستان
  let displayCourses = (stats?.byCourse || []).slice(0, 5);
  if (displayCourses.length < 4 && scheduleCourses.length > 0) {
    const existingNames = new Set(displayCourses.map((c) => c.name));
    for (const sc of scheduleCourses) {
      if (!existingNames.has(sc.name)) {
        displayCourses.push({
          name: sc.name,
          color: getToneForCourse(sc),
          totalMinutes: 0,
          sessionsCount: 0,
          professor: sc.professor,
          units: sc.units,
        });
      }
      if (displayCourses.length >= 5) break;
    }
  }

  let cardY = coursesStartY + 30;
  const courseCardH = 110;
  const courseCardGap = 16;

  for (const c of displayCourses.slice(0, 5)) {
    const rowTone = resolveTone(c.color || 'primary', pal);

    ctx.fillStyle = hexToRgba(pal.surface, pal.isLight ? 0.95 : 0.7);
    roundRect(ctx, 50, cardY, W - 100, courseCardH, 22);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(rowTone, pal.isLight ? 0.35 : 0.5);
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // نوار رنگی نشان درس
    ctx.fillStyle = rowTone;
    roundRect(ctx, W - 58, cardY + 18, 8, courseCardH - 36, 4);
    ctx.fill();

    // نام درس
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = pal.content;
    ctx.font = 'bold 26px Arad, "Arad", sans-serif';
    ctx.fillText(c.name, W - 85, cardY + 48);

    // استاد و مشخصات
    const subDesc = c.sessionsCount > 0
      ? `${toFaDigits(c.sessionsCount)} جلسه تمرکز ثبت‌شده`
      : c.professor ? `استاد: ${c.professor}${c.units ? ` · ${toFaDigits(c.units)} واحد` : ''}` : 'واحد فعال در برنامه هفتگی';
    ctx.font = '15px Arad, "Arad", sans-serif';
    ctx.fillStyle = pal.muted;
    ctx.fillText(subDesc, W - 85, cardY + 84);

    // مدت زمان یا برچسب
    ctx.textAlign = 'left';
    if (c.totalMinutes > 0) {
      const cHrs = toFaDigits((c.totalMinutes / 60).toFixed(1));
      ctx.fillStyle = rowTone;
      ctx.font = 'bold 26px Arad, "Arad", sans-serif';
      ctx.fillText(`${cHrs} ساعت`, 85, cardY + 62);
    } else {
      ctx.fillStyle = pal.muted;
      ctx.font = 'bold 16px Arad, "Arad", sans-serif';
      ctx.fillText('آماده برای تمرکز', 85, cardY + 62);
    }

    cardY += courseCardH + courseCardGap;
  }

  // ۶. نوار فوتر مدرن با لوگوی رسمی سرو
  const footerX = 50;
  const footerW = W - 100;
  const footerY = 1790;
  const footerH = 68;

  ctx.fillStyle = pal.surface;
  roundRect(ctx, footerX, footerY, footerW, footerH, 20);
  ctx.fill();
  ctx.strokeStyle = pal.surface2;
  ctx.lineWidth = 1;
  ctx.stroke();

  const footerBrand = 'ساخته‌شده با سروستان · mjb4khshi.github.io/sarvestan';
  ctx.font = 'bold 18px Arad, "Arad", sans-serif';
  ctx.fillStyle = pal.content;
  ctx.textAlign = 'center';
  ctx.fillText(footerBrand, W / 2, footerY + 41);

  drawSarvLogo(
    ctx,
    W / 2 + ctx.measureText(footerBrand).width / 2 + 24,
    footerY + footerH / 2,
    22,
    pal.primary
  );

  return canvas;
}

/**
 * پوستر افقی باکیفیت و گرافیکی چارت تحصیلی و نقشه راه دوره (۱۹۲۰×۱۰۸۰ افقی)
 * پشتیبانی کامل از تمامی رشته‌ها با فلوچارت ورک‌فلو و خطوط جریان پیش‌نیازها
 */
function drawBlueprintBackground(ctx, W, H, pal) {
  ctx.fillStyle = pal.base;
  ctx.fillRect(0, 0, W, H);

  const g1 = ctx.createRadialGradient(W * 0.88, H * 0.08, 20, W * 0.88, H * 0.08, Math.max(W, H) * 0.52);
  g1.addColorStop(0, hexToRgba(pal.primary, pal.isLight ? 0.11 : 0.16));
  g1.addColorStop(1, 'transparent');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(W * 0.12, H * 0.9, 20, W * 0.12, H * 0.9, Math.max(W, H) * 0.48);
  g2.addColorStop(0, hexToRgba(pal.accent, pal.isLight ? 0.09 : 0.13));
  g2.addColorStop(1, 'transparent');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = hexToRgba(pal.content, 0.08);
  const step = 28;
  for (let x = step; x < W; x += step) {
    for (let y = step; y < H; y += step) {
      ctx.beginPath();
      ctx.arc(x, y, 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawVectorStatusIcon(ctx, kind, cx, cy, size, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.8, size * 0.16);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'passed') {
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.36, cy + size * 0.04);
    ctx.lineTo(cx - size * 0.08, cy + size * 0.32);
    ctx.lineTo(cx + size * 0.38, cy - size * 0.28);
    ctx.stroke();
  } else if (kind === 'enrolled') {
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.18, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'available') {
    const rOuter = size * 0.44;
    const rInner = size * 0.18;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? rOuter : rInner;
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    const bw = size * 0.62;
    const bh = size * 0.46;
    const bx = cx - bw / 2;
    const by = cy - size * 0.02;
    ctx.beginPath();
    ctx.arc(cx, by, size * 0.2, Math.PI, 0);
    ctx.stroke();
    roundRect(ctx, bx, by, bw, bh, 3);
    ctx.fill();
  }
  ctx.restore();
}

function drawCircularProgressRing(ctx, cx, cy, r, lineW, pct, pal, centerMain, centerSub) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = hexToRgba(pal.content, 0.12);
  ctx.lineWidth = lineW;
  ctx.stroke();

  const clamped = Math.max(0, Math.min(100, pct));
  if (clamped > 0) {
    const grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    grad.addColorStop(0, pal.primary);
    grad.addColorStop(1, pal.accent);
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * clamped) / 100);
    ctx.strokeStyle = grad;
    ctx.lineWidth = lineW;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.content;
  ctx.font = `900 ${Math.round(r * 0.48)}px Arad, "Arad", sans-serif`;
  ctx.fillText(centerMain, cx, cy + r * 0.1);

  if (centerSub) {
    ctx.fillStyle = pal.muted;
    ctx.font = `bold ${Math.round(r * 0.22)}px Arad, "Arad", sans-serif`;
    ctx.fillText(centerSub, cx, cy + r * 0.42);
  }
  ctx.restore();
}

function wrapCourseTitle(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines = [];
  let current = '';
  for (let i = 0; i < words.length; i++) {
    const next = current ? `${current} ${words[i]}` : words[i];
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        let trimmed = rest;
        while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
          trimmed = trimmed.slice(0, -1).trim();
        }
        lines.push(ctx.measureText(rest).width <= maxWidth ? rest : `${trimmed}…`);
        return lines;
      }
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function getCourseVisualStatus(course, pal) {
  const st = course?.eligibilityStatus || course?.status;
  if (st === 'passed' || course?.isPassed) {
    return { kind: 'passed', color: '#10b981', label: 'گذرانده' };
  }
  if (st === 'enrolled' || course?.isEnrolled) {
    return { kind: 'enrolled', color: pal.accent, label: 'ترم جاری' };
  }
  if (st === 'available' || st === 'available_with_coreq' || st === 'available_via_failed_prereq') {
    return { kind: 'available', color: pal.primary, label: 'مجاز ترم بعد' };
  }
  return { kind: 'locked', color: pal.muted, label: 'قفل' };
}

function renderCurriculumStoryPoster({ pal, curriculumState, student, anonymous }) {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  drawBlueprintBackground(ctx, W, H, pal);

  const PAD = 64;
  const INNER_W = W - PAD * 2;
  const passedCredits = curriculumState?.passedCredits ?? 0;
  const outsidePassedCredits = curriculumState?.outsidePassedCredits ?? 0;
  const enrolledCredits = curriculumState?.enrolledCredits ?? 0;
  const remainingCredits = curriculumState?.remainingCredits ?? 0;
  const totalCredits = curriculumState?.totalCredits ?? (passedCredits + enrolledCredits + remainingCredits);
  const progressPercent = curriculumState?.progressPercent ?? 0;
  const availableCount = curriculumState?.availableCount ?? 0;

  const sMajor = student?.major || curriculumState?.degreeTitle || 'برنامه آموزشی دانشجو';
  const sUni = curriculumState?.university || getUniversityName();
  const sName = anonymous ? '' : (student?.fullName || curriculumState?.studentName || '');
  const sGpa = anonymous ? '' : (student?.gpa ?? curriculumState?.gpa ?? '');

  // ۱. هدر استوری
  drawSarvLogo(ctx, W - PAD - 34, 96, 36, pal.primary);
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = pal.content;
  ctx.font = '900 34px Arad, "Arad", sans-serif';
  ctx.fillText('سروستان · نقشه مسیر تحصیلی', W - PAD - 84, 94);
  ctx.fillStyle = pal.muted;
  ctx.font = 'bold 20px Arad, "Arad", sans-serif';
  ctx.fillText(sUni, W - PAD - 84, 128);

  ctx.fillStyle = hexToRgba(pal.surface, pal.isLight ? 0.92 : 0.72);
  roundRect(ctx, PAD, 168, INNER_W, anonymous ? 104 : 136, 28);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(pal.primary, 0.25);
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = pal.content;
  ctx.font = '900 28px Arad, "Arad", sans-serif';
  ctx.fillText(sMajor, W / 2, 222);

  if (!anonymous && (sName || sGpa)) {
    ctx.fillStyle = pal.primary;
    ctx.font = 'bold 20px Arad, "Arad", sans-serif';
    const metaParts = [sName, sGpa ? `معدل کل: ${toFaDigits(sGpa)}` : null].filter(Boolean);
    ctx.fillText(metaParts.join('  ·  '), W / 2, 266);
  }

  // ۲. حلقه پیشرفت بزرگ + ۳ کارت آمار
  const ringY = anonymous ? 470 : 495;
  drawCircularProgressRing(
    ctx,
    W / 2,
    ringY,
    132,
    20,
    progressPercent,
    pal,
    `${toFaDigits(progressPercent)}٪`,
    `${toFaDigits(passedCredits)} از ${toFaDigits(totalCredits)} واحد`,
  );

  if (outsidePassedCredits > 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.muted;
    ctx.font = 'bold 17px Arad, "Arad", sans-serif';
    ctx.fillText(`پاس‌شده شامل ${toFaDigits(outsidePassedCredits)} واحد خارج از برنامه`, W / 2, ringY + 168);
  }

  const statY = ringY + (outsidePassedCredits > 0 ? 198 : 172);
  const statW = (INNER_W - 36) / 3;
  const stats = [
    { label: 'ترم جاری', val: `${toFaDigits(enrolledCredits)} واحد`, color: pal.accent },
    { label: 'مجاز ترم بعد', val: `${toFaDigits(availableCount)} درس`, color: pal.primary },
    { label: 'باقیمانده', val: `${toFaDigits(remainingCredits)} واحد`, color: pal.content },
  ];
  stats.forEach((st, idx) => {
    const sx = W - PAD - (idx + 1) * statW - idx * 18;
    ctx.fillStyle = hexToRgba(pal.surface, pal.isLight ? 0.92 : 0.72);
    roundRect(ctx, sx, statY, statW, 110, 24);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(st.color, 0.3);
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = pal.muted;
    ctx.font = 'bold 17px Arad, "Arad", sans-serif';
    ctx.fillText(st.label, sx + statW / 2, statY + 40);

    ctx.fillStyle = st.color;
    ctx.font = '900 28px Arad, "Arad", sans-serif';
    ctx.fillText(st.val, sx + statW / 2, statY + 82);
  });

  // ۳. میله‌های پیشرفت دسته‌بندی‌های اصلی
  const cats = (curriculumState?.categories || [])
    .filter((c) => !c.isOutside && (c.minUnits || 0) > 0)
    .slice(0, 6);
  let curY = statY + 148;
  ctx.textAlign = 'right';
  ctx.fillStyle = pal.content;
  ctx.font = '900 23px Arad, "Arad", sans-serif';
  ctx.fillText('پیشرفت سرفصل‌های مصوب', W - PAD, curY);
  curY += 26;

  cats.forEach((cat) => {
    const maxU = cat.minUnits || cat.maxUnits || 1;
    const pU = cat.passedUnits || 0;
    const pct = Math.min(1, pU / maxU);

    ctx.fillStyle = hexToRgba(pal.surface, pal.isLight ? 0.85 : 0.6);
    roundRect(ctx, PAD, curY, INNER_W, 56, 16);
    ctx.fill();

    ctx.textAlign = 'right';
    ctx.fillStyle = pal.content;
    ctx.font = 'bold 18px Arad, "Arad", sans-serif';
    ctx.fillText(cat.name || cat.title, W - PAD - 20, curY + 26);

    ctx.textAlign = 'left';
    ctx.fillStyle = pal.primary;
    ctx.font = '900 17px Arad, "Arad", sans-serif';
    ctx.fillText(`${toFaDigits(pU)} / ${toFaDigits(maxU)}`, PAD + 20, curY + 26);

    const barX = PAD + 20;
    const barW = INNER_W - 40;
    const barY = curY + 38;
    ctx.fillStyle = hexToRgba(pal.content, 0.12);
    roundRect(ctx, barX, barY, barW, 8, 4);
    ctx.fill();
    if (pct > 0) {
      ctx.fillStyle = pct >= 1 ? '#10b981' : pal.primary;
      roundRect(ctx, barX + barW * (1 - pct), barY, Math.max(12, barW * pct), 8, 4);
      ctx.fill();
    }
    curY += 66;
  });

  // ۴. تایم‌لاین عمودی مسیر بحرانی تا فارغ‌التحصیلی
  const critCodes = curriculumState?.graph?.criticalPathCodes || [];
  const coursesByCode = curriculumState?.coursesByCode || {};
  const critCourses = critCodes
    .map((code) => coursesByCode[code])
    .filter(Boolean)
    .slice(0, 6);

  if (critCourses.length > 0 && curY < 1680) {
    curY += 22;
    ctx.textAlign = 'right';
    ctx.fillStyle = pal.content;
    ctx.font = '900 23px Arad, "Arad", sans-serif';
    ctx.fillText('مسیر بحرانی تا فارغ‌التحصیلی', W - PAD, curY);
    curY += 32;

    const lineX = W - PAD - 34;
    const rowH = Math.min(72, Math.floor((1760 - curY) / Math.max(1, critCourses.length)));
    if (critCourses.length > 1) {
      ctx.save();
      ctx.strokeStyle = hexToRgba(pal.accent, 0.65);
      ctx.lineWidth = 4;
      ctx.shadowColor = pal.accent;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(lineX, curY + 20);
      ctx.lineTo(lineX, curY + (critCourses.length - 1) * rowH + 20);
      ctx.stroke();
      ctx.restore();
    }

    critCourses.forEach((c, idx) => {
      const cy = curY + idx * rowH + 20;
      const stVis = getCourseVisualStatus(c, pal);

      ctx.beginPath();
      ctx.arc(lineX, cy, 13, 0, Math.PI * 2);
      ctx.fillStyle = pal.base;
      ctx.fill();
      ctx.strokeStyle = stVis.color;
      ctx.lineWidth = 3;
      ctx.stroke();
      drawVectorStatusIcon(ctx, stVis.kind, lineX, cy, 13, stVis.color);

      ctx.fillStyle = hexToRgba(pal.surface, pal.isLight ? 0.9 : 0.72);
      roundRect(ctx, PAD, cy - 22, INNER_W - 64, 44, 14);
      ctx.fill();

      ctx.textAlign = 'right';
      ctx.fillStyle = pal.content;
      ctx.font = 'bold 18px Arad, "Arad", sans-serif';
      ctx.fillText(toPersianCourseName(c.name), lineX - 36, cy + 6);

      ctx.textAlign = 'left';
      ctx.fillStyle = stVis.color;
      ctx.font = 'bold 15px Arad, "Arad", sans-serif';
      ctx.fillText(`${toFaDigits(c.units || 0)} واحد · ${stVis.label}`, PAD + 16, cy + 5);
    });
  }

  // ۵. فوتر برندینگ سروستان
  drawSarvLogo(ctx, W - PAD - 22, H - 56, 22, pal.primary);
  ctx.textAlign = 'right';
  ctx.fillStyle = pal.content;
  ctx.font = '900 20px Arad, "Arad", sans-serif';
  ctx.fillText('سروستان · دستیار هوشمند دانشجو', W - PAD - 56, H - 49);

  ctx.textAlign = 'left';
  ctx.fillStyle = pal.muted;
  ctx.font = 'bold 17px Arad, "Arad", sans-serif';
  ctx.fillText(sUni, PAD, H - 49);

  return canvas;
}

/**
 * پوستر چارت تحصیلی با دو حالت:
 * - 'blueprint': نقشه گراف مهندسی افقی بر پایه DAG واقعی (پیش‌فرض)
 * - 'story': کارت استوری ۹:۱۶ عمودی (۱۰۸۰×۱۹۲۰)
 */
export async function renderCurriculumPoster({ theme, curriculumState, student, options = {} }) {
  await ensureFont();
  const pal = buildPalette(theme);
  const layout = options?.layout === 'story' ? 'story' : 'blueprint';
  const anonymous = Boolean(options?.anonymous);
  const highlightCritical = options?.highlightCritical !== false;

  if (layout === 'story') {
    return renderCurriculumStoryPoster({ pal, curriculumState, student, anonymous });
  }

  const graph = curriculumState?.graph || null;
  const coursesByCode = curriculumState?.coursesByCode || {};
  const allEdges = Array.isArray(graph?.edges) ? graph.edges : [];
  const criticalSet = new Set(highlightCritical ? (graph?.criticalPathCodes || []) : []);

  const degreeMap = new Map();
  for (const e of allEdges) {
    degreeMap.set(e.from, (degreeMap.get(e.from) || 0) + 1);
    degreeMap.set(e.to, (degreeMap.get(e.to) || 0) + 1);
  }

  const rawLayers =
    Array.isArray(graph?.dagLayers) && graph.dagLayers.length
      ? graph.dagLayers.map((codes) => codes.map((c) => coursesByCode[c]).filter(Boolean))
      : computeTopologicalStages(curriculumState?.allCourses || []).map((st) => st.courses || []);

  const hasAnyEdges = allEdges.length > 0;
  const independentCourses = [];
  const seenInd = new Set();
  const connectedLayers = [];

  for (const layerCourses of rawLayers) {
    const conn = [];
    for (const c of layerCourses) {
      const code = String(c?.code || '');
      if (hasAnyEdges && (degreeMap.get(code) || 0) === 0) {
        if (!seenInd.has(code)) {
          seenInd.add(code);
          independentCourses.push(c);
        }
      } else {
        conn.push(c);
      }
    }
    if (conn.length > 0) connectedLayers.push(conn);
  }

  if (connectedLayers.length === 0 && independentCourses.length > 0) {
    const perCol = 7;
    for (let i = 0; i < independentCourses.length; i += perCol) {
      connectedLayers.push(independentCourses.slice(i, i + perCol));
    }
    independentCourses.length = 0;
  }

  // مرتب‌سازی Barycenter درون هر لایه برای کمینه‌سازی برخورد خطوط
  const parentsOf = new Map();
  for (const e of allEdges) {
    if (!parentsOf.has(e.to)) parentsOf.set(e.to, []);
    parentsOf.get(e.to).push(e.from);
  }
  const layerOrderIndex = new Map();
  if (connectedLayers[0]) {
    connectedLayers[0].forEach((c, idx) => layerOrderIndex.set(String(c.code), idx));
  }
  for (let l = 1; l < connectedLayers.length; l++) {
    connectedLayers[l].sort((a, b) => {
      const avgParent = (code) => {
        const ps = (parentsOf.get(code) || []).filter((p) => layerOrderIndex.has(p));
        if (!ps.length) return Number.MAX_SAFE_INTEGER;
        return ps.reduce((s, p) => s + layerOrderIndex.get(p), 0) / ps.length;
      };
      return avgParent(String(a.code)) - avgParent(String(b.code));
    });
    connectedLayers[l].forEach((c, idx) => layerOrderIndex.set(String(c.code), idx));
  }

  // ابعاد هوشمند بوم
  const layerCount = Math.max(1, connectedLayers.length);
  const W = Math.max(2100, Math.min(2800, 320 + layerCount * 290));
  const MARGIN = 48;
  const CONTENT_W = W - MARGIN * 2;
  const HEADER_H = 148;
  const CARD_H = 104;
  const CARD_GAP = 16;
  const maxNodes = Math.max(1, ...connectedLayers.map((l) => l.length));
  const GRAPH_TOP = 24 + HEADER_H + 34;
  const GRAPH_H = maxNodes * (CARD_H + CARD_GAP) + 56;
  const IND_COLS = 6;
  const IND_ROWS = independentCourses.length ? Math.ceil(independentCourses.length / IND_COLS) : 0;
  const IND_H = IND_ROWS > 0 ? IND_ROWS * 50 + 76 : 0;
  const FOOTER_H = 68;
  const H = Math.max(1350, GRAPH_TOP + GRAPH_H + (IND_H ? IND_H + 22 : 0) + FOOTER_H + 40);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  drawBlueprintBackground(ctx, W, H, pal);

  const passedCredits = curriculumState?.passedCredits ?? 0;
  const outsidePassedCredits = curriculumState?.outsidePassedCredits ?? 0;
  const enrolledCredits = curriculumState?.enrolledCredits ?? 0;
  const remainingCredits = curriculumState?.remainingCredits ?? 0;
  const totalCredits = curriculumState?.totalCredits ?? (passedCredits + enrolledCredits + remainingCredits);
  const progressPercent = curriculumState?.progressPercent ?? 0;
  const availableCount = curriculumState?.availableCount ?? 0;

  const sMajor = student?.major || curriculumState?.degreeTitle || 'برنامه آموزشی دانشجو';
  const sUni = curriculumState?.university || getUniversityName();
  const sName = anonymous ? '' : (student?.fullName || curriculumState?.studentName || '');
  const sId = anonymous ? '' : (student?.studentId || curriculumState?.studentId || '');
  const sGpa = anonymous ? '' : (student?.gpa ?? curriculumState?.gpa ?? '');

  // هدر ادیتوریال Blueprint
  const headerY = 24;
  ctx.fillStyle = hexToRgba(pal.surface, pal.isLight ? 0.94 : 0.75);
  roundRect(ctx, MARGIN, headerY, CONTENT_W, HEADER_H, 24);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(pal.primary, 0.28);
  ctx.lineWidth = 1.4;
  ctx.stroke();

  drawSarvLogo(ctx, W - MARGIN - 46, headerY + 52, 38, pal.primary);
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = pal.content;
  ctx.font = '900 30px Arad, "Arad", sans-serif';
  ctx.fillText(sName || sMajor, W - MARGIN - 96, headerY + 48);

  ctx.fillStyle = pal.primary;
  ctx.font = 'bold 17px Arad, "Arad", sans-serif';
  const infoParts = [
    sName ? sMajor : null,
    sUni,
    sId ? `شماره دانشجویی: ${toFaDigits(sId)}` : null,
    sGpa ? `معدل: ${toFaDigits(sGpa)}` : null,
  ].filter(Boolean);
  ctx.fillText(infoParts.join('  ·  '), W - MARGIN - 96, headerY + 80);

  ctx.fillStyle = pal.muted;
  ctx.font = 'bold 14px Arad, "Arad", sans-serif';
  ctx.fillText('نقشه مهندسی چارت تحصیلی و زنجیره پیش‌نیازها', W - MARGIN - 96, headerY + 112);

  const ringCx = MARGIN + 78;
  const ringCy = headerY + HEADER_H / 2;
  drawCircularProgressRing(
    ctx,
    ringCx,
    ringCy,
    48,
    9,
    progressPercent,
    pal,
    `${toFaDigits(progressPercent)}٪`,
    `${toFaDigits(passedCredits)} واحد`,
  );

  const statItems = [
    { label: 'واحد مصوب', val: toFaDigits(totalCredits), color: pal.content },
    {
      label: 'گذرانده',
      val: toFaDigits(passedCredits),
      sub: outsidePassedCredits > 0 ? `شامل ${toFaDigits(outsidePassedCredits)} و خارج برنامه` : '',
      color: '#10b981',
    },
    { label: 'ترم جاری', val: toFaDigits(enrolledCredits), color: pal.accent },
    { label: 'باقیمانده', val: toFaDigits(remainingCredits), color: pal.muted },
    { label: 'مجاز ترم بعد', val: `${toFaDigits(availableCount)} درس`, color: pal.primary },
  ];
  let statX = ringCx + 80;
  statItems.forEach((st) => {
    const sw = st.sub ? 185 : 132;
    ctx.fillStyle = hexToRgba(pal.base, pal.isLight ? 0.72 : 0.55);
    roundRect(ctx, statX, headerY + 26, sw, HEADER_H - 52, 16);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(st.color, 0.25);
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = pal.muted;
    ctx.font = 'bold 13px Arad, "Arad", sans-serif';
    ctx.fillText(st.label, statX + sw / 2, headerY + 52);

    ctx.fillStyle = st.color;
    ctx.font = '900 24px Arad, "Arad", sans-serif';
    ctx.fillText(st.val, statX + sw / 2, headerY + 86);

    if (st.sub) {
      ctx.fillStyle = pal.muted;
      ctx.font = 'bold 11px Arad, "Arad", sans-serif';
      ctx.fillText(st.sub, statX + sw / 2, headerY + 108);
    }
    statX += sw + 14;
  });

  // مختصات ستون‌ها و کارت‌های گراف
  const colGap = 48;
  const colW = Math.min(255, Math.floor((CONTENT_W - (layerCount - 1) * colGap) / layerCount));
  const totalGraphW = layerCount * colW + (layerCount - 1) * colGap;
  const graphStartRight = W - MARGIN - Math.max(0, (CONTENT_W - totalGraphW) / 2);

  const nodePos = new Map();
  const inDegreeDrawn = new Set();
  const outDegreeDrawn = new Set();

  connectedLayers.forEach((layerCourses, lIdx) => {
    const colX = graphStartRight - (lIdx + 1) * colW - lIdx * colGap;
    ctx.fillStyle = hexToRgba(pal.surface, 0.85);
    roundRect(ctx, colX, GRAPH_TOP, colW, 38, 12);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.content;
    ctx.font = '900 15px Arad, "Arad", sans-serif';
    ctx.fillText(`لایه ${toFaDigits(lIdx + 1)} (${toFaDigits(layerCourses.length)})`, colX + colW / 2, GRAPH_TOP + 24);

    layerCourses.forEach((c, nIdx) => {
      const ny = GRAPH_TOP + 52 + nIdx * (CARD_H + CARD_GAP);
      nodePos.set(String(c.code), {
        x: colX,
        y: ny,
        w: colW,
        h: CARD_H,
        course: c,
      });
    });
  });

  allEdges.forEach((e) => {
    if (nodePos.has(e.from) && nodePos.has(e.to)) {
      outDegreeDrawn.add(e.from);
      inDegreeDrawn.add(e.to);
    }
  });

  // رسم خطوط جریان
  const drawEdgeCurve = (e, isCrit) => {
    const p1 = nodePos.get(e.from);
    const p2 = nodePos.get(e.to);
    if (!p1 || !p2) return;

    const x1 = p1.x;
    const y1 = p1.y + p1.h / 2;
    const x2 = p2.x + p2.w;
    const y2 = p2.y + p2.h / 2;
    const dx = Math.abs(x1 - x2) * 0.45;

    ctx.save();
    ctx.beginPath();
    if (x1 >= x2 - 8) {
      ctx.moveTo(x1, y1);
      ctx.bezierCurveTo(x1 - dx, y1, x2 + dx, y2, x2, y2);
    } else {
      ctx.moveTo(p1.x + p1.w, y1);
      ctx.bezierCurveTo(p1.x + p1.w + dx, y1, p2.x - dx, y2, p2.x, y2);
    }

    if (e.kind === 'coreq' || e.kind === 'coreq_on_fail') {
      ctx.setLineDash([7, 5]);
      ctx.strokeStyle = hexToRgba('#38bdf8', 0.72);
      ctx.lineWidth = 2;
    } else if (isCrit) {
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 3.2;
      ctx.shadowColor = pal.accent;
      ctx.shadowBlur = 10;
    } else {
      ctx.strokeStyle = hexToRgba(pal.primary, 0.34);
      ctx.lineWidth = 1.7;
    }
    ctx.stroke();
    ctx.restore();
  };

  allEdges.forEach((e) => {
    const isCrit = highlightCritical && criticalSet.has(e.from) && criticalSet.has(e.to) && e.kind === 'prereq';
    if (!isCrit) drawEdgeCurve(e, false);
  });
  allEdges.forEach((e) => {
    const isCrit = highlightCritical && criticalSet.has(e.from) && criticalSet.has(e.to) && e.kind === 'prereq';
    if (isCrit) drawEdgeCurve(e, true);
  });

  // رسم کارت گره‌ها و پورت‌های اتصال
  nodePos.forEach((pos, code) => {
    const c = pos.course;
    const vis = getCourseVisualStatus(c, pal);
    const isCrit = highlightCritical && criticalSet.has(code);

    ctx.save();
    if (isCrit) {
      ctx.shadowColor = hexToRgba(pal.accent, 0.45);
      ctx.shadowBlur = 14;
    }
    ctx.fillStyle = hexToRgba(pal.surface, pal.isLight ? 0.96 : 0.84);
    roundRect(ctx, pos.x, pos.y, pos.w, pos.h, 16);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = isCrit ? pal.accent : hexToRgba(vis.color, 0.48);
    ctx.lineWidth = isCrit ? 2.2 : 1.3;
    roundRect(ctx, pos.x, pos.y, pos.w, pos.h, 16);
    ctx.stroke();

    ctx.fillStyle = vis.color;
    roundRect(ctx, pos.x + pos.w - 6, pos.y + 10, 4, pos.h - 20, 2);
    ctx.fill();

    if (inDegreeDrawn.has(code)) {
      ctx.beginPath();
      ctx.arc(pos.x + pos.w, pos.y + pos.h / 2, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = isCrit ? pal.accent : pal.primary;
      ctx.fill();
    }
    if (outDegreeDrawn.has(code)) {
      ctx.beginPath();
      ctx.arc(pos.x, pos.y + pos.h / 2, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = isCrit ? pal.accent : pal.primary;
      ctx.fill();
    }

    drawVectorStatusIcon(ctx, vis.kind, pos.x + pos.w - 22, pos.y + 24, 15, vis.color);

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = pal.content;
    ctx.font = '900 13.5px Arad, "Arad", sans-serif';
    const titleLines = wrapCourseTitle(ctx, toPersianCourseName(c.name), pos.w - 58, 2);
    titleLines.forEach((ln, li) => {
      ctx.fillText(ln, pos.x + pos.w - 38, pos.y + 27 + li * 19);
    });

    ctx.textAlign = 'right';
    ctx.fillStyle = pal.muted;
    ctx.font = 'bold 11.5px Arad, "Arad", sans-serif';
    ctx.fillText(`${toFaDigits(c.units || 0)} واحد`, pos.x + pos.w - 16, pos.y + pos.h - 14);

    if (isCrit) {
      ctx.textAlign = 'center';
      ctx.fillStyle = pal.accent;
      ctx.font = '900 10.5px Arad, "Arad", sans-serif';
      ctx.fillText('مسیر بحرانی', pos.x + pos.w / 2, pos.y + pos.h - 14);
    }

    if (vis.kind === 'passed' && c.bestGrade != null && !anonymous) {
      const gText = toFaDigits(c.bestGrade);
      ctx.fillStyle = hexToRgba('#10b981', 0.16);
      roundRect(ctx, pos.x + 12, pos.y + pos.h - 30, 44, 21, 7);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#10b981';
      ctx.font = '900 11.5px Arad, "Arad", sans-serif';
      ctx.fillText(gText, pos.x + 34, pos.y + pos.h - 15);
    }
  });

  // نوار دروس مستقل و عمومی (درجه ۰ — بدون حذف هیچ درسی)
  if (independentCourses.length > 0) {
    const indY = GRAPH_TOP + GRAPH_H;
    ctx.fillStyle = hexToRgba(pal.surface, pal.isLight ? 0.9 : 0.65);
    roundRect(ctx, MARGIN, indY, CONTENT_W, IND_H, 20);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(pal.content, 0.12);
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillStyle = pal.content;
    ctx.font = '900 16px Arad, "Arad", sans-serif';
    ctx.fillText(`دروس مستقل و عمومی (${toFaDigits(independentCourses.length)})`, W - MARGIN - 24, indY + 32);

    const chipGap = 12;
    const chipW = Math.floor((CONTENT_W - 48 - (IND_COLS - 1) * chipGap) / IND_COLS);
    independentCourses.forEach((c, idx) => {
      const row = Math.floor(idx / IND_COLS);
      const col = idx % IND_COLS;
      const cx = W - MARGIN - 24 - (col + 1) * chipW - col * chipGap;
      const cy = indY + 50 + row * 50;
      const vis = getCourseVisualStatus(c, pal);

      ctx.fillStyle = hexToRgba(pal.base, pal.isLight ? 0.85 : 0.6);
      roundRect(ctx, cx, cy, chipW, 38, 11);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(vis.color, 0.45);
      ctx.lineWidth = 1.1;
      ctx.stroke();

      drawVectorStatusIcon(ctx, vis.kind, cx + chipW - 16, cy + 19, 12, vis.color);
      ctx.textAlign = 'right';
      ctx.fillStyle = pal.content;
      ctx.font = 'bold 12px Arad, "Arad", sans-serif';
      const label = wrapCourseTitle(ctx, toPersianCourseName(c.name), chipW - 70, 1)[0];
      ctx.fillText(label, cx + chipW - 30, cy + 23);

      ctx.textAlign = 'left';
      ctx.fillStyle = pal.muted;
      ctx.font = 'bold 11px Arad, "Arad", sans-serif';
      ctx.fillText(toFaDigits(c.units || 0), cx + 10, cy + 23);
    });
  }

  // فوتر با راهنمای وکتور وضعیت و برندینگ سروستان
  const footerY = H - MARGIN - FOOTER_H + 18;
  ctx.fillStyle = hexToRgba(pal.surface, pal.isLight ? 0.92 : 0.72);
  roundRect(ctx, MARGIN, footerY, CONTENT_W, FOOTER_H, 18);
  ctx.fill();

  const legends = [
    { kind: 'passed', label: 'گذرانده', color: '#10b981' },
    { kind: 'enrolled', label: 'ترم جاری', color: pal.accent },
    { kind: 'available', label: 'مجاز ترم بعد', color: pal.primary },
    { kind: 'locked', label: 'قفل', color: pal.muted },
  ];
  let legX = W - MARGIN - 28;
  legends.forEach((lg) => {
    drawVectorStatusIcon(ctx, lg.kind, legX - 8, footerY + FOOTER_H / 2, 14, lg.color);
    ctx.textAlign = 'right';
    ctx.fillStyle = lg.color;
    ctx.font = 'bold 14px Arad, "Arad", sans-serif';
    ctx.fillText(lg.label, legX - 24, footerY + FOOTER_H / 2 + 5);
    legX -= ctx.measureText(lg.label).width + 64;
  });

  drawSarvLogo(ctx, MARGIN + 28, footerY + FOOTER_H / 2, 20, pal.primary);
  ctx.textAlign = 'left';
  ctx.fillStyle = pal.content;
  ctx.font = 'bold 15px Arad, "Arad", sans-serif';
  ctx.fillText(`تولیدشده با سروستان · ${sUni}`, MARGIN + 56, footerY + FOOTER_H / 2 + 5);

  return canvas;
}


