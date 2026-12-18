import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';

// شیم حداقلی localStorage برای اجرای ماژول‌های کلاینت در Node
if (typeof globalThis.localStorage === 'undefined') {
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
    clear: () => mem.clear(),
  };
}

let viteServer;
let g1;

test.before(async () => {
  viteServer = await createServer({
    root: path.resolve(process.cwd()),
    configFile: false,
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    logLevel: 'silent',
  });
  g1 = await viteServer.ssrLoadModule('/src/services/behestan/golestan1.js');
});

test.after(async () => {
  if (viteServer) await viteServer.close();
});

test('extractJsStringVar handles escaped single quotes without truncating', () => {
  const html = `<script>var xmlDat='<Root><row M2="x=\\'abc\\'" C1="101"/></Root>';</script>`;
  const out = g1.extractJsStringVar(html, 'xmlDat');
  assert.equal(out, `<Root><row M2="x='abc'" C1="101"/></Root>`);
});

test('buildXmlPriPrm only replaces term filter and keeps other defaults intact', () => {
  const xmlVarPri =
    '<root><N uqid="15" id="F43504" c="ترم دانشجو" f="4042" t="" />' +
    '<N uqid="810" id="F51886" c="نمایش نمره" f="2" t="" />' +
    '<N uqid="1078" id="F510810" c="امضاء کننده1" f="140" t="" /></root>';
  const out = g1.buildXmlPriPrm(xmlVarPri, '4051');
  assert.ok(out.includes('<N UQID="15" id="4" F="4051" T="4051"/>'));
  assert.ok(out.includes('<N UQID="810" id="6" F="2" T="2"/>'));
  assert.ok(out.includes('<N UQID="1078" id="10" F="140" T="140"/>'));
});

const harPath = path.resolve(process.cwd(), 'golestan.iust.ac.ir.har');
const hasIustHar = fs.existsSync(harPath);

test('real golestan.iust.ac.ir.har: F1802 comprehensive + finance + 423 + 78 + 428 + 272 all parse cleanly', { skip: !hasIustHar }, () => {
  const har = JSON.parse(fs.readFileSync(harPath, 'utf8'));
  const entries = har.log.entries;

  // 1. F1802 act=08 (profile, photo, 7 terms transcripts)
  const html365 = entries[365].response.content.text;
  const comp = g1.parseF1802Comprehensive(html365);
  assert.ok(comp.profile.fullName.includes('اسفندیار'));
  assert.equal(comp.profile.major, 'علوم کامپیوتر');
  assert.equal(comp.profile.gpa, '15.56');
  assert.equal(comp.profile.passedUnits, 102);
  assert.ok(comp.profile.photo && comp.profile.photo.startsWith('data:image/'));
  assert.equal(comp.transcripts.length, 7);
  assert.equal(comp.latestTermId, '4051');

  // 2. F1802 act=15 (finance + receipts)
  const html445 = entries[445].response.content.text;
  const det = g1.parseF1802TermDetail(html445, '4021');
  assert.equal(det.finance.totalDebtRial, 216830000);
  assert.equal(det.finance.totalDebtToman, 21683000);
  assert.equal(det.finance.status, 'بدهکار');
  assert.ok(det.transactions.length >= 2);
  assert.ok(det.courses.length >= 6);

  // 3. Report 423 (registration: courses, professors, multi-day schedule + rooms + exams)
  const xml423 = g1.extractJsStringVar(entries[694].response.content.text, 'xmlDat');
  const rep423 = g1.parseReport423Registration(xml423, '4051');
  assert.equal(rep423.termId, '4051');
  assert.equal(rep423.courses.length, 6);
  const optCourse = rep423.courses.find((c) => c.code === '1411109');
  assert.ok(optCourse);
  assert.equal(optCourse.units, 3);
  assert.equal(optCourse.daySlots.length, 2);
  assert.ok(optCourse.examDate.includes('۱۴۰۵'));
  assert.ok(rep423.exams.length >= 4);

  // 4. Report 78 (weekly schedule matrix)
  const xml78 = g1.extractJsStringVar(entries[871].response.content.text, 'xmlDat');
  const rep78 = g1.parseIustReport78(xml78, '4051');
  assert.ok(rep78.courses.length >= 4);

  // 5. Report 428 (final exams + debt)
  const xml428 = g1.extractJsStringVar(entries[1044].response.content.text, 'xmlDat');
  const rep428 = g1.parseIustReport428(xml428, '4051');
  assert.equal(rep428.exams.length, 6);
  assert.equal(rep428.debtRial, 216830000);

  // 6. Report 272 (full curriculum audit + historical passed courses & grades)
  const xml272 = g1.extractJsStringVar(entries[1212].response.content.text, 'xmlDat');
  const rep272 = g1.parseIustReport272(xml272);
  assert.ok(rep272.curriculumReport);
  assert.equal(rep272.curriculumReport.totalUnitsRequired, 139);
  assert.equal(rep272.curriculumReport.passedUnits, 102);
  assert.equal(rep272.curriculumReport.categories.length, 19);
  assert.ok(rep272.passedCourses.length >= 30);
});
