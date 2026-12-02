/**
 * پارسرهای مشترک و بدون وابستگی گزارش‌های ۲۸۴ و ۱۰۷ بهستان
 * این فایل منبع حقیقت واحد برای وب، اندروید و اسکریپت sync افزونه (behestanInterceptor.js) است.
 * ⚠️ برای سازگاری کامل با تولید خودکار نسخهٔ اینترسپتور، هیچ import خارجی اضافه نکنید.
 */

export function decodeXmlEntities(s) {
  if (!s) return '';
  return String(s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x0D;/g, ' ')
    .replace(/&#\d+;/g, ' ')
    .replace(/&nbsp;/g, ' ');
}

export function cleanReportHtml(str) {
  if (!str) return '';
  return decodeXmlEntities(str)
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<title\b[\s\S]*?<\/title>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ۀ/g, 'ه')
    .trim();
}

export function toAsciiDigits(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

export function normalizePersianRuleText(str) {
  if (!str) return '';
  return toAsciiDigits(cleanReportHtml(str))
    .replace(/\u200c/g, ' ')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeReportCourseName(name) {
  if (!name) return '';
  return String(name)
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ـ/g, '')
    .replace(/^(?:ورود\s*به\s*)?فضای\s*مجازی(?:\s*درس)?\s*[:\-–—]?\s*/gi, '')
    .replace(/^کلاس\s*[:\-–—]\s*/gi, '')
    .replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseXmlGridRows(xmlStr) {
  if (!xmlStr || typeof xmlStr !== 'string') return [];
  const rows = [];
  const rowRe = /<row\s+([^>]*?)\/?>/gi;
  let match;
  while ((match = rowRe.exec(xmlStr)) !== null) {
    const attrs = {};
    const attrRe = /(\w+)="([^"]*)"/g;
    let am;
    while ((am = attrRe.exec(match[1])) !== null) {
      attrs[am[1]] = decodeXmlEntities(am[2]);
    }
    rows.push(attrs);
  }
  return rows;
}

export function extractCourseCodeDigits(raw) {
  const s = toAsciiDigits(cleanReportHtml(raw || ''));
  const m = s.match(/(\d{5,})/);
  return m ? m[1] : '';
}

export function parseProgramSignatureL4(l4Raw) {
  const raw = toAsciiDigits(String(l4Raw || '')).trim();
  if (!raw) return null;
  const parts = raw.split('_').map((p) => p.trim());
  if (parts.length < 3) return null;

  const level = parts[0] || '0';
  const shift = parts[1] || '0';
  const programCode = (parts[2] || '').replace(/[^\d]/g, '').padStart(6, '0').slice(0, 6);
  if (!programCode || programCode === '000000') return null;

  const entryTerm = parseInt((parts[3] || '').replace(/[^\d]/g, ''), 10) || 0;
  const applyTerm = parseInt((parts[4] || '').replace(/[^\d]/g, ''), 10) || entryTerm || 0;

  return {
    raw,
    level,
    shift,
    programCode,
    deptCode: programCode.slice(0, 3),
    facultyCode: programCode.slice(0, 2),
    entryTerm,
    applyTerm,
  };
}

export function parseRuleScopeC7(c7Raw) {
  const raw = toAsciiDigits(String(c7Raw || '')).trim();
  if (!raw) {
    return {
      raw: '0_0_000000',
      level: '0',
      shift: '0',
      programCode: '000000',
      deptCode: '000',
      facultyCode: '00',
    };
  }
  const parts = raw.split('_').map((p) => p.trim());
  const level = parts[0] || '0';
  const shift = parts[1] || '0';
  const rawProg = (parts[2] || '000000').replace(/[^\d]/g, '');
  const programCode = rawProg ? rawProg.padStart(6, '0').slice(0, 6) : '000000';
  return {
    raw: `${level}_${shift}_${programCode}`,
    level,
    shift,
    programCode,
    deptCode: programCode.slice(0, 3),
    facultyCode: programCode.slice(0, 2),
  };
}

export function normalizeRelType107(c6Raw) {
  const s = normalizePersianRuleText(c6Raw).replace(/\s+/g, '');
  if (!s) return '';
  if (/^پیشنیاز/.test(s)) return 'prereq';
  if (/^همنیاز/.test(s)) return 'coreq';
  if (/^معادل/.test(s)) return 'equiv';
  if (/^متضاد/.test(s)) return 'conflict';
  return '';
}

export function parseSingle107ControlText(normText, fallbackMode = 'PASS_REQUIRED') {
  const t = normalizePersianRuleText(normText);
  if (!t) return fallbackMode;
  if (/هم\s*نیاز\s*با\s*شرط\s*اخذ\s*نمره\s*ردی\s*در\s*گذشته/.test(t)) {
    return 'COREQ_ON_FAIL';
  }
  if (/هم\s*نیاز\s*با\s*شرط\s*اخذ\s*درس\s*در\s*گذشته/.test(t)) {
    return 'COREQ_ON_PREV_ATTEMPT';
  }
  if (/اخذ\s*درس\s*در\s*گذشته\s*با\s*نمره\s*ردی/.test(t)) {
    return 'PASSED_OR_FAILED_IN_PAST';
  }
  if (/هم\s*نیاز/.test(t)) {
    return 'COREQ';
  }
  if (/پیش\s*نیاز/.test(t)) {
    return fallbackMode;
  }
  return fallbackMode;
}

export function parseReport107Targets(slotCodes, relType, checkPassGrade, controlRaw) {
  const baseMode =
    relType === 'coreq'
      ? 'COREQ'
      : relType === 'equiv'
      ? 'EQUIV'
      : relType === 'conflict'
      ? 'CONFLICT'
      : checkPassGrade
      ? 'STRICT_PASS_NO_WAIVER'
      : 'PASS_REQUIRED';

  const normControl = normalizePersianRuleText(controlRaw);
  const slotOverrides = {};
  let hasCompoundSlots = false;

  if (normControl && /درس\s*[1-4]\s*:/.test(normControl)) {
    hasCompoundSlots = true;
    const segments = normControl.split('/');
    for (const seg of segments) {
      const m = seg.trim().match(/^درس\s*([1-4])\s*:\s*(.*)$/);
      if (!m) continue;
      const slotNum = Number(m[1]);
      const segText = (m[2] || '').trim();
      slotOverrides[slotNum] = parseSingle107ControlText(segText, baseMode);
    }
  }

  const singleRowMode = !hasCompoundSlots && normControl
    ? parseSingle107ControlText(normControl, baseMode)
    : baseMode;

  const targets = [];
  for (let i = 0; i < 4; i++) {
    const code = extractCourseCodeDigits(slotCodes[i]);
    if (!code) continue;
    const slotNum = i + 1;
    const mode = hasCompoundSlots
      ? (slotOverrides[slotNum] || baseMode)
      : singleRowMode;
    targets.push({ slot: slotNum, code, mode });
  }
  return { targets, hasCompoundSlots, baseMode };
}

/**
 * ساخت XML فیلتر استاندارد گزارش ۱۰۷ (BMu با فیلتر وضعیت فعال id=4 و دانشکده id=12 + BMv)
 */
export function buildReport107FilterXml(facultyCode) {
  const fac = toAsciiDigits(String(facultyCode || ''))
    .replace(/[^\d]/g, '')
    .slice(0, 4);
  if (!fac) {
    throw new Error('کد دانشکده برای واکشی گزارش ۱۰۷ نامعتبر است');
  }
  const bmuXml =
    `<Root>` +
    `<N id="4" ft="2" fs="1" B="" Q="" A="" S="" M="1" F1="1"/>` +
    `<N id="12" ft="2" fs="1" B="B" Q="1" A="0" S="1" M="${fac}" F1="${fac}"/>` +
    `<N id="16" ft="2" fs="1" B="S" Q="2" A="0" S=""/>` +
    `<N id="22" ft="2" fs="1" B="S" Q="3" A="0" S=""/>` +
    `<N id="24" ft="2" fs="1" B="" Q="" A="" S=""/>` +
    `<N id="36" ft="2" fs="1" B="" Q="" A="" S=""/>` +
    `<N id="40" ft="2" fs="1" B="" Q="" A="" S=""/>` +
    `<N id="48" ft="2" fs="1" B="" Q="" A="" S=""/>` +
    `<N id="52" ft="2" fs="1" B="" Q="" A="" S=""/>` +
    `<N id="56" ft="2" fs="1" B="" Q="" A="" S=""/>` +
    `<N id="58" ft="2" fs="1" B="" Q="" A="" S=""/>` +
    `</Root>`;
  const bmvXml = `<Root><N id="4" ft="2" fs="0"/><N id="8" ft="2" fs="0"/></Root>`;
  return { facultyCode: fac, bmuXml, bmvXml };
}

/**
 * پارسر گزارش ۲۸۴ بهستان — ساختار سرفصل‌ها، دروس مصوب، معادل‌ها و امضای برنامه (L4)
 */
export function parseReport284Curriculum(outpar) {
  const bmT = String(outpar?.BMt || '');
  if (!bmT || bmT.indexOf('<row') === -1) return null;
  const rows = parseXmlGridRows(bmT);
  if (!rows.length) return null;

  const num = (v) => {
    if (v === null || v === undefined) return null;
    const s = toAsciiDigits(String(v)).trim();
    const minM = s.match(/حداقل\s*[:\-]?\s*(\d+(?:\.\d+)?)/);
    if (minM) {
      const nMin = parseFloat(minM[1]);
      if (Number.isFinite(nMin)) return nMin;
    }
    const rangeM = s.match(/(\d+(?:\.\d+)?)\s*(?:-|–|—|\/|تا|الی)\s*(\d+(?:\.\d+)?)/);
    if (rangeM) {
      const n1 = parseFloat(rangeM[1]);
      if (Number.isFinite(n1)) return n1;
    }
    const firstNumM = s.match(/\d+(?:\.\d+)?/);
    if (firstNumM) {
      const n = parseFloat(firstNumM[0]);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  };

  const first = rows[0];
  let totalReq = num(first?.L3);
  if (totalReq && totalReq > 200) {
    const saneM = String(totalReq).match(/^(1[3-5]\d)/);
    if (saneM) totalReq = Number(saneM[1]);
    else totalReq = 140;
  }

  const programSignature = parseProgramSignatureL4(first?.L4);

  const result = {
    schemaVersion: 2,
    studentId: toAsciiDigits(cleanReportHtml(first.B1 || '')),
    fullName: cleanReportHtml(first.B2 || ''),
    advisor: cleanReportHtml(first.B4 || ''),
    gpa: num(first.L1),
    passedUnits: num(first.L2),
    totalUnitsRequired: totalReq,
    programSignature,
    categories: [],
    officialEquivalences: [],
    fetchedAt: Date.now(),
  };

  const seenEquivs = new Set();
  let cur = null;

  for (const row of rows) {
    const html = row.C1 || '';
    if (!html) continue;
    const cells = [...html.matchAll(/<TD\b[^>]*>([\s\S]*?)<\/TD>/gi)].map((m) => cleanReportHtml(m[1]));
    if (!cells.length) continue;

    if (cells[1] && /حداقل\s*درس/.test(normalizePersianRuleText(cells[1]))) {
      const title = normalizeReportCourseName(cells[0]);
      cur = {
        title,
        minCourses: num(cells[2]),
        maxCourses: num(cells[4]),
        passedCourses: num(cells[6]),
        minUnits: num(cells[8]),
        maxUnits: num(cells[10]),
        passedUnits: num(cells[12]),
        isOutside: /خارج\s*از\s*برنامه/.test(normalizePersianRuleText(cells[0])),
        isElectivePoolOnly: false,
        courses: [],
      };
      result.categories.push(cur);
      continue;
    }

    const code = extractCourseCodeDigits(cells[0] || '');
    if (!code || !cur) continue;
    const kind = normalizePersianRuleText(cells[3] || '');
    const status = normalizePersianRuleText(cells[8] || '');
    const equivCode = extractCourseCodeDigits(cells[4] || '') || null;
    const equivName = normalizeReportCourseName(cleanReportHtml(cells[5] || ''));
    const termAscii = toAsciiDigits(cells[7] || '').trim();
    const isEquivalent = /معادل/.test(kind);
    const courseName = normalizeReportCourseName(cleanReportHtml(cells[1] || ''));

    cur.courses.push({
      code,
      name: courseName,
      units: num(cells[2]) ?? 0,
      kind,
      isEquivalent,
      equivCode,
      equivName,
      takenUnits: num(cells[6]),
      termId: /^\d{4}$/.test(termAscii) ? termAscii : null,
      status,
      isPassed: /قبول|گذرانده/.test(status) || (!!kind && /مصوب|معادل|گذرانده/.test(kind) && /^\d{4}$/.test(termAscii)),
      type: normalizeReportCourseName(cells[9] || cur.title),
    });

    if (equivCode || (isEquivalent && equivName)) {
      const eqKey = `${code}|${equivCode || ''}|${equivName || ''}`;
      if (!seenEquivs.has(eqKey)) {
        seenEquivs.add(eqKey);
        result.officialEquivalences.push({
          courseCode: code,
          courseName,
          equivCode,
          equivName,
          categoryTitle: cur.title,
        });
      }
    }
  }

  const titleCounts = new Map();
  for (const cat of result.categories) {
    titleCounts.set(cat.title, (titleCounts.get(cat.title) || 0) + 1);
  }
  if ([...titleCounts.values()].some((cnt) => cnt > 1)) {
    const seenIdx = new Map();
    const toFa = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]);
    for (const cat of result.categories) {
      if ((titleCounts.get(cat.title) || 0) > 1) {
        const idx = (seenIdx.get(cat.title) || 0) + 1;
        seenIdx.set(cat.title, idx);
        cat.title = `${cat.title} (${toFa(idx)})`;
      }
    }
  }

  for (const cat of result.categories) {
    if (cat.isOutside) continue;
    const titleNorm = normalizePersianRuleText(cat.title);
    const hasRequirements = (cat.minUnits || 0) > 0 || (cat.minCourses || 0) > 0;
    if (cat.courses.length === 0 && (hasRequirements || /انتخابی|اختیاری/.test(titleNorm))) {
      cat.isElectivePoolOnly = true;
    }
  }

  return result.categories.length ? result : null;
}

/**
 * پارسر مشترک گزارش تطبیق دروس شهید بهشتی (۲۷۲) و دانشگاه تهران (۱۲۷۲)
 * خروجی کاملاً هم‌شکل با parseReport284Curriculum تولید می‌کند.
 */
export function parseReport272Curriculum(outpar, formCode = '272') {
  const bmT = String(outpar?.BMt || '');
  if (!bmT || bmT.indexOf('<row') === -1) return null;
  const rows = parseXmlGridRows(bmT);
  if (!rows.length) return null;

  const first = rows[0] || {};
  const extractNum = (v) => {
    if (v === null || v === undefined) return null;
    const s = toAsciiDigits(String(v)).replace(/,/g, '.').trim();
    const m = s.match(/\d+(?:\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  };
  const extractAllNums = (v) => {
    const s = toAsciiDigits(String(v || '')).replace(/\//g, '.');
    return [...s.matchAll(/\d+(?:\.\d+)?/g)].map((m) => parseFloat(m[0])).filter(Number.isFinite);
  };

  const result = {
    schemaVersion: 2,
    sourceReport: String(formCode || '272'),
    studentId: toAsciiDigits(cleanReportHtml(first.B1 || '')),
    fullName: cleanReportHtml(first.B2 || ''),
    advisor: cleanReportHtml(first.B4 || ''),
    birthDate: null,
    gpa: extractNum(first.L1),
    passedUnits: extractNum(first.L2),
    totalUnitsRequired: extractNum(first.L3),
    programSignature: parseProgramSignatureL4(first?.L4),
    categories: [],
    officialEquivalences: [],
    fetchedAt: Date.now(),
  };

  const seenEquivs = new Set();
  let cur = null;

  for (const row of rows) {
    const html = row.C1 || '';
    if (!html) continue;
    const cells = [...html.matchAll(/<TD\b[^>]*>([\s\S]*?)<\/TD>/gi)].map((m) => cleanReportHtml(m[1]));
    if (!cells.length) continue;

    const joinedNorm = normalizePersianRuleText(cells.join(' '));

    // ۱. ردیف جدول خلاصه پایانی گزارش (نباید به‌عنوان دسته یا درس ثبت شود)
    if (
      cells[0] &&
      /نوع\s*درس/.test(normalizePersianRuleText(cells[0])) &&
      cells[1] &&
      /واحد\s*لازم/.test(normalizePersianRuleText(cells[1]))
    ) {
      continue;
    }

    // ۲. ردیف خلاصه کل واحدها: «واحد تطبیقی : 107 واحد از 136 واحد برنامه»
    const totalSummaryM = joinedNorm.match(/واحد\s*تطبیقی\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*واحد\s*از\s*(\d+(?:\.\d+)?)/);
    if (totalSummaryM) {
      const pU = parseFloat(totalSummaryM[1]);
      const tU = parseFloat(totalSummaryM[2]);
      if (Number.isFinite(pU)) result.passedUnits = pU;
      if (Number.isFinite(tU)) result.totalUnitsRequired = tU;
      continue;
    }

    // ۳. ردیف مشخصات دانشجو (تاریخ تولد، معدل کل، واحد گذرانده، رشته، دانشکده...)
    const isMetaRow =
      !cur &&
      (/تاریخ\s*تولد|معدل\s*کل|واحد\s*گذرانده/.test(joinedNorm) ||
        (/رشته/.test(joinedNorm) && /دانشکده/.test(joinedNorm)));
    if (isMetaRow) {
      for (let i = 0; i < cells.length; i++) {
        const cell = toAsciiDigits(cells[i] || '').trim();
        const cellNorm = normalizePersianRuleText(cell);
        if (/تاریخ\s*تولد/.test(cellNorm)) {
          const inlineBday = cell.match(/(\d{2,4})[/.-](\d{1,2})[/.-](\d{1,2})/);
          const nextBday = !inlineBday && cells[i + 1]
            ? toAsciiDigits(cells[i + 1]).match(/(\d{2,4})[/.-](\d{1,2})[/.-](\d{1,2})/)
            : null;
          const bm = inlineBday || nextBday;
          if (bm) {
            result.birthDate = `${bm[1].padStart(4, '13')}/${bm[2].padStart(2, '0')}/${bm[3].padStart(2, '0')}`;
          }
        }
        if (/معدل\s*کل/.test(cellNorm)) {
          const val = cell.match(/(\d+(?:[./]\d+)?)/) || (cells[i + 1] || '').match(/(\d+(?:[./]\d+)?)/);
          if (val) {
            const g = parseFloat(toAsciiDigits(val[1]).replace('/', '.'));
            if (Number.isFinite(g)) result.gpa = g;
          }
        }
        if (/واحد\s*گذرانده/.test(cellNorm)) {
          const val = cell.match(/(\d+(?:\.\d+)?)/) || (cells[i + 1] || '').match(/(\d+(?:\.\d+)?)/);
          if (val) {
            const pu = parseFloat(toAsciiDigits(val[1]));
            if (Number.isFinite(pu) && result.passedUnits == null) result.passedUnits = pu;
          }
        }
        if (/شماره\s*دانشجویی/.test(cellNorm) && !result.studentId) {
          const sidM = (cell + ' ' + (cells[i + 1] || '')).match(/(\d{6,})/);
          if (sidM) result.studentId = toAsciiDigits(sidM[1]);
        }
        if (/نام\s*و\s*نام\s*خانوادگی|^نام\s*[:\-]?$/.test(cellNorm) && !result.fullName) {
          const inlineName = cell.replace(/.*[:\-]\s*/, '').trim();
          const candidate = inlineName && !/نام/.test(inlineName) ? inlineName : (cells[i + 1] || '').trim();
          if (candidate) result.fullName = cleanReportHtml(candidate);
        }
      }
      continue;
    }

    // ۴. ردیف سرفصل دسته
    const c1Norm = normalizePersianRuleText(cells[1] || '');
    const c2Norm = normalizePersianRuleText(cells[2] || '');
    if (/درس\s*از/.test(c1Norm) || /واحد\s*از/.test(c2Norm)) {
      const title = normalizeReportCourseName(cells[0] || '');
      const courseNums = extractAllNums(cells[1] || '');
      const unitNums = extractAllNums(cells[2] || '');

      const passedCourses = courseNums[0] ?? 0;
      const minCourses = courseNums[1] ?? 0;
      const maxCourses = courseNums[2] ?? minCourses;

      const passedUnits = unitNums[0] ?? 0;
      const minUnits = unitNums[1] ?? 0;
      const maxUnits = unitNums[2] ?? minUnits;

      cur = {
        title,
        minCourses,
        maxCourses,
        passedCourses,
        minUnits,
        maxUnits,
        passedUnits,
        isOutside: /خارج\s*از\s*برنامه|مازاد/.test(normalizePersianRuleText(title)),
        isElectivePoolOnly: false,
        courses: [],
      };
      result.categories.push(cur);
      continue;
    }

    // ۵. ردیف درس
    const code = extractCourseCodeDigits(cells[0] || '');
    if (!code || !cur) continue;

    const courseName = normalizeReportCourseName(cleanReportHtml(cells[1] || ''));
    const units = extractNum(cells[2]) ?? 0;
    const kind = normalizePersianRuleText(cells[3] || '');
    const equivCode = extractCourseCodeDigits(cells[4] || '') || null;
    const equivName = normalizeReportCourseName(cleanReportHtml(cells[5] || ''));
    const takenUnits = extractNum(cells[6]);
    const termAscii = toAsciiDigits(cells[7] || '').trim();
    const rawCol8 = toAsciiDigits(cells[8] || '').trim();
    const status = normalizePersianRuleText(rawCol8);
    const gradeCandidate = rawCol8.replace(/\//g, '.');
    const gradeNum = /^\d+(?:\.\d+)?$/.test(gradeCandidate) ? parseFloat(gradeCandidate) : NaN;
    const isEquivalent = /معادل/.test(kind);
    const isPassed =
      /قبول|گذرانده/.test(status) ||
      (Number.isFinite(gradeNum) && gradeNum >= 10) ||
      (!!kind && /مصوب|معادل|گذرانده/.test(kind) && /^\d{4}$/.test(termAscii));

    cur.courses.push({
      code,
      name: courseName,
      units,
      kind,
      isEquivalent,
      equivCode,
      equivName,
      takenUnits,
      termId: /^\d{4}$/.test(termAscii) ? termAscii : null,
      status,
      grade: Number.isFinite(gradeNum) ? gradeNum : null,
      isPassed,
      type: normalizeReportCourseName(cells[9] || cur.title),
    });

    if (equivCode || (isEquivalent && equivName)) {
      const eqKey = `${code}|${equivCode || ''}|${equivName || ''}`;
      if (!seenEquivs.has(eqKey)) {
        seenEquivs.add(eqKey);
        result.officialEquivalences.push({
          courseCode: code,
          courseName,
          equivCode,
          equivName,
          categoryTitle: cur.title,
        });
      }
    }
  }

  // تمیزسازی دسته خالی تکراری در دانشگاه تهران (۱۲۷۲): «دروس عمومی» خالی کنار «دروس عمومی مشترک»
  const hasSharedGeneralWithCourses = result.categories.some(
    (c) => /دروس\s*عمومی\s*مشترک/.test(normalizePersianRuleText(c.title)) && c.courses.length > 0,
  );
  if (hasSharedGeneralWithCourses) {
    result.categories = result.categories.filter((c) => {
      if (normalizePersianRuleText(c.title) !== 'دروس عمومی') return true;
      const isEmptyOrUnpassed =
        c.courses.length === 0 || (c.passedUnits === 0 && c.courses.every((crs) => !crs.isPassed));
      return !isEmptyOrUnpassed;
    });
  }

  for (const cat of result.categories) {
    if (cat.isOutside) continue;
    const titleNorm = normalizePersianRuleText(cat.title);
    const hasRequirements = (cat.minUnits || 0) > 0 || (cat.minCourses || 0) > 0;
    if (cat.courses.length === 0 && (hasRequirements || /انتخابی|اختیاری/.test(titleNorm))) {
      cat.isElectivePoolOnly = true;
    }
  }

  return result.categories.length ? result : null;
}

/**
 * پارسر مشترک برنامه پیشنهادی زنده بهشتی (۲۷۱) و دانشگاه تهران (۱۲۲۵)
 * خروجی گراف زنده پیش‌نیاز، هم‌نیاز، بازکردن (unlocks)، معادل و متضاد را می‌سازد.
 */
export function parseLivePrereqProgram(outpar, formCode = '271') {
  const bmT = String(outpar?.BMt || '');
  if (!bmT || bmT.indexOf('<row') === -1) return null;
  const rows = parseXmlGridRows(bmT);
  if (!rows.length) return null;

  const byCode = {};
  const byName = {};

  for (const row of rows) {
    const code = extractCourseCodeDigits(row.C3 || '');
    if (!code) continue;

    const name = normalizeReportCourseName(cleanReportHtml(row.C4 || ''));
    const theoryUnits = parseFloat(toAsciiDigits(row.C5 || '0')) || 0;
    const pracUnits = parseFloat(toAsciiDigits(row.C6 || '0')) || 0;
    const units = theoryUnits + pracUnits;
    const type = cleanReportHtml(row.C7 || '');

    const entry = byCode[code] || {
      code,
      name,
      units,
      type,
      prereqs: [],
      coreqs: [],
      unlocks: [],
      equivalences: [],
      conflicts: [],
    };
    if (!entry.name && name) entry.name = name;
    if (!entry.units && units) entry.units = units;
    if (!entry.type && type) entry.type = type;

    const c8Html = String(row.C8 || '');
    if (c8Html) {
      const trMatches = [...c8Html.matchAll(/<TR\b[^>]*>([\s\S]*?)<\/TR>/gi)];
      for (const tr of trMatches) {
        const tds = [...tr[1].matchAll(/<TD\b[^>]*>([\s\S]*?)<\/TD>/gi)].map((m) => cleanReportHtml(m[1]));
        if (tds.length < 2) continue;
        const relText = normalizePersianRuleText(tds[0]);
        const targetAscii = toAsciiDigits(tds[1] || '');
        const codeM = targetAscii.match(/(\d{5,})/);
        if (!codeM) continue;
        const targetCode = codeM[1];
        const targetName = normalizeReportCourseName(
          targetAscii.replace(codeM[0], '').replace(/^[\s\-–—:]+/, '').trim(),
        );
        const targetObj = { code: targetCode, name: targetName };

        let bucket = null;
        if (/پیش\s*نیاز|پيش\s*نياز/.test(relText)) bucket = entry.prereqs;
        else if (/هم\s*نیاز|هم\s*نياز/.test(relText)) bucket = entry.coreqs;
        else if (/معادل/.test(relText)) bucket = entry.equivalences;
        else if (/متضاد/.test(relText)) bucket = entry.conflicts;

        if (bucket && !bucket.some((x) => x.code === targetCode)) {
          bucket.push(targetObj);
        }
      }
    }

    byCode[code] = entry;
    if (name) byName[name] = code;
  }

  // ساخت گراف معکوس unlocks
  for (const course of Object.values(byCode)) {
    for (const pre of course.prereqs) {
      const parent = byCode[pre.code];
      if (parent && !parent.unlocks.some((u) => u.code === course.code)) {
        parent.unlocks.push({ code: course.code, name: course.name });
      }
    }
  }

  return {
    sourceReport: String(formCode || '271'),
    byCode,
    byName,
    fetchedAt: Date.now(),
  };
}

/**
 * پارسر گزارش ۱۰۷ بهستان — قوانین پیش‌نیاز، هم‌نیاز، معادل، متضاد و استخر اختیاری
 * پشتیبانی کامل از ردیف‌های Carry-Forward، نرمال‌سازی C6، منطق اسلاتی C16/C17 و Override
 */
export function parseReport107Rules(outpar, options = {}) {
  const bmT = String(outpar?.BMt || '');
  if (!bmT || bmT.indexOf('<row') === -1) return null;
  const rows = parseXmlGridRows(bmT);
  if (!rows.length) return null;

  const fallbackFaculty = toAsciiDigits(String(options.facultyCode || '')).replace(/[^\d]/g, '').slice(0, 2);
  const fetchedAt = Number(options.fetchedAt) || Date.now();
  const faculties = {};
  let currentCourse = null;
  let parsedRows = 0;

  const ensureFacultyBucket = (fc) => {
    const key = fc || fallbackFaculty || '00';
    if (!faculties[key]) {
      faculties[key] = {
        fetchedAt,
        facultyName: '',
        courseCount: 0,
        courses: {},
      };
    }
    return faculties[key];
  };

  for (const row of rows) {
    parsedRows++;
    const rawCode = extractCourseCodeDigits(row.C1 || '');
    const rawName = normalizeReportCourseName(cleanReportHtml(row.C2 || ''));
    const b1Faculty = toAsciiDigits(cleanReportHtml(row.B1 || '')).replace(/[^\d]/g, '').slice(0, 2);
    const b2FacultyName = normalizeReportCourseName(cleanReportHtml(row.B2 || ''));
    const courseType = normalizePersianRuleText(row.C5 || '');

    if (rawCode || rawName) {
      const code = rawCode || '';
      const fc = (code.length >= 2 ? code.slice(0, 2) : '') || b1Faculty || fallbackFaculty || '00';
      const bucket = ensureFacultyBucket(fc);
      if (b2FacultyName && !bucket.facultyName) {
        bucket.facultyName = b2FacultyName;
      }

      const mapKey = code || rawName;
      if (bucket.courses[mapKey]) {
        currentCourse = bucket.courses[mapKey];
        if (!currentCourse.name && rawName) currentCourse.name = rawName;
        if (!currentCourse.courseType && courseType) {
          currentCourse.courseType = courseType;
          currentCourse.isElectiveCandidate = /انتخابی|اختیاری/.test(courseType);
        }
      } else {
        const units = parseFloat(toAsciiDigits(row.C3 || '').replace(/[^\d.]/g, ''));
        const practicalUnits = parseFloat(toAsciiDigits(row.C4 || '').replace(/[^\d.]/g, ''));
        currentCourse = {
          code,
          name: rawName,
          units: Number.isFinite(units) ? units : 0,
          practicalUnits: Number.isFinite(practicalUnits) ? practicalUnits : 0,
          courseType,
          isElectiveCandidate: /انتخابی|اختیاری/.test(courseType),
          facultyCode: fc,
          deptCode: code.length >= 3 ? code.slice(0, 3) : `${fc}0`,
          rules: [],
        };
        bucket.courses[mapKey] = currentCourse;
        bucket.courseCount = Object.keys(bucket.courses).length;
      }
    } else if (currentCourse && courseType && !currentCourse.courseType) {
      currentCourse.courseType = courseType;
      currentCourse.isElectiveCandidate = /انتخابی|اختیاری/.test(courseType);
    }

    if (!currentCourse) continue;

    const relType = normalizeRelType107(row.C6 || '');
    const rawText = normalizePersianRuleText(row.C15 || '');
    const isExplicitNone = /\*\*\s*درس\s*فاقد/i.test(rawText);
    const checkPassGrade = /^بله$/.test(normalizePersianRuleText(row.C16 || ''));
    const controlRaw = normalizePersianRuleText(row.C17 || '');

    const { targets, hasCompoundSlots, baseMode } = parseReport107Targets(
      [row.C11, row.C12, row.C13, row.C14],
      relType,
      checkPassGrade,
      controlRaw
    );

    if (!relType && !isExplicitNone && targets.length === 0) {
      continue;
    }

    const scope = parseRuleScopeC7(row.C7 || '');
    const entryTerm = parseInt(toAsciiDigits(row.C8 || '').replace(/[^\d]/g, ''), 10) || 0;
    const applyTerm = parseInt(toAsciiDigits(row.C9 || '').replace(/[^\d]/g, ''), 10) || entryTerm || 0;

    currentCourse.rules.push({
      relType: relType || 'prereq',
      systemScopeRaw: scope.raw,
      scope,
      entryTerm,
      applyTerm,
      targets,
      targetCodes: targets.map((t) => t.code),
      rawText,
      isExplicitNone,
      checkPassGrade,
      strictNoWaiver: checkPassGrade && (relType || 'prereq') === 'prereq',
      controlMode: hasCompoundSlots ? 'compound' : (targets[0]?.mode || baseMode),
      controlRaw,
    });
  }

  return {
    schemaVersion: 1,
    fetchedAt,
    rowCount: parsedRows,
    faculties,
  };
}

/**
 * ادغام خالص دسته‌های دانشکده گزارش ۱۰۷ درون ایندکس فشرده
 */
export function mergeReport107IndexState(existingIndex, facultiesMap, universityId = 'kntu') {
  if (!facultiesMap || typeof facultiesMap !== 'object') return existingIndex || null;
  const resolvedUni = universityId || 'kntu';
  const base =
    existingIndex && existingIndex.schemaVersion === 1 && existingIndex.universityId === resolvedUni
      ? existingIndex
      : { schemaVersion: 1, universityId: resolvedUni, faculties: {} };

  const nextFaculties = { ...(base.faculties || {}) };
  let updated = false;
  for (const [fcRaw, bucket] of Object.entries(facultiesMap)) {
    const fc = toAsciiDigits(String(fcRaw || '')).replace(/[^\d]/g, '').slice(0, 2);
    if (!fc || !bucket || typeof bucket !== 'object') continue;
    nextFaculties[fc] = {
      ...bucket,
      fetchedAt: Number(bucket.fetchedAt) || Date.now(),
      courses: bucket.courses || {},
      courseCount: Object.keys(bucket.courses || {}).length,
    };
    updated = true;
  }
  if (!updated) return existingIndex || null;

  return {
    schemaVersion: 1,
    universityId: resolvedUni,
    faculties: nextFaculties,
  };
}

/**
 * تشخیص کد دانشکده‌های غایب یا منقضی‌شده در کش ۱۰۷ بر اساس TTL و تغییر دانشگاه
 */
export function computeStaleOrMissingFaculties107(
  existingIndex,
  requiredCodes = [],
  { universityId = 'kntu', ttlMs = 7 * 24 * 60 * 60 * 1000, force = false, now = Date.now() } = {},
) {
  const resolvedUni = universityId || 'kntu';
  const uniqueCodes = [...new Set(
    (requiredCodes || [])
      .map((c) => toAsciiDigits(String(c || '')).replace(/[^\d]/g, '').slice(0, 2))
      .filter((c) => /^\d{2}$/.test(c)),
  )];
  if (!uniqueCodes.length) return [];

  if (force || !existingIndex || existingIndex.schemaVersion !== 1 || existingIndex.universityId !== resolvedUni) {
    return uniqueCodes;
  }

  return uniqueCodes.filter((fc) => {
    const bucket = existingIndex.faculties?.[fc];
    if (!bucket || !bucket.courses) return true;
    const fetchedAt = Number(bucket.fetchedAt) || 0;
    return !fetchedAt || now - fetchedAt > ttlMs;
  });
}
