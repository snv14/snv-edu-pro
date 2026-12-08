import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, GraduationCap, HelpCircle, RotateCcw, Send, X } from 'lucide-react';
import type { CorrectionMemoData } from '../services/correctionMemoModel';
import {
  createTutorSession, setTutorLanguage, tutorNext, tutorReply, TutorLanguage, TutorSession,
} from '../services/correctionTutor';

interface Props {
  data: CorrectionMemoData;
  onClose: () => void;
}

const TONE_STYLE: Record<string, string> = {
  praise: 'bg-emerald-50 border-emerald-200 text-emerald-950',
  hint: 'bg-amber-50 border-amber-200 text-amber-950',
  explain: 'bg-sky-50 border-sky-200 text-sky-950',
  summary: 'bg-violet-50 border-violet-200 text-violet-950',
  question: 'bg-white border-blue-200 text-[#152344]',
  info: 'bg-white border-slate-200 text-slate-800',
};

/**
 * «مراجعة التصحيح مع التلميذ»: محادثة سؤالًا بسؤال مبنية على مذكرة التصحيح الحالية.
 * كل النصوص تُعرض نصًا عاديًا (بلا HTML)، والتقييم محلي داخل المتصفح.
 */
export const CorrectionTutorPanel: React.FC<Props> = ({ data, onClose }) => {
  const [language, setLanguage] = useState<TutorLanguage>('fusha');
  const [session, setSession] = useState<TutorSession>(() => createTutorSession(data, 'fusha'));
  const [answer, setAnswer] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    if (session.phase === 'ask') inputRef.current?.focus();
  }, [session.messages.length, session.phase]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const progress = useMemo(() => {
    const total = session.steps.length;
    const done = Math.min(session.index, total);
    return { total, done, percent: total ? Math.round((done / total) * 100) : 0 };
  }, [session.index, session.steps.length]);

  const send = (value: string) => {
    if (session.phase !== 'ask') return;
    setSession(current => tutorReply(current, value));
    setAnswer('');
  };

  const switchLanguage = (next: TutorLanguage) => {
    setLanguage(next);
    setSession(current => setTutorLanguage(current, next));
  };

  const restart = () => {
    setSession(createTutorSession(data, language));
    setAnswer('');
  };

  const current = session.steps[session.index];

  return (
    <div className="fixed inset-0 z-[80] bg-black/50 flex items-stretch sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <section
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-label="مراجعة التصحيح مع التلميذ"
        onClick={event => event.stopPropagation()}
        className="w-full sm:max-w-2xl h-full sm:h-[88vh] bg-[#f6f9ff] sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-4 py-3 bg-gradient-to-l from-[#0f766e] to-[#14b8a6] text-white flex items-center gap-3">
          <div className="w-9 h-9 rounded-2xl bg-white/15 flex items-center justify-center shrink-0"><GraduationCap className="w-5 h-5" /></div>
          <div className="min-w-0 flex-1">
            <h2 className="font-black text-[14px] leading-tight">مراجعة التصحيح مع التلميذ</h2>
            <p className="text-[10.5px] text-white/85 truncate">
              أستاذ افتراضي: جوابك أولًا، ثم تلميح، ثم شرح مبسّط · {progress.total ? `${progress.done}/${progress.total} أسئلة` : 'لا توجد أسئلة'}
            </p>
          </div>
          <div className="flex items-center gap-1 bg-white/15 rounded-xl p-0.5 text-[11px] font-black" role="group" aria-label="لغة الشرح">
            <button type="button" aria-pressed={language === 'fusha'} onClick={() => switchLanguage('fusha')} className={`px-2 py-1 rounded-lg ${language === 'fusha' ? 'bg-white text-teal-800' : 'text-white'}`}>فصحى</button>
            <button type="button" aria-pressed={language === 'darija'} onClick={() => switchLanguage('darija')} className={`px-2 py-1 rounded-lg ${language === 'darija' ? 'bg-white text-teal-800' : 'text-white'}`}>دارجة</button>
          </div>
          <button type="button" onClick={restart} title="البدء من جديد" aria-label="البدء من جديد" className="p-1.5 rounded-lg hover:bg-white/15"><RotateCcw className="w-4 h-4" /></button>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="p-1.5 rounded-lg hover:bg-white/15"><X className="w-5 h-5" /></button>
        </header>
        <div className="h-1 bg-teal-100"><div className="h-1 bg-teal-500 transition-all" style={{ width: `${progress.percent}%` }} /></div>

        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-2.5" aria-live="polite">
          {session.messages.map((message, index) => (
            message.role === 'student' ? (
              <div key={index} className="flex justify-start">
                <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-[#1f6fc9] text-white px-3 py-2 text-[13px] font-bold whitespace-pre-line">{message.text}</div>
              </div>
            ) : (
              <div key={index} className="flex justify-end">
                <div className={`max-w-[92%] rounded-2xl rounded-tr-sm border px-3 py-2 text-[13px] leading-7 whitespace-pre-line ${TONE_STYLE[message.tone || 'info']}`}>{message.text}</div>
              </div>
            )
          ))}
          <div ref={endRef} />
        </div>

        <footer className="border-t border-blue-100 bg-white p-3 space-y-2">
          {session.phase === 'ask' && current && (
            <>
              <textarea
                ref={inputRef}
                value={answer}
                onChange={event => setAnswer(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    if (answer.trim()) send(answer);
                  }
                }}
                rows={2}
                maxLength={1500}
                dir="rtl"
                placeholder={language === 'darija' ? 'اكتب الجواب تاعك هنا…' : 'اكتب جوابك هنا…'}
                className="w-full rounded-2xl border border-blue-200 px-3 py-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-teal-300 resize-none"
              />
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => send(answer)} disabled={!answer.trim()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[12px] font-black disabled:opacity-50">
                  <Send className="w-3.5 h-3.5" /> {language === 'darija' ? 'بعث الجواب' : 'أرسل جوابي'}
                </button>
                <button type="button" onClick={() => send(language === 'darija' ? 'ما نعرفش' : 'لا أعرف')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-300 text-amber-800 bg-amber-50 text-[12px] font-black">
                  <HelpCircle className="w-3.5 h-3.5" /> {language === 'darija' ? 'ما نعرفش، عاوني' : 'لا أعرف، ساعدني'}
                </button>
              </div>
            </>
          )}
          {session.phase === 'next' && (
            <button type="button" onClick={() => setSession(tutorNext)} className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#152344] text-white text-[12.5px] font-black">
              {language === 'darija' ? 'السؤال اللي موراه' : 'السؤال التالي'} <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          {session.phase === 'done' && (
            <div className="flex items-center gap-2">
              <button type="button" onClick={restart} className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-600 text-white text-[12.5px] font-black">
                <RotateCcw className="w-4 h-4" /> {language === 'darija' ? 'نعاودو من الأول' : 'مراجعة من جديد'}
              </button>
              <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-[12.5px] font-black">إغلاق</button>
            </div>
          )}
        </footer>
      </section>
    </div>
  );
};

export default CorrectionTutorPanel;
