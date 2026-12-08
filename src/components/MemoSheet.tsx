import React from 'react';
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

const THEMES: Record<string, {
  hex: string;
  headerGrad: string;
  badgeBg: string;
  boxBg: string;
  tableHeadBg: string;
  cellHeaderBg: string;
  borderSoft: string;
}> = {
  '1am': {
    hex: '#15539a',
    headerGrad: 'from-[#eff6fe]/80 to-white',
    badgeBg: 'bg-[#1f6fc9]/10 text-[#1f6fc9]',
    boxBg: 'bg-[#eff6fe]/60 border-[#1f6fc9]/25',
    tableHeadBg: 'bg-[#1f6fc9]',
    cellHeaderBg: 'bg-[#dcebfc]/70 text-[#1f6fc9]',
    borderSoft: 'border-[#1f6fc9]/30',
  },
  '2am': {
    hex: '#5b82c4',
    headerGrad: 'from-[#f5f3ff]/80 to-white',
    badgeBg: 'bg-[#7c3aed]/10 text-[#7c3aed]',
    boxBg: 'bg-[#f5f3ff]/60 border-[#7c3aed]/25',
    tableHeadBg: 'bg-[#7c3aed]',
    cellHeaderBg: 'bg-[#ede9fe]/70 text-[#7c3aed]',
    borderSoft: 'border-[#7c3aed]/30',
  },
  '3am': {
    hex: '#15539a',
    headerGrad: 'from-[#eff6fe]/90 via-[#e6f2ff]/80 to-white',
    badgeBg: 'bg-emerald-100 text-emerald-900 border border-emerald-300',
    boxBg: 'bg-[#eff6fe]/70 border-emerald-300/40',
    tableHeadBg: 'bg-[#1f6fc9]',
    cellHeaderBg: 'bg-[#cce2fb]/80 text-[#1f6fc9]',
    borderSoft: 'border-[#1f6fc9]/30',
  },
  '4am': {
    hex: '#d46a91',
    headerGrad: 'from-[#fff0f5]/80 to-white',
    badgeBg: 'bg-[#c2185b]/10 text-[#c2185b]',
    boxBg: 'bg-[#fff5f8]/60 border-[#c2185b]/25',
    tableHeadBg: 'bg-[#c2185b]',
    cellHeaderBg: 'bg-[#ffe4ec]/70 text-[#c2185b]',
    borderSoft: 'border-[#c2185b]/30',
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
    <div className="mt-2 space-y-3">
      {tables.map((tbl, i) => (
        <div key={i} className="mb-2">
          {tbl.table_title && (
            <div
              className="text-[11.5px] font-extrabold px-2.5 py-1 rounded-t border border-b-0"
              style={{
                borderColor: themeHex + '40',
                backgroundColor: themeHex + '12',
                color: hwActive ? hwStyle.palette.titleBlue : '#111827',
              }}
            >
              {tbl.table_title}
            </div>
          )}
          <table
            className="w-full border-collapse border border-gray-300 text-[12px] text-center"
            style={{ borderColor: themeHex + '40' }}
          >
            {tbl.headers && tbl.headers.length > 0 && (
              <thead>
                <tr style={{ backgroundColor: themeHex + '15' }}>
                  {tbl.headers.map((h: string, j: number) => (
                    <th
                      key={j}
                      className="border p-1.5 font-bold"
                      style={{
                        borderColor: themeHex + '40',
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
                <tr key={r} className="hover:bg-gray-50 bg-white">
                  {row.map((cell: string, c: number) => (
                    <td
                      key={c}
                      className="border p-1.5 text-gray-800 whitespace-pre-line"
                      style={{ borderColor: themeHex + '40' }}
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
      ))}
    </div>
  );
};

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
      <div className="flex items-center justify-center min-h-[500px] text-gray-400 font-bold">
        الرجاء اختيار مورد تعلمي لعرض المذكرة
      </div>
    );
  }

  const isMergedFormat = config.memoFormat === 'merged_teacher';
  const theme = THEMES[config.level || '2am'] || THEMES['2am'];

  const situationTextClass = 'text-[13.5px] font-medium text-right leading-relaxed hw-scaled-body';
  const situationBoxClass = `p-2.5 rounded-lg border transition-all ${theme.boxBg} text-gray-900 ${
    hwActive && hwStyle.ruledLines ? 'hw-ruled-paper' : ''
  }`;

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
  const cSub = hwActive ? p.subRed : '#111827';
  const cDef = hwActive ? p.defGreen : theme.hex;
  const cTerm = hwActive ? p.termPurple : '#111827';
  const cNote = hwActive ? p.noteOrange : '#374151';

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

  return (
    <div
      id="memo-paper"
      onPaste={handlePlainTextPaste}
      className={`print-document page-sheet page-sheet--memo ${hwActive ? 'hw-notebook-scope' : ''} text-gray-900 mx-auto p-3 sm:p-6 md:p-9 w-full max-w-[960px] leading-relaxed text-[13.5px] print:shadow-none print:border-none print:p-0 print:m-0 print:max-w-none print:w-full box-border`}
      style={{
        minHeight: '1120px',
        fontFamily: activeFontFamily,
      }}
      dir="rtl"
    >
      <style>{` .editable-cell { padding: 2px; border-radius: 4px; min-height: 1.5em; white-space: pre-wrap; word-break: break-word; outline: none; } .editable-cell:hover { background-color: rgba(0,0,0,0.03); } .editable-cell:focus { outline: 2px solid ${theme.hex}; outline-offset: 1px; background-color: #eff6fe; } @media print { .editable-cell:focus { outline: none; background-color: transparent; } } `}</style>

      {onOpenAssessment && <div className="no-print mb-3 text-left" data-html2canvas-ignore="true"><button type="button" onClick={onOpenAssessment} className="rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 px-4 py-2 text-sm font-bold">التقويم</button></div>}
      {/* 1. الترويسة العليا للمذكرة */}
      <div
        className={`border-2 rounded-lg p-3.5 mb-4 bg-gradient-to-l ${theme.headerGrad}`}
        style={{ borderColor: theme.hex }}
      >
        <div className="text-center font-extrabold text-[12px] text-gray-500 pb-1 mb-1.5 border-b border-gray-200">
          الجمهورية الجزائرية الديمقراطية الشعبية — وزارة التربية الوطنية
          <span
            className="block text-[14px] mt-0.5 font-extrabold"
            style={{
              color: cTitle,
              textDecoration: hwActive ? 'underline' : undefined,
              textDecorationColor: hwActive ? cSub : undefined,
              textUnderlineOffset: '4px',
            }}
          >
            {isMergedFormat
              ? 'مذكرة بيداغوجية بنشاط الأستاذ المدمج (بدون خانة نشاط المتعلم)'
              : 'مذكرة بيداغوجية لمادة علوم الطبيعة والحياة (النموذج المفصل)'}
          </span>
        </div>

        <div className={`grid grid-cols-3 items-center text-center font-bold text-[13px] text-gray-800 pb-2 border-b ${theme.borderSoft}`}>
          <div className="text-right flex items-center gap-1.5">
            <span className="font-extrabold text-[14px]" style={{ color: cTitle }}>رقم المذكرة:</span>
            <span className={`font-extrabold text-[15px] px-2.5 py-0.5 rounded ${theme.badgeBg}`}>
              {config.memoNumber || '01'}
            </span>
          </div>
          <div className="font-extrabold text-[15px]" style={{ color: cTitle }}>
            المستوى: {levelLabel}
          </div>
          <div className="text-left font-bold">
            الأستاذ: <span className="editable-cell text-gray-900 font-extrabold" contentEditable="plaintext-only" suppressContentEditableWarning>{config.teacherName}</span>
          </div>
        </div>

        <div className="grid grid-cols-3 items-center text-center text-[12.5px] text-gray-700 pt-2 font-medium">
          <div className="text-right">
            <span className="font-bold text-gray-900">مديرية التربية:</span> {config.directorate}
          </div>
          <div>
            <span className="font-bold text-gray-900">المتوسطة:</span> {config.schoolName}
          </div>
          <div className="text-left">
            <span className="font-bold text-gray-900">الموسم:</span> {config.schoolYear}
          </div>
        </div>
      </div>

      {/* 2. الكفاءة الختامية */}
      {lesson.kafaaKhitamiya && (
        <div className={`mb-3.5 border border-[#cfe1f6] rounded-lg p-2.5 bg-[#f0f6fe]/80 text-[12.5px] ${hwActive && hwStyle.ruledLines ? 'hw-ruled-paper' : ''}`}>
          <span className="font-extrabold ml-1.5" style={{ color: cDef, textDecoration: hwActive ? 'underline' : undefined }}>
            الكفاءة الختامية:
          </span>
          <HandwrittenText
            text={lesson.kafaaKhitamiya}
            settings={hwStyle}
            active={hwActive}
            defaultRole="defGreen"
            className="editable-cell leading-snug font-medium hw-scaled-body"
            editable
          />
        </div>
      )}

      {/* 3. شبكة بيانات المقطع والمورد والمركبة */}
      <div className="border border-gray-300 rounded-lg overflow-hidden mb-4">
        <table className="w-full text-right text-[12.5px] border-collapse">
          <tbody>
            <tr className="border-b border-gray-300">
              <td className={`w-28 p-2 font-extrabold border-l border-gray-300 ${theme.cellHeaderBg}`} style={{ color: cTitle }}>
                الميدان
              </td>
              <td
                className="editable-cell p-2 font-bold"
                style={{ color: cTitle }}
                contentEditable="plaintext-only"
                suppressContentEditableWarning
              >
                {lesson.midan}
              </td>
            </tr>
            <tr className="border-b border-gray-300">
              <td className="w-28 p-2 font-extrabold border-l border-gray-300 bg-gray-50" style={{ color: cTitle }}>
                المقطع التعلمي
              </td>
              <td
                className="editable-cell p-2 font-bold"
                style={{ color: cTitle }}
                contentEditable="plaintext-only"
                suppressContentEditableWarning
              >
                {lesson.maqta}
              </td>
            </tr>
            <tr className="border-b border-gray-300">
              <td className={`w-28 p-2 font-extrabold border-l border-gray-300 ${theme.cellHeaderBg}`} style={{ color: cTitle }}>
                المورد التعلمي
              </td>
              <td
                className="editable-cell p-2 font-bold"
                style={{ color: cTitle }}
                contentEditable="plaintext-only"
                suppressContentEditableWarning
              >
                {lesson.mawrid}
              </td>
            </tr>
            <tr className="border-b border-gray-300">
              <td className="w-28 p-2 font-extrabold border-l border-gray-300 bg-gray-50" style={{ color: cSub }}>
                تعلم المورد
              </td>
              <td
                className="editable-cell p-2 font-extrabold text-[14px]"
                style={{
                  color: cTitle,
                  textDecoration: hwActive ? 'underline' : undefined,
                  textDecorationColor: hwActive ? cSub : undefined,
                  textUnderlineOffset: '4px',
                }}
                contentEditable="plaintext-only"
                suppressContentEditableWarning
              >
                {lesson.ta3alom}
              </td>
            </tr>
            <tr>
              <td className={`w-28 p-2 font-extrabold border-l border-gray-300 ${theme.cellHeaderBg}`} style={{ color: cDef }}>
                مركبة الكفاءة
              </td>
              <td className="p-2 font-medium leading-snug">
                <HandwrittenText
                  text={lesson.markaba}
                  settings={hwStyle}
                  active={hwActive}
                  defaultRole="bodyBlack"
                  className="editable-cell hw-scaled-body block"
                  editable
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* 4. معايير التقويم والموارد المعرفية والوسائل */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4 text-[12.5px]">
        {/* معايير التقويم */}
        <div className={`border border-gray-300 rounded-lg p-3 bg-white ${hwActive && hwStyle.ruledLines ? 'hw-ruled-paper' : ''}`}>
          <div className="font-extrabold mb-1.5 pb-1 border-b border-gray-200" style={{ color: cSub }}>
            معايير التقويم
          </div>
          <HandwrittenText
            as="div"
            text={lesson.ma3ayirTaqwim || '• يحدد المفاهيم الأساسية\n• يحلل الظواهر العلمية بدقة\n• يقترح حلولا علمية مؤسسة'}
            settings={hwStyle}
            active={hwActive}
            defaultRole="bodyBlack"
            className="whitespace-pre-line leading-relaxed font-medium hw-scaled-body"
          />
        </div>

        {/* الموارد المعرفية والمصطلحات */}
        <div className={`border border-gray-300 rounded-lg p-3 bg-white ${hwActive && hwStyle.ruledLines ? 'hw-ruled-paper' : ''}`}>
          <div className="font-extrabold mb-1.5 pb-1 border-b border-gray-200" style={{ color: cDef }}>
            الموارد المعرفية والمصطلحات
          </div>
          <HandwrittenText
            as="p"
            text={lesson.marifa}
            settings={hwStyle}
            active={hwActive}
            defaultRole="bodyBlack"
            className="editable-cell leading-relaxed font-medium mb-1.5 hw-scaled-body"
            editable
          />
          <div className="text-[12px]" style={{ color: cTerm }}>
            <span className="font-bold underline" style={{ color: cTerm }}>المصطلحات: </span>
            <span className="font-bold">{lesson.mostalahat}</span>
          </div>
        </div>
      </div>

      {/* شريط الوسائل والمراجع والزمن الكلي */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2 p-2.5 mb-4 bg-[#f0f6fe] border border-[#cfe1f6] rounded-lg text-[12px]">
        <div>
          <span className="font-extrabold" style={{ color: cNote }}>الوسائل: </span>
          <span className="editable-cell text-gray-800" contentEditable="plaintext-only" suppressContentEditableWarning>{lesson.wasail}</span>
        </div>
        <div>
          <span className="font-extrabold" style={{ color: cNote }}>المراجع: </span>
          <span className="text-gray-800">{lesson.marajie || 'المنهاج، الوثيقة المرافقة، دليل الأستاذ'}</span>
        </div>
        <div className="text-left font-bold">
          <span className="font-extrabold" style={{ color: cSub }}>الزمن الكلي: </span>
          <span className="text-gray-900">{lesson.zamanKoli || '6 ساعات'}</span>
        </div>
      </div>

      {/* 5. سير الحصة (جدول الأنشطة وسيرورة التعلمات) */}
      <div className="mb-5">
        <div
          className="text-white font-extrabold text-[14px] px-3.5 py-1.5 rounded-t-lg text-center flex items-center justify-between"
          style={{ backgroundColor: theme.hex }}
        >
          <span>
            سير الحصة والنشاطات التعلمية {isMergedFormat ? '(نشاط الأستاذ المدمج)' : ''}
          </span>
          <span className="text-[11.5px] font-normal opacity-90">
            {isMergedFormat ? 'مخطط بناء التعلمات (بدون خانة نشاط المتعلم)' : 'مخطط بناء التعلمات'}
          </span>
        </div>

        {isMergedFormat ? (
          /* نموذج 2: المذكرة المدمجة */
          <table className="w-full border-collapse border border-gray-300 text-[12.5px] text-right">
            <thead>
              <tr className="bg-gray-100 border-b border-gray-300 text-gray-900 font-extrabold text-center">
                <th className="p-2 border-l border-gray-300 w-24">المراحل</th>
                <th className="p-2 border-l border-gray-300">نشاط الأستاذ (المهام وسيرورة بناء التعلمات)</th>
                <th className="p-2 border-l border-gray-300 w-16">الزمن</th>
                <th className="p-2 w-20">ملاحظة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-300">
              {/* مرحلة 1: الانطلاق المدمجة */}
              <tr className="bg-white">
                <td
                  className="p-2.5 font-extrabold border-l border-gray-300 align-top text-center"
                  style={{ color: cTitle, backgroundColor: `${theme.hex}10` }}
                >
                  وضعية الانطلاق
                </td>
                <td className="p-2.5 border-l border-gray-300 align-top text-gray-800 leading-relaxed">
                  <div className="mb-2">
                    <span className="font-extrabold block mb-1 text-[13px] underline" style={{ color: cSub }}>
                      تقديم الوضعية وطرح المشكل العلمي:
                    </span>
                    <HandwrittenText
                      as="div"
                      text={lesson.wadiya}
                      settings={hwStyle}
                      active={hwActive}
                      defaultRole="bodyBlack"
                      className={`editable-cell ${situationBoxClass} ${situationTextClass}`}
                      editable
                    />
                    <HandwrittenText
                      as="div"
                      text={lesson.moshkila}
                      settings={hwStyle}
                      active={hwActive}
                      defaultRole="subRed"
                      className={`editable-cell font-bold mt-1.5 p-2 rounded border border-emerald-200/50 bg-emerald-50/40 ${situationTextClass}`}
                      style={{ color: cSub }}
                      editable
                    />
                  </div>
                  <div>
                    <span className="font-bold block mb-1 text-[12.5px] underline" style={{ color: cNote }}>
                      المهمة وصياغة الفرضيات:
                    </span>
                    <HandwrittenText
                      as="div"
                      text={lesson.faradiyat}
                      settings={hwStyle}
                      active={hwActive}
                      defaultRole="bodyBlack"
                      className={`editable-cell whitespace-pre-line ${situationBoxClass} ${situationTextClass}`}
                      editable
                    />
                    <RenderTable tables={lesson.wadiyaTables || []} themeHex={theme.hex} hwStyle={hwStyle} hwActive={hwActive} />
                  </div>
                </td>
                <td className="p-2.5 border-l border-gray-300 align-top text-center font-bold text-gray-700">
                  10 د
                </td>
                <td className="p-2.5 align-top text-center text-[11px] font-bold" style={{ color: cNote }}>
                  جماعي
                </td>
              </tr>

              {/* مرحلة 2: البحث والتقصي المدمجة */}
              {lesson.anshita.map((activity, idx) => {
                const isSelected = activeActivities[idx] !== false;
                if (!isSelected && !editable) return null;

                return (
                  <tr
                    key={idx}
                    className={`transition ${isSelected ? 'bg-white' : 'bg-gray-50 opacity-40 print:hidden'}`}
                  >
                    <td className="p-2.5 font-bold text-gray-900 border-l border-gray-300 bg-gray-50 align-top text-center">
                      {editable && (
                        <div className="print:hidden mb-1">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => onToggleActivity(idx)}
                            style={{ accentColor: theme.hex }}
                            className="cursor-pointer"
                            title="تضمين في الطباعة"
                          />
                        </div>
                      )}
                      <span className="text-[12px] font-extrabold block mb-1" style={{ color: cTitle }}>
                        مرحلة البحث والتقصي
                      </span>
                      <span className="text-[11px] font-bold block mt-0.5" style={{ color: cSub }}>
                        نشاط {idx + 1}
                      </span>
                    </td>
                    <td className="p-2.5 border-l border-gray-300 align-top text-gray-800 leading-relaxed">
                      <div
                        className="editable-cell font-extrabold mb-1.5 text-[13.5px] pb-1 border-b border-gray-200"
                        style={{ color: cTitle }}
                        contentEditable="plaintext-only"
                        suppressContentEditableWarning
                      >
                        {activity.title}
                      </div>
                      <div className="mb-2">
                        <span className="font-bold text-[12.5px] block mb-0.5 underline" style={{ color: cSub }}>
                          المهمة والتعليمات المسندة:
                        </span>
                        <HandwrittenText
                          as="p"
                          text={activity.asila}
                          settings={hwStyle}
                          active={hwActive}
                          defaultRole="bodyBlack"
                          className={`editable-cell font-medium bg-gray-50/70 p-2 rounded border border-gray-200 leading-relaxed hw-scaled-body ${hwActive && hwStyle.ruledLines ? 'hw-ruled-paper' : ''}`}
                          editable
                        />
                      </div>
                      <div>
                        <span className="font-bold text-[12.5px] block mb-0.5 underline" style={{ color: cDef }}>
                          المنتوج والاستجابة المنتظرة:
                        </span>
                        <HandwrittenText
                          as="p"
                          text={activity.ajwiba}
                          settings={hwStyle}
                          active={hwActive}
                          defaultRole="bodyBlack"
                          className={`editable-cell font-medium p-2 rounded border leading-relaxed hw-scaled-body ${theme.boxBg} ${hwActive && hwStyle.ruledLines ? 'hw-ruled-paper' : ''}`}
                          editable
                        />
                        <RenderTable tables={activity.tables || []} themeHex={theme.hex} hwStyle={hwStyle} hwActive={hwActive} />
                      </div>
                    </td>
                    <td className="p-2.5 border-l border-gray-300 align-top text-center font-bold text-gray-700">
                      {activity.zaman || '25 د'}
                    </td>
                    <td className="p-2.5 align-top text-center text-[11px] font-bold" style={{ color: cNote }}>
                      {activity.mola7adha || 'أفواج'}
                    </td>
                  </tr>
                );
              })}

              {/* مرحلة 3: إرساء الموارد المدمجة */}
              <tr className="bg-white">
                <td
                  className="p-2.5 font-extrabold border-l border-gray-300 align-top text-center"
                  style={{ color: cDef, backgroundColor: `${theme.hex}10` }}
                >
                  إرساء الموارد
                </td>
                <td className="p-2.5 border-l border-gray-300 align-top text-gray-800 leading-relaxed">
                  <div className="mb-2 text-[12px] font-bold bg-gray-50 p-2 rounded border border-gray-200" style={{ color: cNote }}>
                    <span className="font-extrabold underline" style={{ color: cSub }}>توجيه الأستاذ: </span>
                    {lesson.ustadhNashat?.irsae || 'يوجه المناقشة لتلخيص المكتسبات، وتنسيق الإجابات وهيكلة المفاهيم لبناء الحصيلة المعرفية المشتركة للمورد.'}
                  </div>
                  <div className="font-extrabold mb-1.5 flex items-center gap-1.5 text-[13px] underline" style={{ color: cDef }}>
                    <span>الحصيلة المعرفية والمفاهيمية المهيكلة (إرساء الموارد):</span>
                  </div>
                  <HandwrittenText
                    as="div"
                    text={lesson.irsae}
                    settings={hwStyle}
                    active={hwActive}
                    defaultRole="defGreen"
                    className={`editable-cell font-medium leading-relaxed p-3 rounded-lg border shadow-2xs whitespace-pre-line hw-scaled-body ${theme.boxBg} ${hwActive && hwStyle.ruledLines ? 'hw-ruled-paper' : ''}`}
                    editable
                  />
                  <RenderTable tables={lesson.irsaeTables || []} themeHex={theme.hex} hwStyle={hwStyle} hwActive={hwActive} />
                </td>
                <td className="p-2.5 border-l border-gray-300 align-top text-center font-bold text-gray-700">
                  15 د
                </td>
                <td className="p-2.5 align-top text-center text-[11px] font-bold" style={{ color: cNote }}>
                  فردي / كراس
                </td>
              </tr>

              {/* مرحلة 4: تقويم الموارد المدمجة */}
              <tr className="bg-white">
                <td
                  className="p-2.5 font-extrabold border-l border-gray-300 align-top text-center bg-gray-50"
                  style={{ color: cNote }}
                >
                  تقويم الموارد
                </td>
                <td className="p-2.5 border-l border-gray-300 align-top text-gray-800 leading-relaxed">
                  <div className="mb-1 text-[12px] font-medium" style={{ color: cNote }}>
                    {lesson.ustadhNashat?.taqwim || 'يطرح تمرين تقويمي لقياس مدى تحقق معايير الكفاءة والتحكم في المورد.'}
                  </div>
                  <div className="font-bold mb-1 text-[12.5px] underline" style={{ color: cSub }}>المهمة التقويمية والتحكم:</div>
                  <HandwrittenText
                    as="div"
                    text={lesson.taqwim}
                    settings={hwStyle}
                    active={hwActive}
                    defaultRole="bodyBlack"
                    className={`editable-cell leading-relaxed bg-gray-50 p-2 rounded border border-gray-200 hw-scaled-body ${hwActive && hwStyle.ruledLines ? 'hw-ruled-paper' : ''}`}
                    editable
                  />
                  <RenderTable tables={lesson.taqwimTables || []} themeHex={theme.hex} hwStyle={hwStyle} hwActive={hwActive} />
                </td>
                <td className="p-2.5 border-l border-gray-300 align-top text-center font-bold text-gray-700">
                  10 د
                </td>
                <td className="p-2.5 align-top text-center text-[11px] font-bold" style={{ color: cNote }}>
                  تقويم تكويني
                </td>
              </tr>
            </tbody>
          </table>
        ) : (
          /* نموذج 1: المذكرة المفصلة (عمودان للأستاذ والمتعلم) */
          <table className="w-full border-collapse border border-gray-300 text-[12.5px] text-right">
            <thead>
              <tr className="bg-gray-100 border-b border-gray-300 text-gray-900 font-extrabold text-center">
                <th className="p-2 border-l border-gray-300 w-24">المراحل</th>
                <th className="p-2 border-l border-gray-300">نشاط الأستاذ</th>
                <th className="p-2 border-l border-gray-300">نشاط المتعلم</th>
                <th className="p-2 border-l border-gray-300 w-16">الزمن</th>
                <th className="p-2 w-20">ملاحظة</th>
              </tr>
            </thead>
            <tbody className="divide-y border-gray-300">
              {/* مرحلة 1: الانطلاق */}
              <tr className="bg-white">
                <td
                  className="p-2.5 font-extrabold border-l border-gray-300 align-top text-center"
                  style={{ color: cTitle, backgroundColor: `${theme.hex}10` }}
                >
                  وضعية الانطلاق
                </td>
                <td className="p-2.5 border-l border-gray-300 align-top text-gray-800 leading-relaxed font-medium">
                  {lesson.ustadhNashat?.inilitaq ? (
                    <HandwrittenText text={lesson.ustadhNashat.inilitaq} settings={hwStyle} active={hwActive} defaultRole="bodyBlack" className="hw-scaled-body" />
                  ) : (
                    <div>
                      <div className="font-bold mb-1 text-[13px] underline" style={{ color: cSub }}>تقديم الوضعية وطرح المشكل العلمي:</div>
                      <HandwrittenText
                        as="div"
                        text={lesson.wadiya}
                        settings={hwStyle}
                        active={hwActive}
                        defaultRole="bodyBlack"
                        className={`editable-cell ${situationBoxClass} ${situationTextClass}`}
                        editable
                      />
                      <HandwrittenText
                        as="div"
                        text={lesson.moshkila}
                        settings={hwStyle}
                        active={hwActive}
                        defaultRole="subRed"
                        className={`editable-cell font-bold mt-1.5 p-2 rounded border border-emerald-200/50 bg-emerald-50/40 ${situationTextClass}`}
                        style={{ color: cSub }}
                        editable
                      />
                    </div>
                  )}
                </td>
                <td className="p-2.5 border-l border-gray-300 align-top text-gray-800 leading-relaxed font-medium">
                  {lesson.mutaalimNashat?.inilitaq ? (
                    <HandwrittenText text={lesson.mutaalimNashat.inilitaq} settings={hwStyle} active={hwActive} defaultRole="bodyBlack" className="hw-scaled-body" />
                  ) : (
                    <div>
                      <div className="font-bold mb-1 text-[12.5px] underline" style={{ color: cNote }}>الملاحظة وصياغة الفرضيات:</div>
                      <HandwrittenText
                        as="div"
                        text={lesson.faradiyat}
                        settings={hwStyle}
                        active={hwActive}
                        defaultRole="bodyBlack"
                        className={`editable-cell whitespace-pre-line ${situationBoxClass} ${situationTextClass}`}
                        editable
                      />
                      <RenderTable tables={lesson.wadiyaTables || []} themeHex={theme.hex} hwStyle={hwStyle} hwActive={hwActive} />
                    </div>
                  )}
                </td>
                <td className="p-2.5 border-l border-gray-300 align-top text-center font-bold text-gray-700">
                  10 د
                </td>
                <td className="p-2.5 align-top text-center text-[11px] font-bold" style={{ color: cNote }}>
                  جماعي
                </td>
              </tr>

              {/* مرحلة 2: البحث والتقصي */}
              {lesson.anshita.map((activity, idx) => {
                const isSelected = activeActivities[idx] !== false;
                if (!isSelected && !editable) return null;

                return (
                  <tr
                    key={idx}
                    className={`transition ${isSelected ? 'bg-white' : 'bg-gray-50 opacity-40 print:hidden'}`}
                  >
                    <td className="p-2.5 font-bold text-gray-900 border-l border-gray-300 bg-gray-50 align-top text-center">
                      {editable && (
                        <div className="print:hidden mb-1">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => onToggleActivity(idx)}
                            style={{ accentColor: theme.hex }}
                            className="cursor-pointer"
                            title="تضمين في الطباعة"
                          />
                        </div>
                      )}
                      <span className="text-[12px] font-extrabold block mb-1" style={{ color: cTitle }}>
                        مرحلة البحث والتقصي
                      </span>
                      <span className="text-[11px] font-bold block mt-0.5" style={{ color: cSub }}>
                        نشاط {idx + 1}
                      </span>
                    </td>
                    <td className="p-2.5 border-l border-gray-300 align-top text-gray-800 leading-relaxed">
                      <div
                        className="editable-cell font-extrabold mb-1 text-[13px]"
                        style={{ color: cTitle }}
                        contentEditable="plaintext-only"
                        suppressContentEditableWarning
                      >
                        {activity.title}
                      </div>
                      <div className="font-bold text-[12px] mb-0.5 underline" style={{ color: cSub }}>المهمة والتعليمات:</div>
                      <HandwrittenText
                        as="p"
                        text={activity.asila}
                        settings={hwStyle}
                        active={hwActive}
                        defaultRole="bodyBlack"
                        className="editable-cell font-medium hw-scaled-body"
                        editable
                      />
                    </td>
                    <td className="p-2.5 border-l border-gray-300 align-top text-gray-800 leading-relaxed font-medium">
                      <div className="font-bold text-[12px] mb-0.5 underline" style={{ color: cDef }}>الاستجابة والمنتوج المنتظر:</div>
                      <HandwrittenText
                        as="p"
                        text={activity.ajwiba}
                        settings={hwStyle}
                        active={hwActive}
                        defaultRole="bodyBlack"
                        className="editable-cell leading-relaxed hw-scaled-body"
                        editable
                      />
                      <RenderTable tables={activity.tables || []} themeHex={theme.hex} hwStyle={hwStyle} hwActive={hwActive} />
                    </td>
                    <td className="p-2.5 border-l border-gray-300 align-top text-center font-bold text-gray-700">
                      {activity.zaman || '25 د'}
                    </td>
                    <td className="p-2.5 align-top text-center text-[11px] font-bold" style={{ color: cNote }}>
                      {activity.mola7adha || 'أفواج'}
                    </td>
                  </tr>
                );
              })}

              {/* مرحلة 3: إرساء الموارد */}
              <tr className="bg-white">
                <td
                  className="p-2.5 font-extrabold border-l border-gray-300 align-top text-center"
                  style={{ color: cDef, backgroundColor: `${theme.hex}10` }}
                >
                  إرساء الموارد
                </td>
                <td className="p-2.5 border-l border-gray-300 align-top text-gray-800 leading-relaxed font-medium">
                  <div className="font-bold mb-1 underline" style={{ color: cSub }}>توجيه وهيكلة التعلمات:</div>
                  <HandwrittenText
                    as="p"
                    text={lesson.ustadhNashat?.irsae || 'يوجه المناقشة لتلخيص المكتسبات، وتنسيق الإجابات وهيكلة المفاهيم لبناء الحصيلة المعرفية المشتركة للمورد.'}
                    settings={hwStyle}
                    active={hwActive}
                    defaultRole="bodyBlack"
                    className="leading-relaxed hw-scaled-body"
                  />
                </td>
                <td className="p-2.5 border-l border-gray-300 align-top text-gray-800 leading-relaxed">
                  <div className="text-[12px] font-bold mb-1.5 pb-1 border-b border-gray-200" style={{ color: cNote }}>
                    <span className="font-extrabold underline" style={{ color: cSub }}>دور المتعلم: </span>
                    {lesson.mutaalimNashat?.irsae || 'يشارك بنشاط في استخلاص النتائج وصياغة المفاهيم، ويدون حصيلة إرساء المورد في كراسه.'}
                  </div>
                  <div className="font-extrabold mb-1 text-[12.5px] flex items-center gap-1 underline" style={{ color: cDef }}>
                    <span>📌</span>
                    <span>الحصيلة المعرفية والمفاهيم المستخلصة (إرساء الموارد):</span>
                  </div>
                  <HandwrittenText
                    as="div"
                    text={lesson.irsae}
                    settings={hwStyle}
                    active={hwActive}
                    defaultRole="defGreen"
                    className={`editable-cell font-medium leading-relaxed p-2.5 rounded-lg border shadow-2xs whitespace-pre-line text-[12.5px] hw-scaled-body ${theme.boxBg} ${hwActive && hwStyle.ruledLines ? 'hw-ruled-paper' : ''}`}
                    editable
                  />
                  <RenderTable tables={lesson.irsaeTables || []} themeHex={theme.hex} hwStyle={hwStyle} hwActive={hwActive} />
                </td>
                <td className="p-2.5 border-l border-gray-300 align-top text-center font-bold text-gray-700">
                  15 د
                </td>
                <td className="p-2.5 align-top text-center text-[11px] font-bold" style={{ color: cNote }}>
                  فردي / كراس
                </td>
              </tr>

              {/* مرحلة 4: تقويم الموارد */}
              <tr className="bg-white">
                <td
                  className="p-2.5 font-extrabold border-l border-gray-300 bg-gray-50 align-top text-center"
                  style={{ color: cNote }}
                >
                  تقويم الموارد
                </td>
                <td className="p-2.5 border-l border-gray-300 align-top text-gray-800 leading-relaxed font-medium">
                  <HandwrittenText
                    as="span"
                    text={lesson.ustadhNashat?.taqwim || 'يطرح تمرين تقويمي لقياس مدى تحقق معايير الكفاءة والتحكم في المورد.'}
                    settings={hwStyle}
                    active={hwActive}
                    defaultRole="bodyBlack"
                    className="hw-scaled-body"
                  />
                </td>
                <td className="p-2.5 border-l border-gray-300 align-top text-gray-800 leading-relaxed font-medium">
                  <div className="font-bold mb-0.5 underline" style={{ color: cNote }}>تطبيق وتحكم:</div>
                  <HandwrittenText
                    as="div"
                    text={lesson.taqwim}
                    settings={hwStyle}
                    active={hwActive}
                    defaultRole="bodyBlack"
                    className="editable-cell leading-relaxed hw-scaled-body"
                    editable
                  />
                  <RenderTable tables={lesson.taqwimTables || []} themeHex={theme.hex} hwStyle={hwStyle} hwActive={hwActive} />
                </td>
                <td className="p-2.5 border-l border-gray-300 align-top text-center font-bold text-gray-700">
                  10 د
                </td>
                <td className="p-2.5 align-top text-center text-[11px] font-bold" style={{ color: cNote }}>
                  تقويم تكويني
                </td>
              </tr>
            </tbody>
          </table>
        )}
      </div>

      {/* 5.5. الرسومات والسندات العلمية المرفقة بالمذكرة */}
      {((lesson.diagrams && lesson.diagrams.length > 0) || lesson.diagramSvg || lesson.diagram) && (
        <div
          className="memo-diagram-block mt-6 p-4 rounded-xl border border-[#cfe1f6] bg-[#f0f6fe]/80 print:border-gray-400 print:bg-white page-break-inside-avoid break-inside-avoid"
          style={{ position: 'relative', top: 'auto', bottom: 'auto', transform: 'none', float: 'none', clear: 'both' }}
          data-pdf-keep="true"
        >
          <div className="flex items-center justify-between gap-2 mb-3 pb-2 border-b border-gray-200">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cTitle }}></span>
              <span className="font-extrabold text-[13px]" style={{ color: cTitle }}>
                السندات العلمية والرسومات التخطيطية للمورد
              </span>
            </div>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white border border-gray-200 text-gray-600 print:hidden">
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
                  <div className="w-full flex flex-col items-center justify-center p-2 bg-white rounded-lg border border-gray-200 mb-2 shadow-2xs">
                    <img
                      src={diagram.imageUrl}
                      alt={diagram.title || 'صورة السند العلمي'}
                      className="max-w-full max-h-[340px] object-contain mx-auto rounded"
                    />
                  </div>
                )}
                {diagram.svg && (
                  <div
                    className="memo-diagram-canvas w-full flex items-center justify-center p-2 bg-white rounded-lg border border-gray-200 overflow-x-auto shadow-2xs"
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
      <div className="mt-8 pt-4 border-t-2 border-gray-300 flex flex-col sm:flex-row items-center justify-between gap-4 sm:gap-2 page-break-inside-avoid break-inside-avoid">
        <div className="text-right flex items-center gap-4">
          <div>
            <div className="font-extrabold text-[13px] text-gray-800 mb-0.5">
              ختم وتأشيرة الأستاذ:
            </div>
            <div className="text-[12px] text-gray-700 font-bold">
              الأستاذ(ة): <span className="text-gray-900">{config.teacherName || 'أستاذ المادة'}</span>
            </div>
            <div className="text-[11px] text-gray-500 font-medium">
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

        <div className="memo-page-number text-center font-bold text-[12.5px] text-gray-500 editable-cell print:hidden" contentEditable="plaintext-only" suppressContentEditableWarning>الصفحة 1 / 1</div>

        <div className="text-left">
          <div className="font-extrabold text-[13px] text-gray-800 mb-1 text-center sm:text-left">
            تأشيرة الإدارة / المفتش:
          </div>
          <div className="w-32 h-16 border border-dashed border-gray-300 rounded-lg flex items-center justify-center text-[10.5px] text-gray-400">
            تاريخ والتأشيرة
          </div>
        </div>
      </div>
    </div>
  );
};
