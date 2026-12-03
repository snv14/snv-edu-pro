import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { rememberApprovedAnswer, loadApprovedAnswers, clearApprovedAnswers, applyApprovedAnswerMemory, APPROVED_MEMORY_LABEL } from '../src/services/approvedAnswerStore';
import { createDefaultCorrectionMemo, editCorrectionQuestion } from '../src/services/correctionMemoModel';
import { importCorrectionFile } from '../src/services/correctionMemoImport';
import { analyzeDocumentLocally } from '../src/services/documentAgent';
import { readWithAgent } from '../src/services/documentAgentClient';

const question = 'ما وظيفة الكلية في تنقية الدم؟';
const answer = 'تصفّي الكلية الدم من الفضلات.';
const input = { source: 'teacher' as const, approved: true as const, questionText: question, answer, points: '2', level: '4am', examType: 'اختبار' };

// A real browser would have a separate localforage database for each origin.
test('remember only explicit approvals, update existing records and handle exact short questions', async () => {
  await clearApprovedAnswers();
  assert.equal(await rememberApprovedAnswer({ ...input, approved: false } as any), null);
  assert.equal(await rememberApprovedAnswer({ ...input, source: 'platform' } as any), null);
  assert.equal(await rememberApprovedAnswer({ ...input, questionText: '؟' }), null);
  await rememberApprovedAnswer(input);
  await rememberApprovedAnswer({ ...input, answer: 'إجابة مصححة' });
  assert.equal((await loadApprovedAnswers('4am', 'اختبار')).length, 1);
  assert.equal((await loadApprovedAnswers())[0].answer, 'إجابة مصححة');
  assert.equal((await loadApprovedAnswers('3am')).length, 0);
  await rememberApprovedAnswer({ ...input, questionText: 'ما؟' });
  const short = { level:'4am', examType:'اختبار', exercises:[{ questions:[{ text:'ما؟' }] }] };
  await applyApprovedAnswerMemory(short);
  assert.equal(short.exercises[0].questions[0].expected, answer);
  await clearApprovedAnswers();
});

test('source and agent imports use memory locally without sending stored answers to the API', async () => {
  await clearApprovedAnswers();
  await rememberApprovedAnswer(input);
  const examText = `السنة الرابعة متوسط\nاختبار الفصل الأول\nالتمرين الأول\n1) ${question}\n2) لماذا يتوهج الزورنابي الأزرق؟`;
  const analysis = analyzeDocumentLocally(examText, { level:'4am', examType:'اختبار', lessons: [] });
  analysis.exercises[0].questions.forEach(q => { q.expected = ''; q.answerState = 'missing'; });
  const originalFetch = globalThis.fetch;
  const bodies: string[] = [];
  globalThis.fetch = async (_url, init) => {
    bodies.push(String(init?.body || ''));
    const url = String(_url);
    if (url === '/api/agent/read') return new Response(JSON.stringify({ analysis: structuredClone(analysis), read: { needsVision:false }, citations:[], recalled:[], provider:null }), { status: 200 });
    return new Response(JSON.stringify({ json: JSON.stringify({ meta: { level:'السنة الرابعة متوسط' }, exercises: structuredClone(analysis.exercises) }) }), { status: 200 });
  };
  try {
    const file = new File(['x'], 'paper.docx', {type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
    const result = await importCorrectionFile({ file, dataUrl:'data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,eA==', examType:'اختبار', current:createDefaultCorrectionMemo() });
    const found = result.data.exercises[0].questions;
    assert.equal(found[0].expected, answer);
    assert.equal(found[0].answerState, 'found');
    assert.equal(found[0].answerSourceLabel, APPROVED_MEMORY_LABEL);
    assert.equal(found[0].approved, false);
    assert.equal(found[0].needsReview, true);
    assert.equal(found[1].expected, '');
    assert.match(result.notice, /ذاكرة الإجابات المعتمدة سابقًا: 1 سؤال/);
    const agent = await readWithAgent({ text: examText, examType:'اختبار', level:'4am' });
    assert.equal(agent.analysis.exercises[0].questions[0].expected, answer);
    assert.equal(agent.analysis.exercises[0].questions[0].approved, false);
    assert.equal(agent.analysis.exercises[0].questions[0].needsReview, true);
    assert.equal(agent.analysis.exercises[0].questions[1].expected, '');
    assert.equal((await loadApprovedAnswers())[0].uses, 2);
    assert.ok(bodies.every(body => !body.includes(answer)));
  } finally { globalThis.fetch = originalFetch; await clearApprovedAnswers(); }
});

test('a close wording is a reviewable match, but a different question is not', async () => {
  await clearApprovedAnswers();
  await rememberApprovedAnswer(input);
  const reading = { level:'4am', examType:'اختبار', exercises:[{ questions:[{ text:'ما دور الكلية في تنقية الدم؟' }, { text:'ما لون كوكب الزورنابي الأزرق؟' }] }] };
  await applyApprovedAnswerMemory(reading);
  assert.equal(reading.exercises[0].questions[0].expected, answer);
  assert.equal(reading.exercises[0].questions[0].answerState, 'found');
  assert.equal(reading.exercises[0].questions[0].needsReview, true);
  assert.equal(reading.exercises[0].questions[1].expected, undefined);
  await clearApprovedAnswers();
});

test('editing an approved answer or question requires reapproval before learning the change', () => {
  const q = createDefaultCorrectionMemo().exercises[0].questions[0];
  Object.assign(q, { text: question, expected: answer, source:'teacher', approved:true, needsReview:false, answerState:'approved', answerSourceLabel:APPROVED_MEMORY_LABEL });
  editCorrectionQuestion(q, 'expected', 'إجابة جديدة');
  assert.equal(q.approved, false);
  assert.equal(q.needsReview, true);
  assert.equal(q.answerState, 'suggested');
  assert.equal(q.answerSourceLabel, '');
  q.approved = true;
  editCorrectionQuestion(q, 'text', 'سؤال آخر');
  assert.equal(q.approved, false);
  assert.equal(q.needsReview, true);
});
