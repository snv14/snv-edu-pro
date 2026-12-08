import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Document, Packer, Paragraph, Table, TableCell, TableRow } from 'docx';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { repairExtractedArabic, looksFragmentedText } from '../src/services/arabicTextRepair';
import { pageItemsToText } from '../src/services/pdfTextLayout';
import { parseExamTextLocally, importCorrectionFile } from '../src/services/correctionMemoImport';
import { parseSituationTable } from '../src/services/teacherCorrectionParser';
import { readOfficeInBrowser, listZipEntries } from '../src/services/browserOfficeReader';
import { readWithLocalReader } from '../src/services/localReader';
import { readDocument } from '../src/server/documentReader';
import { closePdf } from '../src/services/correctionOcr';
import { createDefaultCorrectionMemo } from '../src/services/correctionMemoModel';
import {
  buildTutorSteps, createTutorSession, evaluateAnswer, setTutorLanguage, toInstruction, tutorNext, tutorReply, TutorSession,
} from '../src/services/correctionTutor';

const FIXTURE = 'tests/fixtures/correction-1am-term1.pdf';

async function fixtureText(): Promise<string> {
  const data = new Uint8Array(await readFile(FIXTURE));
  const task = getDocument({ data, isEvalSupported: false });
  const pdf = await task.promise;
  const pages: string[] = [];
  for (let index = 1; index <= pdf.numPages; index += 1) {
    const content = await (await pdf.getPage(index)).getTextContent();
    pages.push(pageItemsToText(content.items as any));
  }
  await closePdf(pdf as any);
  return pages.join('\n\n');
}

test('Arabic repair removes spacer dammas and restores broken lam-alef forms idempotently', () => {
  const broken = 'التمرين ُالثاني: (06نقاط)\nالجزءُالثاني:(08نقاط)\nاملادة: علوم\nاألولى متوسط\nالوضعية اإلدماجية\nتقسيم تالميذ القسم\nاالمالح املعدنية\n0,5لنه في نشاط';
  const repaired = repairExtractedArabic(broken);
  assert.match(repaired, /^التمرين الثاني: \(06نقاط\)/);
  assert.match(repaired, /الجزء الثاني:/);
  assert.match(repaired, /المادة: علوم/);
  assert.match(repaired, /الأولى متوسط/);
  assert.match(repaired, /الوضعية الإدماجية/);
  assert.match(repaired, /تلاميذ القسم/);
  assert.match(repaired, /الأملاح المعدنية/);
  assert.match(repaired, /0,5 ?لأنه/);
  assert.ok(!repaired.includes('\u064F'));
  assert.equal(repairExtractedArabic(repaired), repaired);
  // كلمات سليمة لا تُمس.
  const safe = 'استعمال كاملة الخالية مثال أعمال';
  assert.equal(repairExtractedArabic(safe), safe);
});

test('pdf.js layout joins Word-split Arabic glyph runs into readable lines', async () => {
  const text = await fixtureText();
  assert.match(text, /التمرين الأول: \(06 نقاط\)/);
  assert.match(text, /التمرين الثاني: \(06 نقاط\)/);
  assert.match(text, /الوضعية الإدماجية/);
  assert.match(text, /البروتينات/);
  assert.match(text, /البوتاسيوم/);
  assert.ok(!/\u064F/.test(text.split('\n').slice(6).join('\n')), 'no spacer damma left in the body');
});

test('closing a pdf.js 6 document never throws (it used to break every browser PDF read)', async () => {
  const task = getDocument({ data: new Uint8Array(await readFile(FIXTURE)), isEvalSupported: false });
  const pdf: any = await task.promise;
  assert.equal(typeof pdf.destroy, 'undefined');
  await closePdf(pdf);
  await closePdf({ numPages: 0, getPage: async () => null } as any);
});

test('server reader flags the fragmented Arabic PDF instead of returning it as good text', async () => {
  const result = readDocument({ buffer: await readFile(FIXTURE), name: 'correction.pdf' });
  assert.ok(result.quality.flags.includes('garbled'));
  assert.equal(result.needsVision, true);
  assert.ok(looksFragmentedText(result.text));
});

test('teacher correction with inline marks and situation table is parsed into the official memo', async () => {
  const mapping = parseExamTextLocally(await fixtureText())!;
  assert.equal(mapping.officialCorrection, true);
  assert.deepEqual(mapping.exercises.map(exercise => exercise.kind), ['exercise', 'exercise', 'integration']);
  assert.deepEqual(mapping.exercises.map(exercise => exercise.points), [6, 6, 8]);
  assert.equal(mapping.part1Points, 12);
  assert.equal(mapping.totalPoints, 20);
  const first = mapping.exercises[0];
  assert.deepEqual(first.questions.map(question => question.number), ['1', '2', '3']);
  assert.deepEqual(first.questions.map(question => question.points), [2, 1.5, 2.5]);
  assert.match(first.questions[0].expected || '', /البروتينات/);
  assert.match(first.questions[1].expected || '', /راتب الصيانة/);
  assert.ok(!/0,5/.test(first.questions[0].expected || ''), 'marks are removed from the answer text');
  assert.match(mapping.exercises[1].questions[0].expected || '', /ثاني أكسيد الكربون/);
  const integration = mapping.exercises[2];
  const [wajaha, tools, coherence] = integration.questions;
  assert.deepEqual(wajaha.indicators?.map(item => item.points), [0.25, 0.25, 0.25]);
  assert.deepEqual(tools.indicators?.map(item => item.points), [0.25, 0.25, 0.25]);
  assert.deepEqual(coherence.indicators?.map(item => item.points), [1.5, 3, 2]);
  assert.match(tools.indicators?.[0].text || '', /السند 01 و03/);
  assert.match(coherence.indicators?.[0].text || '', /البوتاسيوم/);
  assert.match(coherence.indicators?.[1].text || '', /الأمطار/);
  assert.match(coherence.indicators?.[2].text || '', /الأسمدة الطبيعية/);
  const situationSum = integration.questions.flatMap(question => question.indicators || []).reduce((sum, item) => sum + (item.points || 0), 0);
  assert.equal(situationSum, 8);
});

test('situation table also parses one-cell-per-line Word tables', () => {
  const rows = parseSituationTable([
    'الجزء الثاني: (08 نقاط)', 'التعليمات', 'المعايير', 'المؤشرات', 'العلامة',
    '1', 'الوجاهة', 'أن يحدد المشكلة', '0.25', '2ن',
    'استعمال أدوات المادة', 'استغلال السند 01', '0.25',
    'الانسجام', 'نقص البوتاسيوم', '1.5',
  ].join('\n'));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].wajaha.points, 0.25);
  assert.equal(rows[0].tools.text, 'استغلال السند 01');
  assert.equal(rows[0].coherence.points, 1.5);
  assert.equal(rows[0].total, 2);
});

test('the import fills exercises, answers and the situation criteria from the teacher correction', async () => {
  const text = await fixtureText();
  const file = new File([text], 'correction.txt', { type: 'text/plain' });
  const outcome = await importCorrectionFile({
    file, dataUrl: `data:text/plain;base64,${Buffer.from(text).toString('base64')}`, examType: 'اختبار', current: createDefaultCorrectionMemo('اختبار'),
  });
  assert.equal(outcome.data.part1DeclaredPoints, '12');
  assert.equal(outcome.data.integration.declaredPoints, '8');
  assert.deepEqual(outcome.data.exercises.map(exercise => exercise.declaredPoints), ['6', '6']);
  assert.match(outcome.data.exercises[0].label, /^التمرين الأول/);
  assert.ok(outcome.data.exercises[0].questions.every(question => question.expected.trim()));
  assert.deepEqual(outcome.data.integration.criteria[2].indicators.map(item => item.points), ['1.5', '3', '2']);
  assert.ok(!outcome.missing.some(item => item.includes('الوضعية')));
});

async function correctionDocx(): Promise<Buffer> {
  const cell = (text: string) => new TableCell({ children: [new Paragraph(text)] });
  const doc = new Document({ sections: [{ children: [
    new Paragraph('الجزء الأول: (12 نقطة)'),
    new Paragraph('التمرين الأول: (06 نقاط)'),
    new Paragraph('1- الطفل يحتاج أغذية النمو وهي البروتينات 0,5 لأنه في مرحلة النمو 0,5'),
    new Paragraph('2- العوامل: العمر، النشاط، الجنس 1,5'),
    new Paragraph('التمرين الثاني: (06 نقاط)'),
    new Paragraph('1- النبات يحتاج الضوء والماء والأملاح المعدنية 3'),
    new Paragraph('الجزء الثاني: (08 نقاط)'),
    new Paragraph('الوضعية الإدماجية:'),
    new Table({ rows: [
      new TableRow({ children: [cell('التعليمات'), cell('المعايير'), cell('المؤشرات'), cell('العلامة')] }),
      new TableRow({ children: [cell('1'), cell('الوجاهة'), cell('أن يحدد المشكلة'), cell('0.25')] }),
      new TableRow({ children: [cell(''), cell('استعمال أدوات المادة'), cell('استغلال السند 01'), cell('0.25')] }),
      new TableRow({ children: [cell(''), cell('الانسجام'), cell('نقص عنصر البوتاسيوم'), cell('1.5')] }),
    ] }),
  ] }] });
  return Packer.toBuffer(doc);
}

test('Word files are read inside the browser when the platform API is unavailable (static hosting)', async () => {
  const bytes = await correctionDocx();
  assert.ok(listZipEntries(new Uint8Array(bytes)).some(entry => entry.name === 'word/document.xml'));
  const text = await readOfficeInBrowser(new Uint8Array(bytes), 'correction.docx');
  assert.match(text, /التمرين الأول/);
  assert.match(text, /الوجاهة/);

  const originalFetch = globalThis.fetch;
  let apiCalls = 0;
  globalThis.fetch = (async () => { apiCalls += 1; return new Response('<!doctype html>', { status: 404 }); }) as typeof fetch;
  try {
    const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const file = new File([bytes], 'correction.docx', { type: mime });
    const outcome = await importCorrectionFile({
      file, dataUrl: `data:${mime};base64,${bytes.toString('base64')}`, examType: 'اختبار', current: createDefaultCorrectionMemo('اختبار'),
    });
    assert.equal(apiCalls, 0, 'no server round-trip is needed for Word');
    assert.deepEqual(outcome.data.exercises.map(exercise => exercise.declaredPoints), ['6', '6']);
    assert.equal(outcome.data.exercises[0].questions[0].points, '1');
    assert.match(outcome.data.exercises[0].questions[0].expected, /البروتينات/);
    assert.equal(outcome.data.integration.criteria[0].indicators[0].points, '0.25');
    assert.match(outcome.data.integration.criteria[2].indicators[0].text, /البوتاسيوم/);

    const read = await readWithLocalReader({ name: 'correction.docx', mimeType: mime, blob: new Blob([bytes], { type: mime }) });
    assert.equal(read.method, 'text');
    assert.match(read.text, /الانسجام/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

async function tutorData() {
  const text = await fixtureText();
  const file = new File([text], 'correction.txt', { type: 'text/plain' });
  return (await importCorrectionFile({
    file, dataUrl: `data:text/plain;base64,${Buffer.from(text).toString('base64')}`, examType: 'اختبار', current: createDefaultCorrectionMemo('اختبار'),
  })).data;
}

const tutorTexts = (session: TutorSession) => session.messages.filter(message => message.role === 'tutor').map(message => message.text).join('\n');

test('tutor builds one step per question and one per situation instruction', async () => {
  const steps = buildTutorSteps(await tutorData());
  assert.equal(steps.filter(step => step.kind === 'question').length, 4);
  assert.equal(steps.filter(step => step.kind === 'situation').length, 3);
  assert.match(steps[4].prompt, /التعليمة 1: حدّد المشكلة/);
  assert.match(steps[4].methodHint || '', /السند 01 و03/);
  assert.equal(toInstruction('ان يقترح حلين للرجل'), 'اقترح حلين للرجل');
});

test('tutor asks first, praises correct answers with the reason, and never shows raw marks', async () => {
  let session = createTutorSession(await tutorData());
  assert.equal(session.phase, 'ask');
  assert.ok(!/البروتينات/.test(tutorTexts(session)), 'nothing is revealed before the student answers');
  session = tutorReply(session, 'الطفل يحتاج البروتينات للنمو والرياضي يحتاج السكريات والدهون للطاقة');
  const praise = session.messages[session.messages.length - 1];
  assert.equal(praise.tone, 'praise');
  assert.match(praise.text, /لماذا هذا صحيح/);
  assert.match(praise.text, /فكرة أساسية/);
  assert.equal(session.phase, 'next');
  session = tutorNext(session);
  assert.match(session.messages[session.messages.length - 1].text, /السؤال 2/);
  assert.ok(!/[0-9]+[.,][0-9]+|نقاط|نقطة/.test(tutorTexts(session)), 'marks are tied to ideas, not shown as numbers');
});

test('tutor gives a Socratic hint, then a clearer hint, then a simple explanation with a daily-life example', async () => {
  let session = createTutorSession(await tutorData());
  session = tutorNext(tutorReply(session, 'الطفل يحتاج البروتينات للنمو والرياضي يحتاج السكريات للطاقة'));
  session = tutorNext(tutorReply(session, 'الطفل راتب النمو والرياضي راتب العمل والبالغ في راحة راتب الصيانة'));
  // السؤال 3: العوامل
  session = tutorReply(session, 'العمر والنشاط والجنس');
  let last = session.messages[session.messages.length - 1];
  assert.equal(last.tone, 'hint');
  assert.match(last.text, /🤔/);
  assert.match(last.text, /العمر، النشاط، الجنس/);
  session = tutorReply(session, 'لا أعرف');
  last = session.messages[session.messages.length - 1];
  assert.equal(last.tone, 'hint');
  assert.match(last.text, /تبدأ بـ/);
  session = tutorReply(session, 'لا أعرف');
  const explain = session.messages.filter(message => message.tone === 'explain').pop()!;
  assert.match(explain.text, /الظروف المناخية/);
  assert.match(explain.text, /🏠/);
  const summary = session.messages.filter(message => message.tone === 'summary').pop()!;
  assert.match(summary.text, /الفكرة المفتاحية في التمرين الأول/);
});

test('tutor switches to Algerian darija on request and accumulates partial answers across attempts', async () => {
  let session = createTutorSession(await tutorData());
  session = setTutorLanguage(session, 'darija');
  session = tutorReply(session, 'الطفل يحتاج البروتينات للنمو');
  assert.match(session.messages[session.messages.length - 1].text, /بداية مليحة|عاود جرّب/);
  session = tutorReply(session, 'الرياضي يحتاج الغلوسيدات والدسم للطاقة');
  assert.equal(session.messages[session.messages.length - 1].tone, 'praise');
  const step = session.steps[0];
  assert.equal(evaluateAnswer('ما نعرفش', step).verdict, 'unknown');
});
