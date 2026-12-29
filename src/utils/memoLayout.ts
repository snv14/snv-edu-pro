import type { LessonMemo } from '../types';

export type MemoStage = 'intro' | 'problem' | 'activities' | 'irsae' | 'assessment' | 'note';
export const MEMO_STAGES: { key: MemoStage; label: string; duration?: string }[] = [
  { key: 'intro', label: 'وضعية الانطلاق', duration: '10 دقائق' },
  { key: 'problem', label: 'المشكل والفرضيات' },
  { key: 'activities', label: 'البحث والتقصي' },
  { key: 'irsae', label: 'إرساء الموارد المعرفية', duration: '05 دقائق' },
  { key: 'assessment', label: 'التقويم', duration: '5 دقائق' },
  { key: 'note', label: 'الملاحظة' },
];
export const DEFAULT_MEMO_NOTE = 'الأربعين دقيقة المتبقية تخصص للنشاطات إذا كان نشاط طويل تخصص له كل الوقت أو إذا كان بسيط فتنجز عدة أنشطة في الحصة مع احترام الحجم الساعي المخصص لكل وضعية تعلمية من المنهاج والمخططات السنوية.';
export function memoStage(lesson: LessonMemo, key: MemoStage) {
  const base = MEMO_STAGES.find(s => s.key === key)!;
  return { label: lesson.memoLayout?.[key]?.label ?? base.label,
    duration: lesson.memoLayout?.[key]?.duration ?? base.duration ?? '',
    hidden: lesson.memoLayout?.[key]?.hidden ?? false };
}
