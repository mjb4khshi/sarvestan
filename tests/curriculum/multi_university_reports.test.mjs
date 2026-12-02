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

const {
  parseReport284Curriculum,
  parseReport272Curriculum,
  parseLivePrereqProgram,
} = await import('../../src/services/behestan/sharedReportParsers.js');
const { buildCurriculumState, resolveLivePrereq } = await import('../../src/services/curriculumEngine.js');
const { ELIGIBILITY_STATUS } = await import('../../src/services/curriculum/canonicalSchema.js');

function makeXmlBMt(rows) {
  const attrsToXml = (obj) =>
    Object.entries(obj)
      .map(([k, v]) => `${k}="${String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}"`)
      .join(' ');
  return `<Root>${rows.map((r) => `<row ${attrsToXml(r)} />`).join('')}</Root>`;
}

test('parseReport284Curriculum handles AUT L3 ranges and deduplicates same-named categories', () => {
  const makeCatRow = (title, minU) => ({
    C1: `<TR><TD>${title}</TD><TD>حداقل درس : 1</TD><TD>1</TD><TD>حداکثر</TD><TD>2</TD><TD>گذرانده</TD><TD>0</TD><TD>حداقل واحد</TD><TD>${minU}</TD><TD>حداکثر</TD><TD>${minU}</TD><TD>گذرانده</TD><TD>0</TD></TR>`,
  });
  const makeCourseRow = (code, name, units) => ({
    C1: `<TR><TD>${code}</TD><TD>${name}</TD><TD>${units}</TD><TD></TD><TD></TD><TD></TD><TD></TD><TD></TD><TD></TD><TD></TD></TR>`,
  });

  const repBsc = parseReport284Curriculum({
    BMt: makeXmlBMt([
      { B1: '40131001', B2: 'دانشجوی تست', L1: '17.25', L2: '60', L3: 'حداقل : 140 حداکثر : 142', L4: '3_1_110010_4011_4011', ...makeCatRow('عمومی', 2) },
      makeCourseRow('1100101', 'ادبیات فارسی', '2'),
      makeCatRow('عمومی', 2),
      makeCourseRow('1100102', 'اندیشه اسلامی ۱', '2'),
      makeCatRow('سرویس', 6),
      makeCourseRow('1200101', 'ریاضی عمومی ۱', '3'),
    ]),
  });

  assert.equal(repBsc.totalUnitsRequired, 140);
  assert.equal(repBsc.categories.length, 3);
  assert.equal(repBsc.categories[0].title, 'عمومی (۱)');
  assert.equal(repBsc.categories[1].title, 'عمومی (۲)');
  assert.equal(repBsc.categories[2].title, 'سرویس');

  const repMsc = parseReport284Curriculum({
    BMt: makeXmlBMt([
      { B1: '40331001', B2: 'دانشجوی ارشد', L1: '18', L2: '12', L3: 'حداقل : 32 حداکثر : 34', L4: '5_1_110010_4031_4031', ...makeCatRow('تخصصی اختیاری', 12) },
      makeCourseRow('1300101', 'یادگیری ماشین پیشرفته', '3'),
    ]),
  });
  assert.equal(repMsc.totalUnitsRequired, 32);
  assert.equal(repMsc.categories[0].title, 'تخصصی اختیاری');
});

test('parseReport272Curriculum parses SBU (272) birthDate, matched units, slash grades, and UT (1272) cleanup', () => {
  const sbuOutpar = {
    BMt: makeXmlBMt([
      { C1: '<TR><TD>تاریخ تولد : 1384/05/20</TD><TD>معدل کل : 18/25</TD><TD>دانشکده مهندسی</TD><TD>رشته کامپیوتر</TD></TR>' },
      { C1: '<TR><TD>واحد تطبیقی : 107 واحد از 136 واحد برنامه</TD><TD>واحد ناتمام : 16</TD><TD>واحد باقیمانده : 13</TD></TR>' },
      { C1: '<TR><TD>دروس پایه</TD><TD>1 درس از 2 درس برنامه</TD><TD>3 واحد از 6 تا 8 واحد برنامه</TD><TD>شماره</TD><TD>نام درس</TD></TR>' },
      { C1: '<TR><TD>11101</TD><TD>ریاضی ۱</TD><TD>3</TD><TD>مصوب</TD><TD></TD><TD></TD><TD>3</TD><TD>4011</TD><TD>19/5</TD><TD>پایه</TD></TR>' },
      { C1: '<TR><TD>11102</TD><TD>ریاضی ۲</TD><TD>3</TD><TD></TD><TD></TD></TR>' },
      { C1: '<TR><TD>نوع درس</TD><TD>واحد لازم</TD><TD>واحد گذرانده</TD></TR>' },
    ]),
  };

  const repSbu = parseReport272Curriculum(sbuOutpar, '272');
  assert.equal(repSbu.sourceReport, '272');
  assert.equal(repSbu.birthDate, '1384/05/20');
  assert.equal(repSbu.gpa, 18.25);
  assert.equal(repSbu.passedUnits, 107);
  assert.equal(repSbu.totalUnitsRequired, 136);
  assert.equal(repSbu.categories.length, 1);
  assert.equal(repSbu.categories[0].minCourses, 2);
  assert.equal(repSbu.categories[0].minUnits, 6);
  assert.equal(repSbu.categories[0].maxUnits, 8);
  assert.equal(repSbu.categories[0].courses[0].isPassed, true);
  assert.equal(repSbu.categories[0].courses[0].grade, 19.5);
  assert.equal(repSbu.categories[0].courses[1].isPassed, false);

  const utOutpar = {
    BMt: makeXmlBMt([
      { C1: '<TR><TD>واحد تطبیقی : 20 واحد از 140 واحد برنامه</TD></TR>' },
      { C1: '<TR><TD>دروس عمومی</TD><TD>0 درس از 0 درس برنامه</TD><TD>0 واحد از 0 واحد برنامه</TD></TR>' },
      { C1: '<TR><TD>دروس عمومی مشترک</TD><TD>1 درس از 5 درس برنامه</TD><TD>2 واحد از 10 واحد برنامه</TD></TR>' },
      { C1: '<TR><TD>22201</TD><TD>کارگاه تربیت بدنی</TD><TD>1</TD><TD>مصوب</TD><TD></TD><TD></TD><TD>1</TD><TD>4021</TD><TD>گذرانده</TD><TD>عمومی</TD></TR>' },
    ]),
  };
  const repUt = parseReport272Curriculum(utOutpar, '1272');
  assert.equal(repUt.sourceReport, '1272');
  assert.equal(repUt.categories.length, 1);
  assert.equal(repUt.categories[0].title, 'دروس عمومی مشترک');
  assert.equal(repUt.categories[0].courses[0].isPassed, true);
});

test('parseLivePrereqProgram parses prereq, coreq, equiv, conflict and builds reverse unlocks', () => {
  const graph = parseLivePrereqProgram({
    BMt: makeXmlBMt([
      {
        C3: '11101',
        C4: 'مبانی برنامه‌سازی',
        C5: '3',
        C6: '0',
        C7: 'پایه',
        C8: '',
      },
      {
        C3: '11102',
        C4: 'برنامه‌سازی پیشرفته',
        C5: '3',
        C6: '1',
        C7: 'اصلی',
        C8: '<TABLE><TR><TD>پیش نیاز</TD><TD>11101 مبانی برنامه‌سازی</TD></TR><TR><TD>هم نیاز</TD><TD>11103 کارگاه کامپیوتر</TD></TR><TR><TD>معادل</TD><TD>11199 مبانی و پیشرفته قدیم</TD></TR><TR><TD>متضاد</TD><TD>11198 برنامه‌سازی غیرمرتبط</TD></TR></TABLE>',
      },
    ]),
  }, '271');

  assert.equal(graph.sourceReport, '271');
  assert.equal(graph.byCode['11102'].units, 4);
  assert.deepEqual(graph.byCode['11102'].prereqs, [{ code: '11101', name: 'مبانی برنامه‌سازی' }]);
  assert.deepEqual(graph.byCode['11102'].coreqs, [{ code: '11103', name: 'کارگاه کامپیوتر' }]);
  assert.deepEqual(graph.byCode['11102'].equivalences, [{ code: '11199', name: 'مبانی و پیشرفته قدیم' }]);
  assert.deepEqual(graph.byCode['11102'].conflicts, [{ code: '11198', name: 'برنامه‌سازی غیرمرتبط' }]);
  assert.deepEqual(graph.byCode['11101'].unlocks, [{ code: '11102', name: 'برنامه‌سازی پیشرفته' }]);
});

test('buildCurriculumState uses livePrereqGraph to unlock courses via passed prereqs and live equivalences', () => {
  const report272 = {
    schemaVersion: 2,
    sourceReport: '272',
    totalUnitsRequired: 136,
    categories: [
      {
        title: 'دروس پایه',
        minCourses: 2,
        maxCourses: 2,
        passedCourses: 1,
        minUnits: 6,
        maxUnits: 6,
        passedUnits: 3,
        isOutside: false,
        courses: [
          { code: '11101', name: 'ریاضی ۱', units: 3, isPassed: false },
          { code: '11102', name: 'ریاضی ۲', units: 3, isPassed: false },
        ],
      },
    ],
    officialEquivalences: [],
    fetchedAt: Date.now(),
  };

  const livePrereqGraph = {
    sourceReport: '271',
    byCode: {
      '11101': {
        code: '11101',
        name: 'ریاضی ۱',
        units: 3,
        type: 'پایه',
        prereqs: [],
        coreqs: [],
        unlocks: [{ code: '11102', name: 'ریاضی ۲' }],
        equivalences: [{ code: '99101', name: 'ریاضی عمومی ۱ معادل' }],
        conflicts: [],
      },
      '11102': {
        code: '11102',
        name: 'ریاضی ۲',
        units: 3,
        type: 'پایه',
        prereqs: [{ code: '11101', name: 'ریاضی ۱' }],
        coreqs: [],
        unlocks: [],
        equivalences: [],
        conflicts: [],
      },
    },
    byName: { 'ریاضی ۱': '11101', 'ریاضی ۲': '11102' },
    fetchedAt: Date.now(),
  };

  assert.equal(resolveLivePrereq('11102', '', livePrereqGraph)?.prereqs[0]?.code, '11101');
  assert.equal(resolveLivePrereq('', 'ریاضی ۲', livePrereqGraph)?.code, '11102');

  const stateLocked = buildCurriculumState(
    [],
    { university: 'sbu' },
    null,
    report272,
    { universityId: 'sbu' },
    livePrereqGraph,
  );
  assert.equal(stateLocked.coursesByCode['11102'].status, ELIGIBILITY_STATUS.LOCKED);

  const stateUnlocked = buildCurriculumState(
    [{ code: '99101', name: 'ریاضی عمومی ۱ معادل', units: 3, termId: '4011', grade: '16', status: 'قبول' }],
    { university: 'sbu' },
    null,
    report272,
    { universityId: 'sbu' },
    livePrereqGraph,
  );
  assert.equal(stateUnlocked.coursesByCode['11101'].status, ELIGIBILITY_STATUS.PASSED);
  assert.equal(stateUnlocked.coursesByCode['11102'].status, ELIGIBILITY_STATUS.AVAILABLE);
});
