import React from 'react';
import { updateMemoDiagram, type DiagramLocation, type MemoDiagram } from '../utils/memoInlineEditing';
import { LessonMemo, MemoConfig } from '../types';
import { TeacherOfficialStamp } from './TeacherOfficialStamp';
import { useHandwritingStyle } from '../hooks/useHandwritingStyle';
import { HANDWRITING_FONTS, isHandwritingActiveFor } from '../services/handwritingStyle';
import { sanitizeSvg } from '../utils/sanitizeHtml';
import { resolveKafaaKhitamiya } from '../utils/memoKafaa';
import { installMemoPrintStyle, warmMemoPrintStamp } from '../utils/memoPrintStyle';
import { ArchiveImageDownload } from './ArchiveImageDownload';
import { DEFAULT_MEMO_NOTE, memoStage } from '../utils/memoLayout';

const PdfTableList = ({ tables }: { tables?: any[] }) => {
  if (!tables || tables.length === 0) return null;
  return (
    <div className="mt-1.5 space-y-1.5">
      {tables.map((tbl, i) => (
        <div key={i} className="break-inside-avoid">
          {tbl.table_title && (
            <div className="text-[10.5px] font-bold text-center border border-b-0 border-black px-1.5 py-0.5 bg-gray-100">
              {tbl.table_title}
            </div>
          )}
          <table className="w-full border-collapse border border-black text-[10.5px] text-center bg-white">
            {tbl.headers && tbl.headers.length > 0 && (
              <thead>
                <tr className="bg-gray-50">
                  {tbl.headers.map((h: string, j: number) => (
                    <th key={j} className="border border-black px-1 py-0.5 font-bold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {(tbl.rows || []).map((row: string[], r: number) => (
                <tr key={r}>
                  {row.map((val: string, c: number) => (
                    <td key={c} className="border border-black px-1 py-0.5 whitespace-pre-line">
                      {val}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
};

const PdfDiagramList = ({ diagrams, onEdit }: { diagrams?: any[]; onEdit?: (index: number, replacement: MemoDiagram | null) => void }) => {
  if (!diagrams || diagrams.length === 0) return null;
  const gridClass =
    diagrams.length > 1
      ? 'memo-diagram-block mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5'
      : 'memo-diagram-block mt-1.5 space-y-1.5';
  return (
    <div className={gridClass}>
      {diagrams.map((d, i) => {
        const title = d.title || d.diagram_title;
        const svg = d.svg || d.diagram_svg;
        const description = d.description || d.diagram_description;
        return (
          <div key={i} className="memo-diagram-item border border-black p-1 bg-white break-inside-avoid flex flex-col justify-between">
            {title && (
              <div className="text-[10px] font-bold text-center mb-1 leading-tight">
                {title}
              </div>
            )}
            {d.imageUrl && (
              <>
                <img src={d.imageUrl} alt={title || 'سند علمي'}
                  className={`w-full max-w-full object-contain mx-auto ${diagrams.length > 1 ? 'max-h-[150px]' : 'max-h-[360px]'}`} />
                <ArchiveImageDownload url={d.imageUrl} title={title || 'سند علمي'} page={d.sourcePage} />
              </>
            )}
            {svg && (
              <div className="w-full flex justify-center overflow-x-auto" dangerouslySetInnerHTML={{ __html: sanitizeSvg(svg) }} />
            )}
            {description && <div className="text-[9.5px] text-center mt-1 leading-snug">{description}</div>}
            {onEdit && <div className="no-print mt-1 flex flex-wrap justify-center gap-2 text-xs" data-html2canvas-ignore="true">
              <button type="button" className="rounded border px-2 py-1 text-red-700" onClick={() => onEdit(i, null)}>حذف الصورة</button>
              <label className="cursor-pointer rounded border px-2 py-1">استبدال الصورة
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={e => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type) || file.size > 2 * 1024 * 1024) {
                    window.alert('اختر صورة بحجم لا يتجاوز 2 ميغابايت.'); return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => onEdit(i, { ...d, imageUrl: String(reader.result), svg: undefined });
                  reader.onerror = () => window.alert('تعذرت قراءة الصورة.');
                  reader.readAsDataURL(file);
                }} />
              </label>
              <button type="button" className="rounded border px-2 py-1" onClick={() => {
                const url = window.prompt('رابط الصورة البديلة');
                if (url?.trim()) onEdit(i, { ...d, imageUrl: url.trim(), svg: undefined });
              }}>تغيير الرابط</button>
            </div>}
          </div>
        );
      })}
    </div>
  );
};

const PdfExperimentList = ({ experiments }: { experiments?: any[] }) => {
  if (!experiments || experiments.length === 0) return null;
  return (
    <div className="mt-1.5 space-y-1.5">
      {experiments.map((exp, i) => (
        <div key={exp.id || i} className="border border-black bg-white text-[10px] leading-snug break-inside-avoid">
          <div className="font-bold border-b border-black bg-gray-100 px-1.5 py-0.5 flex items-center justify-between gap-2">
            <span>تجربة: {exp.title}</span>
            {exp.sourcePage && <span className="text-[9px] font-normal">ص {exp.sourcePage}</span>}
          </div>
          <div className="p-1.5 space-y-0.5">
            {exp.goal && (
              <div><span className="font-bold">الهدف: </span>{exp.goal}</div>
            )}
            {exp.tools && exp.tools.length > 0 && (
              <div><span className="font-bold">الأدوات: </span>{exp.tools.join('، ')}</div>
            )}
            {exp.materials && exp.materials.length > 0 && (
              <div><span className="font-bold">المواد: </span>{exp.materials.join('، ')}</div>
            )}
            {exp.steps && exp.steps.length > 0 && (
              <div>
                <div className="font-bold">الخطوات:</div>
                <ol className="list-decimal list-inside pr-1 space-y-0.5">
                  {exp.steps.map((st: string, si: number) => (
                    <li key={si}>{st}</li>
                  ))}
                </ol>
              </div>
            )}
            {exp.observation && (
              <div><span className="font-bold">الملاحظة: </span>{exp.observation}</div>
            )}
            {exp.conclusion && (
              <div className="pt-0.5 border-t border-black/20"><span className="font-bold">الاستنتاج: </span>{exp.conclusion}</div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};

interface MemoSheetProps {
  lesson: LessonMemo | null;
  config: MemoConfig;
  activeActivities: boolean[];
  onToggleActivity: (idx: number) => void;
  onFormatChange?: (format: 'standard' | 'merged_teacher') => void;
  editable?: boolean;
  onEditText?: (path: string, value: string) => void;
  onChangeLesson?: (lesson: LessonMemo) => void;
  onOpenAssessment?: () => void;
}

export const MemoSheet: React.FC<MemoSheetProps> = ({
  lesson,
  config,
  activeActivities,
  editable = true,
  onEditText,
  onChangeLesson,
}) => {
  const initialText = React.useRef(new WeakMap<HTMLElement, string>());
  const readText = (el: HTMLElement) => el.innerText ?? el.textContent ?? '';
  const onFocusEdit = (e: React.FocusEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement;
    if (el.dataset.memoPath) initialText.current.set(el, readText(el));
  };
  const onBlurEdit = (e: React.FocusEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement, path = el.dataset.memoPath;
    if (path && onEditText && initialText.current.get(el) !== readText(el)) onEditText(path, readText(el));
  };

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
      <div className="flex items-center justify-center min-h-[420px] text-gray-400 font-bold">
        الرجاء اختيار مورد تعلمي لعرض المذكرة
      </div>
    );
  }

  const levelLabel =
    config.level === '4am'
      ? 'السنة الرابعة متوسط'
      : config.level === '3am'
      ? 'السنة الثالثة متوسط'
      : config.level === '2am'
      ? 'السنة الثانية متوسط'
      : 'السنة الأولى متوسط';

  const diagramIdentity = (d: any) => d.imageUrl || d.svg || d.diagram_svg || d.title || d.diagram_title;
  const activityDiagramKeys = new Set(lesson.anshita.flatMap(a => a.diagrams || []).map(diagramIdentity));
  const lessonDiagrams = (lesson.diagrams?.length ? lesson.diagrams : lesson.diagramSvg
    ? [{ title: lesson.diagramTitle, svg: lesson.diagramSvg, description: lesson.diagramDescription }]
    : typeof lesson.diagram === 'object' && lesson.diagram ? [lesson.diagram] : [])
    .filter(d => !activityDiagramKeys.has(diagramIdentity(d)));

  const isOpeningDiagram = (d: { title?: string; sourcePage?: number }) =>
    (d.title || '').startsWith('غلاف المقطع') ||
    (lesson.level === '2am' && [2, 3, 44, 67, 88, 102].includes(d.sourcePage ?? 0));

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

  const { settings: hwStyle } = useHandwritingStyle();
  const hwActive = isHandwritingActiveFor('memos', hwStyle);
  const cTitle = hwActive ? hwStyle.palette.titleBlue : '#000000';
  const cSub = hwActive ? hwStyle.palette.subRed : '#000000';
  const cDef = hwActive ? hwStyle.palette.defGreen : '#000000';
  const cTerm = hwActive ? hwStyle.palette.termPurple : '#000000';
  const cNote = hwActive ? hwStyle.palette.noteOrange : '#000000';
  const cBody = hwActive ? hwStyle.palette.bodyBlack : '#000000';
  const activeFontFamily = hwActive
    ? (HANDWRITING_FONTS[hwStyle.fontId] || HANDWRITING_FONTS.playpen).cssFamily
    : "Arial, 'Segoe UI', Tahoma, sans-serif";

  const isMergedFormat = config.memoFormat === 'merged_teacher';
  const stage = (key: Parameters<typeof memoStage>[1]) => memoStage(lesson, key);
  const cell = 'border border-black px-1 py-0.5 align-top break-words';
  const visibleActivityIndexes = lesson.anshita.map((_, idx) => idx).filter(idx => activeActivities[idx] !== false);
  const visibleActivities = visibleActivityIndexes.map(idx => lesson.anshita[idx]);
  const editDiagram = (location: DiagramLocation, index: number, replacement: MemoDiagram | null) => {
    if (onChangeLesson) onChangeLesson(updateMemoDiagram(lesson, location, index, replacement));
  };
  const firstActivity = visibleActivities[0];
  const restActivities = visibleActivities.slice(1);

  return (
    <div
      id="memo-paper"
      onPaste={handlePlainTextPaste}
      onFocus={onFocusEdit}
      onBlur={onBlurEdit}
      className={`print-document page-sheet page-sheet--memo ${hwActive ? 'hw-notebook-scope' : ''} bg-white mx-auto p-2 sm:p-3 w-full max-w-[794px] print:shadow-none print:border-none print:p-0 print:m-0 print:max-w-none print:w-full box-border`}
      style={{ fontFamily: activeFontFamily, color: cBody, fontSize: `${lesson.memoFontSize ?? 10}px`, lineHeight: 1.25 }}
      dir="rtl"
    >
      <style>{`
        .memo-edit { outline: none; white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; min-height: 1em; min-width: 1em; }
        #memo-paper table, #memo-paper .memo-edit { font-size: inherit; line-height: inherit; }
        #memo-paper .memo-edit:empty::before { content: '\\00a0'; }
        #memo-paper .memo-edit[contenteditable]:focus { outline: 1px dashed #9ca3af; }
        .memo-edit:focus { background-color: #f3f4f6; }
        @media print { .memo-edit:focus { background-color: transparent; } }
      `}</style>

      {/* جدول المعلومات التربوية — مطابق طبق الأصل لنموذج مذكرة بيداغوجية.pdf */}
      <table className="w-full table-fixed border-collapse border border-black text-right mb-0 bg-white">
        <tbody>
          <tr>
            <td className={`${cell} w-[28%]`}>
              <span className="font-bold" style={{ color: cTitle }}>الأستاذ: </span>
              <span className="memo-edit inline-block min-w-[1em]" data-memo-path={"$teacher"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {config.teacherName}
              </span>
            </td>
            <td className={`${cell} w-[26%]`}>
              <span className="font-bold">المستوى: </span>
              <span>{levelLabel}</span>
            </td>
            <td className={`${cell} w-[24%]`}>
              <span className="font-bold">التاريخ: </span>
              <span
                className="memo-edit inline-block min-w-[1em]"
                data-memo-path={"memoDate"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false}
                suppressContentEditableWarning
              >
                {lesson.memoDate ?? config.memoDate ?? ''}
              </span>
            </td>
            <td className={`${cell} w-[22%]`}>
              <span className="font-bold">مذكرة رقم: </span>
              <span
                className="memo-edit inline-block min-w-[1em]"
                data-memo-path={"memoNumber"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false}
                suppressContentEditableWarning
              >
                {lesson.memoNumber ?? config.memoNumber ?? ''}
              </span>
            </td>
          </tr>
          <tr>
            <td className={cell} colSpan={2}>
              <span className="font-bold" style={{ color: cTitle }}>الميدان: </span>
              <span className="memo-edit inline-block min-w-[1em]" data-memo-path={"midan"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {lesson.midan}
              </span>
            </td>
            <td className={cell} colSpan={2}>
              <span className="font-bold" style={{ color: cDef }}>الكفاءة الختامية: </span>
              <span className="memo-edit inline-block min-w-[1em]" data-memo-path={"kafaaKhitamiya"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {lesson.kafaaKhitamiya ?? resolveKafaaKhitamiya(lesson, config.level)}
              </span>
            </td>
          </tr>
          <tr>
            <td className={cell} colSpan={2}>
              <span className="font-bold">المقطع التعلمي: </span>
              <span className="memo-edit inline-block min-w-[1em]" data-memo-path={"maqta"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {lesson.maqta}
              </span>
            </td>
            <td className={cell} colSpan={2}>
              <span className="font-bold">مدرج الكفاءة: </span>
              <span className="memo-edit inline-block min-w-[1em]" data-memo-path={"modarajKafaa"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {(lesson as any).modarajKafaa || ''}
              </span>
            </td>
          </tr>
          <tr>
            <td className={cell} colSpan={2}>
              <span className="font-bold">وضعية تعلم مورد1: </span>
              <span className="memo-edit inline-block min-w-[1em]" data-memo-path={"ta3alom"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {lesson.ta3alom ?? lesson.mawrid}
              </span>
            </td>
            <td className={cell} colSpan={2}>
              <span className="font-bold">مركبات الكفاءة: </span>
              <span className="memo-edit inline-block min-w-[1em]" data-memo-path={"markaba"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {lesson.markaba}
              </span>
            </td>
          </tr>
          <tr>
            <td className={`${cell} font-bold`} colSpan={4}>
              أهداف التعلم:
            </td>
          </tr>
          <tr>
            <td className={cell}>
              <span className="font-bold">معرفية: </span>
              <div className="memo-edit" data-memo-path={"ahdafMaarifiya"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {lesson.ahdafMaarifiya ?? lesson.marifa ?? ''}
              </div>
            </td>
            <td className={cell}>
              <span className="font-bold">منهجية: </span>
              <div className="memo-edit" data-memo-path={"ahdafManhajiya"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {lesson.ahdafManhajiya ?? lesson.manhaji ?? ''}
              </div>
            </td>
            <td className={cell} colSpan={2}>
              <span className="font-bold">القيم و المواقف: </span>
              <div className="memo-edit" data-memo-path={"ahdafQiyam"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {lesson.ahdafQiyam ?? ''}
              </div>
            </td>
          </tr>
          <tr>
            <td className={cell} colSpan={4}>
              <span className="font-bold">معايير: </span>
              <span className="memo-edit inline-block min-w-[1em]" data-memo-path={"ma3ayirTaqwim"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {lesson.ma3ayirTaqwim || ''}
              </span>
            </td>
          </tr>
          <tr>
            <td className={cell} colSpan={4}>
              <span className="font-bold">مؤشرات التقويم: </span>
              <span className="memo-edit inline-block min-w-[1em]" data-memo-path={"moashiratTaqwim"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {lesson.moashiratTaqwim ?? ''}
              </span>
            </td>
          </tr>
          <tr>
            <td className={cell} colSpan={2}>
              <span className="font-bold" style={{ color: cTerm }}>المصطلحات: </span>
              <span className="memo-edit inline-block min-w-[1em]" data-memo-path={"mostalahat"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {lesson.mostalahat}
              </span>
            </td>
            <td className={cell} colSpan={2}>
              <span className="font-bold" style={{ color: cNote }}>الوسائل التعليمية: </span>
              <span className="memo-edit inline-block min-w-[1em]" data-memo-path={"wasail"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {lesson.wasail}
              </span>
            </td>
          </tr>
        </tbody>
      </table>

      <PdfDiagramList diagrams={lessonDiagrams.filter(isOpeningDiagram)}
        onEdit={editable && onChangeLesson ? (n, d) => {
          const cover = lessonDiagrams.filter(isOpeningDiagram)[n];
          const index = lesson.diagrams?.indexOf(cover as any) ?? -1;
          if (index >= 0) editDiagram({ kind: 'lesson' }, index, d);
        } : undefined} />

      {/* جدول سير الحصة — مطابق طبق الأصل لنموذج مذكرة بيداغوجية.pdf */}
      <table className="w-full table-fixed border-collapse border border-t-0 border-black text-right bg-white">
        <colgroup>
          <col style={{ width: '14%' }} />
          <col style={{ width: isMergedFormat ? '78%' : '39%' }} />
          {!isMergedFormat && <col style={{ width: '39%' }} />}
          <col style={{ width: '8%' }} />
        </colgroup>
        <thead>
          <tr className="text-center font-bold">
            <th className={`${cell} border-t-0 text-center`}>المراحل</th>
            <th className={`${cell} border-t-0 text-center`}>نشاط الأستاذ</th>
            {!isMergedFormat && <th className={`${cell} border-t-0 text-center`}>نشاط المتعلم (التلميذ)</th>}
            <th className={`${cell} border-t-0 text-center`}>المدة الزمنية</th>
          </tr>
        </thead>
        <tbody>
          {!stage('intro').hidden && <tr>
            <td className={`${cell} font-bold text-center`} style={{ color: cTitle }}>{stage('intro').label}</td>
            <td className={cell}>
              <div className="memo-edit" data-memo-path={"wadiya"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {lesson.wadiya}
              </div>
              {isMergedFormat && <PdfTableList tables={lesson.wadiyaTables} />}
            </td>
            {!isMergedFormat && (
              <td className={cell}>
                <div className="memo-edit" data-memo-path={"mutaalimNashat.inilitaq"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                  {lesson.mutaalimNashat?.inilitaq ?? 'يقرأها مرتين وتناقش مناقشة بسيطة للوصول الى المشكل'}
                </div>
                <PdfTableList tables={lesson.wadiyaTables} />
              </td>
            )}
            <td className={`${cell} text-center align-middle font-bold`} rowSpan={stage('problem').hidden ? 1 : 2}>
              {stage('intro').duration}
            </td>
          </tr>}
          {!stage('problem').hidden && <tr>
            <td className={`${cell} font-bold text-center`} style={{ color: cSub }}>
              <div className="mb-2">{stage('problem').label}</div>

            </td>
            <td className={cell}>
              <div className="mb-2">
                <span className="font-bold">المشكل= </span>
                <span className="memo-edit inline-block" data-memo-path={"moshkila"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                  {lesson.moshkila ?? 'يوجه التلميذ لطرح المشكل على كراس البحث'}
                </span>
              </div>
              <div>
                <span className="font-bold">الفرضيات= </span>
                <span className="memo-edit inline-block" data-memo-path={"faradiyat"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                  {isMergedFormat
                    ? (lesson.faradiyat ?? 'نطلب من التلميذ صياغة الفرضيات على كراس البحث (محاولة تجنيد التصورات على المشكل المطروح)')
                    : (lesson.faradiyat ?? 'نطلب من التلميذ صياغة الفرضيات على كراس البحث (محاولة تجنيد التصورات على المشكل المطروح)')}
                </span>
              </div>
            </td>
            {!isMergedFormat && (
              <td className={cell}>
                <div className="mb-2">
                  <span className="font-bold">المشكل= </span>
                  <span className="memo-edit inline-block" data-memo-path={"studentProblem"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                    {lesson.studentProblem ?? 'يسجل المشكل المطلوب (من طرف التلميذ)'}
                  </span>
                </div>
                <div>
                  <span className="font-bold">الفرضيات= </span>
                  <span className="memo-edit inline-block" data-memo-path={"studentHypotheses"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                    {lesson.studentHypotheses ?? 'يصيغها التلميذ ويسجلها على السبورة بعضها لا تتعدى الأربعة'}
                  </span>
                </div>
              </td>
            )}
            {stage('intro').hidden && <td className={`${cell} text-center`}>{stage('intro').duration}</td>}
          </tr>}
          {!stage('activities').hidden && visibleActivities.length > 0 && <><tr>
            <td className={`${cell} font-bold text-center`}>
              <div>النشاط الأول= يسجل</div>
              <div className="mt-2">{stage('activities').label}</div>
            </td>
            <td className={cell}>
              <div className="memo-edit font-bold mb-1" data-memo-path={`anshita.${visibleActivityIndexes[0]}.title`} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {firstActivity?.title ?? 'النشاط الأول='}
              </div>
              <div className="memo-edit" data-memo-path={`anshita.${visibleActivityIndexes[0]}.asila`} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {firstActivity?.asila ?? ''}
              </div>
              {isMergedFormat && (
                <>
                  <div className="memo-edit mt-1.5 pt-1.5 border-t border-black/30" data-memo-path={`anshita.${visibleActivityIndexes[0]}.ajwiba`} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                    {firstActivity?.ajwiba ?? ''}
                  </div>
                  <PdfTableList tables={firstActivity?.tables} />
                  <PdfExperimentList experiments={firstActivity?.experiments} />
                </>
              )}
            </td>
            {!isMergedFormat && (
              <td className={cell}>
                <div className="memo-edit" data-memo-path={`anshita.${visibleActivityIndexes[0]}.ajwiba`} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                  {firstActivity?.ajwiba ?? ''}
                </div>
                <PdfTableList tables={firstActivity?.tables} />
                <PdfExperimentList experiments={firstActivity?.experiments} />
              </td>
            )}
            <td className={`${cell} text-center align-middle`}>
              <span className="memo-edit inline-block" data-memo-path={`anshita.${visibleActivityIndexes[0]}.zaman`} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {firstActivity?.zaman || ''}
              </span>
            </td>
          </tr>
          {!!firstActivity?.diagrams?.length && <tr><td colSpan={isMergedFormat ? 3 : 4} className={cell}>
            <PdfDiagramList diagrams={firstActivity.diagrams} onEdit={editable && onChangeLesson ? (n, d) => editDiagram({ kind: 'activity', index: visibleActivityIndexes[0] }, n, d) : undefined} />
          </td></tr>}
          {restActivities.length > 0 ? (
            restActivities.map((act, i) => (
              <React.Fragment key={i}>
              <tr>
                <td className={`${cell} font-bold text-center`}>
                  {i === 0 ? 'النشاط الثاني=' : `النشاط ${i + 2}=`}
                </td>
                <td className={cell}>
                  <div className="memo-edit font-bold mb-1" data-memo-path={`anshita.${visibleActivityIndexes[i + 1]}.title`} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                    {act.title}
                  </div>
                  <div className="memo-edit" data-memo-path={`anshita.${visibleActivityIndexes[i + 1]}.asila`} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                    {act.asila}
                  </div>
                  {isMergedFormat && (
                    <>
                      <div className="memo-edit mt-1.5 pt-1.5 border-t border-black/30" data-memo-path={`anshita.${visibleActivityIndexes[i + 1]}.ajwiba`} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                        {act.ajwiba}
                      </div>
                      <PdfTableList tables={act.tables} />
                      <PdfExperimentList experiments={act.experiments} />
                    </>
                  )}
                </td>
                {!isMergedFormat && (
                  <td className={cell}>
                    <div className="memo-edit" data-memo-path={`anshita.${visibleActivityIndexes[i + 1]}.ajwiba`} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                      {act.ajwiba}
                    </div>
                    <PdfTableList tables={act.tables} />
                    <PdfExperimentList experiments={act.experiments} />
                  </td>
                )}
                <td className={`${cell} text-center align-middle`}>
                  <span className="memo-edit inline-block" data-memo-path={`anshita.${visibleActivityIndexes[i + 1]}.zaman`} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                    {act.zaman || ''}
                  </span>
                </td>
              </tr>
              {!!act.diagrams?.length && <tr><td colSpan={isMergedFormat ? 3 : 4} className={cell}>
                <PdfDiagramList diagrams={act.diagrams} onEdit={editable && onChangeLesson ? (n, d) => editDiagram({ kind: 'activity', index: visibleActivityIndexes[i + 1] }, n, d) : undefined} />
              </td></tr>}
              </React.Fragment>
            ))
          ) : (
            <tr>
              <td className={`${cell} font-bold text-center`}>النشاط الثاني=</td>
              <td className={cell}>نفس المراحل في بقية الأنشطة</td>
              {!isMergedFormat && <td className={cell}>نفس المراحل في بقية الأنشطة</td>}
              <td className={`${cell} text-center`}></td>
            </tr>
          )}
          </>}
          {!stage('irsae').hidden && <tr>
            <td className={`${cell} font-bold text-center`} style={{ color: cDef, backgroundColor: '#fff2a6', printColorAdjust: 'exact' }}>{stage('irsae').label}</td>
            <td className={cell} style={{ backgroundColor: '#fff2a6', printColorAdjust: 'exact' }}>
              <div className="memo-edit" data-memo-path={"ustadhNashat.irsae"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {lesson.ustadhNashat?.irsae ?? 'إرساء الموارد المعرفية= تسجل بالتدريج من خلال تعليمات واضحة ومباشرة لأنها تقيس الاستنتاجات المتوصل إليها من الأنشطة (كتابة التعليمات)'}
              </div>
              {isMergedFormat && (
                <>
                  <div className="memo-edit border border-black p-1.5 mt-1.5" data-memo-path={"irsae"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                    {lesson.irsae}
                  </div>
                  <PdfTableList tables={lesson.irsaeTables} />
                </>
              )}
            </td>
            {!isMergedFormat && (
              <td className={cell} style={{ backgroundColor: '#fff2a6', printColorAdjust: 'exact' }}>
                <div className="memo-edit border border-black p-1.5" data-memo-path={"irsae"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                  {lesson.irsae}
                </div>
                <PdfTableList tables={lesson.irsaeTables} />
              </td>
            )}
            <td className={`${cell} text-center align-middle font-bold`} style={{ backgroundColor: '#fff2a6', printColorAdjust: 'exact' }}>{stage('irsae').duration}</td>
          </tr>}
          {!stage('assessment').hidden && <tr>
            <td className={`${cell} font-bold text-center`} style={{ color: cNote }}>{stage('assessment').label}</td>
            <td className={cell}>
              <div className="memo-edit" data-memo-path={"ustadhNashat.taqwim"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                {lesson.ustadhNashat?.taqwim ?? 'التقويم= يكون بسيط يقيس أهم ما تعلمه التلميذ خلال هذه الوضعية التعلمية'}
              </div>
              {isMergedFormat && (
                <>
                  <div className="memo-edit mt-1.5" data-memo-path={"taqwim"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                    {lesson.taqwim ?? 'التقويم يحل على كراس البحث ويصحح قبل مغادرة القسم'}
                  </div>
                  <PdfTableList tables={lesson.taqwimTables} />
                  <PdfDiagramList diagrams={lesson.taqwimDiagrams} onEdit={editable && onChangeLesson ? (n, d) => editDiagram({ kind: 'assessment' }, n, d) : undefined} />
                </>
              )}
            </td>
            {!isMergedFormat && (
              <td className={cell}>
                <div className="memo-edit" data-memo-path={"taqwim"} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>
                  {lesson.taqwim ?? 'التقويم يحل على كراس البحث ويصحح قبل مغادرة القسم'}
                </div>
                <PdfTableList tables={lesson.taqwimTables} />
                <PdfDiagramList diagrams={lesson.taqwimDiagrams} onEdit={editable && onChangeLesson ? (n, d) => editDiagram({ kind: 'assessment' }, n, d) : undefined} />
              </td>
            )}
            <td className={`${cell} text-center align-middle font-bold`}>{stage('assessment').duration}</td>
          </tr>}
        </tbody>
      </table>

      {/* الملاحظة أسفل الجدول */}
      {!stage('note').hidden && <p className="mt-3 text-[length:inherit] leading-relaxed font-semibold">
        <span className="underline">{stage('note').label} =</span> <span className="memo-edit" data-memo-path="memoNote" contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>{lesson.memoNote ?? DEFAULT_MEMO_NOTE}</span>
      </p>}

      <PdfDiagramList diagrams={lessonDiagrams.filter(d => !isOpeningDiagram(d))} onEdit={editable && onChangeLesson ? (n, d) => {
        const remaining = lessonDiagrams.filter(d => !isOpeningDiagram(d));
        const originalIndex = lesson.diagrams?.indexOf(remaining[n] as any) ?? -1;
        editDiagram({ kind: 'lesson' }, originalIndex >= 0 ? originalIndex : n, d);
      } : undefined} />
      <PdfTableList tables={lesson.supplementaryTables} />
      {(lesson.customSections || []).map((section, i) => <section key={i} className="mt-3 border border-black p-2">
        <h3 className="memo-edit font-bold" data-memo-path={`customSections.${i}.title`} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>{section.title}</h3>
        <p className="memo-edit whitespace-pre-wrap" data-memo-path={`customSections.${i}.text`} contentEditable={editable && !!onEditText ? 'plaintext-only' : false} suppressContentEditableWarning>{section.text}</p>
        <PdfDiagramList diagrams={section.diagrams} onEdit={editable && onChangeLesson ? (n, d) => editDiagram({ kind: 'section', index: i }, n, d) : undefined} />
        <PdfTableList tables={section.tables} />
        <PdfExperimentList experiments={section.experiments} />
      </section>)}

      {/* توقيع الأستاذ والمفتش (تُعبّأ آلياً من الإعدادات) */}
      <div className="mt-4 pt-2 border-t border-black grid grid-cols-2 gap-6 text-[length:inherit] break-inside-avoid">
        <div className="text-right">
          <div className="font-bold">الأستاذ(ة): <span className="font-normal">{config.teacherName || ''}</span></div>
          <div className="mt-1 font-semibold">التوقيع:</div>
          <div className="h-6" />
        </div>
        <div className="text-left">
          <div className="font-bold">المفتش(ة): <span className="font-normal">{config.inspectorName || ''}</span></div>
          <div className="mt-1 font-semibold">التوقيع:</div>
          <div className="h-6" />
        </div>
      </div>

      {/* مصدر الختم المصغّر للطباعة وتصدير PDF */}
      <div className="hidden" data-memo-stamp="true">
        <TeacherOfficialStamp
          config={config}
          size="sm"
          color={config.level === '1am' ? 'blue' : config.level === '2am' ? 'purple' : config.level === '3am' ? 'teal' : 'red'}
        />
      </div>
    </div>
  );
};
