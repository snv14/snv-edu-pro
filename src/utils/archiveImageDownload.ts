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
