import { INTEGRATION_CRITERIA } from './correctionMemoModel';
import type { CorrectionSourceMapping, MappedQuestion } from './correctionMemoImport';

/** صيغة مذكرة التصحيح فقط: لا تطبق هذه القواعد على ورقة اختبار عادية. */
export function parseOfficialCorrection(text: string): CorrectionSourceMapping | null {
  if (!/الجزء\s+(?:الأول|الاول|1)/.test(text) || !/الجزء\s+(?:الثاني|2)\s*[:：.\-–]?\s*الوضعية\s*(?:الإدماجية|الادماجية)/.test(text) || !/المعيار\s*[1-4]/.test(text)) return null;
  const first = text.search(/الجزء\s+(?:الأول|الاول|1)/);
  const second = text.search(/الجزء\s+(?:الثاني|2)\s*[:：.\-–]?\s*الوضعية/);
  if (first < 0 || second <= first) return null;
  const endMatch = text.slice(second).match(/(?:^|\n)\s*(?:التصحيح\s+البعدي|تحليل\s+النتائج|نتائج\s+القسم|الأخطاء\s+المتكررة|خطة\s+المعالجة|ملاحظات\s+خاصة)/);
  const end = endMatch ? second + (endMatch.index || 0) : text.length;
  const part1 = text.slice(first, second);
  const part2 = text.slice(second, end);
  const points = (s: string) => {
    const m = s.match(/([0-9]+(?:[.,][0-9]+)?)\s*(?:نقطة|نقاط|ن)(?=\s|[)\]]|$)/);
    return m ? Number(m[1].replace(',', '.')) : undefined;
  };
  const part1Points = points(part1.split('\n')[0]);
  const integrationPoints = points(part2.split('\n')[0]);
  const headings = [...part1.matchAll(/^[ \t]*التمرين[ \t]+(الأول|الاول|الثاني|[12])[^\n]*/gm)];
  const exercises: CorrectionSourceMapping['exercises'] = headings.map((heading, i) => {
    const body = part1.slice((heading.index || 0) + heading[0].length, headings[i + 1]?.index ?? part1.length);
    const questions: MappedQuestion[] = [];
    for (const line of body.split('\n')) {
      if (/مجموع|الجزئي|عناصر\s+الإجابة|السؤال|^\s*[0-9]+\s*(?:ن|نقطة|نقاط)\s*$/.test(line)) continue;
      const m = line.match(/^\s*([0-9]{1,2})(?:\s*[)\-–.:]|\s+)(.*)$/);
      if (!m || /^\s*(?:ن|نقطة|نقاط)(?:\s|$)/.test(m[2])) continue;
      const content = m[2].trim().replace(/^(?:\.{2,}|…+)$/, '');
      questions.push({ number: m[1], text: '', expected: content });
    }
    return { number: heading[1] === 'الثاني' || heading[1] === '2' ? '2' : '1', title: heading[0].trim(), kind: 'exercise' as const, points: points(heading[0]), questions };
  });
  const criteria = [...part2.matchAll(/^[ \t]*المعيار[ \t]*([1-4])(?:[ \t]*[:：\-–][ \t]*([^\n]*))?[^\n]*/gm)];
  const questions: MappedQuestion[] = criteria.map((criterion, i) => {
    const number = criterion[1];
    const body = part2.slice((criterion.index || 0) + criterion[0].length, criteria[i + 1]?.index ?? part2.length);
    const indicators = [...body.matchAll(/^[ \t]*ت[ \t]*([1-3])[ \t]*[\-–—:：][ \t]*([^\n]*)/gm)].map(m => {
      const raw = m[2].trim();
      const p = points(raw);
      return { number: m[1], text: raw.replace(/\(?\s*[0-9]+(?:[.,][0-9]+)?\s*(?:نقطة|نقاط|ن)\s*\)?/g, '').replace(/^(?:\.{2,}|…+)$/, '').trim(), points: p };
    });
    return { number, text: INTEGRATION_CRITERIA[Number(number) - 1].label, indicators };
  });
  exercises.push({ number: '2', title: 'الوضعية الإدماجية', kind: 'integration', points: integrationPoints, questions });
  const allPoints = exercises.map(ex => ex.points);
  return { source: 'file', exercises, officialCorrection: true, part1Points, totalPoints: allPoints.every(p => p !== undefined) ? allPoints.reduce<number>((sum, p) => sum + (p || 0), 0) : undefined };
}
