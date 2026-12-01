/**
 * موتور حل قوانین گزارش ۱۰۷ (و کاتالوگ‌های Canonical معادل)
 * - prereq / coreq: منطق Winner-takes-all بر اساس ماکزیمم تاپل [programTier, entryTerm, applyTerm, shiftScore]
 * - equiv / conflict: منطق تجمعی (Additive / Union) روی تمام ردیف‌های سازگار با L4 (با احترام به Override سطح بالاتر)
 * - پشتیبانی از دو ورودی: کاتالوگ کامل (full_catalog) و اسنپ‌شات فشرده QR (resolved_snapshot)
 */

import { extractDigitsCode, normCanonicalText } from './canonicalSchema.js';
import {
  normalizeSignature,
  matchScopeAndTerm,
  comparePriorityTuples,
  compareScopeVersionTuples,
  inferPreferShiftFromProfile,
} from './signatureMatcher.js';

function isExplicitNoneTupleHigher(noneTuples, candidateTuple) {
  for (const nt of noneTuples) {
    if (compareScopeVersionTuples(nt, candidateTuple) > 0) {
      return true;
    }
  }
  return false;
}

/**
 * انتخاب Winner-takes-all برای prereq و coreq
 */
export function selectWinningRules(rawRules = [], studentSig, preferShift = '1') {
  const compatible = [];
  for (const rule of rawRules) {
    const res = matchScopeAndTerm(rule, studentSig, preferShift);
    if (res.compatible) {
      compatible.push({ rule, tuple: res.tuple });
    }
  }
  if (!compatible.length) {
    return { overriddenNone: false, rows: [], winningTuple: null };
  }

  let maxTuple = compatible[0].tuple;
  for (let i = 1; i < compatible.length; i++) {
    if (comparePriorityTuples(compatible[i].tuple, maxTuple) > 0) {
      maxTuple = compatible[i].tuple;
    }
  }

  const winners = compatible.filter((x) => comparePriorityTuples(x.tuple, maxTuple) === 0).map((x) => x.rule);
  if (winners.some((r) => r.isExplicitNone && (!r.targets || r.targets.length === 0))) {
    return { overriddenNone: true, rows: [], winningTuple: maxTuple };
  }

  return { overriddenNone: false, rows: winners, winningTuple: maxTuple };
}

/**
 * تجمیع Additive / Union برای equiv و conflict با فیلتر ناسازگارهای L4
 * قوانین سطح بالاترِ **درس فاقد ...** صرفاً قوانین سطوح پایین‌تر را لغو می‌کنند
 */
export function selectAdditiveCompatibleRules(rawRules = [], studentSig, preferShift = '1') {
  const compatible = [];
  const noneTuples = [];

  for (const rule of rawRules) {
    const res = matchScopeAndTerm(rule, studentSig, preferShift);
    if (!res.compatible) continue;
    if (rule.isExplicitNone && (!rule.targets || rule.targets.length === 0)) {
      noneTuples.push(res.tuple);
    } else {
      compatible.push({ rule, tuple: res.tuple });
    }
  }

  const kept = [];
  for (const item of compatible) {
    if (noneTuples.length && isExplicitNoneTupleHigher(noneTuples, item.tuple)) {
      continue;
    }
    kept.push(item.rule);
  }

  const overriddenAll = kept.length === 0 && noneTuples.length > 0;
  return { overriddenNone: overriddenAll, rows: kept };
}

const MODE_STRICTNESS = {
  STRICT_PASS_NO_WAIVER: 6,
  PASS_REQUIRED: 5,
  PASSED_OR_FAILED_IN_PAST: 4,
  COREQ_ON_FAIL: 3,
  COREQ_ON_PREV_ATTEMPT: 2,
  COREQ: 1,
};

/**
 * تبدیل ردیف‌های برنده پیش‌نیاز به DNF ساده‌شده (OR از ANDها) + قانون جذب (Absorption)
 */
export function buildSimplifiedDnf(winningRows = []) {
  const rawClauses = [];

  for (const row of winningRows) {
    const byCode = new Map();
    for (const t of row?.targets || []) {
      const code = extractDigitsCode(t?.code);
      if (!code) continue;
      const mode = t?.mode || 'PASS_REQUIRED';
      const prev = byCode.get(code);
      if (!prev || (MODE_STRICTNESS[mode] || 0) > (MODE_STRICTNESS[prev.mode] || 0)) {
        byCode.set(code, { code, mode });
      }
    }
    if (byCode.size > 0) {
      const terms = [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code));
      rawClauses.push({ terms });
    }
  }

  // یکتا کردن بندهای عطفی کاملاً مشابه
  const uniqueMap = new Map();
  for (const cl of rawClauses) {
    const sig = cl.terms.map((t) => `${t.code}:${t.mode}`).join('&');
    if (!uniqueMap.has(sig)) uniqueMap.set(sig, cl);
  }
  const unique = [...uniqueMap.values()];

  // قانون جذب: اگر Clause A زیرمجموعه اکید Clause B باشد (با کد و مود یکسان)، B زاید است
  const isSubset = (small, big) => {
    if (small.terms.length > big.terms.length) return false;
    const bigSet = new Set(big.terms.map((t) => `${t.code}:${t.mode}`));
    return small.terms.every((t) => bigSet.has(`${t.code}:${t.mode}`));
  };

  const simplified = [];
  for (let i = 0; i < unique.length; i++) {
    let absorbed = false;
    for (let j = 0; j < unique.length; j++) {
      if (i === j) continue;
      if (unique[j].terms.length < unique[i].terms.length && isSubset(unique[j], unique[i])) {
        absorbed = true;
        break;
      }
    }
    if (!absorbed) simplified.push(unique[i]);
  }

  return simplified;
}

/**
 * قالب‌بندی خوانای عبارت DNF برای UI (با فاکتورگیری عبارت مشترک در صورت وجود)
 */
export function formatDnfExpression(dnf = [], nameResolver = (code) => code) {
  if (!dnf.length) return '';

  const formatTerm = (t) => {
    const base = nameResolver(t.code) || t.code;
    if (t.mode === 'COREQ') return `${base} (هم‌نیاز)`;
    if (t.mode === 'COREQ_ON_FAIL') return `${base} (هم‌نیاز با سابقه ردی)`;
    if (t.mode === 'COREQ_ON_PREV_ATTEMPT') return `${base} (هم‌نیاز با سابقه اخذ)`;
    if (t.mode === 'PASSED_OR_FAILED_IN_PAST') return `${base} (اخذ یا قبولی قبلی)`;
    return base;
  };

  if (dnf.length === 1) {
    return dnf[0].terms.map(formatTerm).join(' و ');
  }

  // یافتن اتم‌های مشترک بین تمام شاخه‌های OR جهت فاکتورگیری تمیز
  const keyOf = (t) => `${t.code}:${t.mode}`;
  const firstKeys = new Map(dnf[0].terms.map((t) => [keyOf(t), t]));
  const commonKeys = [];
  for (const [k, termObj] of firstKeys.entries()) {
    const inAll = dnf.every((cl) => cl.terms.some((t) => keyOf(t) === k));
    if (inAll) commonKeys.push({ k, termObj });
  }

  const commonKeySet = new Set(commonKeys.map((c) => c.k));
  const commonStr = commonKeys.map((c) => formatTerm(c.termObj)).join(' و ');
  const branchStrings = dnf
    .map((cl) => {
      const rem = cl.terms.filter((t) => !commonKeySet.has(keyOf(t)));
      if (!rem.length) return '';
      const txt = rem.map(formatTerm).join(' و ');
      return rem.length > 1 ? `(${txt})` : txt;
    })
    .filter(Boolean);

  if (commonStr && branchStrings.length) {
    return `${commonStr} و (${branchStrings.join(' یا ')})`;
  }
  return dnf
    .map((cl) => {
      const txt = cl.terms.map(formatTerm).join(' و ');
      return cl.terms.length > 1 ? `(${txt})` : txt;
    })
    .join(' یا ');
}

function expandSnapshotEntry(entry, fallbackCode = '') {
  if (!entry) return null;
  const prereqDnf = (entry.p || []).map((cl) => ({
    terms: (cl || []).map(([code, mode]) => ({
      code: String(code),
      mode: mode || 'PASS_REQUIRED',
    })),
  }));
  const coreqDnf = (entry.k || []).map((cl) => ({
    terms: (cl || []).map(([code, mode]) => ({
      code: String(code),
      mode: mode || 'COREQ',
    })),
  }));
  return {
    code: String(entry.c || fallbackCode || ''),
    name: entry.n || '',
    units: Number(entry.u) || 0,
    courseType: entry.t || '',
    isElectiveCandidate: Boolean(entry.el),
    overriddenNone: Boolean(entry.on),
    strictNoWaiver: Boolean(entry.sn),
    prereqDnf,
    coreqDnf,
    conflicts: (entry.x || []).map(String),
    equivTargets: (entry.e || []).map(String),
  };
}

/**
 * حل یکجا و بدون عارضه جانبی کل کاتالوگ قوانین متناسب با امضای دانشجو
 */
export function resolveCatalogRules(catalog, blueprintSignature, profile = {}) {
  const studentSig = normalizeSignature(blueprintSignature || {});
  const preferShift = inferPreferShiftFromProfile(profile);

  const resolvedMap = new Map();
  const equivPairs = [];
  const conflictPairs = [];

  if (catalog?.mode === 'resolved_snapshot') {
    for (const [code, snapEntry] of Object.entries(catalog.resolvedByCourse || {})) {
      const normCode = extractDigitsCode(code);
      if (!normCode) continue;
      const expanded = expandSnapshotEntry(snapEntry, normCode);
      if (!expanded) continue;
      expanded.code = normCode;
      resolvedMap.set(normCode, expanded);

      for (const eqCode of expanded.equivTargets) {
        equivPairs.push({ courseCode: normCode, targetCode: eqCode, source: 'qr_snapshot' });
      }
      for (const confCode of expanded.conflicts) {
        conflictPairs.push({ a: normCode, b: confCode });
      }
    }
    return { resolvedMap, equivPairs, conflictPairs, studentSig, preferShift };
  }

  if (catalog?.mode === 'full_catalog') {
    for (const [rawCode, courseEntry] of Object.entries(catalog.courses || {})) {
      const code = extractDigitsCode(courseEntry?.code || rawCode);
      if (!code) continue;

      const rules = courseEntry?.rules || [];
      const levelRules = rules.filter((r) => r?.scope?.level && String(r.scope.level) !== '0');
      const levelIncompatible =
        studentSig.level !== '0' &&
        levelRules.length > 0 &&
        levelRules.every((r) => String(r.scope.level) !== studentSig.level);

      const byType = { prereq: [], coreq: [], equiv: [], conflict: [] };
      for (const r of rules) {
        if (byType[r.relType]) byType[r.relType].push(r);
      }

      const prereqWin = selectWinningRules(byType.prereq, studentSig, preferShift);
      const coreqWin = selectWinningRules(byType.coreq, studentSig, preferShift);
      const equivAdd = selectAdditiveCompatibleRules(byType.equiv, studentSig, preferShift);
      const conflictAdd = selectAdditiveCompatibleRules(byType.conflict, studentSig, preferShift);

      const prereqDnf = prereqWin.overriddenNone ? [] : buildSimplifiedDnf(prereqWin.rows);
      const coreqDnf = coreqWin.overriddenNone ? [] : buildSimplifiedDnf(coreqWin.rows);

      const equivTargetsSet = new Set();
      for (const row of equivAdd.rows) {
        for (const t of row.targets || []) {
          const tc = extractDigitsCode(t.code);
          if (tc && tc !== code) {
            equivTargetsSet.add(tc);
            equivPairs.push({ courseCode: code, targetCode: tc, source: 'catalog_equiv' });
          }
        }
      }

      const conflictSet = new Set();
      for (const row of conflictAdd.rows) {
        for (const t of row.targets || []) {
          const tc = extractDigitsCode(t.code);
          if (tc && tc !== code) {
            conflictSet.add(tc);
            conflictPairs.push({ a: code, b: tc });
          }
        }
      }

      resolvedMap.set(code, {
        code,
        name: courseEntry?.name || '',
        units: Number(courseEntry?.units) || 0,
        courseType: courseEntry?.courseType || '',
        isElectiveCandidate: Boolean(
          courseEntry?.isElectiveCandidate || /انتخابی|اختیاری/.test(normCanonicalText(courseEntry?.courseType || '')),
        ),
        levelIncompatible,
        overriddenNone: prereqWin.overriddenNone,
        strictNoWaiver: prereqWin.rows.some((r) => r.strictNoWaiver),
        prereqDnf,
        coreqDnf,
        conflicts: [...conflictSet].sort(),
        equivTargets: [...equivTargetsSet].sort(),
      });
    }
  }

  // تضمین تقارن روابط متضاد بین دو طرف (در سطح حل‌شده برای همین دانشجو)
  for (const { a, b } of conflictPairs) {
    const entryB = resolvedMap.get(b);
    if (entryB && !entryB.conflicts.includes(a)) {
      entryB.conflicts.push(a);
      entryB.conflicts.sort();
    }
  }

  return { resolvedMap, equivPairs, conflictPairs, studentSig, preferShift };
}
