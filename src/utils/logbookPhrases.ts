/**
 * ============================================================================
 *  مكتبة العبارات الجاهزة للدفتر اليومي للأستاذ
 * ============================================================================
 *
 * عبارات تربوية جاهزة قابلة للاختيار عند إدخال الملاحظات أو محتوى الحصة،
 * مع إمكانية إضافة عبارات خاصة بالأستاذ وحفظها في التخزين المحلي.
 *
 * لا تُنشئ هذه الوحدة قاعدة بيانات جديدة؛ تُحفظ العبارات الخاصة فقط تحت
 * مفتاح محلي مخصص داخل قاعدة المنصة الحالية.
 */

const CUSTOM_PHRASES_KEY = 'daftar_logbook_custom_phrases_v1';

/** عبارات جاهزة لملاحظات الحصص. */
export const READY_NOTE_PHRASES: string[] = [
  'تم إنجاز جميع الأنشطة المقررة.',
  'تم إنجاز جزء من الأنشطة.',
  'تم تأجيل النشاط إلى الحصة القادمة.',
  'تم تقديم دعم للمتعلمين.',
  'تم تسجيل صعوبات في استيعاب بعض التعلمات.',
  'النتائج العامة للقسم متوسطة.',
  'لم ينجز بسبب غياب الأستاذ.',
  'لم ينجز بسبب إجراء فرض.',
  'لم ينجز بسبب إجراء اختبار.',
  'تمت مناقشة الوضعية المشكلة مع المتعلمين.',
  'تم تثبيت التعلمات المستهدفة.',
  'تم توزيع أوراق الفرض أو الاختبار على التلاميذ.',
  'تم تصحيح الأخطاء الشائعة.',
  'تم تقديم توجيهات للمتعلمين.',
];

/** عبارات نتائج التقويم الجاهزة (حصة تصحيح فرض أو اختبار). */
export const EVALUATION_RESULT_PHRASES: string[] = [
  'نتائج جيدة.',
  'نتائج متوسطة.',
  'نتائج ضعيفة.',
  'تفاوت في مستوى التحصيل.',
  'وجود صعوبات في استيعاب بعض التعلمات.',
  'الحاجة إلى دعم ومعالجة.',
];

/** عناصر حصة «تصحيح فرض أو اختبار» الجاهزة القابلة للاختيار والتعديل. */
export const CORRECTION_SESSION_ELEMENTS: string[] = [
  'توزيع أوراق الفرض أو الاختبار على التلاميذ.',
  'مناقشة الأسئلة مع التلاميذ.',
  'كتابة عناصر التصحيح النموذجي على السبورة.',
  'مناقشة الإجابات الصحيحة وتبريرها.',
  'تصحيح الأخطاء الشائعة.',
  'تثبيت المعارف والتعلمات المستهدفة.',
  'مناقشة النتائج العامة للقسم.',
  'تقديم توجيهات للمتعلمين.',
];

/** أنواع التقويم المتاحة داخل الحصة. */
export const EVALUATION_TYPES: string[] = [
  'تقويم تشخيصي',
  'تقويم تكويني',
  'تقويم ختامي',
  'أسئلة شفوية',
  'تمارين تطبيقية',
  'وضعية تقويمية',
];

/** قراءة العبارات الخاصة المحفوظة من التخزين المحلي. */
export function readCustomPhrases(): string[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PHRASES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((p): p is string => typeof p === 'string' && p.trim().length > 0);
  } catch {
    return [];
  }
}

/** حفظ العبارات الخاصة في التخزين المحلي. */
export function writeCustomPhrases(phrases: string[]): void {
  try {
    localStorage.setItem(CUSTOM_PHRASES_KEY, JSON.stringify(phrases));
  } catch {
    /* يُتجاهل بهدوء عند امتلاء التخزين */
  }
}

/** إضافة عبارة خاصة جديدة (دون تكرار). */
export function addCustomPhrase(phrase: string): string[] {
  const clean = (phrase || '').trim();
  if (!clean) return readCustomPhrases();
  const current = readCustomPhrases();
  if (!current.includes(clean)) {
    current.push(clean);
    writeCustomPhrases(current);
  }
  return current;
}

/** حذف عبارة خاصة. */
export function removeCustomPhrase(phrase: string): string[] {
  const current = readCustomPhrases().filter((p) => p !== phrase);
  writeCustomPhrases(current);
  return current;
}

/** تعديل عبارة خاصة محفوظة دون تكرار أو فقدان بقية العبارات. */
export function updateCustomPhrase(oldPhrase: string, newPhrase: string): string[] {
  const clean = (newPhrase || '').trim();
  if (!clean) return readCustomPhrases();
  const current = readCustomPhrases();
  const idx = current.indexOf(oldPhrase);
  if (idx === -1) return current;
  if (clean !== oldPhrase && current.includes(clean)) {
    const next = current.filter((_, i) => i !== idx);
    writeCustomPhrases(next);
    return next;
  }
  const next = [...current];
  next[idx] = clean;
  writeCustomPhrases(next);
  return next;
}

/** كل عبارات الملاحظات المتاحة: الجاهزة + الخاصة. */
export function allNotePhrases(): string[] {
  return [...READY_NOTE_PHRASES, ...readCustomPhrases()];
}

/** كل عبارات نتائج التقويم المتاحة: الجاهزة + الخاصة. */
export function allEvaluationResultPhrases(): string[] {
  return [...EVALUATION_RESULT_PHRASES, ...readCustomPhrases()];
}
