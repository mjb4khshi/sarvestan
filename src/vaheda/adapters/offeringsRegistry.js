/**
 * رجیستری آداپتورهای گزارش دروس ارائه‌شده برای دانشگاه‌های مختلف
 * برای افزودن دانشگاه جدید (مثلاً بهشتی، تهران، علم‌وصنعت)، تنها کافی است آداپتور آن اینجا ثبت شود.
 */
import { kntuReport102Adapter } from './kntuReport102Adapter.js';
import {
  normalizeFaText,
  parseScheduleSlots,
  parseExamInfo,
  parseRestrictions,
  classifyOfferingBucket,
  makeSectionId,
} from '../engine/offeringsSchema.js';

const ADAPTERS = [kntuReport102Adapter];

export function getOfferingsAdapter(universityId) {
  const uid = String(universityId || '').toLowerCase();
  return ADAPTERS.find((a) => a.universityIds.includes(uid)) || null;
}

export function listSupportedLiveOfferingUniversities() {
  return ADAPTERS.filter((a) => a.supportsLiveFetch).flatMap((a) => a.universityIds);
}

/**
 * تبدیل خروجی خام گزارش دانشگاه به مدل استاندارد OfferedDataset
 */
export function parseUniversityOfferings(universityId, rawOutpar, options = {}) {
  const adapter = getOfferingsAdapter(universityId) || kntuReport102Adapter;
  return adapter.parse(rawOutpar, { ...options, universityId });
}

/**
 * ایمپورت عمومی از JSON یا آرایه دروس دستی (برای تمام دانشگاه‌ها)
 */
export function normalizeManualSection(input) {
  const code = String(input.code || '').replace(/\D/g, '') || String(input.code || Date.now());
  const group = String(input.group || '01').trim();
  const id = input.id || makeSectionId(code, group);
  const name = normalizeFaText(input.name || 'درس جدید');
  const facultyName = normalizeFaText(input.facultyName || 'دستی');
  const deptName = normalizeFaText(input.deptName || '');

  const slots = Array.isArray(input.slots) && input.slots.length > 0
    ? input.slots
    : parseScheduleSlots(input.scheduleRaw || '');

  const exam =
    input.exam && typeof input.exam === 'object'
      ? input.exam
      : parseExamInfo(input.examRaw || '');

  const restrictions =
    input.restrictions && typeof input.restrictions === 'object'
      ? input.restrictions
      : parseRestrictions(input.restrictionsRaw || '');

  const capacity = Number(input.capacity) || 40;
  const enrolled = Number(input.enrolled) || 0;

  return {
    id,
    code,
    group,
    codeGroup: `${code}_${group}`,
    name,
    units: Number(input.units) || 3,
    practicalUnits: Number(input.practicalUnits) || 0,
    capacity,
    enrolled,
    remaining: Math.max(0, capacity - enrolled),
    waitlist: Number(input.waitlist) || 0,
    gender: normalizeFaText(input.gender || 'مختلط'),
    professor: normalizeFaText(input.professor || 'نامشخص'),
    facultyCode: input.facultyCode || '',
    facultyName,
    deptCode: input.deptCode || '',
    deptName,
    bucket: input.bucket || classifyOfferingBucket(facultyName, deptName, name),
    slots,
    scheduleRaw: normalizeFaText(input.scheduleRaw || ''),
    exam,
    examRaw: normalizeFaText(input.examRaw || ''),
    restrictions,
    entryRestriction: normalizeFaText(input.entryRestriction || ''),
    coReqOrConflictRaw: normalizeFaText(input.coReqOrConflictRaw || ''),
    offeringType: normalizeFaText(input.offeringType || 'عادی'),
    deliveryMode: normalizeFaText(input.deliveryMode || 'حضوری'),
    notes: normalizeFaText(input.notes || ''),
    source: input.source || 'manual',
  };
}
