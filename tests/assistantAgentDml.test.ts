/**
 * اختبارات حلقة الوكيل وطبقة إدارة قاعدتي البيانات:
 * موافقة صريحة إلزامية، قراءة النتيجة الفعلية، منع التكرار، التراجع،
 * صلاحيات الهوية، القائمة البيضاء، عزل القاعدتين، وسجل التدقيق.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

// تخزين محلي وهمي لوحدة الدفتر اليومي (localStorage عام بدون متصفح).
const memory = new Map<string, string>();
const writtenKeys: string[] = [];
(globalThis as any).localStorage = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => {
    writtenKeys.push(key);
    memory.set(key, String(value));
  },
  removeItem: (key: string) => void memory.delete(key),
};

import { runAgentLoop, resolveDateFromQuestion, dayLabelOf } from '../src/services/assistantAgentLoop';
import {
  DML_OPERATIONS,
  executeOperation,
  prepareOperation,
  undoOperation,
  clearPendingPlans,
  PermissionDeniedError,
  OperationNotAllowedError,
  ValidationError,
} from '../src/services/databaseManagementLayer';
import { loadAuditLog, clearAuditLog } from '../src/services/agentAuditLog';
import { createDailyLogbookDB, initializeDailyDatabase } from '../src/dailydb';
import { runAssistantOrchestrator } from '../src/services/assistantOrchestrator';

const db = () => {
  const instance = createDailyLogbookDB('agent');
  if (!instance.isInitialized()) initializeDailyDatabase();
  return instance;
};

const actor = { uid: 'teacher-1', role: 'teacher' as const };

test('حلقة الوكيل: طلب إضافة حصة يُجهَّز فقط ولا يُنفَّذ دون موافقة صريحة', async () => {
  const before = db().listLessons().length;
  const outcome = await runAgentLoop('أضف حصة جديدة يوم الأحد تتعلق بالتغذية عند النبات الأخضر', {
    level: '1am',
    owner: actor.uid,
  });
  assert.equal(outcome.kind, 'operationPrepared');
  assert.ok(outcome.plan);
  assert.equal(outcome.plan!.database, 'dailyLogbook');
  assert.equal(outcome.plan!.kind, 'create');
  assert.match(outcome.text, /لم يُنفَّذ أي شيء بعد/);
  assert.match(outcome.text, /موافقة وتنفيذ/);
  assert.ok(outcome.plan!.preview.some(line => /التغذية عند النبات الأخضر/.test(line)));
  // لا شيء في القاعدة قبل الموافقة
  assert.equal(db().listLessons().length, before);
  // الرفض الصريح: لا تغيير + تسجيل في سجل التدقيق
  const rejected = await executeOperation(outcome.plan!, { approved: false }, actor);
  assert.equal(rejected.status, 'rejected');
  assert.equal(db().listLessons().length, before);
  const logAfterReject = await loadAuditLog({ actorUid: actor.uid });
  assert.ok(logAfterReject.some(entry => entry.status === 'rejected'));
});

test('الموافقة الصريحة تُنفّذ فعليًا وتُقرأ النتيجة الحقيقية من القاعدة + سجل تدقيق', async () => {
  const outcome = await runAgentLoop('أضف حصة جديدة يوم الأحد تتعلق بالتغذية عند النبات الأخضر', {
    level: '1am',
    owner: actor.uid,
  });
  assert.equal(outcome.kind, 'operationPrepared');
  const execution = await executeOperation(outcome.plan!, { approved: true }, actor);
  assert.equal(execution.success, true);
  assert.equal(execution.status, 'executed');
  // النتيجة تأتي من قراءة فعلية: المعرّف والتاريخ والحالة مذكورة
  assert.match(execution.message, /أُنشئت الحصة فعلاً/);
  const lessons = db().listLessons();
  const created = lessons.find(item => item.lessonTitle === 'التغذية عند النبات الأخضر');
  assert.ok(created, 'الحصة موجودة فعلاً في الدفتر اليومي');
  assert.equal(created!.levelCode, '1AM');
  assert.equal(created!.date, execution.actualState?.date);
  assert.ok(execution.undoable);
  const audit = await loadAuditLog({ actorUid: actor.uid });
  const entry = audit.find(item => item.status === 'executed' && item.operationId === 'daily.lessons.create');
  assert.ok(entry);
  assert.match(entry!.resultSummary || '', /أُنشئت الحصة فعلاً/);
});

test('منع التكرار: نفس الحصة نفسها لا تُضاف مرتين', async () => {
  const outcome = await runAgentLoop('أضف حصة جديدة يوم الأحد تتعلق بالتغذية عند النبات الأخضر', {
    level: '1am',
    owner: actor.uid,
  });
  const execution = await executeOperation(outcome.plan!, { approved: true }, actor);
  assert.equal(execution.status, 'duplicate');
  assert.match(execution.message, /منع التكرار/);
});

test('التراجع يعكس الإنشاء فعليًا (حذف الحصة المنشأة)', async () => {
  const audit = await loadAuditLog({ actorUid: actor.uid });
  const entry = audit.find(item => item.status === 'executed' && item.operationId === 'daily.lessons.create');
  assert.ok(entry);
  const target = db().listLessons().find(item => item.lessonTitle === 'التغذية عند النبات الأخضر');
  assert.ok(target);
  const undo = await undoOperation(entry!.id, actor);
  assert.equal(undo.success, true);
  assert.equal(db().listLessons().some(item => item.id === target!.id), false, 'الحصة محذوفة فعلاً بعد التراجع');
});

test('إلغاء حصة ثم التراجع يعيد حالتها السابقة', async () => {
  const prepared = prepareOperation(
    'daily.lessons.create',
    { levelCode: '2AM', date: '2027-02-14', lessonTitle: 'درس الهرمونات', owner: actor.uid },
    actor,
  );
  const created = await executeOperation(prepared, { approved: true }, actor);
  assert.equal(created.success, true);
  const lessonId = String(created.actualState?.id || '');

  const cancelPlan = prepareOperation('daily.lessons.cancel', { id: lessonId, reason: 'مرض الأستاذ', owner: actor.uid }, actor);
  const cancelled = await executeOperation(cancelPlan, { approved: true }, actor);
  assert.equal(cancelled.success, true);
  assert.equal(db().getLesson(lessonId)?.status, 'cancelled');

  const undo = await undoOperation(String(cancelled.auditId), actor);
  assert.equal(undo.success, true);
  assert.equal(db().getLesson(lessonId)?.status, 'planned', 'التراجع أعاد الحالة السابقة فعليًا');
});

test('الهوية والصلاحيات: لا تنفيذ لعملية محضَّرة لمستخدم آخر', async () => {
  const outcome = await runAgentLoop('أضف حصة جديدة يوم الأحد تتعلق بالجهاز العصبي', {
    level: '1am',
    owner: actor.uid,
  });
  assert.equal(outcome.kind, 'operationPrepared');
  await assert.rejects(
    () => executeOperation(outcome.plan!, { approved: true }, { uid: 'teacher-2', role: 'teacher' }),
    PermissionDeniedError,
  );
  // ولم يُنفَّذ شيء
  assert.equal(db().listLessons().some(item => item.lessonTitle === 'الجهاز العصبي'), false);
});

test('القائمة البيضاء: لا وظائف حرة خارج العمليات المسموحة', () => {
  assert.throws(
    () => prepareOperation('drop.everything', {}, actor),
    OperationNotAllowedError,
  );
  assert.ok(DML_OPERATIONS['daily.lessons.create']);
  assert.ok(DML_OPERATIONS['platform.knowledge.save']);
});

test('التحقق من صحة البيانات قبل أي كتابة', () => {
  assert.throws(
    () => prepareOperation('daily.lessons.create', { levelCode: '2AM', lessonTitle: 'بلا تاريخ' }, actor),
    ValidationError,
  );
  assert.throws(
    () => prepareOperation('daily.lessons.create', { levelCode: '9AM', date: '2027-01-01' }, actor),
    ValidationError,
  );
});

test('تحذير التعارض: حصة أخرى في نفس التاريخ تظهر في التفاصيل', async () => {
  const first = prepareOperation(
    'daily.lessons.create',
    { levelCode: '3AM', date: '2027-03-01', lessonTitle: 'التنسيق الهرموني', owner: actor.uid },
    actor,
  );
  await executeOperation(first, { approved: true }, actor);
  const second = await runAgentLoop('أضف حصة في 2027-03-01 عن التنفس عند النبات', { level: '3am', owner: actor.uid });
  assert.equal(second.kind, 'operationPrepared');
  assert.ok(second.plan!.warnings.some(warning => /نفس التاريخ/.test(warning)));
});

test('عزل القاعدتين: عملية الدفتر اليومي تكتب فقط في نطاقها ولا تلمس مفاتيح المنصة', async () => {
  writtenKeys.length = 0;
  const outcome = await runAgentLoop('أضف حصة في 2027-04-05 عن الدورة الدموية', { level: '4am', owner: actor.uid });
  await executeOperation(outcome.plan!, { approved: true }, actor);
  const dailyWrites = writtenKeys.filter(key => key.startsWith('snv_dailydb_v1::'));
  assert.ok(dailyWrites.length > 0);
  // كل الكتابات إما داخل نطاق الدفتر اليومي أو في سجل التدقيق (بنية الوكيل) — ولا شيء في بيانات المنصة.
  const foreign = writtenKeys.filter(key =>
    !key.startsWith('snv_dailydb_v1::') && !key.startsWith('snv-edu-pro.agent-audit-log'));
  assert.deepEqual(foreign, [], 'لا كتابة خارج نطاق الدفتر اليومي وسجل التدقيق');
});

test('عمليات القراءة لا تتطلب موافقة وتبقى ضمن قائمة الوظائف', async () => {
  const read = DML_OPERATIONS['platform.knowledge.search'];
  const result = await read.execute({ actor, params: { query: 'التربة', level: '1am', owner: actor.uid } });
  assert.match(result.resultSummary, /أُعيدت \d+ معلومة/);
});

test('المساعد يعرض العملية بانتظار الموافقة دون تنفيذ، والأسئلة العادية تبقى استرجاعًا', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: unknown) => {
    throw new Error(`لا شبكة: ${String(url)}`);
  }) as typeof fetch;
  try {
    const agentOutcome = await runAssistantOrchestrator({
      question: 'أضف حصة جديدة يوم الأحد تتعلق بالتغذية عند النبات الأخضر',
      level: '1am',
      curriculum: [],
      localFirst: true,
    });
    assert.ok(agentOutcome.agentOperation, 'العملية محضَّرة مع الرد');
    assert.equal(agentOutcome.agentOperation!.kind, 'create');
    assert.match(agentOutcome.text, /لم يُنفَّذ أي شيء بعد/);

    const normal = await runAssistantOrchestrator({
      question: 'اشرح لي عملية الهضم عند الإنسان',
      level: '1am',
      curriculum: [],
      localFirst: true,
    });
    assert.equal(normal.agentOperation, undefined);
  } finally {
    globalThis.fetch = original;
  }
});

test('حل التاريخ من اللغة الطبيعية', () => {
  const reference = new Date('2027-01-04T08:00:00'); // اثنين
  assert.equal(resolveDateFromQuestion('أضف حصة غداً عن الهضم', reference), '2027-01-05');
  assert.equal(resolveDateFromQuestion('أضف حصة بعد غد عن الهضم', reference), '2027-01-06');
  assert.equal(resolveDateFromQuestion('أضف حصة يوم الأحد عن الهضم', reference), '2027-01-10');
  assert.equal(resolveDateFromQuestion('أضف حصة في 2027-05-05', reference), '2027-05-05');
  assert.equal(dayLabelOf('2027-01-10'), 'الأحد');
});

test('سجل التدقيق يعزل المستخدمين', async () => {
  const mine = await loadAuditLog({ actorUid: 'teacher-1' });
  const other = await loadAuditLog({ actorUid: 'teacher-2' });
  assert.ok(mine.length > 0);
  assert.equal(other.length, 0);
  await clearAuditLog();
  clearPendingPlans();
});
