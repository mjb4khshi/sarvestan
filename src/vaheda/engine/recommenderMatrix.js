/**
 * موتور توصیه‌گر مبتنی بر ماتریس علایق (Content-Based Preference Matrix Recommender)
 * بردار ویژگی‌های هر برنامه (F) در بردار وزن‌های شخصی کاربر (W) ضرب داخلی می‌شود
 * و با بازخوردهای 👍 / 👎 کاربر به‌صورت زنده به‌روزرسانی (Online Learning) می‌گردد.
 */
import { DAY_KEYS } from './offeringsSchema.js';
import { jalaliDateToOrdinal } from './vahedaSolver.js';

export const FEATURE_KEYS = [
  { key: 'morning', label: 'کلاس‌های صبحی' },
  { key: 'midday', label: 'کلاس‌های میان‌روز' },
  { key: 'compact', label: 'فشردگی روزها (روز آزاد بیشتر)' },
  { key: 'noGap', label: 'پشت‌سرهم بودن (گپ کمتر)' },
  { key: 'examSpread', label: 'فاصله مناسب امتحانات' },
  { key: 'criticalChart', label: 'اولویت گلوگاه‌های چارت' },
  { key: 'openCapacity', label: 'ظرفیت خالی بیشتر' },
];

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * ساخت بردار وزن‌های اولیه (W) از پرسشنامه ۵ سواله
 */
export function buildInitialMatrixFromPrefs(prefs = {}) {
  return {
    weights: {
      morning: prefs.timePreference === 'morning' ? 0.9 : prefs.timePreference === 'midday' ? -0.4 : 0.1,
      midday: prefs.timePreference === 'midday' ? 0.9 : prefs.timePreference === 'morning' ? -0.2 : 0.15,
      compact: prefs.dayCompactness === 'compact' ? 0.9 : prefs.dayCompactness === 'spread' ? -0.7 : 0.2,
      noGap: prefs.gapPreference === 'no_gap' ? 0.85 : prefs.gapPreference === 'short_break' ? -0.35 : 0.1,
      examSpread: prefs.examSpacing === 'at_least_2_days' ? 1.0 : prefs.examSpacing === 'at_least_1_day' ? 0.7 : 0.25,
      criticalChart: 0.75,
      openCapacity: 0.45,
    },
    professorScores: {}, // { [profName]: -1..+1 }
    feedbackCount: 0,
  };
}

/**
 * استخراج بردار ویژگی نرمال‌شده (F در بازه [-1, +1]) از یک برنامه پیشنهادی
 */
export function extractScheduleFeatures(sections = [], { criticalCodes = new Set() } = {}) {
  if (!sections.length) {
    return {
      morning: 0,
      midday: 0,
      compact: 0,
      noGap: 0,
      examSpread: 0,
      criticalChart: 0,
      openCapacity: 0,
    };
  }

  let morningSlots = 0;
  let middaySlots = 0;
  let totalSlots = 0;
  const dayBuckets = new Map();

  for (const sec of sections) {
    for (const sl of sec.slots || []) {
      totalSlots += 1;
      if (sl.endMin <= 13 * 60) morningSlots += 1;
      if (sl.startMin >= 9 * 60 + 30 && sl.endMin <= 16 * 60 + 30) middaySlots += 1;
      if (!dayBuckets.has(sl.day)) dayBuckets.set(sl.day, []);
      dayBuckets.get(sl.day).push(sl);
    }
  }

  const morning = totalSlots > 0 ? (morningSlots / totalSlots) * 2 - 1 : 0;
  const midday = totalSlots > 0 ? (middaySlots / totalSlots) * 2 - 1 : 0;

  const freeDaysCount = DAY_KEYS.filter((d) => !dayBuckets.has(d)).length;
  const compact = clamp((freeDaysCount / 4) * 2 - 0.5, -1, 1);

  let totalGapMin = 0;
  for (const slots of dayBuckets.values()) {
    const sorted = [...slots].sort((a, b) => a.startMin - b.startMin);
    for (let i = 1; i < sorted.length; i++) {
      totalGapMin += Math.max(0, sorted[i].startMin - sorted[i - 1].endMin);
    }
  }
  const noGap = clamp(1 - totalGapMin / 180, -1, 1);

  const examDates = sections
    .map((s) => jalaliDateToOrdinal(s.exam?.date))
    .filter((v) => v !== null)
    .sort((a, b) => a - b);

  let minGapDays = 3;
  for (let i = 1; i < examDates.length; i++) {
    minGapDays = Math.min(minGapDays, examDates[i] - examDates[i - 1]);
  }
  const examSpread = examDates.length <= 1 ? 0.5 : clamp((minGapDays - 1) / 2, -1, 1);

  const critCount = sections.filter((s) => criticalCodes.has(s.code)).length;
  const criticalChart = clamp((critCount / Math.max(1, sections.length)) * 2 - 0.3, -1, 1);

  const openRatio = sections.filter((s) => (s.remaining ?? 1) > 0).length / sections.length;
  const openCapacity = openRatio * 2 - 1;

  return {
    morning: +morning.toFixed(3),
    midday: +midday.toFixed(3),
    compact: +compact.toFixed(3),
    noGap: +noGap.toFixed(3),
    examSpread: +examSpread.toFixed(3),
    criticalChart: +criticalChart.toFixed(3),
    openCapacity: +openCapacity.toFixed(3),
  };
}

/**
 * محاسبه درصد تطابق (Match %) و امتیاز توصیه‌گر از ضرب داخلی ماتریس علایق (W · F)
 */
export function computeAffinityMatch(matrix, sections = [], context = {}) {
  const weights = matrix?.weights || buildInitialMatrixFromPrefs().weights;
  const profScores = matrix?.professorScores || {};
  const features = extractScheduleFeatures(sections, context);

  let dot = 0;
  let normW = 0;
  let normF = 0;
  const contributions = [];

  for (const { key, label } of FEATURE_KEYS) {
    const w = Number(weights[key]) || 0;
    const f = Number(features[key]) || 0;
    const prod = w * f;
    dot += prod;
    normW += w * w;
    normF += f * f;
    if (prod > 0.12) contributions.push({ key, label, prod });
  }

  let profDelta = 0;
  for (const sec of sections) {
    if (sec.professor && profScores[sec.professor]) {
      profDelta += profScores[sec.professor] * 0.25;
    }
  }

  const denom = Math.sqrt(normW) * Math.sqrt(normF);
  const cosine = denom > 0.001 ? clamp((dot + profDelta) / denom, -1, 1) : 0;
  const matchPercent = Math.round(clamp(55 + cosine * 44, 15, 99));
  const scoreBonus = Math.round(cosine * 25 + profDelta * 12);

  contributions.sort((a, b) => b.prod - a.prod);

  return {
    matchPercent,
    scoreBonus,
    features,
    topReasons: contributions.slice(0, 2).map((c) => c.label),
  };
}

/**
 * یادگیری آنلاین ماتریس علایق با بازخورد کاربر (feedback: +1 برای 👍 یا -1 برای 👎)
 */
export function updatePreferenceMatrix(currentMatrix, sections = [], feedback = 1, context = {}) {
  const base = currentMatrix?.weights ? currentMatrix : buildInitialMatrixFromPrefs();
  const features = extractScheduleFeatures(sections, context);
  const lr = 0.22; // نرخ یادگیری متعادل برای تغییر محسوس ولی پایدار
  const nextWeights = { ...base.weights };

  for (const { key } of FEATURE_KEYS) {
    const cur = Number(nextWeights[key]) || 0;
    const f = Number(features[key]) || 0;
    nextWeights[key] = +clamp(cur + feedback * lr * f, -1, 1).toFixed(3);
  }

  const nextProfs = { ...(base.professorScores || {}) };
  for (const sec of sections) {
    if (!sec.professor || sec.professor === 'نامشخص') continue;
    const curP = Number(nextProfs[sec.professor]) || 0;
    nextProfs[sec.professor] = +clamp(curP + feedback * 0.15, -1, 1).toFixed(3);
  }

  return {
    weights: nextWeights,
    professorScores: nextProfs,
    feedbackCount: (base.feedbackCount || 0) + 1,
  };
}
