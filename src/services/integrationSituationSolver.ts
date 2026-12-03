import { INTEGRATION_CRITERIA, type IntegrationCriterion, type IntegrationKey, uid } from './correctionMemoModel';

export interface IntegrationSolutionInput {
  situationText: string;
  level: string;
  subject: string;
  relatedLessonContext?: string;
  criteria: IntegrationCriterion[];
  /** صورة سند منفصل فقط عندما تعذّر استخراج نصها. */
  attachment?: { name: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'; dataUrl: string };
}

const REQUIRED: Record<IntegrationKey, number> = { wajaha: 3, isti3mal: 3, insijam: 3, itqan: 1 };
export const AI_NOT_CONFIGURED = 'ميزة الاقتراح بالذكاء الاصطناعي تتطلب تفعيل مزود الذكاء الاصطناعي في إعدادات الخادم';

/** يقترح فقط: لا يقيّم ورقة تلميذ ولا يوزع نقاطًا. */
export async function generateIntegrationSolution(input: IntegrationSolutionInput): Promise<IntegrationCriterion[]> {
  const situation = input.situationText.trim();
  if (!/[\p{L}\p{N}]/u.test(situation)) throw new Error('أدخل نص الوضعية والسند والتعليمات قبل طلب الاقتراح.');
  if (situation.length > 120_000) throw new Error('نص الوضعية طويل جدًا؛ اختصره يدويًا قبل طلب الاقتراح.');
  const criteria = INTEGRATION_CRITERIA.map(definition => input.criteria.find(item => item.key === definition.key));
  if (criteria.some(item => !item)) throw new Error('معايير الوضعية غير مكتملة؛ أعد فتح قالب المذكرة.');
  const prompt = `أنت مساعد تربوي يقترح عناصر تصحيح أولية للوضعية الإدماجية في التعليم المتوسط الجزائري.
اقرأ نص الوضعية والسند والتعليمات حرفيًا. لا تؤلف وضعية أخرى، ولا تغيّر معطياتها ولا تخترع بيانات أو وثائق مفقودة. إن كانت المعطيات غير كافية، اذكر ذلك ضمن العنصر المناسب بدل اختلاقها. لا تقيّم خط أو ورقة تلميذ غير موجودة.
المستوى: ${input.level}
المادة: ${input.subject}
سياق منهجي للاستئناس فقط، لا تستخدم منه تفاصيل تناقض السند أو تضيف معطيات إليه: ${input.relatedLessonContext?.trim() || 'غير متوفر'}
نص الوضعية والسند والتعليمات:\n${situation}
لا تضف نقاطًا ولا توزع العلامات.
نظّم عناصر الإجابة حصراً وفق المعايير الرسمية التالية وبالترتيب:
1. الوجاهة: فهم المطلوب وربطه بالمشكل والسند المناسب.
2. الاستعمال السليم لأدوات المادة: المفاهيم والمصطلحات العلمية واستغلال السندات والربط بالمكتسبات دون اختراع.
3. الانسجام: تسلسل الأفكار وترابط الإجابة دون تناقض.
4. الإتقان: تنظيم الإجابة وسلامة اللغة والنصائح الملائمة عند طلبها؛ لا تدّع مشاهدة خط التلميذ.
هذا اقتراح أولي يحتاج مراجعة واعتماد الأستاذ، وليس تصحيحًا نهائيًا.
أجب حصراً بكائن JSON صالح بلا نص قبله أو بعده، يحتوي ثلاثة نصوص غير فارغة لكل معيار من الثلاثة الأولى ونصًا واحدًا للإتقان، كما يلي:
{"wajaha":["...","...","..."],"isti3mal":["...","...","..."],"insijam":["...","...","..."],"itqan":["..."]}`;
  let response: Response;
  try {
    response = await fetch('/api/gemini/generate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, useWeb: false, ...(input.attachment ? { attachments: [input.attachment] } : {}) }),
    });
  } catch {
    throw new Error('تعذر الاتصال بخدمة اقتراح الحل. تحقق من اتصال المنصة بالخادم.');
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = typeof payload?.error === 'string' ? payload.error.trim() : '';
    if (response.status === 503 || /GEMINI_API_KEY مطلوب|^لا يوجد مزود AI نصي متاح حالياً\.\s*$/.test(detail)) throw new Error(AI_NOT_CONFIGURED);
    throw new Error('تعذر توليد اقتراح الوضعية. تحقق من إعدادات مزود الذكاء الاصطناعي ثم أعد المحاولة.');
  }
  const raw = typeof payload?.text === 'string' ? payload.text.trim() : '';
  // بعض النماذج تغلّف JSON بسياج Markdown، دون قبول نص إضافي خارجه.
  const json = raw.replace(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i, '$1').trim();
  let parsed: unknown;
  try { parsed = JSON.parse(json); } catch { throw new Error('تعذر قراءة اقتراح الوضعية: لم تُرجع الخدمة JSON صالحًا.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('اقتراح الوضعية لا يحتوي معايير صحيحة؛ أعد المحاولة.');
  const record = parsed as Record<string, unknown>;
  if (Object.keys(record).length !== 4 || INTEGRATION_CRITERIA.some(c => {
    const items = record[c.key];
    return !Array.isArray(items) || items.length !== REQUIRED[c.key] || items.some(item => typeof item !== 'string' || !/[\p{L}\p{N}]/u.test(item) || item.length > 1000);
  })) throw new Error('اقتراح الوضعية غير مكتمل: يلزم 3 مؤشرات لكل معيار أول وواحد للإتقان.');
  return criteria.map(criterion => {
    const current = criterion!;
    const suggestions = record[current.key] as string[];
    const indicators = current.indicators.map(item => ({ ...item }));
    suggestions.forEach((text, index) => {
      const original = indicators[index] || { id: uid('ind'), text: '', points: '' };
      indicators[index] = { ...original, text: text.trim(), aiNeedsReview: true };
    });
    return { ...current, indicators };
  });
}

/** لا يستبدل تعديلًا حدث أثناء انتظار الشبكة ويحافظ على النقاط الحالية. */
export function mergeIntegrationSolution(current: IntegrationCriterion[], snapshot: IntegrationCriterion[], solution: IntegrationCriterion[]): IntegrationCriterion[] | null {
  if (current.length !== snapshot.length || current.length !== solution.length) return null;
  for (const [index, before] of snapshot.entries()) {
    const now = current[index];
    if (!now || now.id !== before.id || now.key !== before.key || now.indicators.length !== before.indicators.length) return null;
    if (now.indicators.some((indicator, i) => indicator.id !== before.indicators[i].id || indicator.text !== before.indicators[i].text || indicator.aiNeedsReview !== before.indicators[i].aiNeedsReview)) return null;
  }
  return current.map(criterion => {
    const proposed = solution.find(item => item.key === criterion.key);
    if (!proposed) return criterion;
    return { ...criterion, indicators: proposed.indicators.map((item, i) => ({ ...item, points: criterion.indicators[i]?.points ?? item.points })) };
  });
}
