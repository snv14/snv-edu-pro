import React from 'react';
import { Table as TableIcon, X, Printer, Save, Download, FileText } from 'lucide-react';

/**
 * محرر استعمال الزمن الرسمي (نافذة كاملة). نُقل من DailyLogbook دون تغيير في المنطق أو التخطيط.
 * الحالة والمعالجات تبقى عند المالك، وتُمرَّر هنا كخصائص.
 */
export interface TimetableEditorModalProps {
  [key: string]: any;
}

export const TimetableEditorModal: React.FC<TimetableEditorModalProps> = (props) => {
  const { config, WEEK_DAYS, levelColors, detectLevelFromSection, assignedLevels, assignedSectionsList, gridRows, handleExportTimetablePdf, handleExportTimetableWord, handlePrintTimetable, handleSaveTimetable, isPeriodsEditable, isTimetableModalOpen, level, levelStats, school, sections, setIsPeriodsEditable, setIsSetupPanelOpen, setIsTimetableModalOpen, slots, teacher, text, totalFilledTimetableSlots, wilaya } = props;
  return (
      <div className="timetable-print-root fixed inset-0 z-[110] flex flex-col bg-[#1f2937]/90 backdrop-blur-sm print:bg-white print:p-0 print:m-0" dir="rtl">
        {/* Top Bar (hidden during print) */}
        <div className="no-print h-[56px] bg-[#111827] border-b border-zinc-700 flex items-center justify-between px-4 md:px-6 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-700 text-white grid place-items-center font-extrabold text-[14px]">
              <TableIcon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-white font-extrabold text-[14px]">
                جدول استعمال الزمن الأسبوعي للأستاذ
              </h3>
              <p className="text-zinc-400 text-[11px]">
                الوثيقة الرسمية المنظمة للحصص • {totalFilledTimetableSlots} حصة أسبوعياً
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setIsTimetableModalOpen(false);
                setIsSetupPanelOpen(true);
              }}
              className="inline-flex items-center gap-1.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 px-3.5 py-1.5 rounded-full text-[11px] font-black shadow-sm transition cursor-pointer"
              title="فتح محرر استعمال الزمن لتعديل الأقسام والأفواج"
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span>تعديل الأقسام والجدول</span>
            </button>
            <button
              type="button"
              onClick={() => setIsPeriodsEditable((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold shadow-sm transition cursor-pointer border ${isPeriodsEditable ? 'bg-amber-500 hover:bg-amber-400 text-zinc-900 border-amber-300' : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-600'}`}
              title="إظهار أو إخفاء أزرار إضافة وحذف الفترات"
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span>{isPeriodsEditable ? 'إنهاء تعديل الفترات' : 'تعديل الفترات'}</span>
            </button>
            <button
              type="button"
              onClick={handleSaveTimetable}
              className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-1.5 rounded-full text-[11px] font-black shadow-sm transition cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>حفظ استعمال الزمن</span>
            </button>
            <button
              type="button"
              onClick={handlePrintTimetable}
              className="inline-flex items-center gap-1.5 bg-white hover:bg-zinc-100 text-[#164b8b] px-3.5 py-1.5 rounded-full text-[11px] font-bold shadow-sm transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>طباعة</span>
            </button>
            <button
              type="button"
              onClick={handleExportTimetablePdf}
              className="inline-flex items-center gap-1.5 bg-[#1f6fc9] hover:bg-[#1a5aa8] text-white px-3.5 py-1.5 rounded-full text-[11px] font-bold shadow-sm transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تحميل PDF</span>
            </button>
            <button
              type="button"
              onClick={handleExportTimetableWord}
              className="inline-flex items-center gap-1.5 bg-blue-700 hover:bg-blue-800 text-white px-3.5 py-1.5 rounded-full text-[11px] font-bold shadow-sm transition cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>تحميل Word</span>
            </button>
            <button
              type="button"
              onClick={() => setIsTimetableModalOpen(false)}
              className="w-8 h-8 grid place-items-center bg-zinc-700 hover:bg-zinc-600 text-white rounded-full transition cursor-pointer mr-2"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Timetable Document Sheet */}
        <div className="flex-1 overflow-auto p-4 md:p-8 flex justify-center bg-[#1f2937] print:p-0 print:bg-white">
          <div
            id="official-printable-timetable"
            className="bg-white shadow-[0_25px_80px_rgba(0,0,0,0.5)] rounded-[2px] p-8 w-[297mm] min-h-[210mm] max-w-full print:shadow-none print:w-full print:min-h-0 print:p-6 text-zinc-900 flex flex-col justify-between border border-zinc-200"
          >
            <div>
              {/* Algerian Top Flag Bar */}
              <div className="h-1.5 flex -mx-[2px] mb-4">
                <div className="flex-1 bg-[#006233]" />
                <div className="flex-1 bg-[#D21034]" />
              </div>

              {/* Republic Header */}
              <div className="text-center pb-3 border-b-2 border-emerald-900/20">
                <div className="text-[14px] font-black flex items-center justify-center gap-2 text-zinc-900">
                  <span>🇩🇿</span> الجمهورية الجزائرية الديمقراطية الشعبية
                </div>
                <div className="text-[12px] font-bold text-zinc-700 mt-0.5">وزارة التربية الوطنية</div>
              </div>

              {/* Teacher & Institution Info */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-[#f0fdf4] border border-emerald-200 rounded-xl p-3 my-4 text-[11px]">
                <div>
                  <span className="text-zinc-500 font-medium">مديرية التربية لولاية:</span>{' '}
                  <b className="text-zinc-800">{wilaya || config.directorate || '—'}</b>
                </div>
                <div>
                  <span className="text-zinc-500 font-medium">المتوسطة:</span>{' '}
                  <b className="text-zinc-800">{school || config.schoolName || '—'}</b>
                </div>
                <div>
                  <span className="text-zinc-500 font-medium">الأستاذ(ة):</span>{' '}
                  <b className="text-zinc-800">{teacher || config.teacherName || '—'}</b>
                </div>
                <div>
                  <span className="text-zinc-500 font-medium">المادة:</span>{' '}
                  <b className="text-emerald-900">علوم الطبيعة والحياة</b>
                </div>
                <div>
                  <span className="text-zinc-500 font-medium">الرتبة:</span>{' '}
                  <b className="text-zinc-800">{config.teacherGrade || 'أستاذ التعليم المتوسط'}</b>
                </div>
                <div>
                  <span className="text-zinc-500 font-medium">السنة الدراسية:</span>{' '}
                  <b className="text-zinc-800">{config.schoolYear || '2026-2027'}</b>
                </div>
                <div>
                  <span className="text-zinc-500 font-medium">المستويات المسندة:</span>{' '}
                  <b className="text-zinc-800">{assignedLevels.join(' • ') || '—'}</b>
                </div>
                <div>
                  <span className="text-zinc-500 font-medium">الحجم الساعي الأسبوعي:</span>{' '}
                  <b className="text-[#164b8b] font-mono text-[12px]">{totalFilledTimetableSlots} ساعة</b>
                </div>
              </div>

              {/* Document Title Banner */}
              <div className="bg-[#164b8b] text-white text-center py-2 px-4 rounded-lg font-black text-[14px] mb-4 shadow-sm flex items-center justify-between">
                <span>جدول استعمال الزمن الأسبوعي الرسمي للأستاذ</span>
                <span className="text-[11px] bg-white/20 px-3 py-0.5 rounded-full font-bold">
                  نظام الدوام بفترتين: صباحية ومسائية
                </span>
              </div>

              {/* Timetable Table */}
              <table className="w-full border-collapse border-2 border-emerald-900/30 text-[11px] text-center mb-5">
                <thead>
                  <tr className="bg-[#164b8b] text-white font-extrabold text-[11px]">
                    <th className="border border-emerald-800 px-3 py-2 w-[120px]">اليوم \ التوقيت</th>
                    {gridRows.map((r) => (
                      <th key={r.id} className="border border-emerald-800 px-2 py-2 font-mono">
                        {(r.time || '').replace(/\s*-\s*/, ' ➔ ')}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {WEEK_DAYS.map((day, idx) => (
                    <tr key={day} className={idx % 2 === 0 ? 'bg-white' : 'bg-zinc-50/70'}>
                      <td className="border border-zinc-300 font-black bg-emerald-50 text-emerald-950 px-3 py-2 text-[12px]">
                        {day}
                      </td>
                      {gridRows.map((r) => {
                        const val = r.cells[day] || '';
                        const lvl = detectLevelFromSection(val);
                        let colorStyle = 'text-zinc-300';
                        if (val) {
                          if (lvl === '4م') colorStyle = 'bg-red-50 text-red-900 font-black border-red-300';
                          else if (lvl === '3م') colorStyle = 'bg-amber-50 text-amber-900 font-black border-amber-300';
                          else if (lvl === '2م') colorStyle = 'bg-blue-50 text-blue-900 font-black border-blue-300';
                          else colorStyle = 'bg-emerald-50 text-emerald-900 font-black border-emerald-300';
                        }
                        return (
                          <td key={r.id} className={`border border-zinc-300 p-2 text-center text-[12px] font-bold ${colorStyle}`}>
                            {val || '—'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Breakdown Summary */}
              <div className="grid grid-cols-5 gap-2 text-center text-[10px] mb-6">
                {levelStats.map((item) => (
                  <div key={item.level} className={`rounded-lg border p-2 ${levelColors[item.level] || 'border-zinc-200 bg-zinc-50'}`}>
                    <div className="font-black text-[12px]">{item.level}</div>
                    <div className="font-bold mt-0.5">{item.slots} ساعة أسبوعياً</div>
                    <div className="text-[9px] text-zinc-500">{item.sections} قسم</div>
                  </div>
                ))}
                <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-emerald-950">
                  <div className="font-black text-[12px]">المجموع الكلي</div>
                  <div className="font-extrabold text-[13px] text-[#164b8b] mt-0.5 font-mono">{totalFilledTimetableSlots} ساعة</div>
                  <div className="text-[9px] text-emerald-700">{assignedSectionsList.length} أقسام مسندة</div>
                </div>
              </div>
            </div>

            {/* Official Signatures Section */}
            <div className="border-t-2 border-dashed border-zinc-300 pt-4 mt-6">
              <div className="grid grid-cols-3 gap-6 text-center text-[11px]">
                <div className="border border-zinc-200 rounded-lg p-3 bg-zinc-50/50 min-h-[90px] flex flex-col justify-between">
                  <div className="font-extrabold text-zinc-800">تأشيرة وتوقيع الأستاذ(ة)</div>
                  <div className="text-[9px] text-zinc-400 mt-6">التاريخ: ........................</div>
                </div>
                <div className="border border-zinc-200 rounded-lg p-3 bg-zinc-50/50 min-h-[90px] flex flex-col justify-between">
                  <div className="font-extrabold text-zinc-800">تأشيرة وتوقيع السيد مدير المؤسسة</div>
                  <div className="text-[9px] text-zinc-400 mt-6">التاريخ: ........................</div>
                </div>
                <div className="border border-zinc-200 rounded-lg p-3 bg-zinc-50/50 min-h-[90px] flex flex-col justify-between">
                  <div className="font-extrabold text-zinc-800">تأشيرة السيد مفتش التعليم المتوسط</div>
                  <div className="text-[9px] text-zinc-400 mt-6">التاريخ: ........................</div>
                </div>
              </div>
              <div className="flex justify-between items-center text-[9px] text-zinc-400 mt-4 pt-2 border-t border-zinc-100">
                <span>وثيقة رسمية صادرة عن دفتر الأستاذ الرقمي 🇩🇿</span>
                <span>الجمهورية الجزائرية الديمقراطية الشعبية — وزارة التربية الوطنية</span>
              </div>
            </div>
          </div>
        </div>
      </div>
  );
};

export default TimetableEditorModal;
