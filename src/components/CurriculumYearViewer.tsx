import React, { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { BookOpen, Download, ExternalLink, Printer, Search } from 'lucide-react';
import { CURRICULUM_YEARS } from '../data/curriculum2016/years';
import type { CurriculumDomain, CurriculumTopic } from '../data/curriculum2016/schema';
import { getOfficialSourcesManifest, loadOfficialSources } from '../services/knowledgeOfficialSources';
import { normalizeSourceQuery } from '../services/sourceContent';
import { YEAR_REFERENCE_LABELS, type YearLevel } from '../services/yearReferences';
import type { OfficialKnowledgeDoc } from '../types/knowledge';

export type CurriculumTab = 'units' | 'competencies' | 'resources' | 'situations' | 'assessment' | 'duration' | 'sources' | 'common';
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
  { id: 'sources', label: 'نص السنة الكامل' },
  { id: 'common', label: 'الأجزاء المشتركة' },
  { id: 'units', label: 'ملخص الوحدات الكاملة' },
  { id: 'competencies', label: 'الكفاءات' },
  { id: 'resources', label: 'الموارد المعرفية' },
  { id: 'situations', label: 'الوضعيات التعلمية' },
  { id: 'assessment', label: 'التقويم' },
  { id: 'duration', label: 'الأحجام الزمنية' },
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

export const COMMON_CURRICULUM_PAGES = [...Array.from({ length: 13 }, (_, i) => i + 1), 14, 55, 56, 57];
export function filterSourcePages(pages: { page: number; text: string }[], allowed: number[], query: string, selectedPage: number | null) {
  const terms = normalizeSourceQuery(query).split(' ').filter(Boolean);
  return pages.filter(p => allowed.includes(p.page) && (!selectedPage || selectedPage === p.page) && terms.every(term => normalizeSourceQuery(p.text).includes(term)));
}
const pdfUrl = `${import.meta.env?.BASE_URL || '/'}assets/official/curriculum-2016.pdf`;

export function CurriculumYearViewer({ level }: { level: YearLevel }) {
  return <CurriculumYearContent key={level} level={level} />;
}

function CurriculumYearContent({ level }: { level: YearLevel }) {
  const data = CURRICULUM_YEARS[level];
  const [tab, setTab] = useState<CurriculumTab>('sources');
  const [query, setQuery] = useState('');
  const [domain, setDomain] = useState('');
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [doc, setDoc] = useState<OfficialKnowledgeDoc | null>(null);
  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [page, setPage] = useState<number | null>(null);
  const records = useMemo(() => getCurriculumRecords(level), [level]);
  const filtered = useMemo(() => filterCurriculumRecords(records, query, domain), [records, query, domain]);
  const manifest = getOfficialSourcesManifest().find(source => source.id === 'curriculum2016');

  useEffect(() => {
    if (tab !== 'sources' && tab !== 'common') return;
    let cancelled = false;
    setLoadState('loading');
    loadOfficialSources(['curriculum2016']).then(docs => {
      if (cancelled) return;
      setDoc(docs[0] || null); setLoadState(docs[0] ? 'ready' : 'error');
    }).catch(() => { if (!cancelled) setLoadState('error'); });
    return () => { cancelled = true; };
  }, [level, tab]);

  const isSourceTab = tab === 'sources' || tab === 'common';
  const allowedPages = tab === 'common' ? COMMON_CURRICULUM_PAGES : data.sourcePages;
  const sourcePages = filterSourcePages(doc?.pages || [], allowedPages, query, page);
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
    if (!isSourceTab) flushSync(() => setOpenIds(new Set(filtered.map(record => record.id))));
    try { window.print(); } finally { if (!isSourceTab) setOpenIds(previous); }
  };
  const toggle = (id: string, isOpen: boolean) => setOpenIds(current => {
    const next = new Set(current);
    if (isOpen) next.add(id); else next.delete(id);
    return next;
  });

  return <div dir="rtl" data-curriculum-year={level} className="h-full overflow-y-auto bg-slate-50 text-slate-800">
    <header className="bg-emerald-950 text-white p-5 space-y-3">
      <h1 className="text-xl font-black flex items-center gap-2"><BookOpen className="w-6 h-6" />المنهاج — {YEAR_REFERENCE_LABELS[level]}</h1>
      <p className="text-sm text-emerald-100">الوثيقة المرفقة مفهرسة حسب السنوات والصفحات، مع ملخص منفصل قابل للبحث.</p>
      <p className="text-xs leading-6 text-amber-100">الملخص مقدّم من المستخدم وليس نقلاً حرفياً مُتحققاً منه. نص الوثيقة مستخرج آلياً وقد يختل ترتيب الجداول أو بعض الكلمات؛ ارجع إلى PDF قبل اعتماد التفاصيل أو المدد.</p>
      <div className="flex flex-wrap gap-2 print:hidden">
        <button type="button" onClick={exportContent} className="inline-flex items-center gap-2 border border-emerald-500 rounded-lg px-3 py-2 text-sm hover:bg-emerald-900"><Download className="w-4 h-4" />تصدير ملخص السنة JSON</button>
        <button type="button" onClick={printContent} className="inline-flex items-center gap-2 border border-emerald-500 rounded-lg px-3 py-2 text-sm hover:bg-emerald-900"><Printer className="w-4 h-4" />طباعة</button>
      </div>
    </header>
    <nav aria-label="أقسام المنهاج" className="flex flex-wrap gap-2 p-3 border-b bg-white print:hidden">
      {tabs.map(item => <button type="button" key={item.id} aria-pressed={tab === item.id} onClick={() => { setTab(item.id); setPage(null); }} className={`px-3 py-2 rounded-lg text-sm font-bold ${tab === item.id ? 'bg-emerald-800 text-white' : 'bg-slate-100 hover:bg-emerald-50'}`}>
        {item.label} ({item.id === 'sources' ? data.sourcePages.length : item.id === 'common' ? COMMON_CURRICULUM_PAGES.length : item.id === 'units' ? records.length : records.filter(record => record.topic[item.id as CurriculumField]?.trim()).length})
      </button>)}
    </nav>
    <main className="p-4 max-w-6xl mx-auto space-y-4">
      {data.discrepancy && <p role="note" className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm font-bold text-amber-950 leading-7">{data.discrepancy}</p>}
      <div className="flex flex-wrap gap-3 items-center print:hidden">
        <label className="flex-1 min-w-48 flex items-center gap-2 bg-white border border-slate-300 p-2 rounded-lg"><Search className="w-4 h-4" aria-hidden="true" /><input aria-label="البحث في المنهاج" placeholder={isSourceTab ? 'ابحث في نص الصفحات…' : 'ابحث في الملخص…'} value={query} onChange={event => setQuery(event.target.value)} className="w-full outline-none text-sm" /></label>
        {!isSourceTab && <select aria-label="تصفية حسب الميدان" value={domain} onChange={event => setDomain(event.target.value)} className="bg-white border border-slate-300 p-2 rounded-lg text-sm"><option value="">كل الميادين</option>{data.domains.map(item => <option key={item.title} value={item.title}>{item.title}</option>)}</select>}
      </div>
      {isSourceTab ? <>
        <p className="text-sm text-slate-600 leading-7">المصادر والصفحات: النص مستخرج آلياً من الوثيقة المرفقة، وقد تتداخل أعمدة الجداول أو تتشوه كلمات. البحث يطابق النص المستخرج فقط وقد تفوته نتائج؛ راجع PDF للتأكد. الصفحتان 14 و55 مشتركتان بين الأقسام لأنهما تضمان انتقالاً بين موضوعين.</p>
        <div className="flex flex-wrap gap-2">
          <a href={pdfUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 bg-white border rounded-xl p-3 text-sm font-bold text-emerald-800 underline"><ExternalLink className="w-4 h-4" />فتح الوثيقة المرفقة PDF</a>
          {manifest && <a href={manifest.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 bg-white border rounded-xl p-3 text-sm text-emerald-800 underline">صفحة موارد الوزارة</a>}
        </div>
        <label className="flex flex-wrap items-center gap-2 text-sm font-bold print:hidden">الصفحة <select aria-label="اختيار صفحة المنهاج" value={page || ''} onChange={event => setPage(event.target.value ? Number(event.target.value) : null)} className="bg-white border border-slate-300 rounded-lg px-3 py-2"><option value="">جميع صفحات القسم</option>{allowedPages.map(p => <option key={p} value={p}>صفحة {p}</option>)}</select></label>
        {loadState === 'loading' && <p role="status">جارٍ تحميل صفحات المنهاج…</p>}
        {loadState === 'error' && <p role="alert" className="text-red-700">تعذر تحميل صفحات المنهاج. <button type="button" className="underline" onClick={() => window.location.reload()}>إعادة تحميل الصفحة</button></p>}
        {loadState === 'ready' && <><p role="status" className="text-sm">{sourcePages.length} صفحة مطابقة — ترقيم الوثيقة الأصلية</p>
          {sourcePages.map(p => <article key={p.page} data-curriculum-page={p.page} className="bg-white border rounded-xl p-4"><h3 className="font-bold mb-3">منهاج 2016 — الصفحة {p.page} <a className="text-emerald-700 underline text-sm mr-2 print:hidden" href={`${pdfUrl}#page=${p.page}`} target="_blank" rel="noreferrer">فتح الصفحة في PDF</a></h3><p className="whitespace-pre-wrap leading-8 text-sm">{p.text}</p></article>)}
          {!sourcePages.length && <p>لا توجد صفحات مطابقة للبحث.</p>}
        </>}
      </> : <>
        <p className="text-sm text-amber-800">الأقسام التالية ملخص المستخدم وليست تفريغاً كاملاً للوثيقة. للنص الكامل اختر «نص السنة الكامل».</p>
        <div className="bg-white border border-emerald-200 rounded-xl p-4 text-sm space-y-3">
          <p><b className="text-emerald-900">الكفاءة الشاملة:</b> {data.overallCompetency}</p>
          {data.domains.filter(item => !domain || item.title === domain).map(item => <p key={item.title} className="leading-7"><b className="text-emerald-900">الكفاءة الختامية — {item.title}:</b> {item.finalCompetency} <span className="text-slate-500">({item.total} وفق الملخص)</span></p>)}
        </div>
        <div className="flex flex-wrap justify-between items-center gap-2"><p role="status" className="text-sm text-slate-600">{filtered.length} نتيجة — من الملخص المقدم</p>
          <div className="flex gap-2 print:hidden"><button type="button" onClick={() => setOpenIds(new Set(filtered.map(record => record.id)))} className="text-xs font-bold text-emerald-800 underline">توسيع الكل</button><button type="button" onClick={() => setOpenIds(new Set())} className="text-xs font-bold text-emerald-800 underline">طي الكل</button></div>
        </div>
        {!filtered.length && <p className="bg-white border rounded-xl p-6">لا يوجد محتوى مطابق في هذا القسم. جرّب تغيير البحث أو الميدان.</p>}
        {filtered.map(record => <details key={record.id} open={openIds.has(record.id)} onToggle={event => toggle(record.id, event.currentTarget.open)} className="bg-white border border-slate-200 rounded-xl p-4">
          <summary className="cursor-pointer font-bold text-emerald-950">{record.topic.title}<span className="block text-xs text-slate-500 font-normal mt-1">{record.domain.title} · {record.topic.duration}</span></summary>
          <div className="text-sm mt-3">{fieldLabels.filter(([field]) => getVisibleCurriculumFields(tab).includes(field)).map(([field, label]) => <section key={field} className="mt-3"><h3 className="font-bold text-emerald-900">{label}</h3><p className="whitespace-pre-wrap leading-7">{record.topic[field]}</p></section>)}</div>
        </details>)}
      </>}
    </main>
  </div>;
}
