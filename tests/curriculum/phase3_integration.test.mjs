import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

// حل importهای بدون پسوند Vite و استاب وابستگی‌های UI در Node
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.includes('calendarHelper') && context.parentURL?.startsWith('file://')) {
      return {
        url: 'data:text/javascript,export function estimateCurrentBehestanTermId(){return "4051";}',
        shortCircuit: true,
      };
    }
    if (specifier.includes('roomUtils') && context.parentURL?.startsWith('file://')) {
      return {
        url: 'data:text/javascript,export function simplifyRoomName(s){return s;}',
        shortCircuit: true,
      };
    }
    if (specifier.includes('faDigits') && context.parentURL?.startsWith('file://')) {
      return {
        url: 'data:text/javascript,export function toFaDigits(s){return String(s ?? "");} export function toPersianCourseName(s){return String(s ?? "");}',
        shortCircuit: true,
      };
    }
    if (
      (specifier.includes('animationSettings') ||
        specifier.includes('androidWidget') ||
        specifier.includes('classAlarms')) &&
      context.parentURL?.startsWith('file://')
    ) {
      return {
        url: 'data:text/javascript,export function applyAnimationLevel(){} export function getAnimationLevel(){return "full";} export function requestWidgetSync(){} export async function rearmIfEnabled(){}',
        shortCircuit: true,
      };
    }
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z0-9]+$/i.test(specifier) &&
      context.parentURL?.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(parentDir, `${specifier}.js`);
      if (fs.existsSync(candidate)) {
        return { url: pathToFileURL(candidate).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');

function makeMemStorage() {
  const mem = new Map();
  return {
    mem,
    storage: {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k),
      clear: () => mem.clear(),
    },
  };
}

function makeSampleBlueprint284() {
  return {
    schemaVersion: 2,
    studentId: '40412345',
    fullName: 'علی رضایی',
    advisor: 'دکتر امینی',
    gpa: 18.25,
    passedUnits: 3,
    totalUnitsRequired: 142,
    programSignature: {
      raw: '3_0_666056_4041_4041',
      level: '3',
      shift: '0',
      programCode: '666056',
      deptCode: '666',
      facultyCode: '66',
      entryTerm: 4041,
      applyTerm: 4041,
    },
    officialEquivalences: [],
    categories: [
      {
        title: 'دروس پایه',
        minCourses: 2, maxCourses: 2, passedCourses: 1,
        minUnits: 6, maxUnits: 6, passedUnits: 3,
        isOutside: false, isElectivePoolOnly: false,
        courses: [
          { code: '5510001', name: 'ریاضی ۱', units: 3, isPassed: true, status: 'قبول', termId: '4041' },
          { code: '5510002', name: 'ریاضی ۲', units: 3, isPassed: false, status: '' },
        ],
      },
      {
        title: 'دروس تخصصی',
        minCourses: 1, maxCourses: 1, passedCourses: 0,
        minUnits: 3, maxUnits: 3, passedUnits: 0,
        isOutside: false, isElectivePoolOnly: false,
        courses: [
          { code: '6610010', name: 'ساختمان داده', units: 3, isPassed: false, status: '' },
        ],
      },
      {
        title: 'دروس تخصصی انتخابی',
        minCourses: 2, maxCourses: 4, passedCourses: 0,
        minUnits: 6, maxUnits: 12, passedUnits: 0,
        isOutside: false, isElectivePoolOnly: true,
        courses: [],
      },
    ],
    fetchedAt: Date.now(),
  };
}

function makeSample107Index() {
  return {
    schemaVersion: 1,
    universityId: 'kntu',
    faculties: {
      55: {
        fetchedAt: Date.now(),
        courseCount: 2,
        courses: {
          5510001: { code: '5510001', name: 'ریاضی ۱', units: 3, courseType: 'پایه', isElectiveCandidate: false, rules: [] },
          5510002: {
            code: '5510002', name: 'ریاضی ۲', units: 3, courseType: 'پایه', isElectiveCandidate: false,
            rules: [
              { relType: 'prereq', scope: { level: '3', shift: '0', programCode: '666000' }, entryTerm: 4031, applyTerm: 4031, targets: [{ slot: 1, code: '5510001', mode: 'PASS_REQUIRED' }] },
            ],
          },
        },
      },
      66: {
        fetchedAt: Date.now(),
        courseCount: 2,
        courses: {
          6610010: {
            code: '6610010', name: 'ساختمان داده', units: 3, courseType: 'تخصصی', isElectiveCandidate: false,
            rules: [
              { relType: 'prereq', scope: { level: '3', shift: '0', programCode: '666056' }, entryTerm: 4041, applyTerm: 4041, targets: [{ slot: 1, code: '5510002', mode: 'PASS_REQUIRED' }] },
            ],
          },
          669001: {
            code: '669001', name: 'هوش مصنوعی کاربردی', units: 3, courseType: 'تخصصی انتخابی', isElectiveCandidate: true,
            rules: [],
          },
        },
      },
    },
  };
}

test('Static curriculum databases are deleted and zero static imports/maps exist across web and Android', () => {
  const deletedFiles = [
    'src/data/curriculumData.js',
    'src/data/prereqDatabase.js',
    'src/data/equivalenceDatabase.js',
    'sarvestan-android/src/data/curriculumData.js',
    'sarvestan-android/src/data/prereqDatabase.js',
    'sarvestan-android/src/data/equivalenceDatabase.js',
  ];
  for (const rel of deletedFiles) {
    assert.equal(fs.existsSync(path.join(rootDir, rel)), false, `${rel} must be deleted`);
  }

  const scanDirs = [path.join(rootDir, 'src'), path.join(rootDir, 'sarvestan-android', 'src')];
  const forbiddenTokens = ['curriculumData', 'prereqDatabase', 'equivalenceDatabase', 'EQUIVALENCE_GROUPS', 'EQUIV_MAP'];

  for (const dir of scanDirs) {
    const walk = (d) => {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(js|jsx)$/.test(entry.name)) {
          const text = fs.readFileSync(full, 'utf8');
          for (const tok of forbiddenTokens) {
            assert.equal(text.includes(tok), false, `Forbidden token ${tok} found in ${full}`);
          }
        }
      }
    };
    walk(dir);
  }
});

test('isNonAcademicScheduleRow filters TA, custom_c_, and customAdded rows from transcript/outside courses', async () => {
  const { isNonAcademicScheduleRow, adaptTranscriptHistory } = await import(
    '../../src/services/adapter/behestan2CurriculumAdapter.js'
  );

  assert.equal(isNonAcademicScheduleRow({ id: 'ta_123', code: '5510001', name: 'ریاضی ۱' }), true);
  assert.equal(isNonAcademicScheduleRow({ id: 'custom_c_99', code: '6610010', name: 'کلاس دستی' }), true);
  assert.equal(isNonAcademicScheduleRow({ classType: 'ta', name: 'برنامه‌نویسی' }), true);
  assert.equal(isNonAcademicScheduleRow({ name: 'حل تمرین مدار' }), true);
  assert.equal(isNonAcademicScheduleRow({ id: '5510001', code: '5510001', name: 'ریاضی ۱' }), false);

  const hist = adaptTranscriptHistory({
    courses: [
      { id: 'ta_1', code: '5510001', name: 'حل تمرین ریاضی', units: 0, termId: '4042', regStatus: 'registered' },
      { id: 'custom_c_2', code: '9910001', name: 'کلاس شخصی', units: 3, termId: '4042', customAdded: true },
      { id: '6610010', code: '6610010', name: 'ساختمان داده', units: 3, termId: '4042', regStatus: 'registered', isRegistration: true },
    ],
  });
  assert.equal(hist.attempts.length, 1);
  assert.equal(hist.attempts[0].code, '6610010');
});

test('Dual-layer QR export swaps heavy 107 index for tiny resolvedRulesSnapshot while JSON keeps full 107 index', async () => {
  const { storage, mem } = makeMemStorage();
  globalThis.localStorage = storage;

  const { REPORT_107_INDEX_KEY, QR_RESOLVED_RULES_KEY, CURRICULUM_OVERRIDES_KEY } = await import(
    '../../src/constants/storageKeys.js'
  );
  const { exportSnapshotBundle, applyBundleToStorage } = await import('../../src/services/dataTransfer.js');
  const { buildCurriculumState } = await import('../../src/services/curriculumEngine.js');

  const rep284 = makeSampleBlueprint284();
  const idx107 = makeSample107Index();
  const overrides = { statusOverrides: { 5510002: 'passed' }, customCourses: [], pinnedElectiveCodes: ['669001'] };

  storage.setItem('sarvestan_live_profile', JSON.stringify({ studentId: '40412345', fullName: 'علی رضایی', photo: 'data:image/png;base64,' + 'A'.repeat(200) }));
  storage.setItem('sarvestan_live_courses', JSON.stringify([{ code: '5510001', name: 'ریاضی ۱', units: 3, grade: 17, passed: true, termId: '4041' }]));
  storage.setItem('sarvestan_live_curriculum_report', JSON.stringify(rep284));
  storage.setItem(REPORT_107_INDEX_KEY, JSON.stringify(idx107));
  storage.setItem(CURRICULUM_OVERRIDES_KEY, JSON.stringify(overrides));
  storage.setItem('sarvestan_selected_university', 'kntu');

  // ۱. بکاپ کامل JSON (shrinkPhoto: false): ایندکس ۱۰۷ کامل باید حفظ شود
  const fullJsonBundle = exportSnapshotBundle({ shrinkPhoto: false });
  assert.ok(fullJsonBundle.data[REPORT_107_INDEX_KEY]);
  assert.deepEqual(fullJsonBundle.data[CURRICULUM_OVERRIDES_KEY], overrides);

  // ۲. خروجی QR (shrinkPhoto: true): ایندکس سنگین حذف و اسنپ‌شات فشرده تزریق می‌شود
  const qrBundle = exportSnapshotBundle({ shrinkPhoto: true });
  assert.equal(qrBundle.data[REPORT_107_INDEX_KEY], undefined);
  assert.ok(qrBundle.data[QR_RESOLVED_RULES_KEY]);
  assert.equal(qrBundle.data[QR_RESOLVED_RULES_KEY].v, 1);
  assert.deepEqual(qrBundle.data[CURRICULUM_OVERRIDES_KEY], overrides);

  const gzSize = zlib.gzipSync(Buffer.from(JSON.stringify(qrBundle.data[QR_RESOLVED_RULES_KEY]), 'utf8')).byteLength;
  assert.ok(gzSize < 1024, `Expected sample resolved snapshot gzip < 1KB, got ${gzSize}`);

  // ۳. شبیه‌سازی اسکن QR روی دستگاه جدید وب
  mem.clear();
  await applyBundleToStorage(qrBundle);
  assert.equal(mem.has(REPORT_107_INDEX_KEY), false);
  assert.ok(mem.has(QR_RESOLVED_RULES_KEY));

  const restoredCourses = JSON.parse(storage.getItem('sarvestan_live_courses'));
  const restored284 = JSON.parse(storage.getItem('sarvestan_live_curriculum_report'));
  const restoredQr = JSON.parse(storage.getItem(QR_RESOLVED_RULES_KEY));
  const restoredOv = JSON.parse(storage.getItem(CURRICULUM_OVERRIDES_KEY));

  // چون کاربر ۵۵۱۰۰۰۲ را دستی تیک زده، در دستگاه مقصد هم ساختمان داده (۶۶۱۰۰۱۰) فوراً باز (available) است!
  const destState = buildCurriculumState(restoredCourses, {}, null, restored284, {
    report107Index: null,
    qrResolvedRules: restoredQr,
    curriculumOverrides: restoredOv,
  });
  assert.equal(destState.coursesByCode['5510002'].isManualOverride, true);
  assert.equal(destState.coursesByCode['5510002'].officialStatus, 'available');
  assert.equal(destState.coursesByCode['6610010'].eligibilityStatus, 'available');
  assert.equal(destState.pinnedElectives.length, 1);
  assert.equal(destState.pinnedElectives[0].code, '669001');
});

test('Non-destructive manual overrides (status tick, custom course, pinned elective) and revert + anonymous template', async () => {
  const { storage, mem } = makeMemStorage();
  globalThis.localStorage = storage;

  const {
    buildCurriculumState,
    setCourseStatusOverride,
    clearCourseStatusOverride,
    addCustomCurriculumCourse,
    removeCustomCurriculumCourse,
    togglePinnedElective,
    resetAllCurriculumOverrides,
  } = await import('../../src/services/curriculumEngine.js');
  const {
    exportAnonymousCurriculumTemplate,
    importAnonymousCurriculumTemplate,
  } = await import('../../src/services/dataTransfer.js');
  const { REPORT_107_INDEX_KEY, QR_RESOLVED_RULES_KEY } = await import('../../src/constants/storageKeys.js');

  const rep284 = makeSampleBlueprint284();
  const idx107 = makeSample107Index();
  const officialCourses = [{ code: '5510001', name: 'ریاضی ۱', units: 3, grade: 17, passed: true, termId: '4041' }];

  storage.setItem('sarvestan_live_curriculum_report', JSON.stringify(rep284));
  storage.setItem(REPORT_107_INDEX_KEY, JSON.stringify(idx107));

  // پیش از Override: 5510002 آزاد و 6610010 قفل است
  const baseState = buildCurriculumState(officialCourses, {}, null, rep284, { report107Index: idx107 });
  assert.equal(baseState.coursesByCode['5510002'].eligibilityStatus, 'available');
  assert.equal(baseState.coursesByCode['6610010'].eligibilityStatus, 'locked');

  // تیک دستی 5510002 به عنوان پاس + افزودن درس دستی با پیش‌نیاز + پین کردن اختیاری
  setCourseStatusOverride('5510002', 'passed');
  addCustomCurriculumCourse({
    code: 'MANUAL_TEST',
    name: 'کارگاه فوق‌برنامه',
    units: 1,
    categoryName: 'دروس پایه',
    prereqCodes: ['5510001'],
    status: 'enrolled',
  });
  togglePinnedElective('669001');

  const overriddenState = buildCurriculumState(officialCourses, {}, null, rep284, { report107Index: idx107 });
  assert.equal(overriddenState.meta.hasManualOverrides, true);
  assert.equal(overriddenState.coursesByCode['5510002'].eligibilityStatus, 'passed');
  assert.equal(overriddenState.coursesByCode['5510002'].officialStatus, 'available');
  assert.equal(overriddenState.coursesByCode['5510002'].isManualOverride, true);
  assert.equal(overriddenState.coursesByCode['6610010'].eligibilityStatus, 'available');
  assert.equal(overriddenState.coursesByCode['MANUAL_TEST'].isCustomManualCourse, true);
  assert.equal(overriddenState.coursesByCode['MANUAL_TEST'].eligibilityStatus, 'enrolled');

  const electiveCat = overriddenState.categories.find((c) => c.isElectivePoolOnly);
  assert.equal(electiveCat.pinnedUnits, 3);

  // بازگردانی تک‌درس و حذف کل Overrideها
  clearCourseStatusOverride('5510002');
  removeCustomCurriculumCourse('MANUAL_TEST');
  resetAllCurriculumOverrides();
  const revertedState = buildCurriculumState(officialCourses, {}, null, rep284, { report107Index: idx107 });
  assert.equal(revertedState.meta.hasManualOverrides, false);
  assert.equal(revertedState.coursesByCode['6610010'].eligibilityStatus, 'locked');
  assert.equal(revertedState.coursesByCode['MANUAL_TEST'], undefined);

  // خروجی قالب بی‌نام چارت (بدون نام، شماره دانشجویی، معدل یا نمره پاس‌شده)
  const tpl = exportAnonymousCurriculumTemplate({
    curriculumReport: rep284,
    report107Index: idx107,
    universityId: 'kntu',
  });
  assert.equal(tpl.type, 'sarvestan_curriculum_template');
  assert.equal(tpl.blueprint284.studentId, '');
  assert.equal(tpl.blueprint284.fullName, '');
  assert.equal(tpl.blueprint284.gpa, null);
  assert.equal(tpl.blueprint284.passedUnits, 0);
  assert.equal(tpl.blueprint284.categories[0].courses[0].isPassed, false);
  assert.ok(tpl.resolvedRulesSnapshot?.rbc?.['6610010']);

  // ایمپورت قالب بی‌نام در دستگاه کاربر وب بدون اکستنشن و تیک دستی روی آن
  mem.clear();
  const importRes = await importAnonymousCurriculumTemplate(tpl);
  assert.equal(importRes.ok, true);
  assert.equal(importRes.hasRulesSnapshot, true);

  setCourseStatusOverride('5510001', 'passed');
  const anonState = buildCurriculumState(
    [],
    {},
    null,
    JSON.parse(storage.getItem('sarvestan_live_curriculum_report')),
    {
      report107Index: null,
      qrResolvedRules: JSON.parse(storage.getItem(QR_RESOLVED_RULES_KEY)),
    },
  );
  assert.equal(anonState.coursesByCode['5510001'].eligibilityStatus, 'passed');
  assert.equal(anonState.coursesByCode['5510002'].eligibilityStatus, 'available');
  assert.equal(anonState.coursesByCode['6610010'].eligibilityStatus, 'locked');
});
