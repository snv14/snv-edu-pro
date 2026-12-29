import React from 'react';
import type { DailyLogSheetProps } from './DailyLogSheetTemplate';
import type { LogEntry } from './DailyLogbook';
import { splitLogbookTime } from '../utils/logbookPageTemplate';
import { useHandwritingStyle } from '../hooks/useHandwritingStyle';
import {
  formatSemanticHtml,
  getEffectiveExportFontFamily,
  isHandwritingActiveFor,
} from '../services/handwritingStyle';
import { sanitizeRichText } from '../utils/sanitizeHtml';
import { hasStructuredLogbookContent } from '../utils/logbookLessonContent';

/** An editable interpretation of the teacher's striped, ruled page. */
export const TealLogSheetTemplate: React.FC<DailyLogSheetProps> = ({
  pageRows, allRows, pageIndex, totalPages, pageOffset = 0, pageDimensions, buildHierarchicalContent,
  findPreviousComparableCurriculumRow, formatLogbookDateLabel, onUpdateRow, onEditRow,
  idPrefix = 'teal-page-content',
}) => {
  const { settings: hwStyle } = useHandwritingStyle();
  const hwActive = isHandwritingActiveFor('logbook', hwStyle);
  const pageFontFamily = getEffectiveExportFontFamily('pdf', hwStyle, 'logbook');

  const saveText = (event: React.FocusEvent<HTMLElement>, row: LogEntry, field: 'content' | 'note') => {
    if ((row as any).__isSplitChunk) return;
    const value = event.currentTarget.innerText.trim();
    if (onUpdateRow && value !== event.currentTarget.dataset.originalText) {
      onUpdateRow(row.id, field === 'content' ? { content: value, manualContent: value } : { note: value });
    }
  };
  const focus = (event: React.FocusEvent<HTMLElement>) => { event.currentTarget.dataset.originalText = event.currentTarget.innerText.trim(); };
  const rule = 'border-l border-b border-[#86bec3] px-1 py-1 align-top';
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
    <div id={`${idPrefix}-${pageIndex}`} data-preview-export-page="true" data-logbook-content-page="true"
      onPaste={handlePlainTextPaste}
      className={`print-page logbook-content-page teal-logbook-page page-sheet page-sheet--logbook-teal ${hwActive ? 'hw-notebook-scope' : ''} relative mx-auto mb-6 overflow-hidden text-zinc-900`}
      style={{ width: `${pageDimensions.w}mm`, height: `${pageDimensions.h}mm`, minHeight: `${pageDimensions.h}mm`, maxWidth: '100%', direction: 'rtl', fontFamily: pageFontFamily }}>
      <style>{`[data-teal-logbook-entry="true"] > td { padding-top: 2px !important; padding-bottom: 2px !important; line-height: 1.3 !important; }`}</style>
      <svg aria-hidden="true" viewBox="0 0 1200 850" preserveAspectRatio="none" style={{position:'absolute', inset:0, width:'100%', height:'100%', pointerEvents:'none'}}>
        <defs><pattern id={`teal-stripes-${idPrefix}-${pageIndex}`} patternUnits="userSpaceOnUse" width="110" height="110" patternTransform="rotate(45)">
          <rect width="110" height="110" fill="#f6fafb"/><rect width="36" height="110" fill="#c8eaed"/><rect x="55" width="24" height="110" fill="#91c6cb"/>
        </pattern></defs>
        <rect width="1200" height="850" fill={`url(#teal-stripes-${idPrefix}-${pageIndex})`}/>
      </svg>
      <div className="relative h-full flex flex-col" style={{padding:'3%'}}>
        <div className="flex justify-between gap-4 px-3 pb-1 text-[11px] font-bold text-zinc-900 shrink-0">
          <span className="bg-white border-2 border-[#76acb1] rounded-full px-3.5 py-0.5">التاريخ: ........................</span>
          <span className="bg-white border-2 border-[#76acb1] rounded-full px-3.5 py-0.5">الموافق لـ: ........................</span>
        </div>
        <div className="flex-1 min-h-0 flex flex-col rounded-md border-2 border-[#8ac1c5] overflow-hidden bg-[#f9fcfc]">
          <table className="w-full border-collapse table-fixed text-[10px] leading-[1.42]" aria-label="نموذج الدفتر المخطط">
            <colgroup><col style={{width:'13%'}}/><col style={{width:'5%'}}/><col style={{width:'5%'}}/><col style={{width:'9%'}}/><col style={{width:'47%'}}/><col style={{width:'21%'}}/></colgroup>
            <thead className="bg-[#deeff1] text-[11px] text-black table-header-group">
              <tr><th rowSpan={2} className={rule}>التاريخ<br/><span className="text-[9px]">من　　إلى</span></th><th colSpan={2} className={rule}>الوقت</th><th rowSpan={2} className={rule}>القسم</th><th rowSpan={2} className={rule}>سير الحصة و الأنشطة</th><th rowSpan={2} className="border-b border-[#86bec3]">ملاحظات</th></tr>
              <tr><th className={rule}>من</th><th className={rule}>إلى</th></tr>
            </thead>
            <tbody>{pageRows.map(row => {
              const previous = findPreviousComparableCurriculumRow(allRows, allRows.findIndex(item => item.id === row.id), row);
              const html = formatSemanticHtml(
                buildHierarchicalContent(row, previous),
                hwActive ? hwStyle : { ...hwStyle, enabled: false },
                { allowUTags: true }
              );
              const noteHtml = formatSemanticHtml(
                row.note || '',
                hwActive ? hwStyle : { ...hwStyle, enabled: false },
                { defaultRole: 'noteOrange', allowUTags: false }
              );
              const [from, to] = splitLogbookTime(row.time);
              const canEditContent = !(row as any).__isSplitChunk && !hasStructuredLogbookContent(row);
              return <tr key={row.id} data-teal-logbook-entry="true" className="break-inside-avoid">
                <td className={`${rule} text-center`}><div>{row.dayName}</div><div dir="ltr">{(row.dateStr || '').split('/').map(d => formatLogbookDateLabel(d.trim())).join(' / ')}</div></td>
                <td className={`${rule} text-center`} dir="ltr">{from}</td><td className={`${rule} text-center`} dir="ltr">{to}</td>
                <td className={`${rule} text-center font-bold`}>{row.section}</td>
                <td className={rule}>
                  <div
                    className={`${hwActive ? 'hw-scaled-body' : ''} text-right whitespace-pre-line outline-none focus:bg-teal-50 ${canEditContent ? 'cursor-text' : 'cursor-default'}`}
                    contentEditable={canEditContent ? 'plaintext-only' : false}
                    suppressContentEditableWarning
                    onFocus={canEditContent ? focus : undefined}
                    onBlur={canEditContent ? e => saveText(e, row, 'content') : undefined}
                    dangerouslySetInnerHTML={{__html: sanitizeRichText(html)}}
                  />
                  {onEditRow && !(row as any).__isSplitChunk && (
                    <button type="button" onClick={() => onEditRow(row)} className="no-print mt-1 rounded-md border border-teal-200 bg-white px-2 py-0.5 text-[9px] font-bold text-teal-800 hover:bg-teal-50">تعديل الحصة</button>
                  )}
                </td>
                <td className={`border-b border-[#86bec3] px-1 py-1 text-right align-top whitespace-pre-line outline-none focus:bg-teal-50 ${hwActive ? 'hw-scaled-body' : ''}`} contentEditable={(row as any).__isSplitChunk ? false : 'plaintext-only'} suppressContentEditableWarning onFocus={focus} onBlur={e => saveText(e, row, 'note')} dangerouslySetInnerHTML={{__html: sanitizeRichText(noteHtml)}} />
              </tr>;
            })}</tbody>
          </table>
          <div className="flex-1 min-h-[24px]" aria-hidden="true">
            <svg width="100%" height="100%" preserveAspectRatio="none">
              <defs><pattern id={`teal-dots-${idPrefix}-${pageIndex}`} width="5" height="22" patternUnits="userSpaceOnUse"><circle cx="1" cy="19" r="0.75" fill="#425f62" /></pattern></defs>
              <rect width="100%" height="100%" fill={`url(#teal-dots-${idPrefix}-${pageIndex})`} />
              {[21, 68, 77, 82, 87].map(position => <line key={position} x1={`${position}%`} x2={`${position}%`} y1="0" y2="100%" stroke="#86bec3" strokeWidth="1" />)}
            </svg>
          </div>
        </div>
        <div className="flex justify-between items-center px-6 pt-1 font-bold text-[10.5px] text-black shrink-0">
          <span>المدير(ة)</span>
          <span>الأستاذ(ة)</span>
          <span className="bg-white/90 border border-[#76acb1] text-[#255960] px-2.5 py-0 rounded-full text-[9.5px]">صفحة {pageIndex + pageOffset + 1} من {totalPages}</span>
          <span>المفتش(ة)</span>
        </div>
      </div>
    </div>
  );
};
