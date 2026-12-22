import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  hasExistingManualData,
  mergeManualWithLiveSnapshot,
} from '../../src/services/behestan/manualMerge.js';
import {
  saveManualCourseToSnapshot,
  deleteManualCourseFromSnapshot,
  deleteManualTermFromSnapshot,
  recomputeManualTranscripts,
  recomputeManualOverallStats,
  listChartCoursesForAutocomplete,
} from '../../src/services/behestan/manualTranscripts.js';
import { adaptTranscriptHistory } from '../../src/services/adapter/behestan2CurriculumAdapter.js';
import { buildCourseHistoryIndex } from '../../src/services/curriculum/transcriptClassifier.js';

test('manualMerge web and android files are byte-identical', () => {
  for (const rel of [
    'services/behestan/manualMerge.js',
    'services/behestan/manualTranscripts.js',
    'components/FreeProfileWizardModal.jsx',
    'components/ManualTranscriptModal.jsx',
    'screens/GradesScreen.jsx',
    'data/viewModel.js',
  ]) {
    assert.ok(
      fs.readFileSync(`src/${rel}`).equals(fs.readFileSync(`sarvestan-android/src/${rel}`)),
      `${rel} must be byte-identical between web and android`,
    );
  }
});

test('hasExistingManualData detects empty vs populated snapshots accurately', () => {
  assert.equal(hasExistingManualData(null), false);
  assert.equal(hasExistingManualData({ profile: {}, courses: [], schedule: {}, exams: {} }), false);
  assert.equal(hasExistingManualData({ profile: { universityName: 'دانشگاه نمونه' } }), true);
  assert.equal(hasExistingManualData({ schedule: { '4051': [{ name: 'ریاضی' }] } }), true);
});

test('mergeManualWithLiveSnapshot preserves manual non-empty fields and fills blanks from live', () => {
  const before = {
    profile: {
      fullName: 'دانشجوی آزاد',
      major: 'رشته دستی',
      birthDate: '',
      photo: '',
      gpa: '17.50',
      passedUnits: 60,
      university: 'custom',
      universityName: 'دانشگاه آزاد نمونه',
      isManualProfile: true,
    },
    schedule: {
      '4051': [{ id: 'm1', code: '101', name: 'درس دستی', hall: 'کلاس ۱۰' }],
    },
    exams: {
      '4051': [{ id: 'em1', code: '101', name: 'درس دستی', examDate: '1405/10/20' }],
    },
    courses: [{ termId: '4051', code: '101', name: 'درس دستی', units: 3 }],
    curriculumStats: { passedUnits: 60, totalUnits: 140 },
    curriculumReport: { categories: [{ title: 'دروس پایه', courses: [] }] },
  };
  const after = {
    profile: {
      fullName: 'نام سامانه',
      major: 'رشته سامانه',
      birthDate: '1383/02/15',
      photo: 'data:image/jpeg;base64,ABC',
      gpa: '16.00',
      passedUnits: 58,
      advisor: 'دکتر نمونه',
      university: 'iut',
      isLoggedIn: true,
    },
    schedule: {
      '4051': [
        { id: 'l1', code: '101', name: 'درس دستی', hall: 'کلاس سامانه' },
        { id: 'l2', code: '202', name: 'درس جدید سامانه', hall: 'کلاس ۲۰' },
      ],
      '4052': [{ id: 'l3', code: '303', name: 'ترم خالی', hall: 'کلاس ۳۰' }],
    },
    exams: {
      '4051': [
        { id: 'el1', code: '101', name: 'درس دستی', examDate: '1405/10/25' },
        { id: 'el2', code: '202', name: 'درس جدید سامانه', examDate: '1405/10/28' },
      ],
    },
    courses: [
      { termId: '4051', code: '101', name: 'درس دستی', units: 3 },
      { termId: '4051', code: '202', name: 'درس جدید سامانه', units: 3 },
    ],
    curriculumStats: { passedUnits: 58, totalUnits: 138, extraStat: 99 },
    curriculumReport: { categories: [{ title: 'چارت جدید', courses: [] }] },
  };

  const merged = mergeManualWithLiveSnapshot(before, after, 'iut');
  // Non-empty manual preserved
  assert.equal(merged.profile.fullName, 'دانشجوی آزاد');
  assert.equal(merged.profile.major, 'رشته دستی');
  assert.equal(merged.profile.gpa, '17.50');
  assert.equal(merged.profile.passedUnits, 60);
  // Empty fields filled from live
  assert.equal(merged.profile.birthDate, '1383/02/15');
  assert.equal(merged.profile.photo, 'data:image/jpeg;base64,ABC');
  assert.equal(merged.profile.advisor, 'دکتر نمونه');
  // Switched to real live university
  assert.equal(merged.profile.university, 'iut');
  assert.equal(merged.profile.isManualProfile, false);
  assert.equal(merged.profile.universityName, undefined);
  // Schedule/exams/courses keep manual & append non-duplicate live items
  assert.equal(merged.schedule['4051'].length, 2);
  assert.equal(merged.schedule['4051'][0].hall, 'کلاس ۱۰');
  assert.equal(merged.schedule['4051'][1].code, '202');
  assert.equal(merged.schedule['4052'].length, 1);
  assert.equal(merged.exams['4051'].length, 2);
  assert.equal(merged.exams['4051'][0].examDate, '1405/10/20');
  assert.equal(merged.courses.length, 2);
  // Curriculum chart preserved if manual already existed
  assert.equal(merged.curriculumReport.categories[0].title, 'دروس پایه');
  // Stats keep manual non-empty & fill new keys
  assert.equal(merged.curriculumStats.passedUnits, 60);
  assert.equal(merged.curriculumStats.extraStat, 99);

  // Manual custom photo is preserved in fill_empty mode
  const withCustomPhoto = mergeManualWithLiveSnapshot(
    { ...before, profile: { ...before.profile, photo: 'data:image/jpeg;base64,CUSTOM' } },
    after,
    'iut',
  );
  assert.equal(withCustomPhoto.profile.photo, 'data:image/jpeg;base64,CUSTOM');
});

test('Behestan JSON backup is never misclassified as manual profile even with stale manual session', async () => {
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
    clear: () => mem.clear(),
  };

  const sessionMod = await import('../../src/services/behestan/session.js');

  // Case 1: Stale manual session left over + restored Behestan profile JSON
  localStorage.setItem(
    'sarvestan_mobile_session',
    JSON.stringify({ authMode: 'manual', isLoggedIn: true, university: 'custom', universityName: 'قبلی' }),
  );
  localStorage.setItem('sarvestan_selected_university', 'custom');
  localStorage.setItem(
    'sarvestan_live_profile',
    JSON.stringify({ fullName: 'دانشجوی بهستان', studentId: '40100001', university: 'kntu' }),
  );
  assert.equal(sessionMod.isManualProfileSession(), false);
  assert.equal(sessionMod.getSelectedUniversity(), 'kntu');

  // Case 2: Genuine Free Profile restored from JSON/QR (isManualProfile: true)
  localStorage.clear();
  localStorage.setItem(
    'sarvestan_live_profile',
    JSON.stringify({ fullName: 'دانشجوی آزاد', isManualProfile: true, university: 'custom', universityName: 'دانشگاه نمونه' }),
  );
  assert.equal(sessionMod.isManualProfileSession(), true);
  assert.equal(sessionMod.getSelectedUniversity(), 'custom');
});

test('manualTranscripts handles terms, grades, stats, deletes, and feeds the curriculum chart', () => {
  let snap = { profile: { isManualProfile: true, university: 'custom' }, courses: [], transcripts: [] };

  // Add passed with numeric grade (Persian digits)
  Object.assign(snap, saveManualCourseToSnapshot(snap, {
    termId: '۱۴۰۴۱',
    course: { name: 'ریاضی عمومی ۱', code: '1100101', units: '۳', status: 'passed', grade: '۱۸' },
  }));
  // Add failed course with numeric grade < 10
  Object.assign(snap, saveManualCourseToSnapshot(snap, {
    termId: '4041',
    course: { name: 'فیزیک ۱', code: '1100102', units: 3, status: 'passed', grade: '8.5' },
  }));
  // Add emergency dropped course (excluded from GPA & passed/failed)
  Object.assign(snap, saveManualCourseToSnapshot(snap, {
    termId: '4041',
    course: { name: 'مبانی برنامه‌نویسی', code: '1100103', units: 3, status: 'dropped', grade: '' },
  }));
  // Add passed without grade (by name only — should still match chart via title index)
  Object.assign(snap, saveManualCourseToSnapshot(snap, {
    termId: '4042',
    course: { name: 'معادلات دیفرانسیل', code: '', units: 3, status: 'passed', grade: '' },
  }));
  // Add in-progress enrolled course
  Object.assign(snap, saveManualCourseToSnapshot(snap, {
    termId: '4051',
    course: { name: 'ساختمان داده', code: '1100201', units: 3, status: 'registered', grade: '' },
  }));

  assert.equal(snap.transcripts.length, 3);
  const t4041 = snap.transcripts.find((t) => t.termId === '4041');
  assert.equal(t4041.termGpa, '13.25'); // (18*3 + 8.5*3) / 6
  assert.equal(t4041.passedUnits, 3);
  assert.equal(t4041.registeredUnits, 6);
  assert.equal(t4041.droppedUnits, 3);

  const overall = recomputeManualOverallStats(snap.courses);
  assert.equal(overall.gpa, '13.25');
  assert.equal(overall.passedUnits, 6); // ریاضی ۱ + معادلات
  assert.equal(snap.profile.gpa, '13.25');
  assert.equal(snap.profile.passedUnits, 6);

  // Verify curriculum chart reads manual grades accurately (by code AND by course title)
  const history = adaptTranscriptHistory({ courses: snap.courses, profile: snap.profile });
  const titleIdx = new Map([['1100199', 'معادلات دیفرانسیل']]);
  const byCode = buildCourseHistoryIndex(history, null, titleIdx);
  assert.equal(byCode.get('1100101').isPassed, true);
  assert.equal(byCode.get('1100101').bestGrade, 18);
  assert.equal(byCode.get('1100102').isPassed, false);
  assert.equal(byCode.get('1100102').hasFailedAttempt, true);
  assert.equal(byCode.get('1100103').isPassed, false);
  assert.equal(byCode.get('1100103').hasFailedAttempt, false);
  assert.equal(byCode.get('1100199').isPassed, true);
  assert.equal(byCode.get('1100201').isEnrolled, true);

  // Autocomplete extracts unique courses from imported curriculum template
  const suggestions = listChartCoursesForAutocomplete({
    categories: [
      { title: 'پایه', courses: [{ code: '1100101', name: 'ریاضی عمومی ۱', units: 3 }, { code: '1100101', name: 'ریاضی عمومی ۱', units: 3 }] },
    ],
  });
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].code, '1100101');

  // Edit physics score from 8.5 -> 16 (flips failed -> passed)
  const phys = snap.courses.find((c) => c.code === '1100102');
  Object.assign(snap, saveManualCourseToSnapshot(snap, {
    termId: '4041',
    originalId: phys.id,
    course: { id: phys.id, name: 'فیزیک ۱', code: '1100102', units: 3, status: 'passed', grade: '16' },
  }));
  assert.equal(recomputeManualTranscripts(snap.courses).find((t) => t.termId === '4041').termGpa, '17.00');
  assert.equal(snap.profile.passedUnits, 9);

  // Delete course & delete entire term
  Object.assign(snap, deleteManualCourseFromSnapshot(snap, { termId: '4041', courseId: phys.id }));
  assert.equal(snap.courses.some((c) => c.code === '1100102'), false);
  Object.assign(snap, deleteManualTermFromSnapshot(snap, '4041'));
  assert.equal(snap.transcripts.some((t) => t.termId === '4041'), false);

  // Deleting the very last graded course clears computed GPA back to empty (or wizard baseline)
  let cleanSnap = { profile: { isManualProfile: true, university: 'custom', gpa: '' }, courses: [], transcripts: [], curriculumStats: {} };
  Object.assign(cleanSnap, saveManualCourseToSnapshot(cleanSnap, {
    termId: '4051',
    course: { name: 'درس تستی', units: 3, status: 'passed', grade: '12' },
  }));
  assert.equal(cleanSnap.profile.gpa, '12.00');
  assert.equal(cleanSnap.profile.passedUnits, 3);
  Object.assign(cleanSnap, deleteManualCourseFromSnapshot(cleanSnap, { termId: '4051', courseId: cleanSnap.courses[0].id }));
  assert.equal(cleanSnap.profile.gpa, '');
  assert.equal(cleanSnap.profile.passedUnits, undefined);
  assert.equal(cleanSnap.curriculumStats.gpa, undefined);

  // With wizard baseline GPA, deleting the last test course restores baseline
  let baseSnap = { profile: { isManualProfile: true, university: 'custom', gpa: '17.25', passedUnits: 64 }, courses: [], transcripts: [], curriculumStats: { gpa: 17.25, passedUnits: 64 } };
  Object.assign(baseSnap, saveManualCourseToSnapshot(baseSnap, {
    termId: '4051',
    course: { name: 'درس تستی', units: 3, status: 'passed', grade: '15' },
  }));
  assert.equal(baseSnap.profile.gpa, '15.00');
  Object.assign(baseSnap, deleteManualTermFromSnapshot(baseSnap, '4051'));
  assert.equal(baseSnap.profile.gpa, '17.25');
  assert.equal(baseSnap.profile.passedUnits, 64);
});

test('mergeManualWithLiveSnapshot preserves and merges manual transcripts', () => {
  const before = {
    profile: { fullName: 'دانشجو', isManualProfile: true },
    transcripts: [
      { termId: '4041', termGpa: '18.00', registeredUnits: 3, passedUnits: 3, courses: [{ code: '101', name: 'ریاضی', units: 3, grade: '18' }] },
    ],
  };
  const after = {
    profile: { fullName: 'نام سامانه' },
    transcripts: [
      { termId: '4041', termGpa: '17.00', registeredUnits: 6, passedUnits: 6, courses: [{ code: '101', name: 'ریاضی', units: 3, grade: '17' }, { code: '102', name: 'فیزیک', units: 3, grade: '16' }] },
      { termId: '4042', termGpa: '16.50', registeredUnits: 3, passedUnits: 3, courses: [{ code: '201', name: 'شیمی', units: 3, grade: '16.5' }] },
    ],
  };
  assert.equal(hasExistingManualData({ transcripts: before.transcripts }), true);
  const merged = mergeManualWithLiveSnapshot(before, after, 'iut');
  assert.equal(merged.transcripts.length, 2);
  const t4041 = merged.transcripts.find((t) => t.termId === '4041');
  assert.equal(t4041.termGpa, '18.00');
  assert.equal(t4041.courses.length, 2);
  assert.equal(t4041.courses[0].grade, '18');
  assert.equal(t4041.courses[1].code, '102');
});
