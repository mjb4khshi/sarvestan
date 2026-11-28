import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

// حل خودکار importهای بدون پسوند .js و ایزوله‌سازی وابستگی‌های UI در محیط Node
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier.includes('calendarHelper') &&
      context.parentURL?.startsWith('file://')
    ) {
      return {
        url: 'data:text/javascript,export function estimateCurrentBehestanTermId(){return "4051";}',
        shortCircuit: true,
      };
    }
    if (
      specifier.includes('roomUtils') &&
      context.parentURL?.startsWith('file://')
    ) {
      return {
        url: 'data:text/javascript,export function simplifyRoomName(s){return s;}',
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

import {
  parseProgramSignatureL4,
  parseRuleScopeC7,
  parseReport284Curriculum,
  parseReport107Rules,
  parseReport107Targets,
  normalizeRelType107,
  parseSingle107ControlText,
  buildReport107FilterXml,
} from '../../src/services/behestan/sharedReportParsers.js';
import {
  BEGIN_MARKER,
  END_MARKER,
  syncExtensionParsers,
} from '../../scripts/sync-extension-parsers.mjs';
import {
  LIVE_DATA_KEYS,
  REPORT_107_INDEX_KEY,
  QR_RESOLVED_RULES_KEY,
} from '../../src/constants/storageKeys.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');

function makeReport284SampleXml() {
  const rowHtml = (cells) =>
    `<TR>${cells.map((c) => `<TD>${c}</TD>`).join('')}</TR>`;

  const encodeAttr = (s) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const r1C1 = encodeAttr(
    `<TABLE>${rowHtml(['دروس عمومي', 'حداقل درس', '10', 'حداکثر درس', '12', 'تعداد درس گذرانده از برنامه', '4', 'حداقل واحد', '22.00', 'حداکثر واحد', '22.00', 'تعداد واحد گذرانده از برنامه', '8'])}</TABLE>`,
  );
  const r2C1 = encodeAttr(
    `<TABLE>${rowHtml(['5514001', 'معارف اسلامي 1', '2', 'معادل', '5514128', 'انديشه اسلامي 1', '2', '4041', 'قبول', 'عمومي', ''])}</TABLE>`,
  );
  const r3C1 = encodeAttr(
    `<TABLE>${rowHtml(['دروس پايه', 'حداقل درس', '8', 'حداکثر درس', '10', 'تعداد درس گذرانده از برنامه', '2', 'حداقل واحد', '24.00', 'حداکثر واحد', '26.00', 'تعداد واحد گذرانده از برنامه', '6'])}</TABLE>`,
  );
  const r4C1 = encodeAttr(
    `<TABLE>${rowHtml(['5712095', 'معادلات ديفرانسيل', '3', '', ''])}</TABLE>`,
  );
  const r5C1 = encodeAttr(
    `<TABLE>${rowHtml(['دروس تخصصي انتخابي', 'حداقل درس', '8', 'حداکثر درس', '12', 'تعداد درس گذرانده از برنامه', '0', 'حداقل واحد', '22.00', 'حداکثر واحد', '22.00', 'تعداد واحد گذرانده از برنامه', '0'])}</TABLE>`,
  );

  return {
    BMt: `<Root>
      <row B1="40412345" B2="دانشجوي نمونه" B4="دكتر راهنما" L1="19.44" L2="31" L3="142" L4="3_0_666056_4041_4041" C1="${r1C1}"/>
      <row C1="${r2C1}"/>
      <row C1="${r3C1}"/>
      <row C1="${r4C1}"/>
      <row C1="${r5C1}"/>
    </Root>`,
  };
}

function makeReport107SampleOutpar() {
  return {
    BMt: `<Root>
      <row BREAKORDER="1" B1="66" B2="مهندسي صنايع" R="1" C1="6660002" C2="روشهاي آماري" C3="3" C4="0" C5="اصلي" C6=" " C7=" " C8=" " C9=" " C10=" " C11=" " C12=" " C13=" " C14=" " C15=" " C16=" " C17=" " SEQ="1" SORT="1"/>
      <row BREAKORDER="1" B1="66" B2="مهندسي صنايع" R="1" C1=" " C2=" " C3=" " C4=" " C5="اصلي" C6="پيشنياز" C7="3_1_666000" C8="4031" C9="4031" C10="کليه برنامه ها" C11="5712094" C12="6660132" C13=" " C14=" " C15="رياضي عمومي 1, جبرخطي" C16="خير" C17=" "/>
      <row BREAKORDER="1" B1="66" B2="مهندسي صنايع" R="1" C1=" " C2=" " C3=" " C4=" " C5="اصلي" C6="پيشنياز" C7="3_0_666000" C8="4031" C9="4031" C10="کليه برنامه ها" C11=" " C12=" " C13=" " C14=" " C15="**درس فاقد پيش نياز براي نظام**" C16="خير" C17=" "/>
      <row BREAKORDER="1" B1="66" B2="مهندسي صنايع" R="1" C1="6660999" C2="مدلسازي پيشرفته" C3="3" C4="0" C5="تخصصي انتخابي" C6="پيشنياز" C7="3_0_666056" C8="4041" C9="4041" C10="" C11="1110203" C12="5712096" C13=" " C14=" " C15="درس1, درس2" C16="خير" C17="درس1: پيش نياز/ درس2: هم نياز با شرط اخذ نمره ردي در گذشته/ درس3: هم نياز با شرط اخذ نمره ردي در گذشته/ درس4: پيش نياز"/>
      <row BREAKORDER="1" B1="66" B2="مهندسي صنايع" R="1" C1=" " C2=" " C3=" " C4=" " C5="تخصصي انتخابي" C6="هم نياز" C7="3_0_666056" C8="4041" C9="4041" C10="" C11="6660105" C12=" " C13=" " C14=" " C15="كارگاه" C16="بله" C17=" "/>
      <row BREAKORDER="1" B1="66" B2="مهندسي صنايع" R="1" C1=" " C2=" " C3=" " C4=" " C5="تخصصي انتخابي" C6="معادل" C7="3_1_000000" C8="3111" C9="3111" C10="" C11="6660088" C12=" " C13=" " C14=" " C15="معادل قديمي" C16="خير" C17=" "/>
      <row BREAKORDER="1" B1="66" B2="مهندسي صنايع" R="1" C1=" " C2=" " C3=" " C4=" " C5="تخصصي انتخابي" C6="متضاد" C7="0_0_000000" C8="0" C9="0" C10="" C11="6660077" C12=" " C13=" " C14=" " C15="درس متضاد" C16="خير" C17=" "/>
      <row BREAKORDER="1" B1="66" B2="مهندسي صنايع" R="1" C1="6660777" C2="رساله" C3="6" C4="0" C5="تخصصي" C6="پيشنياز" C7="3_0_666056" C8="4031" C9="4031" C10="" C11="6660100" C12=" " C13=" " C14=" " C15="پيش نياز رساله" C16="بله" C17=" "/>
    </Root>`,
  };
}

test('parseProgramSignatureL4 parses Behestan L4 cleanly and rejects empty/wildcard', () => {
  const sig = parseProgramSignatureL4('3_0_666056_4041_4041');
  assert.deepEqual(sig, {
    raw: '3_0_666056_4041_4041',
    level: '3',
    shift: '0',
    programCode: '666056',
    deptCode: '666',
    facultyCode: '66',
    entryTerm: 4041,
    applyTerm: 4041,
  });

  assert.equal(parseProgramSignatureL4(''), null);
  assert.equal(parseProgramSignatureL4('3_0_000000_4041_4041'), null);
});

test('parseReport284Curriculum extracts L4, elective empty pool, official equiv, and unpassed course', () => {
  const parsed = parseReport284Curriculum(makeReport284SampleXml());
  assert.ok(parsed);
  assert.equal(parsed.schemaVersion, 2);
  assert.equal(parsed.studentId, '40412345');
  assert.equal(parsed.gpa, 19.44);
  assert.equal(parsed.passedUnits, 31);
  assert.equal(parsed.totalUnitsRequired, 142);
  assert.equal(parsed.programSignature.programCode, '666056');
  assert.equal(parsed.programSignature.facultyCode, '66');
  assert.equal(parsed.programSignature.entryTerm, 4041);

  assert.equal(parsed.categories.length, 3);

  const generalCat = parsed.categories[0];
  assert.equal(generalCat.courses.length, 1);
  assert.deepEqual(
    {
      code: generalCat.courses[0].code,
      isEquivalent: generalCat.courses[0].isEquivalent,
      equivCode: generalCat.courses[0].equivCode,
      termId: generalCat.courses[0].termId,
      isPassed: generalCat.courses[0].isPassed,
    },
    {
      code: '5514001',
      isEquivalent: true,
      equivCode: '5514128',
      termId: '4041',
      isPassed: true,
    },
  );
  assert.equal(parsed.officialEquivalences.length, 1);
  assert.equal(parsed.officialEquivalences[0].courseCode, '5514001');
  assert.equal(parsed.officialEquivalences[0].equivCode, '5514128');

  const baseCat = parsed.categories[1];
  assert.equal(baseCat.courses[0].code, '5712095');
  assert.equal(baseCat.courses[0].isPassed, false);

  const electiveCat = parsed.categories[2];
  assert.equal(electiveCat.isElectivePoolOnly, true);
  assert.equal(electiveCat.minCourses, 8);
  assert.equal(electiveCat.maxCourses, 12);
  assert.equal(electiveCat.minUnits, 22);
  assert.equal(electiveCat.courses.length, 0);
});

test('parseReport107Rules handles Carry-Forward, C6 normalization, Override, C16=خیر default PASS_REQUIRED, and slot C17', () => {
  const parsed = parseReport107Rules(makeReport107SampleOutpar(), { facultyCode: '66', fetchedAt: 1000 });
  assert.ok(parsed);
  const fac66 = parsed.faculties['66'];
  assert.ok(fac66);
  assert.equal(fac66.courseCount, 3);

  // درس اول: ۶۶۶۰۰۰۲ با ردیف اول خالی از قانون + دو ردیف Carry-Forward
  const statCourse = fac66.courses['6660002'];
  assert.ok(statCourse);
  assert.equal(statCourse.units, 3);
  assert.equal(statCourse.courseType, 'اصلی');
  assert.equal(statCourse.isElectiveCandidate, false);
  assert.equal(statCourse.rules.length, 2);

  const r1 = statCourse.rules[0];
  assert.equal(r1.relType, 'prereq');
  assert.deepEqual(r1.scope, {
    raw: '3_1_666000',
    level: '3',
    shift: '1',
    programCode: '666000',
    deptCode: '666',
    facultyCode: '66',
  });
  assert.equal(r1.entryTerm, 4031);
  assert.equal(r1.checkPassGrade, false);
  assert.equal(r1.strictNoWaiver, false);
  assert.deepEqual(r1.targets, [
    { slot: 1, code: '5712094', mode: 'PASS_REQUIRED' },
    { slot: 2, code: '6660132', mode: 'PASS_REQUIRED' },
  ]);

  const r2 = statCourse.rules[1];
  assert.equal(r2.relType, 'prereq');
  assert.equal(r2.isExplicitNone, true);
  assert.deepEqual(r2.targets, []);

  // درس دوم: تخصصی انتخابی با C17 اسلاتی (اسلات ۳ و ۴ خالی -> نادیده گرفته می‌شوند) + هم‌نیاز + معادل + متضاد
  const advCourse = fac66.courses['6660999'];
  assert.ok(advCourse);
  assert.equal(advCourse.isElectiveCandidate, true);
  assert.equal(advCourse.rules.length, 4);

  const compRule = advCourse.rules[0];
  assert.equal(compRule.controlMode, 'compound');
  assert.deepEqual(compRule.targets, [
    { slot: 1, code: '1110203', mode: 'PASS_REQUIRED' },
    { slot: 2, code: '5712096', mode: 'COREQ_ON_FAIL' },
  ]);
  assert.equal(advCourse.rules[1].relType, 'coreq');
  assert.equal(advCourse.rules[2].relType, 'equiv');
  assert.equal(advCourse.rules[3].relType, 'conflict');

  // درس سوم: C16="بله" -> STRICT_PASS_NO_WAIVER
  const thesis = fac66.courses['6660777'];
  assert.ok(thesis);
  assert.equal(thesis.rules[0].checkPassGrade, true);
  assert.equal(thesis.rules[0].strictNoWaiver, true);
  assert.deepEqual(thesis.rules[0].targets, [
    { slot: 1, code: '6660100', mode: 'STRICT_PASS_NO_WAIVER' },
  ]);
});

test('C17 helper covers partial slots (/ درس2: ...) and all past/fail control phrases', () => {
  assert.equal(normalizeRelType107('پيشنياز'), 'prereq');
  assert.equal(normalizeRelType107('هم نياز'), 'coreq');
  assert.equal(normalizeRelType107('معادل'), 'equiv');
  assert.equal(normalizeRelType107('متضاد'), 'conflict');

  assert.equal(parseSingle107ControlText('هم نياز با شرط اخذ نمره ردي در گذشته'), 'COREQ_ON_FAIL');
  assert.equal(parseSingle107ControlText('هم نياز با شرط اخذ درس در گذشته'), 'COREQ_ON_PREV_ATTEMPT');
  assert.equal(parseSingle107ControlText('اخذ درس در گذشته با نمره ردي'), 'PASSED_OR_FAILED_IN_PAST');

  const partial = parseReport107Targets(
    ['1110203', '5712096', '', ''],
    'prereq',
    false,
    '/ درس۲: هم نياز با شرط اخذ درس در گذشته',
  );
  assert.deepEqual(partial.targets, [
    { slot: 1, code: '1110203', mode: 'PASS_REQUIRED' },
    { slot: 2, code: '5712096', mode: 'COREQ_ON_PREV_ATTEMPT' },
  ]);

  const strictWithC16 = parseReport107Targets(
    ['1110203', '5712096', '', ''],
    'prereq',
    true,
    'درس1: پيش نياز/ درس2: اخذ درس در گذشته با نمره ردي',
  );
  assert.deepEqual(strictWithC16.targets, [
    { slot: 1, code: '1110203', mode: 'STRICT_PASS_NO_WAIVER' },
    { slot: 2, code: '5712096', mode: 'PASSED_OR_FAILED_IN_PAST' },
  ]);
  assert.deepEqual(parseRuleScopeC7(''), {
    raw: '0_0_000000',
    level: '0',
    shift: '0',
    programCode: '000000',
    deptCode: '000',
    facultyCode: '00',
  });
});

test('buildReport107FilterXml produces exact BMu (active + faculty id=12) and BMv XML', () => {
  const { facultyCode, bmuXml, bmvXml } = buildReport107FilterXml('۶۶');
  assert.equal(facultyCode, '66');
  assert.ok(bmuXml.includes('<N id="4" ft="2" fs="1" B="" Q="" A="" S="" M="1" F1="1"/>'));
  assert.ok(bmuXml.includes('<N id="12" ft="2" fs="1" B="B" Q="1" A="0" S="1" M="66" F1="66"/>'));
  assert.equal(bmvXml, '<Root><N id="4" ft="2" fs="0"/><N id="8" ft="2" fs="0"/></Root>');
  assert.throws(() => buildReport107FilterXml('abc'));
});

test('store merges Report 107 faculties, tracks TTL staleness/uni switch, and clears on logout', async () => {
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };

  const store = await import('../../src/services/behestan/store.js');
  const session = await import('../../src/services/behestan/session.js');

  session.setSelectedUniversity('kntu');
  store.clearLiveData();

  assert.deepEqual(store.getStaleOrMissingFaculties107(['66', '55']), ['66', '55']);

  const parsed107 = parseReport107Rules(makeReport107SampleOutpar(), {
    facultyCode: '66',
    fetchedAt: Date.now(),
  });
  store.mergeReport107Faculties(parsed107.faculties, 'kntu');
  assert.deepEqual(store.getStaleOrMissingFaculties107(['66', '55']), ['55']);

  // TTL expiration detection
  store.mergeReport107Faculties(
    {
      55: { fetchedAt: Date.now() - 8 * 24 * 60 * 60 * 1000, courses: { 5511001: { code: '5511001' } } },
    },
    'kntu',
  );
  assert.deepEqual(store.getStaleOrMissingFaculties107(['66', '55']), ['55']);
  assert.deepEqual(store.getStaleOrMissingFaculties107(['66', '55'], { force: true }), ['66', '55']);

  // Switching university invalidates cached 107 index for the new uni check
  assert.deepEqual(store.getStaleOrMissingFaculties107(['66'], { universityId: 'aut' }), ['66']);

  // QR resolved rules cleared on clearAllLive
  store.updatePart({ qrResolvedRules: { v: 1 } });
  assert.ok(LIVE_DATA_KEYS.includes(REPORT_107_INDEX_KEY));
  assert.ok(mem.has(REPORT_107_INDEX_KEY));
  assert.ok(mem.has(QR_RESOLVED_RULES_KEY));

  session.clearAllLive();
  assert.equal(mem.has(REPORT_107_INDEX_KEY), false);
  assert.equal(mem.has(QR_RESOLVED_RULES_KEY), false);
});

test('Extension interceptor embedded shared parsers are in sync and behave identically', () => {
  const syncStatus = syncExtensionParsers({ checkOnly: true });
  assert.equal(syncStatus.inSync, true, 'Run node scripts/sync-extension-parsers.mjs to sync parsers');

  const interceptorCode = fs.readFileSync(path.join(rootDir, 'public', 'behestanInterceptor.js'), 'utf8');
  const start = interceptorCode.indexOf(BEGIN_MARKER);
  const end = interceptorCode.indexOf(END_MARKER);
  assert.ok(start !== -1 && end > start);

  const block = interceptorCode.slice(start + BEGIN_MARKER.length, end);
  const ctx = {};
  vm.runInNewContext(`${block}\nthis.__exported = __SARVESTAN_SHARED_PARSERS__;`, ctx);

  const extParsers = ctx.__exported;
  assert.equal(typeof extParsers.parseReport284Curriculum, 'function');
  assert.equal(typeof extParsers.parseReport107Rules, 'function');

  const out284 = makeReport284SampleXml();
  const resEsm284 = parseReport284Curriculum(out284);
  const resExt284 = extParsers.parseReport284Curriculum(out284);
  resEsm284.fetchedAt = resExt284.fetchedAt = 12345;
  assert.deepEqual(JSON.parse(JSON.stringify(resExt284)), JSON.parse(JSON.stringify(resEsm284)));

  const out107 = makeReport107SampleOutpar();
  const resEsm107 = parseReport107Rules(out107, { facultyCode: '66', fetchedAt: 12345 });
  const resExt107 = extParsers.parseReport107Rules(out107, { facultyCode: '66', fetchedAt: 12345 });
  assert.deepEqual(JSON.parse(JSON.stringify(resExt107)), JSON.parse(JSON.stringify(resEsm107)));
});
