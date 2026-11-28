/**
 * قراردادهای استاندارد (Canonical Contracts) مستقل از سامانهٔ دانشگاهی
 * هستهٔ خالص چارت و انتخاب واحد تنها با این قراردادها کار می‌کند.
 */

export const ELIGIBILITY_STATUS = Object.freeze({
  PASSED: 'passed',
  ENROLLED: 'enrolled',
  CONFLICTED: 'conflicted',
  AVAILABLE: 'available',
  AVAILABLE_WITH_COREQ: 'available_with_coreq',
  AVAILABLE_VIA_FAILED_PREREQ: 'available_via_failed_prereq',
  LOCKED: 'locked',
});

export const REQUIREMENT_MODE = Object.freeze({
  PASS_REQUIRED: 'PASS_REQUIRED',
  STRICT_PASS_NO_WAIVER: 'STRICT_PASS_NO_WAIVER',
  COREQ: 'COREQ',
  COREQ_ON_FAIL: 'COREQ_ON_FAIL',
  COREQ_ON_PREV_ATTEMPT: 'COREQ_ON_PREV_ATTEMPT',
  PASSED_OR_FAILED_IN_PAST: 'PASSED_OR_FAILED_IN_PAST',
});

export const FALLBACK_MODES = Object.freeze({
  FULL_DYNAMIC: 'full_dynamic',
  QR_SNAPSHOT: 'qr_snapshot',
  REPORT_284_ONLY: 'report284_only',
  TRANSCRIPT_STATS_ONLY: 'transcript_stats_only',
});

export function toAsciiDigits(val) {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

export function extractDigitsCode(raw) {
  const s = toAsciiDigits(raw || '');
  const m = s.match(/(\d{5,})/);
  return m ? m[1] : '';
}

export function normalizeCourseKey(raw) {
  const s = String(raw || '').trim();
  if (/^MANUAL_[A-Za-z0-9_-]+$/i.test(s)) return s.toUpperCase();
  return extractDigitsCode(s);
}

export function normCanonicalText(str) {
  if (!str) return '';
  return toAsciiDigits(str)
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ۀ/g, 'ه')
    .replace(/ـ/g, '')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normCourseTitleKey(name) {
  return normCanonicalText(name)
    .replace(/[()[\]_\-–—:.,،/]/g, ' ')
    .replace(/\s+/g, '')
    .trim();
}

export function inferPreferShiftFromProfile(profile = {}) {
  const raw = normCanonicalText(
    `${profile?.shift || ''} ${profile?.courseType || ''} ${profile?.educationType || ''} ${profile?.admissionType || ''}`,
  );
  if (/شبانه|نوبت\s*دوم|پردیس|پولی|غیررایگان/.test(raw)) return '2';
  return '1';
}

export function resolveFallbackMode({ blueprint, catalog }) {
  const hasBlueprint = blueprint?.sourceType === 'blueprint_284';
  if (!hasBlueprint) return FALLBACK_MODES.TRANSCRIPT_STATS_ONLY;
  if (catalog?.mode === 'full_catalog') {
    const hasSomeRules = Object.keys(catalog.courses || {}).length > 0;
    return hasSomeRules ? FALLBACK_MODES.FULL_DYNAMIC : FALLBACK_MODES.REPORT_284_ONLY;
  }
  if (catalog?.mode === 'resolved_snapshot') {
    return FALLBACK_MODES.QR_SNAPSHOT;
  }
  return FALLBACK_MODES.REPORT_284_ONLY;
}
