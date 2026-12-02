/**
 * موتور ارزیابی چارت، وضعیت انتخاب واحد، حالت شبیه‌ساز What-If، اعتبارسنج سبد، DAG و مسیر بحرانی
 * ۱۰۰٪ Pure و بدون وابستگی به بهستان یا React/DOM
 */

import {
  ELIGIBILITY_STATUS,
  REQUIREMENT_MODE,
  extractDigitsCode,
  normCanonicalText,
  resolveFallbackMode,
} from './canonicalSchema.js';
import { resolveCatalogRules, formatDnfExpression } from './ruleResolutionEngine.js';
import { createEquivalenceGraph } from './equivalenceGraph.js';
import { buildCourseHistoryIndex, queryClusterHistory } from './transcriptClassifier.js';

const CONCURRENT_OR_FAIL_MODES = new Set([
  REQUIREMENT_MODE.COREQ,
  REQUIREMENT_MODE.COREQ_ON_FAIL,
  REQUIREMENT_MODE.COREQ_ON_PREV_ATTEMPT,
]);

function dedupeSortedCodes(codes) {
  return [...new Set((codes || []).map(extractDigitsCode).filter(Boolean))].sort();
}

/**
 * ارزیابی وضعیت تک‌درس در برابر سابقه، گراف هم‌ارزی و قوانین DNF
 */
function evaluateSingleCourse({
  course,
  resolvedRule,
  historyByCode,
  equivGraph,
  whatIfMode,
  plannedSet,
  hasCatalogRules,
  nameResolver,
}) {
  const code = course.code;
  const selfCluster = queryClusterHistory(code, historyByCode, equivGraph, {
    assumeEnrolledPassed: whatIfMode,
    plannedSet,
  });

  const conflicts = resolvedRule?.conflicts || [];
  const conflictsWith = [];
  for (const confCode of conflicts) {
    if (equivGraph.areEquivalent(code, confCode)) continue;
    const ch = queryClusterHistory(confCode, historyByCode, equivGraph, {
      assumeEnrolledPassed: whatIfMode,
      plannedSet,
    });
    if (ch.isPassed || ch.isEnrolled || ch.isPlanned) {
      conflictsWith.push({
        code: confCode,
        name: nameResolver(confCode),
        reason: ch.isPassed ? 'passed' : ch.isEnrolled ? 'enrolled' : 'planned',
      });
    }
  }

  const prereqDnf = resolvedRule?.prereqDnf || [];
  const coreqDnf = resolvedRule?.coreqDnf || [];
  const displayExpression = formatDnfExpression(prereqDnf, nameResolver);

  // ۱. قبولی (واقعی یا فرضی در حالت What-If)
  if (selfCluster.isPassed) {
    return {
      status: ELIGIBILITY_STATUS.PASSED,
      assumedPassed: selfCluster.assumedPassedFromEnrolled,
      isPassedViaEquiv: selfCluster.isPassedViaEquiv,
      matchedPassedCode: selfCluster.passedCode,
      bestGrade: selfCluster.bestGrade,
      conflictsWith,
      prereqsMetBeforeConflict: true,
      requiredCoreqs: [],
      requiredFailedPrereqCoreqs: [],
      lockInfo: null,
      displayExpression,
    };
  }

  // ۲. در حال اخذ در ترم جاری (فقط در حالت current)
  if (!whatIfMode && selfCluster.isEnrolled) {
    return {
      status: ELIGIBILITY_STATUS.ENROLLED,
      assumedPassed: false,
      isPassedViaEquiv: false,
      matchedPassedCode: null,
      bestGrade: null,
      conflictsWith,
      prereqsMetBeforeConflict: true,
      requiredCoreqs: [],
      requiredFailedPrereqCoreqs: [],
      lockInfo: null,
      displayExpression,
    };
  }

  // ۳. بررسی هم‌نیازهای صریح (relType === 'coreq')
  const explicitCoreqCodes = [];
  for (const cl of coreqDnf) {
    // شاخه‌های coreq معمولا تک‌ترمی یا ALL؛ اگر شاخه اول هنوز در سابقه/سبد نیست باید همراه این درس اخذ شود
    let clauseAlreadySatisfied = false;
    const neededInBranch = [];
    for (const t of cl.terms || []) {
      const rh = queryClusterHistory(t.code, historyByCode, equivGraph, {
        assumeEnrolledPassed: whatIfMode,
        plannedSet,
      });
      if (rh.isPassed || rh.isEnrolled || rh.isPlanned) {
        continue;
      }
      neededInBranch.push(t.code);
    }
    if (neededInBranch.length === 0) clauseAlreadySatisfied = true;
    if (!clauseAlreadySatisfied && coreqDnf.length === 1) {
      explicitCoreqCodes.push(...neededInBranch);
    } else if (!clauseAlreadySatisfied && neededInBranch.length) {
      // اگر چند شاخه OR برای هم‌نیاز بود، ساده‌ترین شاخه پیشنهاد می‌شود
      explicitCoreqCodes.push(neededInBranch[0]);
    }
  }

  // ۴. ارزیابی تک‌تک شاخه‌های OR در DNF پیش‌نیاز
  const evaluatedBranches = [];
  if (prereqDnf.length === 0) {
    evaluatedBranches.push({
      satisfied: true,
      missing: [],
      neededCoreqs: [...explicitCoreqCodes],
      neededFailedCoreqs: [],
    });
  } else {
    for (const clause of prereqDnf) {
      const missing = [];
      const neededCoreqs = [...explicitCoreqCodes];
      const neededFailedCoreqs = [];

      for (const term of clause.terms) {
        const rh = queryClusterHistory(term.code, historyByCode, equivGraph, {
          assumeEnrolledPassed: whatIfMode,
          plannedSet,
        });
        const reqMode = term.mode || REQUIREMENT_MODE.PASS_REQUIRED;

        if (
          reqMode === REQUIREMENT_MODE.PASS_REQUIRED ||
          reqMode === REQUIREMENT_MODE.STRICT_PASS_NO_WAIVER
        ) {
          if (!rh.isPassed) {
            missing.push({
              code: term.code,
              name: nameResolver(term.code),
              mode: reqMode,
              reason: 'need_pass',
            });
          }
        } else if (reqMode === REQUIREMENT_MODE.PASSED_OR_FAILED_IN_PAST) {
          if (!rh.isPassed && !rh.hasFailedAttempt) {
            missing.push({
              code: term.code,
              name: nameResolver(term.code),
              mode: reqMode,
              reason: 'need_past_attempt_or_pass',
            });
          }
        } else if (reqMode === REQUIREMENT_MODE.COREQ) {
          if (!rh.isPassed && !rh.isEnrolled && !rh.isPlanned) {
            neededCoreqs.push(term.code);
          }
        } else if (
          reqMode === REQUIREMENT_MODE.COREQ_ON_FAIL ||
          reqMode === REQUIREMENT_MODE.COREQ_ON_PREV_ATTEMPT
        ) {
          if (rh.isPassed) {
            continue;
          }
          if (rh.hasFailedAttempt) {
            if (!rh.isEnrolled && !rh.isPlanned) {
              neededFailedCoreqs.push(term.code);
            }
          } else {
            missing.push({
              code: term.code,
              name: nameResolver(term.code),
              mode: reqMode,
              reason: reqMode === REQUIREMENT_MODE.COREQ_ON_FAIL ? 'need_pass_or_prior_fail' : 'need_pass_or_prev_attempt',
            });
          }
        }
      }

      evaluatedBranches.push({
        satisfied: missing.length === 0,
        missing,
        neededCoreqs: dedupeSortedCodes(neededCoreqs),
        neededFailedCoreqs: dedupeSortedCodes(neededFailedCoreqs),
      });
    }
  }

  const unlockableBranches = evaluatedBranches.filter((b) => b.satisfied);
  const prereqsMetBeforeConflict = unlockableBranches.length > 0;

  let chosenBranch = null;
  if (prereqsMetBeforeConflict) {
    // ترجیح شاخه کاملاً آزاد > فقط هم‌نیاز عادی > هم‌نیاز مشروط به مردودی
    unlockableBranches.sort((a, b) => {
      const score = (br) =>
        (br.neededFailedCoreqs.length > 0 ? 100 : 0) +
        (br.neededCoreqs.length > 0 ? 10 : 0) +
        br.neededFailedCoreqs.length +
        br.neededCoreqs.length;
      return score(a) - score(b);
    });
    chosenBranch = unlockableBranches[0];
  }

  // ساخت lockInfo حتی در صورت وجود متضاد یا قفل کامل
  let lockInfo = null;
  if (!prereqsMetBeforeConflict) {
    const sortedMissing = [...evaluatedBranches].sort((a, b) => a.missing.length - b.missing.length);
    lockInfo = {
      fastestPathMissingCount: sortedMissing[0]?.missing.length || 0,
      fastestPath: sortedMissing[0]?.missing || [],
      allBranches: evaluatedBranches,
      rulesUnavailable: !hasCatalogRules,
    };
  }

  // ۵. بررسی متضاد قبل از آزادسازی
  if (conflictsWith.length > 0) {
    return {
      status: ELIGIBILITY_STATUS.CONFLICTED,
      assumedPassed: false,
      isPassedViaEquiv: false,
      matchedPassedCode: null,
      bestGrade: null,
      conflictsWith,
      prereqsMetBeforeConflict,
      requiredCoreqs: chosenBranch?.neededCoreqs || [],
      requiredFailedPrereqCoreqs: chosenBranch?.neededFailedCoreqs || [],
      lockInfo,
      displayExpression,
    };
  }

  // ۶. تعیین وضعیت نهایی باز/هم‌نیاز/قفل
  if (chosenBranch) {
    if (chosenBranch.neededFailedCoreqs.length > 0) {
      return {
        status: ELIGIBILITY_STATUS.AVAILABLE_VIA_FAILED_PREREQ,
        assumedPassed: false,
        isPassedViaEquiv: false,
        matchedPassedCode: null,
        bestGrade: null,
        conflictsWith: [],
        prereqsMetBeforeConflict: true,
        requiredCoreqs: chosenBranch.neededCoreqs,
        requiredFailedPrereqCoreqs: chosenBranch.neededFailedCoreqs,
        lockInfo: null,
        displayExpression,
      };
    }
    if (chosenBranch.neededCoreqs.length > 0) {
      return {
        status: ELIGIBILITY_STATUS.AVAILABLE_WITH_COREQ,
        assumedPassed: false,
        isPassedViaEquiv: false,
        matchedPassedCode: null,
        bestGrade: null,
        conflictsWith: [],
        prereqsMetBeforeConflict: true,
        requiredCoreqs: chosenBranch.neededCoreqs,
        requiredFailedPrereqCoreqs: [],
        lockInfo: null,
        displayExpression,
      };
    }
    return {
      status: ELIGIBILITY_STATUS.AVAILABLE,
      assumedPassed: false,
      isPassedViaEquiv: false,
      matchedPassedCode: null,
      bestGrade: null,
      conflictsWith: [],
      prereqsMetBeforeConflict: true,
      requiredCoreqs: [],
      requiredFailedPrereqCoreqs: [],
      lockInfo: null,
      displayExpression,
    };
  }

  return {
    status: ELIGIBILITY_STATUS.LOCKED,
    assumedPassed: false,
    isPassedViaEquiv: false,
    matchedPassedCode: null,
    bestGrade: null,
    conflictsWith: [],
    prereqsMetBeforeConflict: false,
    requiredCoreqs: [],
    requiredFailedPrereqCoreqs: [],
    lockInfo,
    displayExpression,
  };
}

/**
 * ساخت گراف DAG ضدحلقه و محاسبهٔ لایه و مسیر بحرانی
 * قاعده قطعی: تنها یال‌های prereq عمق لایه را افزایش می‌دهند (coreq هم‌لایه است)
 */
export function buildCurriculumDag(evaluatedCoursesMap, dagNodeCodesSet) {
  const nodeCodes = [...dagNodeCodesSet].sort();
  const nodeSet = new Set(nodeCodes);

  const prereqOut = new Map(); // parent -> Set(child) فقط یال‌های prereq غیرچرخه‌ای
  const prereqInCount = new Map();
  for (const c of nodeCodes) {
    prereqOut.set(c, new Set());
    prereqInCount.set(c, 0);
  }

  const allEdges = [];
  const rawPrereqEdges = [];

  for (const code of nodeCodes) {
    const course = evaluatedCoursesMap.get(code);
    if (!course) continue;

    // یال‌های پیش‌نیاز از DNF (با تفکیک از شرط‌های هم‌نیاز درون DNF)
    const clauseCount = course.prereqDnf?.length || 0;
    const seenEdgeKeys = new Set();
    (course.prereqDnf || []).forEach((clause, clIdx) => {
      for (const term of clause.terms || []) {
        if (!nodeSet.has(term.code) || term.code === code) continue;
        const isCoreqEdge = CONCURRENT_OR_FAIL_MODES.has(term.mode);
        const kind =
          term.mode === REQUIREMENT_MODE.COREQ_ON_FAIL || term.mode === REQUIREMENT_MODE.COREQ_ON_PREV_ATTEMPT
            ? 'coreq_on_fail'
            : isCoreqEdge
            ? 'coreq'
            : 'prereq';

        const key = `${term.code}->${code}:${kind}:${clIdx}`;
        if (seenEdgeKeys.has(key)) continue;
        seenEdgeKeys.add(key);

        if (kind === 'prereq') {
          rawPrereqEdges.push({
            from: term.code,
            to: code,
            kind,
            mode: term.mode,
            orGroupCount: clauseCount,
            clauseIndex: clIdx,
          });
        } else {
          allEdges.push({
            from: term.code,
            to: code,
            kind,
            mode: term.mode,
            orGroupCount: clauseCount,
            clauseIndex: clIdx,
            affectsDagDepth: false,
          });
        }
      }
    });

    // یال‌های هم‌نیاز صریح (relType === 'coreq') — هرگز عمق DAG را افزایش نمی‌دهند
    for (const cl of course.coreqDnf || []) {
      for (const term of cl.terms || []) {
        if (!nodeSet.has(term.code) || term.code === code) continue;
        allEdges.push({
          from: term.code,
          to: code,
          kind: 'coreq',
          mode: term.mode || REQUIREMENT_MODE.COREQ,
          orGroupCount: course.coreqDnf.length,
          affectsDagDepth: false,
        });
      }
    }

    // یال‌های متضاد (برای نمایش/هشدار در انتخاب گره)
    for (const confCode of course.conflicts || []) {
      if (!nodeSet.has(confCode) || confCode === code) continue;
      if (code < confCode) {
        allEdges.push({
          from: code,
          to: confCode,
          kind: 'conflict',
          affectsDagDepth: false,
        });
      }
    }
  }

  // تشخیص چرخه‌های احتمالی داده‌های دانشگاهی با DFS سه‌رنگ (UNVISITED=0, VISITING=1, DONE=2)
  const rawAdj = new Map();
  for (const c of nodeCodes) rawAdj.set(c, []);
  for (const edge of rawPrereqEdges) {
    rawAdj.get(edge.from).push(edge);
  }
  for (const list of rawAdj.values()) {
    list.sort((a, b) => a.to.localeCompare(b.to));
  }

  const color = new Map();
  const cycleSafeEdges = [];
  const backEdgeSet = new Set();

  const dfsCycleCheck = (u) => {
    color.set(u, 1); // VISITING
    for (const e of rawAdj.get(u) || []) {
      const v = e.to;
      const vColor = color.get(v) || 0;
      if (vColor === 1) {
        // یال برگشتی ایجادکنندهٔ چرخه: در گراف DAG برای محاسبه عمق نادیده گرفته می‌شود
        backEdgeSet.add(`${e.from}->${e.to}`);
      } else {
        if (vColor === 0) dfsCycleCheck(v);
      }
    }
    color.set(u, 2); // DONE
  };

  for (const c of nodeCodes) {
    if ((color.get(c) || 0) === 0) dfsCycleCheck(c);
  }

  for (const e of rawPrereqEdges) {
    const isBack = backEdgeSet.has(`${e.from}->${e.to}`);
    allEdges.push({
      ...e,
      affectsDagDepth: !isBack,
      isCycleBackEdge: isBack,
    });
    if (!isBack && !prereqOut.get(e.from).has(e.to)) {
      prereqOut.get(e.from).add(e.to);
      prereqInCount.set(e.to, (prereqInCount.get(e.to) || 0) + 1);
      cycleSafeEdges.push(e);
    }
  }

  // ترتیب توپولوژیک کان (Kahn) و محاسبهٔ طولانی‌ترین لایه پیش‌نیاز
  const queue = [];
  const dagLayer = new Map();
  for (const c of nodeCodes) {
    dagLayer.set(c, 0);
    if ((prereqInCount.get(c) || 0) === 0) queue.push(c);
  }

  const topoOrder = [];
  const remainingIn = new Map(prereqInCount);
  while (queue.length > 0) {
    const u = queue.shift();
    topoOrder.push(u);
    const uLayer = dagLayer.get(u) || 0;
    for (const v of prereqOut.get(u) || []) {
      if (uLayer + 1 > (dagLayer.get(v) || 0)) {
        dagLayer.set(v, uLayer + 1);
      }
      const nextIn = (remainingIn.get(v) || 0) - 1;
      remainingIn.set(v, nextIn);
      if (nextIn === 0) queue.push(v);
    }
  }

  // گروه‌بندی لایه‌های واقعی بدون هیچ سقف مصنوعی
  let maxLayer = 0;
  for (const l of dagLayer.values()) {
    if (l > maxLayer) maxLayer = l;
  }
  const dagLayers = Array.from({ length: maxLayer + 1 }, () => []);
  for (const c of nodeCodes) {
    const l = dagLayer.get(c) || 0;
    dagLayers[l].push(c);
  }

  // محاسبهٔ مسیر بحرانی (Critical Path) روی دروس هنوز پاس‌نشده (یا کل گراف اگر همه پاس باشند)
  const hasUnpassed = nodeCodes.some((c) => evaluatedCoursesMap.get(c)?.status !== ELIGIBILITY_STATUS.PASSED);
  const eligibleForCrit = new Set(
    hasUnpassed
      ? nodeCodes.filter((c) => evaluatedCoursesMap.get(c)?.status !== ELIGIBILITY_STATUS.PASSED)
      : nodeCodes,
  );

  const chainLen = new Map();
  const nextCrit = new Map();
  for (let i = topoOrder.length - 1; i >= 0; i--) {
    const u = topoOrder[i];
    if (!eligibleForCrit.has(u)) {
      chainLen.set(u, 0);
      continue;
    }
    let bestNext = null;
    let bestLen = 0;
    for (const v of [...(prereqOut.get(u) || [])].sort()) {
      if (!eligibleForCrit.has(v)) continue;
      const lenV = chainLen.get(v) || 0;
      if (lenV > bestLen) {
        bestLen = lenV;
        bestNext = v;
      }
    }
    chainLen.set(u, 1 + bestLen);
    if (bestNext) nextCrit.set(u, bestNext);
  }

  let critStart = null;
  let maxChain = 0;
  for (const u of nodeCodes) {
    const len = chainLen.get(u) || 0;
    if (len > maxChain) {
      maxChain = len;
      critStart = u;
    }
  }

  const criticalPathCodes = [];
  let cursor = critStart;
  while (cursor && eligibleForCrit.has(cursor) && !criticalPathCodes.includes(cursor)) {
    criticalPathCodes.push(cursor);
    cursor = nextCrit.get(cursor) || null;
  }

  const critSet = new Set(criticalPathCodes);
  const nodes = nodeCodes.map((c) => {
    const course = evaluatedCoursesMap.get(c);
    const layer = dagLayer.get(c) || 0;
    course.dagLayer = layer;
    course.isOnCriticalPath = critSet.has(c);
    return {
      code: c,
      name: course.name,
      units: course.units,
      status: course.status,
      dagLayer: layer,
      isOnCriticalPath: course.isOnCriticalPath,
      inChart: course.inChart,
    };
  });

  return {
    nodes,
    edges: allEdges,
    dagLayers,
    criticalPathCodes,
  };
}

function normalizeCustomOrDigitCode(raw) {
  const s = String(raw || '').trim();
  if (/^MANUAL_[A-Za-z0-9_-]+$/i.test(s)) return s.toUpperCase();
  return extractDigitsCode(s);
}

function buildEffectiveHistoryWithOverrides(officialHistoryByCode, statusOverrides = {}, customCourses = []) {
  const hasStatusOverrides = statusOverrides && Object.keys(statusOverrides).length > 0;
  const hasCustomStatuses = customCourses.some((cc) => cc && (cc.status === 'passed' || cc.status === 'enrolled'));
  if (!hasStatusOverrides && !hasCustomStatuses) {
    return { effectiveHistoryByCode: officialHistoryByCode, overrideKeySet: new Set() };
  }

  const cloned = new Map();
  for (const [k, v] of officialHistoryByCode.entries()) {
    cloned.set(k, { ...v, attempts: [...(v.attempts || [])] });
  }
  const overrideKeySet = new Set();

  const applyOne = (rawCode, targetStatus, name = '', units = 0) => {
    const code = normalizeCustomOrDigitCode(rawCode);
    if (!code || (targetStatus !== 'passed' && targetStatus !== 'enrolled')) return;
    overrideKeySet.add(code);
    const existing = cloned.get(code) || {
      code,
      name: name || code,
      units: Number(units) || 0,
      isPassed: false,
      bestGrade: null,
      isEnrolled: false,
      isPending: false,
      hasFailedAttempt: false,
      failedTerms: [],
      passedTerms: [],
      attempts: [],
    };
    cloned.set(code, {
      ...existing,
      isPassed: targetStatus === 'passed',
      isEnrolled: targetStatus === 'enrolled',
    });
  };

  for (const cc of customCourses) {
    if (!cc || (cc.status !== 'passed' && cc.status !== 'enrolled')) continue;
    applyOne(cc._normCode, cc.status, cc.name, cc.units);
  }
  for (const [rawCode, st] of Object.entries(statusOverrides || {})) {
    applyOne(rawCode, st);
  }

  return { effectiveHistoryByCode: cloned, overrideKeySet };
}

function extractPrimaryElectivePrefixes(blueprint, studentSig) {
  const faculty = studentSig?.facultyCode || '00';
  const dept = studentSig?.deptCode || '000';
  const deptPrefixes = new Set();
  const facultyPrefixes = new Set();

  for (const cat of blueprint?.categories || []) {
    if (cat?.isOutside) continue;
    for (const c of cat?.courses || []) {
      const code = extractDigitsCode(c?.code);
      if (code.length < 4) continue;
      if (dept !== '000' && code.startsWith(dept)) {
        deptPrefixes.add(code.slice(0, 4));
      } else if (faculty !== '00' && code.startsWith(faculty)) {
        facultyPrefixes.add(code.slice(0, 4));
      }
    }
  }
  return deptPrefixes.size > 0 ? deptPrefixes : facultyPrefixes;
}

/**
 * نقطهٔ ورود اصلی موتور خالص چارت و انتخاب واحد
 */
export function evaluateCurriculum({
  blueprint,
  catalog,
  history,
  profile = {},
  manualEquivalences = [],
  curriculumOverrides = null,
  options = {},
} = {}) {
  const whatIfMode = options?.mode === 'whatIfNextTerm';
  const plannedSet = new Set((options?.plannedCodes || []).map(normalizeCustomOrDigitCode).filter(Boolean));
  const fallbackMode = resolveFallbackMode({ blueprint, catalog });
  const hasCatalogRules = catalog?.mode === 'full_catalog' || catalog?.mode === 'resolved_snapshot';

  const statusOverrides = curriculumOverrides?.statusOverrides && typeof curriculumOverrides.statusOverrides === 'object'
    ? curriculumOverrides.statusOverrides
    : {};
  const pinnedElectiveSet = new Set(
    (Array.isArray(curriculumOverrides?.pinnedElectiveCodes) ? curriculumOverrides.pinnedElectiveCodes : [])
      .map(normalizeCustomOrDigitCode)
      .filter(Boolean),
  );
  const rawCustomCourses = Array.isArray(curriculumOverrides?.customCourses) ? curriculumOverrides.customCourses : [];
  const normalizedCustomCourses = rawCustomCourses
    .filter((cc) => cc && (cc.name || cc.code))
    .map((cc, idx) => ({
      ...cc,
      _normCode: normalizeCustomOrDigitCode(cc.code) || `MANUAL_${idx + 1}`,
      name: cc.name || cc.code || `درس دستی ${idx + 1}`,
      units: Number(cc.units) || 0,
      prereqCodes: (Array.isArray(cc.prereqCodes) ? cc.prereqCodes : []).map(normalizeCustomOrDigitCode).filter(Boolean),
    }));

  let effectiveCategories = blueprint?.categories || [];
  if (normalizedCustomCourses.length > 0) {
    effectiveCategories = (effectiveCategories.length ? effectiveCategories : [{
      id: 'cat-manual-default',
      name: 'دروس اضافه شده دستی',
      minCourses: 0, maxCourses: 0, passedCourses: 0,
      minUnits: 0, maxUnits: 0, passedUnits: 0,
      isOutside: false, isElectivePoolOnly: false,
      courses: [],
    }]).map((cat) => ({ ...cat, courses: [...(cat.courses || [])] }));

    for (const cc of normalizedCustomCourses) {
      const targetCat =
        effectiveCategories.find((cat) => cat.name === cc.categoryName) ||
        effectiveCategories.find((cat) => !cat.isOutside) ||
        effectiveCategories[0];
      if (!targetCat.courses.some((existing) => normalizeCustomOrDigitCode(existing.code) === cc._normCode)) {
        targetCat.courses.push({
          code: cc._normCode,
          name: cc.name,
          units: cc.units,
          passedInBlueprint: false,
          statusText: 'دستی',
          isCustomManualCourse: true,
        });
      }
    }
  }

  // ۱. حل قوانین کاتالوگ بر اساس امضای L4 دانشجو
  const {
    resolvedMap,
    equivPairs,
    studentSig,
    preferShift,
  } = resolveCatalogRules(catalog, blueprint?.signature, profile);

  for (const cc of normalizedCustomCourses) {
    if (!resolvedMap.has(cc._normCode)) {
      resolvedMap.set(cc._normCode, {
        code: cc._normCode,
        name: cc.name,
        units: cc.units,
        courseType: cc.categoryName || 'دستی',
        isElectiveCandidate: false,
        overriddenNone: false,
        strictNoWaiver: false,
        prereqDnf: cc.prereqCodes.length
          ? [{ terms: cc.prereqCodes.map((pc) => ({ code: pc, mode: REQUIREMENT_MODE.PASS_REQUIRED })) }]
          : [],
        coreqDnf: [],
        conflicts: [],
        equivTargets: [],
      });
    }
  }

  // ۲. ایندکس عنوان-کد برای کمک به تطبیق معادل‌هایی که فقط نام دارند
  const codeTitleIndex = new Map();
  for (const cat of effectiveCategories) {
    for (const c of cat?.courses || []) {
      const code = normalizeCustomOrDigitCode(c.code);
      if (code && c.name) codeTitleIndex.set(code, c.name);
    }
  }
  for (const [code, r] of resolvedMap.entries()) {
    if (r?.name && !codeTitleIndex.has(code)) codeTitleIndex.set(code, r.name);
  }
  for (const att of history?.attempts || []) {
    const code = extractDigitsCode(att?.code);
    if (code && att?.name && !codeTitleIndex.has(code)) codeTitleIndex.set(code, att.name);
  }
  if (catalog?.extraNames && typeof catalog.extraNames === 'object') {
    for (const [codeRaw, name] of Object.entries(catalog.extraNames)) {
      const code = extractDigitsCode(codeRaw);
      if (code && name && !codeTitleIndex.has(code)) codeTitleIndex.set(code, name);
    }
  }

  // ۳. ساخت گراف هم‌ارزی بدون میوتیشن سراسری
  const equivGraph = createEquivalenceGraph({
    officialEquivalences: blueprint?.officialEquivalences || [],
    catalogEquivPairs: equivPairs,
    manualEquivalences,
    codeTitleIndex,
  });

  // ۴. ساخت ایندکس سوابق رسمی و لایه غیرمخرب Override دستی
  const officialHistoryByCode = buildCourseHistoryIndex(history, blueprint, codeTitleIndex);
  const {
    effectiveHistoryByCode,
    overrideKeySet,
  } = buildEffectiveHistoryWithOverrides(officialHistoryByCode, statusOverrides, normalizedCustomCourses);

  const nameResolver = (code) => {
    const norm = normalizeCustomOrDigitCode(code);
    return codeTitleIndex.get(norm) || resolvedMap.get(norm)?.name || officialHistoryByCode.get(norm)?.name || norm;
  };

  // ۵. جمع‌آوری یونیون تمام دروس شناخته‌شده (سرفصل ۲۸۴ + کاتالوگ + سوابق + دروس دستی)
  const courseRegistry = new Map();
  const ensureCourseMeta = (raw) => {
    const code = normalizeCustomOrDigitCode(raw?.code);
    if (!code) return null;
    if (!courseRegistry.has(code)) {
      courseRegistry.set(code, {
        code,
        name: raw?.name || nameResolver(code),
        units: Number(raw?.units) || 0,
        categoryTitles: [],
        inChart: Boolean(raw?.inChart),
        isOutside: Boolean(raw?.isOutside),
        isElectiveCandidate: Boolean(raw?.isElectiveCandidate),
        isCustomManualCourse: Boolean(raw?.isCustomManualCourse),
        courseType: raw?.courseType || '',
      });
    } else {
      const cur = courseRegistry.get(code);
      if (raw?.inChart) cur.inChart = true;
      if (raw?.isOutside) cur.isOutside = true;
      if (raw?.isElectiveCandidate) cur.isElectiveCandidate = true;
      if (raw?.isCustomManualCourse) cur.isCustomManualCourse = true;
      if (!cur.name && raw?.name) cur.name = raw.name;
      if (!cur.units && raw?.units) cur.units = Number(raw.units) || 0;
      if (!cur.courseType && raw?.courseType) cur.courseType = raw.courseType;
    }
    const entry = courseRegistry.get(code);
    if (raw?.categoryTitle && !entry.categoryTitles.includes(raw.categoryTitle)) {
      entry.categoryTitles.push(raw.categoryTitle);
    }
    return entry;
  };

  const blueprintOutsideSet = new Set();
  for (const cat of effectiveCategories) {
    for (const c of cat?.courses || []) {
      const normC = normalizeCustomOrDigitCode(c.code);
      if (cat.isOutside && normC) blueprintOutsideSet.add(normC);
      ensureCourseMeta({
        code: c.code,
        name: c.name,
        units: c.units,
        categoryTitle: cat.name,
        inChart: !cat.isOutside,
        isOutside: Boolean(cat.isOutside),
        isCustomManualCourse: Boolean(c.isCustomManualCourse),
      });
    }
  }

  for (const [code, r] of resolvedMap.entries()) {
    ensureCourseMeta({
      code,
      name: r.name,
      units: r.units,
      inChart: false,
      isElectiveCandidate: r.isElectiveCandidate,
      courseType: r.courseType,
    });
  }

  for (const elSummary of catalog?.electiveSummaries || []) {
    ensureCourseMeta({
      code: elSummary.code,
      name: elSummary.name,
      units: elSummary.units,
      isElectiveCandidate: true,
      courseType: elSummary.courseType || 'تخصصی انتخابی',
    });
  }

  for (const [code, h] of officialHistoryByCode.entries()) {
    const existing = courseRegistry.get(code);
    const matchesChartViaEquiv = [...courseRegistry.values()].some(
      (cr) => cr.inChart && equivGraph.areEquivalent(cr.code, code),
    );
    ensureCourseMeta({
      code,
      name: h.name,
      units: h.units,
      inChart: existing?.inChart || false,
      isOutside: !existing?.inChart && !matchesChartViaEquiv && !existing?.isElectiveCandidate,
    });
  }

  // ۶. ارزیابی تک‌تک دروس با تفکیک وضعیت مؤثر (شامل تیک دستی) از وضعیت رسمی
  const coursesByCodeObj = {};
  const evaluatedMap = new Map();
  const eligibilityBuckets = {
    passed: [],
    enrolled: [],
    available: [],
    availableWithCoreq: [],
    availableViaFailedPrereq: [],
    conflicted: [],
    locked: [],
  };

  const hasAnyOverride = overrideKeySet.size > 0;

  for (const [code, meta] of courseRegistry.entries()) {
    const resolvedRule = resolvedMap.get(code) || null;
    const evalRes = evaluateSingleCourse({
      course: meta,
      resolvedRule,
      historyByCode: effectiveHistoryByCode,
      equivGraph,
      whatIfMode,
      plannedSet,
      hasCatalogRules,
      nameResolver,
    });

    const clusterHasManualOverride =
      hasAnyOverride && equivGraph.getEquivalentCodes(code).some((eq) => overrideKeySet.has(eq));
    const isManualOverride = Boolean(meta.isCustomManualCourse || clusterHasManualOverride);

    let officialStatus = evalRes.status;
    if (clusterHasManualOverride) {
      officialStatus = evaluateSingleCourse({
        course: meta,
        resolvedRule,
        historyByCode: officialHistoryByCode,
        equivGraph,
        whatIfMode,
        plannedSet,
        hasCatalogRules,
        nameResolver,
      }).status;
    }

    const hist = officialHistoryByCode.get(code) || null;
    const isPinnedElective = Boolean(meta.isElectiveCandidate && pinnedElectiveSet.has(code));
    const fullCourse = {
      ...meta,
      ...evalRes,
      officialStatus,
      isManualOverride,
      isPinnedElective,
      prereqDnf: resolvedRule?.prereqDnf || [],
      coreqDnf: resolvedRule?.coreqDnf || [],
      conflicts: resolvedRule?.conflicts || [],
      equivalents: equivGraph.getEquivalentCodes(code).filter((c) => c !== code),
      overriddenNone: Boolean(resolvedRule?.overriddenNone),
      strictNoWaiver: Boolean(resolvedRule?.strictNoWaiver),
      levelIncompatible: Boolean(resolvedRule?.levelIncompatible),
      historySummary: hist,
      dagLayer: 0,
      isOnCriticalPath: false,
    };

    evaluatedMap.set(code, fullCourse);
    coursesByCodeObj[code] = fullCourse;

    if (fullCourse.inChart) {
      switch (fullCourse.status) {
        case ELIGIBILITY_STATUS.PASSED:
          eligibilityBuckets.passed.push(fullCourse);
          break;
        case ELIGIBILITY_STATUS.ENROLLED:
          eligibilityBuckets.enrolled.push(fullCourse);
          break;
        case ELIGIBILITY_STATUS.AVAILABLE:
          eligibilityBuckets.available.push(fullCourse);
          break;
        case ELIGIBILITY_STATUS.AVAILABLE_WITH_COREQ:
          eligibilityBuckets.availableWithCoreq.push(fullCourse);
          break;
        case ELIGIBILITY_STATUS.AVAILABLE_VIA_FAILED_PREREQ:
          eligibilityBuckets.availableViaFailedPrereq.push(fullCourse);
          break;
        case ELIGIBILITY_STATUS.CONFLICTED:
          eligibilityBuckets.conflicted.push(fullCourse);
          break;
        default:
          eligibilityBuckets.locked.push(fullCourse);
      }
    }
  }

  // ۷. ساخت دسته‌های سرفصل با آمار دقیق واحد/درس (مصرف‌انحصاری برای جلوگیری از شمارش تکراری معادل‌ها)
  const consumedTranscriptCodes = new Set();
  const consumedChartTranscriptCodes = new Set();
  const pinnedElectives = [...evaluatedMap.values()]
    .filter((c) => c.isPinnedElective)
    .sort((a, b) => a.code.localeCompare(b.code));
  const totalPinnedUnits = pinnedElectives.reduce((sum, c) => sum + (c.units || 0), 0);

  const studentFaculty = studentSig.facultyCode;
  const categories = effectiveCategories.map((cat) => {
    let calcPassedCourses = 0;
    let calcPassedUnits = 0;
    let calcEnrolledCourses = 0;
    let calcEnrolledUnits = 0;
    let calcAssumedPassedUnits = 0;

    const evaluatedCourses = (cat.courses || []).map((c) => {
      const code = normalizeCustomOrDigitCode(c.code);
      const ev = evaluatedMap.get(code);
      if (ev && ev.status === ELIGIBILITY_STATUS.PASSED) {
        const creditKey = ev.matchedPassedCode || code;
        if (!cat.isOutside && !consumedTranscriptCodes.has(creditKey)) {
          consumedTranscriptCodes.add(creditKey);
          consumedChartTranscriptCodes.add(creditKey);
          calcPassedCourses++;
          calcPassedUnits += ev.units || 0;
          if (ev.assumedPassed) calcAssumedPassedUnits += ev.units || 0;
        }
      } else if (ev && ev.status === ELIGIBILITY_STATUS.ENROLLED) {
        const creditKey = effectiveHistoryByCode.has(code)
          ? code
          : ev.equivalents.find((e) => effectiveHistoryByCode.get(e)?.isEnrolled) || code;
        if (!cat.isOutside && !consumedTranscriptCodes.has(creditKey)) {
          consumedTranscriptCodes.add(creditKey);
          consumedChartTranscriptCodes.add(creditKey);
          calcEnrolledCourses++;
          calcEnrolledUnits += ev.units || 0;
        }
      }
      return ev || { ...c, code };
    });

    const attachCourseToCategory = (ev, { byCatalogType = false, byCategoryOverride = false } = {}) => {
      const creditKey =
        ev.status === ELIGIBILITY_STATUS.PASSED
          ? (ev.matchedPassedCode || ev.code)
          : (effectiveHistoryByCode.has(ev.code)
              ? ev.code
              : ev.equivalents.find((e) => effectiveHistoryByCode.get(e)?.isEnrolled) || ev.code);
      if (consumedTranscriptCodes.has(creditKey)) return false;
      consumedTranscriptCodes.add(creditKey);
      if (!cat.isOutside) consumedChartTranscriptCodes.add(creditKey);
      ev.inChart = true;
      ev.isOutside = false;
      if (byCatalogType) ev.matchedByCatalogType = true;
      if (byCategoryOverride) ev.matchedCategoryOverride = true;
      evaluatedCourses.push(ev);
      if (ev.status === ELIGIBILITY_STATUS.PASSED) {
        calcPassedCourses++;
        calcPassedUnits += ev.units || 0;
        if (ev.assumedPassed) calcAssumedPassedUnits += ev.units || 0;
        if (!eligibilityBuckets.passed.some((x) => x.code === ev.code)) {
          eligibilityBuckets.passed.push(ev);
        }
      } else {
        calcEnrolledCourses++;
        calcEnrolledUnits += ev.units || 0;
        if (!eligibilityBuckets.enrolled.some((x) => x.code === ev.code)) {
          eligibilityBuckets.enrolled.push(ev);
        }
      }
      return true;
    };

    // اتصال دروس اختیاری پاس‌شده یا در حال اخذ دانشکده دانشجو به سرفصل خالی اختیاری
    if (cat.isElectivePoolOnly) {
      const takenElectives = [...evaluatedMap.values()]
        .filter((ev) => {
          if (ev.inChart || !ev.isElectiveCandidate) return false;
          if (ev.status !== ELIGIBILITY_STATUS.PASSED && ev.status !== ELIGIBILITY_STATUS.ENROLLED) return false;
          if (studentFaculty && studentFaculty !== '00' && ev.code.slice(0, 2) !== studentFaculty) return false;
          return true;
        })
        .sort((a, b) => a.code.localeCompare(b.code));

      for (const ev of takenElectives) {
        attachCourseToCategory(ev);
      }
    }

    // انتقال دستی درس به سرفصل دلخواه کاربر (categoryOverrides)
    const catOverrides =
      curriculumOverrides?.categoryOverrides && typeof curriculumOverrides.categoryOverrides === 'object'
        ? curriculumOverrides.categoryOverrides
        : {};
    if (!cat.isOutside && Object.keys(catOverrides).length > 0) {
      const manualMoved = [...evaluatedMap.values()]
        .filter((ev) => {
          if (ev.inChart || blueprintOutsideSet.has(ev.code)) return false;
          if (ev.status !== ELIGIBILITY_STATUS.PASSED && ev.status !== ELIGIBILITY_STATUS.ENROLLED) return false;
          return catOverrides[ev.code] === cat.name;
        })
        .sort((a, b) => a.code.localeCompare(b.code));
      for (const ev of manualMoved) {
        attachCourseToCategory(ev, { byCategoryOverride: true });
      }
    }

    // تطبیق پویا برای دروس جاافتاده از ردیف‌های ۲۸۴ وقتی مجموع ردیف‌های ثابت سرفصل < minUnits باشد
    const fixedRowsUnits = (cat.courses || []).reduce((s, c) => s + (Number(c.units) || 0), 0);
    const catMinUnits = Number(cat.minUnits) || 0;
    const normType = (s) => String(s || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').trim();
    const normCatName = normType(cat.name);
    if (!cat.isOutside && !cat.isElectivePoolOnly && catMinUnits > fixedRowsUnits && normCatName) {
      let dynamicAddedUnits = 0;
      const missingBudget = catMinUnits - fixedRowsUnits;
      const candidates = [...evaluatedMap.values()]
        .filter((ev) => {
          if (ev.inChart || blueprintOutsideSet.has(ev.code) || catOverrides[ev.code]) return false;
          if (ev.status !== ELIGIBILITY_STATUS.PASSED && ev.status !== ELIGIBILITY_STATUS.ENROLLED) return false;
          const inDirectStudentRecord =
            effectiveHistoryByCode.has(ev.code) ||
            overrideKeySet.has(ev.code) ||
            ev.isCustomManualCourse;
          if (!inDirectStudentRecord) return false;
          const evType = normType(ev.courseType);
          if (!evType || !normCatName.includes(evType)) return false;
          const isGeneral = evType.includes('عمومی');
          if (!isGeneral && studentFaculty && studentFaculty !== '00' && ev.code.slice(0, 2) !== studentFaculty) {
            return false;
          }
          return true;
        })
        .sort((a, b) => a.code.localeCompare(b.code));

      for (const ev of candidates) {
        if (dynamicAddedUnits >= missingBudget) break;
        if (attachCourseToCategory(ev, { byCatalogType: true })) {
          dynamicAddedUnits += ev.units || 0;
        }
      }
    }

    const minUnits = Number(cat.minUnits) || 0;
    const maxUnits = Number(cat.maxUnits) || minUnits;
    const targetMaxUnits = maxUnits || minUnits;

    const effectivePassedUnits =
      cat.isElectivePoolOnly && (cat.passedUnits || 0) > calcPassedUnits ? Number(cat.passedUnits) : calcPassedUnits;
    const effectivePassedCourses =
      cat.isElectivePoolOnly && (cat.passedCourses || 0) > calcPassedCourses
        ? Number(cat.passedCourses)
        : calcPassedCourses;

    const totalListedUnits = evaluatedCourses.reduce((sum, c) => sum + (c.units || 0), 0);
    const isCompleted =
      !cat.isOutside && minUnits > 0 && (effectivePassedUnits + calcEnrolledUnits) >= targetMaxUnits;
    const isLargeElective =
      !cat.isOutside &&
      minUnits > 0 &&
      (/اختیاری|انتخابی/.test(normCanonicalText(cat.name)) ||
        (evaluatedCourses.length > 15 && totalListedUnits >= 2 * targetMaxUnits));

    return {
      ...cat,
      courses: evaluatedCourses,
      passedCourses: effectivePassedCourses,
      passedUnits: effectivePassedUnits,
      _calcPassedUnits: calcPassedUnits,
      _headerExtraPassedUnits: Math.max(0, effectivePassedUnits - calcPassedUnits),
      enrolledCourses: calcEnrolledCourses,
      enrolledUnits: calcEnrolledUnits,
      assumedPassedUnits: calcAssumedPassedUnits,
      pinnedUnits: cat.isElectivePoolOnly ? totalPinnedUnits : 0,
      isCompleted,
      isLargeElective,
      remainingMinUnits: Math.max(0, minUnits - effectivePassedUnits),
      remainingMaxUnits: Math.max(0, maxUnits - effectivePassedUnits),
    };
  });

  // ۷ب. پالایش انتخاب واحد: حذف دروس برنداشتهٔ سرفصل‌های تکمیل‌شده و انتقال دروس اختیاری پرجمعیت به استخر اختیاری
  const uncompletedRequiredCodes = new Set();
  const completedCategoryCodes = new Set();
  const largeElectiveCategoryCodes = new Set();
  for (const cat of categories) {
    if (cat.isOutside) continue;
    for (const c of cat.courses || []) {
      if (!cat.isCompleted && !cat.isLargeElective) uncompletedRequiredCodes.add(c.code);
      if (cat.isCompleted) completedCategoryCodes.add(c.code);
      if (cat.isLargeElective) largeElectiveCategoryCodes.add(c.code);
    }
  }
  const completedOnlyCodes = new Set(
    [...completedCategoryCodes].filter((code) => !uncompletedRequiredCodes.has(code)),
  );
  const largeElectiveOnlyCodes = new Set(
    [...largeElectiveCategoryCodes].filter((code) => !uncompletedRequiredCodes.has(code)),
  );

  const shouldExcludeFromEnrollmentBucket = (c) => {
    if (!c) return false;
    if (c.isPinnedElective || plannedSet.has(c.code)) return false;
    return completedOnlyCodes.has(c.code) || largeElectiveOnlyCodes.has(c.code);
  };
  eligibilityBuckets.available = eligibilityBuckets.available.filter((c) => !shouldExcludeFromEnrollmentBucket(c));
  eligibilityBuckets.availableWithCoreq = eligibilityBuckets.availableWithCoreq.filter(
    (c) => !shouldExcludeFromEnrollmentBucket(c),
  );
  eligibilityBuckets.availableViaFailedPrereq = eligibilityBuckets.availableViaFailedPrereq.filter(
    (c) => !shouldExcludeFromEnrollmentBucket(c),
  );

  // ۸. استخر دروس تخصصی انتخابی هم‌مقطع و هم‌گروه دانشجو (با جداسازی سایر گروه‌ها/مقاطع دانشکده)
  const primaryElectivePrefixes = extractPrimaryElectivePrefixes(blueprint, studentSig);
  const facultyElectives = [...evaluatedMap.values()]
    .filter((c) => {
      if (!c.isElectiveCandidate) return false;
      if (c.inChart) return false;
      if (c.status === ELIGIBILITY_STATUS.PASSED) return false;
      if (c.levelIncompatible && !c.isPinnedElective) return false;
      if (studentFaculty && studentFaculty !== '00' && c.code.slice(0, 2) !== studentFaculty) return false;
      return true;
    })
    .sort((a, b) => a.code.localeCompare(b.code));

  const electivePool = [];
  const secondaryElectivePool = [];
  const seenElectiveCodes = new Set();
  for (const c of facultyElectives) {
    seenElectiveCodes.add(c.code);
    const isPrimary =
      c.isPinnedElective ||
      primaryElectivePrefixes.size === 0 ||
      primaryElectivePrefixes.has(c.code.slice(0, 4));
    if (isPrimary) electivePool.push(c);
    else secondaryElectivePool.push(c);
  }
  for (const cat of categories) {
    if (!cat.isLargeElective || cat.isCompleted) continue;
    for (const c of cat.courses || []) {
      if (seenElectiveCodes.has(c.code)) continue;
      if (c.status === ELIGIBILITY_STATUS.PASSED || c.status === ELIGIBILITY_STATUS.ENROLLED) continue;
      seenElectiveCodes.add(c.code);
      const fullEv = evaluatedMap.get(c.code) || c;
      electivePool.push(fullEv);
    }
  }

  // ۹. دروس واقعی خارج از برنامه (فقط سوابق مستقیم دانشجو/دستی/۲۸۴، هرگز معادل‌های برنداشته کاتالوگ ۱۰۷)
  const outsideProgramCourses = [...evaluatedMap.values()]
    .filter((c) => {
      if (c.inChart) return false;
      if (c.status !== ELIGIBILITY_STATUS.PASSED && c.status !== ELIGIBILITY_STATUS.ENROLLED) return false;
      const inDirectStudentRecord =
        effectiveHistoryByCode.has(c.code) ||
        blueprintOutsideSet.has(c.code) ||
        overrideKeySet.has(c.code) ||
        c.isCustomManualCourse;
      if (!inDirectStudentRecord) return false;
      const clusterKeys = equivGraph.getEquivalentCodes(c.code);
      if (clusterKeys.some((k) => consumedChartTranscriptCodes.has(k))) return false;
      return true;
    })
    .sort((a, b) => a.code.localeCompare(b.code));

  // ۱۰. آمار کل واحدها (تفکیک دقیق واحدهای درون‌برنامه و خارج از برنامه بدون شمارش مضاعف)
  let calcChartPassedUnits = 0;
  let headerExtraPassedUnits = 0;
  let inProgramEnrolledUnits = 0;
  let assumedInProgramUnits = 0;
  for (const cat of categories) {
    if (cat.isOutside) continue;
    calcChartPassedUnits += cat._calcPassedUnits || 0;
    headerExtraPassedUnits += cat._headerExtraPassedUnits || 0;
    inProgramEnrolledUnits += cat.enrolledUnits || 0;
    assumedInProgramUnits += cat.assumedPassedUnits || 0;
  }

  let outsidePassedUnits = 0;
  let outsideEnrolledUnits = 0;
  let assumedOutsideUnits = 0;
  for (const c of outsideProgramCourses) {
    const clusterKeys = equivGraph.getEquivalentCodes(c.code);
    const alreadyCounted = clusterKeys.some((k) => consumedTranscriptCodes.has(k));
    if (alreadyCounted) continue;
    const creditKey =
      c.status === ELIGIBILITY_STATUS.PASSED
        ? (c.matchedPassedCode || c.code)
        : (effectiveHistoryByCode.has(c.code)
            ? c.code
            : c.equivalents.find((e) => effectiveHistoryByCode.get(e)?.isEnrolled) || c.code);
    consumedTranscriptCodes.add(creditKey);
    if (c.status === ELIGIBILITY_STATUS.PASSED) {
      outsidePassedUnits += c.units || 0;
      if (c.assumedPassed) assumedOutsideUnits += c.units || 0;
      if (!eligibilityBuckets.passed.some((x) => x.code === c.code)) {
        eligibilityBuckets.passed.push(c);
      }
    } else if (c.status === ELIGIBILITY_STATUS.ENROLLED) {
      outsideEnrolledUnits += c.units || 0;
      if (!eligibilityBuckets.enrolled.some((x) => x.code === c.code)) {
        eligibilityBuckets.enrolled.push(c);
      }
    }
  }
  const inProgramPassedUnits = calcChartPassedUnits + headerExtraPassedUnits;
  const totalTranscriptPassedUnits = inProgramPassedUnits + outsidePassedUnits;
  const totalEnrolledUnits = inProgramEnrolledUnits + outsideEnrolledUnits;
  const totalAssumedPassedUnits = assumedInProgramUnits + assumedOutsideUnits;

  // ۱۱. ساخت گراف DAG ضدحلقه (فقط یال‌های prereq) + مسیر بحرانی
  const includeElectivesInDag = Boolean(options?.includeElectivesInDag);
  const requiredParentCodes = new Set();
  for (const c of evaluatedMap.values()) {
    if (!c.inChart || largeElectiveOnlyCodes.has(c.code)) continue;
    for (const cl of c.prereqDnf || []) {
      for (const t of cl.terms || []) {
        if (t?.code) requiredParentCodes.add(t.code);
      }
    }
  }
  const dagNodeCodes = new Set(
    [...evaluatedMap.values()]
      .filter((c) => {
        if (!c.inChart && !c.isOutside) return false;
        if (!includeElectivesInDag && largeElectiveOnlyCodes.has(c.code)) {
          return (
            c.status === ELIGIBILITY_STATUS.PASSED ||
            c.status === ELIGIBILITY_STATUS.ENROLLED ||
            c.isPinnedElective ||
            plannedSet.has(c.code) ||
            requiredParentCodes.has(c.code)
          );
        }
        return true;
      })
      .map((c) => c.code),
  );
  const graph = buildCurriculumDag(evaluatedMap, dagNodeCodes);

  return {
    meta: {
      engineVersion: 2,
      mode: whatIfMode ? 'whatIfNextTerm' : 'current',
      studentSignature: studentSig,
      preferShift,
      totalUnitsRequired: Number(blueprint?.totalUnitsRequired) || 0,
      passedUnits: inProgramPassedUnits,
      outsidePassedUnits,
      totalTranscriptPassedUnits,
      enrolledUnits: totalEnrolledUnits,
      inProgramEnrolledUnits,
      outsideEnrolledUnits,
      assumedPassedUnits: totalAssumedPassedUnits,
      assumedInProgramUnits,
      assumedOutsideUnits,
      hasManualOverrides:
        hasAnyOverride ||
        normalizedCustomCourses.length > 0 ||
        pinnedElectives.length > 0 ||
        Object.keys(curriculumOverrides?.categoryOverrides || {}).length > 0,
      coverageStatus: {
        hasBlueprint284: blueprint?.sourceType === 'blueprint_284',
        catalogMode: catalog?.mode || 'none',
        fetchedFaculties: catalog?.fetchedScopes || [],
        missingFaculties: catalog?.missingScopes || [],
        fallbackMode,
      },
    },
    categories,
    coursesByCode: coursesByCodeObj,
    eligibilityBuckets,
    electivePool,
    secondaryElectivePool,
    primaryElectivePrefixes: [...primaryElectivePrefixes].sort(),
    pinnedElectives,
    outsideProgramCourses,
    graph,
  };
}

/**
 * اعتبارسنج سبد انتخاب واحد دانشجو در لحظه (برای ابزار انتخاب واحد آتی و تست‌های Gate 2)
 */
export function validatePlannedBasket(evaluationResult, plannedCodes = []) {
  const uniquePlanned = dedupeSortedCodes(plannedCodes);
  const coursesByCode = evaluationResult?.coursesByCode || {};

  const conflicts = [];
  const missingCoreqs = [];
  const lockedCourses = [];
  const alreadyPassed = [];
  const unknownCodes = [];
  let totalPlannedUnits = 0;

  // ساخت جفت‌های معادل جهت تشخیص هم‌ارزها درون سبد
  const plannedSet = new Set(uniquePlanned);
  const seenBasketConflicts = new Set();

  for (const code of uniquePlanned) {
    const course = coursesByCode[code];
    if (!course) {
      unknownCodes.push({ code });
      continue;
    }
    totalPlannedUnits += Number(course.units) || 0;

    if (course.status === ELIGIBILITY_STATUS.PASSED) {
      alreadyPassed.push({ code, name: course.name });
      continue;
    }

    // الف) متضاد با دروس پاس‌شده/درحال‌اخذ قبلی
    for (const cw of course.conflictsWith || []) {
      conflicts.push({
        sourceCode: code,
        sourceName: course.name,
        targetCode: cw.code,
        targetName: cw.name,
        kind: `conflict_with_${cw.reason}`,
      });
    }

    // ب) متضاد درون خود سبد پیشنهادی (شامل تمام هم‌ارزهای کد متضاد بدون وابستگی به ترتیب عددی)
    for (const confCode of course.conflicts || []) {
      const peerEquivs = [confCode, ...(coursesByCode[confCode]?.equivalents || [])];
      const hitInBasket = peerEquivs.find((eq) => eq !== code && plannedSet.has(eq));
      if (hitInBasket) {
        const pairKey = code < hitInBasket ? `${code}|${hitInBasket}` : `${hitInBasket}|${code}`;
        if (!seenBasketConflicts.has(pairKey)) {
          seenBasketConflicts.add(pairKey);
          const peer = coursesByCode[hitInBasket];
          conflicts.push({
            sourceCode: code,
            sourceName: course.name,
            targetCode: hitInBasket,
            targetName: peer?.name || hitInBasket,
            kind: 'conflict_in_basket',
          });
        }
      }
    }

    // ج) قفل بودن پیش‌نیازها
    if (course.status === ELIGIBILITY_STATUS.LOCKED) {
      lockedCourses.push({
        code,
        name: course.name,
        fastestPath: course.lockInfo?.fastestPath || [],
      });
    }

    // د) هم‌نیازهای جاافتاده از سبد (هم COREQ عادی و هم COREQ_ON_FAIL / PREV_ATTEMPT)
    const isCoveredInBasketOrPast = (reqCode) => {
      if (plannedSet.has(reqCode)) return true;
      const rc = coursesByCode[reqCode];
      if (!rc) return false;
      if (rc.status === ELIGIBILITY_STATUS.PASSED || rc.status === ELIGIBILITY_STATUS.ENROLLED) return true;
      return (rc.equivalents || []).some((eq) => {
        if (plannedSet.has(eq)) return true;
        const eqc = coursesByCode[eq];
        return eqc && (eqc.status === ELIGIBILITY_STATUS.PASSED || eqc.status === ELIGIBILITY_STATUS.ENROLLED);
      });
    };

    for (const reqCoreq of course.requiredCoreqs || []) {
      if (!isCoveredInBasketOrPast(reqCoreq)) {
        missingCoreqs.push({
          courseCode: code,
          courseName: course.name,
          missingCoreqCode: reqCoreq,
          missingCoreqName: coursesByCode[reqCoreq]?.name || reqCoreq,
          mode: REQUIREMENT_MODE.COREQ,
        });
      }
    }
    for (const reqFailCoreq of course.requiredFailedPrereqCoreqs || []) {
      if (!isCoveredInBasketOrPast(reqFailCoreq)) {
        missingCoreqs.push({
          courseCode: code,
          courseName: course.name,
          missingCoreqCode: reqFailCoreq,
          missingCoreqName: coursesByCode[reqFailCoreq]?.name || reqFailCoreq,
          mode: REQUIREMENT_MODE.COREQ_ON_FAIL,
        });
      }
    }
  }

  // ه) بررسی مصرف واحدهای سرفصل‌های ۲۸۴ (شامل سرریز احتمالی انتخابی‌ها)
  const categoryProjection = (evaluationResult?.categories || [])
    .filter((c) => !c.isOutside)
    .map((cat) => {
      let addedUnits = 0;
      for (const code of uniquePlanned) {
        const c = coursesByCode[code];
        if (!c || c.status === ELIGIBILITY_STATUS.PASSED) continue;
        const belongsDirect = (c.categoryTitles || []).includes(cat.name);
        const belongsElectivePool = cat.isElectivePoolOnly && c.isElectiveCandidate && !c.inChart;
        if (belongsDirect || belongsElectivePool) {
          addedUnits += Number(c.units) || 0;
        }
      }
      const projectedUnits = (cat.passedUnits || 0) + addedUnits;
      const maxUnits = Number(cat.maxUnits) || Number(cat.minUnits) || 0;
      return {
        categoryName: cat.name,
        passedUnits: cat.passedUnits || 0,
        addedUnits,
        projectedUnits,
        minUnits: Number(cat.minUnits) || 0,
        maxUnits,
        exceedsMaxUnits: maxUnits > 0 && projectedUnits > maxUnits,
      };
    });

  const isValid =
    conflicts.length === 0 &&
    missingCoreqs.length === 0 &&
    lockedCourses.length === 0 &&
    alreadyPassed.length === 0;

  return {
    isValid,
    plannedCodes: uniquePlanned,
    totalPlannedUnits,
    conflicts,
    missingCoreqs,
    lockedCourses,
    alreadyPassed,
    unknownCodes,
    categoryProjection,
  };
}

/**
 * تولید اسنپ‌شات فوق‌فشرده قوانین حل‌شده برای انتقال Animated QR در نسخهٔ وب
 * شامل فقط قوانین حل‌شده برای دروس چارت دانشجو + استخر اختیاری‌های هم‌دانشکده با کلیدهای کوتاه
 */
export function buildResolvedRulesSnapshot({
  blueprint,
  catalog,
  profile = {},
  overrides = null,
} = {}) {
  if (!blueprint || !catalog || (catalog.mode !== 'full_catalog' && catalog.mode !== 'resolved_snapshot')) {
    return null;
  }

  const { resolvedMap, studentSig } = resolveCatalogRules(catalog, blueprint.signature, profile);
  const studentFaculty = studentSig.facultyCode;
  const primaryPrefixes = extractPrimaryElectivePrefixes(blueprint, studentSig);

  const pinnedSet = new Set(
    (Array.isArray(overrides?.pinnedElectiveCodes) ? overrides.pinnedElectiveCodes : [])
      .map(extractDigitsCode)
      .filter(Boolean),
  );

  const blueprintCodeSet = new Set();
  const targetCodes = new Set();
  for (const cat of blueprint.categories || []) {
    for (const c of cat.courses || []) {
      const code = extractDigitsCode(c.code);
      if (code) {
        blueprintCodeSet.add(code);
        targetCodes.add(code);
      }
    }
  }
  for (const pc of pinnedSet) targetCodes.add(pc);
  for (const cc of Array.isArray(overrides?.customCourses) ? overrides.customCourses : []) {
    for (const pr of Array.isArray(cc?.prereqCodes) ? cc.prereqCodes : []) {
      const code = extractDigitsCode(pr);
      if (code) targetCodes.add(code);
    }
  }

  for (const [code, r] of resolvedMap.entries()) {
    if (!r.isElectiveCandidate || r.levelIncompatible) continue;
    if (studentFaculty && studentFaculty !== '00' && code.slice(0, 2) !== studentFaculty) continue;
    const isPrimaryOrPinned =
      pinnedSet.has(code) ||
      primaryPrefixes.size === 0 ||
      primaryPrefixes.has(code.slice(0, 4));
    if (isPrimaryOrPinned) {
      targetCodes.add(code);
    }
  }

  // تمام کدهای ارجاع‌شده درون DNF/هم‌نیاز/متضاد هم نام‌گذاری می‌شوند تا پیام UI در مقصد کامل باشد
  const referencedCodes = new Set(targetCodes);
  const resolvedByCourse = {};

  const compressMode = (mode) => (mode === REQUIREMENT_MODE.PASS_REQUIRED ? '' : mode);

  for (const code of [...targetCodes].sort()) {
    const r = resolvedMap.get(code);
    if (!r) continue;

    for (const cl of r.prereqDnf || []) {
      for (const t of cl.terms || []) referencedCodes.add(t.code);
    }
    for (const cl of r.coreqDnf || []) {
      for (const t of cl.terms || []) referencedCodes.add(t.code);
    }
    for (const x of r.conflicts || []) referencedCodes.add(x);
    for (const e of r.equivTargets || []) referencedCodes.add(e);

    const isInBlueprint = blueprintCodeSet.has(code);
    const compact = {
      n: !isInBlueprint && r.name ? r.name : undefined,
      u: !isInBlueprint && r.units ? r.units : undefined,
      t: !isInBlueprint && r.courseType ? r.courseType : undefined,
      el: r.isElectiveCandidate ? 1 : undefined,
      on: r.overriddenNone ? 1 : undefined,
      sn: r.strictNoWaiver ? 1 : undefined,
      p: (r.prereqDnf || []).length
        ? r.prereqDnf.map((cl) => cl.terms.map((t) => (compressMode(t.mode) ? [t.code, t.mode] : [t.code])))
        : undefined,
      k: (r.coreqDnf || []).length
        ? r.coreqDnf.map((cl) =>
            cl.terms.map((t) => (t.mode === REQUIREMENT_MODE.COREQ ? [t.code] : [t.code, t.mode])),
          )
        : undefined,
      x: (r.conflicts || []).length ? r.conflicts : undefined,
      e: (r.equivTargets || []).length ? r.equivTargets : undefined,
    };

    Object.keys(compact).forEach((k) => {
      if (compact[k] === undefined) delete compact[k];
    });
    resolvedByCourse[code] = compact;
  }

  // اسامی دروس ارجاع‌شده (پیش‌نیازهای خارج از چارت اگر نبودند)
  const extraNames = {};
  for (const rc of referencedCodes) {
    if (!resolvedByCourse[rc]) {
      const catEntry = catalog.courses?.[rc];
      if (catEntry?.name) extraNames[rc] = catEntry.name;
    }
  }

  const snapshot = {
    v: 1,
    sig: studentSig.raw || `${studentSig.level}_${studentSig.shift}_${studentSig.programCode}_${studentSig.entryTerm}_${studentSig.applyTerm}`,
    fs: catalog.fetchedScopes || [],
    ms: catalog.missingScopes || [],
    at: Number(catalog.fetchedAt) || Date.now(),
    rbc: resolvedByCourse,
  };
  if (Object.keys(extraNames).length) snapshot.en = extraNames;
  return snapshot;
}
