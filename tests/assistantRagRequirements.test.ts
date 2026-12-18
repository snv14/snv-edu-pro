/**
 * الاختبارات الإلزامية لـ«رفيق علوم الطبيعة والحياة» (متطلبات القبول):
 * 1) فصل صارم بين السنوات  2) سياق المحادثة والمتابعة  3) رفع مذكرة ثم السؤال عنها
 * 4) استرجاع المعرفة المعتمدة في محادثة أخرى  5) استخدام النسخة المصححة بعد التعديل
 * 6) مذكرة التصحيح على القالب المعتمد  7) غياب المعلومة يُصرَّح به دون اختراع
 * 8) تغيير المستوى يحدّث السياق مع تنبيه  9) بقاء المحادثات بعد الخروج والعودة
 * 10) صلاحيات المستخدمين (لا وصول لبيانات أساتذة آخرين)
 * + منع تكرار المعلومات والوثائق عند رفعها أكثر من مرة.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterByLevelScope,
  inLevelScope,
  levelChangeNotice,
  levelAbsenceDeclaration,
  normalizeLevel,
  resolveConversationScope,
} from '../src/services/assistantLevelScope';
import {
  NO_CONFIRMED_INFORMATION,
  runAssistantOrchestrator,
  synthesizeEducationalAnswer,
} from '../src/services/assistantOrchestrator';
import { conversationRetrievalQuery } from '../src/services/assistantConversationPolicy';
import {
  acquiredKnowledgeHash,
  deleteAcquiredKnowledge,
  loadAcquiredKnowledge,
  rememberAcquiredKnowledge,
  searchAcquiredKnowledge,
  setAcquiredKnowledgeStatus,
  updateAcquiredKnowledge,
} from '../src/services/acquiredKnowledgeStore';
import {
  buildCorrectionMemoDraft,
  parseCorrectionTable,
  wantsCorrectionMemo,
} from '../src/services/assistantCorrectionHandoff';
import { INTEGRATION_CRITERIA } from '../src/services/correctionMemoModel';
import { createThread, loadThreads, saveThreads, threadTitleFrom } from '../src/services/assistantThreads';

const blockedFetch = async (url: unknown): Promise<never> => {
  throw new Error(`لا يسمح بإرسال بيانات إلى الشبكة: ${String(url)}`);
};

test('1) فصل صارم بين السنوات: مستوى المحادثة لا يقبل محتوى سنة أخرى أبدًا', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = blockedFetch as typeof fetch;
  try {
    const result = await runAssistantOrchestrator({
      question: 'ما هي موارد بناء الكفاءات المرتبطة بالتنفس؟',
      level: '2am',
      curriculum: [],
      localFirst: true,
    });
    const foreign = result.references.filter(ref => !ref.id.startsWith('chat-upload-') && !inLevelScope(ref.level, '2am'));
    assert.deepEqual(foreign, [], 'لا يُجلب أي مرجع من سنة أخرى في سياق السنة الثانية');
    assert.ok(result.references.length > 0, 'الاسترجاع نفسه يعمل داخل المستوى المحدد');
  } finally {
    globalThis.fetch = original;
  }
});

test('1b) وحدات الفصل الصارم: التصفية حسب المستوى مع قبول الوثائق العامة فقط', () => {
  const refs = [
    { id: 'a', level: '1am' },
    { id: 'b', level: '2am' },
    { id: 'c', level: 'all' },
    { id: 'd' },
    { id: 'chat-upload-x', level: '3am' },
  ];
  const scoped = filterByLevelScope(refs, '1am');
  assert.deepEqual(scoped.map(item => item.id), ['a', 'c', 'd']);
  assert.equal(normalizeLevel('4am'), '4am');
  assert.equal(normalizeLevel('غير معروف'), 'all');
});

test('2) سياق المحادثة والمتابعة: السؤال التتابعي يرث موضوع الحوار', () => {
  const query = conversationRetrievalQuery('واجعله أكثر تفاعلية', [
    { role: 'user', text: 'اقترح نشاطاً حول الهضم' },
    { role: 'assistant', text: 'مسودة نشاط تفاعلي' },
  ]);
  assert.match(query, /الهضم/);
  assert.match(query, /أكثر تفاعلية/);
});

test('3) رفع مذكرة ثم السؤال عنها: محتوى الملف يبقى في سياق المحادثة', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = blockedFetch as typeof fetch;
  const attachment = {
    name: 'مذكرة-التنفس.txt',
    mimeType: 'text/plain',
    dataUrl: `data:text/plain;base64,${Buffer.from('تتضمن هذه المذكرة تجربة قياس نسبة الغازات في الهواء الزفير.').toString('base64')}`,
  };
  try {
    const result = await runAssistantOrchestrator({
      question: 'استخرج النشاط العملي من هذه المذكرة',
      level: '1am',
      curriculum: [],
      localFirst: true,
      attachments: [attachment],
    });
    assert.ok(result.references.some(ref => ref.id.startsWith('chat-upload-') || ref.title === 'مذكرة-التنفس.txt'));
    assert.match(result.text, /تجربة قياس نسبة الغازات|نسبة الغازات/);
  } finally {
    globalThis.fetch = original;
  }
});

test('4+5) المعرفة المكتسبة: الاعتماد ثم الاسترجاع في محادثة أخرى، والنسخة المصححة هي المعتمدة', async () => {
  const { record, created } = await rememberAcquiredKnowledge({
    title: 'تصنيف التربة في السبخات',
    text: 'التربة السبخة تحتوي نسبة عالية من الأملاح.',
    level: '1am',
    midan: 'الموارد الطبيعية',
    owner: 'teacher-a',
    sourceLabel: 'مذكرة الأستاذ',
    approved: true,
  });
  assert.equal(created, true);
  assert.equal(record.status, 'approved');

  // محادثة أخرى: الاسترجاع عبر البحث الدلالي نفسه
  const found = await searchAcquiredKnowledge('ما هي التربة السبخة والأملاح؟', { owner: 'teacher-a', level: '1am' });
  assert.equal(found.length, 1);
  assert.equal(found[0].id, record.id);

  // تعديل المعلومة: النسخة المصححة هي المستعملة لاحقًا
  await updateAcquiredKnowledge(record.id, { text: 'التربة السبخة تحتوي نسبة عالية من أملاح الصوديوم.' }, 'teacher-a');
  const corrected = await searchAcquiredKnowledge('التربة السبخة والأملاح', { owner: 'teacher-a', level: '1am' });
  assert.match(corrected[0].text, /أملاح الصوديوم/);
  assert.doesNotMatch(corrected[0].text, /الأملاح\./);
  assert.equal(acquiredKnowledgeHash('التربة السبخة تحتوي نسبة عالية من أملاح الصوديوم.'), corrected[0].contentHash);

  // فصل المستوى: معرفة السنة الأولى لا تظهر في سياق السنة الثالثة
  const wrongLevel = await searchAcquiredKnowledge('التربة السبخة', { owner: 'teacher-a', level: '3am' });
  assert.equal(wrongLevel.length, 0);

  // المعرفة غير المعتمدة أو المرفوضة لا تُسترجع أبدًا
  const { record: pendingRecord } = await rememberAcquiredKnowledge({
    title: 'معلومة غير مؤكدة',
    text: 'نص غير معتمد بعد المراجعة.',
    level: '1am',
    owner: 'teacher-a',
    approved: false,
  });
  assert.equal(pendingRecord.status, 'pending');
  assert.equal((await searchAcquiredKnowledge('غير معتمد بعد المراجعة', { owner: 'teacher-a', level: '1am' })).length, 0);
  await setAcquiredKnowledgeStatus(pendingRecord.id, 'rejected', 'teacher-a');
  assert.equal((await searchAcquiredKnowledge('غير معتمد بعد المراجعة', { owner: 'teacher-a', level: '1am' })).length, 0);

  // منع التكرار عند رفع المعلومة نفسها أكثر من مرة
  const duplicate = await rememberAcquiredKnowledge({
    title: 'عنوان آخر',
    text: 'التربة السبخة تحتوي نسبة عالية من أملاح الصوديوم.',
    level: '1am',
    owner: 'teacher-a',
    approved: true,
  });
  assert.equal(duplicate.created, false);
  assert.equal(duplicate.record.id, record.id);

  // تنظيف نهاية الاختبار
  for (const item of await loadAcquiredKnowledge({ owner: 'teacher-a' })) {
    await deleteAcquiredKnowledge(item.id, 'teacher-a');
  }
});

test('10) صلاحيات المستخدمين: لا وصول لبيانات أساتذة آخرين', async () => {
  const { record } = await rememberAcquiredKnowledge({
    title: 'بيانات أستاذ أول',
    text: 'معلومة خاصة بحساب أستاذ آخر في هذه المحادثة.',
    level: '2am',
    owner: 'teacher-perm-a',
    approved: true,
  });
  assert.equal((await loadAcquiredKnowledge({ owner: 'teacher-perm-b' })).length, 0);
  assert.equal((await searchAcquiredKnowledge('معلومة خاصة بحساب أستاذ آخر', { owner: 'teacher-perm-b', level: '2am' })).length, 0);
  await assert.rejects(() => updateAcquiredKnowledge(record.id, { text: 'تلاعب' }, 'teacher-perm-b'), /دون إذنه/);
  await assert.rejects(() => setAcquiredKnowledgeStatus(record.id, 'rejected', 'teacher-perm-b'), /دون إذنه/);
  await assert.rejects(() => deleteAcquiredKnowledge(record.id, 'teacher-perm-b'), /دون إذنه/);
  await deleteAcquiredKnowledge(record.id, 'teacher-perm-a');
  assert.equal((await loadAcquiredKnowledge({ owner: 'teacher-perm-a' })).length, 0);
});

test('6) مذكرة التصحيح: مسودة المساعد تُنقل إلى القالب المعتمد دون اختراع علامات', () => {
  assert.equal(wantsCorrectionMemo('أعطني مذكرة التصحيح لهذا الفرض'), true);
  assert.equal(wantsCorrectionMemo('ما هو سلم التنقيط المقترح؟'), true);
  assert.equal(wantsCorrectionMemo('اشرح لي عملية الهضم'), false);

  const assistantText = [
    'مقترح قابل للتعديل — جدول التصحيح:',
    '| السؤال | الإجابة المنتظرة | ملاحظة على إجابة التلميذ | العلامة |',
    '| --- | --- | --- | --- |',
    '| 1) عرّف التمثيل الضوئي | تحويل الضوء إلى طاقة كيميائية | الخلط مع التنفس | 2 |',
    '| 2) اذكر معادلة | 6CO2 + 6H2O → C6H12O6 + 6O2 | ناقص الماء | 3 |',
  ].join('\n');
  const rows = parseCorrectionTable(assistantText);
  assert.equal(rows.length, 2);

  const draft = buildCorrectionMemoDraft({ text: assistantText, question: 'حضّر مذكرة التصحيح للفرض', level: '2am' });
  // القالب المعتمد للمنصة نفسه
  assert.equal(draft.version, 1);
  assert.equal(draft.examType, 'فرض');
  assert.equal(draft.level, '2am');
  assert.equal(draft.integration.criteria.length, INTEGRATION_CRITERIA.length);
  assert.ok(draft.exercises.length >= 2);
  assert.match(draft.title, /مذكرة التصحيح/);
  // الإجابة والعلامة مقترحتان تحتاجان مراجعة الأستاذ واعتماده — لا اختراع ولا اعتماد ذاتي
  const questions = draft.exercises[0].questions;
  assert.equal(questions.length, 2);
  assert.equal(questions[0].source, 'ai');
  assert.equal(questions[0].needsReview, true);
  assert.equal(questions[0].approved, undefined);
  assert.match(questions[0].expected, /الضوء إلى طاقة كيميائية/);
  assert.match(draft.notes[0], /مسودة أولية/);
});

test('7) غياب المعلومة: NO_CONFIRMED_INFORMATION مع التصريح بالمستوى دون تعويض من مستوى آخر', () => {
  const answer = synthesizeEducationalAnswer({
    question: 'ما هو وزن ذرة العنصر المجهول زيلون؟',
    expandedQuestion: 'ما هو وزن ذرة العنصر المجهول زيلون؟',
    plan: { topic: 'زيلون', intent: 'explain', requestedKinds: [], webMode: 'auto', level: '1am', explicitLevel: true } as never,
    references: [],
    scopeLevel: '1am',
  });
  assert.match(answer, new RegExp(NO_CONFIRMED_INFORMATION.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(answer, /السنة الأولى متوسط/);
  assert.match(answer, /لا أعوّضها من مستوى آخر/);
  assert.equal(levelAbsenceDeclaration('3am', 'التنفس'), 'لم أجد هذه المعلومة حول «التنفس» في محتوى السنة الثالثة متوسط. لا أعوّضها من مستوى آخر؛ يمكنك تغيير المستوى يدوياً أو توضيح الطلب.');
});

test('8) تغيير المستوى يدوياً يحدّث السياق مع تنبيه واضح، ولا يتغير تلقائيًا أبدًا', () => {
  // مستوى ثابت من السياق: لا يتغير حتى لو ذُكر مستوى آخر في السؤال
  const fixed = resolveConversationScope('4am', '1am');
  assert.equal(fixed.level, '1am');
  assert.equal(fixed.levelFixed, true);
  assert.equal(fixed.requestedLevel, '4am');
  assert.match(fixed.notice || '', /لا أغيّر المستوى تلقائيًا/);
  assert.match(fixed.notice || '', /السنة الرابعة متوسط/);

  // التغيير اليدوي: تنبيه واضح بأن سياق المحادثة سيتغير
  const manual = levelChangeNotice('3am', '1am');
  assert.match(manual, /تم تغيير المستوى يدوياً إلى السنة الثالثة متوسط/);
  assert.match(manual, /سياق المحادثة من الآن يعتمد/);

  // بلا مستوى سياقي: المستوى المستنتج من السؤال يُطبَّق
  const free = resolveConversationScope('2am', undefined);
  assert.equal(free.level, '2am');
  assert.equal(free.levelFixed, false);
});

test('9) بقاء المحادثات بعد الخروج والعودة: التخزين المحلي يصمد عبر الجلسات', () => {
  const memory = new Map<string, string>();
  (globalThis as any).window = {
    localStorage: {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => memory.set(key, value),
      removeItem: (key: string) => memory.delete(key),
    },
  };
  const thread = createThread('2am', threadTitleFrom('اقترح تجربة الهضم الآمنة'));
  thread.messages.push({ role: 'user', text: 'اقترح تجربة الهضم الآمنة' }, { role: 'assistant', text: 'تجربة آمنة مقترحة.' });
  saveThreads([thread]);

  // «جلسة جديدة»: إعادة القراءة من التخزين بعد إعادة تحميل التطبيق
  const reloaded = loadThreads();
  assert.equal(reloaded.length, 1);
  assert.equal(reloaded[0].id, thread.id);
  assert.equal(reloaded[0].level, '2am');
  assert.equal(reloaded[0].messages[0].text, 'اقترح تجربة الهضم الآمنة');

  // الحذف يبقى معمولاً به
  saveThreads([]);
  assert.equal(loadThreads().length, 0);
  delete (globalThis as any).window;
});
