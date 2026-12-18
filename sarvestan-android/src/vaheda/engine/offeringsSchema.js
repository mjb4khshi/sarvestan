/**
 * مدل استاندارد و یکپارچه دروس ارائه‌شده برای مینی‌اپ «واحدا» (Vaheda)
 * تمام دانشگاه‌ها از طریق آداپتور اختصاصی خود به این ساختار تبدیل می‌شوند.
 */

export const DAY_KEYS = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu'];

export const DAY_LABELS_FA = {
  sat: 'شنبه',
  sun: 'یکشنبه',
  mon: 'دوشنبه',
  tue: 'سه‌شنبه',
  wed: 'چهارشنبه',
  thu: 'پنج‌شنبه',
};

/**
 * نرمال‌سازی حروف عربی به فارسی، اعداد فارسی به انگلیسی و پاک‌سازی تگ‌های HTML
 */
export function normalizeFaText(input) {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&#x?[0-9a-f]+;/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/أ|إ|آ/g, (ch) => (ch === 'آ' ? 'آ' : 'ا'))
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ی')
    .replace(/\u200c+/g, '\u200c')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

export function normalizeForSearch(input) {
  return normalizeFaText(input)
    .replace(/\u200c/g, ' ')
    .replace(/آ/g, 'ا')
    .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * تبدیل ساعت HH:MM به دقیقه از ابتدای روز
 */
export function timeToMinutes(hhmm) {
  const m = String(hhmm || '').match(/(\d{1,2})\s*:\s*(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function minutesToTime(totalMin) {
  if (!Number.isFinite(totalMin)) return '';
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * تشخیص روز هفته از متن فارسی
 */
export function detectDayKey(text) {
  const norm = normalizeFaText(text).replace(/\u200c/g, ' ');
  if (/پنج\s*شنبه/.test(norm)) return 'thu';
  if (/چهار\s*شنبه/.test(norm)) return 'wed';
  if (/سه\s*شنبه/.test(norm)) return 'tue';
  if (/دو\s*شنبه/.test(norm)) return 'mon';
  if (/یک\s*شنبه/.test(norm)) return 'sun';
  if (/شنبه/.test(norm)) return 'sat';
  return null;
}

/**
 * استخراج اسلات‌های زمانی کلاس از متن استاندارد بهستان/گلستان
 * مثال: «درس(ت): شنبه 16:30-18:00 مکان: کلاس 307، درس(ت): چهارشنبه 16:30-18:00 مکان: کلاس 307»
 */
export function parseScheduleSlots(rawScheduleText) {
  const cleaned = normalizeFaText(rawScheduleText);
  if (!cleaned) return [];

  const segments = cleaned
    .split(/[،,\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const slots = [];
  for (const seg of segments) {
    const day = detectDayKey(seg);
    const timeMatch = seg.match(/(\d{1,2}\s*:\s*\d{2})\s*[-–تا]+\s*(\d{1,2}\s*:\s*\d{2})/);
    if (!day || !timeMatch) continue;

    let startMin = timeToMinutes(timeMatch[1]);
    let endMin = timeToMinutes(timeMatch[2]);
    if (startMin === null || endMin === null) continue;
    if (endMin < startMin) {
      const tmp = startMin;
      startMin = endMin;
      endMin = tmp;
    }

    let parity = 'all'; // 'all' | 'even' | 'odd'
    if (/\bزوج\b|\(ز\)|هفته\s*زوج/.test(seg)) parity = 'even';
    else if (/\bفرد\b|\(ف\)|هفته\s*فرد/.test(seg)) parity = 'odd';

    let sessionType = 'theory';
    if (/حل\s*تمرین|تمرین/.test(seg)) sessionType = 'ta';
    else if (/\(ع\)|عملی|آزمایشگاه|کارگاه/.test(seg)) sessionType = 'practical';

    let room = '';
    const roomMatch = seg.match(/مکان\s*:\s*(.+)$/);
    if (roomMatch) {
      room = roomMatch[1].trim();
    }

    slots.push({
      day,
      startMin,
      endMin,
      parity,
      sessionType,
      room,
    });
  }

  return slots;
}

/**
 * استخراج تاریخ و ساعت امتحان از متن بهستان
 * مثال: «تاریخ: 1405/10/23 ساعت: 08:00-10:30»
 */
export function parseExamInfo(rawExamText) {
  const cleaned = normalizeFaText(rawExamText);
  if (!cleaned) return null;

  const dateMatch = cleaned.match(/(14\d{2})\s*[/\-]\s*(\d{1,2})\s*[/\-]\s*(\d{1,2})/);
  const timeMatch = cleaned.match(/(\d{1,2}\s*:\s*\d{2})\s*[-–تا]+\s*(\d{1,2}\s*:\s*\d{2})/);
  if (!dateMatch && !timeMatch) return null;

  const date = dateMatch
    ? `${dateMatch[1]}/${String(Number(dateMatch[2])).padStart(2, '0')}/${String(Number(dateMatch[3])).padStart(2, '0')}`
    : '';

  let startMin = timeMatch ? timeToMinutes(timeMatch[1]) : null;
  let endMin = timeMatch ? timeToMinutes(timeMatch[2]) : null;
  if (startMin !== null && endMin !== null && endMin < startMin) {
    const tmp = startMin;
    startMin = endMin;
    endMin = tmp;
  }

  let room = '';
  const roomMatch = cleaned.match(/مکان\s*:\s*(.+)$/);
  if (roomMatch) room = roomMatch[1].trim();

  return {
    date,
    startMin,
    endMin,
    room,
    raw: cleaned,
  };
}

/**
 * تحلیل محدودیت اخذ (مثلاً C15 در گزارش ۱۰۲) جهت تشخیص مجاز بودن گروه برای دانشکده و مقطع دانشجو
 */
export function parseRestrictions(rawRestrictions) {
  const text = normalizeFaText(rawRestrictions);
  if (!text || text === 'ندارد' || text === 'بی اثر') {
    return {
      raw: text,
      allowedFaculties: [],
      allowedDegrees: [],
      hasExplicitFacultyLimit: false,
      hasExplicitDegreeLimit: false,
    };
  }

  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const faculties = new Set();
  const degrees = new Set();

  for (const line of lines) {
    const facMatches = line.matchAll(/دانشکده\s+([^،,;\n]+)/g);
    for (const m of facMatches) {
      const f = m[1].trim();
      if (f) faculties.add(f);
    }
    const degMatch = line.match(/مقطع\s+([^،,;\n]+)/);
    if (degMatch && degMatch[1].trim()) {
      degrees.add(degMatch[1].trim());
    }
  }

  return {
    raw: text,
    allowedFaculties: [...faculties],
    allowedDegrees: [...degrees],
    hasExplicitFacultyLimit: faculties.size > 0,
    hasExplicitDegreeLimit: degrees.size > 0,
  };
}

/**
 * بررسی اینکه آیا این گروه درسی طبق C15 و مقطع برای دانشجو مجاز است یا محدودیت دانشکده/مقطع دارد
 */
export function checkStudentRestrictionMatch(section, profile = null) {
  const r = section?.restrictions;
  if (!r || (!r.hasExplicitFacultyLimit && !r.hasExplicitDegreeLimit)) {
    return { allowed: true, reason: '' };
  }

  const studentFac = normalizeForSearch(profile?.faculty || profile?.department || '');
  const studentMajor = normalizeForSearch(profile?.major || '');
  const studentDeg = normalizeForSearch(profile?.degree || profile?.level || 'کارشناسی');

  let degreeOk = true;
  if (r.hasExplicitDegreeLimit && studentDeg) {
    const degList = r.allowedDegrees.map(normalizeForSearch);
    if (studentDeg.includes('ارشد')) {
      degreeOk = degList.some((d) => d.includes('ارشد'));
    } else if (studentDeg.includes('دکتر')) {
      degreeOk = degList.some((d) => d.includes('دکتر'));
    } else if (studentDeg.includes('کارشناسی')) {
      degreeOk = degList.some((d) => d.includes('کارشناسی') && !d.includes('ارشد'));
    }
  }

  let facultyOk = true;
  if (r.hasExplicitFacultyLimit && (studentFac || studentMajor)) {
    const facTokens = (studentFac || studentMajor)
      .replace(/دانشکده|مهندسی|علوم|گروه/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3);

    if (facTokens.length > 0) {
      facultyOk = r.allowedFaculties.some((af) => {
        const normAf = normalizeForSearch(af);
        return facTokens.some((tok) => normAf.includes(tok));
      });
    }
  }

  if (!degreeOk) {
    return {
      allowed: false,
      reason: `مخصوص مقطع ${r.allowedDegrees.join(' / ')}`,
    };
  }
  if (!facultyOk) {
    return {
      allowed: false,
      reason: `محدودیت دانشکده: ${r.allowedFaculties.join('، ')}`,
    };
  }
  return { allowed: true, reason: '' };
}

/**
 * دسته‌بندی خودکار نوع دانشکده ارائه‌دهنده برای چیپ‌های فیلتر سریع
 */
export function classifyOfferingBucket(facultyName = '', deptName = '', courseName = '') {
  const combined = normalizeForSearch(`${facultyName} ${deptName} ${courseName}`);
  if (/آموزش های عمومی|معارف|اندیشه|انقلاب|تاریخ اسلام|تفسیر|اخلاق|تربیت بدنی|ورزش|زبان عمومی|ادبیات فارسی|دانش خانواده/.test(combined)) {
    return 'general';
  }
  if (/^(ریاضی|فیزیک|شیمی)\b|دانشکده (ریاضی|فیزیک|شیمی)|ریاضی عمومی|معادلات دیفرانسیل|فیزیک (1|2|۱|۲)|شیمی عمومی/.test(combined)) {
    return 'basic';
  }
  return 'specialized';
}

/**
 * ساخت شناسه یکتای پایدار برای هر گروه درسی
 */
export function makeSectionId(code, group) {
  const c = String(code || '').replace(/\D/g, '') || String(code || '').trim();
  const g = String(group || '01').trim();
  return `${c}_${g}`;
}
