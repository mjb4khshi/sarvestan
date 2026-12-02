import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import zlib from 'node:zlib';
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

test('Bug 2 & 4 regression: outsideProgramCourses excludes phantom 107 equivs and matched chart equivs, and meta separates outsidePassedUnits', async () => {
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
    officialEquivalences: [{ courseCode: '5514001', equivCode: '5514128', equivName: 'اندیشه اسلامی ۱' }],
    categories: [
      {
        title: 'دروس عمومی',
        minCourses: 1, maxCourses: 2, passedCourses: 1,
        minUnits: 2, maxUnits: 4, passedUnits: 2,
        isOutside: false, isElectivePoolOnly: false,
        courses: [
          { code: '5514001', name: 'معارف اسلامی ۱', units: 2, isPassed: true, status: 'قبول', equivCode: '5514128', termId: '4041' },
        ],
      },
    ],
  };

  // 21 catalog equivalents on 5514001 that the student NEVER took
  const phantomEquivTargets = Array.from({ length: 21 }, (_, i) => ({
    slot: 1,
    code: String(5514200 + i),
    mode: 'EQUIV',
  }));
  const fac55Courses = {
    5514001: {
      code: '5514001',
      name: 'معارف اسلامی ۱',
      units: 2,
      rules: [
        { relType: 'equiv', scope: { level: '3', shift: '0', programCode: '000000' }, entryTerm: 0, applyTerm: 0, targets: phantomEquivTargets.slice(0, 4) },
      ],
    },
  };
  for (let i = 0; i < 21; i++) {
    const eqCode = String(5514200 + i);
    fac55Courses[eqCode] = {
      code: eqCode,
      name: `معادل خیالی ${i + 1}`,
      units: 2,
      rules: [{ relType: 'equiv', scope: { level: '3', shift: '0', programCode: '000000' }, entryTerm: 0, applyTerm: 0, targets: [{ slot: 1, code: '5514001', mode: 'EQUIV' }] }],
    };
  }

  const report107Index = {
    schemaVersion: 1,
    universityId: 'kntu',
    faculties: {
      55: { fetchedAt: Date.now(), courses: fac55Courses },
    },
  };

  // Student passed 5514128 (matched onto 5514001) AND real outside course 4210115 (3 units)
  const courses = [
    { code: '5514128', name: 'اندیشه اسلامی ۱', units: 2, grade: 18, passed: true, termId: '4041' },
    { code: '4210115', name: 'آزمایشگاه خارج برنامه', units: 3, grade: 17, passed: true, termId: '4042' },
  ];

  const state = buildCurriculumState(courses, {}, null, curriculumReport, { report107Index });
  assert.deepEqual(state.outsideProgramCourses.map((c) => c.code), ['4210115']);
  assert.equal(state.inProgramPassedCredits, 2);
  assert.equal(state.outsidePassedCredits, 3);
  assert.equal(state.passedCredits, 5);
  assert.equal(state.totalTranscriptPassedCredits, 5);
  assert.equal(state.meta.passedUnits, 2);
  assert.equal(state.meta.outsidePassedUnits, 3);
  assert.equal(state.meta.totalTranscriptPassedUnits, 5);
});

test('Bug 3 regression: 213 electives filter Master/PhD levels & non-primary prefixes, preserve pinned in QR snapshot < 2800B gzipped', async () => {
  const { adaptBehestan2ToCanonical } = await import('../../src/services/adapter/behestan2CurriculumAdapter.js');
  const { evaluateCurriculum, buildResolvedRulesSnapshot } = await import('../../src/services/curriculum/index.js');

  const chartCourses = Array.from({ length: 30 }, (_, i) => ({
    code: String(6660001 + i),
    name: `درس تخصصی ${i + 1}`,
    units: 3,
    isPassed: i < 10,
    status: i < 10 ? 'قبول' : '',
  }));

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
      { title: 'دروس تخصصی', minCourses: 30, maxCourses: 30, passedCourses: 10, minUnits: 90, maxUnits: 90, passedUnits: 30, isOutside: false, isElectivePoolOnly: false, courses: chartCourses },
      { title: 'دروس تخصصی انتخابی', minCourses: 4, maxCourses: 6, passedCourses: 0, minUnits: 12, maxUnits: 18, passedUnits: 0, isOutside: false, isElectivePoolOnly: true, courses: [] },
    ],
  };

  const fac66Courses = {};
  for (const cc of chartCourses) {
    fac66Courses[cc.code] = { code: cc.code, name: cc.name, units: 3, courseType: 'تخصصی', isElectiveCandidate: false, rules: [] };
  }
  // 25 primary bachelor electives (6660101..6660125)
  for (let i = 0; i < 25; i++) {
    const code = String(6660101 + i);
    fac66Courses[code] = {
      code,
      name: `انتخابی کارشناسی ${i + 1}`,
      units: 3,
      courseType: 'تخصصی انتخابی',
      isElectiveCandidate: true,
      rules: [{ relType: 'prereq', scope: { level: '3', shift: '0', programCode: '666056' }, entryTerm: 4041, applyTerm: 4041, targets: [{ slot: 1, code: '6660001', mode: 'PASS_REQUIRED' }] }],
    };
  }
  // 40 Master's/PhD electives (level 4 / 6)
  for (let i = 0; i < 40; i++) {
    const code = String(6664001 + i);
    fac66Courses[code] = {
      code,
      name: `درس تحصیلات تکمیلی ${i + 1}`,
      units: 3,
      courseType: 'تخصصی انتخابی',
      isElectiveCandidate: true,
      rules: [{ relType: 'prereq', scope: { level: i % 2 === 0 ? '4' : '6', shift: '0', programCode: '666400' }, entryTerm: 4041, applyTerm: 4041, targets: [{ slot: 1, code: '6660001', mode: 'PASS_REQUIRED' }] }],
    };
  }
  // 148 secondary-prefix electives (6662/6684/6686/6688) with no level tag
  const otherPrefixes = ['6662', '6684', '6686', '6688'];
  for (let i = 0; i < 148; i++) {
    const pfx = otherPrefixes[i % otherPrefixes.length];
    const code = `${pfx}${String(100 + i).padStart(3, '0')}`;
    fac66Courses[code] = {
      code,
      name: `انتخابی گرایش دیگر ${i + 1}`,
      units: 3,
      courseType: 'تخصصی انتخابی',
      isElectiveCandidate: true,
      rules: [],
    };
  }

  const report107Index = {
    schemaVersion: 1,
    universityId: 'kntu',
    faculties: { 66: { fetchedAt: Date.now(), courses: fac66Courses } },
  };
  const overrides = { statusOverrides: {}, customCourses: [], pinnedElectiveCodes: ['6662100'] };
  const canon = adaptBehestan2ToCanonical({ curriculumReport, report107Index, profile: {} });

  const evalRes = evaluateCurriculum({ ...canon, curriculumOverrides: overrides });
  // Only 25 primary + 1 pinned = 26 in default electivePool; ZERO level 4/6 courses
  assert.equal(evalRes.electivePool.length, 26);
  assert.equal(evalRes.secondaryElectivePool.length, 147);
  assert.ok(!evalRes.electivePool.some((c) => c.code.startsWith('6664')));
  assert.ok(!evalRes.secondaryElectivePool.some((c) => c.code.startsWith('6664')));

  const qrSnap = buildResolvedRulesSnapshot({ blueprint: canon.blueprint, catalog: canon.catalog, profile: {}, overrides });
  assert.ok(qrSnap.rbc['6662100'], 'Pinned secondary elective must stay in rbc');
  assert.ok(!qrSnap.rbc['6662101'], 'Unpinned secondary electives should not duplicate into rbc');
  assert.equal(qrSnap.el, undefined, 'secondaryElectiveTuples (el) must be omitted to keep QR small');
  const bpEntry = qrSnap.rbc['6660001'];
  assert.ok(bpEntry && bpEntry.c === undefined && bpEntry.n === undefined && bpEntry.t === undefined, '284 blueprint course in rbc omits c, n, t');
  const primEntry = qrSnap.rbc['6660101'];
  assert.ok(primEntry && primEntry.n && primEntry.u, 'Primary elective outside 284 keeps n and u');
  const gzBytes = zlib.gzipSync(Buffer.from(JSON.stringify(qrSnap), 'utf8')).byteLength;
  assert.ok(gzBytes < 2500, `Expected 213-elective QR snapshot gzip < 2500B, got ${gzBytes}B`);

  // Verify destination QR decoding keeps primary + pinned electivePool
  const destCanon = adaptBehestan2ToCanonical({ curriculumReport, qrResolvedRules: qrSnap, profile: {} });
  const destRes = evaluateCurriculum({ ...destCanon, curriculumOverrides: overrides });
  assert.equal(destRes.electivePool.length, evalRes.electivePool.length);
  assert.ok(destRes.electivePool.every((c) => Boolean(c.name) && c.units > 0));
});

test('Phase 1.1 regression: cat.isOutside does not consume outsidePassedUnits, and What-If splits assumedInProgramUnits vs assumedOutsideUnits', async () => {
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
        title: 'دروس پایه',
        minCourses: 1, maxCourses: 2, passedCourses: 1,
        minUnits: 28, maxUnits: 28, passedUnits: 28,
        isOutside: false, isElectivePoolOnly: false,
        courses: [
          { code: '6660001', name: 'مبانی مهندسی', units: 28, isPassed: true, status: 'قبول', termId: '4041' },
          { code: '6660002', name: 'کارگاه تخصصی', units: 8, isPassed: false, status: 'در حال اخذ', termId: '4051' },
        ],
      },
      {
        title: 'دروس خارج از برنامه',
        minCourses: 0, maxCourses: 0, passedCourses: 1,
        minUnits: 0, maxUnits: 0, passedUnits: 3,
        isOutside: true, isElectivePoolOnly: false,
        courses: [
          { code: '4210115', name: 'فیزیک ۲', units: 3, isPassed: true, status: 'قبول', termId: '4042' },
        ],
      },
    ],
  };

  const courses = [
    { code: '6660001', name: 'مبانی مهندسی', units: 28, grade: 18, passed: true, termId: '4041' },
    { code: '4210115', name: 'فیزیک ۲', units: 3, grade: 16, passed: true, termId: '4042' },
    { code: '6660002', name: 'کارگاه تخصصی', units: 8, regStatus: 'registered', termId: '4051' },
    { code: '9910001', name: 'درس جاری خارج از برنامه', units: 8, regStatus: 'registered', termId: '4051' },
  ];

  const currentState = buildCurriculumState(courses, {}, null, curriculumReport, { mode: 'current' });
  assert.equal(currentState.inProgramPassedCredits, 28);
  assert.equal(currentState.outsidePassedCredits, 3);
  assert.equal(currentState.passedCredits, currentState.inProgramPassedCredits + currentState.outsidePassedCredits);
  assert.equal(currentState.passedCredits, 31);
  assert.equal(currentState.totalTranscriptPassedCredits, 31);
  assert.equal(currentState.enrolledCredits, 16);
  assert.equal(currentState.meta.inProgramEnrolledUnits, 8);
  assert.equal(currentState.meta.outsideEnrolledUnits, 8);

  const whatIfState = buildCurriculumState(courses, {}, null, curriculumReport, { mode: 'whatIfNextTerm' });
  assert.equal(whatIfState.assumedInProgramUnits, 8);
  assert.equal(whatIfState.assumedOutsideUnits, 8);
  assert.equal(whatIfState.meta.assumedPassedUnits, 16);
  assert.equal(whatIfState.inProgramPassedCredits, 36);
  assert.equal(whatIfState.outsidePassedCredits, 11);
  assert.equal(whatIfState.passedCredits, 47);
  assert.equal(whatIfState.passedCredits - currentState.passedCredits, currentState.enrolledCredits);
  assert.equal(whatIfState.remainingCredits, currentState.remainingCredits);
});

test('Section 4 regression: missing-284 course 6660255 (courseType=پایه, 3u) matches دروس پایه (minUnits=21, fixed=18u) and remainingCredits stays invariant in What-If', async () => {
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
        title: 'دروس پایه',
        minCourses: 6, maxCourses: 7, passedCourses: 5,
        minUnits: 21, maxUnits: 21, passedUnits: 18,
        isOutside: false, isElectivePoolOnly: false,
        courses: [
          { code: '6660001', name: 'ریاضی ۱', units: 18, isPassed: true, status: 'قبول', termId: '4041' },
        ],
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
          6660001: { code: '6660001', name: 'ریاضی ۱', units: 18, courseType: 'پایه', rules: [] },
          6660255: { code: '6660255', name: 'نظریه احتمال و کاربردها', units: 3, courseType: 'پایه', rules: [] },
        },
      },
    },
  };

  const courses = [
    { code: '6660001', name: 'ریاضی ۱', units: 18, grade: 17, passed: true, termId: '4041' },
    { code: '6660255', name: 'نظریه احتمال و کاربردها', units: 3, regStatus: 'registered', termId: '4051' },
    { code: '9910099', name: 'درس خارج از برنامه', units: 4, regStatus: 'registered', termId: '4051' },
  ];

  const currentState = buildCurriculumState(courses, {}, null, curriculumReport, { report107Index, mode: 'current' });
  const baseCat = currentState.categories.find((c) => c.name === 'دروس پایه');
  assert.ok(baseCat.courses.some((c) => c.code === '6660255' && c.matchedByCatalogType && c.inChart));
  assert.ok(!currentState.outsideProgramCourses.some((c) => c.code === '6660255'));
  assert.equal(currentState.inProgramEnrolledCredits, 3);
  assert.equal(currentState.outsideEnrolledCredits, 4);
  assert.equal(currentState.enrolledCredits, 7);
  assert.equal(currentState.remainingCredits, 0);

  const whatIfState = buildCurriculumState(courses, {}, null, curriculumReport, { report107Index, mode: 'whatIfNextTerm' });
  assert.equal(whatIfState.inProgramPassedCredits, 21);
  assert.equal(whatIfState.outsidePassedCredits, 4);
  assert.equal(whatIfState.passedCredits, 25);
  assert.equal(whatIfState.passedCredits - currentState.passedCredits, currentState.enrolledCredits);
  assert.equal(whatIfState.inProgramEnrolledCredits, 0);
  assert.equal(whatIfState.remainingCredits, currentState.remainingCredits);
});
