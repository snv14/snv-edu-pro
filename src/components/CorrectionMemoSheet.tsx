import React from 'react';
import {
  CorrectionMemoData,
  CorrectionExercise,
  MemoFieldSource,
  SOURCE_LABEL,
  criterionTotal,
  exerciseTotal,
  editCorrectionQuestion,
  formatPoints,
  hasSituationSection,
  integrationTotal,
  ITQAN_INDICATOR_TEXT,
  ITQAN_POINTS,
  levelLabel,
  part1Total,
  toNumber,
} from '../services/correctionMemoModel';
import { useHandwritingStyle } from '../hooks/useHandwritingStyle';
import { getEffectiveExportFontFamily, isHandwritingActiveFor } from '../services/handwritingStyle';
import { HandwrittenText } from './HandwrittenText';

const SOURCE_COLOR: Record<MemoFieldSource, string> = {
  platform: '#0f766e',
  imported: '#2563eb',
  ai: '#b45309',
  teacher: '#334155',
  template: 'transparent',
};

interface SheetProps {
  data: CorrectionMemoData;
  editable?: boolean;
  onChange?: (updater: (draft: CorrectionMemoData) => void) => void;
  onSuggestIntegration?: () => void;
  suggestingIntegration?: boolean;
}

const cellInputClass =
  'w-full bg-transparent text-[12px] leading-6 outline-none focus:bg-blue-50/70 px-1 py-0.5 print:bg-transparent';

const Cell: React.FC<{
  value: string;
  onChange?: (value: string) => void;
  editable?: boolean;
  source?: MemoFieldSource;
  placeholder?: string;
  className?: string;
  multiline?: boolean;
  align?: 'right' | 'center';
  bold?: boolean;
}> = ({ value, onChange, editable, source = 'template', placeholder, className = '', multiline, align = 'right', bold }) => {
  const style: React.CSSProperties = {
    borderRight: source === 'template' ? undefined : `2px solid ${SOURCE_COLOR[source]}`,
    textAlign: align,
    fontWeight: bold ? 700 : undefined,
  };
  if (!editable) {
    return (
      <div className={`w-full whitespace-pre-wrap px-1 py-0.5 ${className}`} style={style}>
        {value || <span className="text-slate-300"> </span>}
      </div>
    );
  }
  if (multiline) {
    return (
      <textarea
        value={value}
        onChange={event => onChange?.(event.target.value)}
        placeholder={placeholder}
        rows={Math.min(6, Math.max(1, Math.ceil((value.length || placeholder?.length || 10) / 34)))}
        className={`${cellInputClass} resize-y ${className}`}
        style={style}
      />
    );
  }
  return (
    <input
      value={value}
      onChange={event => onChange?.(event.target.value)}
      placeholder={placeholder}
      className={`${cellInputClass} ${className}`}
      style={style}
    />
  );
};

const HeaderLine = ({ label, value, onChange, editable, className = '' }: { label: string; value: string; onChange?: (value: string) => void; editable?: boolean; className?: string }) => (
  <div className={`flex items-baseline gap-1 ${className}`}>
    <span className="font-bold text-[12.5px] whitespace-nowrap">{label}:</span>
    <span className="flex-1 min-w-[60px] font-bold">
      <Cell value={value} onChange={onChange} editable={editable} source="template" placeholder="................" bold />
    </span>
  </div>
);

/** 6 → «06» كما في النموذج الرسمي. */
const pad = (value: string | number | null): string => {
  const text = typeof value === 'number' ? formatPoints(value) : String(value ?? '').trim();
  return /^\d$/.test(text) ? `0${text}` : text;
};

const ORDINALS = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس'];
const HEADING_COLOR = '#1f3a68';
const Rule = () => <hr className="my-3 border-0 border-t border-slate-700" />;

/** أدوات تحرير صغيرة داخل الورقة؛ لا تظهر في الطباعة. */
const RowTools = ({ onAdd, onRemove, addLabel }: { onAdd: () => void; onRemove?: () => void; addLabel: string }) => (
  <div className="cm-editor-only print:hidden flex items-center gap-3 mt-1 text-[10.5px] font-black">
    <button type="button" onClick={onAdd} className="text-[#1f6fc9] hover:underline">+ {addLabel}</button>
    {onRemove && <button type="button" onClick={onRemove} className="text-slate-400 hover:text-red-600">حذف آخر سطر</button>}
  </div>
);

const newRowId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export const CorrectionMemoSheet: React.FC<SheetProps> = ({ data, editable = true, onChange, onSuggestIntegration, suggestingIntegration = false }) => {
  const update = (mutate: (draft: CorrectionMemoData) => void) => {
    if (!editable || !onChange) return;
    onChange(draft => mutate(draft));
  };

  const updateExercise = (exerciseId: string, mutate: (exercise: CorrectionExercise) => void) => {
    update(draft => {
      const exercise = draft.exercises.find(item => item.id === exerciseId);
      if (exercise) mutate(exercise);
    });
  };

  const { settings: hwStyle } = useHandwritingStyle();
  const hwActive = isHandwritingActiveFor('memos', hwStyle);
  const sheetFont = getEffectiveExportFontFamily('pdf', hwStyle, 'memos');

  return (
    <div
      dir="rtl"
      className={`cm-sheet text-slate-900 ${hwActive ? 'hw-notebook-scope hw-ruled-paper' : ''}`}
      style={{ fontFamily: sheetFont, color: hwActive ? hwStyle.palette.bodyBlack : undefined }}
    >
      <div className="text-center leading-6">
        <div className="font-bold text-[13px]">الجمهورية الجزائرية الديمقراطية الشعبية</div>
        <div className="font-bold text-[13px]">وزارة التربية الوطنية</div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-x-8 gap-y-1 text-[12.5px]">
        <HeaderLine label="مديرية التربية لولاية" value={data.directorate} editable={editable} onChange={value => update(draft => { draft.directorate = value; })} />
        <HeaderLine label="المتوسطة" value={data.schoolName} editable={editable} onChange={value => update(draft => { draft.schoolName = value; })} />
        <HeaderLine label="المستوى" value={levelLabel(data.level)} editable={editable} onChange={value => update(draft => { draft.level = value; })} />
        <HeaderLine label="السنة الدراسية" value={data.schoolYear} editable={editable} onChange={value => update(draft => { draft.schoolYear = value; })} />
        <HeaderLine label="المادة" value="علوم الطبيعة والحياة" editable={false} />
        <div className="flex items-baseline gap-4">
          <HeaderLine className="flex-[3]" label="الأستاذ(ة)" value={data.teacherName} editable={editable} onChange={value => update(draft => { draft.teacherName = value; })} />
          <HeaderLine className="flex-[2]" label="المدة" value={data.duration} editable={editable} onChange={value => update(draft => { draft.duration = value; })} />
        </div>
      </div>

      <Rule />

      <div className="text-center">
        <div
          className={`text-[17px] font-black ${hwActive ? 'hw-title-accent' : ''}`}
          style={{ color: hwActive ? hwStyle.palette.titleBlue : HEADING_COLOR, textDecorationColor: hwActive ? hwStyle.palette.subRed : undefined }}
        >
          {data.title}
        </div>
        <div className="text-[13px] font-bold flex items-baseline justify-center gap-1" style={hwActive ? { color: hwStyle.palette.subRed } : undefined}>
          <span>{data.examType}</span>
          {editable ? (
            <span className="inline-block w-28"><Cell value={data.term} editable onChange={value => update(draft => { draft.term = value; })} align="center" bold /></span>
          ) : <span>{data.term}</span>}
          <span>في مادة علوم الطبيعة والحياة</span>
        </div>
      </div>

      <h3 className="mt-4 mb-1 text-[13px] font-black" style={{ color: hwActive ? hwStyle.palette.titleBlue : HEADING_COLOR }}>
        الموارد المعرفية المستهدفة في ال{data.examType}
      </h3>
      <table className="w-full border-collapse text-[12px]" style={{ tableLayout: 'fixed' }}>
        <thead>
          <tr className="bg-[#dbe4f2]">
            <th className="border border-slate-600 px-1 py-1 w-[16%]">التمرين</th>
            <th className="border border-slate-600 px-1 py-1 w-[22%]">المقطع التعلمي</th>
            <th className="border border-slate-600 px-1 py-1 w-[32%]">الموارد المعرفية</th>
            <th className="border border-slate-600 px-1 py-1 w-[30%]">معايير ومؤشرات التقويم</th>
          </tr>
        </thead>
        <tbody>
          {data.resources
            .filter(row => hasSituationSection(data) || !row.exerciseLabel.includes('الإدماجية'))
            .map(row => (
            <tr key={row.id}>
              <td className="border border-slate-600 px-1 py-0.5 align-middle">
                <Cell value={row.exerciseLabel} editable={editable} onChange={value => update(draft => { const target = draft.resources.find(item => item.id === row.id); if (target) target.exerciseLabel = value; })} align="center" bold />
              </td>
              <td className="border border-slate-600 px-1 py-0.5 align-middle">
                <Cell value={row.maqta} editable={editable} source={row.maqtaSource} onChange={value => update(draft => { const target = draft.resources.find(item => item.id === row.id); if (target) { target.maqta = value; target.maqtaSource = 'teacher'; } })} placeholder="..........." />
              </td>
              <td className="border border-slate-600 px-1 py-0.5 align-middle">
                <Cell value={row.knowledge} editable={editable} source={row.knowledgeSource} onChange={value => update(draft => { const target = draft.resources.find(item => item.id === row.id); if (target) { target.knowledge = value; target.knowledgeSource = 'teacher'; } })} placeholder="..........." multiline />
              </td>
              <td className="border border-slate-600 px-1 py-0.5 align-middle">
                <Cell value={row.criteria} editable={editable} source={row.criteriaSource} onChange={value => update(draft => { const target = draft.resources.find(item => item.id === row.id); if (target) { target.criteria = value; target.criteriaSource = 'teacher'; } })} placeholder="..........." multiline />
              </td>
            </tr>
            ))}
        </tbody>
      </table>

      <Rule />

      {hasSituationSection(data) && (
        <div className="mt-1 flex items-baseline gap-1 text-[13px] font-black" style={{ color: hwActive ? hwStyle.palette.titleBlue : HEADING_COLOR }}>
          <span>الجزء الأول: (</span>
          <span className="w-10 inline-block">
            <Cell value={pad(data.part1DeclaredPoints)} editable={editable} onChange={value => update(draft => { draft.part1DeclaredPoints = value; })} align="center" bold />
          </span>
          <span>نقطة)</span>
          {editable && toNumber(data.part1DeclaredPoints) !== null && part1Total(data) > 0 && toNumber(data.part1DeclaredPoints) !== part1Total(data) && (
            <span className="cm-editor-only print:hidden text-[10.5px] font-bold text-red-700 ms-2">مجموع التمارين {formatPoints(part1Total(data))} ن</span>
          )}
        </div>
      )}

      <div className="mt-2 space-y-3">
        {data.exercises.filter(exercise => exercise.part === 1).map((exercise, index) => {
          const computed = exerciseTotal(exercise);
          const declared = toNumber(exercise.declaredPoints);
          const mismatch = declared !== null && computed > 0 && declared !== computed;
          return (
            <section key={exercise.id} className="break-inside-avoid">
              <div className="flex flex-wrap items-baseline gap-1 mb-1 text-[13px] font-black">
                <span>التمرين {ORDINALS[index] || `رقم ${index + 1}`}: (</span>
                <span className="w-10 inline-block">
                  <Cell value={pad(exercise.declaredPoints)} editable={editable} onChange={value => updateExercise(exercise.id, target => { target.declaredPoints = value; })} align="center" placeholder="06" bold />
                </span>
                <span>نقطة)</span>
                {editable && mismatch && (
                  <span className="cm-editor-only print:hidden text-[10.5px] font-bold text-red-700 ms-2">مجموع الأسئلة {formatPoints(computed)} ن — لا يطابق المعلن</span>
                )}
              </div>

              <table className="w-full border-collapse text-[12px]" style={{ tableLayout: 'fixed' }}>
                <thead>
                  <tr className="bg-[#dbe4f2]">
                    <th className="border border-slate-600 px-1 py-1 w-[8%]">السؤال</th>
                    <th className="border border-slate-600 px-1 py-1">عناصر الإجابة</th>
                    <th className="border border-slate-600 px-1 py-1 w-[11%]">ت. الجزئي</th>
                    <th className="border border-slate-600 px-1 py-1 w-[9%]">المجموع</th>
                  </tr>
                </thead>
                <tbody>
                  {exercise.questions.map(question => (
                    <tr key={question.id}>
                      <td className="border border-slate-600 px-1 py-0.5 align-middle">
                        <Cell value={question.number} editable={editable} onChange={value => updateExercise(exercise.id, target => { const item = target.questions.find(entry => entry.id === question.id); if (item) item.number = value; })} align="center" />
                      </td>
                      <td className="border border-slate-600 px-1 py-0.5 align-middle">
                        <Cell
                          value={question.expected}
                          editable={editable}
                          source={question.source}
                          multiline
                          onChange={value => updateExercise(exercise.id, target => { const item = target.questions.find(entry => entry.id === question.id); if (item) editCorrectionQuestion(item, 'expected', value) })}
                          placeholder={question.text ? `الإجابة المنتظرة عن: ${question.text.slice(0, 60)}` : '...........'}
                        />
                        {question.rubric && question.rubric.some(r => r.element.trim() || r.points.trim()) && (
                          <div className="mt-1 border-t border-dashed border-slate-300 pt-1 space-y-0.5 text-[10.5px] text-slate-700">
                            {question.rubric.filter(r => r.element.trim() || r.points.trim()).map((r, rIdx) => (
                              <div key={r.id || rIdx} className="flex items-baseline justify-between gap-2">
                                <span>• {r.element || `العنصر ${rIdx + 1}`}</span>
                                {r.points && <span className="font-bold whitespace-nowrap">{r.points} ن</span>}
                              </div>
                            ))}
                          </div>
                        )}
                        {question.needsReview && <span className="text-[9px] font-bold text-amber-700">يحتاج مراجعة الأستاذ</span>}
                      </td>
                      <td className="border border-slate-600 px-1 py-0.5 align-middle">
                        {!editable && !question.points ? <div className="text-center">… ن</div> : (
                          <Cell value={question.points} editable={editable} onChange={value => updateExercise(exercise.id, target => { const item = target.questions.find(entry => entry.id === question.id); if (item) item.points = value; })} align="center" placeholder="… ن" />
                        )}
                      </td>
                      <td className="border border-slate-600 px-1 py-0.5 align-middle text-center font-bold">
                        {question.points ? pad(question.points) : ''}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-100">
                    <td className="border border-slate-600 px-1 py-0.5 text-center font-black" colSpan={3}>مجموع النقاط</td>
                    <td className="border border-slate-600 px-1 py-0.5 text-center font-black">{pad(declared ?? computed)} ن</td>
                  </tr>
                </tbody>
              </table>
              {editable && (
                <RowTools
                  addLabel="سؤال"
                  onAdd={() => updateExercise(exercise.id, target => { target.questions.push({ id: newRowId('q'), number: String(target.questions.length + 1), text: '', points: '', expected: '', source: 'template', needsReview: false }); })}
                  onRemove={exercise.questions.length > 1 ? () => updateExercise(exercise.id, target => { target.questions.pop(); }) : undefined}
                />
              )}
            </section>
          );
        })}
      </div>

      {!hasSituationSection(data) ? (
        <div className="mt-3 flex items-center justify-between text-[13px] font-black border border-slate-600 bg-slate-100 px-2 py-1">
          <span style={{ color: hwActive ? hwStyle.palette.titleBlue : HEADING_COLOR }}>المجموع العام للفرض</span>
          <span>{pad(part1Total(data))} ن</span>
        </div>
      ) : (
        <>
      <div className="cm-page-break" />

      <Rule />
      <div className="flex items-baseline gap-1 text-[13px] font-black" style={{ color: hwActive ? hwStyle.palette.titleBlue : HEADING_COLOR }}>
        <span>الجزء الثاني: الوضعية الإدماجية (</span>
        <span className="w-10 inline-block">
          <Cell value={pad(data.integration.declaredPoints)} editable={editable} onChange={value => update(draft => { draft.integration.declaredPoints = value; })} align="center" bold />
        </span>
        <span>نقطة)</span>
        {editable && toNumber(data.integration.declaredPoints) !== null && integrationTotal(data) > 0 && toNumber(data.integration.declaredPoints) !== integrationTotal(data) && (
          <span className="cm-editor-only print:hidden text-[10.5px] font-bold text-red-700 ms-2">مجموع المؤشرات {formatPoints(integrationTotal(data))} ن</span>
        )}
      </div>

      {editable && onSuggestIntegration && (
        <div className="cm-editor-only print:hidden my-2 flex items-center gap-2">
          <button type="button" disabled={suggestingIntegration} onClick={onSuggestIntegration} className="rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-black text-white disabled:opacity-50">
            {suggestingIntegration ? 'جارٍ اقتراح الحل…' : 'اقترح حلاً بالذكاء الاصطناعي'}
          </button>
          <span className="text-[10px] text-slate-600">اقتراح أولي يتطلب مراجعة الأستاذ واعتماده؛ أدرج السند المطلوب داخل نص الوضعية.</span>
        </div>
      )}
      <table className="mt-1 w-full border-collapse text-[12px]" style={{ tableLayout: 'fixed' }}>
        <thead>
          <tr className="bg-[#dbe4f2]">
            <th className="border border-slate-600 px-1 py-1 w-[14%]">المعيار</th>
            <th className="border border-slate-600 px-1 py-1">مؤشرات التصحيح (عناصر الإجابة المنتظرة)</th>
            <th className="border border-slate-600 px-1 py-1 w-[11%]">ت. الجزئي</th>
            <th className="border border-slate-600 px-1 py-1 w-[9%]">المجموع</th>
          </tr>
        </thead>
        <tbody>
          {data.integration.criteria.map(criterion => {
            const criterionPoints = criterionTotal(criterion);
            return (
              <React.Fragment key={criterion.id}>
                {criterion.indicators.map((indicator, index) => (
                  <tr key={indicator.id}>
                    {index === 0 && (
                      <td className="border border-slate-600 px-1 py-0.5 text-center align-middle font-bold" rowSpan={criterion.indicators.length}>
                        {criterion.label}
                      </td>
                    )}
                    <td className="border border-slate-600 px-1 py-0.5 align-middle">
                      <div className="flex items-baseline gap-1">
                      {criterion.key !== 'itqan' && <span className="font-bold whitespace-nowrap text-[12px]">ت{index + 1} –</span>}
                      <Cell
                        value={!editable && criterion.key === 'itqan' && !indicator.text.trim() ? ITQAN_INDICATOR_TEXT : indicator.text}
                        editable={editable}
                        onChange={value => update(draft => {
                          const target = draft.integration.criteria.find(item => item.id === criterion.id)?.indicators.find(item => item.id === indicator.id);
                          if (target && target.text !== value) {
                            target.text = value;
                            if (typeof target.aiNeedsReview === 'boolean') target.aiNeedsReview = true;
                          }
                        })}
                        placeholder={criterion.key === 'itqan' ? ITQAN_INDICATOR_TEXT : '...................................'}
                        multiline
                        bold={criterion.key === 'itqan'}
                      />
                      </div>
                      {indicator.aiNeedsReview && (
                        <div className="text-[10px] font-bold text-amber-800">
                          مقترح بالذكاء الاصطناعي — يحتاج مراجعة الأستاذ
                          {editable && <button type="button" className="cm-editor-only print:hidden mr-2 text-indigo-700 underline" onClick={() => update(draft => {
                            const target = draft.integration.criteria.find(item => item.id === criterion.id)?.indicators.find(item => item.id === indicator.id);
                            if (target?.text.trim()) target.aiNeedsReview = false;
                          })}>راجعت وأعتمد هذا المؤشر</button>}
                        </div>
                      )}
                    </td>
                    <td className="border border-slate-600 px-1 py-0.5 align-middle">
                      <Cell
                        value={indicator.points}
                        editable={editable}
                        onChange={value => update(draft => {
                          const target = draft.integration.criteria.find(item => item.id === criterion.id)?.indicators.find(item => item.id === indicator.id);
                          if (target) target.points = value;
                        })}
                        align="center"
                        placeholder={criterion.key === 'itqan' ? `0${ITQAN_POINTS} ن` : '… ن'}
                        bold
                      />
                    </td>
                    {index === 0 && (
                      <td className="border border-slate-600 px-1 py-0.5 text-center align-middle font-bold" rowSpan={criterion.indicators.length}>
                        {criterionPoints ? pad(criterionPoints) : ''}
                      </td>
                    )}
                  </tr>
                ))}
              </React.Fragment>
            );
          })}
          <tr className="bg-slate-100">
            <td className="border border-slate-600 px-1 py-0.5 text-center font-black" colSpan={3}>مجموع نقاط الوضعية الإدماجية</td>
            <td className="border border-slate-600 px-1 py-0.5 text-center font-black">{pad(toNumber(data.integration.declaredPoints) ?? integrationTotal(data))} ن</td>
          </tr>
        </tbody>
      </table>
        </>
      )}

      <Rule />
      <div>
        <h3 className="text-[13px] font-black mb-1" style={{ color: hwActive ? hwStyle.palette.defGreen : HEADING_COLOR }}>التصحيح البعدي وتحليل النتائج</h3>
        <div className="text-[12px] font-bold mb-1" style={hwActive ? { color: hwStyle.palette.subRed } : undefined}>1) نتائج القسم:</div>
        <table className="w-full border-collapse text-[12px]" style={{ tableLayout: 'fixed' }}>
          <thead>
            <tr className="bg-[#dbe4f2]">
              <th className="border border-slate-600 px-1 py-1 w-[25%]">عدد المتعلمين</th>
              <th className="border border-slate-600 px-1 py-1 w-[25%]">المتحصلون على 20/10 فأكثر</th>
              <th className="border border-slate-600 px-1 py-1 w-[25%]">نسبة النجاح</th>
              <th className="border border-slate-600 px-1 py-1 w-[25%]">معدل القسم</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              {(['learners', 'above10', 'passRate', 'average'] as const).map(key => (
                <td key={key} className="border border-slate-600 px-1 py-0.5 align-middle">
                  <Cell value={data.results[key]} editable={editable} source={data.results[key] ? 'teacher' : 'template'} onChange={value => update(draft => { draft.results[key] = value; })} align="center" placeholder={key === 'passRate' ? '% ......' : key === 'average' ? '... / 20' : ''} />
                </td>
              ))}
            </tr>
          </tbody>
        </table>

        <div className="text-[12px] font-bold mt-3 mb-1">2) الأخطاء المتكررة (تُسجّل بعد تصحيح أوراق المتعلمين):</div>
        <table className="w-full border-collapse text-[12px]" style={{ tableLayout: 'fixed' }}>
          <thead>
            <tr className="bg-[#dbe4f2]">
              <th className="border border-slate-600 px-1 py-1 w-[16%]">التمرين / السؤال</th>
              <th className="border border-slate-600 px-1 py-1 w-[30%]">الخطأ المتكرر</th>
              <th className="border border-slate-600 px-1 py-1 w-[18%]">نوعه (معرفي / منهجي / لغوي)</th>
              <th className="border border-slate-600 px-1 py-1 w-[14%]">عدد المتعلمين</th>
              <th className="border border-slate-600 px-1 py-1 w-[22%]">سببه المحتمل</th>
            </tr>
          </thead>
          <tbody>
            {data.errors.map(row => (
              <tr key={row.id}>
                {(['exercise', 'error', 'kind', 'learners', 'cause'] as const).map(key => (
                  <td key={key} className="border border-slate-600 px-1 py-0.5 align-middle">
                    <Cell value={row[key]} editable={editable} onChange={value => update(draft => { const target = draft.errors.find(item => item.id === row.id); if (target) target[key] = value; })} multiline={key === 'error' || key === 'cause'} align={key === 'learners' ? 'center' : 'right'} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {editable && (
          <RowTools
            addLabel="خطأ متكرر"
            onAdd={() => update(draft => { draft.errors.push({ id: newRowId('err'), exercise: '', error: '', kind: '', learners: '', cause: '' }); })}
            onRemove={data.errors.length > 1 ? () => update(draft => { draft.errors.pop(); }) : undefined}
          />
        )}

        <div className="text-[12px] font-bold mt-3 mb-1">3) خطة المعالجة (حلول المعالجة البيداغوجية):</div>
        <table className="w-full border-collapse text-[12px]" style={{ tableLayout: 'fixed' }}>
          <thead>
            <tr className="bg-[#dbe4f2]">
              <th className="border border-slate-600 px-1 py-1 w-[26%]">الهدف المعالج (المورد المستهدف)</th>
              <th className="border border-slate-600 px-1 py-1 w-[30%]">النشاط العلاجي المقترح</th>
              <th className="border border-slate-600 px-1 py-1 w-[24%]">الوسيلة / السند</th>
              <th className="border border-slate-600 px-1 py-1 w-[20%]">المتعلمون المعنيون</th>
            </tr>
          </thead>
          <tbody>
            {data.remediation.map(row => (
              <tr key={row.id}>
                {(['objective', 'activity', 'support', 'learners'] as const).map(key => (
                  <td key={key} className="border border-slate-600 px-1 py-0.5 align-middle">
                    <Cell value={row[key]} editable={editable} onChange={value => update(draft => { const target = draft.remediation.find(item => item.id === row.id); if (target) target[key] = value; })} multiline />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {editable && (
          <RowTools
            addLabel="سطر معالجة"
            onAdd={() => update(draft => { draft.remediation.push({ id: newRowId('rem'), objective: '', activity: '', support: '', learners: '' }); })}
            onRemove={data.remediation.length > 1 ? () => update(draft => { draft.remediation.pop(); }) : undefined}
          />
        )}
      </div>

      <Rule />
      <div>
        <div className="text-[13px] font-black mb-1" style={{ color: hwActive ? hwStyle.palette.noteOrange : HEADING_COLOR }}>ملاحظات خاصة بالتصحيح</div>
        {data.notes.map((note, index) => (
          <div key={index} className="flex items-baseline gap-1 text-[12px]">
            <span className="font-bold" style={hwActive ? { color: hwStyle.palette.noteOrange } : undefined}>–</span>
            <span className="flex-1 border-b border-dotted border-slate-400">
              {editable ? (
                <Cell value={note} editable={editable} onChange={value => update(draft => { draft.notes[index] = value; })} />
              ) : (
                <HandwrittenText text={note} settings={hwStyle} active={hwActive} defaultRole="noteOrange" />
              )}
            </span>
          </div>
        ))}
      </div>

      <div className="mt-5 grid grid-cols-3 gap-2 text-[12.5px] font-bold" style={{ color: HEADING_COLOR }}>
        <div className="text-right">
          <div>الأستاذ(ة) المصحح(ة)</div>
          <div className="mt-2 text-[12px] font-black text-slate-900">{data.teacherName}</div>
        </div>
        <div className="text-center">السيد(ة) المفتش(ة)</div>
        <div className="text-left">السيد(ة) المدير(ة)</div>
      </div>
    </div>
  );
};

export const SourceLegend: React.FC = () => (
  <div className="flex flex-wrap items-center gap-3 text-[10.5px] font-bold text-slate-600">
    {(Object.keys(SOURCE_LABEL) as MemoFieldSource[]).filter(key => key !== 'template').map(key => (
      <span key={key} className="inline-flex items-center gap-1">
        <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: SOURCE_COLOR[key] }} />
        {SOURCE_LABEL[key]}
      </span>
    ))}
  </div>
);
