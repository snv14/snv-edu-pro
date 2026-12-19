import type { LessonMemo } from '../types';

const DEFAULT_KAFAA_BY_LEVEL: Record<string, string> = {
  '1am':
    'يقترح حلولاً مؤسسة علمياً أمام مشاكل متعلقة بالصحة والمحيط، بتوظيف المفاهيم العلمية المتعلقة بالتغذية والتنفس والإطراح والتكاثر.',
  '2am':
    'يقترح حلولاً مؤسسة علمياً أمام مشاكل متعلقة بتوازن الأوساط الحية وتنوع الكائنات الحية وتوزعها وتكاثرها، ويساهم في حمايتها.',
  '3am':
    'يقترح حلولاً مؤسسة علمياً أمام عواقب الظواهر الطبيعية المدمرة، ويحافظ على المناظر الطبيعية، ويساهم في التسيير العقلاني للموارد الطبيعية.',
  '4am':
    'يقترح حلولاً مؤسسة علمياً استجابة لمشاكل متعلقة بالصحة ويشارك في حوارات مفتوحة حول المسائل الراهنة في المجال العلمي.',
};

/**
 * Returns the lesson's explicit kafaaKhitamiya if non-empty,
 * otherwise falls back to the official final competency for the lesson level.
 */
export function resolveKafaaKhitamiya(lesson: LessonMemo | null | undefined, level?: string): string {
  const explicit = lesson?.kafaaKhitamiya?.trim();
  if (explicit) return explicit;
  const key = (lesson?.level || level || '').toLowerCase();
  return DEFAULT_KAFAA_BY_LEVEL[key] || '';
}
