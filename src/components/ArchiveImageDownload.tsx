import React, { useState } from 'react';
import { downloadArchiveImage } from '../utils/archiveImageDownload';

export function ArchiveImageDownload({ url, title, page }: { url: string; title: string; page?: number }) {
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    setError(false);
    try { await downloadArchiveImage(url, title, page); }
    catch { setError(true); }
    finally { setBusy(false); }
  };
  return (
    <span className="no-print print:hidden inline-flex flex-col items-center gap-1" data-html2canvas-ignore="true">
      <button type="button" disabled={busy} onClick={() => void download()}
        className="rounded-lg bg-blue-700 px-3 py-1 text-xs font-bold text-white disabled:opacity-60">
        {busy ? 'جارٍ التنزيل' : 'تنزيل الصورة'}
      </button>
      {error && <span role="alert" className="text-xs text-red-700">تعذر تنزيل الصورة الأصلية. تحقق من توفرها.</span>}
    </span>
  );
}
