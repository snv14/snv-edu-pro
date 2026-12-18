import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readWithLocalReader } from '../services/localReader';
import { CORRECTION_ACCEPT } from '../services/correctionFileFormats';
import {
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  FileText,
  FolderOpen,
  Globe,
  History,
  MessageSquarePlus,
  Moon,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Square,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { LessonMemo } from '../types';
import {
  type SmartAiAttachment,
  type SmartAiMessage,
} from '../services/smartAi';
import type { KnowledgeReference } from '../services/knowledgeBase';
import { preloadOfficialSources } from '../services/knowledgeOfficialSources';
import {
  DEFAULT_KNOWLEDGE_SETTINGS,
  loadKnowledgeSettings,
  saveKnowledgeSettings,
  type KnowledgeSettings,
} from '../services/knowledgeLibraryStore';
import {
  appendSource,
  createKnowledgeSpace,
  loadSpaces,
  removeSource,
  saveSpaces,
  sourceFromFile,
  type KnowledgeSpace,
} from '../services/knowledgeSpaces';
import {
  createThread,
  loadThreads,
  saveThreads,
  threadTitleFrom,
  type AssistantThread,
} from '../services/assistantThreads';
import { runAssistantOrchestrator } from '../services/assistantOrchestrator';
import type { AssistantOutcome, SpaceCitation } from '../services/assistantTypes';
import { LEVEL_LABELS, levelChangeNotice, normalizeLevel } from '../services/assistantLevelScope';
import {
  approveAgentOperation,
  rejectAgentOperation,
  undoOperation,
} from '../services/assistantAgentLoop';
import {
  DATABASE_LABELS,
  OPERATION_KIND_LABELS,
  type ExecuteOutcome,
  type PreparedOperation,
} from '../services/databaseManagementLayer';
import { loadAuditLog, type AgentAuditEntry } from '../services/agentAuditLog';
import {
  deleteAcquiredKnowledge,
  loadAcquiredKnowledge,
  rememberAcquiredKnowledge,
  setAcquiredKnowledgeStatus,
  updateAcquiredKnowledge,
  type AcquiredKnowledgeRecord,
} from '../services/acquiredKnowledgeStore';
import { buildCorrectionMemoDraft } from '../services/assistantCorrectionHandoff';
import type { CorrectionMemoData } from '../services/correctionMemoModel';
import { KnowledgeBasePanel } from './KnowledgeBasePanel';
import { AssistantAvatar, type AssistantAvatarState } from './AssistantAvatar';
import {
  AssistantSourceViewerModal,
  targetFromReference,
  type SessionUploadedDoc,
  type ViewerSourceTarget,
} from './AssistantSourceViewerModal';

export interface AssistantLaunchContext {
  prompt?: string;
  seedQuestion?: string;
  source?: string;
  title?: string;
  level?: string;
  maqta?: string;
  mawrid?: string;
  label?: string;
  error?: string;
  successRate?: string | number;
  summary?: string;
}

interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  attachments?: string[];
  references?: KnowledgeReference[];
  spaceCitations?: SpaceCitation[];
  webSources?: Array<{ title: string; uri: string }>;
  revealSources?: boolean;
  error?: boolean;
  /** تنبيه سياق (مثل تغيير المستوى) وليس ردًا. */
  notice?: boolean;
  /** عملية وكيل مجهَّزة بانتظار الموافقة الصريحة. */
  agentPlan?: PreparedOperation;
  /** نتيجة التنفيذ الفعلي بعد الموافقة (أو الرفض). */
  agentExecution?: ExecuteOutcome;
  /** تم التراجع عن العملية. */
  agentUndone?: boolean;
}

const STARTER_PROMPTS = [
  'ما هي الكفاءة الختامية للسنة الأولى؟',
  'أعطني موارد بناء الكفاءات المرتبطة بالتغذية',
  'ابحث عن التنفس في الوثائق التربوية',
];

const THEME_STORAGE_KEY = 'snv-edu-pro.assistant-theme';

const makeId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

const fileToAttachment = (file: File): Promise<SmartAiAttachment> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      dataUrl: String(reader.result || ''),
    });
    reader.onerror = () => reject(reader.error || new Error('تعذر قراءة الملف المرفق.'));
    reader.readAsDataURL(file);
  });

/* ───────────────────── منسق Markdown الغني (عناوين، قوائم، اقتباسات، جداول) ───────────────────── */

const renderInline = (text: string): React.ReactNode[] => {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx} className="font-extrabold">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={idx} className="italic opacity-90">{part.slice(1, -1)}</em>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded-md px-1.5 py-0.5 text-[12.5px] font-mono"
          style={{ background: 'var(--asst-surface-soft)' }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={idx}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-dotted underline-offset-4 font-bold"
          style={{ color: 'var(--asst-brand)' }}
        >
          {linkMatch[1]}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
};

const isTableRow = (line: string): boolean => {
  const trimmed = line.trim();
  return trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.split('|').length >= 3;
};

const isTableSeparator = (line: string): boolean =>
  /^\|[\s:-]+(?:\|[\s:-]+)+\|$/.test(line.trim());

const splitTableCells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map(cell => cell.trim());

export const ChatRichText: React.FC<{ text: string }> = ({ text }) => {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const raw = lines[index];
    const line = raw.trim();

    if (!line) {
      index += 1;
      continue;
    }

    if (/^---+$/.test(line)) {
      blocks.push(
        <hr
          key={`hr-${index}`}
          className="my-3 border-0 border-t"
          style={{ borderColor: 'var(--asst-line)' }}
        />,
      );
      index += 1;
      continue;
    }

    // جداول Markdown
    if (isTableRow(line) && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
      const headers = splitTableCells(line);
      index += 2;
      const bodyRows: string[][] = [];
      while (index < lines.length && isTableRow(lines[index])) {
        if (!isTableSeparator(lines[index])) {
          bodyRows.push(splitTableCells(lines[index]));
        }
        index += 1;
      }
      blocks.push(
        <div key={`tbl-${index}`} className="assistant-prose-table-wrap">
          <table>
            <thead>
              <tr>
                {headers.map((header, hIdx) => (
                  <th key={hIdx}>{renderInline(header)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {headers.map((_, cIdx) => (
                    <td key={cIdx}>{renderInline(row[cIdx] || '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // عناوين الأقسام
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInline(headingMatch[2]);
      if (level <= 2) {
        blocks.push(<h2 key={`h-${index}`} className="text-[16.5px]">{content}</h2>);
      } else if (level === 3) {
        blocks.push(<h3 key={`h-${index}`} className="text-[15.5px]">{content}</h3>);
      } else {
        blocks.push(<h4 key={`h-${index}`} className="text-[14.5px]">{content}</h4>);
      }
      index += 1;
      continue;
    }

    // اقتباسات قصيرة من الوثيقة
    if (line.startsWith('>')) {
      const quoteLines: string[] = [];
      while (index < lines.length && lines[index].trim().startsWith('>')) {
        quoteLines.push(lines[index].trim().replace(/^>\s?/, ''));
        index += 1;
      }
      blocks.push(
        <blockquote key={`q-${index}`}>
          {quoteLines.map((qLine, qIdx) => (
            <p key={qIdx} className="my-1">{renderInline(qLine)}</p>
          ))}
        </blockquote>,
      );
      continue;
    }

    // قوائم نقطية
    if (/^[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^[-*•]\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^[-*•]\s+/, ''));
        index += 1;
      }
      blocks.push(
        <ul key={`ul-${index}`} className="list-disc">
          {items.map((item, itemIdx) => (
            <li key={itemIdx}>{renderInline(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // قوائم مرقمة
    if (/^[0-9٠-٩]+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^[0-9٠-٩]+[.)]\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^[0-9٠-٩]+[.)]\s+/, ''));
        index += 1;
      }
      blocks.push(
        <ol key={`ol-${index}`} className="list-decimal">
          {items.map((item, itemIdx) => (
            <li key={itemIdx}>{renderInline(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    blocks.push(
      <p key={`p-${index}`}>
        {renderInline(line)}
      </p>,
    );
    index += 1;
  }

  return <div className="assistant-prose">{blocks}</div>;
};

/* ───────────────────── بطاقة المصدر المدمجة القابلة للفتح ───────────────────── */

const InlineSourceCitation: React.FC<{
  reference: KnowledgeReference;
  onOpen: (target: ViewerSourceTarget) => void;
}> = ({ reference, onOpen }) => {
  const pageLabel = reference.page
    ? `الصفحة ${reference.page}`
    : reference.section
      ? reference.section
      : '';

  return (
    <button
      type="button"
      onClick={() => onOpen(targetFromReference(reference))}
      className="assistant-source-chip"
      title="اضغط لفتح الوثيقة عند الصفحة وتحديد المقطع المستخرج"
    >
      <BookOpen className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--asst-brand)' }} />
      <span>
        المصدر: {reference.title}
        {pageLabel ? ` — ${pageLabel}` : ''}
      </span>
    </button>
  );
};

/* ───────────────────── المكوّن الرئيسي للمساعد الذكي ───────────────────── */

export interface AIAssistantDrawerProps {
  isOpen: boolean;
  onClose?: () => void;
  selectedLevel: string;
  currentLesson: LessonMemo | null;
  curriculumLessons: LessonMemo[];
  onApplyText?: (text: string, mode: 'activity' | 'taqwim' | 'irsae') => void;
  /** نقل مسودة مذكرة التصحيح إلى القالب المعتمد في المنصة دون إعادة إدخال. */
  onSendToCorrectionMemo?: (draft: CorrectionMemoData) => void;
  /** هوية الأستاذ (uid) لعمليات الوكيل وسجل التدقيق وعزل البيانات. */
  ownerUid?: string;
  mode?: 'drawer' | 'section';
  context?: AssistantLaunchContext | null;
  contextKey?: string | number;
}

export const AIAssistantDrawer: React.FC<AIAssistantDrawerProps> = ({
  isOpen,
  onClose,
  selectedLevel,
  currentLesson,
  curriculumLessons,
  onApplyText,
  onSendToCorrectionMemo,
  ownerUid,
  mode = 'drawer',
  context,
  contextKey,
}) => {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
      if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {
      // ignore storage errors
    }
    return 'light';
  });

  const [threads, setThreads] = useState<AssistantThread[]>(() => loadThreads());
  const [activeThreadId, setActiveThreadId] = useState<string>(() => threads[0]?.id || '');
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<SmartAiAttachment[]>([]);
  const [sessionDocs, setSessionDocs] = useState<SessionUploadedDoc[]>([]);

  // مستوى المحادثة: سياق ثابت لا يتغير تلقائيًا؛ يُغيَّر يدوياً بتنبيه واضح.
  const [conversationLevel, setConversationLevel] = useState<string>(() => normalizeLevel(selectedLevel));
  const [historyQuery, setHistoryQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [revealing, setRevealing] = useState<{ id: string; shown: number } | null>(null);
  const [acquiredRecords, setAcquiredRecords] = useState<AcquiredKnowledgeRecord[]>([]);
  const [spacesTab, setSpacesTab] = useState<'files' | 'knowledge' | 'audit'>('files');
  const [editingKnowledgeId, setEditingKnowledgeId] = useState<string | null>(null);
  const [editingKnowledgeText, setEditingKnowledgeText] = useState('');
  const [agentBusyId, setAgentBusyId] = useState<string | null>(null);
  const [auditRecords, setAuditRecords] = useState<AgentAuditEntry[]>([]);

  const [localMode, setLocalMode] = useState(true);
  const [pending, setPending] = useState(false);
  const [stageText, setStageText] = useState('');
  const [avatarState, setAvatarState] = useState<AssistantAvatarState>('idle');

  const [menuOpen, setMenuOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [spacesModalOpen, setSpacesModalOpen] = useState(false);
  const [kbPanelOpen, setKbPanelOpen] = useState(false);
  const [viewerTarget, setViewerTarget] = useState<ViewerSourceTarget | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [spaces, setSpaces] = useState<KnowledgeSpace[]>([]);
  const [activeSpaceId, setActiveSpaceId] = useState<string>('');
  const [newSpaceTitle, setNewSpaceTitle] = useState('');
  const [uploadingSpaceFile, setUploadingSpaceFile] = useState(false);

  const [knowledgeSettings, setKnowledgeSettings] = useState<KnowledgeSettings>(() =>
    loadKnowledgeSettings() || DEFAULT_KNOWLEDGE_SETTINGS,
  );

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const spaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const statusTimerRef = useRef<number | null>(null);
  const consumedContextKeyRef = useRef<string | number | undefined>(undefined);

  const activeSpace = useMemo(
    () => spaces.find(space => space.id === activeSpaceId) || null,
    [spaces, activeSpaceId],
  );

  // تحميل مسبق هادئ للوثائق الرسمية ومساحات المعرفة
  useEffect(() => {
    if (!isOpen) return;
    void preloadOfficialSources().catch(() => []);
    let cancelled = false;
    loadSpaces().then(loaded => {
      if (cancelled) return;
      setSpaces(loaded);
      if (loaded[0] && !activeSpaceId) setActiveSpaceId(loaded[0].id);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeSpaceId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // إغلاق القائمة الثانوية عند النقر خارجها
  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  // تمدد حقل الإدخال تلقائيًا مع الكتابة
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft, entries.length]);

  // تمرير سلس تلقائي إلى آخر رسالة
  useEffect(() => {
    if (!entries.length && !pending) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [entries.length, pending, stageText]);

  // التقاط سؤال مبدئي عند فتح المساعد من بطاقة سياقية أخرى
  useEffect(() => {
    const incomingPrompt = context?.prompt || context?.seedQuestion;
    if (!isOpen || !incomingPrompt) return;
    if (contextKey !== undefined && consumedContextKeyRef.current === contextKey) return;
    consumedContextKeyRef.current = contextKey;
    setDraft(incomingPrompt);
    window.setTimeout(() => textareaRef.current?.focus(), 60);
  }, [isOpen, context, contextKey]);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const flashTransientAvatar = useCallback((nextState: 'success' | 'error') => {
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    setAvatarState(nextState);
    statusTimerRef.current = window.setTimeout(() => {
      setAvatarState('idle');
    }, nextState === 'success' ? 1500 : 2400);
  }, []);

  /** العرض التدريجي للنص: يبدأ من مقتطف قصير وينمو؛ زر الإيقاف يُظهر النص كاملًا فورًا.
   * النص الكامل يبقى محفوظًا في السجل دائمًا (آمن مع SSR والاختبارات). */
  const beginReveal = useCallback((entryId: string, fullLength: number) => {
    if (typeof window === 'undefined' || fullLength <= 220) return;
    setRevealing({ id: entryId, shown: 160 });
  }, []);

  useEffect(() => {
    if (!revealing) return;
    const entry = entries.find(item => item.id === revealing.id);
    if (!entry || revealing.shown >= entry.text.length) {
      setRevealing(null);
      return;
    }
    const step = Math.max(28, Math.round(entry.text.length / 48));
    const timer = window.setTimeout(() => {
      setRevealing(prev => (prev && prev.id === revealing.id
        ? { ...prev, shown: Math.min(prev.shown + step, entry.text.length) }
        : prev));
    }, 26);
    return () => window.clearTimeout(timer);
  }, [revealing, entries]);

  // تحميل سجلات الذاكرة المكتسبة عند فتح لوحة الإدارة على تبويب المعرفة.
  useEffect(() => {
    if (!spacesModalOpen || spacesTab !== 'knowledge') return;
    let cancelled = false;
    void loadAcquiredKnowledge().then(records => {
      if (!cancelled) setAcquiredRecords(records);
    }).catch(() => setAcquiredRecords([]));
    return () => { cancelled = true; };
  }, [spacesModalOpen, spacesTab]);

  // تحميل سجل التدقيق عند فتح تبويب «سجل العمليات».
  useEffect(() => {
    if (!spacesModalOpen || spacesTab !== 'audit') return;
    let cancelled = false;
    void loadAuditLog({ actorUid: ownerUid || 'local', limit: 40 }).then(entries => {
      if (!cancelled) setAuditRecords(entries);
    }).catch(() => setAuditRecords([]));
    return () => { cancelled = true; };
  }, [spacesModalOpen, spacesTab, ownerUid]);

  const refreshAcquiredRecords = useCallback(async () => {
    try {
      setAcquiredRecords(await loadAcquiredKnowledge());
    } catch {
      setAcquiredRecords([]);
    }
  }, []);

  /** تعديل نص معلومة مكتسبة: النسخة المصححة هي المعتمدة في الاسترجاع لاحقًا. */
  const saveKnowledgeEdit = useCallback(async (recordId: string) => {
    const nextText = editingKnowledgeText.trim();
    if (!nextText) return;
    try {
      await updateAcquiredKnowledge(recordId, { text: nextText });
      setEditingKnowledgeId(null);
      setEditingKnowledgeText('');
      await refreshAcquiredRecords();
    } catch (error) {
      setNotice((error as Error)?.message || 'تعذر تعديل المعلومة.');
    }
  }, [editingKnowledgeText, refreshAcquiredRecords]);

  const persistToThread = useCallback((nextEntries: ChatEntry[]) => {
    const messages: SmartAiMessage[] = nextEntries
      .filter(entry => !entry.error && !entry.notice && entry.text.trim())
      .map(entry => ({ role: entry.role, text: entry.text }));
    if (!messages.length) return;

    const firstUser = nextEntries.find(entry => entry.role === 'user');
    const title = threadTitleFrom(firstUser?.text || 'محادثة جديدة');
    setThreads(prev => {
      const existing = prev.find(item => item.id === activeThreadId);
      const updatedThread: AssistantThread = existing
        ? { ...existing, title, level: conversationLevel, messages, updatedAt: new Date().toISOString() }
        : { ...createThread(conversationLevel, title), messages };
      if (!existing) setActiveThreadId(updatedThread.id);
      const nextList = [updatedThread, ...prev.filter(item => item.id !== updatedThread.id)];
      saveThreads(nextList);
      return nextList;
    });
  }, [activeThreadId, conversationLevel]);

  const startNewConversation = useCallback(() => {
    abortRef.current?.abort();
    setPending(false);
    setStageText('');
    setAvatarState('idle');
    setRevealing(null);
    const fresh = createThread(selectedLevel);
    setActiveThreadId(fresh.id);
    setEntries([]);
    setDraft('');
    setAttachments([]);
    setConversationLevel(normalizeLevel(selectedLevel));
    setMenuOpen(false);
    setHistoryOpen(false);
    window.setTimeout(() => textareaRef.current?.focus(), 40);
  }, [selectedLevel]);

  const openSavedThread = useCallback((thread: AssistantThread) => {
    abortRef.current?.abort();
    setPending(false);
    setAvatarState('idle');
    setRevealing(null);
    setActiveThreadId(thread.id);
    setEntries(
      thread.messages.map(msg => ({
        id: makeId(),
        role: msg.role,
        text: msg.text,
      })),
    );
    // مستوى المحادثة المحفوظ جزء من سياقها؛ يُستعاد عند الفتح.
    if (thread.level) setConversationLevel(normalizeLevel(thread.level));
    setHistoryOpen(false);
    setMenuOpen(false);
  }, []);

  const deleteSavedThread = useCallback((threadId: string) => {
    setThreads(prev => {
      const next = prev.filter(item => item.id !== threadId);
      saveThreads(next);
      return next;
    });
    if (activeThreadId === threadId) {
      setEntries([]);
      setActiveThreadId('');
    }
  }, [activeThreadId]);

  const handleAttachFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) return;
    const picked = Array.from(fileList).slice(0, Math.max(0, 4 - attachments.length));
    if (!picked.length) {
      setNotice('الحد الأقصى أربعة ملفات في الرسالة الواحدة.');
      return;
    }

    try {
      const loaded = await Promise.all(picked.map(fileToAttachment));
      setAttachments(prev => [...prev, ...loaded].slice(0, 4));

      // فهرسة نص الملف محليًا لدعم فتحه في عارض المصدر داخل نفس الجلسة
      picked.forEach(async (file, idx) => {
        try {
          // القارئ المحلي الموحّد (نصوص، مستندات، صور بالقارئ البصري، PDF مصوّر).
          const read = await readWithLocalReader({ name: loaded[idx].name, mimeType: loaded[idx].mimeType, blob: file });
          if (read.text.trim()) {
            setSessionDocs(prev => [
              ...prev.filter(d => d.name !== file.name),
              { id: `session-${Date.now()}-${idx}`, name: file.name, text: read.text, pages: read.pages },
            ]);
          }
        } catch {
          // القراءة المسبقة للعارض اختيارية؛ المنسق يقرأ الملف عند الإرسال أيضًا
        }
      });
    } catch {
      setNotice('تعذر إرفاق أحد الملفات. تأكد من سلامة الملف.');
    }
  };

  const lastAssistantReferences = useMemo(() => {
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      if (entries[i].role === 'assistant' && entries[i].references?.length) {
        return entries[i].references!;
      }
    }
    return [];
  }, [entries]);

  const runTurn = useCallback(async (
    effectiveQuestion: string,
    nextEntries: ChatEntry[],
    attachedSnap: SmartAiAttachment[],
  ) => {
    setNotice(null);
    setPending(true);
    setAvatarState('thinking');
    setStageText('يحلل السؤال...');

    const controller = new AbortController();
    abortRef.current = controller;

    const historyForTurn: SmartAiMessage[] = nextEntries
      .filter(entry => !entry.error && !entry.notice && entry.text.trim())
      .slice(0, -1)
      .map(entry => ({ role: entry.role, text: entry.text }));

    try {
      const outcome: AssistantOutcome = await runAssistantOrchestrator({
        question: effectiveQuestion,
        level: conversationLevel,
        lesson: currentLesson,
        curriculum: curriculumLessons,
        localFirst: localMode,
        space: activeSpace,
        attachments: attachedSnap,
        history: historyForTurn,
        lastReferences: lastAssistantReferences,
        settings: knowledgeSettings,
        signal: controller.signal,
        onStage: stage => {
          setStageText(stage);
          if (stage.includes('أبحث') || stage.includes('يقرأ')) {
            setAvatarState('searching');
          } else if (stage.includes('يتحقق')) {
            setAvatarState('answering');
          } else {
            setAvatarState('thinking');
          }
        },
      });

      const assistantEntry: ChatEntry = {
        id: makeId(),
        role: 'assistant',
        text: outcome.text,
        references: outcome.references,
        spaceCitations: outcome.spaceCitations,
        webSources: outcome.webSources,
        revealSources: outcome.revealSources,
        agentPlan: outcome.agentOperation,
      };

      const completed = [...nextEntries, assistantEntry];
      setEntries(completed);
      persistToThread(completed);
      flashTransientAvatar('success');
      beginReveal(assistantEntry.id, outcome.text.length);

      if (outcome.openSourceRequest && outcome.references[0]) {
        setViewerTarget(targetFromReference(outcome.references[0]));
      }
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') {
        setAvatarState('idle');
      } else {
        setEntries(prev => [
          ...prev,
          {
            id: makeId(),
            role: 'assistant',
            text: 'حدث تعثر مؤقت أثناء معالجة السؤال. يمكنك إعادة المحاولة الآن.',
            error: true,
          },
        ]);
        flashTransientAvatar('error');
      }
    } finally {
      setPending(false);
      setStageText('');
      abortRef.current = null;
    }
  }, [
    conversationLevel,
    currentLesson,
    curriculumLessons,
    activeSpace,
    lastAssistantReferences,
    knowledgeSettings,
    localMode,
    persistToThread,
    flashTransientAvatar,
  ]);

  const sendMessage = useCallback(async (overrideQuestion?: string) => {
    const rawQuestion = overrideQuestion ?? draft;
    const effectiveQuestion = rawQuestion.trim()
      || (attachments.length ? 'حلل هذا الملف واستخرج منه الكفاءات والموارد المرتبطة به.' : '');
    if (!effectiveQuestion || pending) return;

    const attachedSnap = attachments.slice();
    const userEntry: ChatEntry = {
      id: makeId(),
      role: 'user',
      text: effectiveQuestion,
      attachments: attachedSnap.map(item => item.name),
    };

    const nextEntries = [...entries, userEntry];
    setEntries(nextEntries);
    if (!overrideQuestion) setDraft('');
    setAttachments([]);
    await runTurn(effectiveQuestion, nextEntries, attachedSnap);
  }, [draft, attachments, pending, entries, runTurn]);

  /** إعادة توليد آخر إجابة مع بقاء سؤال الأستاذ كما هو (زر إعادة المحاولة). */
  const retryLastAnswer = useCallback(() => {
    if (pending) return;
    let lastUserIdx = -1;
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      if (entries[i].role === 'user') { lastUserIdx = i; break; }
    }
    if (lastUserIdx < 0) return;
    const base = entries.slice(0, lastUserIdx + 1);
    setEntries(base);
    setRevealing(null);
    void runTurn(entries[lastUserIdx].text, base, []);
  }, [entries, pending, runTurn]);

  /** تعديل سؤال سابق وإعادة إرساله: تُحذف الردود التالية ويُعاد بناء السياق من جديد. */
  const resendEditedQuestion = useCallback((entryId: string) => {
    const nextText = editDraft.trim();
    if (!nextText || pending) return;
    const idx = entries.findIndex(entry => entry.id === entryId);
    if (idx < 0 || entries[idx].role !== 'user') return;
    const editedEntry: ChatEntry = { ...entries[idx], text: nextText };
    const base = [...entries.slice(0, idx), editedEntry];
    setEntries(base);
    setEditingId(null);
    setEditDraft('');
    setRevealing(null);
    void runTurn(nextText, base, []);
  }, [editDraft, entries, pending, runTurn]);

  /** تغيير المستوى يدويًا: تنبيه واضح بأن سياق المحادثة سيتغير، دون أي تغيير تلقائي. */
  const changeConversationLevel = useCallback((next: string) => {
    const target = normalizeLevel(next) === 'all' ? 'all' : next;
    if (target === conversationLevel) return;
    const label = LEVEL_LABELS[normalizeLevel(target)] || target;
    const message = levelChangeNotice(normalizeLevel(target), normalizeLevel(conversationLevel));
    if (typeof window !== 'undefined' && !window.confirm(
      `تغيير المستوى إلى ${label} سيغيّر سياق المحادثة: سأعتمد هذا المستوى في البحث والإجابة ولن أخلط محتوى السنوات الأخرى، وتبقى محادثاتك السابقة محفوظة كما هي. هل تريد المتابعة؟`,
    )) return;
    setConversationLevel(target);
    setNotice(message);
    setEntries(prev => (prev.length ? [...prev, { id: makeId(), role: 'assistant', text: message, notice: true }] : prev));
  }, [conversationLevel]);

  /** حفظ إجابة كمعرفة مكتسبة معتمدة في ذاكرة الأستاذ (باعتماده الصريح). */
  const saveAsAcquiredKnowledge = useCallback(async (entry: ChatEntry) => {
    try {
      const firstLine = entry.text.split('\n').find(line => line.trim()) || 'معرفة مكتسبة';
      const { record, created } = await rememberAcquiredKnowledge({
        title: firstLine.replace(/^[#*\-\s]+/, '').slice(0, 120),
        text: entry.text,
        level: conversationLevel,
        sourceLabel: 'محادثة مع «رفيق علوم الطبيعة والحياة»',
        origin: 'approval',
        approved: true,
      });
      setNotice(created
        ? 'تم حفظ المعلومة في ذاكرتي المكتسبة واعتمادها؛ سأستعملها في محادثاتك القادمة ضمن نفس المستوى.'
        : 'هذه المعلومة محفوظة مسبقًا في الذاكرة المكتسبة (تم منع التكرار).');
      if (spacesTab === 'knowledge') setAcquiredRecords(await loadAcquiredKnowledge());
    } catch (error) {
      setNotice((error as Error)?.message || 'تعذر حفظ المعلومة المكتسبة.');
    }
  }, [conversationLevel, spacesTab]);

  /** نقل مسودة مذكرة التصحيح إلى القالب المعتمد في المنصة. */
  const sendToCorrectionMemo = useCallback((entry: ChatEntry) => {
    if (!onSendToCorrectionMemo) return;
    const questionIdx = entries.findIndex(item => item.id === entry.id);
    const questionText = [...entries.slice(0, questionIdx)].reverse().find(item => item.role === 'user')?.text || '';
    const draftMemo = buildCorrectionMemoDraft({ text: entry.text, question: questionText, level: conversationLevel });
    onSendToCorrectionMemo(draftMemo);
    setNotice('تم تجهيز مسودة مذكرة التصحيح على القالب المعتمد ونقلها إلى قسم مذكرة التصحيح للمراجعة والاعتماد.');
  }, [entries, conversationLevel, onSendToCorrectionMemo]);

  /* ───────────── عمليات الوكيل: موافقة صريحة ← تنفيذ ← قراءة فعلية ← تراجع ───────────── */

  const patchAgentEntry = useCallback((entryId: string, patch: Partial<ChatEntry>) => {
    setEntries(prev => prev.map(item => (item.id === entryId ? { ...item, ...patch } : item)));
  }, []);

  const handleApproveOperation = useCallback(async (entry: ChatEntry) => {
    if (!entry.agentPlan || entry.agentExecution || agentBusyId) return;
    setAgentBusyId(entry.id);
    try {
      const { outcome, text } = await approveAgentOperation(entry.agentPlan, { uid: ownerUid || 'local', role: 'teacher' });
      patchAgentEntry(entry.id, { agentExecution: outcome });
      setNotice(text);
    } catch (error) {
      setNotice((error as Error)?.message || 'تعذر تنفيذ العملية.');
    } finally {
      setAgentBusyId(null);
    }
  }, [agentBusyId, ownerUid, patchAgentEntry]);

  const handleRejectOperation = useCallback(async (entry: ChatEntry) => {
    if (!entry.agentPlan || entry.agentExecution || agentBusyId) return;
    setAgentBusyId(entry.id);
    try {
      const { outcome, text } = await rejectAgentOperation(entry.agentPlan, { uid: ownerUid || 'local', role: 'teacher' });
      patchAgentEntry(entry.id, { agentExecution: outcome });
      setNotice(text);
    } catch (error) {
      setNotice((error as Error)?.message || 'تعذر تسجيل رفض العملية.');
    } finally {
      setAgentBusyId(null);
    }
  }, [agentBusyId, ownerUid, patchAgentEntry]);

  const handleUndoOperation = useCallback(async (entry: ChatEntry) => {
    const auditId = entry.agentExecution?.auditId;
    if (!auditId || agentBusyId) return;
    setAgentBusyId(entry.id);
    try {
      const outcome = await undoOperation(auditId, { uid: ownerUid || 'local', role: 'teacher' });
      if (outcome.success) patchAgentEntry(entry.id, { agentUndone: true });
      setNotice(outcome.message);
    } catch (error) {
      setNotice((error as Error)?.message || 'تعذر التراجع عن العملية.');
    } finally {
      setAgentBusyId(null);
    }
  }, [agentBusyId, ownerUid, patchAgentEntry]);

  const stopGeneration = () => {
    abortRef.current?.abort();
    setPending(false);
    setStageText('');
    setAvatarState('idle');
    // إيقاف العرض التدريجي يُظهر النص كاملًا فورًا.
    setRevealing(null);
  };

  const copyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(prev => (prev === id ? null : prev)), 1600);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleCreateSpace = async () => {
    const created = createKnowledgeSpace(newSpaceTitle.trim() || 'ملفاتي التربوية', selectedLevel);
    const next = [created, ...spaces];
    setSpaces(next);
    setActiveSpaceId(created.id);
    setNewSpaceTitle('');
    await saveSpaces(next);
  };

  const handleUploadSpaceFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    let targetSpace = activeSpace;
    let currentSpaces = spaces;
    if (!targetSpace) {
      targetSpace = createKnowledgeSpace('ملفاتي التربوية', selectedLevel);
      currentSpaces = [targetSpace, ...spaces];
      setActiveSpaceId(targetSpace.id);
    }
    setUploadingSpaceFile(true);
    try {
      let updated = targetSpace;
      for (const file of Array.from(files)) {
        const parsed = await sourceFromFile(file);
        updated = appendSource(updated, parsed);
      }
      const next = currentSpaces.map(s => (s.id === updated.id ? updated : s));
      setSpaces(next);
      await saveSpaces(next);
    } finally {
      setUploadingSpaceFile(false);
    }
  };

  const handleRemoveSpaceSource = async (sourceId: string) => {
    if (!activeSpace) return;
    const updated = removeSource(activeSpace, sourceId);
    const next = spaces.map(s => (s.id === updated.id ? updated : s));
    setSpaces(next);
    await saveSpaces(next);
  };

  if (!isOpen) return null;

  const conversationStarted = entries.length > 0 || pending;
  const lastAssistantId = [...entries].reverse().find(entry => entry.role === 'assistant' && !entry.notice && !entry.error)?.id || null;
  const historyLower = historyQuery.trim().toLowerCase();
  const visibleThreads = historyLower
    ? threads.filter(thread =>
        thread.title.toLowerCase().includes(historyLower)
        || thread.messages.some(message => message.text.toLowerCase().includes(historyLower)))
    : threads;

  /* ───────────── حقل الكتابة الموحد (المحادثة هي الأساس) ───────────── */
  const renderComposer = (centeredHero: boolean) => (
    <div className={centeredHero ? 'w-full max-w-2xl mx-auto mt-7' : 'w-full max-w-3xl mx-auto'}>
      {notice && (
        <div
          className="mb-2 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold"
          style={{
            borderColor: 'var(--asst-line-strong)',
            background: 'var(--asst-surface-soft)',
            color: 'var(--asst-ink-secondary)',
          }}
        >
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="إغلاق التنبيه">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] font-bold" aria-label="طريقة عمل المساعد">
        <label
          className="inline-flex items-center gap-1.5 rounded-lg border px-2 py-1"
          style={{ borderColor: 'var(--asst-line-strong)', color: 'var(--asst-ink-secondary)' }}
        >
          <BookOpen className="h-3.5 w-3.5" style={{ color: 'var(--asst-brand)' }} />
          <span>المستوى:</span>
          <select
            dir="rtl"
            value={conversationLevel}
            disabled={pending}
            onChange={event => changeConversationLevel(event.target.value)}
            aria-label="مستوى المحادثة"
            className="max-w-[150px] rounded-md border bg-transparent px-1.5 py-0.5 text-[11px] font-bold focus:outline-none disabled:opacity-50"
            style={{ borderColor: 'var(--asst-line)', color: 'var(--asst-ink)' }}
          >
            <option value="all">كل المستويات</option>
            <option value="1am">السنة الأولى متوسط</option>
            <option value="2am">السنة الثانية متوسط</option>
            <option value="3am">السنة الثالثة متوسط</option>
            <option value="4am">السنة الرابعة متوسط</option>
          </select>
        </label>
        <button type="button" disabled={pending} aria-pressed={localMode} onClick={() => setLocalMode(true)}
          className="rounded-lg border px-2 py-1 disabled:opacity-50" style={{ borderColor: 'var(--asst-line-strong)', color: localMode ? 'var(--asst-brand)' : 'var(--asst-muted)' }}>
          بحث محلي مجاني
        </button>
        <button type="button" disabled={pending} aria-pressed={!localMode} onClick={() => {
          if (!localMode || window.confirm('الوضع المتصل قد يرسل السؤال والمرفقات إلى مزود ذكاء اصطناعي مهيأ على الخادم وقد تكون له تكلفة. هل تريد تفعيله؟')) setLocalMode(false);
        }} className="rounded-lg border px-2 py-1 disabled:opacity-50" style={{ borderColor: 'var(--asst-line-strong)', color: !localMode ? 'var(--asst-brand)' : 'var(--asst-muted)' }}>
          مساعد متصل
        </button>
        <span style={{ color: 'var(--asst-muted)' }}>
          {localMode ? 'بحث واستخراج من المصادر، وليس توليدًا حرًا. قد تُقرأ ملفات Word وPDF على خادم المنصة دون إرسالها لمزود AI.' : 'الوضع المتصل قد يرسل السؤال والمرفقات للمزود المهيأ وقد يتطلب رصيدًا.'}
        </span>
      </div>
      <div className="assistant-composer-box rounded-2xl p-2 sm:p-2.5">
        {/* شرائح الملفات المرفقة داخل المحادثة */}
        {attachments.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5 px-1 pt-0.5">
            {attachments.map((att, idx) => (
              <span
                key={`${att.name}-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-bold"
                style={{
                  borderColor: 'var(--asst-line)',
                  background: 'var(--asst-surface-soft)',
                  color: 'var(--asst-ink)',
                }}
              >
                <FileText className="h-3.5 w-3.5" style={{ color: 'var(--asst-brand)' }} />
                <span className="max-w-[180px] truncate">{att.name}</span>
                <button
                  type="button"
                  onClick={() => setAttachments(prev => prev.filter((_, i) => i !== idx))}
                  aria-label={`إزالة المرفق ${att.name}`}
                  className="opacity-70 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={`${CORRECTION_ACCEPT},image/*`}
            className="hidden"
            onChange={event => {
              void handleAttachFiles(event.target.files);
              event.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={pending}
            title="إرفاق ملف (PDF، Word، صورة، أو نص) لتحليله داخل المحادثة"
            aria-label="إرفاق ملف"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl transition disabled:opacity-40"
            style={{
              color: 'var(--asst-muted)',
              background: 'var(--asst-surface-soft)',
            }}
          >
            <Paperclip className="h-4.5 w-4.5" />
          </button>

          <textarea
            ref={textareaRef}
            dir="rtl"
            rows={1}
            value={draft}
            onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void sendMessage();
              }
            }}
            placeholder="اسأل المساعد عن المنهاج أو أي وثيقة..."
            aria-label="حقل سؤال المساعد الذكي"
            className="max-h-44 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-[15px] leading-relaxed focus:outline-none"
            style={{ color: 'var(--asst-ink)' }}
          />

          {pending ? (
            <button
              type="button"
              onClick={stopGeneration}
              aria-label="إيقاف الإجابة"
              title="إيقاف"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white transition"
              style={{ background: '#dc2626' }}
            >
              <Square className="h-4 w-4 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void sendMessage()}
              disabled={!draft.trim() && attachments.length === 0}
              aria-label="إرسال السؤال"
              title="إرسال (Enter)"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white transition disabled:opacity-35"
              style={{ background: 'var(--asst-brand)' }}
            >
              <ArrowUp className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  const shellClass = mode === 'section'
    ? 'assistant-shell relative flex h-[calc(100dvh-3.75rem)] w-full flex-col overflow-hidden'
    : 'assistant-shell fixed inset-0 z-50 flex h-[100dvh] w-full flex-col overflow-hidden';

  return (
    <section
      dir="rtl"
      aria-label="محادثة رفيق علوم الطبيعة والحياة"
      data-assistant-theme={theme}
      className={shellClass}
    >
      {/* ─────────────── الشريط العلوي النظيف والهادئ ─────────────── */}
      <header
        className="flex shrink-0 items-center justify-between gap-3 border-b px-3.5 py-2.5 sm:px-6"
        style={{
          borderColor: 'var(--asst-line)',
          background: 'var(--asst-surface)',
        }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <AssistantAvatar size="sm" state={avatarState} />
          <div className="min-w-0">
            <h1 className="truncate text-sm font-extrabold sm:text-[15px]">
              رفيق علوم الطبيعة والحياة
            </h1>
            <p className="truncate text-[11px]" style={{ color: 'var(--asst-muted)' }}>
              {pending && stageText ? stageText : 'مساعدك التربوي في علوم الطبيعة والحياة'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5" ref={menuRef}>
          {conversationStarted && (
            <button
              type="button"
              onClick={startNewConversation}
              className="inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition"
              style={{
                borderColor: 'var(--asst-line)',
                background: 'var(--asst-surface-soft)',
                color: 'var(--asst-ink)',
              }}
              title="بدء محادثة جديدة"
            >
              <MessageSquarePlus className="h-4 w-4" style={{ color: 'var(--asst-brand)' }} />
              <span className="hidden sm:inline">محادثة جديدة</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setTheme(prev => (prev === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
            title={theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}
            className="grid h-9 w-9 place-items-center rounded-xl border transition"
            style={{
              borderColor: 'var(--asst-line)',
              background: 'var(--asst-surface)',
              color: 'var(--asst-muted)',
            }}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {/* قائمة الخيارات الثانوية (⋯) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen(prev => !prev)}
              aria-label="خيارات المساعد الثانوية"
              title="المزيد من الخيارات"
              className="grid h-9 w-9 place-items-center rounded-xl border transition"
              style={{
                borderColor: 'var(--asst-line)',
                background: 'var(--asst-surface)',
                color: 'var(--asst-muted)',
              }}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {menuOpen && (
              <div
                className="absolute left-0 top-11 z-40 w-60 rounded-2xl border p-1.5"
                style={{
                  borderColor: 'var(--asst-line)',
                  background: 'var(--asst-surface-elevated)',
                  boxShadow: 'var(--asst-shadow-menu)',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setHistoryOpen(true);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-right text-xs font-bold transition hover:opacity-90"
                  style={{ color: 'var(--asst-ink)' }}
                >
                  <History className="h-4 w-4" style={{ color: 'var(--asst-brand)' }} />
                  <span>المحادثات السابقة ({threads.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSpacesModalOpen(true);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-right text-xs font-bold transition hover:opacity-90"
                  style={{ color: 'var(--asst-ink)' }}
                >
                  <FolderOpen className="h-4 w-4" style={{ color: 'var(--asst-brand)' }} />
                  <span>ملفاتي الخاصة{activeSpace ? ` (${activeSpace.sources.length})` : ''}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setKbPanelOpen(true);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-right text-xs font-bold transition hover:opacity-90"
                  style={{ color: 'var(--asst-ink)' }}
                >
                  <BookOpen className="h-4 w-4" style={{ color: 'var(--asst-brand)' }} />
                  <span>مكتبة الوثائق الرسمية</span>
                </button>

                {conversationStarted && (
                  <button
                    type="button"
                    onClick={startNewConversation}
                    className="mt-1 flex w-full items-center gap-2.5 rounded-xl border-t px-3 py-2 text-right text-xs font-bold text-rose-600 transition"
                    style={{ borderColor: 'var(--asst-line)' }}
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>بدء محادثة نظيفة</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {mode === 'drawer' && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق المساعد"
              className="grid h-9 w-9 place-items-center rounded-xl border transition"
              style={{
                borderColor: 'var(--asst-line)',
                background: 'var(--asst-surface)',
                color: 'var(--asst-muted)',
              }}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {/* ─────────────── المحتوى: شاشة ترحيب نظيفة ← شاشة محادثة ─────────────── */}
      {!conversationStarted ? (
        <main className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-8 sm:px-6">
          <div className="flex w-full max-w-2xl flex-col items-center text-center">
            <AssistantAvatar
              size="xl"
              variant="stage"
              state={avatarState}
              label="رفيق علوم الطبيعة والحياة"
              className="mb-5"
            />

            <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">
              مرحباً، كيف يمكنني مساعدتك؟
            </h2>
            <p
              className="mt-2 max-w-lg text-sm leading-relaxed sm:text-[15px]"
              style={{ color: 'var(--asst-muted)' }}
            >
              ابحث في المنهاج والبرامج والتدرجات والوثائق التربوية بسهولة من خلال المحادثة
            </p>

            {renderComposer(true)}

            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {STARTER_PROMPTS.map(prompt => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="rounded-full border px-3.5 py-1.5 text-xs font-bold transition"
                  style={{
                    borderColor: 'var(--asst-line)',
                    background: 'var(--asst-surface)',
                    color: 'var(--asst-ink-secondary)',
                  }}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        </main>
      ) : (
        <>
          <main className="flex-1 overflow-y-auto px-3.5 py-6 sm:px-6">
            <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
              {entries.map(entry =>
                entry.role === 'user' ? (
                  /* رسالة الأستاذ */
                  <article
                    key={entry.id}
                    className="assistant-message-enter flex flex-col items-start"
                  >
                    <div
                      className="max-w-[90%] rounded-2xl border px-4 py-3 sm:max-w-[80%]"
                      style={{
                        background: 'var(--asst-user-bubble)',
                        borderColor: 'var(--asst-user-border)',
                        color: 'var(--asst-ink)',
                      }}
                    >
                      <span
                        className="mb-1 block text-[11px] font-extrabold"
                        style={{ color: 'var(--asst-brand-strong)' }}
                      >
                        الأستاذ
                      </span>
                      {editingId === entry.id ? (
                        <div className="space-y-2">
                          <textarea
                            dir="rtl"
                            value={editDraft}
                            onChange={event => setEditDraft(event.target.value)}
                            aria-label="تعديل السؤال"
                            rows={3}
                            className="w-full resize-none rounded-xl border bg-transparent px-3 py-2 text-[15px] leading-relaxed focus:outline-none"
                            style={{ borderColor: 'var(--asst-line-strong)', color: 'var(--asst-ink)' }}
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => resendEditedQuestion(entry.id)}
                              disabled={!editDraft.trim() || pending}
                              className="rounded-lg px-3 py-1.5 text-[11.5px] font-extrabold text-white disabled:opacity-40"
                              style={{ background: 'var(--asst-brand)' }}
                            >
                              إرسال التعديل
                            </button>
                            <button
                              type="button"
                              onClick={() => { setEditingId(null); setEditDraft(''); }}
                              className="rounded-lg border px-3 py-1.5 text-[11.5px] font-bold"
                              style={{ borderColor: 'var(--asst-line-strong)', color: 'var(--asst-muted)' }}
                            >
                              إلغاء
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="whitespace-pre-line text-[15px] leading-relaxed">
                          {entry.text}
                        </p>
                      )}
                      {entry.attachments && entry.attachments.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {entry.attachments.map(fileName => (
                            <span
                              key={fileName}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold"
                              style={{
                                background: 'var(--asst-surface)',
                                color: 'var(--asst-ink-secondary)',
                              }}
                            >
                              <Paperclip className="h-3 w-3" />
                              {fileName}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    {!editingId && !pending && (
                      <button
                        type="button"
                        onClick={() => { setEditingId(entry.id); setEditDraft(entry.text); }}
                        className="mt-1 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-bold transition"
                        style={{ color: 'var(--asst-muted)' }}
                        aria-label="تعديل السؤال وإعادة إرساله"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>تعديل وإعادة الإرسال</span>
                      </button>
                    )}
                  </article>
                ) : entry.notice ? (
                  /* تنبيه سياق (تغيير المستوى) */
                  <article key={entry.id} className="assistant-message-enter">
                    <div
                      className="rounded-2xl border px-4 py-2.5 text-xs font-bold leading-relaxed"
                      style={{
                        borderColor: 'var(--asst-line-strong)',
                        background: 'var(--asst-surface-soft)',
                        color: 'var(--asst-ink-secondary)',
                      }}
                    >
                      {entry.text}
                    </div>
                  </article>
                ) : (
                  /* رسالة رفيق علوم الطبيعة والحياة */
                  <article
                    key={entry.id}
                    className="assistant-message-enter flex items-start gap-3 sm:gap-3.5"
                  >
                    <AssistantAvatar
                      size="sm"
                      state={entry.error ? 'error' : 'idle'}
                      className="mt-0.5"
                    />

                    <div className="min-w-0 flex-1 space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold" style={{ color: 'var(--asst-ink)' }}>
                          المساعد
                        </span>
                      </div>

                      <ChatRichText text={revealing && revealing.id === entry.id ? entry.text.slice(0, revealing.shown) : entry.text} />

                      {/* المصادر المدمجة القابلة للضغط وفتح الصفحة والمقطع */}
                      {entry.revealSources && (
                        (entry.references && entry.references.length > 0) ||
                        (entry.spaceCitations && entry.spaceCitations.length > 0) ||
                        (entry.webSources && entry.webSources.length > 0)
                      ) && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {(entry.references || []).slice(0, 4).map(reference => (
                            <InlineSourceCitation
                              key={reference.id}
                              reference={reference}
                              onOpen={target => setViewerTarget(target)}
                            />
                          ))}

                          {(entry.spaceCitations || []).slice(0, 3).map((cit, idx) => (
                            <button
                              key={`${cit.sourceId}-${idx}`}
                              type="button"
                              onClick={() =>
                                setViewerTarget({
                                  title: cit.sourceName,
                                  page: cit.page,
                                  snippet: cit.snippet,
                                  sourceId: cit.sourceId,
                                  kindLabel: 'ملف الأستاذ',
                                })
                              }
                              className="assistant-source-chip"
                            >
                              <FileText className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--asst-brand)' }} />
                              <span>
                                المصدر: {cit.sourceName}
                                {cit.page ? ` — الصفحة ${cit.page}` : ''}
                              </span>
                            </button>
                          ))}

                          {(entry.webSources || []).slice(0, 3).map(src => (
                            <a
                              key={src.uri}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="assistant-source-chip"
                            >
                              <Globe className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--asst-cyan)' }} />
                              <span className="max-w-[220px] truncate">{src.title || src.uri}</span>
                            </a>
                          ))}
                        </div>
                      )}

                      {/* بطاقة عملية الوكيل: عرض كامل ← موافقة صريحة ← نتيجة فعلية ← تراجع */}
                      {entry.agentPlan && (
                        <div
                          className="rounded-2xl border p-3.5"
                          style={{
                            borderColor: entry.agentExecution
                              ? (entry.agentExecution.success ? '#34d399' : '#f87171')
                              : 'var(--asst-line-strong)',
                            background: 'var(--asst-surface-soft)',
                          }}
                          role="status"
                          aria-label="عملية على قاعدة البيانات بانتظار الموافقة"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="rounded-lg border px-2 py-0.5 text-[10.5px] font-extrabold"
                              style={{ borderColor: 'var(--asst-line-strong)', color: 'var(--asst-brand)' }}
                            >
                              {DATABASE_LABELS[entry.agentPlan.database]}
                            </span>
                            <span className="text-[11px] font-bold" style={{ color: 'var(--asst-muted)' }}>
                              {OPERATION_KIND_LABELS[entry.agentPlan.kind]} · {entry.agentPlan.title}
                            </span>
                            <span
                              className="text-[10.5px] font-extrabold"
                              style={{
                                color: !entry.agentExecution
                                  ? '#d97706'
                                  : entry.agentExecution.success
                                    ? '#059669'
                                    : entry.agentExecution.status === 'rejected' ? 'var(--asst-muted)' : '#dc2626',
                              }}
                            >
                              {!entry.agentExecution
                                ? 'بانتظار موافقتك الصريحة — لم يُنفَّذ أي تغيير بعد'
                                : entry.agentExecution.success
                                  ? (entry.agentUndone ? 'تم التنفيذ ثم التراجع عنها' : 'تم التنفيذ فعليًا')
                                  : entry.agentExecution.status === 'rejected' ? 'مرفوضة — لم يُنفَّذ شيء' : 'فشلت — لم يُنفَّذ تغيير مؤكد'}
                            </span>
                          </div>

                          <ul className="mt-2 space-y-1">
                            {entry.agentPlan.preview.map((line, idx) => (
                              <li key={idx} className="text-[12px] leading-relaxed" style={{ color: 'var(--asst-ink-secondary)' }}>
                                • {line}
                              </li>
                            ))}
                          </ul>

                          {entry.agentPlan.warnings.length > 0 && (
                            <ul className="mt-1.5 space-y-1">
                              {entry.agentPlan.warnings.map((warning, idx) => (
                                <li key={idx} className="text-[11.5px] font-bold leading-relaxed" style={{ color: '#d97706' }}>
                                  ⚠️ {warning}
                                </li>
                              ))}
                            </ul>
                          )}

                          {entry.agentExecution && (
                            <p className="mt-2 text-[12px] font-bold leading-relaxed" style={{ color: 'var(--asst-ink)' }}>
                              {entry.agentExecution.message}
                            </p>
                          )}

                          <div className="mt-2.5 flex flex-wrap items-center gap-2">
                            {!entry.agentExecution && (
                              <>
                                <button
                                  type="button"
                                  disabled={agentBusyId === entry.id}
                                  onClick={() => void handleApproveOperation(entry)}
                                  className="rounded-lg px-3.5 py-1.5 text-[11.5px] font-extrabold text-white disabled:opacity-40"
                                  style={{ background: 'var(--asst-brand)' }}
                                  aria-label="موافقة وتنفيذ العملية"
                                >
                                  موافقة وتنفيذ
                                </button>
                                <button
                                  type="button"
                                  disabled={agentBusyId === entry.id}
                                  onClick={() => void handleRejectOperation(entry)}
                                  className="rounded-lg border px-3.5 py-1.5 text-[11.5px] font-bold disabled:opacity-40"
                                  style={{ borderColor: 'var(--asst-line-strong)', color: '#dc2626' }}
                                  aria-label="رفض العملية"
                                >
                                  رفض العملية
                                </button>
                              </>
                            )}
                            {entry.agentExecution?.success && entry.agentExecution.undoable && !entry.agentUndone && (
                              <button
                                type="button"
                                disabled={agentBusyId === entry.id}
                                onClick={() => void handleUndoOperation(entry)}
                                className="rounded-lg border px-3.5 py-1.5 text-[11.5px] font-bold disabled:opacity-40"
                                style={{ borderColor: 'var(--asst-line-strong)', color: 'var(--asst-ink-secondary)' }}
                                aria-label="تراجع عن العملية"
                              >
                                تراجع عن العملية
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {/* إجراءات هادئة أسفل الرد */}
                      {!entry.error && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => void copyMessage(entry.id, entry.text)}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-bold transition"
                            style={{ color: 'var(--asst-muted)' }}
                          >
                            {copiedId === entry.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                                <span>تم النسخ</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>نسخ</span>
                              </>
                            )}
                          </button>

                          {entry.id === lastAssistantId && !pending && (
                            <button
                              type="button"
                              onClick={retryLastAnswer}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-bold transition"
                              style={{ color: 'var(--asst-muted)' }}
                              aria-label="إعادة توليد الإجابة"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              <span>إعادة المحاولة</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => void saveAsAcquiredKnowledge(entry)}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-bold transition"
                            style={{ color: 'var(--asst-muted)' }}
                            aria-label="حفظ الإجابة كمعرفة معتمدة"
                            title="حفظ المعلومة في الذاكرة المكتسبة باعتمادك الصريح لاستعمالها في محادثاتك القادمة"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>حفظ كمعرفة معتمدة</span>
                          </button>

                          {onSendToCorrectionMemo && (
                            <button
                              type="button"
                              onClick={() => sendToCorrectionMemo(entry)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-bold transition"
                              style={{ color: 'var(--asst-brand)' }}
                              aria-label="نقل إلى مذكرة التصحيح"
                              title="نقل هذه المسودة إلى قالب مذكرة التصحيح المعتمد في المنصة"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              <span>نقل إلى مذكرة التصحيح</span>
                            </button>
                          )}

                          {onApplyText && (
                            <button
                              type="button"
                              onClick={() => onApplyText(entry.text, 'activity')}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-bold transition"
                              style={{ color: 'var(--asst-brand)' }}
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>إدراج في المذكرة</span>
                            </button>
                          )}
                        </div>
                      )}
                      {entry.error && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={retryLastAnswer}
                            disabled={pending}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-bold transition disabled:opacity-40"
                            style={{ color: 'var(--asst-brand)' }}
                            aria-label="إعادة المحاولة بعد التعثر"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>إعادة المحاولة</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                ),
              )}

              {/* مؤشر التفكير والبحث الهادئ مع الـAvatar الرسمي */}
              {pending && (
                <div
                  className="assistant-message-enter flex items-center gap-3 py-1"
                  role="status"
                  aria-live="polite"
                >
                  <AssistantAvatar size="sm" state={avatarState} />
                  <div
                    className="inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-bold"
                    style={{
                      borderColor: 'var(--asst-line)',
                      background: 'var(--asst-surface)',
                      color: 'var(--asst-muted)',
                    }}
                  >
                    <span>{stageText || 'أبحث في الوثائق...'}</span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          </main>

          <footer
            className="shrink-0 border-t px-3 py-3 sm:px-6"
            style={{
              borderColor: 'var(--asst-line)',
              background: 'var(--asst-bg)',
              paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
            }}
          >
            {renderComposer(false)}
          </footer>
        </>
      )}

      {/* ─────────────── درج المحادثات السابقة (ثانوي عند الطلب فقط) ─────────────── */}
      {historyOpen && (
        <div
          className="fixed inset-0 z-[70] flex justify-end bg-slate-950/45 backdrop-blur-[1px]"
          onClick={event => {
            if (event.target === event.currentTarget) setHistoryOpen(false);
          }}
        >
          <aside
            className="flex h-full w-full max-w-sm flex-col border-r p-4 shadow-2xl"
            style={{
              borderColor: 'var(--asst-line)',
              background: 'var(--asst-surface)',
              color: 'var(--asst-ink)',
            }}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-extrabold">المحادثات السابقة</h3>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                aria-label="إغلاق سجل المحادثات"
                className="grid h-8 w-8 place-items-center rounded-lg"
                style={{ color: 'var(--asst-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={startNewConversation}
              className="mb-3 flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold text-white"
              style={{ background: 'var(--asst-brand)' }}
            >
              <MessageSquarePlus className="h-4 w-4" />
              <span>محادثة جديدة</span>
            </button>

            <label
              className="mb-3 flex items-center gap-2 rounded-xl border px-3 py-2"
              style={{ borderColor: 'var(--asst-line)', background: 'var(--asst-bg)' }}
            >
              <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--asst-muted)' }} />
              <input
                dir="rtl"
                type="search"
                value={historyQuery}
                onChange={event => setHistoryQuery(event.target.value)}
                placeholder="ابحث في المحادثات السابقة..."
                aria-label="البحث في المحادثات السابقة"
                className="w-full bg-transparent text-xs focus:outline-none"
                style={{ color: 'var(--asst-ink)' }}
              />
            </label>

            <div className="flex-1 space-y-1.5 overflow-y-auto">
              {threads.length === 0 ? (
                <p className="py-10 text-center text-xs" style={{ color: 'var(--asst-muted)' }}>
                  لا توجد محادثات سابقة محفوظة بعد.
                </p>
              ) : visibleThreads.length === 0 ? (
                <p className="py-10 text-center text-xs" style={{ color: 'var(--asst-muted)' }}>
                  لا نتائج مطابقة لبحثك في المحادثات.
                </p>
              ) : (
                visibleThreads.map(thread => (
                  <div
                    key={thread.id}
                    className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5"
                    style={{
                      borderColor: thread.id === activeThreadId ? 'var(--asst-brand)' : 'var(--asst-line)',
                      background: thread.id === activeThreadId ? 'var(--asst-brand-tint)' : 'var(--asst-bg)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => openSavedThread(thread)}
                      className="min-w-0 flex-1 text-right"
                    >
                      <p className="truncate text-xs font-bold">{thread.title}</p>
                      <span className="text-[10.5px]" style={{ color: 'var(--asst-muted)' }}>
                        {thread.messages.length} رسالة
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSavedThread(thread.id)}
                      aria-label={`حذف المحادثة ${thread.title}`}
                      className="p-1 text-rose-500 opacity-75 hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}

      {/* ─────────────── نافذة إدارة ملفات الأستاذ الخاصة (اختيارية من القائمة) ─────────────── */}
      {spacesModalOpen && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          onClick={event => {
            if (event.target === event.currentTarget) setSpacesModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-lg rounded-2xl border p-5 shadow-2xl"
            style={{
              borderColor: 'var(--asst-line)',
              background: 'var(--asst-surface)',
              color: 'var(--asst-ink)',
            }}
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold">ملفاتي التربوية الخاصة</h3>
                <p className="text-xs" style={{ color: 'var(--asst-muted)' }}>
                  يبحث المساعد فيها تلقائياً بجانب وثائق المنصة الرسمية
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSpacesModalOpen(false)}
                aria-label="إغلاق ملفاتي الخاصة"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* تبويبات لوحة إدارة المعرفة */}
            <div className="mb-3 flex gap-1.5" role="tablist" aria-label="تبويبات لوحة إدارة المعرفة">
              <button
                type="button"
                role="tab"
                aria-selected={spacesTab === 'files'}
                onClick={() => setSpacesTab('files')}
                className="rounded-lg border px-3 py-1.5 text-xs font-bold"
                style={{
                  borderColor: spacesTab === 'files' ? 'var(--asst-brand)' : 'var(--asst-line)',
                  color: spacesTab === 'files' ? 'var(--asst-brand)' : 'var(--asst-muted)',
                  background: spacesTab === 'files' ? 'var(--asst-brand-tint)' : 'transparent',
                }}
              >
                الملفات
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={spacesTab === 'knowledge'}
                onClick={() => setSpacesTab('knowledge')}
                className="rounded-lg border px-3 py-1.5 text-xs font-bold"
                style={{
                  borderColor: spacesTab === 'knowledge' ? 'var(--asst-brand)' : 'var(--asst-line)',
                  color: spacesTab === 'knowledge' ? 'var(--asst-brand)' : 'var(--asst-muted)',
                  background: spacesTab === 'knowledge' ? 'var(--asst-brand-tint)' : 'transparent',
                }}
              >
                المعرفة المكتسبة
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={spacesTab === 'audit'}
                onClick={() => setSpacesTab('audit')}
                className="rounded-lg border px-3 py-1.5 text-xs font-bold"
                style={{
                  borderColor: spacesTab === 'audit' ? 'var(--asst-brand)' : 'var(--asst-line)',
                  color: spacesTab === 'audit' ? 'var(--asst-brand)' : 'var(--asst-muted)',
                  background: spacesTab === 'audit' ? 'var(--asst-brand-tint)' : 'transparent',
                }}
              >
                سجل العمليات
              </button>
            </div>

            {spacesTab === 'audit' ? (
              <div className="max-h-[55vh] space-y-2 overflow-y-auto" aria-label="سجل تدقيق العمليات">
                {auditRecords.length === 0 ? (
                  <p className="py-8 text-center text-xs leading-relaxed" style={{ color: 'var(--asst-muted)' }}>
                    لا توجد عمليات مسجلة بعد. كل إضافة أو تعديل أو حذف أو إلغاء تنفّذه عبر «رفيق»
                    يُسجَّل هنا مع نتيجته الفعلية وإمكانية التراجع.
                  </p>
                ) : (
                  auditRecords.map(entry => (
                    <div
                      key={entry.id}
                      className="rounded-xl border p-3"
                      style={{ borderColor: 'var(--asst-line)', background: 'var(--asst-bg)' }}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="rounded-lg border px-2 py-0.5 text-[10.5px] font-extrabold"
                          style={{ borderColor: 'var(--asst-line-strong)', color: 'var(--asst-brand)' }}
                        >
                          {DATABASE_LABELS[entry.database]}
                        </span>
                        <span className="text-[11px] font-bold" style={{ color: 'var(--asst-muted)' }}>
                          {OPERATION_KIND_LABELS[entry.kind]}
                        </span>
                        <span
                          className="text-[10.5px] font-extrabold"
                          style={{
                            color: entry.status === 'executed' ? '#059669'
                              : entry.status === 'rejected' ? 'var(--asst-muted)'
                              : entry.status === 'undone' ? '#d97706' : '#dc2626',
                          }}
                        >
                          {entry.status === 'executed' ? 'مُنفَّذة'
                            : entry.status === 'rejected' ? 'مرفوضة'
                            : entry.status === 'undone' ? 'مُتراجع عنها' : 'فشلت'}
                        </span>
                        <span className="text-[10px]" style={{ color: 'var(--asst-muted)' }}>
                          {entry.at.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11.5px] font-bold" style={{ color: 'var(--asst-ink)' }}>{entry.title}</p>
                      {entry.resultSummary && (
                        <p className="mt-1 text-[11px] leading-relaxed" style={{ color: 'var(--asst-ink-secondary)' }}>
                          {entry.resultSummary}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            ) : spacesTab === 'knowledge' ? (
              <div className="max-h-[55vh] space-y-2 overflow-y-auto" aria-label="سجلات المعرفة المكتسبة">
                {acquiredRecords.length === 0 ? (
                  <p className="py-8 text-center text-xs leading-relaxed" style={{ color: 'var(--asst-muted)' }}>
                    لا توجد معرفة مكتسبة بعد. احفظ إجابات المساعد بزر «حفظ كمعرفة معتمدة» لتظهر هنا مع إمكانية
                    المراجعة والتعديل والاعتماد أو الرفض.
                  </p>
                ) : (
                  acquiredRecords.map(record => (
                    <div
                      key={record.id}
                      className="rounded-xl border p-3"
                      style={{ borderColor: 'var(--asst-line)', background: 'var(--asst-bg)' }}
                    >
                      {editingKnowledgeId === record.id ? (
                        <div className="space-y-2">
                          <textarea
                            dir="rtl"
                            rows={4}
                            value={editingKnowledgeText}
                            onChange={event => setEditingKnowledgeText(event.target.value)}
                            aria-label={`تعديل المعرفة ${record.title}`}
                            className="w-full resize-none rounded-xl border bg-transparent px-3 py-2 text-xs leading-relaxed focus:outline-none"
                            style={{ borderColor: 'var(--asst-line-strong)', color: 'var(--asst-ink)' }}
                          />
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => void saveKnowledgeEdit(record.id)}
                              className="rounded-lg px-3 py-1.5 text-[11px] font-extrabold text-white"
                              style={{ background: 'var(--asst-brand)' }}
                            >
                              حفظ التعديل
                            </button>
                            <button
                              type="button"
                              onClick={() => { setEditingKnowledgeId(null); setEditingKnowledgeText(''); }}
                              className="rounded-lg border px-3 py-1.5 text-[11px] font-bold"
                              style={{ borderColor: 'var(--asst-line-strong)', color: 'var(--asst-muted)' }}
                            >
                              إلغاء
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-extrabold">{record.title}</p>
                              <p className="mt-0.5 text-[10.5px] font-bold" style={{ color: 'var(--asst-muted)' }}>
                                {[LEVEL_LABELS[normalizeLevel(record.level)], record.midan, record.maqta].filter(Boolean).join(' ← ') || 'بلا تصنيف محدد'}
                                {' · '}
                                <span
                                  style={{
                                    color: record.status === 'approved' ? '#059669' : record.status === 'rejected' ? '#e11d48' : 'var(--asst-muted)',
                                  }}
                                >
                                  {record.status === 'approved' ? 'معتمدة' : record.status === 'rejected' ? 'مرفوضة' : 'بانتظار الاعتماد'}
                                </span>
                              </p>
                            </div>
                          </div>
                          <p
                            className="mt-1.5 whitespace-pre-line text-[11px] leading-relaxed"
                            style={{ color: 'var(--asst-ink-secondary)' }}
                          >
                            {record.text.length > 280 ? `${record.text.slice(0, 280)}…` : record.text}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {record.status !== 'approved' && (
                              <button
                                type="button"
                                onClick={() => {
                                  void (async () => {
                                    await setAcquiredKnowledgeStatus(record.id, 'approved');
                                    await refreshAcquiredRecords();
                                  })();
                                }}
                                className="rounded-lg border px-2.5 py-1 text-[11px] font-bold text-emerald-600"
                                style={{ borderColor: 'var(--asst-line-strong)' }}
                              >
                                اعتماد
                              </button>
                            )}
                            {record.status !== 'rejected' && (
                              <button
                                type="button"
                                onClick={() => {
                                  void (async () => {
                                    await setAcquiredKnowledgeStatus(record.id, 'rejected');
                                    await refreshAcquiredRecords();
                                  })();
                                }}
                                className="rounded-lg border px-2.5 py-1 text-[11px] font-bold text-rose-600"
                                style={{ borderColor: 'var(--asst-line-strong)' }}
                              >
                                رفض
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => { setEditingKnowledgeId(record.id); setEditingKnowledgeText(record.text); }}
                              className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold"
                              style={{ borderColor: 'var(--asst-line-strong)', color: 'var(--asst-ink-secondary)' }}
                            >
                              <Pencil className="h-3 w-3" />
                              تعديل
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void (async () => {
                                  await deleteAcquiredKnowledge(record.id);
                                  await refreshAcquiredRecords();
                                })();
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold text-rose-600"
                              style={{ borderColor: 'var(--asst-line-strong)' }}
                            >
                              <Trash2 className="h-3 w-3" />
                              حذف
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))
                )}
              </div>
            ) : (
            <>
            <div className="mb-3 flex gap-2">
              <input
                type="text"
                value={newSpaceTitle}
                onChange={event => setNewSpaceTitle(event.target.value)}
                placeholder="اسم مجموعة ملفات جديدة..."
                className="flex-1 rounded-xl border bg-transparent px-3 py-2 text-xs focus:outline-none"
                style={{ borderColor: 'var(--asst-line)', color: 'var(--asst-ink)' }}
              />
              <button
                type="button"
                onClick={() => void handleCreateSpace()}
                className="rounded-xl px-3.5 py-2 text-xs font-bold text-white"
                style={{ background: 'var(--asst-brand)' }}
              >
                إنشاء
              </button>
            </div>

            {spaces.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-1.5">
                {spaces.map(sp => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => setActiveSpaceId(sp.id)}
                    className="rounded-lg border px-2.5 py-1 text-xs font-bold"
                    style={{
                      borderColor: sp.id === activeSpaceId ? 'var(--asst-brand)' : 'var(--asst-line)',
                      background: sp.id === activeSpaceId ? 'var(--asst-brand-tint)' : 'transparent',
                    }}
                  >
                    {sp.title} ({sp.sources.length})
                  </button>
                ))}
              </div>
            )}

            <input
              ref={spaceFileInputRef}
              type="file"
              multiple
              accept={`${CORRECTION_ACCEPT},image/*`}
              className="hidden"
              onChange={event => {
                void handleUploadSpaceFiles(event.target.files);
                event.target.value = '';
              }}
            />

            <button
              type="button"
              disabled={uploadingSpaceFile}
              onClick={() => spaceFileInputRef.current?.click()}
              className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed py-3 text-xs font-bold"
              style={{ borderColor: 'var(--asst-line-strong)', color: 'var(--asst-brand)' }}
            >
              <Upload className="h-4 w-4" />
              <span>{uploadingSpaceFile ? 'جاري قراءة الملف...' : 'إضافة ملف PDF أو Word أو نص'}</span>
            </button>

            {activeSpace && activeSpace.sources.length > 0 && (
              <div className="max-h-48 space-y-1.5 overflow-y-auto">
                {activeSpace.sources.map(src => (
                  <div
                    key={src.id}
                    className="flex items-center justify-between rounded-xl border px-3 py-2 text-xs"
                    style={{ borderColor: 'var(--asst-line)' }}
                  >
                    <span className="truncate font-bold">{src.name}</span>
                    <button
                      type="button"
                      onClick={() => void handleRemoveSpaceSource(src.id)}
                      className="text-rose-500"
                      aria-label={`حذف ${src.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            </>
            )}
          </div>
        </div>
      )}

      {/* ─────────────── لوحة استعراض مكتبة الوثائق الرسمية (اختيارية) ─────────────── */}
      {kbPanelOpen && (
        <div className="fixed inset-0 z-[80] overflow-y-auto bg-slate-950/55 p-3 sm:p-6">
          <div className="mx-auto max-w-4xl">
            <KnowledgeBasePanel
              selectedLevel={selectedLevel}
              lessons={curriculumLessons}
              settings={knowledgeSettings}
              onSettingsChange={next => {
                setKnowledgeSettings(next);
                saveKnowledgeSettings(next);
              }}
              onClose={() => setKbPanelOpen(false)}
            />
          </div>
        </div>
      )}

      {/* ─────────────── عارض الوثيقة والصفحة وتحديد المقطع المستخرج ─────────────── */}
      <AssistantSourceViewerModal
        target={viewerTarget}
        onClose={() => setViewerTarget(null)}
        curriculumLessons={curriculumLessons}
        activeSpace={activeSpace}
        sessionDocs={sessionDocs}
        theme={theme}
      />
    </section>
  );
};

export default AIAssistantDrawer;
