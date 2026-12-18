/**
 * موتور تداخل‌سنجی، امتیازدهی شخصی (پرسشنامه ۵ سواله)، چینش خودکار (Auto-Scheduler)
 * و موتور حالت اضطرار (Panic / Emergency Mode) برای مینی‌اپ «واحدا»
 * ۱۰۰٪ Pure و بدون وابستگی به DOM/React
 */
import { DAY_KEYS, normalizeForSearch } from './offeringsSchema.js';
import { makeConflictPairKey } from './vahedaStore.js';

/**
 * تشخیص دروس گروه معارف اسلامی (قانون آموزشی: حداکثر ۱ درس معارف در هر ترم)
 */
export function isMaarefCourse(section) {
  if (!section) return false;
  const text = normalizeForSearch(`${section.name || ''} ${section.deptName || ''}`);
  // زبان، ادبیات فارسی و تربیت بدنی عمومی هستند اما معارف نیستند
  if (/تربیت بدنی|ورزش|زبان عمومی|زبان انگلیسی|ادبیات فارسی|فارسی عمومی/.test(text)) {
    return false;
  }
  return /معارف|اندیشه اسلامی|اخلاق اسلامی|انقلاب اسلامی|تاریخ تحلیلی|تاریخ فرهنگ|تاریخ امامت|تفسیر موضوعی|تفسیر قران|تفسیر نهج|ایین زندگی|انسان در اسلام|فلسفه اخلاق|دانش خانواده|وصایا/.test(
    text
  );
}

/**
 * تبدیل تاریخ شمسی YYYY/MM/DD به یک عدد ترتیبی روز برای محاسبه فاصله بین امتحانات
 */
export function jalaliDateToOrdinal(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const monthDays = mo <= 6 ? (mo - 1) * 31 : 186 + (mo - 7) * 30;
  return y * 365 + monthDays + d;
}

/**
 * بررسی تداخل دو اسلات کلاسی با پشتیبانی از هفته زوج و فرد
 */
export function slotsOverlap(a, b) {
  if (!a || !b || a.day !== b.day) return false;
  if ((a.parity === 'even' && b.parity === 'odd') || (a.parity === 'odd' && b.parity === 'even')) {
    return false;
  }
  return a.startMin < b.endMin && b.startMin < a.endMin;
}

/**
 * بررسی تداخل و فاصله بین دو امتحان
 */
export function compareExams(examA, examB) {
  if (!examA?.date || !examB?.date) return { level: 'none', daysApart: null };
  const ordA = jalaliDateToOrdinal(examA.date);
  const ordB = jalaliDateToOrdinal(examB.date);
  if (ordA === null || ordB === null) return { level: 'none', daysApart: null };

  const daysApart = Math.abs(ordA - ordB);
  if (daysApart === 0) {
    if (
      examA.startMin !== null &&
      examA.endMin !== null &&
      examB.startMin !== null &&
      examB.endMin !== null
    ) {
      if (examA.startMin < examB.endMin && examB.startMin < examA.endMin) {
        return { level: 'conflict', daysApart: 0 };
      }
      return { level: 'same_day', daysApart: 0 };
    }
    return { level: 'conflict', daysApart: 0 };
  }
  if (daysApart === 1) return { level: 'adjacent', daysApart: 1 };
  return { level: 'none', daysApart };
}

/**
 * تشخیص تمام تداخل‌های کلاسی و امتحانی در یک سبد انتخابی (با احترام به اصلاحات دستی)
 */
export function detectScheduleConflicts(sections = [], overrides = null) {
  const ignoredPairs = new Set(overrides?.ignoredConflictPairs || []);
  const classConflicts = [];
  const examConflicts = [];
  const ruleConflicts = [];
  const examWarnings = [];

  for (let i = 0; i < sections.length; i++) {
    for (let j = i + 1; j < sections.length; j++) {
      const sA = sections[i];
      const sB = sections[j];
      const pairKey = makeConflictPairKey(sA.id, sB.id);
      const isIgnored = ignoredPairs.has(pairKey);

      // تداخل کلاسی
      let foundClassOverlap = null;
      for (const slA of sA.slots || []) {
        for (const slB of sB.slots || []) {
          if (slotsOverlap(slA, slB)) {
            foundClassOverlap = { day: slA.day, slotA: slA, slotB: slB };
            break;
          }
        }
        if (foundClassOverlap) break;
      }
      if (foundClassOverlap && !isIgnored) {
        classConflicts.push({
          pairKey,
          sectionA: sA,
          sectionB: sB,
          ...foundClassOverlap,
        });
      }

      // تداخل و هشدار امتحانی
      const ex = compareExams(sA.exam, sB.exam);
      if (ex.level === 'conflict' && !isIgnored) {
        examConflicts.push({
          pairKey,
          sectionA: sA,
          sectionB: sB,
          date: sA.exam?.date || '',
        });
      } else if (ex.level === 'same_day' || ex.level === 'adjacent') {
        examWarnings.push({
          pairKey,
          level: ex.level,
          sectionA: sA,
          sectionB: sB,
          daysApart: ex.daysApart,
        });
      }

      // قانون آموزشی: عدم امکان اخذ هم‌زمان دو درس معارف اسلامی در یک ترم
      if (isMaarefCourse(sA) && isMaarefCourse(sB) && !isIgnored) {
        ruleConflicts.push({
          pairKey,
          type: 'maaref_limit',
          reason: 'امکان اخذ هم‌زمان دو درس معارف اسلامی در یک ترم وجود ندارد',
          sectionA: sA,
          sectionB: sB,
        });
      }
    }
  }

  return {
    hasHardConflict: classConflicts.length > 0 || examConflicts.length > 0 || ruleConflicts.length > 0,
    classConflicts,
    examConflicts,
    ruleConflicts,
    examWarnings,
  };
}

/**
 * امتیازدهی شخصی‌سازی‌شده به یک برنامه پیشنهادی بر اساس ضرایب پرسشنامه ۵ سواله
 */
export function scoreSchedule(sections = [], prefs = {}, context = {}) {
  const criticalCodes = context.criticalCodes instanceof Set ? context.criticalCodes : new Set(context.criticalCodes || []);
  const pinnedIds = context.pinnedIds instanceof Set ? context.pinnedIds : new Set(context.pinnedIds || []);

  const dayBuckets = new Map();
  let totalUnits = 0;
  let timeScore = 0;
  let slotCount = 0;

  for (const sec of sections) {
    totalUnits += Number(sec.units) || 0;
    for (const sl of sec.slots || []) {
      slotCount += 1;
      if (!dayBuckets.has(sl.day)) dayBuckets.set(sl.day, []);
      dayBuckets.get(sl.day).push(sl);

      // ۱. ساعت طلایی
      if (prefs.timePreference === 'morning') {
        if (sl.endMin <= 13 * 60) timeScore += 12;
        else if (sl.startMin >= 15 * 60) timeScore -= 10;
      } else if (prefs.timePreference === 'midday') {
        if (sl.startMin >= 9 * 60 + 30 && sl.endMin <= 16 * 60 + 30) timeScore += 12;
        else if (sl.startMin < 8 * 60 + 30) timeScore -= 10;
      } else {
        timeScore += 5;
      }
    }
  }

  const activeDays = [...dayBuckets.keys()];
  const freeDays = DAY_KEYS.filter((d) => !dayBuckets.has(d));

  // ۲. فشردگی روزهای هفته
  let compactnessScore = 0;
  if (prefs.dayCompactness === 'compact') {
    compactnessScore = freeDays.length * 16;
  } else if (prefs.dayCompactness === 'spread') {
    const maxPerDay = Math.max(0, ...[...dayBuckets.values()].map((arr) => arr.length));
    compactnessScore = (6 - maxPerDay) * 10 + activeDays.length * 4;
  } else {
    compactnessScore = freeDays.length * 7;
  }

  // ۳. فاصله بین کلاس‌ها (Gap)
  let gapScore = 0;
  let totalGapMinutes = 0;
  for (const daySlots of dayBuckets.values()) {
    const sorted = [...daySlots].sort((a, b) => a.startMin - b.startMin);
    for (let i = 1; i < sorted.length; i++) {
      const gap = Math.max(0, sorted[i].startMin - sorted[i - 1].endMin);
      totalGapMinutes += gap;
      if (prefs.gapPreference === 'no_gap') {
        if (gap <= 30) gapScore += 8;
        else if (gap >= 90) gapScore -= Math.round((gap / 30) * 4);
      } else if (prefs.gapPreference === 'short_break') {
        if (gap >= 30 && gap <= 90) gapScore += 10;
        else if (gap === 0) gapScore -= 4;
        else if (gap > 150) gapScore -= 6;
      }
    }
  }

  // ۴. روز آزاد دلخواه
  let freeDayScore = 0;
  if (prefs.preferredFreeDay && prefs.preferredFreeDay !== 'none') {
    freeDayScore = freeDays.includes(prefs.preferredFreeDay) ? 28 : -16;
  }

  // ۵. فاصله بین امتحانات
  let examScore = 0;
  const examDates = sections
    .map((s) => jalaliDateToOrdinal(s.exam?.date))
    .filter((v) => v !== null)
    .sort((a, b) => a - b);

  for (let i = 1; i < examDates.length; i++) {
    const diff = examDates[i] - examDates[i - 1];
    if (diff === 0) {
      examScore -= prefs.examSpacing === 'at_least_2_days' ? 40 : 28;
    } else if (diff === 1) {
      examScore -= prefs.examSpacing === 'at_least_2_days' ? 22 : prefs.examSpacing === 'at_least_1_day' ? 12 : 2;
    } else if (diff >= 2) {
      examScore += 6;
    }
  }

  // امتیاز دروس گلوگاهی چارت و پین‌شده‌ها
  let bonusScore = 0;
  for (const sec of sections) {
    if (criticalCodes.has(sec.code)) bonusScore += 10;
    if (pinnedIds.has(sec.id)) bonusScore += 15;
    if (sec.remaining > 0) bonusScore += 3;
  }

  const normalizedTime = slotCount > 0 ? Math.round((timeScore / slotCount) * 3) : 0;
  const totalScore = Math.max(
    0,
    Math.round(50 + normalizedTime + compactnessScore + gapScore + freeDayScore + examScore + bonusScore)
  );

  return {
    totalScore,
    totalUnits,
    activeDays,
    freeDays,
    totalGapMinutes,
    breakdown: {
      time: normalizedTime,
      compactness: compactnessScore,
      gap: gapScore,
      freeDay: freeDayScore,
      exam: examScore,
      bonus: bonusScore,
    },
  };
}

function pairHasHardConflict(sA, sB, ignoredPairs) {
  if (ignoredPairs.has(makeConflictPairKey(sA.id, sB.id))) return false;
  if (isMaarefCourse(sA) && isMaarefCourse(sB)) return true;
  for (const slA of sA.slots || []) {
    for (const slB of sB.slots || []) {
      if (slotsOverlap(slA, slB)) return true;
    }
  }
  const ex = compareExams(sA.exam, sB.exam);
  return ex.level === 'conflict';
}

/**
 * موتور چینش خودکار (Auto-Scheduler)
 * تولید بهترین ترکیب‌های بدون تداخل از دروس الزامی (+ تکمیل اختیاری با دروس ذخیره تا سقف واحد)
 */
export function generateAutoSchedules({
  allSections = [],
  requiredCodes = [],
  backupCodes = [],
  pinnedSectionIds = [],
  excludedSectionIds = [],
  prefs = {},
  overrides = null,
  criticalCodes = new Set(),
  maxResults = 6,
}) {
  const excludedSet = new Set(excludedSectionIds || []);
  const pinnedSet = new Set(pinnedSectionIds || []);
  const ignoredPairs = new Set(overrides?.ignoredConflictPairs || []);
  const maxUnits = Number(prefs.maxUnits) || 24;

  // گروه‌بندی سکشن‌های مجاز برای هر کد درس
  const byCode = new Map();
  for (const sec of allSections) {
    if (excludedSet.has(sec.id)) continue;
    if (!byCode.has(sec.code)) byCode.set(sec.code, []);
    byCode.get(sec.code).push(sec);
  }

  // اگر سکشن خاصی از یک درس پین شده باشد، فقط همان سکشن را نگه می‌داریم
  const courseGroups = [];
  for (const code of requiredCodes) {
    const list = byCode.get(code) || [];
    if (list.length === 0) continue;
    const pinnedForCourse = list.filter((s) => pinnedSet.has(s.id));
    courseGroups.push({
      code,
      candidates: pinnedForCourse.length > 0 ? pinnedForCourse : list,
    });
  }

  if (courseGroups.length === 0) return [];

  // مرتب‌سازی بر اساس کمترین تعداد کاندید (MRV heuristic) برای سرعت بسیار بالا
  courseGroups.sort((a, b) => a.candidates.length - b.candidates.length);

  const results = [];
  let visitedStates = 0;
  const MAX_STATES = 15000;

  function backtrack(idx, chosen, unitsSoFar) {
    if (visitedStates >= MAX_STATES) return;
    visitedStates += 1;

    if (idx === courseGroups.length) {
      const scoreInfo = scoreSchedule(chosen, prefs, { criticalCodes, pinnedIds: pinnedSet });
      results.push({
        sections: [...chosen],
        ...scoreInfo,
      });
      return;
    }

    const group = courseGroups[idx];
    for (const cand of group.candidates) {
      const nextUnits = unitsSoFar + (Number(cand.units) || 0);
      if (nextUnits > maxUnits) continue;

      let conflicts = false;
      for (let i = 0; i < chosen.length; i++) {
        if (pairHasHardConflict(chosen[i], cand, ignoredPairs)) {
          conflicts = true;
          break;
        }
      }
      if (conflicts) continue;

      chosen.push(cand);
      backtrack(idx + 1, chosen, nextUnits);
      chosen.pop();
    }
  }

  backtrack(0, [], 0);

  // مرتب‌سازی و حذف تکراری‌ها و نگه‌داشتن بهترین ترکیب‌ها
  results.sort((a, b) => b.totalScore - a.totalScore);
  const top = results.slice(0, maxResults);

  // اگر کاربر درس ذخیره (backupCodes) داده و فضا تا سقف واحد هست، پیشنهاد تکمیلی ارائه شود
  if (backupCodes.length > 0 && top.length > 0) {
    for (const plan of top) {
      const usedCodes = new Set(plan.sections.map((s) => s.code));
      for (const bCode of backupCodes) {
        if (usedCodes.has(bCode)) continue;
        const bList = byCode.get(bCode) || [];
        const fit = bList.find((cand) => {
          if (plan.totalUnits + (Number(cand.units) || 0) > maxUnits) return false;
          return !plan.sections.some((s) => pairHasHardConflict(s, cand, ignoredPairs));
        });
        if (fit) {
          plan.suggestedBackupFit = fit;
          break;
        }
      }
    }
  }

  return top;
}

/**
 * چینش کاملاً خودکار کل ترم (بازنویسی‌شده با استخر لایه‌بندی‌شده + Multi-Start Unit-Packing + Hill Climbing)
 * بدون برش دروس ۱ و ۲ واحدی، تا دقیقاً سقف واحد هدف (مثلاً ۲۰ یا ۲۴ واحد) را با بهترین امتیاز پر کند.
 */
export function generateFullAutoTermSchedules({
  eligibleSections = [],
  requiredCodes = [],
  pinnedSectionIds = [],
  excludedSectionIds = [],
  prefs = {},
  overrides = null,
  criticalCodes = new Set(),
  maxResults = 6,
}) {
  const excludedSet = new Set(excludedSectionIds || []);
  const pinnedSet = new Set(pinnedSectionIds || []);
  const reqSet = new Set(requiredCodes || []);
  const ignoredPairs = new Set(overrides?.ignoredConflictPairs || []);
  const maxUnits = Math.max(6, Number(prefs.maxUnits) || 20);
  const minUnits = Math.min(maxUnits - 2, Math.max(6, Number(prefs.minUnits) || 12));

  // ۱. گروه‌بندی سکشن‌های مجاز بر اساس کد درس
  const byCode = new Map();
  for (const sec of eligibleSections) {
    if (excludedSet.has(sec.id)) continue;
    if (!byCode.has(sec.code)) byCode.set(sec.code, []);
    byCode.get(sec.code).push(sec);
  }

  const coursePriority = (code) => {
    const list = byCode.get(code) || [];
    const sample = list[0];
    const req = reqSet.has(code) ? 1000 : 0;
    const pin = list.some((s) => pinnedSet.has(s.id)) ? 500 : 0;
    const crit = criticalCodes.has(code) ? 220 : 0;
    const bk = sample?.bucket === 'specialized' ? 90 : sample?.bucket === 'basic' ? 70 : 30;
    return req + pin + crit + bk + (Number(sample?.units) || 0) * 4;
  };

  const allCodes = [...byCode.keys()].sort((a, b) => coursePriority(b) - coursePriority(a));

  // ۲. استخر لایه‌بندی‌شده: دروس الزامی + تخصصی/پایه برتر + حتماً دروس ۱ و ۲ واحدی (عمومی/معارف/آزمایشگاه/ورزش) برای پر کردن دقیق سقف واحد
  const mustCodes = allCodes.filter((c) => reqSet.has(c) || (byCode.get(c) || []).some((s) => pinnedSet.has(s.id)));
  const heavyCodes = allCodes.filter((c) => !mustCodes.includes(c) && (Number(byCode.get(c)?.[0]?.units) || 0) >= 3).slice(0, 22);
  const lightCodes = allCodes.filter((c) => !mustCodes.includes(c) && (Number(byCode.get(c)?.[0]?.units) || 0) < 3).slice(0, 16);
  const selectedCodes = [...new Set([...mustCodes, ...heavyCodes, ...lightCodes])];

  const pool = selectedCodes.map((code) => {
    const list = byCode.get(code) || [];
    const pinnedForCode = list.filter((s) => pinnedSet.has(s.id));
    const baseList = pinnedForCode.length > 0 ? pinnedForCode : list;
    const sorted = [...baseList].sort((a, b) => {
      const sa = scoreSchedule([a], prefs, { criticalCodes, pinnedIds: pinnedSet }).totalScore;
      const sb = scoreSchedule([b], prefs, { criticalCodes, pinnedIds: pinnedSet }).totalScore;
      return sb - sa;
    });
    return {
      code,
      units: Number(sorted[0]?.units) || 0,
      mustInclude: reqSet.has(code),
      priority: coursePriority(code),
      candidates: sorted.slice(0, 6),
    };
  });

  if (pool.length === 0) return [];

  const canAdd = (chosen, cand) => !chosen.some((c) => pairHasHardConflict(c, cand, ignoredPairs));

  const evaluatePlan = (chosen) => {
    const info = scoreSchedule(chosen, prefs, { criticalCodes, pinnedIds: pinnedSet });
    const gapToMax = Math.max(0, maxUnits - info.totalUnits);
    // پاداش خیلی قوی برای رسیدن به سقف واحد (یا فاصله ۰ تا ۱ واحد از سقف)
    const unitBonus = Math.max(-20, 70 - gapToMax * 14);
    return {
      sections: [...chosen],
      ...info,
      totalScore: info.totalScore + unitBonus,
    };
  };

  // ۳. فاز A: ۶۰ اجرای متنوع Unit-Packing (ابتدا الزامی‌ها، سپس ترکیب‌های مختلف تخصصی و پُرکن‌های ۱ و ۲ واحدی)
  const rawPlans = [];
  const seenSigs = new Set();

  const fixedItems = pool.filter((p) => p.mustInclude);
  const flexHeavy = pool.filter((p) => !p.mustInclude && p.units >= 3);
  const flexLight = pool.filter((p) => !p.mustInclude && p.units < 3);

  for (let pass = 0; pass < 60; pass++) {
    const rotH = flexHeavy.length > 0 ? pass % flexHeavy.length : 0;
    const rotL = flexLight.length > 0 ? Math.floor(pass / 2) % flexLight.length : 0;
    const orderedHeavy = [...flexHeavy.slice(rotH), ...flexHeavy.slice(0, rotH)];
    const orderedLight = [...flexLight.slice(rotL), ...flexLight.slice(0, rotL)];

    // تنوع در نسبت تخصصی به عمومی/آزمایشگاه در هر pass
    const ordered =
      pass % 3 === 0
        ? [...fixedItems, ...orderedHeavy, ...orderedLight]
        : pass % 3 === 1
        ? [...fixedItems, ...orderedHeavy.slice(0, 5), ...orderedLight, ...orderedHeavy.slice(5)]
        : [...fixedItems, ...orderedLight.slice(0, 2), ...orderedHeavy, ...orderedLight.slice(2)];

    let chosen = [];
    let units = 0;
    const usedCodes = new Set();

    for (const item of ordered) {
      if (units >= maxUnits) break;
      if (usedCodes.has(item.code)) continue;
      if (units + item.units > maxUnits) continue;

      // انتخاب بهترین سکشن بدون تداخل (با چرخش روی passهای مختلف برای تنوع واقعی)
      const shiftCand = pass % Math.max(1, item.candidates.length);
      const rotatedCands = [...item.candidates.slice(shiftCand), ...item.candidates.slice(0, shiftCand)];
      let bestCand = null;
      let bestDelta = -Infinity;
      for (const cand of rotatedCands) {
        if (!canAdd(chosen, cand)) continue;
        const sc = scoreSchedule([...chosen, cand], prefs, { criticalCodes, pinnedIds: pinnedSet }).totalScore;
        if (sc > bestDelta) {
          bestDelta = sc;
          bestCand = cand;
        }
      }
      if (bestCand) {
        chosen.push(bestCand);
        usedCodes.add(item.code);
        units += Number(bestCand.units) || 0;
      }
    }

    // ۴. فاز B: Hill Climbing (تلاش برای پر کردن واحدهای باقی‌مانده با جابه‌جایی ۱ گروه یا افزودن درس ۱-۲ واحدی)
    let improved = true;
    let guard = 0;
    while (improved && guard < 10) {
      improved = false;
      guard += 1;

      // تلاش برای افزودن درس جدید اگر هنوز فضا تا maxUnits هست
      if (units < maxUnits) {
        const remaining = maxUnits - units;
        const fitItems = pool.filter(
          (p) => !usedCodes.has(p.code) && p.units > 0 && p.units <= remaining
        );
        for (const item of fitItems) {
          const cand = item.candidates.find((c) => canAdd(chosen, c));
          if (cand) {
            chosen.push(cand);
            usedCodes.add(item.code);
            units += Number(cand.units) || 0;
            improved = true;
            break;
          }
        }
      }

      // تلاش برای تعویض گروه یک درس جهت افزایش امتیاز پرسشنامه ۵ سواله
      const baseScore = evaluatePlan(chosen).totalScore;
      for (let i = 0; i < chosen.length; i++) {
        const cur = chosen[i];
        const poolItem = pool.find((p) => p.code === cur.code);
        if (!poolItem || poolItem.candidates.length <= 1) continue;
        const others = chosen.filter((_, idx) => idx !== i);
        for (const alt of poolItem.candidates) {
          if (alt.id === cur.id) continue;
          if (!canAdd(others, alt)) continue;
          const nextList = [...others, alt];
          const nextScore = evaluatePlan(nextList).totalScore;
          if (nextScore > baseScore) {
            chosen = nextList;
            improved = true;
            break;
          }
        }
        if (improved) break;
      }
    }

    if (units >= minUnits && chosen.length >= 2) {
      const sig = chosen.map((s) => s.id).sort().join('|');
      if (!seenSigs.has(sig)) {
        seenSigs.add(sig);
        rawPlans.push(evaluatePlan(chosen));
      }
    }
  }

  rawPlans.sort((a, b) => b.totalScore - a.totalScore);
  return rawPlans.slice(0, maxResults);
}

/**
 * موتور حالت اضطرار (Panic / Emergency Mode) هنگام «ظرفیت تکمیل شد!» در روز انتخاب واحد
 * سطح ۱ (zero_ripple): تعویض مستقیم به گروه دیگر همان درس بدون هیچ تغییری در بقیه برنامه
 * سطح ۲ (minimal_ripple): جابه‌جایی ۱ درسِ قفل‌نشده تا گروه دیگر همان درس جا شود
 * سطح ۳ (backup_swap): جایگزینی با یک درس ذخیره (یا درس مجاز چارت با واحد نزدیک)
 */
export function findEmergencySolutions({
  failedSectionId,
  currentSections = [],
  lockedSectionIds = [],
  fullSectionIds = [],
  allSections = [],
  backupCodes = [],
  eligibleChartCodes = [],
  prefs = {},
  overrides = null,
  criticalCodes = new Set(),
}) {
  const failedSection = currentSections.find((s) => s.id === failedSectionId);
  if (!failedSection) {
    return { zeroRipple: [], minimalRipple: [], backupSwaps: [] };
  }

  const lockedSet = new Set(lockedSectionIds || []);
  const fullSet = new Set([...(fullSectionIds || []), failedSectionId]);
  const ignoredPairs = new Set(overrides?.ignoredConflictPairs || []);
  const otherSections = currentSections.filter((s) => s.id !== failedSectionId);
  const currentCodes = new Set(currentSections.map((s) => s.code));

  const sameCourseAlts = allSections.filter(
    (s) => s.code === failedSection.code && !fullSet.has(s.id)
  );

  // سطح ۱: تعویض بی‌دردسر (Zero-Ripple)
  const zeroRipple = [];
  for (const alt of sameCourseAlts) {
    const conflicts = otherSections.some((o) => pairHasHardConflict(o, alt, ignoredPairs));
    if (!conflicts) {
      const nextSections = [...otherSections, alt];
      const scoreInfo = scoreSchedule(nextSections, prefs, { criticalCodes });
      zeroRipple.push({
        level: 'zero_ripple',
        replacement: alt,
        changes: [{ from: failedSection, to: alt }],
        nextSections,
        ...scoreInfo,
      });
    }
  }
  zeroRipple.sort((a, b) => b.totalScore - a.totalScore);

  // سطح ۲: بازچینی با کمترین تغییر (Minimal-Ripple — فقط روی دروس قفل‌نشده)
  const minimalRipple = [];
  if (zeroRipple.length === 0) {
    for (const alt of sameCourseAlts) {
      const conflictingOthers = otherSections.filter((o) => pairHasHardConflict(o, alt, ignoredPairs));
      // فقط اگر دقیقاً با ۱ درس تداخل داشته باشد و آن درس قفل/ثبت نشده باشد
      if (conflictingOthers.length === 1 && !lockedSet.has(conflictingOthers[0].id)) {
        const blocker = conflictingOthers[0];
        const untouched = otherSections.filter((o) => o.id !== blocker.id);
        const blockerAlts = allSections.filter(
          (s) => s.code === blocker.code && s.id !== blocker.id && !fullSet.has(s.id)
        );
        for (const bAlt of blockerAlts) {
          if (pairHasHardConflict(bAlt, alt, ignoredPairs)) continue;
          if (untouched.some((u) => pairHasHardConflict(u, bAlt, ignoredPairs))) continue;
          const nextSections = [...untouched, bAlt, alt];
          const scoreInfo = scoreSchedule(nextSections, prefs, { criticalCodes });
          minimalRipple.push({
            level: 'minimal_ripple',
            replacement: alt,
            movedCourse: { from: blocker, to: bAlt },
            changes: [
              { from: failedSection, to: alt },
              { from: blocker, to: bAlt },
            ],
            nextSections,
            ...scoreInfo,
          });
        }
      }
    }
    minimalRipple.sort((a, b) => b.totalScore - a.totalScore);
  }

  // سطح ۳: جایگزینی با درس ذخیره یا دروس مجاز چارت
  const backupSwaps = [];
  const candidateBackupCodes = [
    ...backupCodes.filter((c) => !currentCodes.has(c)),
    ...eligibleChartCodes.filter((c) => !currentCodes.has(c) && !backupCodes.includes(c)),
  ];

  const seenBackupCodes = new Set();
  for (const bCode of candidateBackupCodes) {
    if (seenBackupCodes.has(bCode)) continue;
    const sectionsForCode = allSections.filter((s) => s.code === bCode && !fullSet.has(s.id));
    for (const cand of sectionsForCode) {
      if (otherSections.some((o) => pairHasHardConflict(o, cand, ignoredPairs))) continue;
      const nextSections = [...otherSections, cand];
      const scoreInfo = scoreSchedule(nextSections, prefs, { criticalCodes });
      backupSwaps.push({
        level: 'backup_swap',
        isExplicitBackup: backupCodes.includes(bCode),
        replacement: cand,
        changes: [{ from: failedSection, to: cand }],
        nextSections,
        ...scoreInfo,
      });
      seenBackupCodes.add(bCode);
      break;
    }
    if (backupSwaps.length >= 6) break;
  }
  backupSwaps.sort((a, b) => {
    if (a.isExplicitBackup !== b.isExplicitBackup) return a.isExplicitBackup ? -1 : 1;
    return b.totalScore - a.totalScore;
  });

  return {
    zeroRipple: zeroRipple.slice(0, 5),
    minimalRipple: minimalRipple.slice(0, 5),
    backupSwaps: backupSwaps.slice(0, 6),
  };
}
