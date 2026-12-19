import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Copy,
  FileText,
  FlaskConical,
  GripVertical,
  Layers,
  Lightbulb,
  Plus,
  Sparkles,
  Target,
  Trash2,
  User,
  Wrench,
} from 'lucide-react';
import { LessonMemo, MemoConfig } from '../types';
import { TeacherOfficialStamp } from './TeacherOfficialStamp';
import { useHandwritingStyle } from '../hooks/useHandwritingStyle';
import {
  HANDWRITING_FONTS,
  HandwritingStyleSettings,
  isHandwritingActiveFor,
} from '../services/handwritingStyle';
import { HandwrittenText } from './HandwrittenText';
import { sanitizeSvg } from '../utils/sanitizeHtml';
import { installMemoPrintStyle, warmMemoPrintStamp } from '../utils/memoPrintStyle';

interface MemoSheetProps {
  lesson: LessonMemo | null;
  config: MemoConfig;
  activeActivities: boolean[];
  onToggleActivity: (idx: number) => void;
  onFormatChange?: (format: 'standard' | 'merged_teacher') => void;
  editable?: boolean;
  onOpenAssessment?: () => void;
}

type ActivityItem = {
  id: string;
  isCustom?: boolean;
  originalIndex?: number;
  title: string;
  asila: string;
  ajwiba: string;
  zaman?: string;
  mola7adha?: string;
  tables?: any[];
};

const THEMES: Record<string, {
  hex: string;
  softBg: string;
  headerGrad: string;
  badgeBg: string;
  accentRing: string;
  boxBg: string;
  borderSoft: string;
  pillText: string;
}> = {
  '1am': {
    hex: '#15539a',
    softBg: 'bg-[#f4f8fe]',
    headerGrad: 'from-[#eff6fe] via-white to-[#f7fbff]',
    badgeBg: 'bg-[#1f6fc9]/10 text-[#15539a] border-[#1f6fc9]/20',
    accentRing: 'ring-[#1f6fc9]/20',
    boxBg: 'bg-[#f4f8fe] border-[#1f6fc9]/20',
    borderSoft: 'border-[#1f6fc9]/20',
    pillText: 'text-[#15539a]',
  },
  '2am': {
    hex: '#5b5fc7',
    softBg: 'bg-[#f6f6ff]',
    headerGrad: 'from-[#f4f3ff] via-white to-[#f9f8ff]',
    badgeBg: 'bg-[#5b5fc7]/10 text-[#4c4fb0] border-[#5b5fc7]/20',
    accentRing: 'ring-[#5b5fc7]/20',
    boxBg: 'bg-[#f6f6ff] border-[#5b5fc7]/20',
    borderSoft: 'border-[#5b5fc7]/20',
    pillText: 'text-[#4c4fb0]',
  },
  '3am': {
    hex: '#0f766e',
    softBg: 'bg-[#f2fbf9]',
    headerGrad: 'from-[#eefaf7] via-white to-[#f5fcfa]',
    badgeBg: 'bg-[#0f766e]/10 text-[#0f766e] border-[#0f766e]/20',
    accentRing: 'ring-[#0f766e]/20',
    boxBg: 'bg-[#f2fbf9] border-[#0f766e]/20',
    borderSoft: 'border-[#0f766e]/20',
    pillText: 'text-[#0f766e]',
  },
  '4am': {
    hex: '#be185d',
    softBg: 'bg-[#fff5f8]',
    headerGrad: 'from-[#fff0f5] via-white to-[#fff8fa]',
    badgeBg: 'bg-[#be185d]/10 text-[#be185d] border-[#be185d]/20',
    accentRing: 'ring-[#be185d]/20',
    boxBg: 'bg-[#fff5f8] border-[#be185d]/20',
    borderSoft: 'border-[#be185d]/20',
    pillText: 'text-[#be185d]',
  },
};

const RenderTable = ({
  tables,
  themeHex,
  hwStyle,
  hwActive,
}: {
  tables: any[];
  themeHex: string;
  hwStyle: HandwritingStyleSettings;
  hwActive: boolean;
}) => {
  if (!tables || tables.length === 0) return null;
  return (
    <div className="mt-3 space-y-3">
      {tables.map((tbl, i) => (
        <div
          key={i}
          className="overflow-hidden rounded-xl border bg-white shadow-2xs break-inside-avoid"
          style={{ borderColor: themeHex + '35' }}
        >
          {tbl.table_title && (
            <div
              className="text-[11.5px] font-extrabold px-3 py-1.5 border-b"
              style={{
                borderColor: themeHex + '25',
                backgroundColor: themeHex + '10',
                color: hwActive ? hwStyle.palette.titleBlue : '#111827',
              }}
            >
              {tbl.table_title}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[12px] text-center">
              {tbl.headers && tbl.headers.length > 0 && (
                <thead>
                  <tr style={{ backgroundColor: themeHex + '12' }}>
                    {tbl.headers.map((h: string, j: number) => (
                      <th
                        key={j}
                        className="border-b border-l last:border-l-0 p-2 font-bold"
                        style={{
                          borderColor: themeHex + '25',
                          color: hwActive ? hwStyle.palette.titleBlue : '#1f2937',
                        }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {tbl.rows.map((row: string[], r: number) => (
                  <tr key={r} className="hover:bg-slate-50/80 bg-white">
                    {row.map((cell: string, c: number) => (
                      <td
                        key={c}
                        className="border-b last:border-b-0 border-l last:border-l-0 p-2 text-slate-800 whitespace-pre-line"
                        style={{ borderColor: themeHex + '20' }}
                      >
                        <HandwrittenText
                          text={cell}
                          settings={hwStyle}
                          active={hwActive}
                          defaultRole="bodyBlack"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
};

interface SectionCardProps {
  id: string;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  accentHex: string;
  badge?: string;
  collapsed: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  headerRight?: React.ReactNode;
}

const SectionCard: React.FC<SectionCardProps> = ({
  id,
  title,
  subtitle,
  icon,
  accentHex,
  badge,
  collapsed,
  onToggle,
  children,
  headerRight,
}) => (
  <section
    id={id}
    className="memo-modern-card rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden transition-all print:shadow-none print:border-slate-300 print:rounded-xl break-inside-avoid-page"
  >
    <div
      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 bg-slate-50/70 print:bg-slate-50 print:py-2"
      style={{ borderRight: `4px solid ${accentHex}` }}
    >
      <button
        type="button"
        onClick={onToggle}
        className="flex items-center gap-2.5 text-right flex-1 min-w-0 cursor-pointer print:pointer-events-none"
      >
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white shadow-2xs print:h-6 print:w-6"
          style={{ backgroundColor: accentHex }}
        >
          {icon}
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-[14px] font-extrabold text-slate-900 truncate">{title}</h2>
            {badge && (
              <span
                className="text-[11px] font-bold px-2 py-0.5 rounded-full border bg-white"
                style={{ color: accentHex, borderColor: accentHex + '35' }}
              >
                {badge}
              </span>
            )}
          </div>
          {subtitle && (
            <p className="text-[11.5px] text-slate-500 font-medium truncate print:hidden">{subtitle}</p>
          )}
        </div>
      </button>
      <div className="flex items-center gap-2 shrink-0 print:hidden">
        {headerRight}
        <button
          type="button"
          onClick={onToggle}
          className="h-7 w-7 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-500 hover:text-slate-900 hover:border-slate-300 transition cursor-pointer"
          aria-label={collapsed ? 'توسيع القسم' : 'طي القسم'}
          title={collapsed ? 'توسيع القسم' : 'طي القسم'}
        >
          {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </button>
      </div>
    </div>
    <div className={`${collapsed ? 'hidden print:block' : 'block'} p-4 print:p-3`}>{children}</div>
  </section>
);

export const MemoSheet: React.FC<MemoSheetProps> = ({
  lesson,
  config,
  activeActivities,
  onToggleActivity,
  editable = true,
  onOpenAssessment,
}) => {
  const { settings: hwStyle } = useHandwritingStyle();
  const hwActive = isHandwritingActiveFor('memos', hwStyle);
  const p = hwStyle.palette;
  const activeFontFamily = hwActive
    ? (HANDWRITING_FONTS[hwStyle.fontId] || HANDWRITING_FONTS.playpen).cssFamily
    : HANDWRITING_FONTS.cairo.cssFamily;

  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [customActivities, setCustomActivities] = useState<ActivityItem[]>([]);
  const [activityOrder, setActivityOrder] = useState<string[]>([]);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [memoDate, setMemoDate] = useState<string>(() => {
    try {
      return new Date().toLocaleDateString('ar-DZ');
    } catch {
      return '';
    }
  });

  // Reset custom activities ordering when switching lessons
  const lessonKey = useMemo(
    () => (lesson ? `${lesson.midan}-${lesson.maqta}-${lesson.mawrid}-${lesson.ta3alom}` : ''),
    [lesson]
  );

  React.useEffect(() => {
    setCustomActivities([]);
    setActivityOrder([]);
  }, [lessonKey]);

  // طباعة المتصفح (Ctrl+P أو الطباعة الاحتياطية): A4 بهوامش ثابتة + الختم ورقم الصفحة في هامش كل صفحة.
  React.useEffect(() => {
    if (!lesson || typeof window === 'undefined') return undefined;
    let removeStyle: (() => void) | null = null;
    const before = () => {
      try {
        removeStyle = installMemoPrintStyle();
      } catch (error) {
        console.warn('Memo print style unavailable:', error);
      }
    };
    const after = () => {
      removeStyle?.();
      removeStyle = null;
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    const warm = window.setTimeout(() => { void warmMemoPrintStamp(); }, 400);
    return () => {
      window.clearTimeout(warm);
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
      after();
    };
  }, [lesson, config.teacherStamp, config.teacherName, config.teacherGrade, config.schoolName, config.level]);

  if (!lesson) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[420px] rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 text-slate-400 font-bold gap-3 p-8">
        <FileText className="w-10 h-10 text-slate-300" />
        <span>الرجاء اختيار مورد تعلمي لعرض المذكرة</span>
      </div>
    );
  }

  const isMergedFormat = config.memoFormat === 'merged_teacher';
  const theme = THEMES[config.level || '2am'] || THEMES['2am'];

  const levelLabel =
    config.level === '4am'
      ? 'السنة الرابعة متوسط'
      : config.level === '3am'
      ? 'السنة الثالثة متوسط'
      : config.level === '2am'
      ? 'السنة الثانية متوسط'
      : 'السنة الأولى متوسط';

  // ألوان الأقلام الدلالية عند تفعيل أسلوب الكتابة اليدوية
  const cTitle = hwActive ? p.titleBlue : theme.hex;
  const cSub = hwActive ? p.subRed : '#b91c1c';
  const cDef = hwActive ? p.defGreen : '#0f766e';
  const cTerm = hwActive ? p.termPurple : '#5b21b6';
  const cNote = hwActive ? p.noteOrange : '#475569';

  const allActivities: ActivityItem[] = [
    ...lesson.anshita.map((act, idx) => ({
      id: `base-${idx}`,
      originalIndex: idx,
      isCustom: false,
      title: act.title,
      asila: act.asila,
      ajwiba: act.ajwiba,
      zaman: act.zaman,
      mola7adha: act.mola7adha,
      tables: act.tables,
    })),
    ...customActivities,
  ];

  const orderedActivities = activityOrder.length
    ? [
        ...activityOrder
          .map((id) => allActivities.find((a) => a.id === id))
          .filter((a): a is ActivityItem => Boolean(a)),
        ...allActivities.filter((a) => !activityOrder.includes(a.id)),
      ]
    : allActivities;

  const toggleSection = (key: string) => {
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const sectionKeys = ['info', 'flow', 'synthesis', 'assessment', 'diagrams'];
  const allCollapsed = sectionKeys.every((k) => collapsedSections[k]);
  const toggleAllSections = () => {
    const next: Record<string, boolean> = {};
    sectionKeys.forEach((k) => {
      next[k] = !allCollapsed;
    });
    setCollapsedSections(next);
  };

  const handleAddActivity = () => {
    const nextNum = orderedActivities.length + 1;
    const newId = `custom-${Date.now()}`;
    const newAct: ActivityItem = {
      id: newId,
      isCustom: true,
      title: `النشاط ${nextNum}: مرحلة البحث والتقصي`,
      asila: 'اذكر الوسيلة المستعملة والتعليمات المطروحة على المتعلمين.',
      ajwiba: 'يسجل المتعلم الملاحظات والاستنتاج (الأثر الكتابي).',
      zaman: '15 د',
      mola7adha: 'أفواج',
    };
    setCustomActivities((prev) => [...prev, newAct]);
    setActivityOrder((prev) => (prev.length ? [...prev, newId] : [...allActivities.map((a) => a.id), newId]));
  };

  const handleDuplicateActivity = (act: ActivityItem) => {
    const newId = `custom-${Date.now()}`;
    const clone: ActivityItem = {
      ...act,
      id: newId,
      isCustom: true,
      originalIndex: undefined,
      title: `${act.title} (نسخة)`,
    };
    setCustomActivities((prev) => [...prev, clone]);
    setActivityOrder((prev) => {
      const current = prev.length ? [...prev] : allActivities.map((a) => a.id);
      const idx = current.indexOf(act.id);
      if (idx >= 0) current.splice(idx + 1, 0, newId);
      else current.push(newId);
      return current;
    });
  };

  const handleRemoveCustomActivity = (id: string) => {
    setCustomActivities((prev) => prev.filter((a) => a.id !== id));
    setActivityOrder((prev) => prev.filter((x) => x !== id));
  };

  const moveActivity = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const current = orderedActivities.map((a) => a.id);
    const fromIdx = current.indexOf(fromId);
    const toIdx = current.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = current.splice(fromIdx, 1);
    current.splice(toIdx, 0, moved);
    setActivityOrder(current);
  };

  const jumpTo = (id: string) => {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handlePlainTextPaste = (e: React.ClipboardEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target || !target.isContentEditable) return;
    e.preventDefault();
    const plain = e.clipboardData?.getData('text/plain') || '';
    if (typeof document.execCommand === 'function') {
      document.execCommand('insertText', false, plain);
    } else {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        range.insertNode(document.createTextNode(plain));
        range.collapse(false);
      }
    }
  };

  const editableSurfaceClass = `editable-cell rounded-lg transition-colors ${
    hwActive && hwStyle.ruledLines ? 'hw-ruled-paper' : ''
  }`;

  return (
    <div
      id="memo-paper"
      onPaste={handlePlainTextPaste}
      className={`print-document page-sheet page-sheet--memo ${hwActive ? 'hw-notebook-scope' : ''} text-slate-900 mx-auto p-3 sm:p-5 md:p-7 w-full max-w-[980px] leading-relaxed text-[13.5px] space-y-4 print:space-y-3 print:shadow-none print:border-none print:p-0 print:m-0 print:max-w-none print:w-full box-border`}
      style={{
        minHeight: '1120px',
        fontFamily: activeFontFamily,
      }}
      dir="rtl"
    >
      <style>{`
        .editable-cell { padding: 3px 5px; border-radius: 6px; min-height: 1.5em; white-space: pre-wrap; word-break: break-word; outline: none; }
        .editable-cell:hover { background-color: rgba(15, 23, 42, 0.03); }
        .editable-cell:focus { outline: 2px solid ${theme.hex}; outline-offset: 1px; background-color: #eff6fe; }
        @media print {
          .editable-cell:focus { outline: none; background-color: transparent; }
          .memo-modern-card { box-shadow: none !important; }
        }
      `}</style>

      {/* شريط تنقل وأدوات سريعة (مخفي في الطباعة) */}
      <div
        className="no-print flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/95 backdrop-blur px-3 py-2 shadow-2xs"
        data-html2canvas-ignore="true"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'memo-sec-info', label: 'البطاقة البيداغوجية' },
            { id: 'memo-sec-flow', label: 'سير الحصة' },
            { id: 'memo-sec-synthesis', label: 'إرساء الموارد' },
            { id: 'memo-sec-assessment', label: 'التقويم' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => jumpTo(item.id)}
              className="text-[11.5px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-700 transition cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleAllSections}
            className="text-[11.5px] font-bold px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition cursor-pointer"
          >
            {allCollapsed ? 'توسيع الكل' : 'طي الكل'}
          </button>
          {onOpenAssessment && (
            <button
              type="button"
              onClick={onOpenAssessment}
              className="rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 px-3 py-1 text-[12px] font-bold transition cursor-pointer"
            >
              التقويم
            </button>
          )}
        </div>
      </div>

      {/* 1. رأس المذكرة العصري */}
      <header
        className={`rounded-2xl border bg-gradient-to-l ${theme.headerGrad} p-4 sm:p-5 shadow-xs print:shadow-none print:rounded-xl print:p-3.5 break-inside-avoid`}
        style={{ borderColor: theme.hex + '45' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200/70">
          <div className="text-[11.5px] font-bold text-slate-500">
            الجمهورية الجزائرية الديمقراطية الشعبية · وزارة التربية الوطنية
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`inline-flex items-center gap-1 text-[11.5px] font-extrabold px-2.5 py-0.5 rounded-full border ${theme.badgeBg}`}>
              <FileText className="w-3.5 h-3.5" />
              مذكرة رقم: {config.memoNumber || '01'}
            </span>
            <span className={`inline-flex items-center gap-1 text-[11.5px] font-bold px-2.5 py-0.5 rounded-full border bg-white ${theme.borderSoft} ${theme.pillText}`}>
              {levelLabel}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border border-slate-200 bg-white text-slate-600">
              {isMergedFormat ? 'نشاط الأستاذ المدمج' : 'النموذج المفصل'}
            </span>
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-extrabold tracking-wide uppercase mb-1" style={{ color: cTitle }}>
              مذكرة بيداغوجية · علوم الطبيعة والحياة
            </div>
            <h1
              className="editable-cell text-[19px] sm:text-[22px] font-black leading-snug text-slate-900"
              style={{ color: hwActive ? cTitle : undefined }}
              contentEditable="plaintext-only"
              suppressContentEditableWarning
            >
              {lesson.ta3alom || lesson.mawrid}
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0 rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-[12px] font-bold text-slate-700">
            <Clock className="w-4 h-4 shrink-0" style={{ color: theme.hex }} />
            <div>
              <div className="text-[10px] text-slate-400 font-bold">الزمن الكلي</div>
              <div className="editable-cell p-0 text-slate-900" contentEditable="plaintext-only" suppressContentEditableWarning>
                {lesson.zamanKoli || '6 ساعات'}
              </div>
            </div>
          </div>
        </div>

        {/* بطاقات المعلومات الأساسية المصغرة */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mt-4 pt-3 border-t border-slate-200/70 text-[12px]">
          <div className="rounded-xl bg-white/90 border border-slate-200/80 px-3 py-2">
            <div className="flex items-center gap-1 text-[10.5px] font-bold text-slate-400 mb-0.5">
              <User className="w-3.5 h-3.5" />
              الأستاذ(ة)
            </div>
            <div className="editable-cell font-extrabold text-slate-900 p-0" contentEditable="plaintext-only" suppressContentEditableWarning>
              {config.teacherName}
            </div>
          </div>
          <div className="rounded-xl bg-white/90 border border-slate-200/80 px-3 py-2">
            <div className="flex items-center gap-1 text-[10.5px] font-bold text-slate-400 mb-0.5">
              <Calendar className="w-3.5 h-3.5" />
              التاريخ
            </div>
            <div
              className="editable-cell font-extrabold text-slate-900 p-0"
              contentEditable="plaintext-only"
              suppressContentEditableWarning
              onBlur={(e) => setMemoDate(e.currentTarget.textContent || '')}
            >
              {memoDate || '—'}
            </div>
          </div>
          <div className="rounded-xl bg-white/90 border border-slate-200/80 px-3 py-2">
            <div className="text-[10.5px] font-bold text-slate-400 mb-0.5">المتوسطة</div>
            <div className="font-bold text-slate-800 truncate">{config.schoolName}</div>
          </div>
          <div className="rounded-xl bg-white/90 border border-slate-200/80 px-3 py-2">
            <div className="text-[10.5px] font-bold text-slate-400 mb-0.5">مديرية التربية / الموسم</div>
            <div className="font-bold text-slate-800 truncate">{config.directorate} · {config.schoolYear}</div>
          </div>
        </div>
      </header>

      {/* 2. بطاقة المعلومات التربوية والكفاءات والأهداف */}
      <SectionCard
        id="memo-sec-info"
        title="بطاقة المعلومات التربوية والكفاءات"
        subtitle="الميدان، المقطع، الكفاءة الختامية، أهداف التعلم، الوسائل والمصطلحات"
        icon={<Compass className="w-4 h-4" />}
        accentHex={theme.hex}
        collapsed={Boolean(collapsedSections.info)}
        onToggle={() => toggleSection('info')}
      >
        <div className="space-y-3.5">
          {/* الميدان / المقطع / المورد */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <div className={`rounded-xl border p-3 ${theme.boxBg}`}>
              <div className="text-[11px] font-extrabold mb-1" style={{ color: cTitle }}>الميدان</div>
              <div className="editable-cell font-bold text-slate-900 text-[13px]" contentEditable="plaintext-only" suppressContentEditableWarning>
                {lesson.midan}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] font-extrabold mb-1" style={{ color: cTitle }}>المقطع التعلمي</div>
              <div className="editable-cell font-bold text-slate-900 text-[13px]" contentEditable="plaintext-only" suppressContentEditableWarning>
                {lesson.maqta}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] font-extrabold mb-1" style={{ color: cTitle }}>المورد التعلمي</div>
              <div className="editable-cell font-bold text-slate-900 text-[13px]" contentEditable="plaintext-only" suppressContentEditableWarning>
                {lesson.mawrid}
              </div>
            </div>
          </div>

          {/* الكفاءة الختامية + مدرج الكفاءة + مركبات الكفاءة */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {lesson.kafaaKhitamiya && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 md:col-span-2">
                <div className="text-[11.5px] font-extrabold mb-1" style={{ color: cDef }}>
                  الكفاءة الختامية
                </div>
                <HandwrittenText
                  text={lesson.kafaaKhitamiya}
                  settings={hwStyle}
                  active={hwActive}
                  defaultRole="defGreen"
                  className={`${editableSurfaceClass} leading-relaxed font-medium text-[13px] hw-scaled-body block`}
                  editable
                />
              </div>
            )}
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[11.5px] font-extrabold mb-1" style={{ color: cTitle }}>مدرج الكفاءة</div>
              <div
                className="editable-cell text-[12.5px] text-slate-700 leading-relaxed"
                contentEditable="plaintext-only"
                suppressContentEditableWarning
              >
                {(lesson as any).modarajKafaa || ''}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[11.5px] font-extrabold mb-1" style={{ color: cDef }}>مركبات الكفاءة</div>
              <HandwrittenText
                text={lesson.markaba}
                settings={hwStyle}
                active={hwActive}
                defaultRole="bodyBlack"
                className={`${editableSurfaceClass} font-medium text-[12.5px] leading-relaxed hw-scaled-body block`}
                editable
              />
            </div>
          </div>

          {/* أهداف التعلم المصنفة */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
            <div className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-800 mb-2">
              <Target className="w-4 h-4" style={{ color: theme.hex }} />
              أهداف التعلم
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[12.5px]">
              <div className="rounded-lg border border-sky-200/80 bg-white p-2.5">
                <div className="text-[11px] font-extrabold text-sky-800 mb-1">معرفية</div>
                <div className="editable-cell text-slate-700 leading-relaxed" contentEditable="plaintext-only" suppressContentEditableWarning>
                  {(lesson as any).ahdafMaarifiya || ''}
                </div>
              </div>
              <div className="rounded-lg border border-indigo-200/80 bg-white p-2.5">
                <div className="text-[11px] font-extrabold text-indigo-800 mb-1">منهجية</div>
                <div className="editable-cell text-slate-700 leading-relaxed" contentEditable="plaintext-only" suppressContentEditableWarning>
                  {(lesson as any).ahdafManhajiya || ''}
                </div>
              </div>
              <div className="rounded-lg border border-emerald-200/80 bg-white p-2.5">
                <div className="text-[11px] font-extrabold text-emerald-800 mb-1">القيم والمواقف</div>
                <div className="editable-cell text-slate-700 leading-relaxed" contentEditable="plaintext-only" suppressContentEditableWarning>
                  {(lesson as any).ahdafQiyam || ''}
                </div>
              </div>
            </div>
          </div>

          {/* معايير ومؤشرات التقويم + المصطلحات + الوسائل + المراجع */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[12.5px]">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[11.5px] font-extrabold mb-1" style={{ color: cSub }}>معايير التقويم</div>
              <HandwrittenText
                as="div"
                text={lesson.ma3ayirTaqwim || '• يحدد المفاهيم الأساسية\n• يحلل الظواهر العلمية بدقة\n• يقترح حلولا علمية مؤسسة'}
                settings={hwStyle}
                active={hwActive}
                defaultRole="bodyBlack"
                className={`${editableSurfaceClass} whitespace-pre-line leading-relaxed font-medium hw-scaled-body`}
                editable
              />
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[11.5px] font-extrabold mb-1" style={{ color: cDef }}>مؤشرات التقويم</div>
              <div className="editable-cell text-slate-700 leading-relaxed whitespace-pre-line" contentEditable="plaintext-only" suppressContentEditableWarning>
                {(lesson as any).moashiratTaqwim || ''}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[12px]">
            <div className="rounded-xl border border-violet-200/70 bg-violet-50/40 p-3">
              <div className="text-[11px] font-extrabold mb-1" style={{ color: cTerm }}>المصطلحات</div>
              <div className="editable-cell font-bold text-slate-800" contentEditable="plaintext-only" suppressContentEditableWarning>
                {lesson.mostalahat}
              </div>
            </div>
            <div className="rounded-xl border border-amber-200/70 bg-amber-50/40 p-3">
              <div className="flex items-center gap-1 text-[11px] font-extrabold mb-1 text-amber-800">
                <Wrench className="w-3.5 h-3.5" />
                الوسائل التعليمية
              </div>
              <div className="editable-cell text-slate-800 font-medium" contentEditable="plaintext-only" suppressContentEditableWarning>
                {lesson.wasail}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div className="flex items-center gap-1 text-[11px] font-extrabold mb-1" style={{ color: cNote }}>
                <BookOpen className="w-3.5 h-3.5" />
                المراجع
              </div>
              <div className="editable-cell text-slate-800 font-medium" contentEditable="plaintext-only" suppressContentEditableWarning>
                {lesson.marajie || 'المنهاج، الوثيقة المرافقة، دليل الأستاذ'}
              </div>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* 3. سير الحصة والأنشطة (بطاقات تفاعلية مرنة) */}
      <SectionCard
        id="memo-sec-flow"
        title={`سير الحصة والنشاطات التعلمية ${isMergedFormat ? '(نشاط الأستاذ المدمج)' : ''}`}
        subtitle="بطاقات مراحل الحصة مع إمكانية الإضافة والنسخ وإعادة الترتيب بالسحب والإفلات"
        icon={<Layers className="w-4 h-4" />}
        accentHex={theme.hex}
        badge={`${orderedActivities.length} أنشطة`}
        collapsed={Boolean(collapsedSections.flow)}
        onToggle={() => toggleSection('flow')}
        headerRight={
          editable ? (
            <button
              type="button"
              onClick={handleAddActivity}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] font-bold text-white shadow-2xs transition hover:opacity-95 cursor-pointer"
              style={{ backgroundColor: theme.hex }}
            >
              <Plus className="w-3.5 h-3.5" />
              إضافة نشاط
            </button>
          ) : undefined
        }
      >
        <div className="space-y-4">
          {/* المرحلة 1: وضعية الانطلاق + المشكل + الفرضيات */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden break-inside-avoid">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-100" style={{ backgroundColor: theme.hex + '0D' }}>
              <div className="flex items-center gap-2">
                <Lightbulb className="w-4 h-4" style={{ color: theme.hex }} />
                <span className="font-extrabold text-[13px]" style={{ color: cTitle }}>
                  أولاً: وضعية الانطلاق · المشكل · الفرضيات
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-bold">
                <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700">10 د</span>
                <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200" style={{ color: cNote }}>جماعي</span>
              </div>
            </div>

            <div className={`grid grid-cols-1 ${isMergedFormat ? '' : 'md:grid-cols-2'} gap-3 p-3.5`}>
              {/* نشاط الأستاذ */}
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-3 space-y-2">
                <div className="text-[11.5px] font-extrabold" style={{ color: cSub }}>
                  {isMergedFormat ? 'نشاط الأستاذ (تقديم الوضعية وطرح المشكل والفرضيات)' : 'نشاط الأستاذ'}
                </div>
                {!isMergedFormat && lesson.ustadhNashat?.inilitaq ? (
                  <HandwrittenText
                    text={lesson.ustadhNashat.inilitaq}
                    settings={hwStyle}
                    active={hwActive}
                    defaultRole="bodyBlack"
                    className={`${editableSurfaceClass} text-[13px] hw-scaled-body block`}
                    editable
                  />
                ) : (
                  <>
                    <HandwrittenText
                      as="div"
                      text={lesson.wadiya}
                      settings={hwStyle}
                      active={hwActive}
                      defaultRole="bodyBlack"
                      className={`${editableSurfaceClass} bg-white border border-slate-200/80 p-2.5 text-[13px] leading-relaxed hw-scaled-body`}
                      editable
                    />
                    <div className="rounded-lg border border-rose-200/70 bg-rose-50/50 p-2.5">
                      <div className="text-[11px] font-extrabold mb-0.5" style={{ color: cSub }}>المشكل العلمي:</div>
                      <HandwrittenText
                        as="div"
                        text={lesson.moshkila}
                        settings={hwStyle}
                        active={hwActive}
                        defaultRole="subRed"
                        className={`${editableSurfaceClass} font-bold text-[13px] p-0`}
                        style={{ color: cSub }}
                        editable
                      />
                    </div>
                  </>
                )}
                {isMergedFormat && (
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                    <div className="text-[11px] font-extrabold mb-0.5" style={{ color: cNote }}>الفرضيات:</div>
                    <HandwrittenText
                      as="div"
                      text={lesson.faradiyat}
                      settings={hwStyle}
                      active={hwActive}
                      defaultRole="bodyBlack"
                      className={`${editableSurfaceClass} whitespace-pre-line text-[13px] p-0`}
                      editable
                    />
                    <RenderTable tables={lesson.wadiyaTables || []} themeHex={theme.hex} hwStyle={hwStyle} hwActive={hwActive} />
                  </div>
                )}
              </div>

              {/* نشاط المتعلم */}
              {!isMergedFormat && (
                <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/30 p-3 space-y-2">
                  <div className="text-[11.5px] font-extrabold" style={{ color: cDef }}>نشاط المتعلم (التلميذ)</div>
                  {lesson.mutaalimNashat?.inilitaq ? (
                    <HandwrittenText
                      text={lesson.mutaalimNashat.inilitaq}
                      settings={hwStyle}
                      active={hwActive}
                      defaultRole="bodyBlack"
                      className={`${editableSurfaceClass} text-[13px] hw-scaled-body block`}
                      editable
                    />
                  ) : (
                    <>
                      <div className="text-[11.5px] font-bold text-slate-600">
                        قراءة الوضعية ومناقشتها للوصول إلى المشكل، ثم صياغة الفرضيات:
                      </div>
                      <HandwrittenText
                        as="div"
                        text={lesson.faradiyat}
                        settings={hwStyle}
                        active={hwActive}
                        defaultRole="bodyBlack"
                        className={`${editableSurfaceClass} whitespace-pre-line bg-white border border-emerald-200/70 p-2.5 text-[13px] leading-relaxed hw-scaled-body`}
                        editable
                      />
                      <RenderTable tables={lesson.wadiyaTables || []} themeHex={theme.hex} hwStyle={hwStyle} hwActive={hwActive} />
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* المرحلة 2: البحث والتقصي (الأنشطة القابلة للترتيب والإضافة) */}
          <div className="space-y-3">
            {orderedActivities.map((activity, displayIdx) => {
              const isSelected =
                activity.originalIndex !== undefined
                  ? activeActivities[activity.originalIndex] !== false
                  : true;
              if (!isSelected && !editable) return null;

              return (
                <div
                  key={activity.id}
                  draggable={editable}
                  onDragStart={() => setDraggedId(activity.id)}
                  onDragOver={(e) => {
                    if (editable) e.preventDefault();
                  }}
                  onDrop={() => {
                    if (draggedId) moveActivity(draggedId, activity.id);
                    setDraggedId(null);
                  }}
                  onDragEnd={() => setDraggedId(null)}
                  className={`rounded-2xl border bg-white overflow-hidden transition-all break-inside-avoid ${
                    draggedId === activity.id ? 'opacity-60 ring-2 ring-sky-400' : 'border-slate-200'
                  } ${isSelected ? '' : 'opacity-45 print:hidden'}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-100 bg-slate-50/80">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {editable && (
                        <span
                          className="print:hidden cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-700"
                          title="اسحب لإعادة ترتيب النشاط"
                        >
                          <GripVertical className="w-4 h-4" />
                        </span>
                      )}
                      {editable && activity.originalIndex !== undefined && (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleActivity(activity.originalIndex!)}
                          style={{ accentColor: theme.hex }}
                          className="print:hidden cursor-pointer"
                          title="تضمين في الطباعة"
                        />
                      )}
                      <span
                        className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-full text-white shrink-0"
                        style={{ backgroundColor: theme.hex }}
                      >
                        <FlaskConical className="w-3 h-3" />
                        نشاط {displayIdx + 1}
                      </span>
                      <div
                        className="editable-cell font-extrabold text-[13px] truncate p-0"
                        style={{ color: cTitle }}
                        contentEditable="plaintext-only"
                        suppressContentEditableWarning
                      >
                        {activity.title}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="editable-cell text-[11px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700" contentEditable="plaintext-only" suppressContentEditableWarning>
                        {activity.zaman || '25 د'}
                      </span>
                      <span className="editable-cell text-[11px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200" style={{ color: cNote }} contentEditable="plaintext-only" suppressContentEditableWarning>
                        {activity.mola7adha || 'أفواج'}
                      </span>
                      {editable && (
                        <div className="flex items-center gap-1 print:hidden">
                          <button
                            type="button"
                            onClick={() => handleDuplicateActivity(activity)}
                            className="p-1 rounded-md border border-slate-200 bg-white text-slate-500 hover:text-slate-800 cursor-pointer"
                            title="نسخ النشاط"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          {activity.isCustom && (
                            <button
                              type="button"
                              onClick={() => handleRemoveCustomActivity(activity.id)}
                              className="p-1 rounded-md border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                              title="حذف النشاط"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className={`grid grid-cols-1 ${isMergedFormat ? '' : 'md:grid-cols-2'} gap-3 p-3.5`}>
                    <div className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-3">
                      <div className="text-[11.5px] font-extrabold mb-1" style={{ color: cSub }}>
                        {isMergedFormat ? 'المهمة والتعليمات المسندة' : 'نشاط الأستاذ (الوسيلة والتعليمات)'}
                      </div>
                      <HandwrittenText
                        as="p"
                        text={activity.asila}
                        settings={hwStyle}
                        active={hwActive}
                        defaultRole="bodyBlack"
                        className={`${editableSurfaceClass} font-medium text-[13px] leading-relaxed hw-scaled-body`}
                        editable
                      />
                    </div>
                    <div className={`rounded-xl border p-3 ${theme.boxBg}`}>
                      <div className="text-[11.5px] font-extrabold mb-1" style={{ color: cDef }}>
                        {isMergedFormat ? 'المنتوج والاستجابة المنتظرة' : 'نشاط المتعلم (الاستجابة والاستنتاج)'}
                      </div>
                      <HandwrittenText
                        as="p"
                        text={activity.ajwiba}
                        settings={hwStyle}
                        active={hwActive}
                        defaultRole="bodyBlack"
                        className={`${editableSurfaceClass} font-medium text-[13px] leading-relaxed hw-scaled-body`}
                        editable
                      />
                      <RenderTable tables={activity.tables || []} themeHex={theme.hex} hwStyle={hwStyle} hwActive={hwActive} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* الملاحظة المرجعية */}
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 text-[12px] text-amber-950 font-medium leading-relaxed break-inside-avoid">
            <span className="font-extrabold">ملاحظة بيداغوجية: </span>
            الأربعون دقيقة المتبقية تخصص للنشاطات؛ إذا كان النشاط طويلاً يُخصص له كل الوقت، وإذا كان بسيطاً فتُنجز عدة أنشطة في الحصة مع احترام الحجم الساعي المخصص لكل وضعية تعلمية في المنهاج والمخططات السنوية.
          </div>
        </div>
      </SectionCard>

      {/* 4. إرساء الموارد المعرفية */}
      <SectionCard
        id="memo-sec-synthesis"
        title="إرساء الموارد المعرفية"
        subtitle="الخلاصة والحصيلة المعرفية المهيكلة للمورد"
        icon={<Sparkles className="w-4 h-4" />}
        accentHex="#0f766e"
        badge="05 دقائق · فردي / كراس"
        collapsed={Boolean(collapsedSections.synthesis)}
        onToggle={() => toggleSection('synthesis')}
      >
        <div className="space-y-3">
          <div className={`grid grid-cols-1 ${isMergedFormat ? '' : 'md:grid-cols-2'} gap-3 text-[12.5px]`}>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div className="font-extrabold mb-1" style={{ color: cSub }}>توجيه الأستاذ</div>
              <HandwrittenText
                as="p"
                text={lesson.ustadhNashat?.irsae || 'يوجه المناقشة لتلخيص المكتسبات، وتنسيق الإجابات وهيكلة المفاهيم لبناء الحصيلة المعرفية المشتركة للمورد.'}
                settings={hwStyle}
                active={hwActive}
                defaultRole="bodyBlack"
                className="leading-relaxed hw-scaled-body"
              />
            </div>
            {!isMergedFormat && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <div className="font-extrabold mb-1" style={{ color: cNote }}>دور المتعلم</div>
                <HandwrittenText
                  as="p"
                  text={lesson.mutaalimNashat?.irsae || 'يشارك بنشاط في استخلاص النتائج وصياغة المفاهيم، ويدون حصيلة إرساء المورد في كراسه.'}
                  settings={hwStyle}
                  active={hwActive}
                  defaultRole="bodyBlack"
                  className="leading-relaxed hw-scaled-body"
                />
              </div>
            )}
          </div>
          <div className="rounded-xl border-2 border-emerald-300/80 bg-emerald-50/40 p-3.5 break-inside-avoid">
            <div className="font-extrabold mb-1.5 text-[13px]" style={{ color: cDef }}>
              الحصيلة المعرفية والمفاهيم المستخلصة (تؤطر في إطار)
            </div>
            <HandwrittenText
              as="div"
              text={lesson.irsae}
              settings={hwStyle}
              active={hwActive}
              defaultRole="defGreen"
              className={`${editableSurfaceClass} font-medium leading-relaxed whitespace-pre-line text-[13px] hw-scaled-body`}
              editable
            />
            <RenderTable tables={lesson.irsaeTables || []} themeHex="#0f766e" hwStyle={hwStyle} hwActive={hwActive} />
          </div>
        </div>
      </SectionCard>

      {/* 5. التقويم */}
      <SectionCard
        id="memo-sec-assessment"
        title="التقويم"
        subtitle="وضعية تقويمية بسيطة تقيس مدى تحقق أهداف التعلم"
        icon={<CheckCircle2 className="w-4 h-4" />}
        accentHex="#b45309"
        badge="05 دقائق · تقويم تكويني"
        collapsed={Boolean(collapsedSections.assessment)}
        onToggle={() => toggleSection('assessment')}
      >
        <div className={`grid grid-cols-1 ${isMergedFormat ? '' : 'md:grid-cols-2'} gap-3`}>
          <div className="rounded-xl border border-amber-200/70 bg-amber-50/40 p-3">
            <div className="text-[11.5px] font-extrabold text-amber-900 mb-1">نشاط الأستاذ</div>
            <HandwrittenText
              as="p"
              text={lesson.ustadhNashat?.taqwim || 'يطرح تمرين تقويمي بسيط يقيس أهم ما تعلمه التلميذ خلال هذه الوضعية التعلمية.'}
              settings={hwStyle}
              active={hwActive}
              defaultRole="bodyBlack"
              className="text-[13px] leading-relaxed hw-scaled-body"
            />
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="text-[11.5px] font-extrabold mb-1" style={{ color: cNote }}>الوضعية التقويمية (يُحل على كراس البحث)</div>
            <HandwrittenText
              as="div"
              text={lesson.taqwim}
              settings={hwStyle}
              active={hwActive}
              defaultRole="bodyBlack"
              className={`${editableSurfaceClass} text-[13px] leading-relaxed hw-scaled-body`}
              editable
            />
            <RenderTable tables={lesson.taqwimTables || []} themeHex="#b45309" hwStyle={hwStyle} hwActive={hwActive} />
          </div>
        </div>
      </SectionCard>

      {/* 5.5. الرسومات والسندات العلمية المرفقة بالمذكرة */}
      {((lesson.diagrams && lesson.diagrams.length > 0) || lesson.diagramSvg || lesson.diagram) && (
        <div
          className="memo-diagram-block rounded-2xl border border-[#cfe1f6] bg-[#f4f8fe] p-4 print:border-gray-400 print:bg-white page-break-inside-avoid break-inside-avoid"
          style={{ position: 'relative', top: 'auto', bottom: 'auto', transform: 'none', float: 'none', clear: 'both' }}
          data-pdf-keep="true"
        >
          <div className="flex items-center justify-between gap-2 mb-3 pb-2 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cTitle }}></span>
              <span className="font-extrabold text-[13px]" style={{ color: cTitle }}>
                السندات العلمية والرسومات التخطيطية للمورد
              </span>
            </div>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600 print:hidden">
              وثائق المذكرة
            </span>
          </div>

          <div className="space-y-4">
            {(lesson.diagrams && lesson.diagrams.length > 0
              ? lesson.diagrams
              : [{
                  title: lesson.diagramTitle,
                  svg: typeof lesson.diagram === 'string'
                    ? lesson.diagram
                    : (lesson.diagramSvg || lesson.diagram?.svg || ''),
                  description: lesson.diagramDescription || (typeof lesson.diagram === 'object' ? lesson.diagram?.description : undefined)
                }]
            ).map((diagram, index) => (
              <div
                key={index}
                className="memo-diagram-item page-break-inside-avoid break-inside-avoid"
                style={{ position: 'relative', top: 'auto', bottom: 'auto', transform: 'none', float: 'none' }}
              >
                {diagram.title && (
                  <div className="font-extrabold text-[12.5px] text-center mb-2" style={{ color: cTitle }}>
                    {diagram.title}
                  </div>
                )}
                {diagram.imageUrl && (
                  <div className="w-full flex flex-col items-center justify-center p-2 bg-white rounded-xl border border-slate-200 mb-2 shadow-2xs">
                    <img
                      src={diagram.imageUrl}
                      alt={diagram.title || 'صورة السند العلمي'}
                      className="max-w-full max-h-[340px] object-contain mx-auto rounded"
                    />
                  </div>
                )}
                {diagram.svg && (
                  <div
                    className="memo-diagram-canvas w-full flex items-center justify-center p-2 bg-white rounded-xl border border-slate-200 overflow-x-auto shadow-2xs"
                    style={{ position: 'relative', top: 'auto', bottom: 'auto', transform: 'none', float: 'none', minHeight: '0' }}
                    dangerouslySetInnerHTML={{ __html: sanitizeSvg(diagram.svg || '') }}
                  />
                )}
                {diagram.description && (
                  <HandwrittenText
                    as="p"
                    text={diagram.description}
                    settings={hwStyle}
                    active={hwActive}
                    defaultRole="noteOrange"
                    className="mt-2 text-[12px] leading-relaxed font-medium text-center"
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. التوقيعات والختم وأسفل الصفحة */}
      <footer className="mt-6 pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4 sm:gap-2 page-break-inside-avoid break-inside-avoid">
        <div className="text-right flex items-center gap-4">
          <div>
            <div className="font-extrabold text-[13px] text-slate-800 mb-0.5">
              ختم وتأشيرة الأستاذ:
            </div>
            <div className="text-[12px] text-slate-700 font-bold">
              الأستاذ(ة): <span className="text-slate-900">{config.teacherName || 'أستاذ المادة'}</span>
            </div>
            <div className="text-[11px] text-slate-500 font-medium">
              {config.schoolName || 'المتوسطة'}
            </div>
          </div>

          {/* data-memo-stamp: مصدر الختم المصغّر الذي يتكرر أسفل يمين كل صفحة عند التصدير والطباعة. */}
          <div className="mr-2" data-memo-stamp="true">
            <TeacherOfficialStamp
              config={config}
              size="sm"
              color={config.level === '1am' ? 'blue' : config.level === '2am' ? 'purple' : config.level === '3am' ? 'teal' : 'red'}
            />
          </div>
        </div>

        <div className="memo-page-number text-center font-bold text-[12.5px] text-slate-500 editable-cell print:hidden" contentEditable="plaintext-only" suppressContentEditableWarning>الصفحة 1 / 1</div>

        <div className="text-left">
          <div className="font-extrabold text-[13px] text-slate-800 mb-1 text-center sm:text-left">
            تأشيرة الإدارة / المفتش:
          </div>
          <div className="w-32 h-16 border border-dashed border-slate-300 rounded-xl flex items-center justify-center text-[10.5px] text-slate-400">
            تاريخ والتأشيرة
          </div>
        </div>
      </footer>
    </div>
  );
};
