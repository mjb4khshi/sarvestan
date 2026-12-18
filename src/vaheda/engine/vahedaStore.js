/**
 * استوریج کاملاً ایزوله مینی‌اپ «واحدا» (بدون هیچ تداخلی با برنامه ترم جاری سروستان)
 */

export const VAHEDA_KEYS = {
  OFFERINGS: 'vaheda_offerings_v1',
  SCENARIOS: 'vaheda_scenarios_v1',
  PREFS: 'vaheda_prefs_v1',
  OVERRIDES: 'vaheda_overrides_v1',
  BASKET: 'vaheda_basket_v1',
  MATRIX: 'vaheda_pref_matrix_v1',
};

export const DEFAULT_PREFS = {
  quizCompleted: false,
  timePreference: 'any',        // 'morning' | 'midday' | 'any'
  dayCompactness: 'compact',    // 'compact' | 'balanced' | 'spread'
  gapPreference: 'no_gap',      // 'no_gap' | 'short_break' | 'any'
  preferredFreeDay: 'thu',      // 'none' | 'sat' | 'sun' | 'mon' | 'tue' | 'wed' | 'thu'
  examSpacing: 'at_least_1_day',// 'no_overlap' | 'at_least_1_day' | 'at_least_2_days'
  minUnits: 12,
  maxUnits: 20,
  includeProjectsAndInternships: false,
  includeLabsAndWorkshops: true,
  includeSports: true,
};

export const DEFAULT_OVERRIDES = {
  ignoredPrereqs: [],       // کد درس‌هایی که خطای پیش‌نیاز/هم‌نیاز/محدودیتشان دستی نادیده گرفته شده
  ignoredConflictPairs: [], // جفت‌های مرتب‌شده "idA::idB" که تداخلشان دستی نادیده گرفته شده
  sectionPatches: {},       // { [sectionId]: { slots?, exam?, professor?, notes?, units? } }
  manualSections: [],       // دروس اضافه‌شده به‌صورت دستی توسط کاربر
};

export const DEFAULT_BASKET = {
  requiredCodes: [],        // کد درس‌های الزامی برای چینش
  backupCodes: [],          // کد درس‌های ذخیره برای حالت اضطرار
  pinnedSectionIds: [],     // گروه‌های پین‌شده (استاد/زمان محبوب)
  excludedSectionIds: [],   // گروه‌های خط قرمز (حذف از پیشنهادها)
};

function readJson(key, fallback) {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent('vahedaStoreChanged', { detail: { key } }));
  } catch (err) {
    console.warn('[Vaheda] Storage write failed:', key, err);
  }
}

export function loadOfferings() {
  return readJson(VAHEDA_KEYS.OFFERINGS, null);
}

export function saveOfferings(dataset) {
  writeJson(VAHEDA_KEYS.OFFERINGS, dataset);
}

export function loadScenarios() {
  const list = readJson(VAHEDA_KEYS.SCENARIOS, null);
  if (Array.isArray(list) && list.length > 0) return list;
  return [
    {
      id: 'plan_a',
      name: 'برنامه A (اصلی)',
      sectionIds: [],
      lockedIds: [],
      fullIds: [],
      createdAt: Date.now(),
    },
  ];
}

export function saveScenarios(scenarios) {
  writeJson(VAHEDA_KEYS.SCENARIOS, Array.isArray(scenarios) ? scenarios : []);
}

export function loadPrefs() {
  return { ...DEFAULT_PREFS, ...(readJson(VAHEDA_KEYS.PREFS, {}) || {}) };
}

export function savePrefs(prefs) {
  writeJson(VAHEDA_KEYS.PREFS, { ...DEFAULT_PREFS, ...(prefs || {}) });
}

export function loadOverrides() {
  const saved = readJson(VAHEDA_KEYS.OVERRIDES, {}) || {};
  return {
    ignoredPrereqs: Array.isArray(saved.ignoredPrereqs) ? saved.ignoredPrereqs : [],
    ignoredConflictPairs: Array.isArray(saved.ignoredConflictPairs) ? saved.ignoredConflictPairs : [],
    sectionPatches: saved.sectionPatches && typeof saved.sectionPatches === 'object' ? saved.sectionPatches : {},
    manualSections: Array.isArray(saved.manualSections) ? saved.manualSections : [],
  };
}

export function saveOverrides(overrides) {
  writeJson(VAHEDA_KEYS.OVERRIDES, overrides);
}

export function loadBasket() {
  const saved = readJson(VAHEDA_KEYS.BASKET, {}) || {};
  return {
    requiredCodes: Array.isArray(saved.requiredCodes) ? saved.requiredCodes : [],
    backupCodes: Array.isArray(saved.backupCodes) ? saved.backupCodes : [],
    pinnedSectionIds: Array.isArray(saved.pinnedSectionIds) ? saved.pinnedSectionIds : [],
    excludedSectionIds: Array.isArray(saved.excludedSectionIds) ? saved.excludedSectionIds : [],
  };
}

export function saveBasket(basket) {
  writeJson(VAHEDA_KEYS.BASKET, basket);
}

export function loadPrefMatrix() {
  return readJson(VAHEDA_KEYS.MATRIX, null);
}

export function savePrefMatrix(matrix) {
  writeJson(VAHEDA_KEYS.MATRIX, matrix);
}

export function makeConflictPairKey(idA, idB) {
  return [String(idA), String(idB)].sort().join('::');
}

/**
 * اعمال اصلاحات دستی کاربر روی یک گروه درسی (ساعت، امتحان، استاد، واحد)
 */
export function applyOverridesToSection(section, overrides) {
  if (!section) return section;
  const patch = overrides?.sectionPatches?.[section.id];
  if (!patch) return section;
  return {
    ...section,
    ...patch,
    _isPatched: true,
    _originalSlots: section.slots,
    _originalExam: section.exam,
  };
}

/**
 * محاسبه هوشمند سقف واحد پیشنهادی از آخرین معدل کارنامه در سروستان
 */
export function suggestMaxUnitsFromTranscripts(transcripts) {
  if (!Array.isArray(transcripts) || transcripts.length === 0) return 20;
  const withGpa = transcripts
    .map((t) => ({
      termId: Number(String(t.termId || t.term || '0').replace(/\D/g, '')) || 0,
      gpa: Number(t.termGpa ?? t.gpa ?? t.average),
    }))
    .filter((t) => Number.isFinite(t.gpa) && t.gpa > 0)
    .sort((a, b) => b.termId - a.termId);

  if (withGpa.length === 0) return 20;
  const lastGpa = withGpa[0].gpa;
  if (lastGpa < 12) return 14;
  if (lastGpa >= 17) return 24;
  return 20;
}
