/**
 * ختم الأستاذ الرقمي — مصدر واحد للرسم في كل مكان (الشاشة، PDF، الطباعة، Word).
 *
 * كانت هناك أربع نسخ مختلفة (المكوّن + ثلاث نسخ في مصدّرات Word) بنصوص أفقية طويلة
 * تتجاوز الدائرة وحدود الصورة فتُقص («الجمهورية الجزائرية الديمقراطية الشعبية» بخط 25 داخل لوحة 420px).
 * هنا: كل نص محصور داخل حلقته أو داخل وتر الدائرة عند سطره، مع `textLength` عند الحاجة،
 * وكل الرسم داخل viewBox (لا يعتمد على overflow: visible الذي يتجاهله html2canvas وWord).
 */
import type { MemoConfig } from '../types';

export type TeacherStampColor = 'blue' | 'purple' | 'red' | 'teal';

export const TEACHER_STAMP_COLORS: Record<TeacherStampColor, { border: string; text: string; bg: string }> = {
  blue: { border: '#1d4ed8', text: '#1e40af', bg: 'rgba(239, 246, 255, 0.55)' },
  purple: { border: '#7c3aed', text: '#6d28d9', bg: 'rgba(250, 245, 255, 0.55)' },
  red: { border: '#c2185b', text: '#9d174d', bg: 'rgba(253, 242, 248, 0.55)' },
  teal: { border: '#0f766e', text: '#115e59', bg: 'rgba(240, 253, 250, 0.55)' },
};

export const stampColorForLevel = (level?: string): TeacherStampColor =>
  level === '1am' ? 'blue' : level === '2am' ? 'purple' : level === '3am' ? 'teal' : 'red';

const VIEW = 200;
const C = VIEW / 2;
const FONT = 'Arial, Tahoma, "Segoe UI", sans-serif';

const escapeXml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

/** تقدير عرض سطر عربي (متوسط عرض الحرف ≈ 0.56 من حجم الخط). */
export const estimateTextWidth = (text: string, fontSize: number): number => [...text].length * fontSize * 0.56;

/** نص لا يتجاوز `maxWidth`: يُضغط بـ textLength فقط إذا كان التقدير أطول من المتاح. */
const fittedText = (text: string, fontSize: number, maxWidth: number): string =>
  estimateTextWidth(text, fontSize) > maxWidth
    ? ` textLength="${maxWidth.toFixed(1)}" lengthAdjust="spacingAndGlyphs"`
    : '';

/** نصف الوتر الأفقي للدائرة نصف قطرها r عند المسافة dy من المركز. */
const halfChord = (r: number, dy: number): number => Math.sqrt(Math.max(0, r * r - dy * dy));

export interface TeacherStampSvgOptions {
  color?: TeacherStampColor;
  /** بادئة فريدة لمعرّفات المسارات (لتعدد الأختام في الصفحة نفسها). */
  idPrefix?: string;
  /** الأبعاد الخارجية لعنصر svg (افتراضيًا 100% ليملأ حاويته). */
  width?: number | string;
  height?: number | string;
}

export function teacherStampLines(config: Pick<MemoConfig, 'teacherName' | 'teacherGrade' | 'schoolName'>) {
  const grade = (config.teacherGrade || 'أستاذ المادة')
    .replace('للتعليم المتوسط', '')
    .replace('في التعليم المتوسط', '')
    .trim() || 'أستاذ المادة';
  return {
    name: (config.teacherName || '').trim(),
    grade,
    school: (config.schoolName || '').trim().slice(0, 40),
  };
}

export function buildTeacherStampSvg(
  config: Pick<MemoConfig, 'teacherName' | 'teacherGrade' | 'schoolName'>,
  options: TeacherStampSvgOptions = {},
): string {
  const palette = TEACHER_STAMP_COLORS[options.color || 'blue'];
  const id = (options.idPrefix || 'stamp').replace(/[^a-zA-Z0-9_-]/g, '_');
  const width = options.width ?? '100%';
  const height = options.height ?? '100%';
  const { name, grade, school } = teacherStampLines(config);

  const outerR = 94;
  const innerR = 70;
  // الحلقة بين 70 و94: خط 11 ⇒ ارتفاع ≈ 11؛ القاعدة العلوية على 78 (يصعد حتى ~89)،
  // والسفلية على 87 (تنزل نحو المركز حتى ~76) ⇒ النصّان داخل الحلقة دائمًا.
  const topR = 78;
  const bottomR = 87;
  const ringFont = 10.5;
  const topText = 'الجمهورية الجزائرية الديمقراطية الشعبية';
  const bottomText = '★ وزارة التربية الوطنية ★';
  const topArc = `M ${C - topR} ${C} A ${topR} ${topR} 0 0 1 ${C + topR} ${C}`;
  const bottomArc = `M ${C - bottomR} ${C} A ${bottomR} ${bottomR} 0 0 0 ${C + bottomR} ${C}`;
  const topMax = Math.PI * topR * 0.8;
  const bottomMax = Math.PI * bottomR * 0.62;

  const line = (text: string, y: number, size: number, weight: string | number, extra = '') => {
    if (!text) return '';
    const max = 2 * halfChord(innerR - 6, Math.abs(y - size * 0.35 - C)) ;
    return `<text x="${C}" y="${y}" text-anchor="middle" direction="rtl" font-family='${FONT}' font-size="${size}" font-weight="${weight}" fill="${palette.text}"${fittedText(text, size, max)}${extra}>${escapeXml(text)}</text>`;
  };

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${VIEW} ${VIEW}" role="img" aria-label="${escapeXml(`ختم الأستاذ ${name}`)}">`
    + `<defs><path id="${id}-top" d="${topArc}" fill="none"/><path id="${id}-bottom" d="${bottomArc}" fill="none"/></defs>`
    + `<circle cx="${C}" cy="${C}" r="${outerR}" fill="${palette.bg}" stroke="${palette.border}" stroke-width="3.5" stroke-dasharray="7 3.5"/>`
    + `<circle cx="${C}" cy="${C}" r="${innerR}" fill="none" stroke="${palette.border}" stroke-width="1.8"/>`
    + `<text font-family='${FONT}' font-size="${ringFont}" font-weight="800" fill="${palette.text}"><textPath href="#${id}-top" startOffset="50%" text-anchor="middle"${fittedText(topText, ringFont, topMax)}>${topText}</textPath></text>`
    + `<text font-family='${FONT}' font-size="${ringFont}" font-weight="800" fill="${palette.text}"><textPath href="#${id}-bottom" startOffset="50%" text-anchor="middle"${fittedText(bottomText, ringFont, bottomMax)}>${bottomText}</textPath></text>`
    + line('علوم الطبيعة والحياة', 74, 11.5, 800)
    + `<line x1="${C - 46}" y1="82" x2="${C + 46}" y2="82" stroke="${palette.border}" stroke-width="0.9" stroke-dasharray="2.5 1.5"/>`
    + line(name || 'أستاذ المادة', 106, 16, 900)
    + line(name ? grade : '', 125, 10.5, 700)
    + line(school, 142, 9, 600, ' opacity="0.9"')
    + `</svg>`;
}
