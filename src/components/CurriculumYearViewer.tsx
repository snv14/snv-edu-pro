import React, { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { BookOpen, Download, ExternalLink, Printer, Search } from 'lucide-react';
import { CURRICULUM_YEARS } from '../data/curriculum2016/years';
import type { CurriculumDomain, CurriculumTopic } from '../data/curriculum2016/schema';
import { getOfficialSourcesManifest, loadOfficialSources } from '../services/knowledgeOfficialSources';
import { normalizeSourceQuery } from '../services/sourceContent';
import { YEAR_REFERENCE_LABELS, type YearLevel } from '../services/yearReferences';
import type { OfficialKnowledgeDoc } from '../types/knowledge';

export type CurriculumTab = 'units' | 'competencies' | 'resources' | 'situations' | 'assessment' | 'duration' | 'sources';
export type CurriculumField = 'competencies' | 'resources' | 'situations' | 'assessment' | 'duration';
const fieldLabels: Array<[CurriculumField, string]> = [
  ['competencies', 'مركبات الكفاءة'], ['resources', 'الموارد المعرفية'],
  ['situations', 'أنماط الوضعيات التعلمية'], ['assessment', 'معايير ومؤشرات التقويم'],
  ['duration', 'الحجم الزمني'],
];
export function getVisibleCurriculumFields(tab: CurriculumTab): CurriculumField[] {
  return fieldLabels.filter(([field]) => tab === 'units' || tab === field).map(([field]) => field);
}
const tabs: Array<{ id: CurriculumTab; label: string }> = [
  { id: 'units', label: 'الوحدات الكاملة' },
  { id: 'competencies', label: 'الكفاءات' },
  { id: 'resources', label: 'الموارد المعرفية' },
  { id: 'situations', label: 'الوضعيات التعلمية' },
  { id: 'assessment', label: 'التقويم' },
  { id: 'duration', label: 'الأحجام الزمنية' },
  { id: 'sources', label: 'المصادر والصفحات' },
];

export interface CurriculumRecord {
  id: string;
  domain: CurriculumDomain;
  topic: CurriculumTopic;
}

export function getCurriculumRecords(level: YearLevel): CurriculumRecord[] {
  return CURRICULUM_YEARS[level].domains.flatMap((domain, domainIndex) =>
    domain.topics.map((topic, topicIndex) => ({ id: `${level}-${domainIndex}-${topicIndex}`, domain, topic })));
}

export function filterCurriculumTopics(topics: CurriculumTopic[], query: string): CurriculumTopic[] {
  const terms = normalizeSourceQuery(query).split(' ').filter(Boolean);
  return terms.length ? topics.filter(topic => {
    const text = normalizeSourceQuery(Object.values(topic).join(' '));
    return terms.every(term => text.includes(term));
  }) : topics;
}

/** Filter the actual year/domain/field content, including domain and final competency. */
export function filterCurriculumRecords(records: CurriculumRecord[], query: string, domain: string): CurriculumRecord[] {
  const terms = normalizeSourceQuery(query).split(' ').filter(Boolean);
  return records.filter(record => {
    if (domain && record.domain.title !== domain) return false;
    const text = normalizeSourceQuery([record.domain.title, record.domain.finalCompetency, record.domain.total, ...Object.values(record.topic)].join(' '));
    return terms.every(term => text.includes(term));
  });
}

/** Export all of the selected year's summary, independent of the current filter. */
export function buildCurriculumExport(level: YearLevel) {
  const manifest = getOfficialSourcesManifest().find(source => source.id === 'curriculum2016');
  return {
    format: 'curriculum-year-summary-v1',
    level,
    provenance: 'ملخص مقدّم من المستخدم، ليس نقلاً حرفياً أو مراجعاً من الوثيقة الرسمية.',
    summary: CURRICULUM_YEARS[level],
    source: manifest ? {
      id: manifest.id, title: manifest.title, url: manifest.url,
      extraction: manifest.extraction, quality: manifest.quality,
      yearPages: CURRICULUM_YEARS[level].sourcePages,
      note: 'الصفحات مفهرسة للرجوع إليها؛ النص المستخرج غير مضمّن في هذا الملف.',
    } : null,
  };
}

export function CurriculumYearViewer({ level }: { level: YearLevel }) {
  return <CurriculumYearContent key={level} level={level} />;
}

function CurriculumYearContent({ level }: { level: YearLevel }) {
  const data = CURRICULUM_YEARS[level];
  const [tab, setTab] = useState<CurriculumTab>('units');
  const [query, setQuery] = useState('');
  const [domain, setDomain] = useState('');
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [doc, setDoc] = useState<OfficialKnowledgeDoc | null>(null);
  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [page, setPage] = useState<number | null>(null);
  const records = useMemo(() => getCurriculumRecords(level), [level]);
  const filtered = useMemo(() => filterCurriculumRecords(records, query, domain), [records, query, domain]);
  const manifest = getOfficialSourcesManifest().find(source => source.id === 'curriculum2016');
  // جدول المصفوفة مشتق من مركبات الكفاءة نفسها، فلا يُخزَّن مرتين.
  const codedTopics = useMemo(() => records.filter(record => record.topic.code && (!domain || record.domain.title === domain)), [records, domain]);

  useEffect(() => {
    if (tab !== 'sources') return;
    let cancelled = false;
    setLoadState('loading');
    loadOfficialSources(['curriculum2016']).then(docs => {
      if (cancelled) return;
      setDoc(docs[0] || null); setLoadState(docs[0] ? 'ready' : 'error');
    }).catch(() => { if (!cancelled) setLoadState('error'); });
    return () => { cancelled = true; };
  }, [level, tab]);

  const terms = normalizeSourceQuery(query).split(' ').filter(Boolean);
  const sourcePages = doc?.pages.filter(p => data.sourcePages.includes(p.page) && (!page || page === p.page) && terms.every(term => normalizeSourceQuery(p.text).includes(term))) || [];
  const exportContent = () => {
    const blob = new Blob([JSON.stringify(buildCurriculumExport(level), null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = `curriculum-${level}.json`; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const printContent = () => {
    // Print all matching units, not just the cards the user happened to open.
    const previous = openIds;
    if (tab !== 'sources') flushSync(() => setOpenIds(new Set(filtered.map(record => record.id))));
    try { window.print(); } finally { if (tab !== 'sources') setOpenIds(previous); }
  };
  const toggle = (id: string, isOpen: boolean) => setOpenIds(current => {
    const next = new Set(current);
    if (isOpen) next.add(id); else next.delete(id);
    return next;
  });

  return <div dir="rtl" data-curriculum-year={level} className="h-full overflow-y-auto bg-slate-50 text-slate-800">
    <header className="bg-emerald-950 text-white p-5 space-y-3">
      <h1 className="text-xl font-black flex items-center gap-2"><BookOpen className="w-6 h-6" />المنهاج — {YEAR_REFERENCE_LABELS[level]}</h1>
      <p className="text-sm text-emerald-100">كفاءات وموارد ووضعيات وتقويم وأحجام زمنية قابلة للبحث، مع صفحات المنهاج المفهرسة.</p>
      <p className="text-xs leading-6 text-amber-100">هذا ملخص مقدّم من المستخدم، وليس نقلاً حرفياً مُتحققاً منه للمنهاج. الصفحات المستخرجة آلياً منفصلة في «المصادر والصفحات»؛ راجع الوثيقة قبل اعتماد التفاصيل أو المدد.</p>
      <div className="flex flex-wrap gap-2 print:hidden">
        <button type="button" onClick={exportContent} className="inline-flex items-center gap-2 border border-emerald-500 rounded-lg px-3 py-2 text-sm hover:bg-emerald-900"><Download className="w-4 h-4" />تصدير منهاج السنة JSON</button>
        <button type="button" onClick={printContent} className="inline-flex items-center gap-2 border border-emerald-500 rounded-lg px-3 py-2 text-sm hover:bg-emerald-900"><Printer className="w-4 h-4" />طباعة</button>
      </div>
    </header>
    <nav aria-label="أقسام المنهاج" className="flex flex-wrap gap-2 p-3 border-b bg-white print:hidden">
      {tabs.map(item => <button type="button" key={item.id} aria-pressed={tab === item.id} onClick={() => setTab(item.id)} className={`px-3 py-2 rounded-lg text-sm font-bold ${tab === item.id ? 'bg-emerald-800 text-white' : 'bg-slate-100 hover:bg-emerald-50'}`}>
        {item.label} ({item.id === 'sources' ? 1 : item.id === 'units' ? records.length : records.filter(record => record.topic[item.id as CurriculumField]?.trim()).length})
      </button>)}
    </nav>
    <main className="p-4 max-w-6xl mx-auto space-y-4">
      {data.discrepancy && <p role="note" className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm font-bold text-amber-950 leading-7">{data.discrepancy}</p>}
      <div className="flex flex-wrap gap-3 items-center print:hidden">
        <label className="flex-1 min-w-48 flex items-center gap-2 bg-white border border-slate-300 p-2 rounded-lg"><Search className="w-4 h-4" aria-hidden="true" /><input aria-label="البحث في المنهاج" placeholder={tab === 'sources' ? 'ابحث في صفحات هذه السنة…' : 'ابحث في المنهاج…'} value={query} onChange={event => setQuery(event.target.value)} className="w-full outline-none text-sm" /></label>
        {tab !== 'sources' && <select aria-label="تصفية حسب الميدان" value={domain} onChange={event => setDomain(event.target.value)} className="bg-white border border-slate-300 p-2 rounded-lg text-sm"><option value="">كل الميادين</option>{data.domains.map(item => <option key={item.title} value={item.title}>{item.title}</option>)}</select>}
      </div>
      {tab === 'sources' ? <>
        <p className="text-sm text-slate-600 leading-7">صفحات منهاج 2016 الخاصة بهذه السنة، مستخرجة آلياً بجودة معلنة 81.5% وقد تتأثر الجداول. لا يوجد ملف PDF محلي مرفق هنا، ورابط الوزارة صفحة مرجعية وليس رابط تنزيل PDF.</p>
        {manifest && <a href={manifest.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 bg-white border border-slate-200 rounded-xl p-3 text-sm font-bold text-emerald-800 underline"><ExternalLink className="w-4 h-4" />مرجع الوزارة</a>}
        <label className="flex flex-wrap items-center gap-2 text-sm font-bold print:hidden">الصفحة <select aria-label="اختيار صفحة المنهاج" value={page || ''} onChange={event => setPage(event.target.value ? Number(event.target.value) : null)} className="bg-white border border-slate-300 rounded-lg px-3 py-2"><option value="">جميع صفحات هذه السنة</option>{data.sourcePages.map(p => <option key={p} value={p}>صفحة {p}</option>)}</select></label>
        {loadState === 'loading' && <p role="status">جارٍ تحميل صفحات المنهاج…</p>}
        {loadState === 'error' && <p role="alert" className="text-red-700">تعذر تحميل صفحات المنهاج. <button type="button" className="underline" onClick={() => window.location.reload()}>إعادة تحميل الصفحة</button></p>}
        {loadState === 'ready' && <><p role="status" className="text-sm">{sourcePages.length} صفحة مطابقة — ترقيم الوثيقة الأصلية</p>
          {sourcePages.map(p => <article key={p.page} data-curriculum-page={p.page} className="bg-white border rounded-xl p-4"><h3 className="font-bold mb-3">منهاج 2016 — الصفحة {p.page}</h3><p className="whitespace-pre-wrap leading-8 text-sm">{p.text}</p></article>)}
          {!sourcePages.length && <p>لا توجد صفحات مطابقة للبحث.</p>}
        </>}
      </> : <>
        <div className="bg-white border border-emerald-200 rounded-xl p-4 text-sm space-y-3">
          {data.documentTitle && <h2 className="font-black text-emerald-950 leading-7">{data.documentTitle}</h2>}
          {data.framework && tab === 'units' && <p data-curriculum-framework className="leading-7 text-slate-700">{data.framework}</p>}
          <p><b className="text-emerald-900">الكفاءة الشاملة:</b> {data.overallCompetency}</p>
          {data.domains.filter(item => !domain || item.title === domain).map(item => <p key={item.title} className="leading-7"><b className="text-emerald-900">الكفاءة الختامية — {item.title}:</b> {item.finalCompetency} <span className="text-slate-500">({item.total} وفق الملخص)</span></p>)}
          {data.methodology && (tab === 'units' || tab === 'competencies') && <p className="leading-7"><b className="text-emerald-900">البعد المنهجي والقيمي:</b> {data.methodology}</p>}
          {(tab === 'units' || tab === 'competencies') && ([['القيم والمواقف المستهدفة', data.values, 'values'], ['الكفاءات العرضية', data.transversalCompetencies, 'transversal']] as const).map(([heading, items, key]) => items?.length ? <div key={key} data-curriculum-list={key}>
            <b className="text-emerald-900">{heading}:</b>
            <ul className="list-disc pr-5 mt-1 space-y-1 leading-7">{items.map(item => <li key={item.title}><b>{item.title}:</b> {item.text}</li>)}</ul>
          </div> : null)}
        </div>
        {!data.timeDistribution && codedTopics.length > 0 && (tab === 'units' || tab === 'duration') && <section data-curriculum-matrix className="bg-white border border-slate-200 rounded-xl p-4 text-sm">
          <h2 className="font-black text-emerald-950 mb-3">جدول المصفوفة الشاملة لمركبات الكفاءة</h2>
          <table className="w-full border-collapse text-right">
            <thead><tr className="bg-emerald-50 text-emerald-950"><th className="border border-slate-200 p-2 w-14 text-center">رقم</th><th className="border border-slate-200 p-2">مركب الكفاءة</th><th className="border border-slate-200 p-2 w-32 text-center">الحجم الزمني</th></tr></thead>
            <tbody>
              {codedTopics.map(({ domain: d, topic: item }) => <tr key={`${d.title}-${item.code}`}><td className="border border-slate-200 p-2 text-center tabular-nums font-bold">{item.code}</td><td className="border border-slate-200 p-2">{item.competencies}</td><td className="border border-slate-200 p-2 text-center">{item.duration}</td></tr>)}
              <tr className="font-black bg-slate-50"><td className="border border-slate-200 p-2" colSpan={2}>المجموع</td><td className="border border-slate-200 p-2 text-center tabular-nums">{codedTopics.reduce((sum, r) => sum + (r.topic.hours || 0), 0)} ساعة</td></tr>
            </tbody>
          </table>
        </section>}
        {data.timeDistribution && (tab === 'units' || tab === 'duration') && (() => {
          const rows = data.timeDistribution;
          const detailed = rows.some(row => row.learningHours !== undefined || row.integrationHours !== undefined || row.components !== undefined);
          const cell = 'border border-slate-200 p-2';
          const sum = (key: 'components' | 'learningHours' | 'integrationHours') => rows.reduce((acc, row) => acc + (row[key] || 0), 0);
          return <section data-curriculum-time-distribution className="bg-white border border-slate-200 rounded-xl p-4 text-sm">
            <h2 className="font-black text-emerald-950 mb-3">{detailed ? 'جدول الحصيلة الزمنية والتدرج السنوي' : 'التوزيع الزمني الإجمالي للوحدات والتقويم'}</h2>
            <table className="w-full border-collapse text-right">
              <thead><tr className="bg-emerald-50 text-emerald-950"><th className={cell}>{detailed ? 'المقطع التعلمي' : 'الوحدات / مركبات الكفاءة'}</th>{detailed && <><th className={`${cell} w-24 text-center`}>عدد المركبات</th><th className={`${cell} w-28 text-center`}>الموارد المعرفية</th><th className={`${cell} w-24 text-center`}>الإدماج</th></>}<th className={`${cell} w-36 text-center`}>{detailed ? 'الحجم الكلي' : 'الحجم الزمني (ساعات)'}</th></tr></thead>
              <tbody>
                {rows.map(row => <tr key={row.unit}><td className={cell}><span className="font-bold">{row.unit}</span>{row.description && <span className="block text-xs text-slate-600 font-normal leading-6 mt-1">{row.description}</span>}</td>{detailed && <><td className={`${cell} text-center tabular-nums`}>{row.components ?? '—'}</td><td className={`${cell} text-center tabular-nums`}>{row.learningHours ?? '—'} سا</td><td className={`${cell} text-center tabular-nums`}>{row.integrationHours ?? '—'} سا</td></>}<td className={`${cell} text-center tabular-nums font-bold`}>{row.hours} سا</td></tr>)}
                {data.annualTotal && <tr className="font-black bg-slate-50"><td className={cell}>{data.annualTotal.label}</td>{detailed && <><td className={`${cell} text-center tabular-nums`}>{sum('components')}</td><td className={`${cell} text-center tabular-nums`}>{sum('learningHours')} سا</td><td className={`${cell} text-center tabular-nums`}>{sum('integrationHours')} سا</td></>}<td className={`${cell} text-center tabular-nums`}>{data.annualTotal.hours} ساعة</td></tr>}
              </tbody>
            </table>
          </section>;
        })()}
        <div className="flex flex-wrap justify-between items-center gap-2"><p role="status" className="text-sm text-slate-600">{filtered.length} نتيجة — من الملخص المقدم</p>
          <div className="flex gap-2 print:hidden"><button type="button" onClick={() => setOpenIds(new Set(filtered.map(record => record.id)))} className="text-xs font-bold text-emerald-800 underline">توسيع الكل</button><button type="button" onClick={() => setOpenIds(new Set())} className="text-xs font-bold text-emerald-800 underline">طي الكل</button></div>
        </div>
        {!filtered.length && <p className="bg-white border rounded-xl p-6">لا يوجد محتوى مطابق في هذا القسم. جرّب تغيير البحث أو الميدان.</p>}
        {filtered.map(record => <details key={record.id} open={openIds.has(record.id)} onToggle={event => toggle(record.id, event.currentTarget.open)} className="bg-white border border-slate-200 rounded-xl p-4">
          <summary className="cursor-pointer font-bold text-emerald-950">{record.topic.code && <span className="ml-2 inline-block rounded-md bg-emerald-50 px-1.5 text-xs text-emerald-800 tabular-nums">{record.topic.code}</span>}{record.topic.title}<span className="block text-xs text-slate-500 font-normal mt-1">{record.domain.title} · {record.topic.duration}</span></summary>
          <div className="text-sm mt-3">{fieldLabels.filter(([field]) => getVisibleCurriculumFields(tab).includes(field)).map(([field, label]) => <section key={field} className="mt-3"><h3 className="font-bold text-emerald-900">{label}</h3><p className="whitespace-pre-wrap leading-7">{record.topic[field]}</p></section>)}</div>
        </details>)}
        {data.recommendations && tab === 'units' && <section data-curriculum-recommendations className="bg-white border border-slate-200 rounded-xl p-4 text-sm">
          <h2 className="font-black text-emerald-950 mb-3">التوصيات المنهجية لتطبيق البرنامج</h2>
          <ol className="list-decimal pr-5 space-y-2 leading-7">
            {data.recommendations.map(item => <li key={item.title}><b className="text-emerald-900">{item.title}:</b> {item.text}</li>)}
          </ol>
        </section>}
        {data.assessmentCriteria && (tab === 'units' || tab === 'assessment') && <section data-curriculum-assessment-criteria className="bg-white border border-slate-200 rounded-xl p-4 text-sm">
          <h2 className="font-black text-emerald-950 mb-3">الدليل المعياري لشبكة التقويم الكلي</h2>
          <ol className="list-decimal pr-5 space-y-2 leading-7">
            {data.assessmentCriteria.map(item => <li key={item.title}><b className="text-emerald-900">{item.title}:</b> {item.text}</li>)}
          </ol>
        </section>}
      </>}
    </main>
  </div>;
}
