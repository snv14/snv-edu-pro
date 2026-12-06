import {
  type AgentMemoryHint,
} from './agentMemoryStore';
import { readFileAsDataUrl } from './correctionMemoImport';
import type { AgentReadResponse, AgentStatusResponse } from './documentAgent';
import { loadKnowledgeDocs } from './knowledgeLibraryStore';
import { detectCorrectionFormat } from './correctionFileFormats';
import { applyApprovedAnswerMemory } from './approvedAnswerStore';
import { readWithLocalReader } from './localReader';
import { apiFetch } from './apiClient';

/** نداءات وكيل المستندات: الخادم يقرأ محليًا ويعيد التحليل والاستشهادات. */

export async function fetchAgentStatus(): Promise<AgentStatusResponse | null> {
  try {
    const response = await apiFetch('/api/agent/status');
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

export interface ReadWithAgentArgs {
  file?: File | null;
  text?: string;
  examType?: string;
  level?: string;
  memory?: AgentMemoryHint[];
  /** متابعة القارئ البصري (نسبة التعرف على صورة أو صفحة مصوّرة). */
  onProgress?: (message: string) => void;
}

export async function readWithAgent(args: ReadWithAgentArgs): Promise<AgentReadResponse> {
  const body: Record<string, unknown> = {
    examType: args.examType || '',
    level: args.level || '',
    memory: args.memory || [],
    teacherDocs: loadKnowledgeDocs().slice(0, 12).map(doc => ({
      id: doc.id,
      title: doc.title,
      kind: doc.kind,
      level: doc.level,
      text: doc.text.slice(0, 20_000),
    })),
  };

  const kind = args.file ? detectCorrectionFormat(args.file.name, args.file.type)?.kind : undefined;

  /** الصور: القارئ البصري المحلي داخل المتصفح ثم يحلل الوكيل النص المقروء. */
  const sendVisualText = async (file: File): Promise<AgentReadResponse | null> => {
    const read = await readWithLocalReader({ name: file.name, mimeType: file.type, blob: file }, args.onProgress);
    if (!read.text.trim()) return null;
    return post({ ...body, name: file.name, text: read.text, textSource: read.method === 'ocr' ? 'ocr' : 'reader' });
  };

  if (args.file && kind === 'image') {
    const visual = await sendVisualText(args.file);
    if (visual) return visual;
  }

  if (args.file) {
    body.name = args.file.name;
    body.mimeType = args.file.type;
    body.dataUrl = await readFileAsDataUrl(args.file);
  } else {
    body.name = 'نص-يدوي.txt';
    body.text = String(args.text || '');
  }

  const response = await post(body);
  // PDF مصوّر: يعيد الوكيل «يحتاج قراءة بصرية» فنقرؤه بالقارئ البصري المحلي ونعيد التحليل.
  if (args.file && kind === 'pdf' && response.read?.needsVision) {
    const visual = await sendVisualText(args.file).catch(() => null);
    if (visual) return visual;
  }
  return response;
}

async function post(body: Record<string, unknown>): Promise<AgentReadResponse> {
  const response = await apiFetch('/api/agent/read', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof payload?.error === 'string' ? payload.error : 'تعذر قراءة الملف وتحليله.');
  }
  const result = payload as AgentReadResponse;
  if (!result.analysis.officialCorrection) {
    try { await applyApprovedAnswerMemory(result.analysis); } catch (error) { console.warn('تعذر قراءة ذاكرة الإجابات المحلية', error); }
  }
  return result;
}
