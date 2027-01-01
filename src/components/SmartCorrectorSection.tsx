import React, { useEffect, useRef, useState } from 'react';
import type { CorrectionMemoData } from '../services/correctionMemoModel';

interface SmartCorrectorSectionProps {
  /** مسودة المساعد تُنقل إلى المصحح عند إرسالها من المحادثة. */
  initialData?: CorrectionMemoData | null;
}

/**
 * قسم «المصحح» داخل المنصة. نُعرض تطبيق المصحح المستقل داخل إطار بنفس الأصل،
 * حتى لا تتغير بقية أقسام المنصة أو شريط تنقلها.
 */
export const SmartCorrectorSection: React.FC<SmartCorrectorSectionProps> = ({ initialData = null }) => {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [frameReady, setFrameReady] = useState(false);

  useEffect(() => {
    if (!frameReady || !initialData) return;
    frameRef.current?.contentWindow?.postMessage(
      { type: 'snv:load-correction-draft', draft: initialData },
      window.location.origin,
    );
  }, [frameReady, initialData]);

  useEffect(() => {
    const handleFileRequest = async (event: MessageEvent) => {
      const frame = frameRef.current;
      if (!frame || event.origin !== window.location.origin || event.source !== frame.contentWindow) return;
      const data = event.data as {
        type?: unknown;
        requestId?: unknown;
        name?: unknown;
        mimeType?: unknown;
        dataUrl?: unknown;
      } | null;
      if (
        data?.type !== 'snv:read-correction-file'
        || typeof data.requestId !== 'string'
        || typeof data.name !== 'string'
        || typeof data.mimeType !== 'string'
        || typeof data.dataUrl !== 'string'
      ) return;

      const respond = (payload: Record<string, unknown>) => {
        frame.contentWindow?.postMessage(
          { type: 'snv:correction-file-result', requestId: data.requestId, ...payload },
          window.location.origin,
        );
      };

      try {
        const { readWithLocalReader } = await import('../services/localReader');
        const result = await readWithLocalReader({
          name: data.name,
          mimeType: data.mimeType,
          dataUrl: data.dataUrl,
        });
        respond({ text: result.text, notes: result.notes, needsVision: result.needsVision });
      } catch (error) {
        respond({ error: error instanceof Error ? error.message : 'تعذر قراءة الملف.' });
      }
    };

    window.addEventListener('message', handleFileRequest);
    return () => window.removeEventListener('message', handleFileRequest);
  }, []);

  return (
    <div className="flex-1 min-h-0 w-full overflow-hidden bg-white" dir="rtl">
      <iframe
        ref={frameRef}
        src="/mosahheh.html"
        title="المصحح — الإجابة النموذجية وسلّم التنقيط"
        aria-label="المصحح — الإجابة النموذجية وسلّم التنقيط"
        className="w-full h-full min-h-[calc(100vh-5rem)] border-0"
        onLoad={() => setFrameReady(true)}
      />
    </div>
  );
};
