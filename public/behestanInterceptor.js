/**
 * Sarvestan Behestan API Interceptor & Active Sync Engine
 * اجرا در MAIN WORLD صفحه بهستان
 * وظیفه:
 * ۱. هوک کردن تمام درخواست‌های XHR و Fetch در صفحه بهستان
 * ۲. استخراج داینامیک کارنامه، نمرات، ریزتراز مالی، بدهی، عکس پرسنلی، گردش‌کارها و برنامه
 * ۳. ارسال بی‌درنگ داده‌ها از طریق postMessage به contentScript برای ذخیره در storage
 * ۴. سنک خودکار و فعال (Active Auto-Sync) به محض تشخیص نشست فعال
 */
(function() {
  'use strict';
  if (window.__SARVESTAN_INTERCEPTOR_ACTIVE__) return;
  window.__SARVESTAN_INTERCEPTOR_ACTIVE__ = true;

  console.log('[Sarvestan] Interceptor & Live Engine loaded in MAIN world');

  // === BEGIN GENERATED SHARED REPORT PARSERS (DO NOT EDIT MANUALLY) ===
  const __SARVESTAN_SHARED_PARSERS__ = (() => {
  function decodeXmlEntities(s) {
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
  function cleanReportHtml(str) {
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
  function toAsciiDigits(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  }
  function normalizePersianRuleText(str) {
    if (!str) return '';
    return toAsciiDigits(cleanReportHtml(str))
      .replace(/\u200c/g, ' ')
      .replace(/[يى]/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function normalizeReportCourseName(name) {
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
  function parseXmlGridRows(xmlStr) {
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
  function extractCourseCodeDigits(raw) {
    const s = toAsciiDigits(cleanReportHtml(raw || ''));
    const m = s.match(/(\d{5,})/);
    return m ? m[1] : '';
  }
  function parseProgramSignatureL4(l4Raw) {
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
  function parseRuleScopeC7(c7Raw) {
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
  function normalizeRelType107(c6Raw) {
    const s = normalizePersianRuleText(c6Raw).replace(/\s+/g, '');
    if (!s) return '';
    if (/^پیشنیاز/.test(s)) return 'prereq';
    if (/^همنیاز/.test(s)) return 'coreq';
    if (/^معادل/.test(s)) return 'equiv';
    if (/^متضاد/.test(s)) return 'conflict';
    return '';
  }
  function parseSingle107ControlText(normText, fallbackMode = 'PASS_REQUIRED') {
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
  function parseReport107Targets(slotCodes, relType, checkPassGrade, controlRaw) {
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
  function buildReport107FilterXml(facultyCode) {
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
  function parseReport284Curriculum(outpar) {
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
  function parseReport272Curriculum(outpar, formCode = '272') {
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
  function parseLivePrereqProgram(outpar, formCode = '271') {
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
  function parseReport107Rules(outpar, options = {}) {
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
  function mergeReport107IndexState(existingIndex, facultiesMap, universityId = 'kntu') {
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
  function computeStaleOrMissingFaculties107(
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
    return { decodeXmlEntities, cleanReportHtml, toAsciiDigits, normalizePersianRuleText, normalizeReportCourseName, parseXmlGridRows, extractCourseCodeDigits, parseProgramSignatureL4, parseRuleScopeC7, normalizeRelType107, parseSingle107ControlText, parseReport107Targets, buildReport107FilterXml, parseReport284Curriculum, parseReport272Curriculum, parseLivePrereqProgram, parseReport107Rules, mergeReport107IndexState, computeStaleOrMissingFaculties107 };
  })();
// === END GENERATED SHARED REPORT PARSERS ===

  // تجزیه رشته گرید XML اختصاصی گلستان/بهستان
  function parseBehestanXmlGrid(xmlStr) {
    if (!xmlStr || typeof xmlStr !== 'string') return [];
    const rows = [];
    const rowRe = /<row\s+([^>]*?)\/?>/gi;
    let match;
    while ((match = rowRe.exec(xmlStr)) !== null) {
      const attrs = {};
      const attrRe = /(\w+)="([^"]*)"/g;
      let am;
      while ((am = attrRe.exec(match[1])) !== null) {
        attrs[am[1]] = am[2]
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&amp;/g, '&')
          .replace(/&quot;/g, '"');
      }
      rows.push(attrs);
    }
    return rows;
  }

  function cleanHtml(str) {
    if (!str) return '';
    return str.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
  }

  function unescapeXmlAttr(s) {
    if (!s) return '';
    return String(s)
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#x0D;/g, ' ')
      .replace(/&#\d+;/g, ' ');
  }

  function decodeHtmlEntities(s) {
    if (!s) return '';
    return String(s)
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"');
  }

  function normalizeDayName(raw) {
    if (!raw) return '';
    let d = decodeHtmlEntities(String(raw))
      .replace(/<[^>]*>/g, ' ')
      .replace(/[\s‌]+/g, ' ')
      .replace(/[يى]/g, 'ی')
      .replace(/ك/g, 'ک')
      .trim();
    // فقط اولین توکن معنادار روز را نگه دار (مثال: "شنبه" از "شنبه ...")
    d = d.replace(/^یک\s*شنبه\b/i, 'یکشنبه');
    d = d.replace(/^يك\s*شنبه\b/i, 'یکشنبه');
    d = d.replace(/^دو\s*شنبه\b/i, 'دوشنبه');
    d = d.replace(/^سه\s*شنبه\b/i, 'سه‌شنبه');
    d = d.replace(/^چهار\s*شنبه\b/i, 'چهارشنبه');
    d = d.replace(/^پنج\s*شنبه\b/i, 'پنجشنبه');
    d = d.replace(/^شنبه\b/i, 'شنبه');
    // اگر هنوز کل سلول است، فقط اولین کلمه روز را بردار
    const token = d.split(/\s+/)[0] || '';
    if (['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه'].includes(token)) return token;
    if (['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه'].includes(d)) return d;
    // "یک شنبه" باقی‌مانده
    if (/^یک\s*شنبه/.test(d)) return 'یکشنبه';
    if (/^سه\s*شنبه/.test(d)) return 'سه‌شنبه';
    if (/^دوشنبه/.test(d) || /^دو\s*شنبه/.test(d)) return 'دوشنبه';
    if (/^چهارشنبه/.test(d) || /^چهار\s*شنبه/.test(d)) return 'چهارشنبه';
    if (/^شنبه/.test(d)) return 'شنبه';
    return d;
  }

  function faDigits(str) {
    const map = '۰۱۲۳۴۵۶۷۸۹';
    return String(str || '').replace(/[0-9]/g, d => map[+d]);
  }

  // نرمال‌سازی نام درس: ي→ی ، ك→ک ، ى→ی ، اعداد لاتین→فارسی
  function normalizeCourseName(name) {
    if (!name) return '';
    return String(name)
      .replace(/[يى]/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/ـ/g, '')
      .replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
      .replace(/\s+/g, ' ')
      .trim();
  }

  function cleanCodeKey(code) {
    if (!code) return '';
    return String(code)
      .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .replace(/_\d+$/, '')
      .replace(/\D/g, '')
      .trim();
  }

  // واحد و اساتید دروس از گزارش‌های بهستان (کد درس → واحد و استاد)
  const unitByCode = Object.create(null);
  const professorByCode = Object.create(null);
  const professorByName = Object.create(null);
  let capturedCoursesList = [];
  let capturedReport284 = null;

  function detectUniFromOrigin() {
    const hn = (window.location.hostname || '').toLowerCase();
    if (hn.includes('aut.ac.ir')) return 'aut';
    if (hn.includes('sbu.ac.ir')) return 'sbu';
    if (hn.includes('ut.ac.ir')) return 'ut';
    if (hn.includes('iust.ac.ir')) return 'iust';
    return 'kntu';
  }

  function estimateInterceptorTermIds() {
    const now = new Date();
    const gYear = now.getFullYear();
    const gMonth = now.getMonth() + 1;
    let sy = gYear - 621;
    let sem = 1;
    if (gMonth >= 2 && gMonth <= 8) { sy -= 1; sem = 2; }
    else if (gMonth === 1) { sy -= 1; sem = 1; }
    const suffix = String(sy).slice(-3);
    const cur = `${suffix}${sem}`;
    const prev = sem === 1 ? `${String(Number(suffix) - 1)}2` : `${suffix}1`;
    return [cur, prev];
  }

  function extractRequiredFacultiesInterceptor(rep284, coursesList) {
    const set = new Set();
    const addCode = (c) => {
      const m = String(c || '').replace(/[^\d]/g, '').match(/^\d{5,}/);
      if (m) set.add(m[0].slice(0, 2));
    };
    if (rep284?.programSignature?.facultyCode && /^\d{2}$/.test(rep284.programSignature.facultyCode)) {
      set.add(rep284.programSignature.facultyCode);
    }
    for (const cat of rep284?.categories || []) {
      for (const c of cat?.courses || []) {
        addCode(c?.code);
        if (c?.equivCode) addCode(c.equivCode);
      }
    }
    for (const c of coursesList || []) addCode(c?.code);
    return [...set].sort();
  }

  function safeReadLocalJson(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  async function fetchReport107ForFaculties(facultyCodes = [], { force = false } = {}) {
    const sid = getSid();
    const t = getTicket();
    if (!sid || !t || isManualLogoutLocked() || userLoggedOut) return;
    const uniId = detectUniFromOrigin();
    const existing107 = safeReadLocalJson('sarvestan_live_report107_index');
    const targetFacs = __SARVESTAN_SHARED_PARSERS__.computeStaleOrMissingFaculties107(
      existing107,
      facultyCodes,
      { universityId: uniId, force },
    );
    if (!targetFacs.length) return;

    const apiOrigin = window.location.origin || 'https://behestan.kntu.ac.ir';
    const postSvc = (svcPath, body) =>
      fetch(`${apiOrigin}${svcPath}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json, text/plain, */*' },
        body: JSON.stringify(body),
      }).then((r) => r.text());

    let seqNum = 800000400 + Math.floor(Math.random() * 500);
    for (const fc of targetFacs) {
      if (userLoggedOut || isManualLogoutLocked()) break;
      try {
        await postSvc('/frm/sys/sys.svc/', {
          r: { fid: '107', ft: '1', subfrm: '' },
          act: 'nav',
          rp: { sp: '{"TrmType":"2","BrnNo":"0","BrnLimit":"0","UsrType":"0"}', loc: 'fa', ut: '0', b: '0', sid },
          t,
        });
        await postSvc('/frm/BAS0203_CMP_REP_MultiFilter/BAS0203_CMP_REP_MultiFilter.svc/', {
          rp: { ft: '1', f: '107', seq: String(seqNum++), subfrm: '0', sid, ct: '', sp: '{"UsrType":"0","TrmType":"2"}', ut: '0', c: '110001' },
          t, r: { AFZ6: '0' }, act: '00', MaxHlp: 200,
        }).catch(() => {});
        await postSvc('/frm/BAS0203_CMP_Sort_REP_FILTER2/BAS0203_CMP_Sort_REP_FILTER2.svc/', {
          rp: { ft: '1', f: '107', seq: String(seqNum++), subfrm: '0', sid, ct: '', sp: '{"UsrType":"0","TrmType":"2"}', ut: '0', c: '110067' },
          t, r: {}, act: '08', MaxHlp: 200,
        }).catch(() => {});

        const { bmuXml, bmvXml } = __SARVESTAN_SHARED_PARSERS__.buildReport107FilterXml(fc);
        const reqBody = {
          rp: { ft: '1', f: '107', seq: String(seqNum++), subfrm: '0', sid, ct: '', sp: '{"UsrType":"0","TrmType":"2"}', ut: '0', c: 110015 },
          t,
          r: { Ra3: '0', BMu: bmuXml, BMv: bmvXml, AFek: '1' },
          act: '08',
          MaxHlp: 200,
        };
        const txt = await postSvc('/frm/BAS0237_CMP_ViewReport/BAS0237_CMP_ViewReport.svc/', reqBody);
        processResponseData('BAS0237_CMP_ViewReport', txt, JSON.stringify(reqBody));
      } catch (err) {
        console.warn('[Sarvestan] Report 107 faculty fetch warn:', fc, err);
      }
      await new Promise((r) => setTimeout(r, 300));
    }
  }

  function rememberCourseUnits(courses) {
    if (!Array.isArray(courses)) return;
    for (const c of courses) {
      if (!c) continue;
      const k = cleanCodeKey(c.code);
      if (k && c.units > 0) unitByCode[k] = c.units;
    }
  }

  function rememberProfessors(courses) {
    if (!Array.isArray(courses)) return;
    for (const c of courses) {
      if (!c) continue;
      const prof = c.professor;
      if (prof && prof !== 'ـ') {
        const k = cleanCodeKey(c.code);
        if (k) professorByCode[k] = prof;
        if (c.name) professorByName[normalizeCourseName(c.name)] = prof;
      }
    }
  }

  /**
   * تبدیل خروجی خام بهستان (ممکن است حاوی <PHOTO>... </PHOTO> باشد)
   * به data:image/jpeg;base64 معتبر
   */
  function extractPhotoDataUrl(raw) {
    if (!raw || typeof raw !== 'string') return null;
    let s = raw.trim();
    // حذف تگ‌های PHOTO در هر جای رشته
    s = s.replace(/<\/?PHOTO\s*>/gi, '');
    // حذف data-url اگر از قبل آمده
    s = s.replace(/^data:image\/(jpeg|jpg|png|webp);base64,/i, '');
    // فقط کاراکترهای معتبر base64 نگه داشته شود (با شکستن در whitespace)
    const b64 = s.replace(/[^A-Za-z0-9+/=]/g, '');
    if (b64.length < 200) return null;
    // حداقل طول برای عکس واقعی
    if (!b64.startsWith('/9j/') && !b64.startsWith('/9j') && !b64.startsWith('iVBOR') && !b64.startsWith('/9')) {
      // همچنان اگر خیلی بلند بود بفرست؛ اما لاگ بده
      console.warn('[Sarvestan] photo b64 unusual prefix:', b64.slice(0, 12));
    }
    const mime = b64.startsWith('iVBOR') ? 'image/png' : 'image/jpeg';
    return `data:${mime};base64,${b64}`;
  }

  function parseTimeRange(raw) {
    if (!raw) return '';
    const norm = String(raw)
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    const matches = [...norm.matchAll(/(\d{1,2}):(\d{2})/g)];
    if (matches.length < 2) return faDigits(String(raw).trim());
    const t1 = parseInt(matches[0][1], 10) * 60 + parseInt(matches[0][2], 10);
    const t2 = parseInt(matches[1][1], 10) * 60 + parseInt(matches[1][2], 10);
    const startM = Math.min(t1, t2);
    const endM = Math.max(t1, t2);
    const pad = (mins) => {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
    };
    return faDigits(`${pad(startM)} - ${pad(endM)}`);
  }

  function mapTermFromTitle(title) {
    if (!title) return '';
    const t = decodeHtmlEntities(title);
    // "نيمسال اول سال تحصيلي 06-05" → 4051
    // "نيمسال دوم سال تحصيلي 05-04" → 4042
    const m = t.match(/(اول|دوم)\s+سال\s+تحصيلي\s+(\d{2})-(\d{2})/i);
    if (!m) {
      const m2 = t.match(/(06-05|05-04|07-06)/);
      if (!m2) return '';
      const map = { '06-05': '4051', '05-04': '4042', '07-06': '4061' };
      return map[m2[1]] || '';
    }
    const half = m[1]; // اول | دوم
    const yy = m[2]; // 06
    // first semester of year 05-06 = 4051 (0=05 year end digit + 1 first)
    // KNTU term ids: 40XY where X is year offset, Y is 1 or 2
    // 06-05 first = 4051, 05-04 first = 4041, 05-04 second = 4042
    const yearEnd = parseInt(yy, 10); // 6 → 05-06 is current academic year end 06?
    // Actually: "سال تحصيلي 06-05" = 1405-1406 → term 4051 (first of 405x)
    // "سال تحصيلي 05-04" = 1404-1405 → 4041 first, 4042 second
    const base = 4040 + (yearEnd); // 4046 for 06? Wait yearEnd=6 → 4046 wrong
    // Better: academic year 05-06 first term = 4051, second = 4052
    // year token "06" means ends in 06, starts with 05 → term 405?
    const startYY = parseInt(m[3], 10); // 05
    const termNum = half === 'دوم' ? 2 : 1;
    return '40' + String(startYY) + termNum;
  }

  /**
   * پارس ماتریس گزارش ۷۸ (برنامه هفتگی) از فیلد M2 در BMt
   * شامل دروس داخل TABLE های تو در تو
   */
  function parseReport78Schedule(outpar, termHint) {
    const bmT = outpar?.BMt || '';
    if (!bmT || bmT === '<Root></Root>') return { termId: termHint || '', courses: [] };

    const m2Match = bmT.match(/M2="([^"]*)"/);
    if (!m2Match) return { termId: termHint || '', courses: [] };
    const m2Html = unescapeXmlAttr(m2Match[1]);
    if (!m2Html || m2Html.indexOf('<TABLE') === -1) return { termId: termHint || '', courses: [] };

    // هدر ساعت‌ها (برای map ستون‌ها — اختیاری)
    const headHtml = (m2Html.match(/<THEAD>[\s\S]*?<\/THEAD>/i) || [''])[0];
    const timeCells = [];
    const headCellRe = /<TD[^>]*>([\s\S]*?)<\/TD>/gi;
    let hm;
    while ((hm = headCellRe.exec(headHtml)) !== null) {
      const t = decodeHtmlEntities(hm[1]).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      if (t && t !== 'روز/ساعت' && /:/.test(t)) {
        const times = t.split(/\s+/).filter(Boolean);
        if (times.length >= 2) timeCells.push(times[0] + '-' + times[1]);
        else timeCells.push(times[0]);
      }
    }

    const body = m2Html.replace(/<\/?THEAD>/gi, '');
    const courseMap = new Map();

    function extractCourseFromTitle(title, day, textHint) {
      const nameM = title.match(/نام درس\s*:\s*(.+?)(?:\s*شماره درس|$)/);
      const codeM = title.match(/شماره درس\s*:\s*(\d+)/);
      const groupM = title.match(/گروه\s*:\s*(\d+)/);

      const normAll = (title + ' ' + (textHint || ''))
        .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
        .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
      const timeM = normAll.match(/ساعت\s*[:\-]?\s*([0-9]{1,2}:[0-9]{2}\s*[-–]\s*[0-9]{1,2}:[0-9]{2})/);
      const capM = normAll.match(/تعداد ثبت نامي\s*[:\-]?\s*(\d+)/);

      const courseName = normalizeCourseName(
        (nameM ? nameM[1] : cleanHtml(String(textHint || '').split('گروه')[0]))
          .replace(/\s+/g, ' ')
          .trim()
      );
      if (!courseName || !/نام درس/.test(title)) return;

      const code = codeM ? codeM[1] : '';
      const group = groupM ? groupM[1] : '';
      const classTime = timeM ? timeM[1].trim() : '';
      const capacity = capM ? capM[1] : '';
      const kCode = cleanCodeKey(code);
      const units = unitByCode[kCode] || 0;

      let parsedProf = '';
      const profM = (title + ' ' + (textHint || '')).match(
        /(?:نام\s*(?:استاد|مدرس)|استاد|مدرس)\s*[:\-]?\s*([^<\n\r]+?)(?=\s*(?:محل|امتحان|ساعت|تعداد|شماره|گروه|واحد|$))/i
      );
      if (profM) {
        parsedProf = normalizeCourseName(profM[1].trim());
      }
      if (!parsedProf && textHint) {
        const drM = textHint.match(/(?:دکتر|مهندس|استادیار|دانشیار)\s+([^\d<\n\r:]{3,30})/i);
        if (drM) {
          parsedProf = normalizeCourseName(drM[0].trim());
        }
      }
      const resolvedProf = parsedProf || professorByCode[kCode] || professorByName[courseName] || 'ـ';

      const hallM = textHint ? textHint.match(/محل\s*[:\-]?\s*(.+?)(?=\s*امتحان|$)/) : null;
      const examM = textHint ? textHint.match(/امتحان\s*[:\-]?\s*([0-9]{4}\/[0-9]{2}\/[0-9]{2})/) : null;
      let examTime = '';
      if (examM && textHint) {
        const afterExam = textHint.slice(textHint.indexOf('امتحان'));
        const et = afterExam.match(/ساعت\s*[:\-]?\s*([0-9]{1,2}:[0-9]{2}\s*[-–]\s*[0-9]{1,2}:[0-9]{2})/);
        if (et) examTime = et[1].trim();
      }

      const hall = (hallM ? hallM[1].replace(/\s+/g, ' ').trim() : '') || 'ـ';
      const slotTime = parseTimeRange(classTime) || 'ـ';
      const slot = day ? { day, time: slotTime, hall } : null;

      const key = code + '|' + group + '|' + courseName;
      if (!courseMap.has(key)) {
        courseMap.set(key, {
          id: code || courseName,
          code,
          name: courseName,
          group: group || '۰۱',
          units: units,
          type: 'ـ',
          professor: resolvedProf,
          days: day ? [day] : [],
          daySlots: slot ? [slot] : [],
          time: slotTime,
          hall,
          examDate: examM ? examM[1] : 'ـ',
          examTime: examTime ? parseTimeRange(examTime) : 'ـ',
          capacity: capacity || 'ـ',
          classTimeRaw: classTime,
          timeSlotsRaw: classTime ? [classTime] : [],
          isLive: true
        });
      } else {
        const cur = courseMap.get(key);
        if (resolvedProf !== 'ـ' && (!cur.professor || cur.professor === 'ـ')) cur.professor = resolvedProf;
        if (day && !cur.days.includes(day)) cur.days.push(day);
        if (!cur.daySlots) cur.daySlots = [];
        if (slot && !cur.daySlots.some(s => s.day === day && s.time === slotTime)) {
          cur.daySlots.push(slot);
        }
        if (units > 0) cur.units = units;
        if (classTime && !cur.timeSlotsRaw.includes(classTime)) {
          cur.timeSlotsRaw.push(classTime);
          if (!cur.classTimeRaw) {
            cur.classTimeRaw = classTime;
            cur.time = slotTime;
          }
        }
        if (hall && (cur.hall === 'ـ' || !cur.hall)) cur.hall = hall;
        if (examM && (!cur.examDate || cur.examDate === 'ـ')) cur.examDate = examM[1];
      }
    }

    // ── پارس موقعیتی: </TR> های تو در تو سطر را نمی‌شکنند ──
    // 1) همه جایگاه‌های هدر روز
    const dayMarkers = [];
    const dayCellRe = /<TD[^>]*>([\s\S]*?)<\/TD>/gi;
    let dcm;
    while ((dcm = dayCellRe.exec(body)) !== null) {
      const candidate = normalizeDayName(dcm[1]);
      if (['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه'].includes(candidate)) {
        // فقط اگر متن سلول عمدتاً همان نام روز است (سطر هدر، نه سلول درس)
        const plain = decodeHtmlEntities(dcm[1]).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
        if (plain.length < 25) {
          dayMarkers.push({ index: dcm.index, day: candidate });
        }
      }
    }

    // 2) همه TITLE های «نام درس» با نزدیک‌ترین روز قبلی
    const titleRe = /TITLE\s*=\s*"([^"]*)"/gi;
    let tm;
    while ((tm = titleRe.exec(body)) !== null) {
      const title = unescapeXmlAttr(tm[1]);
      if (!/نام درس/.test(title)) continue;

      let day = '';
      for (let i = dayMarkers.length - 1; i >= 0; i--) {
        if (dayMarkers[i].index < tm.index) {
          day = dayMarkers[i].day;
          break;
        }
      }

      const near = body.slice(tm.index, tm.index + 700);
      const textHint = decodeHtmlEntities(near).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      extractCourseFromTitle(title, day, textHint);
    }

    // fallback: اگر هیچ TITLE پیدا نشد
    if (courseMap.size === 0) {
      const titles = m2Html.match(/TITLE\s*=\s*"([^"]*نام درس[^"]*)"/gi) || [];
      for (const rawTitle of titles) {
        const title = unescapeXmlAttr(rawTitle.replace(/^TITLE\s*=\s*"/i, '').replace(/"$/i, ''));
        extractCourseFromTitle(title, '', '');
      }
    }

    const courses = [...courseMap.values()];
    let termId = termHint || '';
    if (!termId) {
      termId = mapTermFromTitle(outpar?.BMs || '');
    }
    return { termId, courses };
  }

  /**
   * پارس گزارش ۴۲۸ (برنامه امتحان) — داده در BMt با فیلدهای C1..C7
   * C1: شماره و گروه درس | C2: نام درس | C3: استاد | C4: روز
   * C5: تاریخ و ساعت | C6: محل | C7: مراقب
   */
  function parseReport428Exams(outpar, termHint) {
    const bmT = outpar?.BMt || '';
    if (!bmT || bmT === '<Root></Root>' || bmT.indexOf('<row') === -1) {
      return { termId: termHint || '', exams: [] };
    }
    const rows = parseBehestanXmlGrid(bmT);
    const exams = rows.map(row => {
      const codeGroup = cleanHtml(row.C1 || '');
      const codeM = codeGroup.match(/(\d{5,})/);
      const groupM = codeGroup.match(/(?:گروه|G)\s*[:\-]?\s*(\d+)/i) || codeGroup.match(/\s(\d{1,3})\s*$/);
      const when = cleanHtml(row.C5 || '');
      const day = normalizeCourseName(cleanHtml(row.C4 || ''));
      const dateM = when.match(/(\d{4}\/\d{1,2}\/\d{1,2})/);
      const timeM = when.match(/(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})/);
      return {
        id: codeM ? codeM[1] : codeGroup || row.C2,
        code: codeM ? codeM[1] : '',
        codeGroup,
        name: normalizeCourseName(cleanHtml(row.C2 || '')),
        professor: normalizeCourseName(cleanHtml(row.C3 || '')),
        day,
        examDate: dateM ? faDigits(dateM[1]) : day,
        examTime: timeM
          ? faDigits(timeM[1]) + ' - ' + faDigits(timeM[2])
          : faDigits(when),
        hall: normalizeCourseName(cleanHtml(row.C6 || '')) || 'ـ',
        invigilator: normalizeCourseName(cleanHtml(row.C7 || '')) || 'ـ',
        isLive: true
      };
    }).filter(e => e.name);

    rememberProfessors(exams);

    let termId = termHint || '';
    if (!termId) {
      const bms = String(outpar.BMs || '');
      if (bms.includes('05-04') && bms.includes('اول')) termId = '4041';
      else if (bms.includes('05-04') && bms.includes('دوم')) termId = '4042';
      else if (bms.includes('06-05')) termId = '4051';
    }
    return { termId, exams };
  }

  /**
   * پارس گزارش ۷۷ — «نتیجه ثبت نام دانشجو»
   * C1=شماره و گروه درس | C2=نام درس | C3=کل واحد | C5=وضعیت | C6=نوع درس | C7=نام استاد | C8=روز و ساعت
   */
  function parseReport77(outpar, termHint) {
    const bmT = String(outpar?.BMt || '');
    if (!bmT || bmT.indexOf('<row') === -1) {
      return { termId: termHint || '4051', courses: [] };
    }
    const rows = parseBehestanXmlGrid(bmT);
    const courses = rows.map(row => {
      const codeGroup = cleanHtml(row.C1 || '');
      const code = (codeGroup.match(/^(\d+)/) || [])[1] || codeGroup;
      const group = (codeGroup.match(/_(\d+)/) || [])[1] || '۰۱';
      const name = normalizeCourseName(cleanHtml(row.C2 || ''));
      const units = parseFloat(cleanHtml(row.C3 || '0')) || 0;
      const professor = normalizeCourseName(cleanHtml(row.C7 || '')) || 'ـ';
      const statusRaw = cleanHtml(row.C5 || '');
      const typeRaw = cleanHtml(row.C6 || '');
      return {
        id: code,
        code,
        group,
        name,
        units,
        professor,
        type: typeRaw,
        statusRaw,
        isLive: true,
      };
    }).filter(c => c.name);

    rememberProfessors(courses);
    rememberCourseUnits(courses);

    let termId = termHint || '';
    if (!termId) {
      const bms = String(outpar?.BMs || '');
      if (bms.includes('06-05')) termId = '4051';
      else if (bms.includes('05-04') && bms.includes('دوم')) termId = '4042';
      else if (bms.includes('05-04')) termId = '4041';
    }
    return { termId: termId || '4051', courses };
  }

  /**
   * پارس گزارش ۸۸ — «برنامه هفتگی در طول ثبت‌نام»
   * BMt چند row دارد؛ هر row یک درس:
   * C1=کد_گروه | C2=نام | C3=واحد | C5=استاد
   * C6..C12 = شنبه..جمعه با محتوای "HH:MM-HH:MM محل"
   * C13=روز امتحان | C14=تاریخ و ساعت امتحان
   */
  function parseReport88Registration(outpar, termHint) {
    const bmT = String(outpar?.BMt || '');
    if (!bmT || bmT.indexOf('<row') === -1) {
      return { termId: termHint || '4051', courses: [] };
    }

    const dayCols = {
      C6: 'شنبه',
      C7: 'یکشنبه',
      C8: 'دوشنبه',
      C9: 'سه‌شنبه',
      C10: 'چهارشنبه',
      C11: 'پنجشنبه',
      C12: 'جمعه'
    };

    const rows = parseBehestanXmlGrid(bmT);
    const courses = rows.map(row => {
      const codeGroup = cleanHtml(row.C1 || '');
      const code = (codeGroup.match(/^(\d+)/) || [])[1] || codeGroup;
      const group = (codeGroup.match(/_(\d+)/) || [])[1] || '۰۱';
      const days = [];
      let firstTime = '';
      let firstHall = '';

      for (const [col, day] of Object.entries(dayCols)) {
        const cell = cleanHtml(row[col] || '');
        if (!cell) continue;
        const timeM = cell.match(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/);
        const hall = cell.replace(/\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}/, '').trim() || 'ـ';
        if (timeM) {
          days.push(day);
          if (!firstTime) {
            // ۸۸: "16:30-18:00" یعنی start-end → برای parseTimeRange که end-start است، جابه‌جا می‌کنیم
            firstTime = parseTimeRange(timeM[2] + '-' + timeM[1]);
            firstHall = hall;
          }
        }
      }

      const examRaw = cleanHtml(row.C14 || '');
      const examDay = cleanHtml(row.C13 || '');
      const examDateM = examRaw.match(/(\d{4}\/\d{1,2}\/\d{1,2})/);
      const examTimeM = examRaw.match(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/);

      return {
        id: code,
        code,
        group: group || '۰۱',
        name: normalizeCourseName(cleanHtml(row.C2 || '')),
        units: parseInt(cleanHtml(row.C3 || '0'), 10) || 0,
        professor: normalizeCourseName(cleanHtml(row.C5 || '')) || 'ـ',
        type: 'ثبت‌نام',
        days: days.length ? days : (examDay ? [normalizeDayName(examDay)] : []),
        time: firstTime || 'ـ',
        hall: firstHall || 'ـ',
        examDate: examDateM ? faDigits(examDateM[1]) : 'ـ',
        examTime: examTimeM ? parseTimeRange(examTimeM[2] + '-' + examTimeM[1]) : 'ـ',
        classTimeRaw: firstTime ? firstTime.replace(/ /g, '') : '',
        timeSlotsRaw: days.length ? [] : [],
        isLive: true,
        isRegistration: true
      };
    }).filter(c => c.name);

    rememberProfessors(courses);
    rememberCourseUnits(courses);

    // استخراج ترم از BMs
    let termId = termHint || '';
    if (!termId) {
      const bms = String(outpar.BMs || '');
      if (bms.includes('06-05')) termId = '4051';
      else if (bms.includes('05-04') && bms.includes('دوم')) termId = '4042';
      else if (bms.includes('05-04')) termId = '4041';
    }
    return { termId: termId || '4051', courses };
  }

  /**
   * پارس خلاصه وضعیت دروس F1814 (فرم ۱۱۱۲۶)
   * گریدها: byType (عمومی/پایه/...)، byStatus، ...
   */
  function parseF1814CurriculumStats(data) {
    const grids = data.rset?.grd || [];
    const pick = (gi) => {
      const xml = grids[gi]?.xml || '';
      return parseBehestanXmlGrid(xml).map(row => ({
        id: row.F1 || row.F2,
        label: cleanHtml(row.F3),
        count: parseInt(row.F4 || '0', 10) || 0,
        units: parseFloat(row.F5 || '0') || 0
      })).filter(r => r.label);
    };
    return {
      byType: pick(0),
      byStatus: pick(1),
      byGradeStatus: pick(2),
      byStanding: pick(3)
    };
  }

  function sendData(dataType, payload) {
    try {
      window.postMessage({
        action: 'SARVESTAN_INTERCEPTED_DATA',
        dataType: dataType,
        payload: payload,
        source: 'sarvestan-interceptor'
      }, '*');
    } catch (err) {
      console.warn('[Sarvestan] sendData error:', err);
    }
  }

  // ── پردازش پاسخ‌های API سامانه بهستان ──
  function processResponseData(url, responseText, requestText) {
    if (!responseText || responseText.length < 30) return;
    try {
      if (!isManualLogoutLocked()) {
        rememberFromText(requestText);
        rememberFromText(responseText);
      }

      const data = JSON.parse(responseText);
      if (!data) return;

      // ۱. رهگیری اطلاعات نشست و شماره دانشجویی از sys.svc
      if (url.includes('sys.svc') && data.outpar) {
        if (isManualLogoutLocked() || userLoggedOut) return;
        rememberFromText(responseText);
        if (requestText) rememberFromText(requestText);
        const std = data.outpar.std || localStorage.getItem('un') || localStorage.getItem('std') || localStorage.getItem('stdno') || localStorage.getItem('studentId');
        const u = data.outpar.u || localStorage.getItem('u') || localStorage.getItem('uid');
        const sid = data.oaut?.rp?.sid || sessionCache.sid || localStorage.getItem('sid');
        if (sid) sessionCache.sid = sid;
        if (std) sessionCache.studentId = std;
        if (u) sessionCache.userId = u;
        if (std || u) {
          sendData('session_info', {
            studentId: std,
            userId: u,
            sid: sid
          });
          sendData('profile_update', {
            studentId: std,
            userId: u
          });
          triggerProactiveSync();
        }
      }

      // ViewReport همیشه پردازش شود (حتی اگر لاگاوت بود، داده‌ی صفحهٔ باز شده مهم است)
      if (url.includes('ViewReport') || url.includes('BAS0237')) {
        const outpar = data.outpar || {};
        let formCode = '';
        try {
          if (requestText) {
            const rq = JSON.parse(requestText);
            formCode = String(rq?.rp?.f || '');
          }
        } catch (_) {}
        const bms = String(outpar.BMs || '');
        if (!formCode) {
          const fm = bms.match(/شماره گزارش\s*:\s*(\d+)/);
          if (fm) formCode = fm[1];
        }
        // تشخیص از متن سربرگ گزارش
        if (!formCode && bms.includes('برنامه هفتگي')) formCode = '78';
        if (!formCode && (bms.includes('ثبت‌نام') || bms.includes('88') || bms.includes('تأييديه ثبت'))) formCode = '88';
        if (!formCode && bms.includes('نتيجه ثبت')) formCode = '77';
        if (!formCode && (bms.includes('امتحان') || bms.includes('428'))) formCode = '428';

        // استخراج مشخصات دانشجو — دقیقاً با معنای کانونیکال اندروید (parseReport88Meta):
        // تنها برای گزارش ۸۸ — B1=شناسه AUW (نه شماره دانشجو!)، B2=نام، B3=کد دانشکده،
        // B4=دانشکده، B5=ترم، B6=مقطع، L1 یا B4=رشته؛ شماره دانشجو فقط از متن رسمی هدر
        // (در گزارش‌های دیگر L1/B4 ستون‌های دیتا هستند — مثل L1=واحد — نه مشخصات!)
        const isReport88 = formCode === '88';
        const texty = (v) => Boolean(v) && !/^[0-9۰-۹]+(?:[.,][0-9۰-۹]+)?$/.test(String(v).trim());
        const metaPicked = (re) => {
          const m = String(outpar.BMt || '').match(re);
          const v = m ? cleanHtml(decodeHtmlEntities(m[1])) : '';
          // مقدار عددیِ خالص (مثل L1=16 یعنی تعداد واحد) مشخصات نیست
          return texty(v) ? v : null;
        };
        const b2Name = metaPicked(/\bB2=["']([^"']+)["']/i);
        const b4Faculty = metaPicked(/\bB4=["']([^"']+)["']/i);
        const b6Degree = metaPicked(/\bB6=["']([^"']+)["']/i);
        const b5Term = metaPicked(/\bB5=["']([^"']+)["']/i);
        let l1Major = metaPicked(/\bL1=["']([^"']+)["']/i);
        if (!l1Major) l1Major = b4Faculty;

        const allReportText = (bms + ' ' + String(outpar.BMt || '')).replace(/[۰-۹]/g, d => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)]);
        const bmsStdMatch = allReportText.match(/(?:شماره|کد)\s*(?:دانشجوی[یي]|دانشجو)?\s*[:\-]?\s*(\d{7,10})/i) ||
                            allReportText.match(/\b(40[0-9]{5,8}|9[5-9][0-9]{5,8})\b/);
        const rawNameMatch = (bms + ' ' + String(outpar.BMt || '')).match(/(?:نام\s*و\s*نام\s*خانوادگی|نام\s*دانشجو)\s*[:\-]?\s*([^\d\n\r:—\-]{3,35})(?=\s*(?:شماره|دانشکده|رشته|دوره|مقطع|$))/i);
        const bmsName = rawNameMatch && texty(rawNameMatch[1]) ? rawNameMatch[1].trim() : null;

        const sId = (bmsStdMatch ? bmsStdMatch[1] : null); // B1 را به‌عنوان شمارهٔ دانشجو استفاده نمی‌کنیم — شناسهٔ AUW است
        const sName = b2Name || bmsName;
        const sFaculty = isReport88 ? b4Faculty : null;
        const sMajor = isReport88 ? l1Major : null;
        const sDegree = isReport88 ? b6Degree : null;
        const sTermTitle = isReport88 ? b5Term : null;

        if (sId || sName || sDegree || sFaculty) {
          if (sId && !sessionCache.studentId) sessionCache.studentId = sId;
          sendData('profile_update', {
            ...(sId ? { studentId: sId } : {}),
            ...(sName ? { fullName: sName } : {}),
            ...(sFaculty ? { faculty: sFaculty } : {}),
            ...(sMajor ? { major: sMajor } : {}),
            ...(sDegree ? { degree: sDegree } : {}),
            ...(sTermTitle ? { term: sTermTitle } : {}),
            isLoggedIn: true
          });
        }

        let termHint = '';
        try {
          if (requestText) {
            const rq = JSON.parse(requestText);
            const bmv = String(rq?.r?.BMv || '');
            const tm = bmv.match(/M="(\d+)"/);
            if (tm) termHint = tm[1];
          }
        } catch (_) {}
        if (!termHint) {
          // BMv پاسخ هم ممکن است ترم را داشته باشد
          const bmvResp = String(outpar.BMv || '');
          const tm2 = bmvResp.match(/M="(\d+)"/);
          if (tm2) termHint = tm2[1];
        }

        if (formCode === '78') {
          const parsed = parseReport78Schedule(outpar, termHint);
          const courseCount = parsed && parsed.courses ? parsed.courses.length : 0;
          if (courseCount > 0) {
            const termId = parsed.termId || termHint || '4051';
            // غنی‌سازی با اساتید و واحدهای شناخته‌شده
            for (const c of parsed.courses) {
              const k = cleanCodeKey(c.code);
              if (!c.professor || c.professor === 'ـ') {
                c.professor = (k && professorByCode[k]) || professorByName[c.name] || 'ـ';
              }
              if (!c.units || c.units === 0) {
                c.units = (k && unitByCode[k]) || 0;
              }
            }
            sendData('schedule', { termId, courses: parsed.courses, source: '78' });
            console.log(
              '[Sarvestan] ✅ Report 78 schedule captured:',
              termId,
              courseCount,
              'courses:',
              parsed.courses.map(c => `${c.name} (${c.professor})`).join(' | ')
            );
          } else {
            console.log('[Sarvestan] Report 78 empty for term', termHint || parsed?.termId);
          }
        } else if (formCode === '77') {
          const parsed77 = parseReport77(outpar, termHint);
          if (parsed77.courses.length > 0) {
            const termId = parsed77.termId || termHint || '4051';
            sendData('reg77', { termId, courses: parsed77.courses });
            console.log(
              '[Sarvestan] ✅ Report 77 registration results captured:',
              termId,
              parsed77.courses.length,
              'professors:',
              parsed77.courses.map(c => `${c.name} (${c.professor})`).join(' | ')
            );
          } else {
            console.log('[Sarvestan] Report 77 empty for term', termHint || parsed77.termId);
          }
        } else if (formCode === '88') {
          const parsed88 = parseReport88Registration(outpar, termHint);
          if (parsed88.courses.length > 0) {
            const termId = parsed88.termId || termHint || '4051';
            sendData('schedule', { termId, courses: parsed88.courses, source: '88' });
            console.log(
              '[Sarvestan] ✅ Report 88 registration schedule captured:',
              termId,
              parsed88.courses.length,
              parsed88.courses.map(c => c.name).join(' | ')
            );
          } else {
            console.log('[Sarvestan] Report 88 empty for term', termHint || parsed88.termId);
          }
        } else if (formCode === '428') {
          const parsed428 = parseReport428Exams(outpar, termHint);
          if (parsed428.exams.length > 0) {
            const termId = parsed428.termId || termHint || '4051';
            sendData('exams', { termId, exams: parsed428.exams });
            console.log(
              '[Sarvestan] ✅ Report 428 exams captured:',
              termId,
              parsed428.exams.length,
              parsed428.exams.map(e => e.name).join(' | ')
            );
          } else {
            console.log('[Sarvestan] Report 428 empty for term', termHint || parsed428.termId);
          }
        } else if (formCode === '284') {
          const parsed284 = __SARVESTAN_SHARED_PARSERS__.parseReport284Curriculum(outpar);
          if (parsed284) {
            capturedReport284 = parsed284;
            sendData('curriculum_report', parsed284);
            console.log('[Sarvestan] ✅ Report 284 curriculum captured, sig=', parsed284.programSignature?.raw || 'none');
          }
        } else if (formCode === '272' || formCode === '1272') {
          const parsed272 = __SARVESTAN_SHARED_PARSERS__.parseReport272Curriculum(outpar, formCode);
          if (parsed272) {
            capturedReport284 = parsed272;
            sendData('curriculum_report', parsed272);
            if (parsed272.birthDate) {
              sendData('profile_update', { birthDate: parsed272.birthDate });
            }
            console.log('[Sarvestan] ✅ Report ' + formCode + ' curriculum captured, categories=', parsed272.categories.length);
          }
        } else if (formCode === '271' || formCode === '1225') {
          const parsedPrereq = __SARVESTAN_SHARED_PARSERS__.parseLivePrereqProgram(outpar, formCode);
          if (parsedPrereq) {
            sendData('prereq_graph', parsedPrereq);
            console.log('[Sarvestan] ✅ Report ' + formCode + ' live prereq graph captured, courses=', Object.keys(parsedPrereq.byCode || {}).length);
          }
        } else if (formCode === '107') {
          let facHint = '';
          try {
            if (requestText) {
              const rq = JSON.parse(requestText);
              const fm = String(rq?.r?.BMu || '').match(/<N[^>]*id="12"[^>]*M="(\d{2})"/);
              if (fm) facHint = fm[1];
            }
          } catch (_) {}
          const parsed107 = __SARVESTAN_SHARED_PARSERS__.parseReport107Rules(outpar, { facultyCode: facHint });
          if (parsed107?.faculties && Object.keys(parsed107.faculties).length) {
            sendData('report107_faculty', {
              universityId: detectUniFromOrigin(),
              faculties: parsed107.faculties,
            });
            console.log('[Sarvestan] ✅ Report 107 faculties captured:', Object.keys(parsed107.faculties).join(', '));
          }
        } else if (outpar.BMt || outpar.BMs) {
          console.log('[Sarvestan] ViewReport form=' + (formCode || '?') + ' BMtLen=' + String(outpar.BMt || '').length);
        }
      }

      // ۲. کارنامه، وضعیت تحصیلی، دروس و وضعیت مالی (STDTOTALINFOTrmStat_BEH)
      if (url.includes('STDTOTALINFOTrmStat')) {
        const grids = data.rset?.grd || [];
        
        // الف) پردازش دروس از گرید ۱ (AUWr)
        let allCourses = [];
        if (grids[1] && grids[1].xml) {
          const courseRows = parseBehestanXmlGrid(grids[1].xml);
          allCourses = courseRows.map(row => {
            const code = (row.F3 || '') + (row.F4 || '') + (row.F5 || '') || row.F2 || '';
            const statusRaw = cleanHtml(row.F10 || '');
            const gradeModeRaw = cleanHtml(row.F11 || '');
            const crsModeRaw = cleanHtml(row.F12 || '');
            const typeRaw = cleanHtml(row.F13 || '');
            const regTypeRaw = cleanHtml(row.F23 || '');
            const a0 = String(row.A0 || '').trim();
            const gradeRaw = String(row.F9 || '').trim();

            const isDropped = /حذف\s*اضطرار|حذف\s*شده|حذف\s*ايثار|حذف\s*ایثار|cancell?ed|dropped/i.test(`${gradeModeRaw} ${crsModeRaw} ${statusRaw}`);
            const isWait = a0 === '3' || /انتظار|ليست\s*انتظار|لیست\s*انتظار|wait\s*list|waitlist/i.test(`${regTypeRaw} ${gradeModeRaw} ${crsModeRaw} ${statusRaw}`);

            let regStatus = 'registered';
            let status = statusRaw;
            let displayGrade = gradeRaw;

            if (isDropped) {
              regStatus = 'dropped';
              status = 'حذف اضطراری';
              displayGrade = 'حذف';
            } else if (isWait) {
              regStatus = 'waitlist';
              status = 'در انتظار';
              displayGrade = 'انتظار';
            } else if (gradeRaw && gradeRaw !== 'ـ' && gradeRaw !== '-') {
              const g = parseFloat(gradeRaw.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
              if (!isNaN(g)) {
                status = g >= 10 ? 'قبول' : 'مردود';
              }
            }

            return {
              code,
              name: normalizeCourseName(cleanHtml(row.F1)),
              group: cleanHtml(row.F2).match(/گروه\s*(\S+)/)?.[1] || cleanHtml(row.F6) || '',
              units: parseInt(row.F7 || '0', 10),
              grade: displayGrade,
              rawGrade: gradeRaw,
              status,
              regStatus,
              isDropped,
              isWaitlist: isWait,
              type: typeRaw || 'تخصصی',
              tuitionRial: row.F15 || '',
              termId: String(row.F18 || '').trim(),
              note: cleanHtml(row.F17) || ''
            };
          }).filter(c => c.name);

          if (allCourses.length > 0) {
            capturedCoursesList = allCourses;
            rememberCourseUnits(allCourses);
            sendData('courses', allCourses);
            // اگر برنامه قبلاً ذخیره شده بود، واحد/نام را غنی کن
            sendData('schedule_enrich', { courses: allCourses });
            console.log('[Sarvestan] ✅ Captured all courses:', allCourses.length);
          }
        }

        // ب) پردازش اطلاعات مالی و بدهی از گرید ۲ (AVVY)
        if (grids[2] && grids[2].xml) {
          const finRows = parseBehestanXmlGrid(grids[2].xml);
          let latestDebtRial = 0;
          let overallDebtRial = 0;
          const termsSummary = finRows.map(row => {
            const numDebt = parseInt(String(row.F9 || '').replace(/[^\d]/g, '') || '0', 10);
            const rowOverall = parseInt(String(row.F13 || '').replace(/[^\d]/g, '') || '0', 10);
            if (rowOverall > 0 && overallDebtRial === 0) overallDebtRial = rowOverall;
            if (numDebt > 0 && latestDebtRial === 0) latestDebtRial = numDebt;

            const totalBill = parseInt((row.F7 || '0').replace(/[^\d]/g, ''), 10);
            const totalPaid = parseInt((row.F8 || '0').replace(/[^\d]/g, ''), 10);
            const fixed = parseInt((row.F1 || '0').replace(/[^\d]/g, ''), 10);
            const variable = parseInt((row.F2 || '0').replace(/[^\d]/g, ''), 10);
            const insurance = parseInt((row.F3 || '0').replace(/[^\d]/g, ''), 10);
            const tid = String(row.F10 || '').trim();

            return {
              termId: tid,
              termTitle: cleanHtml(row.F11) || `ترم ${tid}`,
              fixedTuitionRial: fixed,
              variableTuitionRial: variable,
              insuranceRial: insurance,
              totalBillRial: totalBill,
              totalPaidRial: totalPaid,
              debtRial: numDebt,
              debtToman: Math.floor(numDebt / 10),
              status: numDebt > 0 ? `${Math.floor(numDebt / 10).toLocaleString('fa-IR')} تومان بدهکار` : 'تسویه کامل'
            };
          });

          const finalTotalDebt = overallDebtRial > 0 ? overallDebtRial : latestDebtRial;
          sendData('finance', {
            totalDebtRial: finalTotalDebt,
            totalDebtToman: Math.floor(finalTotalDebt / 10),
            statusText: finalTotalDebt > 0 ? 'بدهکار' : 'تسویه حساب کامل',
            termsSummary: termsSummary
          });
          console.log('[Sarvestan] ✅ Captured financial status: Debt =', finalTotalDebt);
        }

        // ج) پردازش کارنامه رسمی و معدل از گرید ۳ (AfqV) یا گرید ۰ (AUWp)
        let transcripts = [];
        let finalGpa = '';
        let finalTotalUnits = 0;
        let finalStanding = 'عادی';

        if (grids[3] && grids[3].xml) {
          const gpaRows = parseBehestanXmlGrid(grids[3].xml);
          transcripts = gpaRows.map(row => {
            const termId = String(row.F1 || '').trim();
            const tCourses = allCourses.filter(c => c.termId === termId);
            const regUnits = parseInt(row.F3 || '0', 10);
            const termUnits = parseInt(row.F5 || row.F6 || row.F3 || '0', 10);
            const totUnits = parseInt(row.F7 || row.F4 || '0', 10);
            const droppedUnits = parseInt(row.F10 || '0', 10);
            const termGpa = (row.F12 || '').trim();
            const cumGpa = (row.F13 || '').trim();

            if (totUnits > finalTotalUnits) finalTotalUnits = totUnits;
            if (cumGpa) finalGpa = cumGpa;

            const gpaNum = parseFloat(termGpa.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
            let standing = 'عادی';
            if (gpaNum >= 19) standing = 'ممتاز';
            else if (gpaNum >= 17) standing = 'معدل الف';
            else if (gpaNum < 10) standing = 'مشروط';

            return {
              termId: termId,
              termTitle: cleanHtml(row.F2) ? `نیم‌سال تحصیلی ${termId}` : `ترم ${termId}`,
              termGpa: termGpa || 'ـ',
              cumulativeGpa: cumGpa || termGpa,
              passedUnits: termUnits,
              unitsPassed: termUnits,
              registeredUnits: regUnits,
              droppedUnits: droppedUnits,
              totalPassedUnits: totUnits,
              termStatus: cleanHtml(row.F2),
              standing,
              courses: tCourses
            };
          }).filter(t => t.termId);
        } else if (grids[0] && grids[0].xml) {
          const termRows = parseBehestanXmlGrid(grids[0].xml);
          transcripts = termRows.map(row => {
            const termId = String(row.F13 || '').trim();
            const tCourses = allCourses.filter(c => c.termId === termId);
            const passed = parseInt(row.F5 || row.F6 || '0', 10);
            const total = parseInt(row.F4 || '0', 10);
            if (total > finalTotalUnits) finalTotalUnits = total;
            const gpaNum = parseFloat(String(row.F1 || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
            let standing = 'عادی';
            if (gpaNum >= 19) standing = 'ممتاز';
            else if (gpaNum >= 17) standing = 'معدل الف';
            else if (gpaNum < 10) standing = 'مشروط';

            return {
              termId: termId,
              termTitle: cleanHtml(row.F15) || `ترم ${termId}`,
              termGpa: (row.F1 || '').trim(),
              cumulativeGpa: '',
              passedUnits: passed,
              unitsPassed: passed,
              totalPassedUnits: total,
              termStatus: cleanHtml(row.F16) || '',
              standing,
              courses: tCourses
            };
          }).filter(t => t.termId);
        }

        if (!finalTotalUnits) {
          const passedCourses = allCourses.filter(c => 
            c.regStatus !== 'dropped' && 
            c.regStatus !== 'waitlist' && 
            !/حذف|انتظار/i.test(c.status) &&
            (c.regStatus === 'passed' || parseFloat(c.grade) >= 10)
          );
          finalTotalUnits = passedCourses.reduce((s, c) => s + (c.units || 0), 0);
        }

        const gpaFloat = parseFloat(String(finalGpa).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
        if (gpaFloat >= 19) finalStanding = 'ممتاز (دانشجوی برتر)';
        else if (gpaFloat >= 17) finalStanding = 'معدل الف';
        else if (gpaFloat < 10) finalStanding = 'مشروط';

        if (transcripts.length > 0) {
          sendData('transcripts', transcripts);
          sendData('profile_update', {
            gpa: finalGpa || (transcripts[0]?.termGpa ?? 'ـ'),
            totalUnitsPassed: finalTotalUnits,
            standing: finalStanding
          });
          console.log('[Sarvestan] ✅ Transcripts & GPA captured:', transcripts.length, 'terms, GPA:', finalGpa);
        }
      }

      // ۳. عکس پرسنلی و اطلاعات فردی (STD_Personally)
      if (url.includes('STD_Personally')) {
        const update = {};
        const photoUrl = extractPhotoDataUrl(data.outpar?.AUWw);
        if (photoUrl) update.photo = photoUrl;
        if (data.outpar?.AHex) {
          const rawBday = String(data.outpar.AHex)
            .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
            .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
            .trim();
          const sepMatch = rawBday.match(/(\d{2,4})[/.-](\d{1,2})[/.-](\d{1,2})/);
          const compactMatch = !sepMatch ? rawBday.match(/\b(\d{4})(\d{2})(\d{2})\b/) : null;
          const bm = sepMatch || compactMatch;
          const normalized = bm
            ? `${bm[1].padStart(4, '13')}/${bm[2].padStart(2, '0')}/${bm[3].padStart(2, '0')}`
            : rawBday.replace(/[.-]/g, '/');
          if (normalized) update.birthDate = normalized;
        }
        if (data.outpar?.AYbw) {
          const fn = cleanHtml(data.outpar.AYbw);
          if (fn) update.firstName = fn;
        }
        if (Object.keys(update).length > 0) {
          sendData('profile_update', update);
          if (photoUrl) {
            console.log('[Sarvestan] ✅ Clean student photo captured, len=', photoUrl.length);
          }
          if (update.birthDate || update.firstName) {
            console.log('[Sarvestan] ✅ Personal details captured:', Boolean(update.birthDate), Boolean(update.firstName));
          }
        }
      }

      // ۳ب. خلاصه وضعیت دروس (F1814 / فرم ۱۱۱۲۶)
      if (url.includes('F1814') || url.includes('STDAllCrs')) {
        if (data.rset?.grd) {
          const stats = parseF1814CurriculumStats(data);
          if (stats.byType.length || stats.byStatus.length) {
            sendData('curriculum_stats', stats);
            console.log('[Sarvestan] ✅ F1814 curriculum stats:', stats.byType.length, 'types');
          }
        }
      }

      // ۴. پیشخوان خدمت، گردش‌کارها و نامه‌ها (DASHBOARD_BEH)
      if (url.includes('DASHBOARD_BEH')) {
        const grids = data.rset?.grd || [];
        for (const grid of grids) {
          if (!grid.xml) continue;
          const rows = parseBehestanXmlGrid(grid.xml);
          if (rows.length > 0 && rows[0].F3 && (rows[0].F6 || rows[0].F7)) {
            const workflows = rows.map(row => ({
              workflowId: row.F1 || '',
              type: cleanHtml(row.F3),
              description: cleanHtml(row.F6),
              date: cleanHtml(row.F7),
              statusCode: row.F8 || '',
              subject: cleanHtml(row.F3),
              category: cleanHtml(row.F3),
              status: cleanHtml(row.F6) ? 'در حال بررسی' : 'جاری'
            }));

            if (workflows.length > 0) {
              sendData('workflows', workflows);
              console.log('[Sarvestan] ✅ Workflows captured:', workflows.length);
            }
          }
        }
      }

      // ۵. گزارش برنامه و امتحانات (گزارش ۴۲۸ / ۷۸ در ViewReport)
      // پارس ۷۸ بالاتر انجام شد؛ اینجا فقط لاگ تشخیص ۴۲۸
      if (url.includes('ViewReport') || url.includes('BAS0237')) {
        const bms = String((data.outpar && data.outpar.BMs) || '');
        if (bms.includes('امتحان پايان ترم') || bms.includes('برنامه امتحان')) {
          console.log('[Sarvestan] Exam report (428) detected — structured parse pending');
        }
      }

    } catch (e) {
      // ignore non-JSON or parsing error
    }
  }

  // ── هوک کردن XMLHttpRequest ──
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function(method, url) {
    this._sarvUrl = url;
    return origOpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.send = function() {
    try {
      if (typeof arguments[0] === 'string') this._sarvBody = arguments[0];
    } catch (_) {}
    this.addEventListener('load', function() {
      try {
        if (this._sarvBody) rememberFromText(this._sarvBody);
        if (this._sarvUrl && this.responseText) {
          processResponseData(this._sarvUrl, this.responseText, this._sarvBody);
        }
      } catch(e) {}
    });
    return origSend.apply(this, arguments);
  };

  // ── هوک کردن Fetch ──
  const origFetch = window.fetch;
  window.fetch = function() {
    const url = typeof arguments[0] === 'string' ? arguments[0] : arguments[0]?.url || '';
    let reqBody = '';
    try {
      if (arguments[1] && typeof arguments[1].body === 'string') reqBody = arguments[1].body;
    } catch (_) {}
    return origFetch.apply(this, arguments).then(function(response) {
      if (url.includes('.svc/') || url.includes('/frm/')) {
        try {
          response.clone().text().then(function(text) {
            processResponseData(url, text, reqBody);
          }).catch(function() {});
        } catch(e) {}
      }
      return response;
    });
  };

  // ── موتور فعال سنک خودکار (Active Proactive Fetch) ──
  let hasSynced = false;
  let skipLogAt = 0;
  let userLoggedOut = false; // پس از لاگاوت صریح یا پایان نشست بهستان
  let queueRunning = false; // جلوگیری از اجرای هم‌زمان دو صف سنک
  let lastQueueRunAt = 0;   // آخرین بار که صف کامل فعال سنک اجرا شد

  // کش نشست از ترافیک واقعی (فقط تا زمانی که نشست واقعی باشد)
  const sessionCache = {
    sid: null,
    ticket: null,
    studentId: null,
    userId: null
  };

  function clearSessionCache() {
    sessionCache.sid = null;
    sessionCache.ticket = null;
    sessionCache.studentId = null;
    sessionCache.userId = null;
    console.log('[Sarvestan] sessionCache cleared');
  }

  function getCookie(name) {
    try {
      const match = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
      return match ? decodeURIComponent(match[1]) : null;
    } catch {
      return null;
    }
  }

  function findStudentInfoInDOM() {
    let std = null;
    let name = null;

    // ۱. بررسی حافظه محلی و سشن
    try {
      std = localStorage.getItem('un') || localStorage.getItem('std') || localStorage.getItem('stdno') || localStorage.getItem('studentId') ||
            sessionStorage.getItem('un') || sessionStorage.getItem('std');
    } catch {}

    // ۲. بررسی کوکی‌ها
    if (!std) {
      std = getCookie('un') || getCookie('std') || getCookie('studentId') || getCookie('stdno');
    }

    // ۳. بررسی فیلدهای ورودی و هیدین فرم‌ها
    if (!std) {
      try {
        const inp = document.querySelector('input[name="un"], input[name="std"], input[name="AUWo"], #Fld_StdNo');
        if (inp && inp.value && /^\d{7,10}$/.test(inp.value.trim())) std = inp.value.trim();
      } catch {}
    }

    // ۴. بررسی المان‌های ساختار یافته با شناسه مشخص
    try {
      const stdEl = document.querySelector('#Fld_StdNo, #lblStdNo, [id*="StdNo"], [id*="StudentNo"]');
      if (stdEl && stdEl.innerText) {
        const m = stdEl.innerText.replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).match(/\b\d{7,10}\b/);
        if (m) std = m[0];
      }
      const nameEl = document.querySelector('#Fld_StdName, #lblStdName, #lblUserName, [id*="StdName"], .user-title, .user-name, .header-user');
      if (nameEl && nameEl.innerText) {
        const n = nameEl.innerText.replace(/^(دانشجو|کاربر|نام)\s*[:\-]?\s*/, '').trim();
        if (n && n.length > 2 && !n.includes('ورود')) name = n;
      }
    } catch {}

    // ۵. بررسی متن بدنه صفحه در صورت نبودن المان اختصاصی
    if (!std && document.body) {
      const text = document.body.innerText.replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
      const m = text.match(/(?:شماره|کد)\s*(?:دانشجوی[یي]|دانشجو)?\s*[:\-]?\s*([0-9]{7,10})/i) ||
                text.match(/\b(40[0-9]{5,8}|9[5-9][0-9]{5,8})\b/);
      if (m) std = m[1];
    }

    return { studentId: std, studentName: name };
  }

  /** تشخیص جامع و انعطاف‌پذیر نشست فعال بهستان / گلستان برای تمام دانشگاه‌ها */
  function isBehestanSessionAlive() {
    if (userLoggedOut || isManualLogoutLocked()) return false;
    try {
      // الف: توکن مستقیم در حافظه یا کش
      const sid = getSid();
      const ticket = getTicket();
      if (ticket && String(ticket).length > 10 && sid) return true;
      if (sid && sid.length > 8) return true;
      if (sessionCache.sid || sessionCache.ticket) return true;

      // ب: مشخصات دانشجو در DOM، فرم‌ها یا کوکی‌ها
      const info = findStudentInfoInDOM();
      if (info.studentId && info.studentId !== 'ـ') return true;
      if (info.studentName && info.studentName.length > 2) return true;

      // ج: کوکی‌های لاگین موفق
      const cookies = document.cookie || '';
      if (cookies.includes('sid=') || cookies.includes('Ticket=') || cookies.includes('ASP.NET_SessionId=') || cookies.includes('JSESSIONID=')) {
        const isLoginPage = window.location.pathname.toLowerCase().includes('login') &&
                            Boolean(document.querySelector('input[type="password"]'));
        if (!isLoginPage) return true;
      }

      // د: کلمات کلیدی پرتال احرازشده
      const rawText = document.body ? document.body.innerText : '';
      if (rawText && (
        rawText.includes('خروج از سامانه') ||
        rawText.includes('اطلاعات تحصیلی') ||
        rawText.includes('گزارش های آموزش') ||
        rawText.includes('پیشخوان خدمت') ||
        rawText.includes('کارنامه ترمی') ||
        rawText.includes('تاییدیه ثبت نام')
      )) {
        return true;
      }

      return false;
    } catch {
      return false;
    }
  }

  /** لاگاوت صریح از داشبورد یا خروج از بهستان */
  function markLoggedOut(reason) {
    if (userLoggedOut) return;
    userLoggedOut = true;
    hasSynced = true;
    clearSessionCache();
    try {
      localStorage.setItem('sarvestan_manual_logout', '1');
    } catch (_) {}
    console.log('[Sarvestan] logged out —', reason);
    sendData('session_logout', { reason: reason || 'user' });
  }

  function markLoggedIn() {
    if (!userLoggedOut) return;
    // فقط با ورود دوباره بهستان (نشست زنده) و بدون قفل دستی
    let locked = false;
    try { locked = localStorage.getItem('sarvestan_manual_logout') === '1'; } catch (_) {}
    if (locked) return;
    userLoggedOut = false;
    hasSynced = false;
    console.log('[Sarvestan] re-login detected — sync allowed again');
  }

  function isManualLogoutLocked() {
    try { return localStorage.getItem('sarvestan_manual_logout') === '1'; } catch (_) { return false; }
  }

  function rememberFromText(text) {
    if (!text) return;
    if (userLoggedOut) return; // بعد از خروج چیزی کش نکن
    try {
      const sidM = text.match(/"sid"\s*:\s*"([^"]+)"/);
      if (sidM) sessionCache.sid = sidM[1];
      const tRaw = text.match(/"t"\s*:\s*"(\{[^"]+\})"/);
      if (tRaw) {
        sessionCache.ticket = tRaw[1].replace(/\\"/g, '"');
      } else {
        const t2 = text.match(/"t"\s*:\s*"([0-9a-fA-F-]{20,})"/);
        if (t2) sessionCache.ticket = t2[1];
      }
      const unM = text.match(/"std"\s*:\s*"(\d+)"/) || text.match(/"AUWo"\s*:\s*"(\d+)"/) || text.match(/"un"\s*:\s*"(\d+)"/);
      if (unM) sessionCache.studentId = unM[1];
      const uM = text.match(/"u"\s*:\s*"(\d+)"/) || text.match(/"AVsa"\s*:\s*"(\d+)"/);
      if (uM) sessionCache.userId = uM[1];
    } catch (_) {}
  }

  function getSid() {
    try {
      const ls = localStorage.getItem('sid') || localStorage.getItem('SID') || localStorage.getItem('sessionId');
      if (ls) return ls;
    } catch {}
    try {
      const ss = sessionStorage.getItem('sid') || sessionStorage.getItem('SID');
      if (ss) return ss;
    } catch {}
    const cookieSid = getCookie('sid') || getCookie('SID') || getCookie('sessionId');
    if (cookieSid) return cookieSid;
    try {
      const input = document.querySelector('input[name="sid"], input[name="SID"], input[id="sid"]');
      if (input && input.value) return input.value;
    } catch {}
    if (window.sid || window.SID) return window.sid || window.SID;
    try {
      if (window.top && (window.top.sid || window.top.SID)) return window.top.sid || window.top.SID;
    } catch {}
    if (userLoggedOut || isManualLogoutLocked()) return null;
    return sessionCache.sid || null;
  }

  function getTicket() {
    try {
      const ls = localStorage.getItem('t') || localStorage.getItem('Ticket') || localStorage.getItem('ticket');
      if (ls) return normalizeTicket(ls);
    } catch {}
    try {
      const ss = sessionStorage.getItem('t') || sessionStorage.getItem('Ticket');
      if (ss) return normalizeTicket(ss);
    } catch {}
    const cookieT = getCookie('t') || getCookie('Ticket') || getCookie('ticket');
    if (cookieT) return normalizeTicket(cookieT);
    try {
      const input = document.querySelector('input[name="t"], input[name="Ticket"], input[id="Ticket"]');
      if (input && input.value) return normalizeTicket(input.value);
    } catch {}
    if (window.ticket || window.Ticket) return normalizeTicket(window.ticket || window.Ticket);
    if (userLoggedOut || isManualLogoutLocked()) return null;
    return normalizeTicket(sessionCache.ticket) || null;
  }

  function getStudentId() {
    const info = findStudentInfoInDOM();
    if (info.studentId) return info.studentId;
    if (userLoggedOut || isManualLogoutLocked()) return null;
    if (sessionCache.studentId) return sessionCache.studentId;
    return null;
  }

  function normalizeTicket(t) {
    if (!t) return t;
    const s = String(t).trim();
    if (!s) return t;
    if (s.charAt(0) === '{') return s;
    return JSON.stringify({ Ticket: s, IdleTime: 5 });
  }

  // شنود لاگاوت از contentScript / صفحه
  window.addEventListener('message', (event) => {
    const d = event.data;
    if (!d) return;
    if (d.action === 'SARVESTAN_LOGOUT' || d.action === 'SARVESTAN_USER_LOGOUT') {
      markLoggedOut(d.reason || 'user-logout');
    }
    if (d.action === 'SARVESTAN_UNLOCK') {
      try { localStorage.removeItem('sarvestan_manual_logout'); } catch (_) {}
      userLoggedOut = false;
      hasSynced = false;
      console.log('[Sarvestan] UNLOCK — proactive sync allowed');
      triggerProactiveSync();
    }
    if (d.action === 'SARVESTAN_REFRESH_SCHEDULE') {
      // درخواست سبک: فقط ۷۸ برای دو ترم اخیر
      (async () => {
        const sid = getSid();
        const t = getTicket();
        if (!sid || !t || isManualLogoutLocked()) return;
        const delay = (ms) => new Promise((r) => setTimeout(r, ms));
        for (const termId of estimateInterceptorTermIds()) {
          await delay(300);
          const bmv = '<Root><N id="4" ft="7" fs="0" M="' + termId + '" F="' + termId + '"/></Root>';
          const reqBody = {
            rp: { ft: '1', f: '78', seq: String(800000050 + Math.floor(Math.random() * 100)), subfrm: '0', sid, ct: '', sp: '{"UsrType":"0","TrmType":"2"}', ut: '0' },
            t,
            r: { Ra3: '0', BMu: '<Root/>', BMv: bmv, AFek: '1' },
            act: '08',
            MaxHlp: 200
          };
          try {
            const apiOrigin = window.location.origin || 'https://behestan.kntu.ac.ir';
            const resp = await fetch(`${apiOrigin}/frm/BAS0237_CMP_ViewReport/BAS0237_CMP_ViewReport.svc/`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(reqBody)
            });
            const txt = await resp.text();
            processResponseData('BAS0237_CMP_ViewReport', txt, JSON.stringify(reqBody));
          } catch (e) {
            console.warn('[Sarvestan] refresh schedule fail', termId, e);
          }
        }
      })();
    }
    if (d.action === 'SARVESTAN_FETCH_REPORT_107') {
      fetchReport107ForFaculties(Array.isArray(d.facultyCodes) ? d.facultyCodes : [], { force: Boolean(d.force) });
    }
  });

  function triggerProactiveSync() {
    if (userLoggedOut || isManualLogoutLocked()) return;
    if (hasSynced) return;
    if (queueRunning) return;

    if (!isBehestanSessionAlive()) {
      // فقط اگر قفل لاگاوت دستی است کش را بسوزان؛ وگرنه کش ترافیک را نگه دار
      if (isManualLogoutLocked() || userLoggedOut) {
        if (sessionCache.sid || sessionCache.ticket) {
          clearSessionCache();
        }
      }
      return;
    }

    markLoggedIn();

    const now = Date.now();
    const sid = getSid() || '1';
    const t = getTicket() || JSON.stringify({ Ticket: '', IdleTime: 5 });
    const studentId = getStudentId();
    const userId = localStorage.getItem('u') || sessionCache.userId;

    // ارسال مشخصات اولیه دانشجو در صورت کشف
    const info = findStudentInfoInDOM();
    if (info.studentId || info.studentName) {
      if (info.studentId && !sessionCache.studentId) sessionCache.studentId = info.studentId;
      sendData('session_info', { studentId: info.studentId, studentName: info.studentName });
      sendData('profile_update', { studentId: info.studentId, fullName: info.studentName, isLoggedIn: true });
    }

    // گلستان ۱.۰ علم و صنعت فاقد سرویس‌های .svc بهستان ۲ است؛ از ارسال درخواست‌های ۵۰۰ به .svc جلوگیری کن
    if (String(window.location.hostname || '').toLowerCase().includes('iust.ac.ir')) {
      hasSynced = true;
      console.log('[Sarvestan] Detected Golestan 1.0 (IUST); skipping Behestan 2 .svc active sync');
      return;
    }

    const effectiveStd = studentId || info.studentId || sessionCache.studentId;
    hasSynced = true;
    console.log('[Sarvestan] Starting paced proactive sync, student:', effectiveStd || '(detecting from reports)');

    // ── صف سریالی با تأخیر — مثل UI اصلی بهستان، همزمان نه ──
    const RP_BASE = {
      ft: '0',
      f: '11147',
      seq: '800000001',
      subfrm: '',
      sid: sid,
      ct: '',
      sp: '{"UsrType":"0","TrmType":"2"}',
      loc: 'fa',
      ut: '0'
    };

    const delay = (ms) => new Promise((r) => setTimeout(r, ms));

    function postJson(url, body) {
      return fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json, text/plain, */*' },
        body: typeof body === 'string' ? body : JSON.stringify(body)
      }).then((r) => r.text());
    }

    async function navForm(fid, { cmpId = null, fop = null, ft = '0' } = {}) {
      const r = { fid: String(fid), ft: String(ft), subfrm: '' };
      if (cmpId) r.CmpId = cmpId;
      const rp = {
        sp: '{"TrmType":"2","BrnNo":"0","BrnLimit":"0","UsrType":"0"}',
        loc: 'fa',
        ut: '0',
        b: '0',
        sid: sid,
      };
      if (fop) rp.fop = fop;
      try {
        const txt = await postJson(`${window.location.origin}/frm/sys/sys.svc/`, { r, act: 'nav', rp, t });
        return JSON.parse(txt);
      } catch (e) {
        return null;
      }
    }

    async function fetchReportSequence(formCode, bmvXml = '<Root/>', bmuXml = '<Root/>') {
      const isAutOrSbuOrUt =
        window.location.hostname.includes('aut.ac.ir') ||
        window.location.hostname.includes('sbu.ac.ir') ||
        window.location.hostname.includes('ut.ac.ir');
      const navRes = await navForm(String(formCode), { ft: '1' });
      const seq = String(navRes?.oaut?.rp?.seq || Math.floor(800000000 + Math.random() * 100000));
      if (isAutOrSbuOrUt || String(formCode) === '107') {
        const filterRp = (c) => ({
          ft: '1',
          f: String(formCode),
          seq,
          subfrm: '0',
          sid,
          ct: '',
          sp: '{"UsrType":"0","TrmType":"2"}',
          loc: 'fa',
          ut: '0',
          c,
        });
        await postJson(`${window.location.origin}/frm/BAS0203_CMP_REP_MultiFilter/BAS0203_CMP_REP_MultiFilter.svc/`, {
          rp: filterRp('110001'), t, r: { AFZ6: '0' }, act: '00', MaxHlp: 200,
        }).catch(() => {});
        await postJson(`${window.location.origin}/frm/BAS0203_CMP_Sort_REP_FILTER2/BAS0203_CMP_Sort_REP_FILTER2.svc/`, {
          rp: filterRp('110067'), t, r: {}, act: '08', MaxHlp: 200,
        }).catch(() => {});
      }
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
        r: { Ra3: '0', BMu: bmuXml || '<Root/>', BMv: bmvXml || '<Root/>', AFek: '1' },
        act: '08',
        MaxHlp: 200,
      };
      const txt = await postJson(`${window.location.origin}/frm/BAS0237_CMP_ViewReport/BAS0237_CMP_ViewReport.svc/`, reqBody);
      processResponseData('BAS0237_CMP_ViewReport', txt, JSON.stringify(reqBody));
      return txt;
    }

    async function runQueue() {
      try {
        const apiOrigin = window.location.origin || 'https://behestan.kntu.ac.ir';

        // ۱. فعال‌سازی نشست میزکار بهستان (فرم ۱۱۱۳۰)
        await navForm('11130');
        await delay(80);

        const [curTermId, prevTermId] = estimateInterceptorTermIds();
        let seqNum = 800000010;

        async function runViewReportJob(job) {
          if (userLoggedOut || isManualLogoutLocked()) return;
          await delay(90);
          try {
            const bmv = job.term ? '<Root><N id="4" ft="7" fs="0" M="' + job.term + '" F="' + job.term + '"/></Root>' : '<Root/>';
            await fetchReportSequence(job.f, bmv, '<Root/>');
          } catch (err) {
            console.warn('[Sarvestan] ViewReport fail', job.f, err);
          }
        }

        // ۲. فاز فوری: ثبت‌نام (۸۸)، اساتید و واحدها (۷۷) و برنامه هفتگی (۷۸) ترم جاری
        for (const job of [
          { f: '88', term: null },
          { f: '77', term: curTermId },
          { f: '78', term: curTermId },
        ]) {
          await runViewReportJob(job);
        }

        // ۳. فرم‌های جامع دانشجو، کارنامه، نمرات و مشخصات
        const activeStd = sessionCache.studentId || effectiveStd || getStudentId();
        if (activeStd) {
          // الف) جامع دانشجو (F1825: کارنامه، معدل، نمرات و مالی) — بلافاصله بعد از برنامه
          await delay(90);
          try {
            await navForm('11147');
            await postJson(`${apiOrigin}/frm/F1825_PROCESS_STDTOTALINFO_BEH/F1825_PROCESS_STDTOTALINFO_BEH.svc/`, {
              r: { ATxW: activeStd },
              act: 'RR',
              rp: { ...RP_BASE, seq: String(seqNum++), c: '110379' },
              t
            }).catch(() => {});

            const txt1 = await postJson(`${apiOrigin}/frm/F1825_PROCESS_STDTOTALINFOTrmStat_BEH/F1825_PROCESS_STDTOTALINFOTrmStat_BEH.svc/`, {
              r: { AUWo: activeStd },
              act: '20',
              rp: { ...RP_BASE, seq: String(seqNum++), c: '110381' },
              t
            });
            processResponseData('STDTOTALINFOTrmStat', txt1);
          } catch (err) {
            console.warn('[Sarvestan] F1825 fail', err);
          }

          // امتحانات ترم جاری + سوابق ترم قبلی (در پس‌زمینه پس از لود برنامه و نمرات)
          for (const job of [
            { f: '428', term: curTermId },
            { f: '78', term: prevTermId },
            { f: '88', term: prevTermId },
            { f: '77', term: prevTermId },
            { f: '428', term: prevTermId },
          ]) {
            await runViewReportJob(job);
          }

          // ب) عکس پرسنلی (F1809)
          await delay(100);
          try {
            await navForm('11141');
            const txt2 = await postJson(`${apiOrigin}/frm/F1809_PROCESS_STD_Personally_BH/F1809_PROCESS_STD_Personally_BH.svc/`, {
              r: { AUWs: activeStd },
              act: '08',
              rp: { ...RP_BASE, f: '11141', seq: String(seqNum++), c: '110383' },
              t
            });
            processResponseData('STD_Personally', txt2);
          } catch (err) {
            console.warn('[Sarvestan] F1809 fail', err);
          }

          // ب۲) اطلاعات پرسنلی دانشجو (فرم ۱۱۱۲۱ — تاریخ تولد و نام کوچک)
          await delay(350);
          try {
            const nav11121 = await navForm('11121', {
              cmpId: 110331,
              fop: `<row FTYPE="0" FID="11121"><Parm><row STDNO="${activeStd}"/></Parm></row>`,
            });
            const seq11121 = String(nav11121?.oaut?.rp?.seq || seqNum++);
            const txt00 = await postJson(`${apiOrigin}/frm/F1809_PROCESS_STD_Personally/F1809_PROCESS_STD_Personally.svc/`, {
              rp: { ...RP_BASE, f: '11121', seq: seq11121, c: '110331' },
              r: {},
              act: '00',
              MaxHlp: 200,
              t,
            });
            let d00 = null;
            try { d00 = JSON.parse(txt00); } catch {}
            const aheo = d00?.outpar?.AHeo || activeStd;
            const aheoXml = String(d00?.outpar?.AHeo_xml || '');
            const descM = aheoXml.match(/ID_desc="([^"]*)"/);
            const desc = descM ? descM[1] : '';
            const txt08 = await postJson(`${apiOrigin}/frm/F1809_PROCESS_STD_Personally/F1809_PROCESS_STD_Personally.svc/`, {
              rp: { ...RP_BASE, f: '11121', seq: seq11121, c: '110331' },
              r: {
                AHeo: aheo,
                AHeo_xml: `<row _LMustCI="1" _LkId="${aheo}" ID="${aheo}" ID_desc="${desc}" ID_tip="${aheo}"></row>`,
              },
              act: '08',
              MaxHlp: 200,
              t,
            });
            processResponseData('STD_Personally', txt08);
          } catch (err) {
            console.warn('[Sarvestan] F1809 details fail', err);
          }

          // ج) خلاصه وضعیت دروس و چارت (F1814)
          await delay(350);
          try {
            await navForm('11126');
            const txt3 = await postJson(`${apiOrigin}/frm/F1814_PROCESS_STDAllCrs/F1814_PROCESS_STDAllCrs.svc/`, {
              r: { AUWo: activeStd, BrnNo: '0', CurStatus: '1' },
              act: '08',
              rp: { ...RP_BASE, f: '11126', seq: String(seqNum++) },
              t
            });
            processResponseData('F1814_PROCESS_STDAllCrs', txt3);
          } catch (err) {
            console.warn('[Sarvestan] F1814 fail', err);
          }
        }

        // ۴. پیشخوان خدمت و نامه‌ها (F6524)
        if (userId) {
          await delay(300);
          try {
            const txtWf = await postJson(`${apiOrigin}/frm/F6524_PROCESS_DASHBOARD_BEH/F6524_PROCESS_DASHBOARD_BEH.svc/`, {
              r: { AVsa: userId, AVsl: '1', AVsm: '0', AW4r: '5', AW4s: '', AvD9: '', AxI9: '{}' },
              act: '24',
              rp: { ...RP_BASE, f: '21122', seq: String(seqNum++) },
              t
            });
            processResponseData('DASHBOARD_BEH', txtWf);
          } catch (err) {
            console.warn('[Sarvestan] F6524 fail', err);
          }
        }

        // ۵. گزارش چارت دانشگاه (284 / 272 / 1272) + گراف زنده پیش‌نیاز (271 / 1225) یا واکشی هدفمند ۱۰۷
        const uniHost = String(window.location.hostname || '').toLowerCase();
        const uniChartCfg = uniHost.includes('sbu.ac.ir')
          ? {
              curriculumForm: '272',
              curriculumBmv: '<Root><N id="2" ft="7" fs="0" M="0" F="0"/><N id="4" ft="7" fs="0" M="0" F="0"/><N id="6" ft="7" fs="0" M="0" F="0"/><N id="8" ft="7" fs="0" M="2" F="2"/><N id="20" ft="7" fs="0" M="2" F="2"/><N id="25" ft="7" fs="0" M="2" F="2"/><N id="30" ft="7" fs="0" M="1" F="1"/><N id="40" ft="7" fs="0"/><N id="41" ft="7" fs="0"/><N id="42" ft="7" fs="0"/></Root>',
              prereqForm: '271',
              prereqBmv: '<Root/>',
            }
          : uniHost.includes('ut.ac.ir')
            ? {
                curriculumForm: '1272',
                curriculumBmv: '<Root><N id="2" ft="7" fs="0" M="0" F="0"/><N id="4" ft="7" fs="0" M="0" F="0"/><N id="6" ft="7" fs="0" M="0" F="0"/><N id="8" ft="7" fs="0" M="2" F="2"/><N id="18" ft="7" fs="0" M="2" F="2"/><N id="20" ft="7" fs="0" M="2" F="2"/><N id="40" ft="7" fs="0"/><N id="41" ft="7" fs="0"/><N id="42" ft="7" fs="0"/></Root>',
                prereqForm: '1225',
                prereqBmv: '<Root/>',
              }
            : { curriculumForm: '284', curriculumBmv: '<Root/>', prereqForm: null };

        const cachedChart = safeReadLocalJson('sarvestan_live_curriculum_report');
        const needsChart =
          !cachedChart ||
          cachedChart.schemaVersion !== 2 ||
          (cachedChart.sourceReport && cachedChart.sourceReport !== uniChartCfg.curriculumForm) ||
          (uniChartCfg.curriculumForm === '284' && !cachedChart.programSignature) ||
          Date.now() - (Number(cachedChart.fetchedAt) || 0) > 6 * 60 * 60 * 1000;

        if (needsChart && !userLoggedOut && !isManualLogoutLocked()) {
          await delay(150);
          try {
            await fetchReportSequence(uniChartCfg.curriculumForm, uniChartCfg.curriculumBmv, '<Root/>');
          } catch (err) {
            console.warn('[Sarvestan] ' + uniChartCfg.curriculumForm + ' fail', err);
          }
        }

        if (uniChartCfg.prereqForm && !userLoggedOut && !isManualLogoutLocked()) {
          const cachedPrereq = safeReadLocalJson('sarvestan_live_prereq_graph');
          const needsPrereq =
            !cachedPrereq ||
            cachedPrereq.sourceReport !== uniChartCfg.prereqForm ||
            Date.now() - (Number(cachedPrereq.fetchedAt) || 0) > 6 * 60 * 60 * 1000;
          if (needsPrereq) {
            await delay(150);
            try {
              await fetchReportSequence(uniChartCfg.prereqForm, uniChartCfg.prereqBmv, '<Root/>');
            } catch (err) {
              console.warn('[Sarvestan] ' + uniChartCfg.prereqForm + ' fail', err);
            }
          }
        }

        window.__SARVESTAN_REFRESH_CURRICULUM_FN__ = async () => {
          if (userLoggedOut || isManualLogoutLocked()) return false;
          try {
            await fetchReportSequence(uniChartCfg.curriculumForm, uniChartCfg.curriculumBmv, '<Root/>');
            if (uniChartCfg.prereqForm) {
              await delay(150);
              await fetchReportSequence(uniChartCfg.prereqForm, uniChartCfg.prereqBmv, '<Root/>');
            } else {
              const effChart = capturedReport284 || safeReadLocalJson('sarvestan_live_curriculum_report');
              const effCourses = capturedCoursesList.length ? capturedCoursesList : (safeReadLocalJson('sarvestan_live_courses') || []);
              const reqFacs = extractRequiredFacultiesInterceptor(effChart, effCourses);
              if (reqFacs.length > 0) await fetchReport107ForFaculties(reqFacs);
            }
            return true;
          } catch (e) {
            console.warn('[Sarvestan] refresh curriculum fail', e);
            return false;
          }
        };

        if (!uniChartCfg.prereqForm) {
          const effective284 = capturedReport284 || safeReadLocalJson('sarvestan_live_curriculum_report');
          const effectiveCourses = capturedCoursesList.length ? capturedCoursesList : (safeReadLocalJson('sarvestan_live_courses') || []);
          const reqFacs = extractRequiredFacultiesInterceptor(effective284, effectiveCourses);
          if (reqFacs.length > 0 && !userLoggedOut && !isManualLogoutLocked()) {
            await delay(300);
            await fetchReport107ForFaculties(reqFacs);
          }
        }

        console.log('[Sarvestan] clean proactive sync finished successfully');
      } catch (err) {
        console.warn('[Sarvestan] sync error', err);
      }
    }

    queueRunning = true;
    lastQueueRunAt = Date.now();
    runQueue().catch(() => {}).finally(() => {
      queueRunning = false;
    });
  }

  // تلاش برای همگام‌سازی سریع و مجدد
  setTimeout(triggerProactiveSync, 350);
  setTimeout(triggerProactiveSync, 5000);
  setTimeout(triggerProactiveSync, 12000);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(triggerProactiveSync, 1000));
  }

  // خودهال‌سازی (self-heal): هر ۶۰ ثانیه—if نشست زنده و صف بیکار است و آخرین سنک
  // کامل بیش از ۵ دقیقه پیش بوده، یک سنک کامل آرام دیگر اجرا کن.
  // این باعث می‌شود اگر سنک اولیه قبل از آماده‌شدن کامل نشست ناقص مانده باشد،
  // به‌محض بازگشت به تب سامانه، داده‌ها خودکار کامل شوند.
  setInterval(() => {
    if (userLoggedOut) return;
    if (!isBehestanSessionAlive()) {
      if (sessionCache.sid) {
        clearSessionCache();
        sendData('session_logout', { reason: 'behestan-session-ended' });
      }
      return;
    }
    if (queueRunning) return;
    if (Date.now() - lastQueueRunAt < 300000) return;
    console.log('[Sarvestan] self-heal — re-running paced sync (interval)');
    hasSynced = false;
    triggerProactiveSync();
  }, 60000);

  // اگر کاربر به تب سامانه برمی‌گردد، بررسی کن آیا سنک تازه لازم است
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (userLoggedOut || isManualLogoutLocked()) return;
    if (!isBehestanSessionAlive()) return;
    if (queueRunning) return;
    if (Date.now() - lastQueueRunAt < 60000) return;
    console.log('[Sarvestan] tab visible — re-running paced sync');
    hasSynced = false;
    triggerProactiveSync();
  });

  // API اجباری برای داشبورد (ریست + سنک دوباره) — فقط اگر نشست زنده باشد
  window.__SARVESTAN_FORCE_SYNC__ = function() {
    if (userLoggedOut) {
      console.log('[Sarvestan] FORCE_SYNC ignored — user logged out');
      return false;
    }
    if (!isBehestanSessionAlive()) {
      console.log('[Sarvestan] FORCE_SYNC skipped — no live Behestan session');
      return false;
    }
    // له‌رومه: اگر صف کامل کمتر از ۱۰ ثانیه پیش اجرا شده، دوباره شروع نکن
    // (داشبورد می‌تواند چند بار پشت هم FORCE_SYNC بفرستد — بدون این گارد
    // صف‌های هم‌پوشان روی تب سامانه بار سنگین فزاینده می‌سازند)
    if (Date.now() - lastQueueRunAt < 10000) {
      console.log('[Sarvestan] FORCE_SYNC throttled — queue ran recently');
      return false;
    }
    hasSynced = false;
    console.log('[Sarvestan] FORCE_SYNC requested');
    triggerProactiveSync();
    return true;
  };

  // از contentScript (ISOLATED) با postMessage
  window.addEventListener('message', (event) => {
    if (!event.data) return;
    if (event.data.action === 'SARVESTAN_FORCE_SYNC_CMD') {
      window.__SARVESTAN_FORCE_SYNC__();
    } else if (event.data.action === 'SARVESTAN_REFRESH_CURRICULUM') {
      if (typeof window.__SARVESTAN_REFRESH_CURRICULUM_FN__ === 'function') {
        window.__SARVESTAN_REFRESH_CURRICULUM_FN__();
      } else {
        hasSynced = false;
        triggerProactiveSync();
      }
    } else if (event.data.action === 'SARVESTAN_FETCH_OFFERINGS_102') {
      if (typeof window.__SARVESTAN_FETCH_102_FN__ === 'function') {
        window.__SARVESTAN_FETCH_102_FN__();
      }
    }
  });

})();
