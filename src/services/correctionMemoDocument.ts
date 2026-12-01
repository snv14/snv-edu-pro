/**
 * مذكرة التصحيح بصيغة نصية وHTML مستقلة (للطباعة داخل iframe أو حفظها كملف Word)،
 * بنفس هيكل النموذج الرسمي المعروض في CorrectionMemoSheet.
 */
import {
  CorrectionMemoData,
  ITQAN_INDICATOR_TEXT,
  criterionTotal,
  exerciseTotal,
  formatPoints,
  hasSituationSection,
  integrationTotal,
  levelLabel,
  part1Total,
  toNumber,
} from './correctionMemoModel';

const ORDINALS = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس'];

/** 6 → «06» كما في النموذج الرسمي. */
export const padPoints = (value: string | number | null | undefined): string => {
  const text = typeof value === 'number' ? formatPoints(value).replace('.', ',') : String(value ?? '').trim().replace('.', ',');
  return /^\d$/.test(text) ? `0${text}` : text;
};

const dots = (value: string | undefined, fallback = '................') => (value && value.trim() ? value.trim() : fallback);

const answerLines = (question: CorrectionMemoData['exercises'][number]['questions'][number]): { elements: string[]; partial: string[] } => {
  const rubric = (question.rubric || []).filter(item => item.element.trim());
  if (rubric.length) {
    return {
      elements: rubric.map(item => item.element.trim()),
      partial: rubric.map(item => (item.points ? `${padPoints(item.points)} ن` : '… ن')),
    };
  }
  return {
    elements: [question.expected.trim() || '...........................................'],
    partial: [question.points ? `${padPoints(question.points)} ن` : '… ن'],
  };
};

const part1Exercises = (memo: CorrectionMemoData) => memo.exercises.filter(exercise => exercise.part === 1);

const visibleResources = (memo: CorrectionMemoData) =>
  memo.resources.filter(row => hasSituationSection(memo) || !row.exerciseLabel.includes('الإدماجية'));

const indicatorText = (criterionKey: string, text: string) =>
  criterionKey === 'itqan' ? (text.trim() || ITQAN_INDICATOR_TEXT) : text;

/* ───────────────────────── نص ───────────────────────── */

export function correctionMemoToPlainText(memo: CorrectionMemoData): string {
  const lines: string[] = [];
  const rule = '───────────────────────────────';
  lines.push('الجمهورية الجزائرية الديمقراطية الشعبية - وزارة التربية الوطنية');
  lines.push(`مديرية التربية لولاية: ${dots(memo.directorate)}          المتوسطة: ${dots(memo.schoolName)}`);
  lines.push(`المستوى: ${dots(levelLabel(memo.level))}              السنة الدراسية: ${dots(memo.schoolYear)}`);
  lines.push(`المادة: علوم الطبيعة والحياة    الأستاذ(ة): ${dots(memo.teacherName)}    المدة: ${dots(memo.duration, '........')}`);
  lines.push('', memo.title, `${memo.examType} ${memo.term} في مادة علوم الطبيعة والحياة`, '');

  lines.push(`▪ الموارد المعرفية المستهدفة في ال${memo.examType}:`);
  lines.push('التمرين | المقطع التعلمي | الموارد المعرفية | معايير ومؤشرات التقويم');
  visibleResources(memo).forEach(row => lines.push(`- ${row.exerciseLabel} | ${dots(row.maqta, '...')} | ${dots(row.knowledge, '...')} | ${dots(row.criteria, '...')}`));
  lines.push('', rule);

  const situation = hasSituationSection(memo);
  if (situation) lines.push(`الجزء الأول: (${padPoints(memo.part1DeclaredPoints || part1Total(memo))} نقطة)`);
  part1Exercises(memo).forEach((exercise, index) => {
    lines.push('', `التمرين ${ORDINALS[index] || index + 1}: (${padPoints(exercise.declaredPoints || exerciseTotal(exercise))} نقطة)`);
    lines.push('السؤال | عناصر الإجابة | ت.الجزئي | المجموع');
    exercise.questions.forEach(question => {
      const { elements, partial } = answerLines(question);
      elements.forEach((element, eIndex) => {
        lines.push(`${eIndex === 0 ? question.number : ' '} | ${element} | ${partial[eIndex] || ''} | ${eIndex === 0 && question.points ? padPoints(question.points) : ''}`);
      });
    });
    lines.push(`مجموع النقاط: ${padPoints(toNumber(exercise.declaredPoints) ?? exerciseTotal(exercise))} ن`);
  });
  if (!situation) lines.push('', `المجموع العام للفرض: ${padPoints(part1Total(memo))} ن`);

  if (situation) {
    lines.push('', rule, `الجزء الثاني: الوضعية الإدماجية (${padPoints(memo.integration.declaredPoints || integrationTotal(memo))} نقطة)`, '');
    lines.push('المعيار | مؤشرات التصحيح (عناصر الإجابة المنتظرة) | ت.الجزئي | المجموع');
    memo.integration.criteria.forEach(criterion => {
      criterion.indicators.forEach((indicator, index) => {
        const label = index === 0 ? criterion.label : ' ';
        const text = criterion.key === 'itqan' ? indicatorText(criterion.key, indicator.text) : `ت${index + 1} – ${indicator.text || '...'}`;
        const total = index === 0 && criterionTotal(criterion) ? padPoints(criterionTotal(criterion)) : '';
        lines.push(`${label} | ${text} | ${indicator.points ? `${padPoints(indicator.points)} ن` : '… ن'} | ${total}`);
      });
    });
    lines.push(`مجموع نقاط الوضعية الإدماجية: ${padPoints(toNumber(memo.integration.declaredPoints) ?? integrationTotal(memo))} ن`);
  }

  lines.push('', rule, 'التصحيح البعدي وتحليل النتائج:', '');
  lines.push('1) نتائج القسم:');
  lines.push('عدد المتعلمين | المتحصلون على 20/10 فأكثر | نسبة النجاح | معدل القسم');
  lines.push(`${dots(memo.results.learners, '...')} | ${dots(memo.results.above10, '...')} | % ${dots(memo.results.passRate, '...')} | 20/${dots(memo.results.average, '...')}`);
  lines.push('', '2) الأخطاء المتكررة:');
  lines.push('التمرين/السؤال | الخطأ المتكرر | نوعه (معرفي/منهجي/لغوي) | عدد المتعلمين | سببه المحتمل');
  memo.errors.forEach(row => lines.push(`${row.exercise} | ${row.error} | ${row.kind} | ${row.learners} | ${row.cause}`));
  lines.push('', '3) خطة المعالجة (حلول المعالجة البيداغوجية):');
  lines.push('الهدف المعالج (المورد المستهدف) | النشاط العلاجي المقترح | الوسيلة/السند | المتعلمون المعنيون');
  memo.remediation.forEach(row => lines.push(`${row.objective} | ${row.activity} | ${row.support} | ${row.learners}`));
  lines.push('', 'ملاحظات خاصة بالتصحيح:');
  memo.notes.forEach(note => lines.push(`- ${note || '...'}`));
  lines.push('', `الأستاذ(ة) المصحح(ة): ${memo.teacherName || ''}     السيد(ة) المفتش(ة)     السيد(ة) المدير(ة)`);
  return lines.join('\n');
}

/* ───────────────────────── HTML ───────────────────────── */

const escapeHtml = (text: string): string =>
  String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** أنماط مذكرة التصحيح (بادئة cmd- حتى لا تتعارض مع أنماط الصفحة المضيفة). */
export const CORRECTION_MEMO_CSS = `
  .cmd { color: #111; font-size: 12pt; line-height: 1.6; }
  .cmd .c { text-align: center; }
  .cmd .rep { text-align: center; font-weight: 800; line-height: 1.5; }
  .cmd .hgrid { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 28px; margin-top: 8px; font-weight: 700; }
  .cmd .hgrid .pair { display: flex; gap: 18px; }
  .cmd hr { border: 0; border-top: 1px solid #333; margin: 10px 0; }
  .cmd .title { text-align: center; font-size: 16pt; font-weight: 800; color: #1f3a68; }
  .cmd .subtitle { text-align: center; font-weight: 700; }
  .cmd h4 { color: #1f3a68; font-size: 12.5pt; margin: 10px 0 4px; }
  .cmd h5 { font-size: 12pt; margin: 8px 0 4px; }
  .cmd table { border-collapse: collapse; width: 100%; table-layout: fixed; font-size: 11pt; }
  .cmd th, .cmd td { border: 1px solid #555; padding: 3px 6px; vertical-align: middle; }
  .cmd th { background: #dbe4f2; }
  .cmd tr.sum td { background: #f1f3f6; font-weight: 800; text-align: center; }
  .cmd .el { display: block; }
  .cmd .el + .el { margin-top: 2px; border-top: 1px dashed #c7cdd6; padding-top: 2px; }
  .cmd .sign { display: flex; justify-content: space-between; margin-top: 16px; font-weight: 700; color: #1f3a68; }
  .cmd .sign b { display: block; color: #111; margin-top: 4px; }
  .cmd .page-break { break-before: page; page-break-before: always; }
  .cmd .notes div { border-bottom: 1px dotted #888; min-height: 1.6em; }
`;

/** جسم مذكرة التصحيح (بلا <html>)؛ يُضاف إليه CORRECTION_MEMO_CSS. */
export function correctionMemoToHtml(memo: CorrectionMemoData): string {
  const situation = hasSituationSection(memo);
  const exercises = part1Exercises(memo);
  const resources = visibleResources(memo).map(row => `<tr><td class="c"><b>${escapeHtml(row.exerciseLabel)}</b></td><td>${escapeHtml(dots(row.maqta, '..........'))}</td><td>${escapeHtml(dots(row.knowledge, '..........'))}</td><td>${escapeHtml(dots(row.criteria, '..........'))}</td></tr>`).join('');

  const exercisesHtml = exercises.map((exercise, index) => {
    const rows = exercise.questions.map(question => {
      const { elements, partial } = answerLines(question);
      return `<tr>
        <td class="c"><b>${escapeHtml(question.number)}</b></td>
        <td>${elements.map(element => `<span class="el">${escapeHtml(element).replace(/\n/g, '<br/>')}</span>`).join('')}</td>
        <td class="c">${partial.map(item => `<span class="el">${escapeHtml(item)}</span>`).join('')}</td>
        <td class="c"><b>${question.points ? escapeHtml(padPoints(question.points)) : ''}</b></td>
      </tr>`;
    }).join('');
    return `<h5>التمرين ${ORDINALS[index] || index + 1}: (${escapeHtml(padPoints(exercise.declaredPoints || exerciseTotal(exercise)))} نقطة)</h5>
      <table><colgroup><col style="width:8%"/><col/><col style="width:12%"/><col style="width:9%"/></colgroup>
        <tr><th>السؤال</th><th>عناصر الإجابة</th><th>ت. الجزئي</th><th>المجموع</th></tr>
        ${rows}
        <tr class="sum"><td colspan="3">مجموع النقاط</td><td>${escapeHtml(padPoints(toNumber(exercise.declaredPoints) ?? exerciseTotal(exercise)))} ن</td></tr>
      </table>`;
  }).join('');

  const situationHtml = situation ? `
    <div class="page-break"></div>
    <h4>الجزء الثاني: الوضعية الإدماجية (${escapeHtml(padPoints(memo.integration.declaredPoints || integrationTotal(memo)))} نقطة)</h4>
    <table><colgroup><col style="width:14%"/><col/><col style="width:12%"/><col style="width:9%"/></colgroup>
      <tr><th>المعيار</th><th>مؤشرات التصحيح (عناصر الإجابة المنتظرة)</th><th>ت. الجزئي</th><th>المجموع</th></tr>
      ${memo.integration.criteria.map(criterion => criterion.indicators.map((indicator, index) => `<tr>
        ${index === 0 ? `<td class="c" rowspan="${criterion.indicators.length}"><b>${escapeHtml(criterion.label).replace(': ', ':<br/>')}</b></td>` : ''}
        <td>${criterion.key === 'itqan' ? `<b>${escapeHtml(indicatorText(criterion.key, indicator.text))}</b>` : `ت${index + 1} – ${escapeHtml(indicator.text || '..........')}`}</td>
        <td class="c"><b>${indicator.points ? `${escapeHtml(padPoints(indicator.points))} ن` : '… ن'}</b></td>
        ${index === 0 ? `<td class="c" rowspan="${criterion.indicators.length}"><b>${criterionTotal(criterion) ? escapeHtml(padPoints(criterionTotal(criterion))) : ''}</b></td>` : ''}
      </tr>`).join('')).join('')}
      <tr class="sum"><td colspan="3">مجموع نقاط الوضعية الإدماجية</td><td>${escapeHtml(padPoints(toNumber(memo.integration.declaredPoints) ?? integrationTotal(memo)))} ن</td></tr>
    </table>` : `
    <table style="margin-top:8px"><tr class="sum"><td>المجموع العام للفرض</td><td style="width:14%">${escapeHtml(padPoints(part1Total(memo)))} ن</td></tr></table>`;

  return `<div class="cmd">
    <div class="rep">الجمهورية الجزائرية الديمقراطية الشعبية<br/>وزارة التربية الوطنية</div>
    <div class="hgrid">
      <div>مديرية التربية لولاية: ${escapeHtml(dots(memo.directorate))}</div><div>المتوسطة: ${escapeHtml(dots(memo.schoolName))}</div>
      <div>المستوى: ${escapeHtml(dots(levelLabel(memo.level)))}</div><div>السنة الدراسية: ${escapeHtml(dots(memo.schoolYear))}</div>
      <div>المادة: علوم الطبيعة والحياة</div><div class="pair"><span>الأستاذ(ة): ${escapeHtml(dots(memo.teacherName))}</span><span>المدة: ${escapeHtml(dots(memo.duration, '........'))}</span></div>
    </div>
    <hr/>
    <div class="title">${escapeHtml(memo.title)}</div>
    <div class="subtitle">${escapeHtml(`${memo.examType} ${memo.term} في مادة علوم الطبيعة والحياة`)}</div>
    <h4>الموارد المعرفية المستهدفة في ال${escapeHtml(memo.examType)}</h4>
    <table><colgroup><col style="width:16%"/><col style="width:18%"/><col style="width:33%"/><col/></colgroup>
      <tr><th>التمرين</th><th>المقطع التعلمي</th><th>الموارد المعرفية</th><th>معايير ومؤشرات التقويم</th></tr>
      ${resources}
    </table>
    <hr/>
    ${situation ? `<h4>الجزء الأول: (${escapeHtml(padPoints(memo.part1DeclaredPoints || part1Total(memo)))} نقطة)</h4>` : ''}
    ${exercisesHtml}
    ${situationHtml}
    <hr/>
    <h4>التصحيح البعدي وتحليل النتائج</h4>
    <h5>1) نتائج القسم:</h5>
    <table><tr><th>عدد المتعلمين</th><th>المتحصلون على 20/10 فأكثر</th><th>نسبة النجاح</th><th>معدل القسم</th></tr>
      <tr><td class="c">${escapeHtml(memo.results.learners)}</td><td class="c">${escapeHtml(memo.results.above10)}</td><td class="c">% ${escapeHtml(dots(memo.results.passRate, '......'))}</td><td class="c">20 / ${escapeHtml(dots(memo.results.average, '…'))}</td></tr>
    </table>
    <h5>2) الأخطاء المتكررة (تُسجَّل بعد تصحيح أوراق المتعلمين):</h5>
    <table><colgroup><col style="width:12%"/><col style="width:32%"/><col style="width:18%"/><col style="width:11%"/><col/></colgroup>
      <tr><th>التمرين / السؤال</th><th>الخطأ المتكرر</th><th>نوعه (معرفي / منهجي / لغوي)</th><th>عدد المتعلمين</th><th>سببه المحتمل</th></tr>
      ${memo.errors.map(row => `<tr style="height:2.2em"><td>${escapeHtml(row.exercise)}</td><td>${escapeHtml(row.error)}</td><td>${escapeHtml(row.kind)}</td><td class="c">${escapeHtml(row.learners)}</td><td>${escapeHtml(row.cause)}</td></tr>`).join('')}
    </table>
    <h5>3) خطة المعالجة (حلول المعالجة البيداغوجية):</h5>
    <table><colgroup><col style="width:22%"/><col style="width:30%"/><col style="width:20%"/><col/></colgroup>
      <tr><th>الهدف المعالج (المورد المستهدف)</th><th>النشاط العلاجي المقترح</th><th>الوسيلة / السند</th><th>المتعلمون المعنيون</th></tr>
      ${memo.remediation.map(row => `<tr style="height:2.2em"><td>${escapeHtml(row.objective)}</td><td>${escapeHtml(row.activity)}</td><td>${escapeHtml(row.support)}</td><td>${escapeHtml(row.learners)}</td></tr>`).join('')}
    </table>
    <hr/>
    <h4>ملاحظات خاصة بالتصحيح</h4>
    <div class="notes">${memo.notes.map(note => `<div>– ${escapeHtml(note)}</div>`).join('')}</div>
    <div class="sign"><span>الأستاذ(ة) المصحح(ة)<b>${escapeHtml(memo.teacherName || '')}</b></span><span>السيد(ة) المفتش(ة)</span><span>السيد(ة) المدير(ة)</span></div>
  </div>`;
}
