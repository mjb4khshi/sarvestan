/**
 * نقطهٔ ورود هستهٔ خالص چارت تحصیلی و انتخاب واحد سروستان
 */

export * from './canonicalSchema.js';
export * from './signatureMatcher.js';
export * from './ruleResolutionEngine.js';
export * from './equivalenceGraph.js';
export * from './transcriptClassifier.js';
export * from './eligibilityEngine.js';

/**
 * آداپتور سازگار برای پوستر تصویری (shareImages.js -> renderCurriculumPoster)
 * لایه‌های واقعی DAG را روی ۴ سطل متوازن با ساختار { id, title, desc, courses } مپ می‌کند
 */
const POSTER_STAGE_CONFIG = [
  { id: 'stage_0', title: 'مرحله ۱: دروس ورودی و پایه', desc: 'بدون پیش‌نیاز قبلی' },
  { id: 'stage_1', title: 'مرحله ۲: دروس زنجیره‌ای میانی', desc: 'وابسته به مرحله اول' },
  { id: 'stage_2', title: 'مرحله ۳: دروس تخصصی اصلی', desc: 'هسته تخصصی رشته' },
  { id: 'stage_3', title: 'مرحله ۴: دروس پیشرفته و نهایی', desc: 'پروژه و کارآموزی' },
];

export function computeTopologicalStages(courses = [], { maxStages = 4 } = {}) {
  const list = Array.isArray(courses) ? courses : [];
  if (!list.length) return [];

  const buckets = Array.from({ length: Math.max(1, maxStages) }, () => []);
  let maxLayer = 0;
  for (const c of list) {
    const l = Number(c?.dagLayer);
    if (Number.isFinite(l) && l > maxLayer) maxLayer = l;
  }

  for (const c of list) {
    const rawLayer = Number.isFinite(Number(c?.dagLayer)) ? Number(c.dagLayer) : 0;
    const stageIdx =
      maxLayer <= 0
        ? 0
        : Math.min(maxStages - 1, Math.floor((rawLayer * (maxStages - 1)) / maxLayer));
    buckets[stageIdx].push(c);
  }

  return buckets.map((bucketCourses, idx) => ({
    id: POSTER_STAGE_CONFIG[idx]?.id || `stage_${idx}`,
    title: POSTER_STAGE_CONFIG[idx]?.title || `مرحله ${idx + 1}`,
    desc: POSTER_STAGE_CONFIG[idx]?.desc || '',
    courses: bucketCourses,
  }));
}
