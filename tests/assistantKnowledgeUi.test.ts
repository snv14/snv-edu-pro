import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { KnowledgeBasePanel } from '../src/components/KnowledgeBasePanel';
import { AIAssistantDrawer, ChatRichText } from '../src/components/AIAssistantChat';
import { AssistantAvatar, type AssistantAvatarState } from '../src/components/AssistantAvatar';
import { findSnippetRange } from '../src/components/AssistantSourceViewerModal';
import { DEFAULT_KNOWLEDGE_SETTINGS } from '../src/services/knowledgeLibraryStore';
import { getOfficialCurriculumDatabase } from '../src/data/memos/curriculumDb';

const lessons = getOfficialCurriculumDatabase();

test('واجهة المساعد تعتمد مبدأ المحادثة أولاً بالـAvatar الرسمي الموحّد دون أزرار تصنيف معقدة', () => {
  const markup = renderToStaticMarkup(React.createElement(AIAssistantDrawer, {
    isOpen: true,
    onClose: () => {},
    selectedLevel: '3am',
    currentLesson: null,
    curriculumLessons: lessons,
  }));

  // ترحيب نظيف ومباشر وحقل محادثة أساسي
  assert.match(markup, /المساعد الذكي/);
  assert.match(markup, /مرحباً، كيف يمكنني مساعدتك؟/);
  assert.match(markup, /ابحث في المنهاج والبرامج والتدرجات والوثائق التربوية بسهولة من خلال المحادثة/);
  assert.match(markup, /placeholder="اسأل المساعد عن المنهاج أو أي وثيقة\.\.\."/);
  assert.match(markup, /aria-label="محادثة رفيق علوم الطبيعة والحياة"/);
  assert.match(markup, /aria-label="إرفاق ملف"/);

  // التحقق من استخدام نفس الـAvatar الرسمي الموحّد (الهوائي، القناع المضيء، البرعم، النجمة)
  assert.match(markup, /assistant-avatar__antenna/);
  assert.match(markup, /assistant-avatar__visor/);
  assert.match(markup, /assistant-avatar__body/);
  assert.match(markup, /assistant-avatar__spark/);

  // عدم إزعاج الأستاذ بأزرار فلاتر أو مصطلحات برمجية تقنية
  assert.doesNotMatch(markup, /اختر المستوى|البحث المتقدم|Vector Search|Embedding|RAG|Retriever|Chunk|Database Query/i);
});

test('الـAvatar الرسمي يدعم الحالات البصرية الستة ونمط البطاقة الرئيسية بنفس الهوية', () => {
  const states: AssistantAvatarState[] = ['idle', 'thinking', 'searching', 'answering', 'success', 'error'];
  for (const state of states) {
    const html = renderToStaticMarkup(React.createElement(AssistantAvatar, { size: 'md', state }));
    assert.match(html, new RegExp(`data-avatar-state="${state}"`));
    assert.match(html, /assistant-avatar__visor/);
  }

  const overviewMarkup = renderToStaticMarkup(React.createElement(AssistantAvatar, { variant: 'overview-card' }));
  assert.match(overviewMarkup, /overview-robot/);
  assert.match(overviewMarkup, /overview-robot__head/);
  assert.match(overviewMarkup, /overview-robot__body/);
});

test('منسق المحادثة يعرض الجداول والاقتباسات والعناوين بنظافة', () => {
  const md = [
    '### الكفاءات والموارد',
    '> «نص مقتبس من المنهاج الرسمي»',
    '| الوثيقة | الصفحة | المضمون |',
    '| --- | --- | --- |',
    '| المنهاج الرسمي | ص 9 | التغذية عند الإنسان |',
  ].join('\n');

  const html = renderToStaticMarkup(React.createElement(ChatRichText, { text: md }));
  assert.match(html, /<h3[^>]*>الكفاءات والموارد<\/h3>/);
  assert.match(html, /<blockquote>/);
  assert.match(html, /<table>/);
  assert.match(html, /المنهاج الرسمي/);
  assert.match(html, /ص 9/);
});

test('عارض الوثيقة يحدد المقطع المستخرج داخل نص الصفحة بدقة', () => {
  const pageText = 'الكفاءة الختامية: يحل مشكلات متعلقة بالتغذية عند الإنسان باحترام القواعد الصحية. الموارد المعرفية تشمل الهضم والامتصاص.';
  const range = findSnippetRange(pageText, 'يحل مشكلات متعلقة بالتغذية عند الإنسان باحترام القواعد الصحية');
  assert.ok(range);
  assert.match(pageText.slice(range.start, range.end), /التغذية عند الإنسان/);
});

test('the knowledge base panel shows the four source families, their sizes and the teacher upload form', () => {
  const markup = renderToStaticMarkup(React.createElement(KnowledgeBasePanel, {
    selectedLevel: '2am',
    lessons,
    settings: DEFAULT_KNOWLEDGE_SETTINGS,
    onSettingsChange: () => {},
    onClose: () => {},
  }));

  assert.match(markup, /قاعدة معرفة المساعد/);
  assert.match(markup, /المنهاج/);
  assert.match(markup, /الوثيقة المرافقة/);
  assert.match(markup, /دليل الأستاذ/);
  assert.match(markup, /المذكرات/);
  assert.match(markup, /التدرج والتوزيع السنوي/);
  assert.match(markup, /href="\/assets\/official\/learning-plan-1am-2021-2022\.pdf"/);
  assert.match(markup, /aria-label="فتح المصدر: [^"]*السنة الأولى متوسط \(2021\/2022\)"/);
  assert.match(markup, /href="\/assets\/official\/learning-plan-3am-2021-2022\.pdf"/);
  assert.match(markup, /aria-label="فتح المصدر: [^"]*السنة الثالثة متوسط \(2021\/2022\)"/);
  assert.match(markup, /اختبار البحث في القاعدة/);
  assert.match(markup, /إضافة وثيقة/);
  assert.match(markup, /الاستخراج المباشر دون ذكاء اصطناعي/);
  assert.doesNotMatch(markup, /إجمالي المقاطع المفهرسة: <strong class="text-slate-800">0</);
});
