import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { apiApp } from '../src/server/api';
import { createDefaultCorrectionMemo, hasUnreviewedIntegrationSuggestions, normalizeCorrectionMemo } from '../src/services/correctionMemoModel';
import { createAssessmentExam } from '../src/services/assessmentModel';
import { validateAssessmentReadiness } from '../src/services/smartAnswerEngine';
import { AI_NOT_CONFIGURED, generateIntegrationSolution, mergeIntegrationSolution } from '../src/services/integrationSituationSolver';
import { CorrectionMemoSheet } from '../src/components/CorrectionMemoSheet';

const answer = { wajaha: ['وجاهة 1', 'وجاهة 2', 'وجاهة 3'], isti3mal: ['استعمال 1', 'استعمال 2', 'استعمال 3'], insijam: ['انسجام 1', 'انسجام 2', 'انسجام 3'], itqan: ['إتقان'] };
const input = () => {
  const memo = createDefaultCorrectionMemo('اختبار', 2);
  memo.integration.criteria.forEach((c, ci) => c.indicators.forEach((i, ii) => { i.points = `${ci}.${ii + 1}`; }));
  return { situationText: 'في تجربة إنبات البذور بيّن دور الماء وفق السند 1.', level: 'الأولى متوسط', subject: 'علوم الطبيعة والحياة', criteria: memo.integration.criteria };
};
const ok = (value: unknown) => new Response(JSON.stringify({ text: JSON.stringify(value) }), { status: 200 });

test('اقتراح الوضعية يرسل النص فقط ويملأ 3/3/3/1 ويحافظ على المعرفات والنقاط والمراجعة', async () => {
  const old = globalThis.fetch;
  const params = input();
  let request: any;
  globalThis.fetch = async (url, options) => { assert.equal(url, '/api/gemini/generate'); request = JSON.parse(String(options?.body)); return ok(answer); };
  try {
    const result = await generateIntegrationSolution(params);
    assert.deepEqual(result.map(c => c.indicators.length), [3, 3, 3, 1]);
    assert.equal(result[0].indicators[0].text, 'وجاهة 1');
    result.forEach((c, ci) => c.indicators.forEach((i, ii) => {
      assert.equal(i.id, params.criteria[ci].indicators[ii].id);
      assert.equal(i.points, params.criteria[ci].indicators[ii].points);
      assert.equal(i.aiNeedsReview, true);
    }));
    assert.match(request.prompt, /في تجربة إنبات البذور/);
    assert.match(request.prompt, /لا تؤلف وضعية أخرى/);
    assert.equal(request.useWeb, false);
    assert.equal(request.attachments, undefined);
    assert.ok(!request.prompt.includes(params.criteria[0].indicators[0].id));
    assert.ok(!request.prompt.includes('0.1'));
    const memo = createDefaultCorrectionMemo('اختبار', 2);
    memo.integration.criteria = result;
    const restored = normalizeCorrectionMemo(JSON.parse(JSON.stringify(memo)));
    assert.ok(hasUnreviewedIntegrationSuggestions(restored));
    assert.equal(restored.integration.criteria[3].indicators[0].aiNeedsReview, true);
    restored.integration.criteria[0].indicators[0].aiNeedsReview = false;
    assert.equal(normalizeCorrectionMemo(restored).integration.criteria[0].indicators[0].aiNeedsReview, false);
  } finally { globalThis.fetch = old; }
});

test('الاستجابة المشوهة و503 والنص الفارغ لا تمس المؤشرات الأصلية', async () => {
  const old = globalThis.fetch;
  const params = input();
  const before = JSON.stringify(params.criteria);
  try {
    globalThis.fetch = async () => ok({ ...answer, itqan: ['أ', 'ب'] });
    await assert.rejects(generateIntegrationSolution(params), /غير مكتمل/);
    globalThis.fetch = async () => ok({ ...answer, insijam: ['...', 'أ', 'ب'] });
    await assert.rejects(generateIntegrationSolution(params), /غير مكتمل/);
    globalThis.fetch = async () => new Response(JSON.stringify({ text: 'not json' }));
    await assert.rejects(generateIntegrationSolution(params), /JSON صالح/);
    globalThis.fetch = async () => new Response('{}', { status: 503 });
    await assert.rejects(generateIntegrationSolution(params), { message: AI_NOT_CONFIGURED });
    await assert.rejects(generateIntegrationSolution({ ...params, situationText: '...' }), /أدخل نص الوضعية/);
    assert.equal(JSON.stringify(params.criteria), before);
  } finally { globalThis.fetch = old; }
});

test('توجيه الاقتراح يربط التعليمات والسندات بمعايير قابلة للملاحظة بلا تقييم أو تنقيط للتلميذ', async () => {
  const old = globalThis.fetch;
  let prompt = '';
  globalThis.fetch = async (_url, options) => { prompt = JSON.parse(String(options?.body)).prompt; return ok(answer); };
  try {
    await generateIntegrationSolution({ ...input(), situationText: 'السند 1: بقيت بذور جافة دون إنبات. التعليمة: فسر نتيجة التجربة ثم اقترح نصائح.' });
    assert.match(prompt, /حدد المطلوب الفعلي لكل تعليمة/);
    assert.match(prompt, /الوثيقة المناسبة إن كانت متاحة/);
    assert.match(prompt, /المعلومة المتاحة المستخرجة من السند وصلتها بالمفهوم العلمي/);
    assert.match(prompt, /عناصر الإجابة العلمية المنتظرة/);
    assert.match(prompt, /تسلسل الأفكار والروابط المنطقية/);
    assert.match(prompt, /نصائح أو حلولًا واقعية فقط إذا طلبتها التعليمة/);
    assert.match(prompt, /لا تدّع رؤية أو تقييم خط تلميذ/);
    assert.match(prompt, /لا تضع نقاطًا ولا توزّع العلامات/);
    assert.match(prompt, /منهجية إعداد مذكرة التصحيح المستفادة/);
    assert.match(prompt, /ميّز بوضوح بين المرصود والمستنتج والمقترح/);
    assert.match(prompt, /إذا كان سند مذكور غير متاح أو غير مقروء/);
    assert.match(prompt, /السند 1: بقيت بذور جافة دون إنبات/);
    assert.doesNotMatch(prompt, /السند 2: بقيت بذور رطبة/);
  } finally { globalThis.fetch = old; }
});

test('عند غياب معطيات بعض المؤشرات تبقى فارغة ولا تُمحى نصوص الأستاذ أو نقاطه', async () => {
  const old = globalThis.fetch;
  const params = input();
  params.criteria[0].indicators[0].text = 'نص الأستاذ المحفوظ';
  params.criteria[0].indicators[0].aiNeedsReview = false;
  const original = structuredClone(params.criteria);
  const partial = { wajaha: ['', '', 'مؤشر متاح'], isti3mal: ['', '', ''], insijam: ['', '', ''], itqan: [''] };
  try {
    globalThis.fetch = async () => ok(partial);
    const solution = await generateIntegrationSolution(params);
    assert.deepEqual(solution[0].indicators[0], original[0].indicators[0]);
    assert.deepEqual(solution[0].indicators[1], original[0].indicators[1]);
    assert.equal(solution[0].indicators[2].text, 'مؤشر متاح');
    assert.equal(solution[0].indicators[2].aiNeedsReview, true);
    assert.deepEqual(solution[1], original[1]);
    assert.deepEqual(mergeIntegrationSolution(params.criteria, original, solution), solution);
    globalThis.fetch = async () => ok({ wajaha: ['', '', ''], isti3mal: ['', '', ''], insijam: ['', '', ''], itqan: [''] });
    await assert.rejects(generateIntegrationSolution(params), /لم تتوفر معطيات كافية/);
    assert.deepEqual(params.criteria, original);
  } finally { globalThis.fetch = old; }
});

test('الدمج يتحقق من تعديلات الأستاذ ويحفظ النقاط والصفوف الإضافية', async () => {
  const old = globalThis.fetch;
  globalThis.fetch = async () => ok(answer);
  try {
    const params = input();
    params.criteria[0].indicators.push({ id: 'extra', text: 'نص الأستاذ', points: '2' });
    params.criteria[1].indicators.pop();
    const snapshot = structuredClone(params.criteria);
    const result = await generateIntegrationSolution(params);
    assert.equal(result[0].indicators[3].text, 'نص الأستاذ');
    assert.equal(result[1].indicators[2].points, '');
    const current = structuredClone(snapshot);
    current[0].indicators[0].points = '5';
    const merged = mergeIntegrationSolution(current, snapshot, result)!;
    assert.equal(merged[0].indicators[0].points, '5');
    assert.equal(merged[0].indicators[3].text, 'نص الأستاذ');
    current[0].indicators[0].text = 'تعديل الأستاذ أثناء الانتظار';
    assert.equal(mergeIntegrationSolution(current, snapshot, result), null);
  } finally { globalThis.fetch = old; }
});

test('الزر في جدول الوضعية وحده، والشارات ظاهرة في العرض والطباعة ولا تصبح المذكرة جاهزة قبل المراجعة', () => {
  const exam = createAssessmentExam({ examType: 'اختبار', level: '1am' });
  exam.integrationSituation = 'السند';
  exam.memo.integration.criteria[0].indicators[0].text = 'اقتراح';
  exam.memo.integration.criteria[0].indicators[0].aiNeedsReview = true;
  const editable = renderToStaticMarkup(React.createElement(CorrectionMemoSheet, { data: exam.memo, onChange: () => {}, onSuggestIntegration: () => {} }));
  assert.equal((editable.match(/اقترح حلاً بالذكاء الاصطناعي/g) || []).length, 1);
  assert.ok(editable.indexOf('الجزء الثاني: الوضعية الإدماجية') < editable.indexOf('اقترح حلاً بالذكاء الاصطناعي'));
  assert.match(editable, /مقترح بالذكاء الاصطناعي — يحتاج مراجعة الأستاذ/);
  assert.match(editable, /راجعت وأعتمد هذا المؤشر/);
  const preview = renderToStaticMarkup(React.createElement(CorrectionMemoSheet, { data: exam.memo, editable: false, onSuggestIntegration: () => {} }));
  assert.doesNotMatch(preview, /اقترح حلاً بالذكاء الاصطناعي/);
  assert.match(preview, /مقترح بالذكاء الاصطناعي — يحتاج مراجعة الأستاذ/);
  exam.memo.hasSituation = false;
  const noSituation = renderToStaticMarkup(React.createElement(CorrectionMemoSheet, { data: exam.memo, onSuggestIntegration: () => {} }));
  assert.doesNotMatch(noSituation, /اقترح حلاً بالذكاء الاصطناعي/);
  exam.memo.hasSituation = true;
  assert.equal(validateAssessmentReadiness(exam).isReadyToApprove, false);
  assert.ok(validateAssessmentReadiness(exam).issues.some(i => i.message.includes('مؤشرات الوضعية المقترحة')));
});

test('بوابة الخادم ترد 503 عند غياب جميع المزودات دون تحويل أعطال المزودات إلى 503', async () => {
  const envNames = ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'HF_TOKEN', 'AI_PROVIDER', 'AI_PROVIDER_FALLBACKS', 'OPENAI_BASE_URL'];
  const original = Object.fromEntries(envNames.map(key => [key, process.env[key]]));
  for (const key of envNames) delete process.env[key];
  const server = apiApp.listen(0, '127.0.0.1');
  try {
    await new Promise<void>(resolve => server.once('listening', resolve));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const url = `http://127.0.0.1:${address.port}/api/gemini/generate`;
    const call = () => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: 'نص للاختبار' }) });
    assert.equal((await call()).status, 503);
    process.env.AI_PROVIDER = 'openai';
    process.env.AI_PROVIDER_FALLBACKS = 'openai';
    process.env.OPENAI_API_KEY = 'test';
    process.env.OPENAI_BASE_URL = `http://127.0.0.1:${address.port}/no-such-route`;
    assert.equal((await call()).status, 500);
  } finally {
    server.close();
    for (const key of envNames) { if (original[key] === undefined) delete process.env[key]; else process.env[key] = original[key]; }
  }
});
