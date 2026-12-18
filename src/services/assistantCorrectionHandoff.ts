/**
 * ربط محادثة «رفيق علوم الطبيعة والحياة» بمذكرة التصحيح المعتمدة في المنصة:
 * يحوّل مسودة المساعد (بما فيها جداول التصحيح) إلى بيانات مذكرة التصحيح
 * القائمة على القالب المعتمد، دون إعادة إدخال يدوي ودون اختراع علامات.
 */

import {
  createDefaultCorrectionMemo,
  uid,
  type CorrectionMemoData,
  type CorrectionQuestion,
} from './correctionMemoModel';

export const CORRECTION_MEMO_TITLE = 'مذكرة التصحيح (الإجابة النموذجية وسلّم التنقيط)';

/** طلب صريح لتحضير أو نقل مذكرة التصحيح داخل المحادثة. */
export function wantsCorrectionMemo(question: string): boolean {
  const q = String(question || '');
  return /مذكرة\s*التصحيح|مذكرة\s*تصحيح|سلّم\s*التنقيط|سلم\s*التنقيط|الإجابة\s*النموذجية|الاجابه\s*النموذجيه|نموذج\s*التصحيح/i.test(q);
}

export interface CorrectionTableRow {
  question: string;
  expected: string;
  note: string;
  mark: string;
}

const splitRowCells = (line: string): string[] =>
  line
    .split(/(?<!\\)\|/)
    .map(cell => cell.replace(/\\\|/g, '|').trim())
    .filter((cell, idx, all) => !(idx === 0 && cell === '') && !(idx === all.length - 1 && cell === ''));

/** يقرأ صفوف جدول التصحيح (عمود: السؤال | الإجابة المنتظرة | ملاحظة | العلامة). */
export function parseCorrectionTable(text: string): CorrectionTableRow[] {
  const rows: CorrectionTableRow[] = [];
  for (const rawLine of String(text || '').split('\n')) {
    if (!rawLine.includes('|')) continue;
    const cells = splitRowCells(rawLine);
    if (cells.length < 4) continue;
    if (cells.every(cell => /^[-: ]*$/.test(cell))) continue; // سطر فاصل الجدول
    if (/السؤال/.test(cells[0]) && /الإجابة/.test(cells[1])) continue; // رأس الجدول
    if (cells.slice(0, 4).every(cell => !cell)) continue;
    rows.push({ question: cells[0], expected: cells[1], note: cells[2] || '', mark: cells[3] || '' });
  }
  return rows;
}

export interface CorrectionHandoffInput {
  text: string;
  question?: string;
  level?: string;
  examType?: 'فرض' | 'اختبار';
}

/**
 * يبني مسودة مذكرة تصحيح على القالب المعتمد في المنصة من نتيجة المحادثة.
 * العلامات والإجابات المنتظرة تبقى «مقترحة» (needsReview) حتى يراجعها الأستاذ ويعتمدها.
 */
export function buildCorrectionMemoDraft(input: CorrectionHandoffInput): CorrectionMemoData {
  const question = String(input.question || '');
  const examType: 'فرض' | 'اختبار' = input.examType || (/فرض/.test(question) ? 'فرض' : 'اختبار');
  const memo = createDefaultCorrectionMemo(examType, 2);
  if (input.level && input.level !== 'all') memo.level = input.level;
  if (wantsCorrectionMemo(question)) {
    memo.title = question.trim().slice(0, 120) || CORRECTION_MEMO_TITLE;
  }
  memo.notes = memo.notes.map((note, index) =>
    index === 0
      ? 'مسودة أولية من «رفيق علوم الطبيعة والحياة» — تحتاج مراجعة واعتماد الأستاذ قبل الطباعة أو الحفظ النهائي.'
      : note,
  );

  const rows = parseCorrectionTable(input.text);
  if (rows.length) {
    const questions: CorrectionQuestion[] = rows.map((row, index) => ({
      id: uid('q'),
      number: String(index + 1),
      text: row.question,
      points: row.mark,
      expected: row.expected,
      source: 'ai',
      needsReview: true,
      answerState: row.expected.trim() ? 'suggested' : 'missing',
      answerSourceLabel: 'اقتراح المساعد — غير معتمد',
      teacherNote: row.note || undefined,
    }));
    if (memo.exercises[0]) {
      memo.exercises[0] = { ...memo.exercises[0], questions };
    }
  }

  memo.updatedAt = new Date().toISOString();
  return memo;
}
