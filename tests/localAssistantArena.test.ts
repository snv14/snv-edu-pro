import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AIAssistantDrawer } from '../src/components/AIAssistantChat';
import { runAssistantOrchestrator } from '../src/services/assistantOrchestrator';
import type { LessonMemo } from '../src/types';

const lesson: LessonMemo = {
  level:'4am', midan:'الإنسان والصحة', maqta:'الإطراح', mawrid:'تنقية الدم بالكلية', ta3alom:'وظيفة الكلية',
  marifa:'تصفّي الكلية الدم من الفضلات الذائبة.', anshita: [],
};
const attachment = (name: string, text: string) => ({ name, mimeType:'text/plain', dataUrl:`data:text/plain;base64,${Buffer.from(text).toString('base64')}` });

test('الواجهة تبدأ محليًا وتفتح Arena بشكل منفصل دون إدراج السؤال في الرابط', () => {
  const html = renderToStaticMarkup(React.createElement(AIAssistantDrawer, { isOpen:true, onClose:() => {}, selectedLevel:'4am', currentLesson:null, curriculumLessons:[lesson] }));
  assert.match(html, /بحث محلي مجاني/);
  assert.match(html, /aria-pressed="true"[^>]*>\s*بحث محلي مجاني/);
  assert.match(html, /مساعد متصل/);
  assert.match(html, /قد تُقرأ ملفات Word وPDF على خادم المنصة/);
  assert.match(html, /href="https:\/\/arena\.ai\/agent" target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /لا تُنقل الأسئلة أو الملفات تلقائيًا/);
});

test('الوضع المحلي يقرأ مرفقًا نصيًا ويبحث في المذكرات دون طلب خدمة توليد', async () => {
  const original = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = async url => { calls.push(String(url)); throw new Error('لا يسمح بإرسال بيانات إلى الشبكة'); };
  try {
    const result = await runAssistantOrchestrator({
      question:'حلل هذا الملف واستخرج منه الكفاءات والموارد', level:'4am', curriculum:[lesson], localFirst:true,
      attachments:[attachment('ورقة.txt','التمرين الأول\n1) ما وظيفة الكلية في تنقية الدم؟\nالوثيقة 1: رسم الكلية.')],
    });
    assert.equal(result.usedLocal, true);
    assert.match(result.text, /قراءة الملف المرفق/);
    assert.match(result.text, /ما وظيفة الكلية في تنقية الدم/);
    assert.ok(result.references.some(ref => ref.title === 'ورقة.txt'));
    assert.ok(calls.every(url => !url.includes('smart-assistant') && !url.includes('gemini')));
    assert.equal(result.webSources.length, 0);
  } finally { globalThis.fetch = original; }
});

test('الطلب الصريح للويب لا يخرج عن الوضع المحلي ويشرح حدوده', async () => {
  const original = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = async url => { calls.push(String(url)); throw new Error('unexpected network'); };
  try {
    const result = await runAssistantOrchestrator({ question:'ابحث في الإنترنت عن التنفس', curriculum:[lesson], localFirst:true, allowWebFallback:true });
    assert.equal(result.usedLocal, true);
    assert.match(result.text, /البحث في الويب غير متاح في الوضع المحلي/);
    assert.equal(result.webSources.length, 0);
    assert.ok(calls.every(url => !url.includes('smart-assistant') && !url.includes('gemini')));
  } finally { globalThis.fetch = original; }
});

test('ملف Word يُرسل إلى قارئ خادم المنصة فقط دون مزود ذكاء اصطناعي', async () => {
  const original = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = async (url, init) => {
    calls.push(String(url));
    if (url === '/api/document/read') {
      assert.equal(JSON.parse(String(init?.body)).name, 'مذكرة.docx');
      return new Response(JSON.stringify({text:'ملاحظة مقروءة من ملف Word: تمتص الجذور الماء.', needsVision:false, notes:[]}));
    }
    throw new Error(`unexpected endpoint ${String(url)}`);
  };
  try {
    const result = await runAssistantOrchestrator({ question:'حلل الملف', curriculum:[lesson], localFirst:true, attachments:[{ name:'مذكرة.docx', mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document', dataUrl:'data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,eA==' }] });
    assert.match(result.text, /تمتص الجذور الماء/);
    assert.deepEqual(calls, ['/api/document/read']);
    assert.equal(result.usedLocal, true);
  } finally { globalThis.fetch = original; }
});

test('الفشل في قراءة المرفق يُعلن بدل اختراع محتوى', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('offline'); };
  try {
    const result = await runAssistantOrchestrator({ question:'حلل الملف', curriculum:[], localFirst:true, attachments:[{ name:'فارغ.docx', mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document', dataUrl:'data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,eA==' }] });
    assert.match(result.text, /تعذرت قراءة نص من الملف/);
    assert.equal(result.usedLocal, true);
  } finally { globalThis.fetch = original; }
});
