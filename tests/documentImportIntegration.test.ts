import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Document, Paragraph, Packer } from 'docx';
import { apiApp } from '../src/server/api';
import { readDocument } from '../src/server/documentReader';
import { parseExamTextLocally, importCorrectionFile } from '../src/services/correctionMemoImport';
import { analyzeDocumentLocally } from '../src/services/documentAgent';
import { createDefaultCorrectionMemo } from '../src/services/correctionMemoModel';
import { collectPdfPageTexts } from '../src/services/correctionOcr';
import { readWithLocalReader } from '../src/services/localReader';

const lines = [
  'اختبار الفصل الأول السنة الرابعة متوسط',
  'التمرين الأول: (6 نقاط)',
  '1) ما دور الهضم؟ (2 ن)',
  'التمرين الثاني: (6 نقاط)',
  '1) فسر امتصاص الأغذية. (2 ن)',
  'الجزء الثاني: الوضعية الإدماجية: (8 نقاط)',
  'السياق: أحس الطفل بألم بعد تناوله الحليب.',
  'الوثيقة 1: رسم توضيحي.',
  'التعليمة: فسر سبب الألم واقترح حلا.',
];
const examText = lines.join('\n');

test('headings with colon before points preserve the situation and declared points', () => {
  const mapping = parseExamTextLocally(examText)!;
  assert.deepEqual(mapping.exercises.map(ex => ex.points), [6, 6, 8]);
  assert.match(mapping.situationText || '', /أحس الطفل بألم/);
  const analysis = analyzeDocumentLocally(examText);
  assert.deepEqual(analysis.exercises.map(ex => ex.points), [6, 6, 8]);
  assert.equal(analysis.pointsSum, 20);
  assert.match(analysis.situationText || '', /التعليمة: فسر سبب الألم/);
  assert.ok(analysis.detectedDocuments?.some(doc => doc.includes('الوثيقة 1')));
  assert.ok(!analysis.exercises[2].questions[0].text.includes('(8 نقاط)'));
});

test('real Word upload preserves the situation through both local API routes and import', async () => {
  const doc = new Document({ sections: [{ children: lines.map(line => new Paragraph(line)) }] });
  const bytes = await Packer.toBuffer(doc);
  const dataUrl = `data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,${bytes.toString('base64')}`;
  const server = apiApp.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('missing test server address');
  const base = `http://127.0.0.1:${address.port}`;
  const originalFetch = globalThis.fetch;
  try {
    const post = async (url: string, body: unknown) => {
      const result = await originalFetch(`${base}${url}`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
      assert.equal(result.status, 200);
      return result.json();
    };
    const payload = await post('/api/correction/analyze-source', { examType:'اختبار', attachments:[{name:'test.docx', mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document', dataUrl}] });
    const source = JSON.parse(payload.json);
    assert.match(source.situationText, /أحس الطفل بألم/);
    assert.deepEqual(source.exercises.map((ex: any) => ex.points), [6, 6, 8]);
    const agent = await post('/api/agent/read', { name:'test.docx', dataUrl, examType:'اختبار' });
    assert.match(agent.analysis.situationText, /التعليمة: فسر سبب الألم/);
    globalThis.fetch = (url, init) => originalFetch(String(url).startsWith('/') ? `${base}${url}` : url, init);
    const file = new File([bytes], 'test.docx', {type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
    const outcome = await importCorrectionFile({ file, dataUrl, examType:'اختبار', current:createDefaultCorrectionMemo() });
    assert.equal(outcome.extractedExercises, 2);
    assert.match(outcome.situationText || '', /أحس الطفل بألم/);
    assert.ok(outcome.detectedDocuments?.some(doc => doc.includes('الوثيقة 1')));
    assert.equal(outcome.data.exercises[0].declaredPoints, '6');
    assert.ok(outcome.data.integration.criteria.some(c => c.indicators.some(i => i.text.includes('أحس الطفل بألم'))));
    const viaAgent = await importCorrectionFile({ file, dataUrl, examType:'اختبار', current:createDefaultCorrectionMemo(), viaAgent:true });
    assert.match(viaAgent.situationText || '', /أحس الطفل بألم/);
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  }
});

test('textual PDF reader extracts the real Arabic sample', async () => {
  const bytes = await readFile('public/assets/aistudio/_______3_3af5b876.pdf');
  const result = readDocument({ buffer:bytes, name:'source.pdf' });
  assert.match(result.text, /السنة الثالثة متوسط/);
  assert.equal(result.needsVision, false);
});

test('mixed PDF keeps textual pages and OCRs scanned pages independently', async () => {
  const readable = 'نص عربي واضح للتمرين الأول يحتوي على جمل وأسئلة مفهومة مع تفاصيل علمية كثيرة تساعد على قراءة هذه الصفحة بطريقة صحيحة. '.repeat(2);
  const called: number[] = [];
  const result = await collectPdfPageTexts([readable, '', 'نص جزئي'], async page => {
    called.push(page);
    return page === 2 ? 'الوضعية الإدماجية: السياق والتعليمات.' : '';
  }, 1);
  assert.deepEqual(called, [2]);
  assert.match(result.text, /تمرين الأول/);
  assert.match(result.text, /الوضعية الإدماجية/);
  assert.match(result.text, /نص جزئي/);
  assert.equal(result.method, 'ocr');
  assert.deepEqual(result.unreadPages, [3]);
});

test('same filename and size do not reuse another file’s cached reading', async () => {
  const originalFetch = globalThis.fetch;
  const previousWindow = (globalThis as any).window;
  const previousDocument = (globalThis as any).document;
  let calls = 0;
  (globalThis as any).window = {};
  (globalThis as any).document = {};
  globalThis.fetch = async (_url, init) => {
    calls += 1;
    const body = JSON.parse(String(init?.body));
    const data = Buffer.from(body.dataUrl.split(',')[1], 'base64').toString();
    return new Response(JSON.stringify({ text:data, notes:[], needsVision:false }), {status:200});
  };
  try {
    const a = new File(['aaaa'], 'paper.docx');
    const b = new File(['bbbb'], 'paper.docx');
    assert.equal((await readWithLocalReader({name:a.name, blob:a})).text, 'aaaa');
    assert.equal((await readWithLocalReader({name:b.name, blob:b})).text, 'bbbb');
    assert.equal((await readWithLocalReader({name:a.name, blob:a})).text, 'aaaa');
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousWindow === undefined) delete (globalThis as any).window; else (globalThis as any).window = previousWindow;
    if (previousDocument === undefined) delete (globalThis as any).document; else (globalThis as any).document = previousDocument;
  }
});
