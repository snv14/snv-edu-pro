/**
 * جدول التصحيح المعتمد في إجابات «رفيق علوم الطبيعة والحياة».
 * العناوين حرفيًا كما تحددها سياسة المحادثة:
 * | السؤال | الإجابة المنتظرة | ملاحظة على إجابة التلميذ | العلامة |
 */

export const CORRECTION_TABLE_HEADERS = ['السؤال', 'الإجابة المنتظرة', 'ملاحظة على إجابة التلميذ', 'العلامة'] as const;

export const CORRECTION_TABLE_HEADER_LINE = `| ${CORRECTION_TABLE_HEADERS.join(' | ')} |`;

export interface CorrectionTableRow {
  question: string;
  expectedAnswer: string;
  studentNote: string;
  mark: string;
}

const cell = (value: string): string =>
  String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

/**
 * يبني جدول التصحيح بالعناوين المعتمدة حرفيًا.
 * يُعرض التصحيح في هذا الجدول «عند ملاءمته» فقط؛ يُعاد نص فارغ عند غياب الصفوف
 * بدل عرض جدول بلا محتوى.
 */
export function buildCorrectionTable(rows: CorrectionTableRow[]): string {
  if (!Array.isArray(rows) || !rows.length) return '';
  const separator = `| ${CORRECTION_TABLE_HEADERS.map(() => '---').join(' | ')} |`;
  const body = rows.map(
    row =>
      `| ${cell(row.question)} | ${cell(row.expectedAnswer)} | ${cell(row.studentNote)} | ${cell(row.mark)} |`,
  );
  return [CORRECTION_TABLE_HEADER_LINE, separator, ...body].join('\n');
}
