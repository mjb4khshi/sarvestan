import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
        specifier.includes('classAlarms') ||
        specifier.includes('batMode') ||
        specifier.includes('appIcon')) &&
      context.parentURL?.startsWith('file://')
    ) {
      return {
        url: 'data:text/javascript,export function applyAnimationLevel(){} export function getAnimationLevel(){return "full";} export function requestWidgetSync(){} export async function rearmIfEnabled(){} export function resetBatMode(){} export function setAppIcon(){}',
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

test('Phase 4: computeTopologicalStages returns poster-compatible stage objects and buildCurriculumState decorates UI/Poster fields', async () => {
  const { storage } = makeMemStorage();
  globalThis.localStorage = storage;

  const engine = await import('../../src/services/curriculumEngine.js');
  const {
    buildCurriculumState,
    computeTopologicalStages,
    setCourseStatusOverride,
    addCustomCurriculumCourse,
    togglePinnedElective,
  } = engine;

  const curriculumReport = {
    schemaVersion: 2,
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
    officialEquivalences: [{ courseCode: '5510002', equivCode: '5510999', equivName: 'ریاضی عمومی ۲' }],
    categories: [
      {
        title: 'دروس پایه',
        minCourses: 2, maxCourses: 2, passedCourses: 1,
        minUnits: 6, maxUnits: 6, passedUnits: 3,
        isOutside: false, isElectivePoolOnly: false,
        courses: [
          { code: '5510001', name: 'ریاضی ۱', units: 3, isPassed: true, status: 'قبول', grade: 17.5, termId: '4041' },
          { code: '5510002', name: 'ریاضی ۲', units: 3, isPassed: false, status: '' },
        ],
      },
      {
        title: 'دروس تخصصی انتخابی',
        minCourses: 1, maxCourses: 2, passedCourses: 0,
        minUnits: 3, maxUnits: 6, passedUnits: 0,
        isOutside: false, isElectivePoolOnly: true,
        courses: [],
      },
    ],
  };

  const report107Index = {
    schemaVersion: 1,
    universityId: 'kntu',
    faculties: {
      55: {
        fetchedAt: Date.now(),
        courses: {
          5510001: { code: '5510001', name: 'ریاضی ۱', units: 3, rules: [] },
          5510002: {
            code: '5510002', name: 'ریاضی ۲', units: 3,
            rules: [{ relType: 'prereq', scope: { level: '3', shift: '0', programCode: '666056' }, entryTerm: 4041, applyTerm: 4041, targets: [{ slot: 1, code: '5510001', mode: 'PASS_REQUIRED' }] }],
          },
        },
      },
      66: {
        fetchedAt: Date.now(),
        courses: {
          669001: { code: '669001', name: 'هوش مصنوعی', units: 3, courseType: 'تخصصی انتخابی', isElectiveCandidate: true, rules: [] },
        },
      },
    },
  };

  const userCourses = [{ id: '1', name: 'ریاضی ۱', code: '5510001', grade: 17.5, passed: true, termId: '4041' }];
  const state1 = buildCurriculumState(userCourses, {}, null, curriculumReport, { report107Index });
  const c1 = state1.coursesByCode['5510001'];
  const c2 = state1.coursesByCode['5510002'];
  assert.equal(c1.gradeDisplay, '17.5');
  assert.equal(c2.prerequisites.length, 1);
  assert.equal(c2.prerequisites[0].code, '5510001');
  assert.equal(c2.equivInfo?.source, 'report284');
  assert.ok(Array.isArray(state1.userCourses));

  // Verify poster stage format
  const stages = computeTopologicalStages(state1.allCourses);
  assert.ok(stages.length >= 1 && stages.length <= 4);
  for (const st of stages) {
    assert.equal(typeof st.title, 'string');
    assert.equal(typeof st.desc, 'string');
    assert.ok(Array.isArray(st.courses));
  }

  // Verify non-destructive manual overrides & pinning
  setCourseStatusOverride('5510002', 'passed');
  addCustomCurriculumCourse({ code: '669999', name: 'آزمایشگاه تست', units: 1, categoryTitle: 'آزمایشگاه' });
  togglePinnedElective('669001');
  const state2 = buildCurriculumState(userCourses, {}, null, curriculumReport, { report107Index });
  assert.equal(state2.coursesByCode['5510002'].eligibilityStatus, 'passed');
  assert.equal(state2.coursesByCode['5510002'].isManualOverride, true);
  assert.ok(state2.coursesByCode['669999']);
  assert.ok(state2.pinnedElectives.find((e) => e.code === '669001'));
});

test('Phase 4: Web & Android UI/curriculum files are byte-identical and free of window.alert/confirm', () => {
  const pairs = [
    'src/services/curriculum/index.js',
    'src/services/curriculumEngine.js',
    'src/components/CurriculumGraphView.jsx',
    'src/components/CurriculumChartModal.jsx',
  ];
  for (const rel of pairs) {
    const webPath = path.join(rootDir, rel);
    const androidPath = path.join(rootDir, 'sarvestan-android', rel);
    assert.equal(fs.readFileSync(webPath, 'utf8'), fs.readFileSync(androidPath, 'utf8'), `Android parity mismatch for ${rel}`);
  }

  for (const uiRel of ['src/components/CurriculumGraphView.jsx', 'src/components/CurriculumChartModal.jsx']) {
    const src = fs.readFileSync(path.join(rootDir, uiRel), 'utf8');
    assert.equal(/(?:window\.)?\b(?:alert|confirm|prompt)\s*\(/.test(src), false, `Found blocking browser dialog in ${uiRel}`);
  }
});

test('Phase 4: passedUnits & enrolledUnits include electives/outside courses and rescue pending F1825 rows via schedule', async () => {
  const { storage } = makeMemStorage();
  globalThis.localStorage = storage;

  const { buildCurriculumState } = await import('../../src/services/curriculumEngine.js');

  const curriculumReport = {
    schemaVersion: 2,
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
    categories: [
      {
        title: 'دروس پایه و اصلی',
        minCourses: 4, maxCourses: 4, passedCourses: 2,
        minUnits: 36, maxUnits: 36, passedUnits: 28,
        isOutside: false, isElectivePoolOnly: false,
        courses: [
          { code: '6610001', name: 'درس مصوب ۲۸ واحدی', units: 28, isPassed: true, status: 'قبول', termId: '4041' },
          { code: '6610002', name: 'درس جاری اول', units: 4, isPassed: false, status: '' },
          { code: '6610003', name: 'درس جاری دوم', units: 4, isPassed: false, status: '' },
        ],
      },
      {
        title: 'دروس تخصصی انتخابی',
        minCourses: 2, maxCourses: 4, passedCourses: 1,
        minUnits: 6, maxUnits: 12, passedUnits: 3,
        isOutside: false, isElectivePoolOnly: true,
        courses: [],
      },
    ],
  };

  const report107Index = {
    schemaVersion: 1,
    universityId: 'kntu',
    faculties: {
      66: {
        fetchedAt: Date.now(),
        courses: {
          669001: { code: '669001', name: 'انتخابی پاس‌شده', units: 3, courseType: 'تخصصی انتخابی', isElectiveCandidate: true, rules: [] },
          669002: { code: '669002', name: 'انتخابی ترم جاری', units: 4, courseType: 'تخصصی انتخابی', isElectiveCandidate: true, rules: [] },
        },
      },
    },
  };

  // F1825 has 6610002 as enrolled, 6610003 as pending (missing regTypeRaw), 669001 passed (3u), 669002 enrolled (4u), and 5510088 outside enrolled (4u)
  const courses = [
    { code: '6610001', name: 'درس مصوب ۲۸ واحدی', units: 28, grade: 18, passed: true, termId: '4041' },
    { code: '669001', name: 'انتخابی پاس‌شده', units: 3, grade: 17, passed: true, termId: '4042' },
    { code: '6610002', name: 'درس جاری اول', units: 4, regStatus: 'registered', termId: '4051' },
    { code: '6610003', name: 'درس جاری دوم', units: 4, regStatus: 'unknown', status: '', termId: '4051' },
    { code: '669002', name: 'انتخابی ترم جاری', units: 4, regStatus: 'registered', termId: '4051' },
    { code: '5510088', name: 'عمومی خارج سرفصل', units: 4, regStatus: 'registered', termId: '4051' },
  ];
  const schedule = {
    4051: [
      { code: '6610003', name: 'درس جاری دوم', units: 4, termId: '4051', regStatus: 'registered', onSchedule: true },
    ],
  };

  const state = buildCurriculumState(courses, {}, null, curriculumReport, { report107Index, schedule });
  assert.equal(state.passedCredits, 31);
  assert.equal(state.enrolledCredits, 16);
  const enrolledBucketUnits = state.eligibilityBuckets.enrolled.reduce((s, c) => s + (c.units || 0), 0);
  const allCoursesEnrolledUnits = state.allCourses
    .filter((c) => c.eligibilityStatus === 'enrolled')
    .reduce((s, c) => s + (c.units || 0), 0);
  assert.equal(enrolledBucketUnits, 16);
  assert.equal(allCoursesEnrolledUnits, 16);
});
