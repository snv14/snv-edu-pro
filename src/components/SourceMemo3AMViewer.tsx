import React, { useMemo, useState } from 'react';
import {
  Search,
  ChevronDown,
  ChevronUp,
  FileText,
  Table2,
  Image as ImageIcon,
  Printer,
  Maximize2,
  Minimize2,
  CheckCircle2,
  HelpCircle,
  Lightbulb,
  Layers,
  BookOpen,
  Sparkles,
  Download,
  FlaskConical,
  ClipboardList,
  ShieldAlert,
  Mountain,
  ArrowUpRight,
  X,
  FileJson,
  FolderOpen,
} from 'lucide-react';
import type { DB_Table, LessonMemo } from '../types';
import type {
  ActivityRecallBundle,
  ArchiveMediaType,
  ArchivedTableRecord,
} from '../data/memos/archiveSchema';
import {
  ARCHIVE_3AM_DB,
  ARCHIVE_3AM_EXPERIMENTS,
  ARCHIVE_3AM_MEDIA,
  ARCHIVE_3AM_PAGES,
  ARCHIVE_3AM_SOURCE_META,
  ARCHIVE_3AM_SOURCE_PDF_URL,
  ARCHIVE_3AM_TABLES,
  ARCHIVE_3AM_WORKSHEETS,
  getMediaFor3AMLesson,
  normalizeArabicSearchText,
  recall3AMActivityBundle,
  search3AMArchive,
} from '../data/archive3am';
import { sanitizeSvg } from '../utils/sanitizeHtml';
import { getArchiveImageFileName, handleArchiveImageDownload } from '../utils/archiveImageDownload';

type ArchiveTab =
  | 'memos'
  | 'activities'
  | 'experiments'
  | 'media'
  | 'tables'
  | 'evaluations'
  | 'worksheets'
  | 'pages';

interface Props {
  lessons: LessonMemo[];
  onOpenMemoUnit?: (lesson: LessonMemo) => void;
  onRecallToLogbook?: (bundle: ActivityRecallBundle) => void;
}

const escapeHtml = (value: string): string =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const RenderHtmlTable: React.FC<{
  tbl: DB_Table;
  accent?: 'amber' | 'rose' | 'sky' | 'emerald' | 'indigo';
}> = ({ tbl, accent = 'amber' }) => {
  const palette = {
    amber: {
      headBg: 'bg-amber-50',
      titleBg: 'bg-amber-100/70 text-amber-950 border-amber-200',
      border: 'border-amber-200',
    },
    emerald: {
      headBg: 'bg-emerald-50',
      titleBg: 'bg-emerald-100/70 text-emerald-950 border-emerald-200',
      border: 'border-emerald-200',
    },
    indigo: {
      headBg: 'bg-indigo-50',
      titleBg: 'bg-indigo-100/70 text-indigo-950 border-indigo-200',
      border: 'border-indigo-200',
    },
    rose: {
      headBg: 'bg-rose-50',
      titleBg: 'bg-rose-100/70 text-rose-950 border-rose-200',
      border: 'border-rose-200',
    },
    sky: {
      headBg: 'bg-sky-50',
      titleBg: 'bg-sky-100/70 text-sky-950 border-sky-200',
      border: 'border-sky-200',
    },
  }[accent];

  return (
    <div className={`overflow-x-auto bg-white rounded-xl border ${palette.border} shadow-2xs`}>
      {tbl.table_title && (
        <div className={`px-3 py-1.5 text-xs font-black border-b ${palette.titleBg}`}>
          {tbl.table_title}
        </div>
      )}
      <table className="w-full text-xs text-right border-collapse">
        <thead>
          <tr className={palette.headBg}>
            {tbl.headers.map((h, hi) => (
              <th key={hi} className={`border ${palette.border} p-2 font-extrabold text-slate-900`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tbl.rows.map((row, ri) => (
            <tr key={ri} className="hover:bg-slate-50/70">
              {row.map((cell, ci) => (
                <td key={ci} className={`border ${palette.border} p-2 align-top text-slate-800 whitespace-pre-wrap`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export const SourceMemo3AMViewer: React.FC<Props> = ({
  lessons,
  onOpenMemoUnit,
  onRecallToLogbook,
}) => {
  const [activeTab, setActiveTab] = useState<ArchiveTab>('memos');
  const [query, setQuery] = useState('');
  const [selectedMaqtaFilter, setSelectedMaqtaFilter] = useState<string>('all');
  const [mediaTypeFilter, setMediaTypeFilter] = useState<'الكل' | ArchiveMediaType>('الكل');
  const [tableSectionFilter, setTableSectionFilter] = useState<
    'all' | ArchivedTableRecord['section']
  >('all');
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [openAll, setOpenAll] = useState(false);
  const [previewLightbox, setPreviewLightbox] = useState<{
    title: string;
    subtitle?: string;
    svg?: string;
    imageUrl?: string;
    sourcePage?: number;
  } | null>(null);
  const [recalledBundle, setRecalledBundle] = useState<ActivityRecallBundle | null>(null);

  // نعتمد قاعدة الأرشيف الكاملة المطابقة لملف الـ101 صفحة (32 مذكرة) مع الإبقاء على تحديثات المستخدم إن وجدت
  const baseLessons = useMemo(() => {
    const threeAm = lessons.filter((l) => l.level === '3am');
    if (threeAm.length === 32) {
      const archiveByMemo = new Map(ARCHIVE_3AM_DB.lessons.map((l) => [l.memoNumber, l]));
      return threeAm.map((l, idx) => {
        const memoNum = String(l.memoNumber || idx + 1).padStart(2, '0');
        const archived = archiveByMemo.get(memoNum);
        return {
          ...l,
          memoNumber: memoNum,
          sourceLearningUnitId: l.sourceLearningUnitId || archived?.sourceLearningUnitId || `lu_3am_memo_${memoNum}`,
          sourcePage: l.sourcePage ?? archived?.sourcePage,
          sourcePageEnd: l.sourcePageEnd ?? archived?.sourcePageEnd,
          anshita: l.anshita.map((act, aIdx) => ({
            ...act,
            sourceActivityId:
              act.sourceActivityId ||
              archived?.anshita[aIdx]?.sourceActivityId ||
              `3am:${memoNum}:activity-${aIdx + 1}`,
          })),
        };
      });
    }
    return ARCHIVE_3AM_DB.lessons;
  }, [lessons]);

  const maqtaOptions = useMemo(
    () => Array.from(new Set(baseLessons.map((l) => l.maqta))),
    [baseLessons]
  );

  // نتائج البحث الذكي المجمّعة (مع التطبيع العربي)
  const searchResults = useMemo(() => search3AMArchive(query), [query]);

  const filteredLessons = useMemo(() => {
    const matchedIds = new Set(searchResults.lessons.map((l) => l.sourceLearningUnitId));
    return baseLessons.filter((l) => {
      if (!matchedIds.has(l.sourceLearningUnitId)) return false;
      if (selectedMaqtaFilter !== 'all' && l.maqta !== selectedMaqtaFilter) return false;
      return true;
    });
  }, [baseLessons, searchResults.lessons, selectedMaqtaFilter]);

  const filteredActivities = useMemo(() => {
    return searchResults.activities.filter(
      (a) => selectedMaqtaFilter === 'all' || a.maqtaTitle === selectedMaqtaFilter
    );
  }, [searchResults.activities, selectedMaqtaFilter]);

  const filteredExperiments = useMemo(() => {
    return searchResults.experiments.filter(
      (e) => selectedMaqtaFilter === 'all' || e.trace.maqtaTitle === selectedMaqtaFilter
    );
  }, [searchResults.experiments, selectedMaqtaFilter]);

  const filteredMedia = useMemo(() => {
    return searchResults.media.filter(
      (m) => mediaTypeFilter === 'الكل' || m.mediaType === mediaTypeFilter
    );
  }, [searchResults.media, mediaTypeFilter]);

  const filteredTables = useMemo(() => {
    return searchResults.tables.filter(
      (t) => tableSectionFilter === 'all' || t.section === tableSectionFilter
    );
  }, [searchResults.tables, tableSectionFilter]);

  const filteredEvaluations = useMemo(() => {
    return searchResults.evaluations.filter(
      (ev) => selectedMaqtaFilter === 'all' || ev.trace.maqtaTitle === selectedMaqtaFilter
    );
  }, [searchResults.evaluations, selectedMaqtaFilter]);

  const filteredWorksheets = useMemo(() => searchResults.worksheets, [searchResults.worksheets]);

  const filteredPages = useMemo(() => {
    const norm = normalizeArabicSearchText(query);
    if (!norm) return ARCHIVE_3AM_PAGES;
    const tokens = norm.split(' ').filter(Boolean);
    return ARCHIVE_3AM_PAGES.filter((p) => {
      const hay = normalizeArabicSearchText(
        `ص ${p.pageNumber} ${p.pageNumber} ${p.title} ${p.category} ${p.summary} ${p.memoNumber ? `مذكرة ${p.memoNumber}` : ''}`
      );
      return tokens.every((tok) => hay.includes(tok));
    });
  }, [query]);

  const toggleOpen = (id: string) => {
    if (openAll) {
      setOpenAll(false);
      const next = new Set(
        filteredLessons.map((r, i) => r.sourceLearningUnitId || `3am-${i}`)
      );
      next.delete(id);
      setOpenIds(next);
      return;
    }
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExpandAll = () => {
    setOpenAll(true);
    setOpenIds(
      new Set(filteredLessons.map((r, i) => r.sourceLearningUnitId || `3am-${i}`))
    );
  };

  const handleCollapseAll = () => {
    setOpenAll(false);
    setOpenIds(new Set());
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(ARCHIVE_3AM_DB, null, 2);
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'archive_3am_complete_database.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportHtml = () => {
    const nl2br = (val?: string) => escapeHtml(val || '').replace(/\n/g, '<br/>');
    const htmlContent = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <title>مذكرات السنة الثالثة متوسط كاملة — الأرشيف العلمي الرقمي</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; line-height: 1.7; padding: 24px; color: #0f172a; background: #fff; }
    h1, h2, h3, h4 { color: #92400e; margin-top: 1.2em; }
    .memo-card { border: 1px solid #cbd5e1; border-radius: 10px; padding: 20px; margin-bottom: 24px; page-break-inside: avoid; }
    .badge { display: inline-block; padding: 3px 8px; border-radius: 4px; font-size: 12px; font-weight: bold; background: #fef3c7; color: #78350f; margin-left: 6px; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 13px; }
    th, td { border: 1px solid #94a3b8; padding: 8px; text-align: right; }
    th { background: #fffbeb; }
    .activity-box { background: #f8fafc; border-right: 4px solid #d97706; padding: 12px; margin: 10px 0; border-radius: 4px; }
  </style>
</head>
<body>
  <h1>${escapeHtml(ARCHIVE_3AM_SOURCE_META.sourceTitle)}</h1>
  <p>المذكرات: ${filteredLessons.length} | الأنشطة: ${ARCHIVE_3AM_DB.activities.length} | التجارب: ${ARCHIVE_3AM_EXPERIMENTS.length} | الوسائط الأصلية: ${ARCHIVE_3AM_MEDIA.length} | الصفحات: ${ARCHIVE_3AM_PAGES.length}</p>
  <hr/>
  ${filteredLessons
    .map(
      (l) => `
    <div class="memo-card">
      <div style="margin-bottom: 8px;">
        <span class="badge">${escapeHtml(l.midan)}</span>
        <span class="badge">${escapeHtml(l.maqta)}</span>
        <span class="badge">مذكرة ${escapeHtml(l.memoNumber || '')} (ص ${escapeHtml(String(l.sourcePage || ''))}${l.sourcePageEnd && l.sourcePageEnd !== l.sourcePage ? `–${escapeHtml(String(l.sourcePageEnd))}` : ''})</span>
      </div>
      <h2>${escapeHtml(l.mawrid)}</h2>
      <h3>${escapeHtml(l.ta3alom)}</h3>
      <p><b>مركبة الكفاءة:</b> ${escapeHtml(l.markaba || '—')}</p>
      <p><b>المورد المعرفي:</b> ${escapeHtml(l.marifa || '—')}</p>
      <p><b>المورد المنهجي:</b> ${escapeHtml(l.manhaji || '—')}</p>
      <p><b>المصطلحات:</b> ${escapeHtml(l.mostalahat || '—')}</p>
      <p><b>الوسائل:</b> ${escapeHtml(l.wasail || '—')}</p>
      <p><b>وضعية تعلم المورد:</b> ${escapeHtml(l.wadiya || '—')}</p>
      <p><b>المشكلة:</b> ${escapeHtml(l.moshkila || '—')}</p>
      ${l.faradiyat ? `<p><b>الفرضيات:</b> ${escapeHtml(l.faradiyat)}</p>` : ''}
      ${l.anshita
        .map(
          (a) => `
        <div class="activity-box">
          <h4>${escapeHtml(a.title)}</h4>
          <p><b>التعليمات:</b><br/>${nl2br(a.asila)}</p>
          <p><b>الإجابات والاستنتاجات:</b><br/>${nl2br(a.ajwiba)}</p>
          ${(a.tables || [])
            .map(
              (t) => `<table>${t.table_title ? `<caption><b>${escapeHtml(t.table_title)}</b></caption>` : ''}<thead><tr>${t.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
            )
            .join('')}
        </div>
      `
        )
        .join('')}
      <p><b>إرساء المورد:</b><br/>${nl2br(l.irsae || '—')}</p>
      ${l.taqwim ? `<p><b>تقويم المورد:</b><br/>${nl2br(l.taqwim)}</p>` : ''}
    </div>
  `
    )
    .join('')}
</body>
</html>`;

    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'أرشيف_مذكرات_السنة_الثالثة_متوسط_الكامل.html';
    link.click();
    URL.revokeObjectURL(url);
  };

  const tabItems: { id: ArchiveTab; label: string; count: number; icon: React.ReactNode }[] = [
    { id: 'memos', label: 'المذكرات الكاملة', count: filteredLessons.length, icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'activities', label: 'بنك الأنشطة', count: filteredActivities.length, icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'experiments', label: 'التجارب العلمية', count: filteredExperiments.length, icon: <FlaskConical className="w-3.5 h-3.5" /> },
    { id: 'media', label: 'مكتبة الوسائط الأصلية', count: filteredMedia.length, icon: <ImageIcon className="w-3.5 h-3.5" /> },
    { id: 'tables', label: 'الجداول الرقمية', count: filteredTables.length, icon: <Table2 className="w-3.5 h-3.5" /> },
    { id: 'evaluations', label: 'التقويمات والحلول', count: filteredEvaluations.length, icon: <HelpCircle className="w-3.5 h-3.5" /> },
    { id: 'worksheets', label: 'أوراق العمل والمختبر', count: filteredWorksheets.length, icon: <ClipboardList className="w-3.5 h-3.5" /> },
    { id: 'pages', label: 'فهرس 101 صفحة + PDF', count: filteredPages.length, icon: <BookOpen className="w-3.5 h-3.5" /> },
  ];

  return (
    <section dir="rtl" className="w-full min-h-full bg-slate-50 p-3 md:p-6 overflow-y-auto print:bg-white print:p-0">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* رأس الأرشيف والإحصائيات */}
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm p-4 md:p-5 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-amber-600 text-white shadow-md shadow-amber-200">
                <Mountain className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg md:text-2xl font-black text-slate-900">
                    أرشيف السنة الثالثة متوسط الكامل (3AM — 101 صفحة)
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-amber-100 text-amber-900 border border-amber-200">
                    مرقمن ومفهرس 100%
                  </span>
                </div>
                <p className="text-xs md:text-sm text-slate-600 mt-1">
                  المصدر: <span className="font-bold text-slate-800">{ARCHIVE_3AM_SOURCE_META.sourceFile}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-xs font-black">
              <span className="px-2.5 py-1.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-200">
                {ARCHIVE_3AM_DB.lessons.length} مذكرة
              </span>
              <span className="px-2.5 py-1.5 rounded-xl bg-sky-50 text-sky-900 border border-sky-200">
                {ARCHIVE_3AM_DB.activities.length} نشاط
              </span>
              <span className="px-2.5 py-1.5 rounded-xl bg-violet-50 text-violet-900 border border-violet-200">
                {ARCHIVE_3AM_EXPERIMENTS.length} تجربة
              </span>
              <span className="px-2.5 py-1.5 rounded-xl bg-cyan-50 text-cyan-900 border border-cyan-200">
                {ARCHIVE_3AM_MEDIA.length} وسائط أصلية
              </span>
              <span className="px-2.5 py-1.5 rounded-xl bg-emerald-50 text-emerald-900 border border-emerald-200">
                {ARCHIVE_3AM_TABLES.length} جدول رقمي
              </span>
            </div>
          </div>

          {/* شريط البحث الذكي وتصفية المقطع */}
          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <div className="relative md:col-span-2">
              <Search className="absolute right-3.5 top-3 w-4 h-4 text-amber-600" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="بحث عربي ذكي: الزلازل، البؤرة، السيسموغراف، الظهرات، الغوص، الصخور، البترول، برلز، ص 33..."
                className="w-full pr-10 pl-20 py-2.5 rounded-xl border-2 border-amber-200 bg-amber-50/30 text-sm outline-none focus:ring-2 focus:ring-amber-400 focus:bg-white transition text-slate-800 placeholder:text-slate-400 font-medium"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute left-2.5 top-2 text-xs bg-slate-200 hover:bg-slate-300 text-slate-700 px-2.5 py-1 rounded-lg font-bold cursor-pointer"
                >
                  مسح
                </button>
              )}
            </div>

            <select
              value={selectedMaqtaFilter}
              onChange={(e) => setSelectedMaqtaFilter(e.target.value)}
              aria-label="تصفية حسب المقطع التعلمي"
              className="w-full px-3 py-2.5 rounded-xl border-2 border-slate-200 bg-white text-xs md:text-sm font-bold text-slate-800 outline-none focus:border-amber-400"
            >
              <option value="all">كل المقاطع التعلمية ({maqtaOptions.length} مقاطع / 32 مذكرة)</option>
              {maqtaOptions.map((m, idx) => (
                <option key={m} value={m}>
                  {idx + 1}. {m}
                </option>
              ))}
            </select>
          </div>

          {/* التبويبات الثمانية للأرشيف */}
          <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
            {tabItems.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                    active
                      ? 'bg-amber-700 text-white shadow-sm'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* أزرار التصدير والطباعة والملف الأصلي */}
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {activeTab === 'memos' && (
                <>
                  <button
                    type="button"
                    onClick={handleExpandAll}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black shadow-xs transition cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>توسيع كل المذكرات</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCollapseAll}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>طي الكل</span>
                  </button>
                </>
              )}
              <a
                href={ARCHIVE_3AM_SOURCE_PDF_URL}
                download="مذكرات_السنة_الثالثة_متوسط_كاملة.pdf"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تحميل PDF الأصلي</span>
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-xs transition cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة</span>
              </button>
              <a
                href={ARCHIVE_3AM_SOURCE_PDF_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black shadow-xs transition"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>ملف المذكرات الأصلي (101 ص PDF)</span>
              </a>
              <button
                type="button"
                onClick={handleExportHtml}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black shadow-xs transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تصدير HTML</span>
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-black shadow-xs transition cursor-pointer"
              >
                <FileJson className="w-3.5 h-3.5" />
                <span>تصدير JSON</span>
              </button>
            </div>
          </div>
        </div>

        {/* 1. تبويب المذكرات الكاملة (32) */}
        {activeTab === 'memos' && (
          <div className="space-y-4">
            {filteredLessons.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500">
                لا توجد مذكرات مطابقة لعبارة البحث: <strong className="text-slate-900">"{query}"</strong>
              </div>
            ) : (
              filteredLessons.map((lesson, index) => {
                const id = lesson.sourceLearningUnitId || `3am-${index}`;
                const isOpen = openAll || openIds.has(id);
                const lessonMedia = getMediaFor3AMLesson(id);
                const tableCount =
                  (lesson.wadiyaTables?.length || 0) +
                  (lesson.irsaeTables?.length || 0) +
                  (lesson.taqwimTables?.length || 0) +
                  lesson.anshita.reduce((acc, a) => acc + (a.tables?.length || 0), 0);

                return (
                  <article
                    key={id}
                    className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs hover:shadow-sm transition print:border-slate-300 print:break-inside-avoid print:mb-6"
                  >
                    <div
                      onClick={() => toggleOpen(id)}
                      className="w-full text-right p-4 cursor-pointer hover:bg-slate-50/80 transition flex flex-wrap items-start justify-between gap-3 select-none"
                    >
                      <div className="flex items-start gap-3 flex-1 min-w-[260px]">
                        <div className="mt-1 p-1 rounded-lg bg-slate-100 text-slate-600 print:hidden">
                          {isOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                        </div>
                        <div className="flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 mb-2">
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-amber-100 text-amber-900">
                              مذكرة #{lesson.memoNumber || String(index + 1).padStart(2, '0')}
                            </span>
                            {lesson.sourcePage && (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                                ص {lesson.sourcePage}
                                {lesson.sourcePageEnd && lesson.sourcePageEnd !== lesson.sourcePage
                                  ? `–${lesson.sourcePageEnd}`
                                  : ''}
                              </span>
                            )}
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-800">
                              {lesson.midan}
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-orange-50 text-orange-900">
                              {lesson.maqta}
                            </span>
                            {tableCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 text-purple-800 inline-flex items-center gap-1">
                                <Table2 className="w-3.5 h-3.5" /> {tableCount} جدول
                              </span>
                            )}
                            {lessonMedia.length > 0 && (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-cyan-50 text-cyan-800 inline-flex items-center gap-1">
                                <ImageIcon className="w-3.5 h-3.5" /> {lessonMedia.length} صورة أصلية
                              </span>
                            )}
                          </div>
                          <h2 className="text-base md:text-lg font-black text-slate-900">{lesson.mawrid}</h2>
                          <p className="text-sm font-bold text-amber-700 mt-0.5">{lesson.ta3alom}</p>
                        </div>
                      </div>

                      {onOpenMemoUnit && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenMemoUnit(lesson);
                          }}
                          className="print:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-black shadow-2xs transition cursor-pointer shrink-0"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                          <span>فتح في محرر المذكرات</span>
                        </button>
                      )}
                    </div>

                    <div
                      className={`${
                        isOpen ? 'block' : 'hidden print:block'
                      } border-t border-slate-100 bg-slate-50/40 p-4 md:p-6 space-y-5 text-sm leading-relaxed`}
                    >
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-white p-4 rounded-xl border border-slate-200">
                        <div>
                          <span className="font-bold text-slate-500 text-xs block">مركبة الكفاءة:</span>
                          <p className="font-semibold text-slate-800 text-xs md:text-sm mt-0.5">{lesson.markaba || '—'}</p>
                        </div>
                        <div>
                          <span className="font-bold text-slate-500 text-xs block">المورد المعرفي:</span>
                          <p className="font-semibold text-slate-800 text-xs md:text-sm mt-0.5">{lesson.marifa || '—'}</p>
                        </div>
                        <div>
                          <span className="font-bold text-slate-500 text-xs block">المورد المنهجي:</span>
                          <p className="font-semibold text-slate-800 text-xs md:text-sm mt-0.5">{lesson.manhaji || '—'}</p>
                        </div>
                        {lesson.ma3ayirTaqwim && (
                          <div>
                            <span className="font-bold text-slate-500 text-xs block">المورد القيمي / معايير التقويم:</span>
                            <p className="font-semibold text-slate-800 text-xs md:text-sm mt-0.5">{lesson.ma3ayirTaqwim}</p>
                          </div>
                        )}
                        <div>
                          <span className="font-bold text-slate-500 text-xs block">المصطلحات:</span>
                          <p className="font-semibold text-slate-800 text-xs md:text-sm mt-0.5">{lesson.mostalahat || '—'}</p>
                        </div>
                        <div>
                          <span className="font-bold text-slate-500 text-xs block">الوسائل:</span>
                          <p className="font-semibold text-slate-800 text-xs md:text-sm mt-0.5">{lesson.wasail || '—'}</p>
                        </div>
                      </div>

                      <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 space-y-2">
                        <div className="flex items-center gap-1.5 font-black text-amber-900 text-sm">
                          <Lightbulb className="w-4 h-4 text-amber-600" />
                          <span>وضعية تعلم المورد والمشكلة والفرضيات</span>
                        </div>
                        {lesson.wadiya && (
                          <p className="text-xs md:text-sm text-slate-800">
                            <strong className="text-amber-950">الوضعية: </strong>
                            {lesson.wadiya}
                          </p>
                        )}
                        {lesson.moshkila && (
                          <p className="text-xs md:text-sm font-bold text-amber-900">
                            <strong>المشكلة: </strong>
                            {lesson.moshkila}
                          </p>
                        )}
                        {lesson.faradiyat && (
                          <p className="text-xs md:text-sm text-slate-700 whitespace-pre-wrap">
                            <strong className="text-amber-950">الفرضيات: </strong>
                            {lesson.faradiyat}
                          </p>
                        )}
                        {(lesson.wadiyaTables || []).map((t, idx) => (
                          <RenderHtmlTable key={idx} tbl={t} accent="amber" />
                        ))}
                      </div>

                      <div className="space-y-3">
                        <div className="flex items-center gap-1.5 font-black text-slate-900 text-sm">
                          <Layers className="w-4 h-4 text-amber-600" />
                          <span>مرحلة البحث والتقصي — الأنشطة ({lesson.anshita.length})</span>
                        </div>

                        {lesson.anshita.map((act, actIdx) => (
                          <div
                            key={act.sourceActivityId || actIdx}
                            className="bg-white rounded-xl border border-slate-200 p-4 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                              <h3 className="font-black text-sm md:text-base text-amber-800">{act.title}</h3>
                              <div className="flex items-center gap-2">
                                {act.zaman && (
                                  <span className="text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded-lg font-bold">
                                    {act.zaman}
                                  </span>
                                )}
                                {act.sourceActivityId && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const bundle = recall3AMActivityBundle(act.sourceActivityId!);
                                      if (bundle) setRecalledBundle(bundle);
                                    }}
                                    className="print:hidden text-[11px] bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 px-2.5 py-0.5 rounded-lg font-bold cursor-pointer"
                                  >
                                    استدعاء حزمة النشاط
                                  </button>
                                )}
                              </div>
                            </div>

                            {act.asila && (
                              <div className="bg-blue-50/60 p-3 rounded-lg border-r-4 border-blue-500">
                                <span className="font-black text-blue-900 text-xs block mb-1">عمل الأستاذ (التعليمات):</span>
                                <p className="whitespace-pre-wrap text-xs md:text-sm text-slate-800 leading-relaxed font-medium">
                                  {act.asila}
                                </p>
                              </div>
                            )}

                            {act.ajwiba && (
                              <div className="bg-emerald-50/60 p-3 rounded-lg border-r-4 border-emerald-500">
                                <span className="font-black text-emerald-900 text-xs block mb-1">عمل المتعلم (الإجابات والاستنتاجات):</span>
                                <p className="whitespace-pre-wrap text-xs md:text-sm text-slate-800 leading-relaxed font-medium">
                                  {act.ajwiba}
                                </p>
                              </div>
                            )}

                            {(act.tables || []).map((tbl, tblIdx) => (
                              <RenderHtmlTable key={tblIdx} tbl={tbl} accent="amber" />
                            ))}

                            {(act.diagrams || []).length > 0 && (
                              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                                {(act.diagrams || []).map((diag: any, diagIdx: number) => {
                                  const dTitle = diag.title || diag.diagram_title || 'سند علمي';
                                  const dSvg = diag.svg || diag.diagram_svg;
                                  const dImg = diag.imageUrl;
                                  const dDesc = diag.description || diag.diagram_description;
                                  if (dImg) {
                                    return (
                                      <div
                                        key={diagIdx}
                                        className="group border border-amber-200 rounded-xl p-2 bg-amber-50/40 hover:bg-white hover:border-amber-400 transition flex flex-col gap-1.5"
                                      >
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setPreviewLightbox({
                                              title: dTitle,
                                              subtitle: dDesc || (diag.sourcePage ? `الصفحة ${diag.sourcePage}` : undefined),
                                              imageUrl: dImg,
                                              sourcePage: diag.sourcePage,
                                            })
                                          }
                                          className="cursor-pointer flex flex-col gap-1.5 text-right w-full"
                                        >
                                          <img
                                            src={dImg}
                                            alt={dTitle}
                                            className="w-full h-24 object-contain rounded-lg bg-white border border-amber-100"
                                            loading="lazy"
                                          />
                                          <span className="text-[11px] font-bold text-slate-800 line-clamp-2 group-hover:text-amber-700">
                                            {dTitle}
                                          </span>
                                        </button>
                                        <div className="mt-auto flex items-center justify-between gap-1 pt-1 border-t border-amber-200/70">
                                          <span className="text-[10px] text-slate-500 font-semibold">
                                            {diag.sourcePage ? `ص ${diag.sourcePage}` : ''}
                                          </span>
                                          <a
                                            href={dImg}
                                            download={getArchiveImageFileName(dTitle, dImg, diag.sourcePage)}
                                            onClick={handleArchiveImageDownload}
                                            title={`تحميل ${dTitle}`}
                                            aria-label={`تحميل ${dTitle}`}
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 hover:bg-amber-700 text-amber-900 hover:text-white border border-amber-200 text-[10px] font-black transition"
                                          >
                                            <Download className="w-3 h-3" />
                                            <span>تحميل</span>
                                          </a>
                                        </div>
                                      </div>
                                    );
                                  }
                                  return (
                                    <div
                                      key={diagIdx}
                                      className="col-span-full bg-sky-50 border border-sky-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2"
                                    >
                                      <div className="flex items-center gap-2">
                                        <ImageIcon className="w-4 h-4 text-sky-600" />
                                        <span className="text-xs font-bold text-sky-900">{dTitle}</span>
                                      </div>
                                      {dSvg && (
                                        <button
                                          type="button"
                                          onClick={() => setPreviewLightbox({ title: dTitle, svg: dSvg })}
                                          className="text-xs px-2.5 py-1 rounded-lg bg-sky-600 text-white font-bold hover:bg-sky-700 transition cursor-pointer"
                                        >
                                          معاينة الرسم التخطيطي
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {(act.experiments || []).length > 0 && (
                              <div className="space-y-2 pt-1">
                                {(act.experiments || []).map((exp, expIdx) => (
                                  <div
                                    key={exp.id || expIdx}
                                    className="bg-indigo-50/50 border border-indigo-200 rounded-xl p-3 space-y-1.5 text-xs"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200/80 pb-1.5">
                                      <div className="flex items-center gap-1.5 font-black text-indigo-900">
                                        <FlaskConical className="w-4 h-4 text-indigo-600" />
                                        <span>تجربة: {exp.title}</span>
                                      </div>
                                      {exp.sourcePage && (
                                        <span className="text-[10px] font-bold bg-white text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-md">
                                          ص {exp.sourcePage}
                                        </span>
                                      )}
                                    </div>
                                    {exp.goal && (
                                      <p className="text-slate-700">
                                        <strong className="text-indigo-900">الهدف: </strong>
                                        {exp.goal}
                                      </p>
                                    )}
                                    {exp.tools && exp.tools.length > 0 && (
                                      <p className="text-slate-700">
                                        <strong className="text-indigo-900">الأدوات: </strong>
                                        {exp.tools.join('، ')}
                                      </p>
                                    )}
                                    {exp.materials && exp.materials.length > 0 && (
                                      <p className="text-slate-700">
                                        <strong className="text-indigo-900">المواد: </strong>
                                        {exp.materials.join('، ')}
                                      </p>
                                    )}
                                    {exp.steps && exp.steps.length > 0 && (
                                      <div>
                                        <strong className="text-indigo-900">الخطوات:</strong>
                                        <ol className="list-decimal list-inside pr-2 mt-0.5 space-y-0.5 text-slate-700">
                                          {exp.steps.map((st, si) => (
                                            <li key={si}>{st}</li>
                                          ))}
                                        </ol>
                                      </div>
                                    )}
                                    {exp.observation && (
                                      <p className="text-slate-700">
                                        <strong className="text-indigo-900">الملاحظة: </strong>
                                        {exp.observation}
                                      </p>
                                    )}
                                    {exp.conclusion && (
                                      <p className="text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 font-semibold">
                                        <strong>الاستنتاج: </strong>
                                        {exp.conclusion}
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      {lesson.irsae && (
                        <div className="bg-amber-50/70 border border-amber-300 rounded-xl p-4 space-y-2">
                          <div className="flex items-center gap-1.5 font-black text-amber-900 text-sm">
                            <CheckCircle2 className="w-4 h-4 text-amber-600" />
                            <span>إرساء المورد</span>
                          </div>
                          <p className="whitespace-pre-wrap text-xs md:text-sm text-slate-800 leading-relaxed font-semibold">
                            {lesson.irsae}
                          </p>
                          {(lesson.irsaeTables || []).map((t, idx) => (
                            <RenderHtmlTable key={idx} tbl={t} accent="amber" />
                          ))}
                        </div>
                      )}

                      {(lesson.taqwim || (lesson.taqwimTables && lesson.taqwimTables.length > 0) || (lesson.taqwimDiagrams && lesson.taqwimDiagrams.length > 0)) && (
                        <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-4 space-y-2">
                          <div className="flex items-center gap-1.5 font-black text-rose-900 text-sm">
                            <HelpCircle className="w-4 h-4 text-rose-600" />
                            <span>تقويم المورد</span>
                          </div>
                          {lesson.taqwim && (
                            <p className="whitespace-pre-wrap text-xs md:text-sm text-slate-800 leading-relaxed font-medium">
                              {lesson.taqwim}
                            </p>
                          )}
                          {(lesson.taqwimTables || []).map((t, idx) => (
                            <RenderHtmlTable key={idx} tbl={t} accent="rose" />
                          ))}
                          {(lesson.taqwimDiagrams || []).length > 0 && (
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 pt-1">
                              {(lesson.taqwimDiagrams || []).map((diag: any, di: number) => {
                                const dTitle = diag.title || diag.diagram_title || 'سند تقويمي';
                                const dSvg = diag.svg || diag.diagram_svg;
                                if (diag.imageUrl) {
                                  return (
                                    <div
                                      key={di}
                                      className="group border border-rose-200 rounded-xl p-2 bg-white hover:border-rose-400 transition flex flex-col gap-1.5"
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPreviewLightbox({
                                            title: dTitle,
                                            subtitle: diag.description || (diag.sourcePage ? `الصفحة ${diag.sourcePage}` : undefined),
                                            imageUrl: diag.imageUrl,
                                            sourcePage: diag.sourcePage,
                                          })
                                        }
                                        className="cursor-pointer flex flex-col gap-1.5 text-right w-full"
                                      >
                                        <img
                                          src={diag.imageUrl}
                                          alt={dTitle}
                                          className="w-full h-24 object-contain rounded-lg bg-rose-50/30 border border-rose-100"
                                          loading="lazy"
                                        />
                                        <span className="text-[11px] font-bold text-slate-800 line-clamp-2 group-hover:text-rose-700">
                                          {dTitle}
                                        </span>
                                      </button>
                                      <div className="mt-auto flex items-center justify-between gap-1 pt-1 border-t border-rose-100">
                                        <span className="text-[10px] text-slate-500 font-semibold">
                                          {diag.sourcePage ? `ص ${diag.sourcePage}` : ''}
                                        </span>
                                        <a
                                          href={diag.imageUrl}
                                          download={getArchiveImageFileName(dTitle, diag.imageUrl, diag.sourcePage)}
                                          onClick={handleArchiveImageDownload}
                                          title={`تحميل ${dTitle}`}
                                          aria-label={`تحميل ${dTitle}`}
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-100 hover:bg-rose-700 text-rose-900 hover:text-white border border-rose-200 text-[10px] font-black transition"
                                        >
                                          <Download className="w-3 h-3" />
                                          <span>تحميل</span>
                                        </a>
                                      </div>
                                    </div>
                                  );
                                }
                                if (dSvg) {
                                  return (
                                    <div
                                      key={di}
                                      className="col-span-full border border-amber-200 rounded-xl p-3 bg-white space-y-2"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 text-xs font-black text-amber-900">
                                          <ImageIcon className="w-4 h-4 text-amber-600" />
                                          <span>{dTitle}</span>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setPreviewLightbox({
                                              title: dTitle,
                                              subtitle: diag.description || (diag.sourcePage ? `الصفحة ${diag.sourcePage}` : undefined),
                                              svg: dSvg,
                                              sourcePage: diag.sourcePage,
                                            })
                                          }
                                          className="text-[11px] px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-700 transition cursor-pointer"
                                        >
                                          تكبير المخطط
                                        </button>
                                      </div>
                                      <div
                                        className="w-full flex justify-center overflow-x-auto"
                                        dangerouslySetInnerHTML={{ __html: sanitizeSvg(dSvg) }}
                                      />
                                      {diag.description && (
                                        <p className="text-[11px] text-slate-600 text-center font-medium">
                                          {diag.description}
                                        </p>
                                      )}
                                    </div>
                                  );
                                }
                                return null;
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {lessonMedia.length > 0 && (
                        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                          <div className="flex items-center gap-2 font-black text-slate-800 text-xs md:text-sm">
                            <ImageIcon className="w-4 h-4 text-amber-600" />
                            <span>الصور والوثائق الأصلية المستخرجة من هذه المذكرة ({lessonMedia.length})</span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                            {lessonMedia.map((med) => (
                              <div
                                key={med.id}
                                className="group text-right border border-slate-200 rounded-xl p-2 bg-slate-50 hover:bg-white hover:border-amber-400 transition flex flex-col gap-1.5"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewLightbox({
                                      title: med.title,
                                      subtitle: `${med.mediaType} · الصفحة ${med.sourcePage} — ${med.description}`,
                                      imageUrl: med.imageUrl,
                                      sourcePage: med.sourcePage,
                                    })
                                  }
                                  className="cursor-pointer flex flex-col gap-1.5 text-right w-full"
                                >
                                  <img
                                    src={med.imageUrl}
                                    alt={med.title}
                                    className="w-full h-28 object-contain rounded-lg bg-white border border-slate-100"
                                    loading="lazy"
                                  />
                                  <span className="text-[11px] font-bold text-slate-800 line-clamp-2 group-hover:text-amber-700">
                                    {med.title}
                                  </span>
                                </button>
                                <div className="mt-auto flex items-center justify-between gap-1 pt-1 border-t border-slate-200/70">
                                  <span className="text-[10px] text-slate-500 font-semibold">ص {med.sourcePage}</span>
                                  <a
                                    href={med.imageUrl}
                                    download={getArchiveImageFileName(med.title, med.imageUrl, med.sourcePage)}
                                    onClick={handleArchiveImageDownload}
                                    title={`تحميل ${med.title}`}
                                    aria-label={`تحميل ${med.title}`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 hover:bg-amber-700 text-amber-900 hover:text-white border border-amber-200 text-[10px] font-black transition"
                                  >
                                    <Download className="w-3 h-3" />
                                    <span>تحميل</span>
                                  </a>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {(lesson.diagrams || []).length > 0 && (
                        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                          <div className="flex items-center gap-2 font-black text-slate-800 text-xs md:text-sm">
                            <Sparkles className="w-4 h-4 text-sky-600" />
                            <span>الرسومات التخطيطية والسندات ({lesson.diagrams!.length})</span>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {lesson.diagrams!.map((d, di) => (
                              <div
                                key={di}
                                className="border border-slate-200 rounded-xl p-3 bg-slate-50/60 flex flex-col justify-between gap-2"
                              >
                                <div className="font-bold text-xs text-slate-800">{d.title}</div>
                                <div className="flex flex-wrap gap-2">
                                  {d.svg && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPreviewLightbox({
                                          title: d.title || 'رسم تخطيطي',
                                          subtitle: d.description,
                                          svg: d.svg,
                                          imageUrl: d.imageUrl,
                                        })
                                      }
                                      className="flex-1 py-1.5 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition cursor-pointer"
                                    >
                                      معاينة الرسم والصورة
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}

        {/* 2. تبويب بنك الأنشطة المترابط */}
        {activeTab === 'activities' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredActivities.map((act) => (
              <div key={act.id} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-black bg-amber-100 text-amber-900">
                      مذكرة {act.memoNumber} · {act.activityNumber}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700">
                      ص {act.sourcePage}
                    </span>
                  </div>
                  <span className="text-[11px] font-bold text-sky-700">{act.duration}</span>
                </div>

                <div>
                  <div className="text-[11px] font-bold text-slate-500">
                    {act.maqtaTitle} ← {act.ta3alom}
                  </div>
                  <h3 className="font-black text-sm md:text-base text-slate-900 mt-0.5">{act.title}</h3>
                </div>

                {act.instructions && (
                  <p className="text-xs text-slate-700 bg-blue-50/50 p-2.5 rounded-lg border-r-2 border-blue-400 whitespace-pre-wrap">
                    {act.instructions}
                  </p>
                )}

                {act.answersAndConclusions && (
                  <p className="text-xs text-slate-800 bg-emerald-50/50 p-2.5 rounded-lg border-r-2 border-emerald-400 whitespace-pre-wrap">
                    {act.answersAndConclusions}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-[11px]">
                  <div className="flex flex-wrap gap-1.5 font-bold text-slate-600">
                    {act.experimentIds.length > 0 && (
                      <span className="px-2 py-0.5 rounded bg-violet-50 text-violet-800">
                        {act.experimentIds.length} تجربة
                      </span>
                    )}
                    {act.mediaIds.length > 0 && (
                      <span className="px-2 py-0.5 rounded bg-cyan-50 text-cyan-800">
                        {act.mediaIds.length} صور
                      </span>
                    )}
                    {act.tableIds.length > 0 && (
                      <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800">
                        {act.tableIds.length} جداول
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const b = recall3AMActivityBundle(act.id);
                      if (b) setRecalledBundle(b);
                    }}
                    className="px-3 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-black text-xs cursor-pointer"
                  >
                    استدعاء حزمة النشاط
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 3. تبويب التجارب العلمية المخبرية */}
        {activeTab === 'experiments' && (
          <div className="space-y-4">
            {filteredExperiments.map((exp) => {
              const expPhotos = ARCHIVE_3AM_MEDIA.filter((m) => exp.originalPhotoIds.includes(m.id));
              return (
                <div key={exp.id} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-amber-100 text-amber-900">
                          مذكرة {exp.memoNumber} · ص {exp.trace.sourcePage}
                        </span>
                        <span className="text-xs font-bold text-slate-600">
                          {exp.trace.maqtaTitle} ← {exp.trace.ta3alomTitle}
                        </span>
                      </div>
                      <h3 className="text-base md:text-lg font-black text-slate-900">{exp.title}</h3>
                    </div>
                  </div>

                  <p className="text-xs md:text-sm text-slate-800 bg-amber-50/50 p-3 rounded-xl border border-amber-100">
                    <strong className="text-amber-950">الهدف التجريبي: </strong>
                    {exp.goal}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <strong className="text-slate-900 block mb-1">الأدوات والوسائل:</strong>
                      <p className="text-slate-700">{exp.tools.join('، ')}</p>
                    </div>
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <strong className="text-slate-900 block mb-1">المواد والكواشف:</strong>
                      <p className="text-slate-700">{exp.materials.join('، ')}</p>
                    </div>
                  </div>

                  <div className="bg-blue-50/40 p-3 rounded-xl border border-blue-100 text-xs md:text-sm">
                    <strong className="text-blue-950 block mb-1">خطوات البروتوكول التجريبي:</strong>
                    <ol className="list-decimal list-inside space-y-1 text-slate-800">
                      {exp.steps.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ol>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs md:text-sm">
                    <div className="bg-orange-50/60 p-3 rounded-xl border border-orange-200">
                      <strong className="text-orange-950 block mb-1">الملاحظة:</strong>
                      <p className="text-slate-800">{exp.observation}</p>
                    </div>
                    <div className="bg-emerald-50/70 p-3 rounded-xl border border-emerald-200">
                      <strong className="text-emerald-950 block mb-1">الاستنتاج العلمي:</strong>
                      <p className="text-slate-900 font-semibold">{exp.conclusion}</p>
                    </div>
                  </div>

                  {expPhotos.length > 0 && (
                    <div className="pt-2">
                      <span className="text-xs font-black text-slate-700 block mb-2">صور التجربة الأصلية من الملف:</span>
                      <div className="flex flex-wrap gap-3">
                        {expPhotos.map((med) => (
                          <div
                            key={med.id}
                            className="border border-slate-200 rounded-xl p-1.5 bg-white hover:border-amber-400 transition w-36 text-right flex flex-col gap-1"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewLightbox({
                                  title: med.title,
                                  subtitle: `ص ${med.sourcePage} — ${med.description}`,
                                  imageUrl: med.imageUrl,
                                  sourcePage: med.sourcePage,
                                })
                              }
                              className="cursor-pointer text-right w-full"
                            >
                              <img
                                src={med.imageUrl}
                                alt={med.title}
                                className="w-full h-24 object-contain rounded-lg"
                                loading="lazy"
                              />
                              <span className="block text-[10.5px] font-bold text-slate-700 line-clamp-2 mt-1">
                                {med.title}
                              </span>
                            </button>
                            <a
                              href={med.imageUrl}
                              download={getArchiveImageFileName(med.title, med.imageUrl, med.sourcePage)}
                              onClick={handleArchiveImageDownload}
                              title={`تحميل ${med.title}`}
                              aria-label={`تحميل ${med.title}`}
                              className="mt-auto inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-700 text-amber-900 hover:text-white border border-amber-200 text-[10px] font-black transition"
                            >
                              <Download className="w-3 h-3" />
                              <span>تحميل</span>
                            </a>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* 4. تبويب مكتبة الوسائط الأصلية */}
        {activeTab === 'media' && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap items-center gap-2">
              {(['الكل', 'صورة', 'تجربة', 'مخطط', 'رسم', 'وثيقة', 'أداة مخبر'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setMediaTypeFilter(t)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                    mediaTypeFilter === t
                      ? 'bg-amber-700 text-white'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredMedia.map((med) => (
                <div
                  key={med.id}
                  onClick={() =>
                    setPreviewLightbox({
                      title: med.title,
                      subtitle: `${med.mediaType} · الصفحة ${med.sourcePage}${med.memoNumber ? ` · مذكرة ${med.memoNumber}` : ''} — ${med.description}`,
                      imageUrl: med.imageUrl,
                      sourcePage: med.sourcePage,
                    })
                  }
                  className="bg-white border border-slate-200 rounded-2xl p-3 shadow-2xs hover:shadow-md hover:border-amber-400 transition cursor-pointer flex flex-col gap-2"
                >
                  <div className="h-40 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-center p-2">
                    <img
                      src={med.imageUrl}
                      alt={med.title}
                      className="max-h-full max-w-full object-contain rounded"
                      loading="lazy"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[10.5px] font-black">
                    <span className="px-2 py-0.5 rounded bg-cyan-50 text-cyan-900">{med.mediaType}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      ص {med.sourcePage}
                      {med.memoNumber ? ` · م${med.memoNumber}` : ''}
                    </span>
                  </div>
                  <h3 className="text-xs font-black text-slate-900 line-clamp-2">{med.title}</h3>
                  <p className="text-[11px] text-slate-600 line-clamp-2">{med.description}</p>
                  <a
                    href={med.imageUrl}
                    download={getArchiveImageFileName(med.title, med.imageUrl, med.sourcePage)}
                    onClick={handleArchiveImageDownload}
                    title={`تحميل ${med.title}`}
                    aria-label={`تحميل ${med.title}`}
                    className="mt-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-700 text-amber-900 hover:text-white border border-amber-200 text-[11px] font-black transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>تحميل الصورة</span>
                  </a>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 5. تبويب الجداول الرقمية */}
        {activeTab === 'tables' && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap items-center gap-2">
              {[
                { key: 'all', label: 'كل الجداول' },
                { key: 'wadiya', label: 'الوضعيات' },
                { key: 'activity', label: 'الأنشطة' },
                { key: 'irsae', label: 'الإرساء' },
                { key: 'taqwim', label: 'التقويم' },
                { key: 'worksheet', label: 'أوراق العمل' },
                { key: 'appendix', label: 'الملاحق والسلامة' },
              ].map((sec) => (
                <button
                  key={sec.key}
                  type="button"
                  onClick={() => setTableSectionFilter(sec.key as 'all' | ArchivedTableRecord['section'])}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                    tableSectionFilter === sec.key
                      ? 'bg-amber-700 text-white'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {sec.label}
                </button>
              ))}
            </div>

            {filteredTables.map((rec) => (
              <div key={rec.id} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-black text-slate-900">{rec.title}</h3>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold">
                    {rec.memoNumber && (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                        مذكرة {rec.memoNumber}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      ص {rec.sourcePage}
                    </span>
                    {rec.digitizedFromImage && (
                      <span className="px-2 py-0.5 rounded bg-orange-100 text-orange-900">
                        مرقمن من وثيقة مصورة
                      </span>
                    )}
                  </div>
                </div>
                <RenderHtmlTable
                  tbl={rec.table}
                  accent={
                    rec.section === 'taqwim'
                      ? 'rose'
                      : rec.section === 'worksheet' || rec.section === 'appendix'
                      ? 'sky'
                      : 'amber'
                  }
                />
              </div>
            ))}
          </div>
        )}

        {/* 6. تبويب التقويمات والحلول */}
        {activeTab === 'evaluations' && (
          <div className="space-y-4">
            {filteredEvaluations.map((ev) => {
              const evTables = ARCHIVE_3AM_TABLES.filter((t) => ev.tableIds.includes(t.id));
              return (
                <div key={ev.id} className="bg-white border border-rose-200 rounded-2xl p-4 shadow-2xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                    <h3 className="text-sm md:text-base font-black text-rose-950">{ev.title}</h3>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-50 text-rose-800">
                      ص {ev.sourcePage}
                    </span>
                  </div>
                  <div className="bg-rose-50/60 p-3 rounded-xl border border-rose-100 text-xs md:text-sm text-slate-900 whitespace-pre-wrap">
                    <strong className="text-rose-900 block mb-1">نص التقويم والتعليمة:</strong>
                    {ev.prompt}
                  </div>
                  {ev.modelAnswer && (
                    <div className="bg-amber-50/60 p-3 rounded-xl border border-amber-200 text-xs md:text-sm text-slate-800 whitespace-pre-wrap">
                      <strong className="text-amber-900 block mb-1">الإجابة النموذجية / المرجع:</strong>
                      {ev.modelAnswer}
                    </div>
                  )}
                  {evTables.map((t) => (
                    <RenderHtmlTable key={t.id} tbl={t.table} accent="rose" />
                  ))}
                </div>
              );
            })}
          </div>
        )}

        {/* 7. تبويب أوراق العمل والملاحق وفواصل المقاطع */}
        {activeTab === 'worksheets' && (
          <div className="space-y-4">
            {filteredWorksheets.map((ws) => {
              const wsTables = ARCHIVE_3AM_TABLES.filter((t) => ws.tableIds.includes(t.id));
              const wsMedia = ARCHIVE_3AM_MEDIA.filter((m) => ws.mediaIds.includes(m.id));
              return (
                <div key={ws.id} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-black inline-flex items-center gap-1 ${
                          ws.category === 'رموز السلامة المخبرية'
                            ? 'bg-rose-100 text-rose-900'
                            : ws.category === 'وسائل ومختبر'
                            ? 'bg-indigo-100 text-indigo-900'
                            : ws.category === 'فاصل مقطع'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-sky-100 text-sky-900'
                        }`}
                      >
                        {ws.category === 'رموز السلامة المخبرية' && <ShieldAlert className="w-3.5 h-3.5" />}
                        {ws.category}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-bold">
                        ص {ws.sourcePage}
                        {ws.sourcePageEnd && ws.sourcePageEnd !== ws.sourcePage ? `–${ws.sourcePageEnd}` : ''}
                      </span>
                    </div>
                    <h3 className="text-sm md:text-base font-black text-slate-900 w-full mt-1">{ws.title}</h3>
                  </div>

                  <p className="text-xs md:text-sm text-slate-800 whitespace-pre-wrap leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-200">
                    {ws.content}
                  </p>

                  {ws.instructions.length > 0 && (
                    <ul className="list-disc list-inside text-xs md:text-sm text-slate-700 space-y-1">
                      {ws.instructions.map((inst, idx) => (
                        <li key={idx}>{inst}</li>
                      ))}
                    </ul>
                  )}

                  {wsTables.map((t) => (
                    <RenderHtmlTable key={t.id} tbl={t.table} accent="sky" />
                  ))}

                  {wsMedia.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 pt-2">
                      {wsMedia.map((med) => (
                        <div
                          key={med.id}
                          className="border border-slate-200 rounded-xl p-1.5 bg-white hover:border-sky-400 transition text-right flex flex-col gap-1"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewLightbox({
                                title: med.title,
                                subtitle: `ص ${med.sourcePage} — ${med.description}`,
                                imageUrl: med.imageUrl,
                                sourcePage: med.sourcePage,
                              })
                            }
                            className="cursor-pointer text-right w-full"
                          >
                            <img
                              src={med.imageUrl}
                              alt={med.title}
                              className="w-full h-24 object-contain rounded"
                              loading="lazy"
                            />
                            <span className="block text-[10.5px] font-bold text-slate-700 line-clamp-2 mt-1">
                              {med.title}
                            </span>
                          </button>
                          <a
                            href={med.imageUrl}
                            download={getArchiveImageFileName(med.title, med.imageUrl, med.sourcePage)}
                            onClick={handleArchiveImageDownload}
                            title={`تحميل ${med.title}`}
                            aria-label={`تحميل ${med.title}`}
                            className="mt-auto inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-700 text-amber-900 hover:text-white border border-amber-200 text-[10px] font-black transition"
                          >
                            <Download className="w-3 h-3" />
                            <span>تحميل</span>
                          </a>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* 8. تبويب فهرس الصفحات (101/101) */}
        {activeTab === 'pages' && (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right border-collapse">
                <thead>
                  <tr className="bg-amber-50 text-amber-950 font-black">
                    <th className="border-b border-slate-200 p-3 w-20">الصفحة</th>
                    <th className="border-b border-slate-200 p-3 w-44">التصنيف</th>
                    <th className="border-b border-slate-200 p-3">العنوان والملخص</th>
                    <th className="border-b border-slate-200 p-3 w-36">الموارد المرتبطة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPages.map((p) => (
                    <tr key={p.pageNumber} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-black text-amber-800">{p.pageNumber} / 101</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-bold text-[11px]">
                          {p.category}
                        </span>
                      </td>
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{p.title}</div>
                        <div className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">{p.summary}</div>
                      </td>
                      <td className="p-3 text-[11px] font-bold text-slate-600 space-y-1">
                        {p.memoNumber && <div>مذكرة {p.memoNumber}</div>}
                        {p.mediaIds.length > 0 && <div className="text-cyan-700">{p.mediaIds.length} صور</div>}
                        {p.tableIds.length > 0 && <div className="text-amber-700">{p.tableIds.length} جداول إضافية</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* نافذة المعاينة المكبرة للصور والرسومات */}
        {previewLightbox && (
          <div
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 print:hidden"
            onClick={() => setPreviewLightbox(null)}
          >
            <div
              className="bg-white rounded-2xl p-5 max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between border-b pb-3 gap-2">
                <div>
                  <h3 className="font-black text-base md:text-lg text-slate-900">{previewLightbox.title}</h3>
                  {previewLightbox.subtitle && (
                    <p className="text-xs text-slate-600 mt-1">{previewLightbox.subtitle}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {previewLightbox.imageUrl && (
                    <a onClick={handleArchiveImageDownload}
                      href={previewLightbox.imageUrl}
                      download={getArchiveImageFileName(
                        previewLightbox.title,
                        previewLightbox.imageUrl,
                        previewLightbox.sourcePage
                      )}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-black transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>تحميل الصورة</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setPreviewLightbox(null)}
                    className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {previewLightbox.imageUrl && (
                <div className="w-full flex justify-center bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <img
                    src={previewLightbox.imageUrl}
                    alt={previewLightbox.title}
                    className="max-h-[68vh] max-w-full object-contain rounded-lg"
                  />
                </div>
              )}
              {previewLightbox.svg && (
                <div
                  className="w-full flex justify-center bg-slate-50 p-4 rounded-xl border border-slate-200 overflow-x-auto"
                  dangerouslySetInnerHTML={{ __html: sanitizeSvg(previewLightbox.svg) }}
                />
              )}
            </div>
          </div>
        )}

        {/* نافذة استدعاء حزمة النشاط الكاملة */}
        {recalledBundle && (
          <div
            className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 print:hidden"
            onClick={() => setRecalledBundle(null)}
          >
            <div
              className="bg-white rounded-2xl p-5 max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between border-b pb-3 gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs font-black text-amber-800 mb-1">
                    <FolderOpen className="w-4 h-4" />
                    <span>حزمة الاستدعاء البيداغوجي الكاملة — مذكرة {recalledBundle.lesson.memoNumber}</span>
                  </div>
                  <h3 className="font-black text-lg text-slate-900">{recalledBundle.activity.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setRecalledBundle(null)}
                  className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="bg-blue-50/70 p-3 rounded-xl border border-blue-200 whitespace-pre-wrap">
                  <strong className="text-blue-950 block mb-1">التعليمات:</strong>
                  {recalledBundle.activity.instructions}
                </div>
                <div className="bg-emerald-50/70 p-3 rounded-xl border border-emerald-200 whitespace-pre-wrap">
                  <strong className="text-emerald-950 block mb-1">النتائج والاستنتاج:</strong>
                  {recalledBundle.activity.answersAndConclusions}
                </div>
              </div>

              {recalledBundle.experiments.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-black text-sm text-amber-900">التجارب المرتبطة ({recalledBundle.experiments.length}):</h4>
                  {recalledBundle.experiments.map((e) => (
                    <div key={e.id} className="p-3 rounded-xl bg-amber-50/50 border border-amber-200 text-xs space-y-1">
                      <div className="font-black text-amber-950">{e.title}</div>
                      <div><strong>الأدوات:</strong> {e.tools.join('، ')}</div>
                      <div><strong>الملاحظة:</strong> {e.observation}</div>
                      <div><strong>الاستنتاج:</strong> {e.conclusion}</div>
                    </div>
                  ))}
                </div>
              )}

              {recalledBundle.media.length > 0 && (
                <div>
                  <h4 className="font-black text-sm text-cyan-900 mb-2">الوسائط الأصلية ({recalledBundle.media.length}):</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {recalledBundle.media.map((m) => (
                      <div key={m.id} className="border border-slate-200 rounded-xl p-1.5 bg-slate-50 text-center flex flex-col gap-1">
                        <img src={m.imageUrl} alt={m.title} className="w-full h-24 object-contain rounded" />
                        <div className="text-[10.5px] font-bold text-slate-700 mt-1 line-clamp-2">{m.title}</div>
                        <a
                          href={m.imageUrl}
                          download={getArchiveImageFileName(m.title, m.imageUrl, m.sourcePage)}
                          onClick={handleArchiveImageDownload}
                          title={`تحميل ${m.title}`}
                          aria-label={`تحميل ${m.title}`}
                          className="mt-auto inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-700 text-amber-900 hover:text-white border border-amber-200 text-[10px] font-black transition"
                        >
                          <Download className="w-3 h-3" />
                          <span>تحميل</span>
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {recalledBundle.tables.map((t) => (
                <RenderHtmlTable key={t.id} tbl={t.table} accent="amber" />
              ))}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t">
                {onOpenMemoUnit && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenMemoUnit(recalledBundle.lesson);
                      setRecalledBundle(null);
                    }}
                    className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-black cursor-pointer"
                  >
                    فتح المذكرة في المحرر
                  </button>
                )}
                {onRecallToLogbook && (
                  <button
                    type="button"
                    onClick={() => {
                      onRecallToLogbook(recalledBundle);
                      setRecalledBundle(null);
                    }}
                    className="px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-black cursor-pointer"
                  >
                    استدعاء للدفتر اليومي
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
