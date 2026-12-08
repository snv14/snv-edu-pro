import DOMPurify from 'dompurify';

/**
 * تنظيف أي HTML/SVG قبل إدراجه في الصفحة (dangerouslySetInnerHTML / innerHTML) بمكتبة DOMPurify.
 * المصادر قد تكون غير موثوقة: مذكرات مستوردة، مزامنة سحابية، ناتج ذكاء اصطناعي، أو localStorage معدَّل.
 *
 * ملاحظة: التطبيق SPA بلا عرض على الخادم؛ في بيئة بلا DOM (اختبارات Node فقط) لا تعمل DOMPurify،
 * فيُعاد النص كما هو لأن الإخراج لا يصل إلى أي متصفح هناك.
 */

const canSanitize = () => typeof window !== 'undefined' && typeof window.document !== 'undefined' && DOMPurify.isSupported;

let hooksInstalled = false;
const installHooks = () => {
  if (hooksInstalled) return;
  hooksInstalled = true;
  // أي رابط داخل المحتوى المنظف يفتح بأمان (لا وصول إلى window.opener).
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node instanceof Element && node.tagName === 'A' && node.getAttribute('target') === '_blank') {
      node.setAttribute('rel', 'noopener noreferrer');
    }
  });
};

/** نص منسَّق بالأقلام (span ملوّن، تسطير، غامق، سطر جديد) — لا شيء غير ذلك. */
export function sanitizeRichText(html: string): string {
  const value = String(html ?? '');
  if (!canSanitize()) return value;
  installHooks();
  return DOMPurify.sanitize(value, {
    ALLOWED_TAGS: ['span', 'u', 'b', 'strong', 'i', 'em', 'br', 'sub', 'sup'],
    ALLOWED_ATTR: ['class', 'style'],
    ALLOW_DATA_ATTR: false,
  });
}

/** رسم SVG علمي: عناصر SVG فقط، بلا script ولا foreignObject ولا معالجات أحداث ولا روابط خارجية. */
export function sanitizeSvg(svg: string): string {
  const value = String(svg ?? '');
  if (!canSanitize()) return value;
  installHooks();
  return DOMPurify.sanitize(value, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed', 'use', 'animate', 'set', 'animateMotion', 'animateTransform'],
    FORBID_ATTR: ['xlink:href', 'href'],
    ALLOW_DATA_ATTR: false,
  });
}

/** ترميز نص ليُدرج داخل HTML كنص (مثلاً عنوان نافذة الطباعة). */
export function escapeHtmlText(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** نسخة HTML كاملة لصفحة طباعة: يُبقي التنسيق والجداول وSVG ويزيل السكربتات ومعالجات الأحداث. */
export function sanitizePrintHtml(html: string): string {
  const value = String(html ?? '');
  if (!canSanitize()) return value;
  installHooks();
  return DOMPurify.sanitize(value, {
    USE_PROFILES: { html: true, svg: true, svgFilters: true },
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'foreignObject'],
    ALLOW_DATA_ATTR: true,
  });
}
