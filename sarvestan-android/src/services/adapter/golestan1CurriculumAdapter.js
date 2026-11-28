/**
 * آداپتور گلستان ۱.۰ (علم و صنعت / سامانه‌های فاقد گزارش‌های ۲۸۴ و ۱۰۷ بهستان ۲)
 * ارائه Fallback محترمانه در حالت stats_only / transcript_stats_only بدون تولید چارت جعلی
 */

import { adaptBlueprint, adaptTranscriptHistory } from './behestan2CurriculumAdapter.js';

export function adaptGolestan1ToCanonical({
  courses = [],
  schedule = null,
  curriculumStats = null,
  profile = {},
  universityId = 'iust',
} = {}) {
  const blueprint = adaptBlueprint({
    curriculumReport: null,
    curriculumStats,
    courses,
    profile,
    universityId,
  });

  const catalog = {
    mode: 'none',
    fetchedScopes: [],
    missingScopes: [],
    fetchedAt: null,
    courses: {},
  };

  const history = adaptTranscriptHistory({
    courses,
    reg77: null,
    schedule,
    profile,
  });

  return { blueprint, catalog, history, requiredScopes: [] };
}
