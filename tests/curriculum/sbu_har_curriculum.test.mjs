import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  parseReport272Curriculum,
  parseLivePrereqProgram,
} from '../../src/services/behestan/sharedReportParsers.js';
import { adaptBehestan2ToCanonical } from '../../src/services/adapter/behestan2CurriculumAdapter.js';
import { evaluateCurriculum } from '../../src/services/curriculum/eligibilityEngine.js';

const sbuHarPath = path.join(process.env.USERPROFILE || process.env.HOME || '', 'Desktop', 'sbu.har');
const hasSbuHar = fs.existsSync(sbuHarPath);

test('real sbu.har: parseReport272Curriculum + parseLivePrereqProgram + evaluateCurriculum filter completed & large elective categories', { skip: !hasSbuHar }, () => {
  const har = JSON.parse(fs.readFileSync(sbuHarPath, 'utf8'));
  let outpar272 = null;
  let outpar271 = null;

  for (const e of har?.log?.entries || []) {
    if (!e?.request?.url?.includes('ViewReport')) continue;
    const reqText = e?.request?.postData?.text || '';
    const fM = reqText.match(/"f"\s*:\s*"?(\d+)"?/);
    const formCode = fM?.[1];
    const resText = e?.response?.content?.text || '';
    if (!resText || resText.length < 100) continue;
    let parsed = null;
    try {
      parsed = JSON.parse(resText);
    } catch {
      continue;
    }
    if (formCode === '272' && parsed?.outpar?.BMt) outpar272 = parsed.outpar;
    if (formCode === '271' && parsed?.outpar?.BMt) outpar271 = parsed.outpar;
  }

  assert.ok(outpar272, 'Expected 272 outpar in sbu.har');
  assert.ok(outpar271, 'Expected 271 outpar in sbu.har');

  const rep272 = parseReport272Curriculum(outpar272, '272');
  const graph271 = parseLivePrereqProgram(outpar271, '271');

  assert.ok(rep272 && rep272.categories.length > 0);
  assert.ok(graph271 && Object.keys(graph271.byCode).length > 0);

  const canon = adaptBehestan2ToCanonical({
    curriculumReport: rep272,
    prereqGraph: graph271,
    profile: { university: 'sbu' },
    universityId: 'sbu',
  });

  const evalRes = evaluateCurriculum({
    ...canon,
    profile: { university: 'sbu' },
    options: { mode: 'current' },
  });

  // ۱. دسته‌های تکمیل‌شده و اختیاری پرجمعیت باید به‌درستی تگ بخورند
  const completedCats = evalRes.categories.filter((c) => c.isCompleted);
  const largeElectiveCats = evalRes.categories.filter((c) => c.isLargeElective);
  assert.ok(largeElectiveCats.length > 0, 'Expected at least one large elective category in SBU 272');

  // ۲. دروس اختیاری پرجمعیت نباید در لیست انتخاب واحد الزامی (available) بریزند
  const largeElectiveCodes = new Set(largeElectiveCats.flatMap((c) => (c.courses || []).map((x) => x.code)));
  const requiredOnlyCodes = new Set(
    evalRes.categories
      .filter((c) => !c.isOutside && !c.isCompleted && !c.isLargeElective)
      .flatMap((c) => (c.courses || []).map((x) => x.code)),
  );
  for (const av of evalRes.eligibilityBuckets.available) {
    if (largeElectiveCodes.has(av.code) && !requiredOnlyCodes.has(av.code)) {
      assert.fail(`Large elective course ${av.code} (${av.name}) leaked into available bucket`);
    }
  }
  for (const cat of completedCats) {
    for (const c of cat.courses || []) {
      if (!requiredOnlyCodes.has(c.code)) {
        assert.equal(
          evalRes.eligibilityBuckets.available.some((av) => av.code === c.code),
          false,
          `Completed category course ${c.code} (${c.name}) should not be in available bucket`,
        );
      }
    }
  }

  // ۳. دروس اختیاری باید در electivePool قرار گرفته باشند
  assert.ok(evalRes.electivePool.length > 0, 'Expected electivePool to contain unpassed large-elective courses');
  // ۴. گراف DAG پیش‌فرض نباید با ده‌ها درس اختیاری برنداشته منفجر شود
  assert.ok(Object.keys(evalRes.graph.nodes).length < largeElectiveCodes.size, 'DAG should exclude unpassed/unpinned large electives by default');
});
