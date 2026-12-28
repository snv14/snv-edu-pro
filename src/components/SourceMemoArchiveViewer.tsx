import React, { useEffect, useMemo, useState } from 'react';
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
  Microscope,
  ArrowUpRight,
  X,
  FileJson,
  FolderOpen,
  ExternalLink,
} from 'lucide-react';
import type { DB_Table, LessonMemo } from '../types';
import type {
  ActivityRecallBundle,
  ArchiveMediaType,
  ArchivedTableRecord,
  CurriculumLevel,
} from '../data/memos/archiveSchema';
import {
  ARCHIVE_1AM_DB,
  ARCHIVE_1AM_EXPERIMENTS,
  ARCHIVE_1AM_EXTRA_TABLES,
  ARCHIVE_1AM_MEDIA,
  ARCHIVE_1AM_PAGES,
  ARCHIVE_1AM_SOURCE_META,
  ARCHIVE_1AM_WORKSHEETS,
} from '../data/archive1am';
import { ARCHIVE_2AM_DB, ARCHIVE_2AM_SOURCE_META } from '../data/archive2am';
import { ARCHIVE_3AM_DB, ARCHIVE_3AM_SOURCE_META } from '../data/archive3am';
import { ARCHIVE_4AM_DB, ARCHIVE_4AM_EXPERIMENTS, ARCHIVE_4AM_SOURCE_META } from '../data/archive4am';
import {
  buildCurriculumArchive,
  collectLessonDiagrams,
  getArchiveLessonKey,
  recallArchiveBundle,
  searchArchive,
  type ArchiveExtras,
  type ArchiveSourceInput,
} from '../data/memos/archiveBuilder';
import {
  getSourceContentDocuments,
  getSourceContentLinks,
  normalizeSourceQuery,
} from '../services/sourceContent';
import { loadOfficialSources } from '../services/knowledgeOfficialSources';
import { sanitizeSvg } from '../utils/sanitizeHtml';

type ArchiveTab =
  | 'memos'
  | 'activities'
  | 'experiments'
  | 'media'
  | 'diagrams'
  | 'tables'
  | 'evaluations'
  | 'worksheets'
  | 'pages'
  | 'sources';

interface Props {
  level: CurriculumLevel;
  lessons: LessonMemo[];
  onOpenMemoUnit?: (lesson: LessonMemo) => void;
  onRecallToLogbook?: (bundle: ActivityRecallBundle) => void;
}

interface ArchiveBundle {
  meta: ArchiveSourceInput;
  fallbackLessons: LessonMemo[];
  extras: ArchiveExtras;
  literal: boolean;
  levelLabel: string;
  shortLabel: string;
  badge: string;
  note: string;
}

const ARCHIVES: Record<CurriculumLevel, ArchiveBundle> = {
  '1am': {
    meta: ARCHIVE_1AM_SOURCE_META,
    fallbackLessons: ARCHIVE_1AM_DB.lessons,
    extras: {
      experiments: ARCHIVE_1AM_EXPERIMENTS,
      media: ARCHIVE_1AM_MEDIA,
      extraTables: ARCHIVE_1AM_EXTRA_TABLES,
      worksheets: ARCHIVE_1AM_WORKSHEETS,
      pages: ARCHIVE_1AM_PAGES,
    },
    literal: true,
    levelLabel: 'السنة الأولى متوسط',
    shortLabel: '1AM',
    badge: 'نقل حرفي 100%',
    note: 'نقل حرفي من «مذكرات السنة الأولى متوسط كاملة.pdf» مع حفظ أرقام الصفحات الأصلية.',
  },
  '2am': {
    meta: ARCHIVE_2AM_SOURCE_META,
    fallbackLessons: ARCHIVE_2AM_DB.lessons,
    extras: {},
    literal: false,
    levelLabel: 'السنة الثانية متوسط',
    shortLabel: '2AM',
    badge: 'قاعدة رسمية منظمة',
    note: 'محتوى منظم من قاعدة المذكرات الرسمية المدخلة في المنصة (official_2am_*.ts)، وليس نقلاً حرفياً من ملف PDF. لا تتوفر أرقام صفحات لهذا المصدر؛ النصوص الرسمية المفهرسة متاحة في تبويب «المصادر والوثائق».',
  },
  '3am': {
    meta: ARCHIVE_3AM_SOURCE_META,
    fallbackLessons: ARCHIVE_3AM_DB.lessons,
    extras: {},
    literal: false,
    levelLabel: 'السنة الثالثة متوسط',
    shortLabel: '3AM',
    badge: 'قاعدة رسمية منظمة',
    note: 'محتوى منظم من قاعدة المذكرات الرسمية المدخلة في المنصة (official_3am_*.ts)، وليس نقلاً حرفياً من ملف PDF. لا تتوفر أرقام صفحات لهذا المصدر؛ النصوص الرسمية المفهرسة متاحة في تبويب «المصادر والوثائق».',
  },
  '4am': {
    meta: ARCHIVE_4AM_SOURCE_META,
    fallbackLessons: ARCHIVE_4AM_DB.lessons,
    extras: { experiments: ARCHIVE_4AM_EXPERIMENTS },
    literal: false,
    levelLabel: 'السنة الرابعة متوسط',
    shortLabel: '4AM',
    badge: 'قاعدة رسمية منظمة',
    note: 'محتوى منظم من قاعدة المذكرات الرسمية المدخلة في المنصة (lessons4am_maqta*.ts)، وليس نقلاً حرفياً من ملف PDF. لا تتوفر أرقام صفحات لهذا المصدر؛ النصوص الرسمية المفهرسة متاحة في تبويب «المصادر والوثائق». التجارب المعروضة مشتقة من نصوص المذكرات نفسها (ليست نقلاً حرفياً).',
  },
};

const escapeHtml = (value: string): string =>
  (value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const RenderHtmlTable: React.FC<{
  tbl: DB_Table;
  accent?: 'emerald' | 'amber' | 'rose' | 'sky';
}> = ({ tbl, accent = 'emerald' }) => {
  const palette = {
    emerald: {
      headBg: 'bg-emerald-50',
      titleBg: 'bg-emerald-100/70 text-emerald-950 border-emerald-200',
      border: 'border-emerald-200',
    },
    amber: {
      headBg: 'bg-amber-50/80',
      titleBg: 'bg-amber-100/70 text-amber-950 border-amber-200',
      border: 'border-amber-200',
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

/** صورة مع بديل عند تعذر التحميل بدل أيقونة الصورة المكسورة. */
const ArchiveImage: React.FC<React.ImgHTMLAttributes<HTMLImageElement> & { fallbackLabel?: string }> = ({
  fallbackLabel,
  alt,
  className,
  ...props
}) => {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center gap-1 bg-slate-100 text-slate-400 rounded-lg p-3 text-center ${className || ''}`}
      >
        <ImageIcon className="w-6 h-6" />
        <span className="text-[10px] font-bold leading-tight">{fallbackLabel || 'الصورة غير متاحة محلياً'}</span>
      </span>
    );
  }
  return <img {...props} alt={alt} loading="lazy" onError={() => setFailed(true)} className={className} />;
};

const formatSourcePage = (page?: number, end?: number): string => {
  if (!page || page <= 0) return '';
  return `ص ${page}${end && end !== page ? `–${end}` : ''}`;
};

export const SourceMemoArchiveViewer: React.FC<Props> = ({
  level,
  lessons,
  onOpenMemoUnit,
  onRecallToLogbook,
}) => {
  const bundle = ARCHIVES[level];
  const [activeTab, setActiveTab] = useState<ArchiveTab>('memos');
  const [query, setQuery] = useState('');
  const [selectedMaqtaFilter, setSelectedMaqtaFilter] = useState<string>('all');
  const [mediaTypeFilter, setMediaTypeFilter] = useState<'الكل' | ArchiveMediaType>('الكل');
  const [tableSectionFilter, setTableSectionFilter] = useState<
    'all' | ArchivedTableRecord['section']
  >('all');
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [openAll, setOpenAll] = useState(false);
  const [showRawSource, setShowRawSource] = useState(false);
  const [selectedPage, setSelectedPage] = useState<number | null>(null);
  const [previewLightbox, setPreviewLightbox] = useState<{
    title: string;
    subtitle?: string;
    svg?: string;
    imageUrl?: string;
  } | null>(null);
  const [recalledBundle, setRecalledBundle] = useState<ActivityRecallBundle | null>(null);

  // تبويب «المصادر والوثائق»: الوثائق الرسمية المفهرسة الخاصة بالسنة المختارة.
  const [documents, setDocuments] = useState<
    { id: string; title: string; url?: string; pages: { page: number; text: string }[] }[]
  >([]);
  const [selectedDocument, setSelectedDocument] = useState('');
  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');

  const manifest = useMemo(() => level === '1am' ? [] : getSourceContentDocuments(level), [level]);
  const sourceLinks = useMemo(() => level === '1am' ? [] : getSourceContentLinks(level), [level]);

  // نستخدم قاعدة الأرشيف المحفوظة أو المذكرات الممررة إن كانت محدثة من المحرر،
  // مع إعادة بناء الارتباطات (الجداول/الأنشطة/التقويمات) من نفس المصدر المرئي.
  const baseLessons = useMemo(() => {
    const live = lessons.filter((l) => l.level === level);
    return live.length > 0 ? live : bundle.fallbackLessons;
  }, [lessons, level, bundle]);

  const db = useMemo(
    () => buildCurriculumArchive(bundle.meta, baseLessons, bundle.extras),
    [bundle, baseLessons],
  );

  useEffect(() => {
    if (activeTab !== 'sources') return;
    let cancelled = false;
    setLoadState('loading');
    // لا نمسح ذاكرة تحميل بقية المنصة ولا نحمّل المستويات الأخرى.
    loadOfficialSources(manifest.map((entry) => entry.id))
      .then((docs) => {
        if (cancelled) return;
        setDocuments(docs);
        setSelectedDocument((previous) =>
          docs.some((doc) => doc.id === previous) ? previous : docs[0]?.id || '',
        );
        setLoadState(docs.length === manifest.length ? 'ready' : 'error');
      })
      .catch(() => {
        if (!cancelled) setLoadState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, manifest]);

  const diagramRecords = useMemo(
    () => db.lessons.flatMap((lesson) => collectLessonDiagrams(lesson)),
    [db],
  );

  const searchResults = useMemo(() => searchArchive(db, query), [db, query]);

  const maqtaOptions = useMemo(
    () => Array.from(new Set(baseLessons.map((l) => l.maqta))),
    [baseLessons],
  );

  const matchesMaqta = (maqtaTitle: string) =>
    selectedMaqtaFilter === 'all' || maqtaTitle === selectedMaqtaFilter;

  const filteredLessons = useMemo(() => {
    const matchedKeys = new Set(searchResults.lessons.map(getArchiveLessonKey));
    return baseLessons.filter((l) => {
      if (!matchedKeys.has(getArchiveLessonKey(l))) return false;
      if (!matchesMaqta(l.maqta)) return false;
      return true;
    });
    // matchesMaqta تُشتق مباشرة من selectedMaqtaFilter
  }, [baseLessons, searchResults.lessons, selectedMaqtaFilter]);

  const filteredActivities = useMemo(
    () => searchResults.activities.filter((a) => matchesMaqta(a.maqtaTitle)),
    [searchResults.activities, selectedMaqtaFilter],
  );

  const filteredExperiments = useMemo(
    () => searchResults.experiments.filter((e) => matchesMaqta(e.trace.maqtaTitle)),
    [searchResults.experiments, selectedMaqtaFilter],
  );

  const filteredMedia = useMemo(
    () => searchResults.media.filter((m) => mediaTypeFilter === 'الكل' || m.mediaType === mediaTypeFilter),
    [searchResults.media, mediaTypeFilter],
  );

  const filteredDiagrams = useMemo(() => {
    const terms = normalizeSourceQuery(query).split(' ').filter(Boolean);
    if (terms.length === 0) return diagramRecords;
    return diagramRecords.filter((d) => {
      const text = normalizeSourceQuery(
        [d.title, d.description || '', d.maqta || '', d.memoNumber || ''].join(' '),
      );
      return terms.every((term) => text.includes(term));
    });
  }, [diagramRecords, query]);

  const filteredTables = useMemo(
    () => searchResults.tables.filter((t) => tableSectionFilter === 'all' || t.section === tableSectionFilter),
    [searchResults.tables, tableSectionFilter],
  );

  const filteredEvaluations = useMemo(
    () => searchResults.evaluations.filter((ev) => matchesMaqta(ev.trace.maqtaTitle)),
    [searchResults.evaluations, selectedMaqtaFilter],
  );

  const filteredWorksheets = useMemo(() => searchResults.worksheets, [searchResults.worksheets]);

  const filteredPages = useMemo(() => {
    const q = query.trim();
    if (!q) return db.pages;
    const norm = q.toLowerCase();
    return db.pages.filter(
      (p) =>
        `ص ${p.pageNumber}`.includes(norm) ||
        String(p.pageNumber) === norm ||
        p.title.toLowerCase().includes(norm) ||
        p.category.toLowerCase().includes(norm) ||
        p.summary.toLowerCase().includes(norm),
    );
  }, [db.pages, query]);

  const hasLiteralText = bundle.literal === true;
  const totalPages = db.totalPages;

  // النص الحرفي للمذكرات (98 صفحة) يُحمَّل كسولاً لأن استيراد ?raw يقتصر على Vite.
  const [sourceText, setSourceText] = useState('');
  useEffect(() => {
    if (!hasLiteralText) return;
    let cancelled = false;
    import('../data/sourceMemo1amFullText.md?raw')
      .then((module) => {
        if (!cancelled) setSourceText((module as { default?: string }).default || '');
      })
      .catch(() => {
        if (!cancelled) setSourceText('');
      });
    return () => {
      cancelled = true;
    };
  }, [hasLiteralText]);

  const sourcePages = useMemo(() => {
    if (!hasLiteralText || !sourceText) return [];
    const chunks = sourceText.split(/(?=<PARSED TEXT FOR PAGE: \d+ \/ \d+>)/g).filter(Boolean);
    return chunks.map((text, index) => ({
      page: Number(text.match(/<PARSED TEXT FOR PAGE: (\d+)/)?.[1] || index + 1),
      text,
    }));
  }, [hasLiteralText, sourceText]);

  const visibleSourceText = useMemo(() => {
    if (selectedPage == null) return sourceText;
    return sourcePages.find((p) => p.page === selectedPage)?.text || sourceText;
  }, [selectedPage, sourcePages]);

  const rawMatches = useMemo(() => {
    if (!hasLiteralText || !sourceText) return [];
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return sourceText.split(/\n{2,}/).filter((p) => p.toLowerCase().includes(q)).slice(0, 60);
  }, [query, hasLiteralText, sourceText]);

  const recallBundle = (id: string) => {
    const found = recallArchiveBundle(db, id);
    if (found) setRecalledBundle(found);
  };

  const lessonIdOf = (lesson: LessonMemo) => getArchiveLessonKey(lesson);

  const toggleOpen = (id: string) => {
    if (openAll) {
      setOpenAll(false);
      const next = new Set(filteredLessons.map((r, i) => lessonIdOf(r)));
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
    setOpenIds(new Set(filteredLessons.map((r, i) => lessonIdOf(r))));
  };

  const handleCollapseAll = () => {
    setOpenAll(false);
    setOpenIds(new Set());
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(db, null, 2);
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `archive_${level}_database.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportHtml = () => {
    const htmlContent = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(bundle.meta.sourceTitle)} — الأرشيف العلمي الرقمي</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; line-height: 1.7; padding: 24px; color: #0f172a; background: #fff; }
    h1, h2, h3, h4 { color: #164b8b; margin-top: 1.2em; }
    .memo-card { border: 1px solid #cbd5e1; border-radius: 10px; padding: 20px; margin-bottom: 24px; page-break-inside: avoid; }
    .badge { display: inline-block; padding: 3px 8px; border-radius: 4px; font-size: 12px; font-weight: bold; background: #e2e8f0; margin-left: 6px; }
    .note { background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 10px 14px; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 13px; }
    th, td { border: 1px solid #94a3b8; padding: 8px; text-align: right; }
    th { background: #ecf4fd; }
    .activity-box { background: #f8fafc; border-right: 4px solid #1f6fc9; padding: 12px; margin: 10px 0; border-radius: 4px; }
  </style>
</head>
<body>
  <h1>${escapeHtml(bundle.meta.sourceTitle)}</h1>
  <p class="note">${escapeHtml(bundle.note)}</p>
  <p>المذكرات: ${filteredLessons.length} | الأنشطة: ${db.activities.length} | الجداول: ${db.tables.length}${
    db.experiments.length ? ` | التجارب: ${db.experiments.length}` : ''
  }</p>
  <hr/>
  ${filteredLessons
    .map(
      (l) => `
    <div class="memo-card">
      <div style="margin-bottom: 8px;">
        <span class="badge">${escapeHtml(l.midan)}</span>
        <span class="badge">${escapeHtml(l.maqta)}</span>
        <span class="badge">مذكرة ${escapeHtml(l.memoNumber || '')}${
          formatSourcePage(l.sourcePage, l.sourcePageEnd) ? ` (${escapeHtml(formatSourcePage(l.sourcePage, l.sourcePageEnd))})` : ''
        }</span>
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
          <p><b>التعليمات:</b><br/>${escapeHtml(a.asila || '').replace(/\n/g, '<br/>')}</p>
          <p><b>الإجابات والاستنتاجات:</b><br/>${escapeHtml(a.ajwiba || '').replace(/\n/g, '<br/>')}</p>
          ${(a.tables || [])
            .map(
              (t) => `<table>${t.table_title ? `<caption><b>${escapeHtml(t.table_title)}</b></caption>` : ''}<thead><tr>${t.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`,
            )
            .join('')}
        </div>
      `,
        )
        .join('')}
      <p><b>إرساء المورد:</b><br/>${escapeHtml(l.irsae || '—').replace(/\n/g, '<br/>')}</p>
      ${l.taqwim ? `<p><b>تقويم المورد:</b><br/>${escapeHtml(l.taqwim).replace(/\n/g, '<br/>')}</p>` : ''}
    </div>
  `,
    )
    .join('')}
</body>
</html>`;

    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `source_content_${level}.html`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const tabItems: { id: ArchiveTab; label: string; count?: number; icon: React.ReactNode }[] = [
    { id: 'memos', label: 'المذكرات الكاملة', count: filteredLessons.length, icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'activities', label: 'بنك الأنشطة', count: filteredActivities.length, icon: <Layers className="w-3.5 h-3.5" /> },
    ...(db.experiments.length > 0
      ? [{ id: 'experiments' as const, label: 'التجارب العلمية', count: filteredExperiments.length, icon: <FlaskConical className="w-3.5 h-3.5" /> }]
      : []),
    ...(db.media.length > 0
      ? [{ id: 'media' as const, label: 'مكتبة الوسائط الأصلية', count: filteredMedia.length, icon: <ImageIcon className="w-3.5 h-3.5" /> }]
      : []),
    { id: 'diagrams', label: 'الرسوم والمخططات', count: filteredDiagrams.length, icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'tables', label: 'الجداول الرقمية', count: filteredTables.length, icon: <Table2 className="w-3.5 h-3.5" /> },
    { id: 'evaluations', label: 'التقويمات والحلول', count: filteredEvaluations.length, icon: <HelpCircle className="w-3.5 h-3.5" /> },
    ...(db.worksheets.length > 0
      ? [{ id: 'worksheets' as const, label: 'أوراق العمل والمختبر', count: filteredWorksheets.length, icon: <ClipboardList className="w-3.5 h-3.5" /> }]
      : []),
    ...(db.pages.length > 0
      ? [{ id: 'pages' as const, label: `فهرس ${totalPages} صفحة`, count: filteredPages.length, icon: <BookOpen className="w-3.5 h-3.5" /> }]
      : []),
    { id: 'sources', label: 'المصادر والوثائق', count: manifest.length, icon: <ExternalLink className="w-3.5 h-3.5" /> },
  ];

  const activeDocument = documents.find((doc) => doc.id === selectedDocument);
  const terms = normalizeSourceQuery(query).split(' ').filter(Boolean);
  const matchingPages = activeDocument?.pages.filter((page) =>
    terms.every((term) => normalizeSourceQuery(page.text).includes(term)),
  ) || [];

  const isSearchableTab = activeTab !== 'sources';

  return (
    <section dir="rtl" className="w-full min-h-full bg-slate-50 p-3 md:p-6 overflow-y-auto print:bg-white print:p-0">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* رأس الأرشيف والإحصائيات */}
        <div className="bg-white rounded-2xl border border-emerald-200 shadow-sm p-4 md:p-5 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-emerald-600 text-white shadow-md shadow-emerald-200">
                <Microscope className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg md:text-2xl font-black text-slate-900">
                    المحتوى المصدري — {bundle.levelLabel}
                    {hasLiteralText && (
                      <span className="text-slate-500 font-bold text-sm md:text-base"> ({bundle.shortLabel} — {totalPages} صفحة)</span>
                    )}
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-900 border border-emerald-200">
                    {bundle.badge}
                  </span>
                </div>
                <p className="text-xs md:text-sm text-slate-600 mt-1">
                  المصدر: <span className="font-bold text-slate-800">{bundle.meta.sourceFile}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-xs font-black">
              <span className="px-2.5 py-1.5 rounded-xl bg-emerald-50 text-emerald-900 border border-emerald-200">
                {db.lessons.length} مذكرة
              </span>
              <span className="px-2.5 py-1.5 rounded-xl bg-sky-50 text-sky-900 border border-sky-200">
                {db.activities.length} نشاط
              </span>
              {db.experiments.length > 0 && (
                <span className="px-2.5 py-1.5 rounded-xl bg-indigo-50 text-indigo-900 border border-indigo-200">
                  {db.experiments.length} تجربة
                </span>
              )}
              {db.media.length > 0 && (
                <span className="px-2.5 py-1.5 rounded-xl bg-cyan-50 text-cyan-900 border border-cyan-200">
                  {db.media.length} وسائط أصلية
                </span>
              )}
              <span className="px-2.5 py-1.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-200">
                {db.tables.length} جدول رقمي
              </span>
              <span className="px-2.5 py-1.5 rounded-xl bg-purple-50 text-purple-900 border border-purple-200">
                {diagramRecords.length} رسم ومخطط
              </span>
            </div>
          </div>

          {/* ملاحظة النزاهة المصدرية: لا يُقدَّم محتوى منظم على أنه نقل حرفي */}
          <p className="mt-3 text-[11px] md:text-xs leading-6 text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
            {bundle.note}
          </p>

          {/* شريط البحث الذكي وتصفية المقطع */}
          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <div className="relative md:col-span-2">
              <Search className="absolute right-3.5 top-3 w-4 h-4 text-emerald-600" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="البحث في المحتوى المصدري"
                placeholder="بحث عربي ذكي: مصدر الأغذية، الحليب، التركيب الضوئي، التنفس، الخلية..."
                className="w-full pr-10 pl-20 py-2.5 rounded-xl border-2 border-emerald-200 bg-emerald-50/30 text-sm outline-none focus:ring-2 focus:ring-emerald-400 focus:bg-white transition text-slate-800 placeholder:text-slate-400 font-medium"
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

            {isSearchableTab && (
              <select
                value={selectedMaqtaFilter}
                onChange={(e) => setSelectedMaqtaFilter(e.target.value)}
                aria-label="تصفية حسب المقطع التعلمي"
                className="w-full px-3 py-2.5 rounded-xl border-2 border-slate-200 bg-white text-xs md:text-sm font-bold text-slate-800 outline-none focus:border-emerald-400"
              >
                <option value="all">
                  كل المقاطع التعلمية ({maqtaOptions.length} مقاطع / {db.lessons.length} مذكرة)
                </option>
                {maqtaOptions.map((m, idx) => (
                  <option key={m} value={m}>
                    {idx + 1}. {m}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* تبويبات الأرشيف الموحدة */}
          <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
            {tabItems.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-pressed={active}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                    active
                      ? 'bg-emerald-700 text-white shadow-sm'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {tab.count !== undefined && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                        active ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* أزرار التصدير والطباعة */}
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {activeTab === 'memos' && (
                <>
                  <button
                    type="button"
                    onClick={handleExpandAll}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs transition cursor-pointer"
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
              {hasLiteralText && (
                <button
                  type="button"
                  onClick={() => setShowRawSource((v) => !v)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{showRawSource ? 'إخفاء النص المستخرج الخام' : 'عرض النص الخام للـ PDF'}</span>
                </button>
              )}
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
              <button
                type="button"
                onClick={handleExportHtml}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black shadow-xs transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تصدير HTML</span>
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black shadow-xs transition cursor-pointer"
              >
                <FileJson className="w-3.5 h-3.5" />
                <span>تصدير محتوى السنة JSON</span>
              </button>
            </div>
          </div>
        </div>

        {/* النص الخام المستخرج عند التفعيل (السنة الأولى فقط) */}
        {showRawSource && hasLiteralText && (
          <div className="bg-white border-2 border-slate-300 rounded-2xl shadow-sm p-4 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-2 border-b">
              <div className="font-black text-slate-900 flex items-center gap-2 text-sm">
                <FileText className="w-4 h-4 text-emerald-600" />
                <span>النص الأصلي المستخرج من «{bundle.meta.sourceFile}»</span>
              </div>
              <select
                value={selectedPage ?? ''}
                onChange={(e) => setSelectedPage(e.target.value ? Number(e.target.value) : null)}
                aria-label="اختيار الصفحة"
                className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold"
              >
                <option value="">كل الصفحات (1 إلى {totalPages})</option>
                {sourcePages.map((p) => (
                  <option key={p.page} value={p.page}>
                    الصفحة {p.page}
                  </option>
                ))}
              </select>
            </div>
            <div
              className="max-h-[55vh] overflow-auto rounded-xl bg-slate-950 text-slate-100 p-4 text-xs leading-6 whitespace-pre-wrap font-mono select-text"
              dir="rtl"
            >
              {!sourceText
                ? 'جارٍ تحميل النص الكامل للمصدر…'
                : query && rawMatches.length
                ? rawMatches.join('\n\n────────────────────────\n\n')
                : visibleSourceText}
            </div>
          </div>
        )}

        {/* 1. تبويب المذكرات الكاملة */}
        {activeTab === 'memos' && (
          <div className="space-y-4">
            {filteredLessons.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500">
                لا توجد مذكرات مطابقة لعبارة البحث: <strong className="text-slate-900">"{query}"</strong>
              </div>
            ) : (
              filteredLessons.map((lesson, index) => {
                const id = lessonIdOf(lesson);
                const isOpen = openAll || openIds.has(id);
                const lessonMedia = db.media.filter((m) => m.relatedLessonId === id);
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
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-emerald-100 text-emerald-900">
                              مذكرة #{lesson.memoNumber || String(index + 1).padStart(2, '0')}
                            </span>
                            {formatSourcePage(lesson.sourcePage, lesson.sourcePageEnd) && (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                                {formatSourcePage(lesson.sourcePage, lesson.sourcePageEnd)}
                              </span>
                            )}
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-800">
                              {lesson.midan}
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-900">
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
                          <p className="text-sm font-bold text-emerald-700 mt-0.5">{lesson.ta3alom}</p>
                        </div>
                      </div>

                      {onOpenMemoUnit && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenMemoUnit(lesson);
                          }}
                          className="print:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black shadow-2xs transition cursor-pointer shrink-0"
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
                          <Layers className="w-4 h-4 text-emerald-600" />
                          <span>مرحلة البحث والتقصي — الأنشطة ({lesson.anshita.length})</span>
                        </div>

                        {lesson.anshita.map((act, actIdx) => (
                          <div
                            key={act.sourceActivityId || actIdx}
                            className="bg-white rounded-xl border border-slate-200 p-4 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                              <h3 className="font-black text-sm md:text-base text-emerald-800">{act.title}</h3>
                              <div className="flex items-center gap-2">
                                {act.zaman && (
                                  <span className="text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded-lg font-bold">
                                    {act.zaman}
                                  </span>
                                )}
                                {act.sourceActivityId && (
                                  <button
                                    type="button"
                                    onClick={() => recallBundle(act.sourceActivityId!)}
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
                              <RenderHtmlTable key={tblIdx} tbl={tbl} accent="emerald" />
                            ))}

                            {(act.diagrams || []).map((diag: any, diagIdx: number) => {
                              const dTitle = diag.title || diag.diagram_title || 'سند علمي';
                              const dSvg = diag.svg || diag.diagram_svg;
                              return (
                                <div
                                  key={diagIdx}
                                  className="bg-sky-50 border border-sky-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2"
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
                        ))}
                      </div>

                      {lesson.irsae && (
                        <div className="bg-emerald-50/70 border border-emerald-300 rounded-xl p-4 space-y-2">
                          <div className="flex items-center gap-1.5 font-black text-emerald-900 text-sm">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            <span>إرساء المورد</span>
                          </div>
                          <p className="whitespace-pre-wrap text-xs md:text-sm text-slate-800 leading-relaxed font-semibold">
                            {lesson.irsae}
                          </p>
                          {(lesson.irsaeTables || []).map((t, idx) => (
                            <RenderHtmlTable key={idx} tbl={t} accent="emerald" />
                          ))}
                        </div>
                      )}

                      {(lesson.taqwim || (lesson.taqwimTables && lesson.taqwimTables.length > 0)) && (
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
                        </div>
                      )}

                      {/* الصور الأصلية المستخرجة من صفحات المذكرة (إن توفرت) */}
                      {lessonMedia.length > 0 && (
                        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                          <div className="flex items-center gap-2 font-black text-slate-800 text-xs md:text-sm">
                            <ImageIcon className="w-4 h-4 text-emerald-600" />
                            <span>الصور والوثائق الأصلية المستخرجة من هذه المذكرة ({lessonMedia.length})</span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                            {lessonMedia.map((med) => (
                              <button
                                key={med.id}
                                type="button"
                                onClick={() =>
                                  setPreviewLightbox({
                                    title: med.title,
                                    subtitle: `${med.mediaType} · ${formatSourcePage(med.sourcePage) ? `الصفحة ${med.sourcePage} — ` : ''}${med.description}`,
                                    imageUrl: med.imageUrl,
                                  })
                                }
                                className="group text-right border border-slate-200 rounded-xl p-2 bg-slate-50 hover:bg-white hover:border-emerald-400 transition cursor-pointer flex flex-col gap-1.5"
                              >
                                <ArchiveImage
                                  src={med.imageUrl}
                                  alt={med.title}
                                  fallbackLabel="الصورة غير متاحة محلياً"
                                  className="w-full h-28 object-contain rounded-lg bg-white border border-slate-100"
                                />
                                <span className="text-[11px] font-bold text-slate-800 line-clamp-2 group-hover:text-emerald-700">
                                  {med.title}
                                </span>
                                {formatSourcePage(med.sourcePage) && (
                                  <span className="text-[10px] text-slate-500 font-semibold">{formatSourcePage(med.sourcePage)}</span>
                                )}
                              </button>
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
                                      className="flex-1 py-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer"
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

        {/* 2. تبويب بنك الأنشطة المترابطة */}
        {activeTab === 'activities' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredActivities.length === 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500 md:col-span-2">
                لا توجد أنشطة مطابقة لعبارة البحث أو المقطع المحدد.
              </div>
            )}
            {filteredActivities.map((act) => (
              <div key={act.id} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-black bg-emerald-100 text-emerald-900">
                      مذكرة {act.memoNumber} · {act.activityNumber}
                    </span>
                    {formatSourcePage(act.sourcePage) && (
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700">
                        {formatSourcePage(act.sourcePage)}
                      </span>
                    )}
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
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800">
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
                    onClick={() => recallBundle(act.id)}
                    className="px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs cursor-pointer"
                  >
                    استدعاء حزمة النشاط
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 3. تبويب التجارب العلمية المخبرية (عند توفرها) */}
        {activeTab === 'experiments' && (
          <div className="space-y-4">
            {filteredExperiments.length === 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500">
                لا توجد تجارب مطابقة لعبارة البحث أو المقطع المحدد.
              </div>
            )}
            {filteredExperiments.map((exp) => {
              const expPhotos = db.media.filter((m) => exp.originalPhotoIds.includes(m.id));
              return (
                <div key={exp.id} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-indigo-100 text-indigo-900">
                          مذكرة {exp.memoNumber}{formatSourcePage(exp.trace.sourcePage) ? ` · ${formatSourcePage(exp.trace.sourcePage)}` : ''}
                        </span>
                        <span className="text-xs font-bold text-slate-600">
                          {exp.trace.maqtaTitle} ← {exp.trace.ta3alomTitle}
                        </span>
                      </div>
                      <h3 className="text-base md:text-lg font-black text-slate-900">{exp.title}</h3>
                    </div>
                  </div>

                  <p className="text-xs md:text-sm text-slate-800 bg-indigo-50/50 p-3 rounded-xl border border-indigo-100">
                    <strong className="text-indigo-950">الهدف التجريبي: </strong>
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
                    <div className="bg-amber-50/60 p-3 rounded-xl border border-amber-200">
                      <strong className="text-amber-950 block mb-1">الملاحظة:</strong>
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
                          <button
                            key={med.id}
                            type="button"
                            onClick={() =>
                              setPreviewLightbox({
                                title: med.title,
                                subtitle: `${formatSourcePage(med.sourcePage) ? `${formatSourcePage(med.sourcePage)} — ` : ''}${med.description}`,
                                imageUrl: med.imageUrl,
                              })
                            }
                            className="border border-slate-200 rounded-xl p-1.5 bg-white hover:border-indigo-400 transition cursor-pointer w-36 text-right"
                          >
                            <ArchiveImage
                              src={med.imageUrl}
                              alt={med.title}
                              fallbackLabel="الصورة غير متاحة محلياً"
                              className="w-full h-24 object-contain rounded-lg"
                            />
                            <span className="text-[10.5px] font-bold text-slate-700 line-clamp-2 mt-1">
                              {med.title}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* 4. تبويب مكتبة الوسائط الأصلية (عند توفرها) */}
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
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {filteredMedia.length === 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500">
                لا توجد وسائط مطابقة لعبارة البحث أو التصنيف المحدد.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredMedia.map((med) => (
                <div
                  key={med.id}
                  onClick={() =>
                    setPreviewLightbox({
                      title: med.title,
                      subtitle: `${med.mediaType} · ${formatSourcePage(med.sourcePage) ? `الصفحة ${med.sourcePage}` : ''}${med.memoNumber ? ` · مذكرة ${med.memoNumber}` : ''}${med.description ? ` — ${med.description}` : ''}`,
                      imageUrl: med.imageUrl,
                    })
                  }
                  className="bg-white border border-slate-200 rounded-2xl p-3 shadow-2xs hover:shadow-md hover:border-emerald-400 transition cursor-pointer flex flex-col gap-2"
                >
                  <div className="h-40 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-center p-2">
                    <ArchiveImage
                      src={med.imageUrl}
                      alt={med.title}
                      fallbackLabel="الصورة غير متاحة محلياً"
                      className="max-h-full max-w-full object-contain rounded"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[10.5px] font-black">
                    <span className="px-2 py-0.5 rounded bg-cyan-50 text-cyan-900">{med.mediaType}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {formatSourcePage(med.sourcePage)}
                      {med.memoNumber ? ` · م${med.memoNumber}` : ''}
                    </span>
                  </div>
                  <h3 className="text-xs font-black text-slate-900 line-clamp-2">{med.title}</h3>
                  <p className="text-[11px] text-slate-600 line-clamp-2">{med.description}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 5. تبويب الرسوم والمخططات (كل السنوات) */}
        {activeTab === 'diagrams' && (
          <div className="space-y-4">
            {filteredDiagrams.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500">
                لا توجد رسوم أو مخططات مطابقة لعبارة البحث.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredDiagrams.map((diag) => (
                  <figure key={diag.id} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                      <h3 className="text-xs md:text-sm font-black text-slate-900">{diag.title}</h3>
                      <div className="flex items-center gap-1.5 text-[10.5px] font-bold">
                        {diag.memoNumber && (
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900">
                            مذكرة {diag.memoNumber}
                          </span>
                        )}
                        {diag.maqta && (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 line-clamp-1 max-w-40">
                            {diag.maqta}
                          </span>
                        )}
                      </div>
                    </div>
                    {diag.svg ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewLightbox({
                            title: diag.title,
                            subtitle: diag.description,
                            svg: diag.svg,
                            imageUrl: diag.imageUrl,
                          })
                        }
                        className="w-full bg-slate-50 rounded-xl border border-slate-100 p-2 hover:border-emerald-400 transition cursor-pointer"
                        aria-label={`معاينة ${diag.title}`}
                      >
                        <span
                          className="block max-w-full overflow-hidden [&_svg]:w-full [&_svg]:h-auto [&_svg]:max-h-56"
                          dangerouslySetInnerHTML={{ __html: sanitizeSvg(diag.svg.replace(/className=/g, 'class=')) }}
                        />
                      </button>
                    ) : diag.imageUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewLightbox({ title: diag.title, subtitle: diag.description, imageUrl: diag.imageUrl })
                        }
                        className="w-full bg-slate-50 rounded-xl border border-slate-100 p-2 hover:border-emerald-400 transition cursor-pointer"
                        aria-label={`معاينة ${diag.title}`}
                      >
                        <ArchiveImage
                          src={diag.imageUrl}
                          alt={diag.title}
                          fallbackLabel="الصورة غير متاحة محلياً"
                          className="w-full h-48 object-contain rounded-lg"
                        />
                      </button>
                    ) : null}
                    {diag.description && (
                      <figcaption className="text-[11px] text-slate-600 leading-5">{diag.description}</figcaption>
                    )}
                  </figure>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 6. تبويب الجداول الرقمية الحقيقية */}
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
                  onClick={() => setTableSectionFilter(sec.key as ArchivedTableRecord['section'] | 'all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                    tableSectionFilter === sec.key
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {sec.label}
                </button>
              ))}
            </div>

            {filteredTables.length === 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500">
                لا توجد جداول مطابقة لعبارة البحث أو القسم المحدد.
              </div>
            )}

            {filteredTables.map((rec) => (
              <div key={rec.id} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-black text-slate-900">{rec.title}</h3>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold">
                    {rec.memoNumber && (
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900">
                        مذكرة {rec.memoNumber}
                      </span>
                    )}
                    {formatSourcePage(rec.sourcePage) && (
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {formatSourcePage(rec.sourcePage)}
                      </span>
                    )}
                    {rec.digitizedFromImage && (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900">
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
                      : rec.section === 'wadiya'
                      ? 'amber'
                      : rec.section === 'worksheet' || rec.section === 'appendix'
                      ? 'sky'
                      : 'emerald'
                  }
                />
              </div>
            ))}
          </div>
        )}

        {/* 7. تبويب التقويمات والحلول */}
        {activeTab === 'evaluations' && (
          <div className="space-y-4">
            {filteredEvaluations.length === 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500">
                لا توجد تقويمات مطابقة لعبارة البحث أو المقطع المحدد.
              </div>
            )}
            {filteredEvaluations.map((ev) => {
              const evTables = db.tables.filter((t) => ev.tableIds.includes(t.id));
              return (
                <div key={ev.id} className="bg-white border border-rose-200 rounded-2xl p-4 shadow-2xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                    <h3 className="text-sm md:text-base font-black text-rose-950">{ev.title}</h3>
                    {formatSourcePage(ev.sourcePage) && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-50 text-rose-800">
                        {formatSourcePage(ev.sourcePage)}
                      </span>
                    )}
                  </div>
                  <div className="bg-rose-50/60 p-3 rounded-xl border border-rose-100 text-xs md:text-sm text-slate-900 whitespace-pre-wrap">
                    <strong className="text-rose-900 block mb-1">نص التقويم والتعليمة:</strong>
                    {ev.prompt || '—'}
                  </div>
                  {ev.modelAnswer && (
                    <div className="bg-emerald-50/60 p-3 rounded-xl border border-emerald-200 text-xs md:text-sm text-slate-800 whitespace-pre-wrap">
                      <strong className="text-emerald-900 block mb-1">الإجابة النموذجية / المرجع:</strong>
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

        {/* 8. تبويب أوراق العمل وأدوات المختبر والسلامة (عند توفرها) */}
        {activeTab === 'worksheets' && (
          <div className="space-y-4">
            {filteredWorksheets.length === 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500">
                لا توجد أوراق عمل مطابقة لعبارة البحث.
              </div>
            )}
            {filteredWorksheets.map((ws) => {
              const wsTables = db.tables.filter((t) => ws.tableIds.includes(t.id));
              const wsMedia = db.media.filter((m) => ws.mediaIds.includes(m.id));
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
                      {formatSourcePage(ws.sourcePage, ws.sourcePageEnd) && (
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-bold">
                          {formatSourcePage(ws.sourcePage, ws.sourcePageEnd)}
                        </span>
                      )}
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
                        <button
                          key={med.id}
                          type="button"
                          onClick={() =>
                            setPreviewLightbox({
                              title: med.title,
                              subtitle: `${formatSourcePage(med.sourcePage) ? `${formatSourcePage(med.sourcePage)} — ` : ''}${med.description}`,
                              imageUrl: med.imageUrl,
                            })
                          }
                          className="border border-slate-200 rounded-xl p-1.5 bg-white hover:border-sky-400 transition cursor-pointer text-right"
                        >
                          <ArchiveImage
                            src={med.imageUrl}
                            alt={med.title}
                            fallbackLabel="الصورة غير متاحة محلياً"
                            className="w-full h-24 object-contain rounded"
                          />
                          <span className="text-[10.5px] font-bold text-slate-700 line-clamp-2 mt-1">
                            {med.title}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* 9. تبويب فهرس الصفحات (عند توفر مصدر PDF حرفي) */}
        {activeTab === 'pages' && (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right border-collapse">
                <thead>
                  <tr className="bg-emerald-50 text-emerald-950 font-black">
                    <th className="border-b border-slate-200 p-3 w-16">الصفحة</th>
                    <th className="border-b border-slate-200 p-3 w-44">التصنيف</th>
                    <th className="border-b border-slate-200 p-3">العنوان والملخص الحرفي</th>
                    <th className="border-b border-slate-200 p-3 w-36">الموارد المرتبطة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPages.map((p) => (
                    <tr key={p.pageNumber} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-black text-emerald-800">{p.pageNumber} / {totalPages}</td>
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

        {/* 10. تبويب المصادر والوثائق (كل السنوات): الوثائق الرسمية المفهرسة */}
        {activeTab === 'sources' && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 text-sm leading-7 text-slate-700">
              <p>
                تعرض هذه الصفحات <strong>نصوص الوثائق الرسمية المفهرسة فقط</strong>، بأرقام صفحات ملفات PDF الأصلية.
                بعض المراجع متاحة كرابط PDF فقط ولا يُدّعى توفر تفريغ نصي لها.
                {!hasLiteralText && (
                  <>
                    {' '}لا تتوفر في المستودع نسخة PDF حرفية لمذكرات هذه السنة، لذا لا تُعرض أرقام صفحات للمذكرات المنظمة —
                    المراجع هنا هي الوثائق الرسمية وحدها.
                  </>
                )}
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-2">
              {sourceLinks.map((link) => (
                <a
                  key={`${link.title}-${link.url}`}
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  className="bg-white border border-slate-200 rounded-xl p-3 text-sm text-emerald-900 hover:underline hover:border-emerald-400 transition"
                >
                  {link.title}
                  <ExternalLink className="inline-block w-4 h-4 mr-2" />
                </a>
              ))}
            </div>

            {loadState === 'loading' && <p role="status" className="text-sm text-slate-600">جارٍ تحميل النصوص الأصلية…</p>}
            {loadState === 'error' && (
              <p role="alert" className="text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-xl p-3">
                تعذر تحميل بعض النصوص. تظل روابط المصادر أعلاه متاحة.
              </p>
            )}

            {documents.length > 0 && (
              <>
                <select
                  aria-label="اختيار الوثيقة الأصلية"
                  value={selectedDocument}
                  onChange={(e) => setSelectedDocument(e.target.value)}
                  className="w-full p-3 border border-slate-200 rounded-xl bg-white text-sm font-bold"
                >
                  {documents.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.title}
                    </option>
                  ))}
                </select>
                <p role="status" className="text-sm text-slate-600">
                  {matchingPages.length} صفحة مطابقة{terms.length === 0 ? '' : ` للبحث: ${query}`}
                </p>
                {matchingPages.map((page) => (
                  <article key={page.page} className="bg-white border border-slate-200 rounded-xl p-4">
                    <h3 className="font-bold mb-3 text-slate-900">
                      {activeDocument?.title} — ص {page.page}
                    </h3>
                    <p className="whitespace-pre-wrap leading-8 text-sm text-slate-800">{page.text}</p>
                    {activeDocument?.url && (
                      <a
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block mt-3 text-emerald-800 underline text-sm"
                        href={`${activeDocument.url}${activeDocument.url.startsWith('/assets/') ? `#page=${page.page}` : ''}`}
                      >
                        فتح المصدر{activeDocument.url.startsWith('/assets/') ? ` — ص ${page.page}` : ''}
                      </a>
                    )}
                  </article>
                ))}
                {matchingPages.length === 0 && (
                  <p className="bg-white border border-slate-200 rounded-xl p-6 text-center text-slate-500">
                    لا توجد صفحات مطابقة للبحث في هذه الوثيقة.
                  </p>
                )}
              </>
            )}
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
                <button
                  type="button"
                  onClick={() => setPreviewLightbox(null)}
                  className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {previewLightbox.imageUrl && (
                <div className="w-full flex justify-center bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <ArchiveImage
                    src={previewLightbox.imageUrl}
                    alt={previewLightbox.title}
                    fallbackLabel="الصورة غير متاحة محلياً"
                    className="max-h-[68vh] max-w-full object-contain rounded-lg"
                  />
                </div>
              )}
              {previewLightbox.svg && (
                <div
                  className="w-full flex justify-center bg-slate-50 p-4 rounded-xl border border-slate-200 overflow-x-auto"
                  dangerouslySetInnerHTML={{ __html: sanitizeSvg(previewLightbox.svg.replace(/className=/g, 'class=')) }}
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
                  <div className="flex items-center gap-2 text-xs font-black text-emerald-800 mb-1">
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
                  <h4 className="font-black text-sm text-indigo-900">التجارب المرتبطة ({recalledBundle.experiments.length}):</h4>
                  {recalledBundle.experiments.map((e) => (
                    <div key={e.id} className="p-3 rounded-xl bg-indigo-50/50 border border-indigo-200 text-xs space-y-1">
                      <div className="font-black text-indigo-950">{e.title}</div>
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
                      <div key={m.id} className="border border-slate-200 rounded-xl p-1.5 bg-slate-50 text-center">
                        <ArchiveImage
                          src={m.imageUrl}
                          alt={m.title}
                          fallbackLabel="الصورة غير متاحة محلياً"
                          className="w-full h-24 object-contain rounded"
                        />
                        <div className="text-[10.5px] font-bold text-slate-700 mt-1 line-clamp-2">{m.title}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {recalledBundle.tables.map((t) => (
                <RenderHtmlTable key={t.id} tbl={t.table} accent="emerald" />
              ))}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t">
                {onOpenMemoUnit && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenMemoUnit(recalledBundle.lesson);
                      setRecalledBundle(null);
                    }}
                    className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black cursor-pointer"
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
