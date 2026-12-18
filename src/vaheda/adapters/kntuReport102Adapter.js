/**
 * آداپتور گزارش ۱۰۲ بهستان (دانشگاه صنعتی خواجه نصیرالدین طوسی و دانشگاه‌های هم‌ساختار)
 * استخراج‌شده از ساختار واقعی vaheda.har (BAS0237_CMP_ViewReport.svc, f="102")
 */
import {
  normalizeFaText,
  parseScheduleSlots,
  parseExamInfo,
  parseRestrictions,
  classifyOfferingBucket,
  makeSectionId,
} from '../engine/offeringsSchema.js';

export const KNTU_REPORT_102_FORM = '102';

/**
 * ساخت بدنه BMu/BMv استاندارد برای واکشی گزارش ۱۰۲ یک ترم مشخص
 */
export function buildReport102RequestXml(termId) {
  const term = String(termId || '').trim();
  const bmuXml = `<Root><N id="4" ft="3" fs="1" B="" Q="" A="" S="" F1="${term}"/><N id="6" ft="3" fs="1" B="" Q="" A="" S="" M=""/><N id="12" ft="3" fs="1" B="B" Q="1" A="0" S="1"/><N id="16" ft="3" fs="1" B="B" Q="3" A="0" S="1"/><N id="22" ft="3" fs="1" B="S" Q="4" A="0" S=""/><N id="30" ft="3" fs="1" B="" Q="" A="" S=""/><N id="32" ft="3" fs="1" B="" Q="" A="" S=""/><N id="40" ft="3" fs="1" B="" Q="" A="" S=""/><N id="52" ft="3" fs="1" B="" Q="" A="" S=""/><N id="56" ft="3" fs="1" B="" Q="" A="" S=""/><N id="68" ft="3" fs="1" B="" Q="" A="" S=""/><N id="99" ft="3" fs="1" B="" Q="" A="" S=""/><N id="101" ft="3" fs="1" B="" Q="" A="" S=""/><N id="103" ft="3" fs="1" B="" Q="" A="" S=""/><N id="104" ft="3" fs="1" B="" Q="" A="" S=""/><N id="105" ft="3" fs="1" B="" Q="" A="" S=""/><N id="107" ft="3" fs="1" B="" Q="" A="" S=""/><N id="112" ft="3" fs="1" B="" Q="" A="" S=""/><N id="24" ft="3" fs="1" Q="5" B="S" A="0"/></Root>`;
  const bmvXml = `<Root><N id="4" ft="3" fs="0"/><N id="8" ft="3" fs="0"/><N id="12" ft="3" fs="0"/><N id="16" ft="3" fs="0"/><N id="18" ft="3" fs="0"/><N id="20" ft="3" fs="0"/><N id="22" ft="3" fs="0"/><N id="24" ft="3" fs="0"/><N id="26" ft="3" fs="0"/></Root>`;
  return { bmuXml, bmvXml };
}

function getXmlAttr(rowStr, attrName) {
  const re = new RegExp(`\\b${attrName}="([^"]*)"`);
  const m = rowStr.match(re);
  return m ? m[1] : '';
}

function parseIntSafe(val, fallback = 0) {
  const clean = normalizeFaText(val).replace(/[^\d.-]/g, '');
  const n = parseInt(clean, 10);
  return Number.isFinite(n) ? n : fallback;
}

function parseFloatSafe(val, fallback = 0) {
  const clean = normalizeFaText(val).replace(/[^\d.-]/g, '');
  const n = parseFloat(clean);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * پارس خروجی outpar (یا رشته XML خام BMt) گزارش ۱۰۲ بهستان به آرایه استاندارد OfferedSection
 */
export function parseReport102Offerings(outparOrXml, { termId = '', universityId = 'kntu' } = {}) {
  const bmt =
    typeof outparOrXml === 'string'
      ? outparOrXml
      : outparOrXml?.BMt || outparOrXml?.outpar?.BMt || '';

  if (!bmt || typeof bmt !== 'string' || !bmt.includes('<row')) {
    return {
      termId,
      universityId,
      sourceReport: KNTU_REPORT_102_FORM,
      fetchedAt: Date.now(),
      faculties: [],
      sections: [],
    };
  }

  // استخراج شماره ترم از BMu در صورت نبود termId
  let resolvedTerm = termId;
  if (!resolvedTerm && typeof outparOrXml === 'object') {
    const bmu = outparOrXml?.BMu || outparOrXml?.outpar?.BMu || '';
    const tm = String(bmu).match(/id="4"[^>]*F1="(\d{4,5})"/);
    if (tm) resolvedTerm = tm[1];
  }

  const rowMatches = bmt.match(/<row\b[^>]*\/>/gi) || [];
  const sections = [];
  const facultyMap = new Map();

  for (const row of rowMatches) {
    const rawCodeGroup = normalizeFaText(getXmlAttr(row, 'C1'));
    const name = normalizeFaText(getXmlAttr(row, 'C2'));
    if (!rawCodeGroup || !name) continue;

    const [rawCode, rawGroup = '01'] = rawCodeGroup.split('_');
    const code = rawCode.replace(/\D/g, '') || rawCode.trim();
    const group = rawGroup.trim() || '01';
    const id = makeSectionId(code, group);

    const facultyCode = normalizeFaText(getXmlAttr(row, 'B1'));
    const facultyName = normalizeFaText(getXmlAttr(row, 'B2'));
    const deptCode = normalizeFaText(getXmlAttr(row, 'B3'));
    const deptName = normalizeFaText(getXmlAttr(row, 'B4'));

    if (facultyName && !facultyMap.has(facultyName)) {
      facultyMap.set(facultyName, { code: facultyCode, name: facultyName });
    }

    const units = parseFloatSafe(getXmlAttr(row, 'C3'), 0);
    const practicalUnits = parseFloatSafe(getXmlAttr(row, 'C4'), 0);
    const capacity = parseIntSafe(getXmlAttr(row, 'C7'), 0);
    const enrolled = parseIntSafe(getXmlAttr(row, 'C8'), 0);
    const waitlist = parseIntSafe(getXmlAttr(row, 'C9'), 0);
    const gender = normalizeFaText(getXmlAttr(row, 'C10')) || 'مختلط';
    const professor = normalizeFaText(getXmlAttr(row, 'C11')).replace(/\n+/g, '، ');
    const scheduleRaw = normalizeFaText(getXmlAttr(row, 'C12'));
    const examRaw = normalizeFaText(getXmlAttr(row, 'C13'));
    const restrictions = parseRestrictions(getXmlAttr(row, 'C15'));
    const entryRestriction = normalizeFaText(getXmlAttr(row, 'C16'));
    const coReqOrConflictRaw = normalizeFaText(getXmlAttr(row, 'C17'));
    const offeringType = normalizeFaText(getXmlAttr(row, 'C18'));
    const deliveryMode = normalizeFaText(getXmlAttr(row, 'C19'));
    const notes = normalizeFaText(getXmlAttr(row, 'C25'));

    const slots = parseScheduleSlots(scheduleRaw);
    const exam = parseExamInfo(examRaw);
    const bucket = classifyOfferingBucket(facultyName, deptName, name);

    sections.push({
      id,
      code,
      group,
      codeGroup: `${code}_${group}`,
      name,
      units,
      practicalUnits,
      capacity,
      enrolled,
      remaining: Math.max(0, capacity - enrolled),
      waitlist,
      gender,
      professor: professor || 'نامشخص',
      facultyCode,
      facultyName,
      deptCode,
      deptName,
      bucket,
      slots,
      scheduleRaw,
      exam,
      examRaw,
      restrictions,
      entryRestriction: entryRestriction === 'بی اثر' ? '' : entryRestriction,
      coReqOrConflictRaw: coReqOrConflictRaw === 'ندارد' ? '' : coReqOrConflictRaw,
      offeringType,
      deliveryMode,
      notes,
      source: 'behestan_102',
    });
  }

  return {
    termId: resolvedTerm,
    universityId,
    sourceReport: KNTU_REPORT_102_FORM,
    fetchedAt: Date.now(),
    faculties: [...facultyMap.values()],
    sections,
  };
}

export const kntuReport102Adapter = {
  id: 'kntu_102',
  universityIds: ['kntu', 'aut'],
  reportForm: KNTU_REPORT_102_FORM,
  supportsLiveFetch: true,
  buildRequestXml: buildReport102RequestXml,
  parse: parseReport102Offerings,
};
