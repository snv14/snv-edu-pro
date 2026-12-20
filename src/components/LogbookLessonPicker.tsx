import React, { useMemo } from 'react';
import type { LessonMemo } from '../types';

export interface LogbookLessonSelection {
  midan: string;
  maqta: string;
  mawrid: string;
  ta3alom: string;
  moshkila?: string;
  taqwim?: string;
  wasail?: string;
  irsaaText?: string;
  activitiesList?: string[];
  manualEdited: true;
  sourceSequenceId?: string;
  sourceResourceId?: string;
  sourceLearningUnitId?: string;
  content: string;
}

interface LogbookLessonPickerProps {
  lessons: LessonMemo[];
  value?: { midan?: string; maqta?: string; mawrid?: string; ta3alom?: string };
  onSelect: (selection: LogbookLessonSelection) => void;
  className?: string;
}

/**
 * منتقٍ متسلسل (الميدان ← المقطع ← المورد ← تعلم مورد) للدفتر اليومي
 * يربط الحصة مباشرة بقاعدة بيانات المذكرات والمناهج القائمة.
 */
export const LogbookLessonPicker: React.FC<LogbookLessonPickerProps> = ({
  lessons,
  value,
  onSelect,
  className = '',
}) => {
  const midanOptions = useMemo(
    () => Array.from(new Set(lessons.map((l) => l.midan).filter(Boolean))),
    [lessons]
  );

  const selectedMidan = value?.midan || '';
  const maqtaOptions = useMemo(
    () =>
      Array.from(
        new Set(
          lessons
            .filter((l) => !selectedMidan || l.midan === selectedMidan)
            .map((l) => l.maqta)
            .filter(Boolean)
        )
      ),
    [lessons, selectedMidan]
  );

  const selectedMaqta = value?.maqta || '';
  const mawridOptions = useMemo(
    () =>
      Array.from(
        new Set(
          lessons
            .filter(
              (l) =>
                (!selectedMidan || l.midan === selectedMidan) &&
                (!selectedMaqta || l.maqta === selectedMaqta)
            )
            .map((l) => l.mawrid)
            .filter(Boolean)
        )
      ),
    [lessons, selectedMidan, selectedMaqta]
  );

  const selectedMawrid = value?.mawrid || '';
  const ta3alomOptions = useMemo(
    () =>
      lessons.filter(
        (l) =>
          (!selectedMidan || l.midan === selectedMidan) &&
          (!selectedMaqta || l.maqta === selectedMaqta) &&
          (!selectedMawrid || l.mawrid === selectedMawrid)
      ),
    [lessons, selectedMidan, selectedMaqta, selectedMawrid]
  );

  const applyLesson = (lesson: LessonMemo) => {
    const activitiesList = (lesson.anshita || []).map((a) => a.title).filter(Boolean);
    onSelect({
      midan: lesson.midan,
      maqta: lesson.maqta,
      mawrid: lesson.mawrid,
      ta3alom: lesson.ta3alom,
      moshkila: lesson.moshkila,
      taqwim: lesson.taqwim,
      wasail: lesson.wasail,
      irsaaText: lesson.irsae,
      activitiesList,
      manualEdited: true,
      sourceSequenceId: lesson.sourceSequenceId,
      sourceResourceId: lesson.sourceResourceId,
      sourceLearningUnitId: lesson.sourceLearningUnitId,
      content: [lesson.ta3alom, ...activitiesList].filter(Boolean).join('\n'),
    });
  };

  const selectClass =
    'rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11.5px] font-medium text-slate-800 focus:border-sky-600 focus:outline-none min-w-0';

  return (
    <div
      className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5 print:hidden ${className}`}
      dir="rtl"
    >
      <select
        className={selectClass}
        value={selectedMidan}
        onChange={(e) => {
          const midan = e.target.value;
          const first = lessons.find((l) => l.midan === midan);
          if (first) applyLesson(first);
        }}
        aria-label="الميدان"
      >
        <option value="">اختر الميدان</option>
        {midanOptions.map((m) => (
          <option key={m} value={m}>{m}</option>
        ))}
      </select>

      <select
        className={selectClass}
        value={selectedMaqta}
        onChange={(e) => {
          const maqta = e.target.value;
          const first = lessons.find(
            (l) => (!selectedMidan || l.midan === selectedMidan) && l.maqta === maqta
          );
          if (first) applyLesson(first);
        }}
        aria-label="المقطع التعلمي"
      >
        <option value="">اختر المقطع</option>
        {maqtaOptions.map((m) => (
          <option key={m} value={m}>{m}</option>
        ))}
      </select>

      <select
        className={selectClass}
        value={selectedMawrid}
        onChange={(e) => {
          const mawrid = e.target.value;
          const first = lessons.find(
            (l) =>
              (!selectedMidan || l.midan === selectedMidan) &&
              (!selectedMaqta || l.maqta === selectedMaqta) &&
              l.mawrid === mawrid
          );
          if (first) applyLesson(first);
        }}
        aria-label="المورد التعلمي"
      >
        <option value="">اختر المورد</option>
        {mawridOptions.map((m) => (
          <option key={m} value={m}>{m}</option>
        ))}
      </select>

      <select
        className={selectClass}
        value={value?.ta3alom || ''}
        onChange={(e) => {
          const ta3alom = e.target.value;
          const found = ta3alomOptions.find((l) => l.ta3alom === ta3alom);
          if (found) applyLesson(found);
        }}
        aria-label="تعلم مورد"
      >
        <option value="">اختر تعلم مورد</option>
        {ta3alomOptions.map((l, idx) => (
          <option key={`${l.sourceLearningUnitId || l.ta3alom}-${idx}`} value={l.ta3alom}>
            {l.ta3alom}
          </option>
        ))}
      </select>
    </div>
  );
};
