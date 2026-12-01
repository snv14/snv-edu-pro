import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import {
  CORRECTION_ACCEPT,
  detectCorrectionFormat,
  htmlToText,
  isSupportedCorrectionFormat,
  rtfToText,
  textFromLocalFormat,
} from '../src/services/correctionFileFormats';
import {
  extractLegacyDocText,
  extractOpenDocumentText,
  extractPptxText,
  extractXlsxText,
} from '../src/server/attachmentText';
import { readDocument } from '../src/server/documentReader';
import { createDefaultCorrectionMemo } from '../src/services/correctionMemoModel';
import { syncQuestionRubrics } from '../src/services/correctionMemoLocalAnswers';

/** حزمة ZIP صغيرة (Deflate) لاختبار قراءة المستندات المكتبية دون ملفات ثابتة. */
function buildZip(entries: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const raw = Buffer.from(content, 'utf8');
    const data = deflateRawSync(raw);
    const nameBuffer = Buffer.from(name, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    locals.push(local, nameBuffer, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuffer);
    offset += local.length + nameBuffer.length + data.length;
  }
  const centralBuffer = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(centralBuffer.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuffer, end]);
}

test('مذكرة التصحيح تقبل كل صيغ الورقة الشائعة وترفض غيرها', () => {
  for (const name of ['sujet.pdf', 'sujet.docx', 'sujet.doc', 'sujet.odt', 'sujet.rtf', 'sujet.pptx', 'sujet.odp', 'sujet.xlsx', 'sujet.ods', 'sujet.html', 'sujet.htm', 'sujet.txt', 'sujet.md', 'sujet.csv', 'photo.JPG', 'scan.png', 'scan.webp', 'scan.bmp']) {
    assert.ok(isSupportedCorrectionFormat(name), `يجب قبول ${name}`);
  }
  assert.equal(isSupportedCorrectionFormat('virus.exe'), false);
  assert.equal(isSupportedCorrectionFormat('archive.zip'), false);
  // اسم بلا امتداد مع نوع MIME معروف
  assert.equal(detectCorrectionFormat('صورة', 'image/jpg')?.kind, 'image');
  assert.equal(detectCorrectionFormat('devoir', 'text/rtf')?.kind, 'rtf');
  assert.ok(CORRECTION_ACCEPT.includes('.odt') && CORRECTION_ACCEPT.includes('.pptx') && CORRECTION_ACCEPT.includes('.rtf'));
});

test('RTF العربي (\\uN و\\\'hh بترميز 1256) يُحوَّل إلى نص سليم', () => {
  const rtf = "{\\rtf1\\ansi\\ansicpg1256\\deff0{\\fonttbl{\\f0 Arial;}}\\uc1 \\u1575?\\u1604?\\u1578?\\u1605?\\u1585?\\u1610?\\u1606? \\'c7\\'e1\\'c3\\'e6\\'e1\\par 1) \\u1593?\\u1585?\\u1601? (2 \\u1606?)\\par}";
  const text = rtfToText(rtf);
  assert.ok(text.includes('التمرين الأول'), text);
  assert.ok(text.includes('1) عرف (2 ن)'), text);
  assert.ok(!text.includes('Arial'));
});

test('HTML يحافظ على الأسطر والفقرات ويفك الكيانات', () => {
  const text = htmlToText('<html><head><style>p{}</style></head><body><h2>التمرين الأول</h2><p>1) عرّف&nbsp;التنفس. (2 ن)</p><script>x()</script></body></html>');
  assert.equal(text, 'التمرين الأول\n1) عرّف التنفس. (2 ن)');
});

test('ODT وPPTX وXLSX تُقرأ محليًا على الخادم', () => {
  const odt = buildZip({
    'mimetype': 'application/vnd.oasis.opendocument.text',
    'content.xml': '<office:document-content><office:body><office:text><text:h>التمرين الأول:</text:h><text:p>1) عرّف<text:s/>الهضم. (3 ن)</text:p></office:text></office:body></office:document-content>',
  });
  const odtText = extractOpenDocumentText(odt.toString('base64'));
  assert.ok(odtText.includes('التمرين الأول:\n1) عرّف الهضم. (3 ن)'), odtText);

  const pptx = buildZip({
    'ppt/slides/slide2.xml': '<p:sld><a:p><a:r><a:t>2) فسّر النتيجة. (4 ن)</a:t></a:r></a:p></p:sld>',
    'ppt/slides/slide1.xml': '<p:sld><a:p><a:r><a:t>التمرين الأول:</a:t></a:r></a:p></p:sld>',
  });
  const pptxText = extractPptxText(pptx.toString('base64'));
  assert.ok(pptxText.indexOf('التمرين الأول') < pptxText.indexOf('فسّر'), pptxText);

  const xlsx = buildZip({
    'xl/sharedStrings.xml': '<sst><si><t>التمرين الأول:</t></si><si><t>1) اذكر دور الرئتين.</t></si></sst>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>2</v></c></row></sheetData></worksheet>',
  });
  const xlsxText = extractXlsxText(xlsx.toString('base64'));
  assert.equal(xlsxText, 'التمرين الأول:\n1) اذكر دور الرئتين. 2');

  const read = readDocument({ buffer: odt, name: 'devoir.odt' });
  assert.equal(read.format, 'office');
  assert.ok(read.text.includes('الهضم'));
});

test('Word القديم (.doc) يُقرأ تقريبيًا من مقاطع UTF-16 مع تنبيه بالمراجعة', () => {
  const header = Buffer.alloc(512);
  header.writeUInt32LE(0xe011cfd0, 0);
  header.writeUInt32LE(0xe11ab1a1, 4);
  const body = Buffer.from('التمرين الأول:\r1) عرّف التنفس الخلوي. (2 ن)\r', 'utf16le');
  const doc = Buffer.concat([header, Buffer.from([0, 0, 1, 2]), body, Buffer.alloc(64)]);
  const text = extractLegacyDocText(doc);
  assert.ok(text.includes('التمرين الأول:'), text);
  assert.ok(text.includes('عرّف التنفس الخلوي'), text);
  const read = readDocument({ buffer: doc, name: 'ancien.doc' });
  assert.equal(read.format, 'doc');
  assert.ok(read.notes.some(note => note.includes('تقريبية')));
});

test('ملفات RTF وMarkdown وHTML وCSV تملأ قالب المذكرة محليًا', async () => {
  const { importCorrectionFile, readFileAsDataUrl } = await import('../src/services/correctionMemoImport');
  const lines = ['التمرين الأول: (10 نقاط)', '1) عرّف التنفس. (4 ن)', '2) فسّر دور الرئتين. (6 ن)', 'التمرين الثاني: (10 نقاط)', '1) اذكر مراحل الهضم. (10 ن)'];
  const files: File[] = [
    new File([`# فرض\n\n${lines.join('\n')}`], 'devoir.md', { type: '' }),
    new File([`<html><body>${lines.map(line => `<p>${line}</p>`).join('')}</body></html>`], 'devoir.html', { type: 'text/html' }),
    new File([`{\\rtf1\\ansi\\ansicpg1256 ${lines.map(line => Array.from(line).map(ch => (ch.charCodeAt(0) > 127 ? `\\u${ch.charCodeAt(0)}?` : ch)).join('')).join('\\par ')}}`], 'devoir.rtf', { type: '' }),
  ];
  for (const file of files) {
    const dataUrl = await readFileAsDataUrl(file);
    const outcome = await importCorrectionFile({ file, dataUrl, examType: 'فرض', current: createDefaultCorrectionMemo('فرض') });
    assert.equal(outcome.extractedExercises, 2, `${file.name}: ${outcome.notice}`);
    assert.equal(outcome.data.exercises[0].questions[0].points, '4', file.name);
  }
  const csv = textFromLocalFormat(new TextEncoder().encode('السؤال,النقطة\n"1) عرّف التنفس.",2'), detectCorrectionFormat('a.csv')!);
  assert.equal(csv, 'السؤال النقطة\n1) عرّف التنفس. 2');
});

test('سلّم التنقيط التفصيلي يتزامن مع نقطة السؤال ولا يمس السؤال المعتمد', () => {
  const memo = createDefaultCorrectionMemo('فرض');
  const [first, second] = memo.exercises[0].questions;
  first.text = 'عرّف التنفس.';
  first.expected = 'تبادل غازي بين العضوية والوسط؛ امتصاص ثنائي الأكسجين وطرح ثنائي أكسيد الكربون';
  first.points = '3';
  second.text = 'سؤال معتمد';
  second.expected = 'إجابة الأستاذ';
  second.points = '2';
  second.approved = true;
  const { data, updated } = syncQuestionRubrics(memo);
  assert.equal(updated, 1);
  const rubric = data.exercises[0].questions[0].rubric || [];
  assert.equal(rubric.length, 2);
  assert.equal(rubric.reduce((sum, item) => sum + Number(item.points), 0), 3);
  assert.equal(data.exercises[0].questions[1].rubric, undefined);
});

test('الإجابة النموذجية: بحث ذكي عند غياب السؤال الحرفي، مع سلّم تنقيط ومراجعة الأستاذ', async () => {
  const { suggestAnswersForExercises, applyCorrectionSuggestions } = await import('../src/services/correctionMemoLocalAnswers');
  const memo = createDefaultCorrectionMemo('فرض');
  memo.level = '4am';
  const question = memo.exercises[0].questions[0];
  question.text = 'حدّد دور الزغابات المعوية في امتصاص المغذيات.';
  question.points = '4';
  const lesson: any = {
    level: '4am', midan: 'الإنسان والصحة', maqta: 'التغذية', mawrid: 'الامتصاص المعوي', ta3alom: 'الامتصاص',
    anshita: [{ title: 'الزغابات', asila: 'ما دور الزغابات المعوية في امتصاص المغذيات؟', ajwiba: 'تمتص الزغابات المغذيات البسيطة؛ تنقلها إلى الدم واللمف' }],
  };
  const result = await suggestAnswersForExercises({ data: memo, exercises: [memo.exercises[0]], curriculum: [lesson] });
  assert.ok(result, 'يجب أن يجد البحث الذكي إجابة');
  const suggestion = result!.suggestions.find(item => item.questionId === question.id)!;
  assert.ok(suggestion.expected.includes('الزغابات'));
  assert.equal(suggestion.needsReview, true);
  assert.ok(suggestion.rubric && suggestion.rubric.length >= 1);
  const applied = applyCorrectionSuggestions(memo, result!);
  const updated = applied.data.exercises[0].questions[0];
  assert.equal(updated.approved, false);
  assert.ok(updated.answerSourceLabel);
  assert.ok((updated.rubric || []).length >= 1);
});

test('القارئ المحلي الموحّد: نصوص في المتصفح، مستندات عبر قارئ المنصة، وصور عبر القارئ البصري', async () => {
  const { readWithLocalReader } = await import('../src/services/localReader');
  const html = '<p>التمرين الأول</p><p>1) عرّف التنفس.</p>';
  const fromDataUrl = await readWithLocalReader({ name: 'a.html', mimeType: 'text/html', dataUrl: `data:text/html;base64,${Buffer.from(html).toString('base64')}` });
  assert.equal(fromDataUrl.method, 'text');
  assert.equal(fromDataUrl.text, 'التمرين الأول\n1) عرّف التنفس.');

  const original = globalThis.fetch;
  let calledWith = '';
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    calledWith = JSON.parse(String(init?.body || '{}')).mimeType;
    return new Response(JSON.stringify({ text: 'نص المستند', notes: [], needsVision: false }), { status: 200 });
  }) as typeof fetch;
  try {
    const office = await readWithLocalReader({ name: 'sujet.odt', blob: new Blob([new Uint8Array([80, 75, 3, 4])]) });
    assert.equal(office.method, 'server');
    assert.equal(office.text, 'نص المستند');
    assert.equal(calledWith, 'application/vnd.oasis.opendocument.text');
  } finally {
    globalThis.fetch = original;
  }

  // خارج المتصفح لا يُخترع نص للصورة.
  const image = await readWithLocalReader({ name: 'scan.png', blob: new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }) });
  assert.equal(image.text, '');
  assert.equal(image.needsVision, true);
});
