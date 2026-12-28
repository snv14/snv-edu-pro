/**
 * Builds a clean, filesystem-safe download filename for extracted archive images
 * while preserving the original file extension from imageUrl.
 */
export const getArchiveImageFileName = (
  title: string,
  imageUrl: string,
  sourcePage?: number
): string => {
  const cleanUrl = (imageUrl || '').split('?')[0].split('#')[0];
  const extMatch = cleanUrl.match(/\.(png|jpe?g|webp|gif|svg)$/i);
  const ext = extMatch ? `.${extMatch[1].toLowerCase().replace('jpeg', 'jpg')}` : '.png';

  const safeTitle = (title || 'image')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/[·•—–]/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);

  const pagePrefix = sourcePage && sourcePage > 0 ? `ص${sourcePage}_` : '';
  return `${pagePrefix}${safeTitle || 'image'}${ext}`;
};

/** Identify the actual file format so downloads retain a usable extension. */
export function detectArchiveImageFormat(bytes: Uint8Array): { extension: string; mime: string } | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { extension: 'jpg', mime: 'image/jpeg' };
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b)) return { extension: 'png', mime: 'image/png' };
  const header = new TextDecoder().decode(bytes.subarray(0, 512)).trimStart();
  if (/^GIF8[79]a/.test(header)) return { extension: 'gif', mime: 'image/gif' };
  if (header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP') return { extension: 'webp', mime: 'image/webp' };
  if (/^(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(header)) return { extension: 'svg', mime: 'image/svg+xml' };
  return null;
}

export async function downloadArchiveImage(url: string, title: string, page?: number): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Image unavailable');
  const bytes = new Uint8Array(await response.arrayBuffer());
  const format = detectArchiveImageFormat(bytes);
  if (!format) throw new Error('Response is not an image');
  const objectUrl = URL.createObjectURL(new Blob([bytes], { type: format.mime }));
  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = getArchiveImageFileName(title, `image.${format.extension}`, page);
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  }
}

export function handleArchiveImageDownload(event: {
  preventDefault(): void;
  stopPropagation(): void;
  currentTarget: HTMLAnchorElement;
}): void {
  event.preventDefault();
  event.stopPropagation();
  const { href, download } = event.currentTarget;
  const title = download.replace(/\.(png|jpe?g|webp|gif|svg)$/i, '');
  void downloadArchiveImage(href, title).catch(() => {
    window.alert('تعذر تنزيل الصورة الأصلية. تحقق من توفرها ثم أعد المحاولة.');
  });
}
