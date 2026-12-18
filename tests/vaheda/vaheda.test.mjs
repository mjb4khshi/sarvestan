import test from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeFaText,
  checkStudentRestrictionMatch,
} from '../../src/vaheda/engine/offeringsSchema.js';
import { parseReport102Offerings } from '../../src/vaheda/adapters/kntuReport102Adapter.js';
import {
  applyOverridesToSection,
  makeConflictPairKey,
} from '../../src/vaheda/engine/vahedaStore.js';
import {
  slotsOverlap,
  detectScheduleConflicts,
  generateAutoSchedules,
  findEmergencySolutions,
} from '../../src/vaheda/engine/vahedaSolver.js';
import {
  encodeVahedaSharePayload,
  decodeVahedaSharePayload,
} from '../../src/vaheda/engine/shareLink.js';
import {
  buildInitialMatrixFromPrefs,
  computeAffinityMatch,
  updatePreferenceMatrix,
} from '../../src/vaheda/engine/recommenderMatrix.js';

const SAMPLE_REPORT_102_XML = `<Root>
  <row BREAKORDER="1" B1="57" B2="رياضي" B3="10" B4="رياضي" R="1" C1="5710101_11" C2="رياضي عمومي 1" C3="&lt;NOBR dir=&quot;ltr&quot;&gt;3&lt;/NOBR&gt;" C4="0" C7="60" C8="50" C9="0" C10="مختلط" C11="رضايي علي&lt;BR&gt;" C12="درس(ت): شنبه 09:00-10:30 مکان: كلاس 201، درس(ت): دوشنبه 09:00-10:30 مکان: كلاس 201" C13=" تاريخ: &lt;nobr dir=&quot;ltr&quot;&gt;1405/10/20&lt;/nobr&gt; ساعت: 08:00-10:00" C15="مجاز براي مقطع كارشناسي، دانشکده مهندسي عمران، " C16="بي اثر" C17="ندارد" C18="عادي" C19="حضوري" C25="مخصوص ورودي 404 عمران"/>
  <row BREAKORDER="1" B1="57" B2="رياضي" B3="10" B4="رياضي" R="2" C1="5710101_12" C2="رياضي عمومي 1" C3="&lt;NOBR dir=&quot;ltr&quot;&gt;3&lt;/NOBR&gt;" C4="0" C7="60" C8="40" C9="0" C10="مختلط" C11="محمدي سارا&lt;BR&gt;" C12="درس(ت): یکشنبه 10:30-12:00، درس(ت): سه شنبه 10:30-12:00" C13=" تاريخ: &lt;nobr dir=&quot;ltr&quot;&gt;1405/10/20&lt;/nobr&gt; ساعت: 08:00-10:00" C15="مجاز براي مقطع كارشناسي، دانشکده مهندسي صنايع، " C16="بي اثر" C17="ندارد" C18="عادي" C19="حضوري" C25=""/>
</Root>`;

test('parseReport102Offerings normalizes Arabic ي/ك, extracts notes, and filters faculty restrictions per section', () => {
  const dataset = parseReport102Offerings(SAMPLE_REPORT_102_XML, { termId: '4051', universityId: 'kntu' });
  assert.equal(dataset.sections.length, 2);

  const civilMath = dataset.sections[0];
  const ieMath = dataset.sections[1];

  // Arabic ي/ك normalized to Persian ی/ک
  assert.equal(civilMath.name, 'ریاضی عمومی 1');
  assert.equal(civilMath.professor, 'رضایی علی');
  assert.equal(civilMath.notes, 'مخصوص ورودی 404 عمران');
  assert.equal(civilMath.slots.length, 2);
  assert.equal(civilMath.slots[0].room, 'کلاس 201');
  assert.equal(civilMath.exam?.date, '1405/10/20');

  // Industrial Engineering student: section 11 (Civil only) blocked, section 12 (IE) allowed
  const ieProfile = { faculty: 'مهندسی صنایع', degree: 'کارشناسی' };
  assert.equal(checkStudentRestrictionMatch(civilMath, ieProfile).allowed, false);
  assert.equal(checkStudentRestrictionMatch(ieMath, ieProfile).allowed, true);
});

test('slotsOverlap respects even/odd week parity and manual overrides ignore conflicts', () => {
  const evenSlot = { day: 'sat', startMin: 540, endMin: 630, parity: 'even' };
  const oddSlot = { day: 'sat', startMin: 540, endMin: 630, parity: 'odd' };
  const allSlot = { day: 'sat', startMin: 600, endMin: 690, parity: 'all' };

  assert.equal(slotsOverlap(evenSlot, oddSlot), false);
  assert.equal(slotsOverlap(evenSlot, allSlot), true);

  const secA = { id: '1_01', code: '1', group: '01', name: 'درس الف', units: 3, slots: [allSlot], exam: null };
  const secB = { id: '2_01', code: '2', group: '01', name: 'درس ب', units: 3, slots: [allSlot], exam: null };

  assert.equal(detectScheduleConflicts([secA, secB]).hasHardConflict, true);
  assert.equal(
    detectScheduleConflicts([secA, secB], { ignoredConflictPairs: [makeConflictPairKey('1_01', '2_01')] }).hasHardConflict,
    false
  );

  // Manual slot override fixes conflict
  const patchedB = applyOverridesToSection(secB, {
    sectionPatches: { '2_01': { slots: [{ day: 'sun', startMin: 600, endMin: 690, parity: 'all' }] } },
  });
  assert.equal(patchedB._isPatched, true);
  assert.equal(detectScheduleConflicts([secA, patchedB]).hasHardConflict, false);
});

test('generateAutoSchedules ranks schedules by 5-question preferences (free day & morning)', () => {
  const allSections = [
    {
      id: '100_01', code: '100', group: '01', codeGroup: '100_01', name: 'ساختمان داده', units: 3, remaining: 10, professor: 'الف',
      slots: [{ day: 'thu', startMin: 900, endMin: 990, parity: 'all' }], exam: { date: '1405/10/10', startMin: 480, endMin: 600 },
    },
    {
      id: '100_02', code: '100', group: '02', codeGroup: '100_02', name: 'ساختمان داده', units: 3, remaining: 10, professor: 'ب',
      slots: [{ day: 'sat', startMin: 540, endMin: 630, parity: 'all' }], exam: { date: '1405/10/10', startMin: 480, endMin: 600 },
    },
  ];

  const plans = generateAutoSchedules({
    allSections,
    requiredCodes: ['100'],
    prefs: { timePreference: 'morning', preferredFreeDay: 'thu', dayCompactness: 'compact', maxUnits: 20 },
  });

  assert.equal(plans.length, 2);
  assert.equal(plans[0].sections[0].id, '100_02');
  assert.ok(plans[0].totalScore > plans[1].totalScore);
});

test('findEmergencySolutions returns Level 1 zero-ripple, Level 2 minimal-ripple (respecting locks), and Level 3 backup swap', () => {
  const c1_01 = { id: '1_01', code: '1', group: '01', codeGroup: '1_01', name: 'ریاضی', units: 3, remaining: 0, professor: 'الف', slots: [{ day: 'sat', startMin: 540, endMin: 630, parity: 'all' }], exam: null };
  const c1_02 = { id: '1_02', code: '1', group: '02', codeGroup: '1_02', name: 'ریاضی', units: 3, remaining: 5, professor: 'ب', slots: [{ day: 'sun', startMin: 540, endMin: 630, parity: 'all' }], exam: null };
  const c2_01 = { id: '2_01', code: '2', group: '01', codeGroup: '2_01', name: 'فیزیک', units: 3, remaining: 5, professor: 'ج', slots: [{ day: 'sun', startMin: 540, endMin: 630, parity: 'all' }], exam: null };
  const c2_02 = { id: '2_02', code: '2', group: '02', codeGroup: '2_02', name: 'فیزیک', units: 3, remaining: 5, professor: 'د', slots: [{ day: 'mon', startMin: 540, endMin: 630, parity: 'all' }], exam: null };
  const c3_01 = { id: '3_01', code: '3', group: '01', codeGroup: '3_01', name: 'معارف (ذخیره)', units: 2, remaining: 15, professor: 'ه', slots: [{ day: 'tue', startMin: 540, endMin: 630, parity: 'all' }], exam: null };

  // When c2_01 is unlocked -> Level 2 minimal-ripple moves c2_01 to c2_02 so c1_02 fits
  const solUnlocked = findEmergencySolutions({
    failedSectionId: '1_01',
    currentSections: [c1_01, c2_01],
    lockedSectionIds: [],
    allSections: [c1_01, c1_02, c2_01, c2_02, c3_01],
    backupCodes: ['3'],
  });
  assert.equal(solUnlocked.minimalRipple.length, 1);
  assert.equal(solUnlocked.minimalRipple[0].movedCourse.to.id, '2_02');
  assert.equal(solUnlocked.backupSwaps.length, 1);
  assert.equal(solUnlocked.backupSwaps[0].replacement.id, '3_01');

  // When c2_01 is LOCKED (already registered) -> Level 2 must NOT touch c2_01, falls back to Level 3 backup swap
  const solLocked = findEmergencySolutions({
    failedSectionId: '1_01',
    currentSections: [c1_01, c2_01],
    lockedSectionIds: ['2_01'],
    allSections: [c1_01, c1_02, c2_01, c2_02, c3_01],
    backupCodes: ['3'],
  });
  assert.equal(solLocked.minimalRipple.length, 0);
  assert.equal(solLocked.backupSwaps.length, 1);
});

test('encodeVahedaSharePayload and decodeVahedaSharePayload roundtrip cleanly', () => {
  const sections = [
    {
      id: '1110001_11',
      code: '1110001',
      group: '11',
      codeGroup: '1110001_11',
      name: 'ریاضیات مهندسی',
      units: 3,
      professor: 'دکتر احمدی',
      slots: [{ day: 'sat', startMin: 540, endMin: 630, parity: 'all', room: '307' }],
      exam: { date: '1405/10/23', startMin: 480, endMin: 630 },
    },
  ];
  const token = encodeVahedaSharePayload({ title: 'برنامه A', sender: 'محمدجواد', termId: '4051', sections });
  const decoded = decodeVahedaSharePayload(token);

  assert.equal(decoded.title, 'برنامه A');
  assert.equal(decoded.sender, 'محمدجواد');
  assert.equal(decoded.sections.length, 1);
  assert.equal(decoded.sections[0].name, 'ریاضیات مهندسی');
  assert.equal(decoded.sections[0].slots[0].room, '307');
  assert.equal(decoded.sections[0].exam.date, '1405/10/23');
});

test('prevents selecting two Maaref courses simultaneously unless manually overridden', () => {
  const m1 = { id: '551_01', code: '551', group: '01', name: 'اندیشه اسلامی 1', units: 2, slots: [{ day: 'sat', startMin: 540, endMin: 630, parity: 'all' }], exam: null };
  const m2 = { id: '552_01', code: '552', group: '01', name: 'انقلاب اسلامی', units: 2, slots: [{ day: 'sun', startMin: 540, endMin: 630, parity: 'all' }], exam: null };
  const pe = { id: '553_01', code: '553', group: '01', name: 'تربیت بدنی', units: 1, slots: [{ day: 'mon', startMin: 540, endMin: 630, parity: 'all' }], exam: null };

  const rep = detectScheduleConflicts([m1, m2]);
  assert.equal(rep.hasHardConflict, true);
  assert.equal(rep.ruleConflicts.length, 1);

  // Maaref + PE is allowed
  assert.equal(detectScheduleConflicts([m1, pe]).hasHardConflict, false);

  // Auto-scheduler will NOT combine two Maaref courses
  const plans = generateAutoSchedules({ allSections: [m1, m2], requiredCodes: ['551', '552'] });
  assert.equal(plans.length, 0);
});

test('recommenderMatrix updates user weights on thumbs-up/thumbs-down feedback', () => {
  const morningPlan = [
    { id: '1_01', code: '1', group: '01', name: 'درس صبحی', units: 3, remaining: 10, professor: 'دکتر الف', slots: [{ day: 'sat', startMin: 480, endMin: 570, parity: 'all' }], exam: { date: '1405/10/10', startMin: 480, endMin: 600 } },
  ];
  const initM = buildInitialMatrixFromPrefs({ timePreference: 'any' });
  const before = computeAffinityMatch(initM, morningPlan);
  const likedM = updatePreferenceMatrix(initM, morningPlan, 1);
  const afterLike = computeAffinityMatch(likedM, morningPlan);
  assert.ok(afterLike.matchPercent >= before.matchPercent);
  assert.ok(likedM.weights.morning > initM.weights.morning);

  const dislikedM = updatePreferenceMatrix(initM, morningPlan, -1);
  assert.ok(dislikedM.weights.morning < initM.weights.morning);
});
