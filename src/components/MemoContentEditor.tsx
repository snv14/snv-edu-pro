import React, { useState } from 'react';
import type { Activity, ActivityExperiment, LessonMemo, MemoTable } from '../types';
import { DEFAULT_MEMO_NOTE, MEMO_STAGES, memoStage } from '../utils/memoLayout';

type Diagram = NonNullable<LessonMemo['diagrams']>[number];
type ExtraSection = NonNullable<LessonMemo['customSections']>[number];
const input = 'w-full rounded border border-slate-300 bg-white p-2 text-sm text-slate-900';
const button = 'rounded border border-slate-300 px-2 py-1 text-xs font-bold';
const fields: [keyof LessonMemo, string][] = [
  ['memoDate', 'التاريخ'], ['memoNumber', 'رقم المذكرة'], ['midan', 'الميدان'], ['maqta', 'المقطع'],
  ['mawrid', 'المورد'], ['ta3alom', 'وضعية التعلم'], ['kafaaKhitamiya', 'الكفاءة الختامية'],
  ['modarajKafaa', 'مدرج الكفاءة'], ['markaba', 'مركبات الكفاءة'], ['marifa', 'الأهداف المعرفية'],
  ['manhaji', 'الأهداف المنهجية'], ['ahdafQiyam', 'القيم والمواقف'], ['ma3ayirTaqwim', 'المعايير'],
  ['moashiratTaqwim', 'مؤشرات التقويم'], ['mostalahat', 'المصطلحات'], ['wasail', 'الوسائل'],
  ['zamanKoli', 'المدة الإجمالية'], ['wadiya', 'وضعية الانطلاق'], ['moshkila', 'المشكل'],
  ['faradiyat', 'الفرضيات'], ['irsae', 'إرساء الموارد'], ['taqwim', 'التقويم'],
];
const blankActivity = (): Activity => ({ title: '', asila: '', ajwiba: '', zaman: '', diagrams: [], tables: [], experiments: [] });
const blankTable = (): MemoTable => ({ table_title: '', headers: ['عمود 1', 'عمود 2'], rows: [['', '']] });
const blankExperiment = (): ActivityExperiment => ({ id: crypto.randomUUID(), title: '', goal: '', tools: [], materials: [], steps: [], observation: '', conclusion: '' });
function Field({ label, value, change }: { label: string; value?: string; change: (v: string) => void }) {
  return <label className="block space-y-1"><span className="text-xs font-bold">{label}</span>
    <textarea className={input} rows={2} value={value || ''} onChange={e => change(e.target.value)} /></label>;
}
function MediaEditor({ diagrams, tables, experiments, change }: {
  diagrams: Diagram[]; tables: MemoTable[]; experiments: ActivityExperiment[];
  change: (patch: { diagrams?: Diagram[]; tables?: MemoTable[]; experiments?: ActivityExperiment[] }) => void;
}) {
  const [error, setError] = useState('');
  const updateDiagram = (i: number, patch: Partial<Diagram>) => change({ diagrams: diagrams.map((d, j) => i === j ? { ...d, ...patch } : d) });
  const updateTable = (i: number, patch: Partial<MemoTable>) => change({ tables: tables.map((t, j) => i === j ? { ...t, ...patch } : t) });
  const updateExperiment = (i: number, patch: Partial<ActivityExperiment>) => change({ experiments: experiments.map((t, j) => i === j ? { ...t, ...patch } : t) });
  const upload = (i: number, file?: File) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setError('اختر صورة PNG أو JPEG أو WebP أو GIF بحجم لا يتجاوز 2 ميغابايت.'); return;
    }
    const reader = new FileReader();
    reader.onload = () => { setError(''); updateDiagram(i, { imageUrl: String(reader.result), svg: undefined }); };
    reader.onerror = () => setError('تعذرت قراءة الصورة.');
    reader.readAsDataURL(file);
  };
  return <div className="space-y-3 rounded border border-slate-200 p-3">
    {diagrams.map((d, i) => <div key={i} className="space-y-2 rounded border p-2">
      <Field label="عنوان الصورة" value={d.title} change={v => updateDiagram(i, { title: v })} />
      <Field label="رابط الصورة" value={d.imageUrl?.startsWith('data:') ? '' : d.imageUrl} change={v => updateDiagram(i, { imageUrl: v })} />
      {d.svg && <Field label="رسم SVG" value={d.svg} change={v => updateDiagram(i, { svg: v, imageUrl: undefined })} />}
      <label className="block text-xs">رفع صورة <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e => upload(i, e.target.files?.[0])} /></label>
      {d.imageUrl && <img src={d.imageUrl} alt={d.title || 'صورة'} className="mx-auto max-h-48 max-w-full object-contain" />}
      <Field label="وصف الصورة" value={d.description} change={v => updateDiagram(i, { description: v })} />
      <button type="button" className={button} onClick={() => change({ diagrams: diagrams.filter((_, j) => i !== j) })}>حذف الصورة</button>
    </div>)}
    {error && <p className="text-red-700">{error}</p>}
    {tables.map((raw, i) => {
      const count = Math.max(raw.headers?.length || 0, ...raw.rows.map(r => r.length), 1);
      const t = { ...raw, headers: Array.from({ length: count }, (_, n) => raw.headers?.[n] || '') };
      return <div key={i} className="space-y-2 rounded border p-2">
      <Field label="عنوان الجدول" value={t.table_title} change={v => updateTable(i, { table_title: v })} />
      <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr>
        {t.headers.map((h, c) => <th key={c}><input className={input} value={h} onChange={e => updateTable(i, { headers: t.headers.map((x, n) => n === c ? e.target.value : x) })} />
          <button type="button" className={button} onClick={() => updateTable(i, { headers: t.headers.filter((_, n) => n !== c), rows: t.rows.map(r => r.filter((_, n) => n !== c)) })}>حذف عمود</button></th>)}
      </tr></thead><tbody>{t.rows.map((r, n) => <tr key={n}>{t.headers.map((_, c) => <td key={c}><input className={input} value={r[c] || ''} onChange={e => updateTable(i, {
        rows: t.rows.map((x, k) => k === n ? t.headers.map((__, j) => j === c ? e.target.value : x[j] || '') : x),
      })} /></td>)}<td><button type="button" className={button} onClick={() => updateTable(i, { rows: t.rows.filter((_, k) => k !== n) })}>حذف صف</button></td></tr>)}</tbody></table></div>
      <button type="button" className={button} onClick={() => updateTable(i, { headers: [...t.headers, ''], rows: t.rows.map(r => [...r, '']) })}>إضافة عمود</button>{' '}
      <button type="button" className={button} onClick={() => updateTable(i, { rows: [...t.rows, t.headers.map(() => '')] })}>إضافة صف</button>{' '}
      <button type="button" className={button} onClick={() => change({ tables: tables.filter((_, j) => i !== j) })}>حذف الجدول</button>
    </div>;
    })}
    {experiments.map((x, i) => <div key={x.id} className="space-y-2 rounded border p-2">
      {([['title', 'العنوان'], ['goal', 'الهدف'], ['observation', 'الملاحظة'], ['conclusion', 'الاستنتاج']] as const).map(([k, label]) =>
        <Field key={k} label={label} value={x[k]} change={v => updateExperiment(i, { [k]: v })} />)}
      {(['tools', 'materials', 'steps'] as const).map((k, n) => <Field key={k} label={['الأدوات', 'المواد', 'الخطوات'][n] + ' (سطر لكل عنصر)'} value={x[k].join('\n')} change={v => updateExperiment(i, { [k]: v.split('\n') })} />)}
      <button type="button" className={button} onClick={() => change({ experiments: experiments.filter((_, j) => i !== j) })}>حذف التجربة</button>
    </div>)}
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} onClick={() => change({ diagrams: [...diagrams, { title: '', imageUrl: '' }] })}>إضافة صورة</button>
      <button type="button" className={button} onClick={() => change({ tables: [...tables, blankTable()] })}>إضافة جدول</button>
      <button type="button" className={button} onClick={() => change({ experiments: [...experiments, blankExperiment()] })}>إضافة تجربة</button>
    </div>
  </div>;
}

export function MemoContentEditor({ lesson, onChange, onReset }: { lesson: LessonMemo; onChange: (l: LessonMemo) => void; onReset: () => void }) {
  const patch = (p: Partial<LessonMemo>) => onChange({ ...lesson, ...p });
  const activity = (i: number, p: Partial<Activity>) => patch({ anshita: lesson.anshita.map((a, n) => i === n ? { ...a, ...p } : a) });
  const extra = (i: number, p: Partial<ExtraSection>) => patch({ customSections: (lesson.customSections || []).map((a, n) => i === n ? { ...a, ...p } : a) });
  return <details dir="rtl" className="no-print mx-auto mb-4 max-w-[794px] rounded-xl border border-emerald-200 bg-white p-3 text-slate-800">
    <summary className="cursor-pointer font-bold text-emerald-800">تعديل المذكرة وإضافة العناصر أو حذفها</summary>
    <div className="mt-3 space-y-4">
      <p className="text-xs">يمكنك الكتابة مباشرة في خلايا المذكرة. تُحفظ التعديلات في هذا المتصفح.</p>
      <label className="block text-sm font-bold">حجم خط المذكرة · {lesson.memoFontSize ?? 10}
        <input type="range" min="8" max="14" step="0.5" value={lesson.memoFontSize ?? 10}
          onChange={e => patch({ memoFontSize: Number(e.target.value) })} />
      </label>
      <details className="rounded border p-2"><summary className="cursor-pointer font-bold">بيانات المذكرة والمراحل</summary>
        {MEMO_STAGES.map(({ key, duration }) => {
          const stage = memoStage(lesson, key);
          const update = (p: Partial<typeof stage>) => patch({ memoLayout: { ...lesson.memoLayout, [key]: { ...stage, ...p } } });
          return <div key={key} className="mt-2 rounded border p-2">
            <label><input type="checkbox" checked={!stage.hidden} onChange={e => update({ hidden: !e.target.checked })} /> إظهار {stage.label}</label>
            <Field label="اسم المرحلة" value={stage.label} change={v => update({ label: v })} />
            {duration !== undefined && <Field label="المدة الزمنية" value={stage.duration} change={v => update({ duration: v })} />}
          </div>;
        })}
        <Field label="الملاحظة أسفل الجدول" value={lesson.memoNote ?? DEFAULT_MEMO_NOTE} change={v => patch({ memoNote: v })} />
        <div className="mt-2 grid gap-2 sm:grid-cols-2">{fields.map(([key, label]) =>
          <Field key={key} label={label} value={String(key === 'marifa' ? lesson.ahdafMaarifiya ?? lesson.marifa ?? '' : key === 'manhaji' ? lesson.ahdafManhajiya ?? lesson.manhaji ?? '' : lesson[key] ?? '')}
            change={v => patch({ [key]: v, ...(key === 'marifa' && { ahdafMaarifiya: v }), ...(key === 'manhaji' && { ahdafManhajiya: v }) })} />)}</div>
        {(['ustadhNashat', 'mutaalimNashat'] as const).map((key, n) => <details key={key} className="mt-2 border p-2">
          <summary>{n ? 'نشاط المتعلم' : 'نشاط الأستاذ'}</summary>
          {(['inilitaq', 'taqasi', 'irsae', 'taqwim'] as const).map((k, j) => <Field key={k} label={['الانطلاق', 'التقصي', 'الإرساء', 'التقويم'][j]} value={lesson[key]?.[k]}
            change={v => patch({ [key]: { ...lesson[key], [k]: v } })} />)}
        </details>)}
      </details>
      <details className="rounded border p-2"><summary className="cursor-pointer font-bold">الصور والجداول العامة</summary>
        <MediaEditor diagrams={lesson.diagrams?.length ? lesson.diagrams : lesson.diagramSvg
          ? [{ title: lesson.diagramTitle, svg: lesson.diagramSvg, description: lesson.diagramDescription }]
          : typeof lesson.diagram === 'object' && lesson.diagram ? [lesson.diagram] : []} tables={lesson.supplementaryTables || []} experiments={[]}
          change={p => patch({ ...(p.diagrams && { diagrams: p.diagrams, diagramSvg: undefined, diagram: undefined }), ...(p.tables && { supplementaryTables: p.tables }) })} />
        {(['wadiyaTables', 'irsaeTables', 'taqwimTables'] as const).map((key, n) => <details key={key} className="mt-2 border p-2">
          <summary>{['جداول الانطلاق', 'جداول الإرساء', 'جداول التقويم'][n]}</summary>
          <MediaEditor diagrams={[]} tables={lesson[key] || []} experiments={[]} change={p => p.tables && patch({ [key]: p.tables })} />
        </details>)}
        <MediaEditor diagrams={lesson.taqwimDiagrams || []} tables={[]} experiments={[]} change={p => p.diagrams && patch({ taqwimDiagrams: p.diagrams })} />
      </details>
      {lesson.anshita.map((a, i) => <details key={i} className="rounded border p-2"><summary className="cursor-pointer font-bold">النشاط {i + 1} · {a.title}</summary>
        {([['title', 'العنوان'], ['asila', 'أسئلة الأستاذ'], ['ajwiba', 'أجوبة المتعلم'], ['zaman', 'المدة الزمنية'], ['mola7adha', 'الملاحظات']] as const).map(([k, label]) =>
          <Field key={k} label={label} value={a[k]} change={v => activity(i, { [k]: v })} />)}
        <MediaEditor diagrams={a.diagrams || []} tables={a.tables || []} experiments={a.experiments || []} change={p => activity(i, p)} />
        <button type="button" className={button + ' mt-2'} onClick={() => {
          if (window.confirm('حذف هذا النشاط؟')) patch({ anshita: lesson.anshita.filter((_, n) => n !== i) });
        }}>حذف النشاط</button>
      </details>)}
      <button type="button" className={button} onClick={() => patch({ anshita: [...lesson.anshita, blankActivity()] })}>إضافة نشاط</button>{' '}
      {(lesson.customSections || []).map((s, i) => <details key={i} className="rounded border p-2"><summary>قسم إضافي · {s.title}</summary>
        <Field label="العنوان" value={s.title} change={v => extra(i, { title: v })} />
        <Field label="المحتوى" value={s.text} change={v => extra(i, { text: v })} />
        <MediaEditor diagrams={s.diagrams || []} tables={s.tables || []} experiments={s.experiments || []} change={p => extra(i, p)} />
        <button type="button" className={button} onClick={() => patch({ customSections: lesson.customSections?.filter((_, n) => n !== i) })}>حذف القسم</button>
      </details>)}
      <button type="button" className={button} onClick={() => patch({ customSections: [...(lesson.customSections || []), { title: '', text: '' }] })}>إضافة قسم</button>
      <button type="button" className={button + ' text-red-700'} onClick={() => { if (window.confirm('استعادة المذكرة الأصلية وحذف تعديلاتك؟')) onReset(); }}>استعادة الأصل</button>
    </div>
  </details>;
}
