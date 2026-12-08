import { TextRun } from 'docx';
import {
  getEffectiveDocxFontMeta,
  scaleDocxFontSize,
  tokenizePedagogicalLine,
  type HandwritingExportArea,
  type HandwritingStyleSettings,
  type PenRole,
} from '../services/handwritingStyle';

// منقولة كما هي من services/handwritingStyle.ts: الخدمة تستعملها واجهات تُحمَّل عند فتح المنصة،
// فكان استيراد TextRun هناك يُدخل مكتبة docx كاملة في الحزمة الأولية. هنا لا تُحمَّل إلا مع مصدّرات Word.

/**
 * تحويل النص التعليمي إلى مصفوفة TextRun قابلة للتعديل في ملفات Word (.docx)
 * بنفس ألوان الأقلام الستة وبخط عربي مضمّن متوافق مع RTL.
 */
export function buildDocxTextRuns(
  rawText: string,
  settings: HandwritingStyleSettings,
  options: {
    size?: number;
    bold?: boolean;
    defaultRole?: PenRole;
    fallbackColorHex?: string;
    fontName?: string;
    area?: HandwritingExportArea;
  } = {}
): TextRun[] {
  const safeInput = String(rawText ?? '');
  const area = options.area ?? 'all';
  const { active, fontMeta } = getEffectiveDocxFontMeta(settings, area);
  const size = scaleDocxFontSize(options.size ?? 22, settings, area);
  const wordFont = options.fontName || fontMeta.wordFontName;
  const fontAttrs = {
    ascii: wordFont,
    hAnsi: wordFont,
    cs: wordFont,
    hint: 'cs',
  };

  const stripHash = (hex: string) => hex.replace(/^#/, '').toUpperCase();
  const lines = safeInput.split('\n');

  return lines.flatMap((line, lineIdx) => {
    const runs: TextRun[] = [];
    if (!active) {
      const parts = line.split(/(<u>.*?<\/u>)/g);
      parts.forEach((part) => {
        const isU = part.startsWith('<u>') && part.endsWith('</u>');
        const text = isU ? part.slice(3, -4) : part;
        if (!text) return;
        runs.push(
          new TextRun({
            text,
            bold: options.bold,
            boldComplexScript: options.bold,
            underline: isU ? { type: 'single', color: options.fallbackColorHex || '000000' } : undefined,
            color: options.fallbackColorHex || '000000',
            rightToLeft: true,
            size,
            sizeComplexScript: size,
            font: fontAttrs,
          })
        );
      });
    } else {
      const tokens = tokenizePedagogicalLine(line, options.defaultRole || 'bodyBlack');
      tokens.forEach((tok) => {
        if (!tok.text) return;
        const hex = stripHash(settings.palette[tok.role] || settings.palette.bodyBlack);
        const isBold = Boolean(options.bold || tok.bold);
        runs.push(
          new TextRun({
            text: tok.text,
            bold: isBold,
            boldComplexScript: isBold,
            underline: tok.underline
              ? {
                  type: 'single',
                  color:
                    tok.role === 'titleBlue'
                      ? stripHash(settings.palette.subRed)
                      : hex,
                }
              : undefined,
            color: hex,
            rightToLeft: true,
            size,
            sizeComplexScript: size,
            font: fontAttrs,
          })
        );
      });
    }

    if (lineIdx < lines.length - 1) {
      runs.push(new TextRun({ break: 1 }));
    }
    return runs;
  });
}
