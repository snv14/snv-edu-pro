import React, { useEffect, useRef } from 'react';
import { X, Printer, Download } from 'lucide-react';
import { LessonMemo, MemoConfig } from '../types';
import { useHandwritingStyle } from '../hooks/useHandwritingStyle';
import { HANDWRITING_FONTS, isHandwritingActiveFor } from '../services/handwritingStyle';

interface PreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  lesson: LessonMemo | null;
  config: MemoConfig;
  activeActivities: boolean[];
  onPrint: () => void;
  onExportWord: () => void;
  onDirectPrint?: () => void;
}

export const PreviewModal: React.FC<PreviewModalProps> = ({
  isOpen,
  onClose,
  lesson,
  config,
  onPrint,
  onExportWord,
  onDirectPrint,
}) => {
  
  const previewRef = useRef<HTMLDivElement>(null);
  const { settings: hwStyle } = useHandwritingStyle();
  const hwActive = isHandwritingActiveFor('memos', hwStyle);
  const previewFont = hwActive
    ? (HANDWRITING_FONTS[hwStyle.fontId] || HANDWRITING_FONTS.playpen).cssFamily
    : HANDWRITING_FONTS.cairo.cssFamily;

  useEffect(() => {
    if (isOpen && previewRef.current) {
      // Find the first memo-paper on the page (the main one)
      const original = document.getElementById('memo-paper');
      if (original) {
        // نسخ عُقد DOM مباشرة بدل إعادة تحليل innerHTML (يتجنب ثغرات mXSS عند إعادة التحليل).
        previewRef.current.replaceChildren(...Array.from(original.childNodes, (node) => node.cloneNode(true)));
        previewRef.current.querySelectorAll('script').forEach((node) => node.remove());
        
        // Remove contentEditable from the cloned version
        const editables = previewRef.current.querySelectorAll('[contenteditable]');
        editables.forEach(el => {
          el.removeAttribute('contenteditable');
          el.removeAttribute('suppresscontenteditablewarning');
          // Also remove outline styles if they were applied directly, though they shouldn't be
          el.classList.remove('editable-cell');
        });
      }
    }
  }, [isOpen]);

  if (!isOpen) return null;


  return (
    <div
      id="preview-modal"
      className="print:hidden fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 md:p-6 z-50 overflow-y-auto"
      dir="rtl"
    >
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden border border-gray-200 animate-in fade-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-[#fafafa]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#c2185b] flex items-center justify-center text-white font-bold text-[14px]">
              ط
            </div>
            <div>
              <h2 className="font-extrabold text-[16px] text-gray-900">
                معاينة المذكرة قبل الطباعة والتصدير
              </h2>
              <p className="text-[12px] text-gray-500">
                {config.level === '4am'
                  ? 'السنة الرابعة متوسط'
                  : config.level === '3am'
                  ? 'السنة الثالثة متوسط'
                  : config.level === '2am'
                  ? 'السنة الثانية متوسط'
                  : 'السنة الأولى متوسط'}{' '}
                — {lesson?.ta3alom}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 flex-wrap justify-end">
            <button
              id="modal-btn-direct-print"
              type="button"
              onClick={() => {
                if (onDirectPrint) onDirectPrint();
                else window.print();
              }}
              className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg bg-gray-900 text-white text-[11px] sm:text-[13px] font-bold hover:bg-gray-800 shadow-sm transition cursor-pointer"
              title="طباعة عبر نافذة المتصفح المباشرة"
            >
              <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>طباعة</span>
            </button>
            <button
              id="modal-btn-print"
              type="button"
              onClick={onPrint}
              className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg bg-[#c2185b] text-white text-[11px] sm:text-[13px] font-bold hover:bg-[#ad1457] shadow-sm transition cursor-pointer"
              title="توليد وتحميل ملف PDF حقيقي"
            >
              <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>PDF</span>
            </button>
            <button
              id="modal-btn-word"
              type="button"
              onClick={onExportWord}
              className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg bg-blue-600 text-white text-[11px] sm:text-[13px] font-bold hover:bg-blue-700 shadow-sm transition cursor-pointer"
              title="تصدير كملف Word قابل للتعديل"
            >
              <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>Word</span>
            </button>
            <button
              id="modal-btn-close"
              type="button"
              onClick={onClose}
              className="p-1.5 sm:p-2 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer"
              title="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 md:p-8 overflow-y-auto page-desk page-desk--memo-preview flex-1">
          <div className="page-sheet-outer-preview mx-auto max-w-[900px]">
            
            <div
              ref={previewRef}
              className={`${hwActive ? 'hw-notebook-scope' : ''} page-sheet page-sheet--memo-preview text-gray-900 mx-auto p-7 md:p-9 max-w-[960px] leading-relaxed text-[13.5px]`}
              style={{ fontFamily: previewFont }}
            >
              {/* Cloned content will be injected here */}
            </div>

          </div>
        </div>
      </div>
    </div>
  );
};
