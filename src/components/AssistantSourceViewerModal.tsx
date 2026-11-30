import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Highlighter,
  X,
} from 'lucide-react';
import type { LessonMemo } from '../types';
import {
  buildKnowledgeIndex,
  normalizeArabic,
  type KnowledgeReference,
} from '../services/knowledgeBase';
import { loadOfficialSources } from '../services/knowledgeOfficialSources';
import { splitIntoPages, type KnowledgeSpace } from '../services/knowledgeSpaces';
import type { OfficialKnowledgeDoc } from '../types/knowledge';

export interface SessionUploadedDoc {
  id: string;
  name: string;
  text: string;
  pages?: number;
}

export interface ViewerSourceTarget {
  title: string;
  section?: string;
  kindLabel?: string;
  page?: number;
  snippet: string;
  url?: string;
  referenceId?: string;
  sourceId?: string;
}

interface ResolvedPage {
  page: number;
  heading?: string;
  text: string;
}

interface AssistantSourceViewerModalProps {
  target: ViewerSourceTarget | null;
  onClose: () => void;
  curriculumLessons: LessonMemo[];
  activeSpace?: KnowledgeSpace | null;
  sessionDocs?: SessionUploadedDoc[];
  theme?: 'light' | 'dark';
}

/**
 * تحديد موضع المقتطف المستخرج داخل نص الصفحة الكامل حتى لو اختلف التشكيل أو المسافات.
 */
export function findSnippetRange(fullText: string, snippet: string): { start: number; end: number } | null {
  const rawFull = String(fullText || '');
  const cleanSnippet = String(snippet || '')
    .replace(/^[….\s]+|[….\s]+$/g, '')
    .trim();
  if (!rawFull || cleanSnippet.length < 6) return null;

  // 1) مطابقة حرفية مباشرة أو لجزء مميز من المقتطف
  const candidates = [
    cleanSnippet,
    cleanSnippet.slice(0, 120).trim(),
    cleanSnippet.slice(0, 64).trim(),
    cleanSnippet.split(/[.\n،؛]/).map(s => s.trim()).find(s => s.length >= 18) || '',
  ].filter(item => item.length >= 10);

  for (const probe of candidates) {
    const idx = rawFull.indexOf(probe);
    if (idx !== -1) {
      return { start: idx, end: Math.min(rawFull.length, idx + Math.max(probe.length, Math.min(cleanSnippet.length, 260))) };
    }
  }

  // 2) مطابقة عربية موحّدة (بدون تشكيل أو اختلاف همزات)
  const normProbe = normalizeArabic(cleanSnippet).split(' ').slice(0, 9).join(' ');
  if (normProbe.length < 8) return null;

  const lines = rawFull.split('\n');
  let offset = 0;
  for (const line of lines) {
    const normLine = normalizeArabic(line);
    if (normLine && (normLine.includes(normProbe) || (normLine.length >= 16 && normalizeArabic(cleanSnippet).includes(normLine)))) {
      return { start: offset, end: offset + line.length };
    }
    offset += line.length + 1;
  }

  return null;
}

export function targetFromReference(reference: KnowledgeReference): ViewerSourceTarget {
  return {
    title: reference.title,
    section: reference.section,
    kindLabel: reference.kindLabel,
    page: reference.page,
    snippet: reference.snippet,
    url: reference.url,
    referenceId: reference.id,
  };
}

export const AssistantSourceViewerModal: React.FC<AssistantSourceViewerModalProps> = ({
  target,
  onClose,
  curriculumLessons,
  activeSpace,
  sessionDocs = [],
  theme = 'light',
}) => {
  const [officialDocs, setOfficialDocs] = useState<OfficialKnowledgeDoc[]>([]);
  const [loadingOfficial, setLoadingOfficial] = useState(false);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const highlightRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    setLoadingOfficial(true);
    loadOfficialSources()
      .then(docs => {
        if (!cancelled) setOfficialDocs(docs);
      })
      .finally(() => {
        if (!cancelled) setLoadingOfficial(false);
      });
    return () => {
      cancelled = true;
    };
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [target, onClose]);

  const resolvedPages = useMemo<ResolvedPage[]>(() => {
    if (!target) return [];

    // 1. مطابقة ملفات الجلسة المرفوعة داخل المحادثة
    const matchedSession = sessionDocs.find(
      doc => doc.id === target.sourceId || doc.id === target.referenceId || doc.name === target.title,
    );
    if (matchedSession) {
      const pages = splitIntoPages(matchedSession.text, matchedSession.pages);
      return pages.map((item, idx) => ({
        page: item.page || idx + 1,
        text: item.text,
      }));
    }

    // 2. مطابقة مصادر مساحة المعرفة المحلية
    if (activeSpace) {
      const matchedSpaceSource = activeSpace.sources.find(
        src => src.id === target.sourceId || src.name === target.title || (target.referenceId || '').includes(src.id),
      );
      if (matchedSpaceSource) {
        const pages = splitIntoPages(matchedSpaceSource.text, matchedSpaceSource.pages);
        if (pages.length) {
          return pages.map((item, idx) => ({
            page: item.page || idx + 1,
            text: item.text,
          }));
        }
      }
    }

    // 3. مطابقة الوثائق الرسمية المفرغة صفحةً بصفحة
    const matchedOfficial = officialDocs.find(doc => {
      if (target.referenceId && target.referenceId.startsWith(doc.id)) return true;
      if (target.url && doc.url && target.url === doc.url) return true;
      return normalizeArabic(doc.title) === normalizeArabic(target.title);
    });
    if (matchedOfficial?.pages?.length) {
      return matchedOfficial.pages.map(item => ({
        page: item.page,
        text: item.text,
      }));
    }

    // 4. مطابقة الفهرس التربوي المهيكل (التدرجات، المذكرات، الدليل، الوثيقة المرافقة)
    try {
      const index = buildKnowledgeIndex({
        lessons: curriculumLessons,
        officialDocs,
        includeProgression: true,
        includeCorpus: true,
      });
      const exactChunk = target.referenceId
        ? index.chunks.find(chunk => chunk.id === target.referenceId)
        : undefined;
      const docChunks = exactChunk
        ? index.chunks.filter(chunk => chunk.documentId === exactChunk.documentId)
        : index.chunks.filter(chunk => normalizeArabic(chunk.documentTitle) === normalizeArabic(target.title));

      if (docChunks.length) {
        // إذا كانت الوثيقة مقسمة بأرقام صفحات حقيقية
        if (docChunks.some(chunk => typeof chunk.page === 'number')) {
          const byPage = new Map<number, string[]>();
          docChunks.forEach((chunk, idx) => {
            const p = chunk.page || idx + 1;
            const bucket = byPage.get(p) || [];
            bucket.push(chunk.section ? `${chunk.section}\n${chunk.text}` : chunk.text);
            byPage.set(p, bucket);
          });
          return Array.from(byPage.entries())
            .sort((a, b) => a[0] - b[0])
            .map(([page, parts]) => ({ page, text: parts.join('\n\n') }));
        }
        return docChunks.map((chunk, idx) => ({
          page: idx + 1,
          heading: chunk.section,
          text: chunk.text,
        }));
      }
    } catch {
      // في حال تعذر بناء الفهرس الاحتياطي نعرض المقتطف المستخرج مباشرة
    }

    return [{
      page: target.page || 1,
      heading: target.section,
      text: target.snippet,
    }];
  }, [target, officialDocs, curriculumLessons, activeSpace, sessionDocs]);

  // الانتقال التلقائي إلى الصفحة المستهدفة أو الصفحة الحاملة للمقتطف
  useEffect(() => {
    if (!target || !resolvedPages.length) return;
    if (target.page && resolvedPages.some(item => item.page === target.page)) {
      setCurrentPage(target.page);
      return;
    }
    const matchingPage = resolvedPages.find(item => Boolean(findSnippetRange(item.text, target.snippet)));
    setCurrentPage(matchingPage ? matchingPage.page : resolvedPages[0].page);
  }, [target, resolvedPages]);

  const activeIndex = useMemo(() => {
    const idx = resolvedPages.findIndex(item => item.page === currentPage);
    return idx >= 0 ? idx : 0;
  }, [resolvedPages, currentPage]);

  const activePageData = resolvedPages[activeIndex] || null;

  const highlightedParts = useMemo(() => {
    if (!activePageData || !target) return null;
    const range = findSnippetRange(activePageData.text, target.snippet);
    if (!range) {
      return { before: activePageData.text, match: '', after: '' };
    }
    return {
      before: activePageData.text.slice(0, range.start),
      match: activePageData.text.slice(range.start, range.end),
      after: activePageData.text.slice(range.end),
    };
  }, [activePageData, target]);

  useEffect(() => {
    if (highlightedParts?.match && highlightRef.current) {
      const timer = window.setTimeout(() => {
        highlightRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [highlightedParts, currentPage]);

  if (!target) return null;

  const pdfHref = target.url
    ? `${target.url}${currentPage ? `#page=${currentPage}` : ''}`
    : undefined;

  return (
    <div
      dir="rtl"
      className="assistant-shell fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/55 p-2 sm:p-5 backdrop-blur-[2px]"
      data-assistant-theme={theme}
      role="dialog"
      aria-modal="true"
      aria-label={`عارض المصدر: ${target.title}`}
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border shadow-2xl"
        style={{
          background: 'var(--asst-surface)',
          borderColor: 'var(--asst-line)',
          color: 'var(--asst-ink)',
        }}
      >
        {/* رأس عارض الوثيقة */}
        <div
          className="flex items-center justify-between gap-3 border-b px-4 py-3.5 sm:px-6"
          style={{ borderColor: 'var(--asst-line)', background: 'var(--asst-surface-soft)' }}
        >
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
              style={{ background: 'var(--asst-brand-tint)', color: 'var(--asst-brand-strong)' }}
            >
              <BookOpen className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="truncate text-sm font-extrabold sm:text-base">{target.title}</h3>
                {activePageData && (
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-extrabold"
                    style={{ background: 'var(--asst-brand-tint)', color: 'var(--asst-brand-strong)' }}
                  >
                    الصفحة {activePageData.page}
                  </span>
                )}
              </div>
              <p className="truncate text-xs" style={{ color: 'var(--asst-muted)' }}>
                {target.kindLabel ? `${target.kindLabel} · ` : ''}
                {activePageData?.heading || target.section || 'المقطع المستخرج محدد داخل الصفحة'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {pdfHref && (
              <a
                href={pdfHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition"
                style={{
                  borderColor: 'var(--asst-line-strong)',
                  background: 'var(--asst-surface)',
                  color: 'var(--asst-ink)',
                }}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">فتح ملف الوثيقة</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق عارض الوثيقة"
              className="grid h-9 w-9 place-items-center rounded-xl border transition"
              style={{
                borderColor: 'var(--asst-line)',
                background: 'var(--asst-surface)',
                color: 'var(--asst-muted)',
              }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* شريط التنقل بين الصفحات وتنبيه التحديد */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs sm:px-6"
          style={{ borderColor: 'var(--asst-line)', color: 'var(--asst-muted)' }}
        >
          <span className="inline-flex items-center gap-1.5 font-bold">
            <Highlighter className="h-3.5 w-3.5 text-amber-500" />
            {highlightedParts?.match
              ? 'تم تحديد المقطع المستخرج داخل الصفحة'
              : 'محتوى الصفحة المقابلة للمصدر'}
          </span>

          {resolvedPages.length > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={activeIndex <= 0}
                onClick={() => setCurrentPage(resolvedPages[Math.max(0, activeIndex - 1)].page)}
                className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-bold disabled:opacity-40"
                style={{ borderColor: 'var(--asst-line)' }}
              >
                <ChevronRight className="h-3.5 w-3.5" />
                السابقة
              </button>
              <span className="px-2 font-bold">
                صفحة {activePageData?.page ?? 1} من {resolvedPages[resolvedPages.length - 1]?.page ?? resolvedPages.length}
              </span>
              <button
                type="button"
                disabled={activeIndex >= resolvedPages.length - 1}
                onClick={() => setCurrentPage(resolvedPages[Math.min(resolvedPages.length - 1, activeIndex + 1)].page)}
                className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-bold disabled:opacity-40"
                style={{ borderColor: 'var(--asst-line)' }}
              >
                التالية
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* متن الصفحة مع تظليل المقطع المستخرج */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-7">
          {loadingOfficial && !resolvedPages.length ? (
            <div className="py-12 text-center text-sm font-bold" style={{ color: 'var(--asst-muted)' }}>
              جاري فتح الوثيقة...
            </div>
          ) : (
            <article className="mx-auto max-w-2xl space-y-4">
              {activePageData?.heading && (
                <div
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-extrabold"
                  style={{ background: 'var(--asst-surface-soft)', color: 'var(--asst-ink-secondary)' }}
                >
                  <FileText className="h-3.5 w-3.5" />
                  {activePageData.heading}
                </div>
              )}

              <div
                className="whitespace-pre-line rounded-2xl border p-4 text-[14.5px] leading-[2] sm:p-6"
                style={{
                  borderColor: 'var(--asst-line)',
                  background: 'var(--asst-bg)',
                  color: 'var(--asst-ink)',
                }}
              >
                {highlightedParts ? (
                  <>
                    {highlightedParts.before}
                    {highlightedParts.match && (
                      <mark ref={highlightRef} className="assistant-source-highlight">
                        {highlightedParts.match}
                      </mark>
                    )}
                    {highlightedParts.after}
                  </>
                ) : (
                  activePageData?.text || target.snippet
                )}
              </div>

              {!highlightedParts?.match && target.snippet && activePageData?.text !== target.snippet && (
                <div
                  className="rounded-xl border p-3.5 text-xs leading-7"
                  style={{
                    borderColor: 'var(--asst-line)',
                    background: 'var(--asst-quote-bg)',
                    color: 'var(--asst-ink-secondary)',
                  }}
                >
                  <strong className="block font-extrabold" style={{ color: 'var(--asst-ink)' }}>
                    المقطع المستشهد به:
                  </strong>
                  <mark className="assistant-source-highlight">{target.snippet}</mark>
                </div>
              )}
            </article>
          )}
        </div>
      </div>
    </div>
  );
};
