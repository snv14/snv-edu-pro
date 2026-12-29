/**
 * Compact spacing for export copies. The editable source remains untouched.
 * Keep the original aspect ratio and never enlarge illustrations.
 */
export function compactMemoExport(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('td, th').forEach(cell => {
    const style = getComputedStyle(cell);
    cell.style.paddingTop = `${Math.min(2, parseFloat(style.paddingTop) || 0)}px`;
    cell.style.paddingBottom = `${Math.min(2, parseFloat(style.paddingBottom) || 0)}px`;
    cell.style.lineHeight = '1.3';
  });
  root.querySelectorAll<HTMLElement>('.memo-diagram-block').forEach(block => {
    block.style.marginTop = '3px';
    block.style.gap = '3px';
    const multiple = block.querySelectorAll('.memo-diagram-item').length > 1;
    block.querySelectorAll<HTMLElement | SVGElement>('.memo-diagram-item img, .memo-diagram-item svg').forEach(media => {
      media.style.maxHeight = multiple ? '145px' : '190px';
      media.style.maxWidth = multiple ? 'min(100%, 235px)' : 'min(100%, 420px)';
      media.style.width = 'auto';
      media.style.height = 'auto';
      media.style.marginLeft = 'auto';
      media.style.marginRight = 'auto';
      media.style.display = 'block';
    });
  });
  root.querySelectorAll<HTMLElement>('.memo-diagram-item').forEach(item => {
    item.style.justifyContent = 'flex-start';
    item.style.padding = '3px';
  });
}

/** Tighten only table spacing in a cloned printable sheet. */
export function compactSheetExport(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('td, th').forEach(cell => {
    const style = getComputedStyle(cell);
    cell.style.paddingTop = `${Math.min(3, parseFloat(style.paddingTop) || 0)}px`;
    cell.style.paddingBottom = `${Math.min(3, parseFloat(style.paddingBottom) || 0)}px`;
  });
}

/** Compact assessment copies while keeping diagrams proportional. */
export function compactAssessmentExport(root: HTMLElement): void {
  compactSheetExport(root);
  root.querySelectorAll<HTMLImageElement>('img').forEach(image => {
    image.style.maxHeight = '190px';
    image.style.maxWidth = '100%';
    image.style.objectFit = 'contain';
  });
}
