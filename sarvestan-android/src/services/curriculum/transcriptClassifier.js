/**
 * طبقه‌بندی سوابق چندنوبتی دانشجو با حفظ تاریخچهٔ مردودی واقعی و جداسازی حذف اضطراری
 * + کوئری کامل روی کل خوشه هم‌ارزی (Union-Find)
 */

import { extractDigitsCode, normalizeCourseKey, normCourseTitleKey } from './canonicalSchema.js';

export function buildCourseHistoryIndex(transcriptHistory = { attempts: [] }, blueprint = null, codeTitleIndex = new Map()) {
  const byCode = new Map();

  const resolveAttemptCode = (attempt) => {
    const direct = extractDigitsCode(attempt?.code);
    if (direct) return direct;
    const tKey = normCourseTitleKey(attempt?.name);
    if (tKey) {
      for (const [c, title] of codeTitleIndex.entries()) {
        if (normCourseTitleKey(title) === tKey) return c;
      }
    }
    return '';
  };

  const ensureSummary = (code, fallbackName = '', fallbackUnits = 0) => {
    if (!byCode.has(code)) {
      byCode.set(code, {
        code,
        name: fallbackName || '',
        units: Number(fallbackUnits) || 0,
        isPassed: false,
        bestGrade: null,
        isEnrolled: false,
        isPending: false,
        hasFailedAttempt: false,
        failedTerms: [],
        passedTerms: [],
        attempts: [],
      });
    }
    return byCode.get(code);
  };

  for (const att of transcriptHistory?.attempts || []) {
    if (!att) continue;
    const code = resolveAttemptCode(att);
    if (!code) continue;
    const summary = ensureSummary(code, att.name, att.units);
    if (!summary.name && att.name) summary.name = att.name;
    if (!summary.units && att.units) summary.units = Number(att.units) || 0;

    const st = att.status;
    const gradeNum = att.grade !== null && att.grade !== undefined && att.grade !== ''
      ? Number(att.grade)
      : null;

    summary.attempts.push({
      termId: String(att.termId || ''),
      grade: Number.isFinite(gradeNum) ? gradeNum : null,
      rawStatus: att.rawStatus || '',
      status: st,
    });

    if (st === 'passed') {
      summary.isPassed = true;
      if (att.termId && !summary.passedTerms.includes(String(att.termId))) {
        summary.passedTerms.push(String(att.termId));
      }
      if (Number.isFinite(gradeNum)) {
        summary.bestGrade = summary.bestGrade === null ? gradeNum : Math.max(summary.bestGrade, gradeNum);
      }
    } else if (st === 'enrolled') {
      summary.isEnrolled = true;
    } else if (st === 'failed') {
      // فقط مردودی واقعی (بدون حذف اضطراری)
      summary.hasFailedAttempt = true;
      if (att.termId && !summary.failedTerms.includes(String(att.termId))) {
        summary.failedTerms.push(String(att.termId));
      }
    } else if (st === 'pending') {
      summary.isPending = true;
    }
    // st === 'dropped' (حذف اضطراری/پزشکی/تک‌درس) در attempts ثبت می‌ماند اما نه isPassed و نه hasFailedAttempt را تغییر می‌دهد
  }

  // تکمیل وضعیت قبولی از روی تطبیق ۲۸۴ (شامل دروسی که با معادل رسمی ۲۸۴ پاس شده‌اند)
  for (const cat of blueprint?.categories || []) {
    for (const c of cat?.courses || []) {
      const code = extractDigitsCode(c?.code);
      if (!code) continue;
      if (c.passedInBlueprint) {
        const targetSummaryCode = extractDigitsCode(c.officialEquivCode) || code;
        const summary = ensureSummary(targetSummaryCode, c.officialEquivName || c.name, c.units);
        summary.isPassed = true;
      }
    }
  }

  return byCode;
}

/**
 * استعلام وضعیت یک درس روی تمام کدهای هم‌ارز خوشهٔ Union-Find
 */
export function queryClusterHistory(
  targetCode,
  historyByCode,
  equivGraph,
  { assumeEnrolledPassed = false, plannedSet = null } = {},
) {
  const clusterCodes = equivGraph
    ? equivGraph.getEquivalentCodes(targetCode)
    : (normalizeCourseKey(targetCode) ? [normalizeCourseKey(targetCode)] : []);

  let isPassedReal = false;
  let isPassedViaEquiv = false;
  let passedCode = null;
  let bestGrade = null;

  let isEnrolledReal = false;
  let enrolledCode = null;

  let hasFailedAttempt = false;
  let failedCode = null;

  let isPlanned = false;
  let plannedCode = null;

  const directCode = normalizeCourseKey(targetCode);

  for (const code of clusterCodes) {
    const h = historyByCode.get(code);
    if (h) {
      if (h.isPassed) {
        isPassedReal = true;
        if (!passedCode || code === directCode) {
          passedCode = code;
          isPassedViaEquiv = Boolean(directCode && code !== directCode);
        }
        if (h.bestGrade !== null) {
          bestGrade = bestGrade === null ? h.bestGrade : Math.max(bestGrade, h.bestGrade);
        }
      }
      if (h.isEnrolled) {
        isEnrolledReal = true;
        if (!enrolledCode || code === directCode) enrolledCode = code;
      }
      if (h.hasFailedAttempt) {
        hasFailedAttempt = true;
        if (!failedCode || code === directCode) failedCode = code;
      }
    }
    if (plannedSet && plannedSet.has(code)) {
      isPlanned = true;
      if (!plannedCode || code === directCode) plannedCode = code;
    }
  }

  const isPassed = isPassedReal || (assumeEnrolledPassed && isEnrolledReal);
  const assumedPassedFromEnrolled = !isPassedReal && assumeEnrolledPassed && isEnrolledReal;
  const isEnrolled = !isPassed && isEnrolledReal;

  return {
    directCode,
    clusterCodes,
    isPassed,
    isPassedReal,
    assumedPassedFromEnrolled,
    isPassedViaEquiv,
    passedCode: passedCode || (assumedPassedFromEnrolled ? enrolledCode : null),
    bestGrade,
    isEnrolled,
    isEnrolledReal,
    enrolledCode,
    hasFailedAttempt,
    failedCode,
    isPlanned,
    plannedCode,
  };
}
