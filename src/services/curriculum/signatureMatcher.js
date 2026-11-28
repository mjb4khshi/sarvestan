/**
 * تطابق سلسله‌مراتبی امضای برنامهٔ آموزشی دانشجو با محدوده و نسخهٔ زمانی قوانین
 * ترتیب اکید امتیازدهی برنده: [programTier, entryTerm, applyTerm, shiftScore]
 */

import { inferPreferShiftFromProfile } from './canonicalSchema.js';

export function normalizeSignature(sig = {}) {
  const programCode = String(sig?.programCode || '000000').replace(/[^\d]/g, '').padStart(6, '0').slice(0, 6);
  return {
    raw: sig?.raw || '',
    level: String(sig?.level || '0').trim() || '0',
    shift: String(sig?.shift || '0').trim() || '0',
    programCode,
    deptCode: String(sig?.deptCode || programCode.slice(0, 3)).padStart(3, '0').slice(0, 3),
    facultyCode: String(sig?.facultyCode || programCode.slice(0, 2)).padStart(2, '0').slice(0, 2),
    entryTerm: Number(sig?.entryTerm) || 0,
    applyTerm: Number(sig?.applyTerm) || 0,
  };
}

/**
 * بررسی سازگاری یک قانون با امضای دانشجو و محاسبهٔ تاپل ۴تایی اولویت
 * @returns {{ compatible: boolean, tuple?: [number, number, number, number], reason?: string }}
 */
export function matchScopeAndTerm(rule, studentSig, preferShift = '1') {
  const scope = rule?.scope || {};
  const rLevel = String(scope.level || '0').trim() || '0';
  const rShift = String(scope.shift || '0').trim() || '0';
  const rProg = String(scope.programCode || '000000').replace(/[^\d]/g, '').padStart(6, '0').slice(0, 6);

  const sLevel = studentSig.level || '0';
  const sShift = studentSig.shift || '0';
  const sProg = studentSig.programCode || '000000';
  const sDept = studentSig.deptCode || '000';
  const sFac = studentSig.facultyCode || '00';

  if (rLevel !== '0' && sLevel !== '0' && rLevel !== sLevel) {
    return { compatible: false, reason: 'level_mismatch' };
  }

  let programTier = 0;
  if (rProg !== '000000' && rProg === sProg) {
    programTier = 4;
  } else if (sDept !== '000' && rProg === `${sDept}000`) {
    programTier = 3;
  } else if (sFac !== '00' && rProg === `${sFac}0000`) {
    programTier = 2;
  } else if (rProg === '000000') {
    programTier = 1;
  } else {
    return { compatible: false, reason: 'program_mismatch' };
  }

  if (sShift !== '0' && rShift !== '0' && rShift !== sShift) {
    return { compatible: false, reason: 'shift_mismatch' };
  }

  const ruleEntryTerm = Number(rule?.entryTerm) || 0;
  const studentEntry = Number(studentSig.entryTerm) || 0;
  if (ruleEntryTerm > 0 && studentEntry > 0 && ruleEntryTerm > studentEntry) {
    return { compatible: false, reason: 'future_entry_term' };
  }

  const ruleApplyTerm = Number(rule?.applyTerm) || ruleEntryTerm || 0;

  let shiftScore = 1;
  if (sShift !== '0') {
    shiftScore = rShift === sShift ? 2 : 1;
  } else {
    // وقتی نوبت دانشجو در L4 مقدار '0' دارد، بین نوبت '0'، نوبت ترجیحی و نوبت مقابل تفکیک قطعی می‌کنیم
    shiftScore = rShift === '0' ? 3 : (rShift === preferShift ? 2 : 1);
  }

  return {
    compatible: true,
    tuple: [programTier, ruleEntryTerm, ruleApplyTerm, shiftScore],
  };
}

/**
 * مقایسهٔ لغت‌شناختی دو تاپل ۴تایی
 * خروجی: >0 اگر a > b، <0 اگر a < b، 0 اگر مساوی
 */
export function comparePriorityTuples(a, b) {
  for (let i = 0; i < 4; i++) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * مقایسهٔ سطح کلی و زمانی (بدون shiftScore) برای تشخیص Override صریح بین سطوح مختلف
 */
export function compareScopeVersionTuples(a, b) {
  for (let i = 0; i < 3; i++) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export { inferPreferShiftFromProfile };
