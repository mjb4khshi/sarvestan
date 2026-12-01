import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';

import {
  ELIGIBILITY_STATUS,
  FALLBACK_MODES,
  REQUIREMENT_MODE,
  evaluateCurriculum,
  validatePlannedBasket,
  buildResolvedRulesSnapshot,
  resolveCatalogRules,
  buildSimplifiedDnf,
  formatDnfExpression,
  computeTopologicalStages,
} from '../../src/services/curriculum/index.js';
import {
  adaptBehestan2ToCanonical,
  extractRequiredFacultyCodes,
} from '../../src/services/adapter/behestan2CurriculumAdapter.js';
import { adaptGolestan1ToCanonical } from '../../src/services/adapter/golestan1CurriculumAdapter.js';
import {
  parseReport284Curriculum,
  parseReport107Rules,
} from '../../src/services/behestan/sharedReportParsers.js';

function makeRealisticCurriculumReport(courseCount = 52) {
  const rowHtml = (cells) => `<TR>${cells.map((c) => `<TD>${c}</TD>`).join('')}</TR>`;
  const encodeAttr = (s) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const rowsXml = [];
  // سرفصل ۱: پایه + عمومی + اصلی + تخصصی الزامی (جمعاً courseCount درس) + سرفصل خالی اختیاری
  const baseCourses = [];
  for (let i = 1; i <= courseCount; i++) {
    const num = String(i).padStart(3, '0');
    // ترکیب دانشکده‌های ۵۵، ۵۷، ۴۲ و ۶۶
    const fc = i <= 10 ? '55' : i <= 16 ? '57' : i <= 22 ? '42' : '66';
    const code = `${fc}10${num}`;
    baseCourses.push({ code, name: `درس نمونه ${i}`, units: i % 5 === 0 ? 2 : 3 });
  }

  rowsXml.push(
    `<row B1="40412345" B2="دانشجوی تست" B4="دکتر راهنما" L1="17.8" L2="60" L3="142" L4="3_0_666056_4041_4041" C1="${encodeAttr(
      `<TABLE>${rowHtml(['دروس پایه و تخصصی', 'حداقل درس', String(courseCount), 'حداکثر درس', String(courseCount), 'تعداد درس گذرانده از برنامه', '0', 'حداقل واحد', '120.00', 'حداکثر واحد', '120.00', 'تعداد واحد گذرانده از برنامه', '0'])}</TABLE>`,
    )}"/>`,
  );

  for (const bc of baseCourses) {
    rowsXml.push(
      `<row C1="${encodeAttr(`<TABLE>${rowHtml([bc.code, bc.name, String(bc.units), '', ''])}</TABLE>`)}"/>`,
    );
  }

  rowsXml.push(
    `<row C1="${encodeAttr(
      `<TABLE>${rowHtml(['دروس تخصصی انتخابی', 'حداقل درس', '8', 'حداکثر درس', '12', 'تعداد درس گذرانده از برنامه', '0', 'حداقل واحد', '22.00', 'حداکثر واحد', '22.00', 'تعداد واحد گذرانده از برنامه', '0'])}</TABLE>`,
    )}"/>`,
  );

  return {
    outpar: { BMt: `<Root>${rowsXml.join('')}</Root>` },
    baseCourses,
  };
}

test('Winner-takes-all for prereq uses strict [programTier, entryTerm, applyTerm, shiftScore] tuple', () => {
  // قانون قدیمی روی 3_0_666000 (ورود 3111) نباید بر قانون جدیدتر 3_1_666000 (ورود 4031) وقتی نوبت L4 صفر است غلبه کند
  const outpar107 = {
    BMt: `<Root>
      <row C1="6610010" C2="آمار مهندسی" C3="3" C4="0" C5="اصلي" C6="پيشنياز" C7="3_0_666000" C8="3111" C9="3111" C11="5510001" C15="قدیمی" C16="خير" C17=""/>
      <row C1=" " C2=" " C5="اصلي" C6="پيشنياز" C7="3_1_666000" C8="4031" C9="4031" C11="5510002" C15="جدید روزانه" C16="خير" C17=""/>
      <row C1=" " C2=" " C5="اصلي" C6="پيشنياز" C7="3_2_666000" C8="4031" C9="4031" C11="5510003" C15="جدید شبانه" C16="خير" C17=""/>
    </Root>`,
  };
  const parsed107 = parseReport107Rules(outpar107, { facultyCode: '66' });
  const catalog = {
    mode: 'full_catalog',
    fetchedScopes: ['66'],
    missingScopes: [],
    courses: parsed107.faculties['66'].courses,
  };

  // دانشجو با L4.shift === '0' (روزانه پیش‌فرض) -> باید 3_1_666000 (ورود 4031) برنده شود، نه 3_0 (3111) و نه 3_2 (شبانه)
  const dayRes = resolveCatalogRules(
    catalog,
    { level: '3', shift: '0', programCode: '666056', deptCode: '666', facultyCode: '66', entryTerm: 4041, applyTerm: 4041 },
    {},
  );
  assert.deepEqual(dayRes.resolvedMap.get('6610010').prereqDnf, [
    { terms: [{ code: '5510002', mode: REQUIREMENT_MODE.PASS_REQUIRED }] },
  ]);

  // دانشجو با پروفایل شبانه (نوبت دوم) و L4.shift === '0' -> shiftScore به صورت قطعی نوبت 2 (5510003) را انتخاب می‌کند
  const nightRes = resolveCatalogRules(
    catalog,
    { level: '3', shift: '0', programCode: '666056', deptCode: '666', facultyCode: '66', entryTerm: 4041, applyTerm: 4041 },
    { courseType: 'نوبت دوم (شبانه)' },
  );
  assert.deepEqual(nightRes.resolvedMap.get('6610010').prereqDnf, [
    { terms: [{ code: '5510003', mode: REQUIREMENT_MODE.PASS_REQUIRED }] },
  ]);
});

test('Additive / Union for equiv and conflict merges compatible shifts without 3_0 wiping 3_1, filtered by L4', () => {
  // مثال واقعی کاربر: 5514001 دارای معادل 5514128 روی 3_1_000000 و معادل 5514200 روی 3_0_000000، و یک معادل نامرتبط ارشد 5_0_000000
  const outpar107 = {
    BMt: `<Root>
      <row C1="5514001" C2="معارف اسلامی ۱" C3="2" C4="0" C5="عمومي" C6="معادل" C7="3_1_000000" C8="3111" C9="3111" C11="5514128" C15="" C16="خير" C17=""/>
      <row C1=" " C2=" " C5="عمومي" C6="معادل" C7="3_0_000000" C8="3111" C9="3111" C11="5514200" C15="" C16="خير" C17=""/>
      <row C1=" " C2=" " C5="عمومي" C6="معادل" C7="5_0_000000" C8="3111" C9="3111" C11="5519999" C15="ارشد نامرتبط" C16="خير" C17=""/>
      <row C1=" " C2=" " C5="عمومي" C6="معادل" C7="0_0_570000" C8="3111" C9="3111" C11="5799999" C15="دانشکده دیگر" C16="خير" C17=""/>
      <row C1="6610020" C2="درس الف" C3="3" C4="0" C5="اصلي" C6="متضاد" C7="3_0_666000" C8="4031" C9="4031" C11="6610021" C15="" C16="خير" C17=""/>
      <row C1=" " C2=" " C5="اصلي" C6="متضاد" C7="3_0_660000" C8="3111" C9="3111" C11="6610022" C15="" C16="خير" C17=""/>
    </Root>`,
  };
  const parsed107 = parseReport107Rules(outpar107, { facultyCode: '55' });
  const allCourses = {
    ...parsed107.faculties['55'].courses,
    ...parsed107.faculties['66'].courses,
  };
  const catalog = { mode: 'full_catalog', fetchedScopes: ['55', '66'], missingScopes: [], courses: allCourses };

  const res = resolveCatalogRules(
    catalog,
    { level: '3', shift: '0', programCode: '666056', deptCode: '666', facultyCode: '66', entryTerm: 4041, applyTerm: 4041 },
    {},
  );
  // هر دو معادل سازگار 5514128 (3_1) و 5514200 (3_0) حفظ می‌شوند؛ معادل ارشد (5_0) و دانشکده ۵۷ حذف می‌شوند
  assert.deepEqual(res.resolvedMap.get('5514001').equivTargets, ['5514128', '5514200']);
  // متضادهای دو سطح مختلف نیز به صورت تجمعی ادغام می‌شوند
  assert.deepEqual(res.resolvedMap.get('6610020').conflicts, ['6610021', '6610022']);
});

test('Union-Find cluster checks isPassed, isEnrolled, hasFailedAttempt (not dropped), conflicts & manual non-mutation', () => {
  const blueprint = {
    sourceType: 'blueprint_284',
    universityId: 'kntu',
    signature: { level: '3', shift: '0', programCode: '666056', deptCode: '666', facultyCode: '66', entryTerm: 4041, applyTerm: 4041 },
    totalUnitsRequired: 142,
    categories: [
      {
        id: 'c1',
        name: 'اصلی و تخصصی',
        minCourses: 4, maxCourses: 4, minUnits: 12, maxUnits: 12,
        isOutside: false, isElectivePoolOnly: false,
        courses: [
          { code: '5510001', name: 'ریاضی ۱', units: 3 },
          { code: '5510002', name: 'ریاضی ۲', units: 3 },
          { code: '6610003', name: 'مدار ۱', units: 3 },
          { code: '6610004', name: 'الکترونیک ۱', units: 3 },
        ],
      },
    ],
    officialEquivalences: [
      // معادل رسمی ۲۸۴: ریاضی ۱ قدیم 5510099 با 5510001 معادل است
      { courseCode: '5510001', courseName: 'ریاضی ۱', equivCode: '5510099', equivName: 'ریاضی عمومی قدیم' },
    ],
  };

  const catalog = {
    mode: 'full_catalog',
    fetchedScopes: ['55', '66'],
    missingScopes: [],
    courses: {
      5510001: { code: '5510001', name: 'ریاضی ۱', units: 3, courseType: 'پایه', rules: [] },
      5510002: {
        code: '5510002', name: 'ریاضی ۲', units: 3, courseType: 'پایه',
        rules: [
          // ریاضی ۲ پیش‌نیاز ریاضی ۱ است با شرط ردی گذشته (COREQ_ON_FAIL)
          {
            relType: 'prereq',
            scope: { level: '3', shift: '0', programCode: '666000' },
            entryTerm: 4031, applyTerm: 4031,
            targets: [{ slot: 1, code: '5510001', mode: REQUIREMENT_MODE.COREQ_ON_FAIL }],
          },
        ],
      },
      6610003: {
        code: '6610003', name: 'مدار ۱', units: 3, courseType: 'اصلی',
        rules: [
          {
            relType: 'prereq',
            scope: { level: '3', shift: '0', programCode: '666000' },
            entryTerm: 4031, applyTerm: 4031,
            targets: [{ slot: 1, code: '5510002', mode: REQUIREMENT_MODE.PASS_REQUIRED }],
          },
          // مدار ۱ با 6610099 متضاد است
          {
            relType: 'conflict',
            scope: { level: '0', shift: '0', programCode: '000000' },
            entryTerm: 0, applyTerm: 0,
            targets: [{ slot: 1, code: '6610099', mode: 'CONFLICT' }],
          },
        ],
      },
      6610004: {
        code: '6610004', name: 'الکترونیک ۱', units: 3, courseType: 'اصلی',
        rules: [
          {
            relType: 'coreq',
            scope: { level: '3', shift: '0', programCode: '666000' },
            entryTerm: 4031, applyTerm: 4031,
            targets: [{ slot: 1, code: '6610003', mode: REQUIREMENT_MODE.COREQ }],
          },
        ],
      },
    },
  };

  // سناریو الف: دانشجو 5510099 (معادل 5510001) را صرفاً «حذف اضطراری» کرده -> نباید شرط COREQ_ON_FAIL فعال شود!
  const dropHistory = {
    attempts: [
      { code: '5510099', name: 'ریاضی قدیمی', units: 3, termId: '4041', grade: null, status: 'dropped' },
    ],
  };
  const evalDrop = evaluateCurriculum({ blueprint, catalog, history: dropHistory });
  assert.equal(evalDrop.coursesByCode['5510002'].status, ELIGIBILITY_STATUS.LOCKED);

  // سناریو ب: دانشجو کد معادل 5510099 را قبلاً مردود واقعی شده (grade=8) -> روی 5510002 وضعیت available_via_failed_prereq می‌گیرد (از طریق چک کردن کل خوشه Union-Find!)
  const failHistory = {
    attempts: [
      { code: '5510099', name: 'ریاضی قدیمی', units: 3, termId: '4041', grade: 8, status: 'failed' },
      { code: '6610099', name: 'درس متضاد قدیمی', units: 3, termId: '4041', grade: 16, status: 'passed' },
    ],
  };
  const evalFail = evaluateCurriculum({ blueprint, catalog, history: failHistory });
  assert.equal(evalFail.coursesByCode['5510002'].status, ELIGIBILITY_STATUS.AVAILABLE_VIA_FAILED_PREREQ);
  assert.deepEqual(evalFail.coursesByCode['5510002'].requiredFailedPrereqCoreqs, ['5510001']);
  assert.equal(evalFail.coursesByCode['6610003'].status, ELIGIBILITY_STATUS.CONFLICTED);

  // عدم میوتیشن سراسری معادل دستی: ابتدا معادل دستی 5510002 <-> 9911002 می‌دهیم، بعد حذفش می‌کنیم
  const passViaManual = {
    attempts: [{ code: '9911002', name: 'معادل دستی', units: 3, termId: '4041', grade: 15, status: 'passed' }],
  };
  const withManual = evaluateCurriculum({
    blueprint,
    catalog,
    history: passViaManual,
    manualEquivalences: [{ courseCode: '5510002', equivCode: '9911002' }],
  });
  assert.equal(withManual.coursesByCode['5510002'].status, ELIGIBILITY_STATUS.PASSED);

  // در فراخوانی بعدی بدون معادل دستی، نباید اثر قبلی نشت کرده باشد
  const withoutManual = evaluateCurriculum({
    blueprint,
    catalog,
    history: passViaManual,
    manualEquivalences: [],
  });
  assert.equal(withoutManual.coursesByCode['5510002'].status, ELIGIBILITY_STATUS.LOCKED);

  // سناریو ج: در حال اخذ (isEnrolled) و متضاد (conflicted) از طریق کد هم‌ارز + تاثیر What-If روی زنجیره هم‌ارز
  // ریاضی ۱ (5510001) از طریق کد معادل 5510099 در حال اخذ است؛ مدار ۱ (6610003) با 6610099 متضاد است و کاربر معادلِ 6610099 یعنی 6610088 را دستی/رسمی در سبد یا کارنامه دارد
  const eqConflictCatalog = {
    ...catalog,
    courses: {
      ...catalog.courses,
      6610099: {
        code: '6610099', name: 'متضاد اصلی', units: 3, rules: [
          { relType: 'equiv', scope: { level: '3', shift: '0', programCode: '000000' }, entryTerm: 0, applyTerm: 0, targets: [{ slot: 1, code: '6610088', mode: 'EQUIV' }] },
        ],
      },
      6610088: { code: '6610088', name: 'هم‌ارز متضاد', units: 3, rules: [] },
    },
  };
  const enrolledViaEquivHistory = {
    attempts: [
      { code: '5510099', name: 'ریاضی قدیم', units: 3, termId: '4042', grade: null, status: 'enrolled' },
      { code: '6610088', name: 'هم‌ارز متضاد', units: 3, termId: '4041', grade: 14, status: 'passed' },
    ],
  };
  const evalEnrolledCurrent = evaluateCurriculum({
    blueprint,
    catalog: eqConflictCatalog,
    history: enrolledViaEquivHistory,
    options: { mode: 'current' },
  });
  assert.equal(evalEnrolledCurrent.coursesByCode['5510001'].status, ELIGIBILITY_STATUS.ENROLLED);
  assert.equal(evalEnrolledCurrent.coursesByCode['6610003'].status, ELIGIBILITY_STATUS.CONFLICTED);

  // در What-If: اخذ هم‌ارز 5510099 باعث قبولی فرضی 5510001 و باز شدن 5510002 می‌شود
  const evalEnrolledWhatIf = evaluateCurriculum({
    blueprint,
    catalog: eqConflictCatalog,
    history: enrolledViaEquivHistory,
    options: { mode: 'whatIfNextTerm' },
  });
  assert.equal(evalEnrolledWhatIf.coursesByCode['5510001'].status, ELIGIBILITY_STATUS.PASSED);
  assert.equal(evalEnrolledWhatIf.coursesByCode['5510001'].assumedPassed, true);
  assert.equal(evalEnrolledWhatIf.coursesByCode['5510002'].status, ELIGIBILITY_STATUS.AVAILABLE);

  // اعتبارسنجی متضاد درون سبد حتی با کد هم‌ارزِ متضاد
  const basketEquivConflict = validatePlannedBasket(
    evaluateCurriculum({ blueprint, catalog: eqConflictCatalog, history: { attempts: [] } }),
    ['6610003', '6610088'],
  );
  assert.equal(basketEquivConflict.isValid, false);
  assert.equal(basketEquivConflict.conflicts.some((c) => c.kind === 'conflict_in_basket'), true);
});

test('Cycle-safe DAG guarantees coreq does NOT increase dagLayer depth and breaks circular rules safely', () => {
  const blueprint = {
    sourceType: 'blueprint_284',
    universityId: 'kntu',
    signature: { level: '3', shift: '0', programCode: '666056', deptCode: '666', facultyCode: '66', entryTerm: 4041, applyTerm: 4041 },
    totalUnitsRequired: 12,
    categories: [
      {
        id: 'c1', name: 'دروس', minCourses: 4, maxCourses: 4, minUnits: 12, maxUnits: 12,
        courses: [
          { code: '6610001', name: 'درس ۱', units: 3 },
          { code: '6610002', name: 'درس ۲ (هم‌نیاز ۱)', units: 3 },
          { code: '6610003', name: 'درس ۳ (پیش‌نیاز ۲ و ۱)', units: 3 },
          { code: '6610004', name: 'درس ۴ (چرخه با ۳)', units: 3 },
        ],
      },
    ],
    officialEquivalences: [],
  };
  const catalog = {
    mode: 'full_catalog',
    fetchedScopes: ['66'],
    missingScopes: [],
    courses: {
      6610001: { code: '6610001', name: 'درس ۱', units: 3, rules: [] },
      6610002: {
        code: '6610002', name: 'درس ۲', units: 3,
        rules: [
          // هم‌نیاز نباید عمق لایه 6610002 را از 0 به 1 ببرد
          { relType: 'coreq', scope: { level: '0', shift: '0', programCode: '000000' }, entryTerm: 0, applyTerm: 0, targets: [{ slot: 1, code: '6610001', mode: 'COREQ' }] },
        ],
      },
      6610003: {
        code: '6610003', name: 'درس ۳', units: 3,
        rules: [
          { relType: 'prereq', scope: { level: '0', shift: '0', programCode: '000000' }, entryTerm: 0, applyTerm: 0, targets: [{ slot: 1, code: '6610002', mode: 'PASS_REQUIRED' }] },
          // ایجاد چرخه عمدی بین 6610003 و 6610004
          { relType: 'prereq', scope: { level: '0', shift: '0', programCode: '000000' }, entryTerm: 0, applyTerm: 0, targets: [{ slot: 1, code: '6610004', mode: 'PASS_REQUIRED' }] },
        ],
      },
      6610004: {
        code: '6610004', name: 'درس ۴', units: 3,
        rules: [
          { relType: 'prereq', scope: { level: '0', shift: '0', programCode: '000000' }, entryTerm: 0, applyTerm: 0, targets: [{ slot: 1, code: '6610003', mode: 'PASS_REQUIRED' }] },
        ],
      },
    },
  };

  const evalRes = evaluateCurriculum({ blueprint, catalog, history: { attempts: [] } });
  // ۶۶۱۰۰۰۱ و هم‌نیازش ۶۶۱۰۰۰۲ هر دو در لایه ۰ هستند
  assert.equal(evalRes.coursesByCode['6610001'].dagLayer, 0);
  assert.equal(evalRes.coursesByCode['6610002'].dagLayer, 0);
  // ۶۶۱۰۰۰۳ و ۶۶۱۰۰۰۴ بدون گیر افتادن در حلقه بینهایت لایه‌بندی می‌شوند
  assert.ok(evalRes.coursesByCode['6610003'].dagLayer >= 1);
  assert.ok(evalRes.coursesByCode['6610004'].dagLayer >= 1);
  assert.ok(evalRes.graph.edges.some((e) => e.isCycleBackEdge === true));

  // سازگاری آداپتور پوستر تصویر
  const stages = computeTopologicalStages(Object.values(evalRes.coursesByCode), { maxStages: 4 });
  assert.equal(stages.length, 4);
});

test('DNF absorption & readable formatting works accurately', () => {
  const dnf = buildSimplifiedDnf([
    { targets: [{ slot: 1, code: '100001', mode: 'PASS_REQUIRED' }, { slot: 2, code: '100002', mode: 'PASS_REQUIRED' }] },
    { targets: [{ slot: 1, code: '100001', mode: 'PASS_REQUIRED' }, { slot: 2, code: '100002', mode: 'PASS_REQUIRED' }, { slot: 3, code: '100003', mode: 'PASS_REQUIRED' }] }, // جذب می‌شود توسط اولی
    { targets: [{ slot: 1, code: '100001', mode: 'PASS_REQUIRED' }, { slot: 2, code: '100004', mode: 'COREQ' }] },
  ]);
  assert.equal(dnf.length, 2);
  const formatted = formatDnfExpression(dnf, (c) => ({ 100001: 'الف', 100002: 'ب', 100004: 'ج' }[c] || c));
  assert.equal(formatted, 'الف و (ب یا ج (هم‌نیاز))');
});

test('Realistic 52-course chart + elective pool produces compact QR snapshot (<4KB gzipped) with 100% identical evaluateCurriculum & validatePlannedBasket', () => {
  const { outpar, baseCourses } = makeRealisticCurriculumReport(52);
  const parsed284 = parseReport284Curriculum(outpar);

  // ساخت قوانین رشته‌ای/پیش‌نیاز/هم‌نیاز/متضاد واقعی روی ~۵۲ درس + ۱۰ درس اختیاری دانشکده ۶۶
  const report107CoursesByFaculty = { 55: {}, 57: {}, 42: {}, 66: {} };
  for (let i = 0; i < baseCourses.length; i++) {
    const c = baseCourses[i];
    const fc = c.code.slice(0, 2);
    const rules = [];
    if (i >= 5 && i % 3 === 0) {
      rules.push({
        relType: 'prereq',
        scope: { level: '3', shift: '0', programCode: `${fc}6000` },
        entryTerm: 4031, applyTerm: 4031,
        targets: [{ slot: 1, code: baseCourses[i - 3].code, mode: REQUIREMENT_MODE.PASS_REQUIRED }],
        isExplicitNone: false, strictNoWaiver: false,
      });
    }
    if (i >= 10 && i % 7 === 0) {
      rules.push({
        relType: 'coreq',
        scope: { level: '3', shift: '0', programCode: '666000' },
        entryTerm: 4031, applyTerm: 4031,
        targets: [{ slot: 1, code: baseCourses[i - 1].code, mode: REQUIREMENT_MODE.COREQ }],
        isExplicitNone: false, strictNoWaiver: false,
      });
    }
    if (i === 25) {
      rules.push({
        relType: 'conflict',
        scope: { level: '0', shift: '0', programCode: '000000' },
        entryTerm: 0, applyTerm: 0,
        targets: [{ slot: 1, code: baseCourses[26].code, mode: 'CONFLICT' }],
        isExplicitNone: false, strictNoWaiver: false,
      });
    }
    report107CoursesByFaculty[fc][c.code] = {
      code: c.code, name: c.name, units: c.units, practicalUnits: 0,
      courseType: fc === '66' ? 'تخصصی' : 'پایه',
      isElectiveCandidate: false,
      facultyCode: fc, deptCode: c.code.slice(0, 3),
      rules,
    };
  }

  // ۱۲ درس تخصصی انتخابی دانشکده ۶۶ برای استخر انتخابی
  const electiveCodes = [];
  for (let k = 1; k <= 12; k++) {
    const ec = `66109${String(k).padStart(2, '0')}`;
    electiveCodes.push(ec);
    report107CoursesByFaculty['66'][ec] = {
      code: ec, name: `اختیاری تخصصی ${k}`, units: 3, practicalUnits: 0,
      courseType: 'تخصصی انتخابی',
      isElectiveCandidate: true,
      facultyCode: '66', deptCode: '669',
      rules: k <= 4 ? [{
        relType: 'prereq',
        scope: { level: '3', shift: '0', programCode: '666056' },
        entryTerm: 4041, applyTerm: 4041,
        targets: [{ slot: 1, code: baseCourses[22].code, mode: REQUIREMENT_MODE.PASS_REQUIRED }],
        isExplicitNone: false, strictNoWaiver: false,
      }] : [],
    };
  }

  const report107Index = {
    schemaVersion: 1,
    universityId: 'kntu',
    faculties: Object.fromEntries(
      Object.entries(report107CoursesByFaculty).map(([fc, courses]) => [
        fc, { fetchedAt: 1700000000000, courseCount: Object.keys(courses).length, courses },
      ]),
    ),
  };

  // سوابق: ۱۸ درس پاس شده + ۴ درس در حال اخذ ترم جاری
  const mockCourses = [
    ...baseCourses.slice(0, 18).map((c) => ({ ...c, termId: '4041', grade: 16, passed: true, status: 'قبول' })),
    ...baseCourses.slice(18, 22).map((c) => ({ ...c, termId: '4042', regStatus: 'registered', isRegistration: true })),
  ];

  const canonicalFull = adaptBehestan2ToCanonical({
    curriculumReport: parsed284,
    report107Index,
    courses: mockCourses,
    universityId: 'kntu',
  });

  // ساخت اسنپ‌شات فشرده QR و تست حجم واقعی gzip
  const qrSnapshot = buildResolvedRulesSnapshot({
    blueprint: canonicalFull.blueprint,
    catalog: canonicalFull.catalog,
  });
  assert.ok(qrSnapshot);
  const gzipped = zlib.gzipSync(Buffer.from(JSON.stringify(qrSnapshot), 'utf8'));
  console.log(`[Gate 2 Metric] 52-course + 12-elective QR snapshot: raw=${Buffer.byteLength(JSON.stringify(qrSnapshot), 'utf8')}B, gzip=${gzipped.byteLength}B`);
  assert.ok(gzipped.byteLength < 4096, `Expected QR snapshot gzip < 4096 bytes, got ${gzipped.byteLength}`);

  const canonicalFromQr = adaptBehestan2ToCanonical({
    curriculumReport: parsed284,
    report107Index: null,
    qrResolvedRules: qrSnapshot,
    courses: mockCourses,
    universityId: 'kntu',
  });

  // هم‌ارزی کامل خروجی در هر دو حالت عادی و What-If و اعتبارسنجی سبد انتخاب واحد
  for (const mode of ['current', 'whatIfNextTerm']) {
    const resFull = evaluateCurriculum({ ...canonicalFull, options: { mode } });
    const resQr = evaluateCurriculum({ ...canonicalFromQr, options: { mode } });

    assert.equal(resFull.meta.coverageStatus.fallbackMode, FALLBACK_MODES.FULL_DYNAMIC);
    assert.equal(resQr.meta.coverageStatus.fallbackMode, FALLBACK_MODES.QR_SNAPSHOT);

    // تمام بخش‌های چارت، دسته‌ها، استخر اختیاری، گراف و سبد باید دقیقاً یکسان باشند
    // (فیلد courseType برای دروس داخل ۲۸۴ از اسنپ‌شات QR حذف می‌شود تا حجم QR کوچک بماند)
    const stripChartCourseType = (cats) =>
      cats.map((cat) => ({
        ...cat,
        courses: (cat.courses || []).map((c) => ({ ...c, courseType: '' })),
      }));
    const stripMapCourseType = (list) =>
      (list || []).map((c) => (c.inChart ? { ...c, courseType: '' } : c));

    assert.deepEqual(stripChartCourseType(resQr.categories), stripChartCourseType(resFull.categories));
    assert.deepEqual(
      Object.fromEntries(Object.entries(resQr.eligibilityBuckets).map(([k, v]) => [k, stripMapCourseType(v)])),
      Object.fromEntries(Object.entries(resFull.eligibilityBuckets).map(([k, v]) => [k, stripMapCourseType(v)])),
    );
    assert.deepEqual(resQr.electivePool, resFull.electivePool);
    assert.deepEqual(resQr.outsideProgramCourses, resFull.outsideProgramCourses);
    assert.deepEqual(
      { ...resQr.graph, nodes: stripMapCourseType(resQr.graph.nodes) },
      { ...resFull.graph, nodes: stripMapCourseType(resFull.graph.nodes) },
    );

    // سبد پیشنهادی ترکیبی از درس عادی باز + درس اختیاری + جفت متضاد
    const sampleBasket = [baseCourses[25].code, baseCourses[26].code, electiveCodes[5]];
    const basketFull = validatePlannedBasket(resFull, sampleBasket);
    const basketQr = validatePlannedBasket(resQr, sampleBasket);
    assert.equal(basketFull.isValid, false);
    assert.equal(basketFull.conflicts.length, 1);
    assert.deepEqual(basketQr, basketFull);
  }
});

test('Graceful degradation works cleanly for report284_only and Golestan 1 (iust) transcript_stats_only', () => {
  const { outpar } = makeRealisticCurriculumReport(10);
  const parsed284 = parseReport284Curriculum(outpar);

  // حالت ۲: ۲۸۴ بدون ۱۰۷ (AUT/SBU وقتی ۱۰۷ در دسترس نباشد)
  const partialCanon = adaptBehestan2ToCanonical({
    curriculumReport: parsed284,
    report107Index: null,
    qrResolvedRules: null,
    courses: [{ code: '5510001', name: 'درس نمونه 1', units: 3, grade: 15, passed: true, termId: '4041' }],
    universityId: 'aut',
  });
  const res284Only = evaluateCurriculum(partialCanon);
  assert.equal(res284Only.meta.coverageStatus.fallbackMode, FALLBACK_MODES.REPORT_284_ONLY);
  assert.equal(res284Only.meta.passedUnits, 3);
  assert.equal(res284Only.eligibilityBuckets.passed.length, 1);

  // حالت ۳: گلستان ۱ علم‌وصنعت بدون ۲۸۴ و ۱۰۷
  const iustCanon = adaptGolestan1ToCanonical({
    courses: [
      { code: '401001', name: 'ریاضی ۱', units: 3, grade: 14, passed: true, termId: '4041' },
      { code: '401002', name: 'برنامه‌سازی', units: 3, termId: '4042', isRegistration: true },
    ],
    curriculumStats: { byType: [{ type: 'پایه', count: 1, units: 3 }] },
    universityId: 'iust',
  });
  const resIust = evaluateCurriculum(iustCanon);
  assert.equal(resIust.meta.coverageStatus.fallbackMode, FALLBACK_MODES.TRANSCRIPT_STATS_ONLY);
  assert.equal(resIust.outsideProgramCourses.length, 2);
});

test('extractRequiredFacultyCodes scans L4, 284, F1825, reg77, and schedule cleanly', () => {
  const facs = extractRequiredFacultyCodes({
    curriculumReport: {
      programSignature: { facultyCode: '66' },
      categories: [{ courses: [{ code: '5510001', equivCode: '4210002' }] }],
    },
    courses: [{ code: '5712095' }],
    reg77: { courses: [{ code: '1110203' }] },
  });
  assert.deepEqual(facs, ['11', '42', '55', '57', '66']);
});
