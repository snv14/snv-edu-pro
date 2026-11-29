import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Clock, ExternalLink, FileText, Printer, Search } from 'lucide-react';
import { CURRICULUM_YEARS } from '../data/curriculum2016/years';
import type { CurriculumTopic } from '../data/curriculum2016/schema';
import { loadOfficialSources } from '../services/knowledgeOfficialSources';
import { normalizeSourceQuery } from '../services/sourceContent';
import { YEAR_REFERENCE_LABELS, type YearLevel } from '../services/yearReferences';
import type { OfficialKnowledgeDoc } from '../types/knowledge';

const fieldLabels: Array<[keyof CurriculumTopic, string]> = [
  ['competencies', 'مركبات الكفاءة'], ['resources', 'الموارد المعرفية'],
  ['situations', 'أنماط الوضعيات التعلمية'], ['assessment', 'معايير ومؤشرات التقويم'],
];

export function filterCurriculumTopics(topics: CurriculumTopic[], query: string): CurriculumTopic[] {
  const terms = normalizeSourceQuery(query).split(' ').filter(Boolean);
  return terms.length ? topics.filter(topic => {
    const text = normalizeSourceQuery(Object.values(topic).join(' '));
    return terms.every(term => text.includes(term));
  }) : topics;
}

export function CurriculumYearViewer({ level }: { level: YearLevel }) {
  return <CurriculumYearContent key={level} level={level} />;
}

function CurriculumYearContent({ level }: { level: YearLevel }) {
  const data = CURRICULUM_YEARS[level];
  const [tab, setTab] = useState<'summary' | 'source'>('summary');
  const [query, setQuery] = useState('');
  const [doc, setDoc] = useState<OfficialKnowledgeDoc | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [page, setPage] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setDoc(null); setLoadState('loading');
    loadOfficialSources(['curriculum2016']).then(docs => {
      if (cancelled) return;
      setDoc(docs[0] || null); setLoadState(docs[0] ? 'ready' : 'error');
    }).catch(() => { if (!cancelled) setLoadState('error'); });
    return () => { cancelled = true; };
  }, [level]);

  const domains = useMemo(() => data.domains.map(domain => ({ ...domain, visible: normalizeSourceQuery(query) && normalizeSourceQuery(`${domain.title} ${domain.finalCompetency}`).includes(normalizeSourceQuery(query)) ? domain.topics : filterCurriculumTopics(domain.topics, query) })), [data, query]);
  const terms = normalizeSourceQuery(query).split(' ').filter(Boolean);
  const sourcePages = doc?.pages.filter(p => data.sourcePages.includes(p.page) && (!page || page === p.page) && terms.every(term => normalizeSourceQuery(p.text).includes(term))) || [];
  const button = 'inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition';

  return <section dir="rtl" data-curriculum-year={level} className="h-full overflow-y-auto bg-slate-50 text-slate-800">
    <header className="bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 text-white p-5 shadow-md border-b-4 border-emerald-500">
      <div className="max-w-7xl mx-auto space-y-4">
        <div className="flex flex-col lg:flex-row justify-between gap-4">
          <div className="space-y-2">
            <p className="text-xs text-emerald-200 font-bold">علوم الطبيعة والحياة · التعليم المتوسط</p>
            <h1 className="text-xl md:text-2xl font-black flex items-center gap-2"><BookOpen className="w-6 h-6" />المنهاج — {YEAR_REFERENCE_LABELS[level]}</h1>
            <p className="text-xs text-slate-300 leading-6">عرض منظّم للملخص المقدم، مع صفحات المنهاج 2016 المفهرسة للمقارنة. لا يحل محل الوثيقة الرسمية.</p>
          </div>
          <div className="flex flex-wrap gap-2 self-start print:hidden">
            <a href="https://www.education.gov.dz/category/ressources-pedagogiques/" target="_blank" rel="noreferrer" className={`${button} bg-emerald-500 text-slate-950 hover:bg-emerald-400`}><ExternalLink className="w-4 h-4" />مرجع الوزارة</a>
            <button type="button" onClick={() => window.print()} className={`${button} bg-slate-800 border border-slate-600 hover:bg-slate-700`}><Printer className="w-4 h-4" />طباعة</button>
          </div>
        </div>
        <nav aria-label="عرض المنهاج" className="flex gap-2 overflow-x-auto border-t border-white/10 pt-3 print:hidden">
          <button type="button" aria-pressed={tab === 'summary'} onClick={() => { setTab('summary'); setQuery(''); }} className={`${button} whitespace-nowrap ${tab === 'summary' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800/60'}`}><BookOpen className="w-4 h-4" />الكفاءات والموارد</button>
          <button type="button" aria-pressed={tab === 'source'} onClick={() => { setTab('source'); setQuery(''); setPage(null); }} className={`${button} whitespace-nowrap ${tab === 'source' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800/60'}`}><FileText className="w-4 h-4" />صفحات المنهاج 2016</button>
        </nav>
      </div>
    </header>
    <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-5">
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-950 leading-7">
        <b>تنبيه المصدر:</b> الكفاءات والموارد والمدد أدناه ملخص مقدّم من المستخدم، وليست نقلاً حرفياً مُتحققاً منه للمنهاج. راجع صفحات الوثيقة قبل اعتماد التفاصيل أو الأحجام الزمنية.
        {data.discrepancy && <p className="font-bold mt-2">{data.discrepancy}</p>}
      </div>
      <div className="relative print:hidden">
        <Search className="absolute right-3 top-3 w-4 h-4 text-slate-400" aria-hidden="true" />
        <input value={query} onChange={event => setQuery(event.target.value)} aria-label="البحث في المنهاج" placeholder={tab === 'summary' ? 'ابحث في الكفاءات والموارد والتقويم…' : 'ابحث في صفحات هذه السنة…'} className="w-full border border-slate-200 bg-white rounded-xl py-2.5 pr-10 pl-3 text-sm focus:outline-2 focus:outline-emerald-600" />
      </div>
      {tab === 'summary' ? <>
        <article className="bg-white rounded-2xl border border-emerald-200 p-4 md:p-5 space-y-2">
          <h2 className="text-sm font-black text-emerald-800">الكفاءة الشاملة</h2><p className="text-sm leading-7">{data.overallCompetency}</p>
        </article>
        {domains.map(domain => <section key={domain.title} className="space-y-3">
          <div className="bg-emerald-900 text-white rounded-2xl p-4 space-y-2">
            <div className="flex flex-wrap justify-between items-center gap-2"><h2 className="font-black">الميدان: {domain.title}</h2><span className="text-xs font-bold rounded-full bg-white/15 px-3 py-1"><Clock className="inline w-3.5 h-3.5 ml-1" />{domain.total} وفق الملخص</span></div>
            <p className="text-sm leading-7"><b>الكفاءة الختامية:</b> {domain.finalCompetency}</p>
          </div>
          {domain.visible.length === 0 && <p className="text-sm text-slate-500 p-2">لا توجد وحدات مطابقة للبحث في هذا الميدان.</p>}
          {domain.visible.map((topic) => <details key={topic.title} open className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
            <summary className="cursor-pointer p-4 font-black text-emerald-900 flex flex-wrap items-center justify-between gap-2"><span>{topic.title}</span><span className="text-xs bg-emerald-50 text-emerald-800 rounded-full px-3 py-1">الحجم الزمني: {topic.duration}</span></summary>
            <div className="border-t border-slate-100 p-4 grid md:grid-cols-2 gap-3">
              {fieldLabels.map(([field, label]) => <div key={field} className="bg-slate-50 rounded-xl p-3"><h3 className="text-xs font-black text-teal-800 mb-1">{label}</h3><p className="text-sm leading-7 whitespace-pre-line">{topic[field]}</p></div>)}
            </div>
          </details>)}
        </section>)}
      </> : <section className="space-y-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4 text-sm leading-7">
          صفحات البرنامج الخاصة بهذه السنة من تفريغ آلي مفهرس لمنهاج 2016. جودة الاستخراج المعلنة 81.5%، وقد تتأثر الجداول؛ النص الأصلي الكامل غير مرفق هنا كملف PDF.
        </div>
        <label className="flex flex-wrap items-center gap-2 text-sm font-bold print:hidden">الصفحة
          <select aria-label="اختيار صفحة المنهاج" value={page || ''} onChange={event => setPage(event.target.value ? Number(event.target.value) : null)} className="bg-white border border-slate-300 rounded-lg px-3 py-2">
            <option value="">جميع صفحات هذه السنة</option>{data.sourcePages.map(p => <option key={p} value={p}>صفحة {p}</option>)}
          </select>
        </label>
        {loadState === 'loading' && <p role="status" className="text-sm">جارٍ تحميل صفحات المنهاج…</p>}
        {loadState === 'error' && <p role="alert" className="text-sm text-red-700">تعذر تحميل صفحات المنهاج؛ حاول إعادة فتح القسم.</p>}
        {loadState === 'ready' && <><p role="status" className="text-xs text-slate-500">{sourcePages.length} صفحة مطابقة — ترقيم الوثيقة الأصلية</p>
          {sourcePages.length === 0 && <p className="text-sm">لا توجد صفحات مطابقة للبحث.</p>}
          {sourcePages.map(p => <article key={p.page} data-curriculum-page={p.page} className="bg-white border border-slate-200 rounded-2xl p-4 md:p-5 space-y-2"><h3 className="text-sm font-black text-emerald-900">منهاج 2016 — الصفحة {p.page}</h3><p className="text-sm whitespace-pre-wrap leading-8">{p.text}</p></article>)}
        </>}
      </section>}
    </div>
  </section>;
}
