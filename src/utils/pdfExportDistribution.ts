import { jsPDF } from "jspdf";
import { safeHtml2Canvas, sanitizeOklchForHtml2Canvas } from "./html2canvasSanitizer";
import {
  applyHandwritingCssVars,
  getEffectiveExportFontFamily,
  isHandwritingActiveFor,
  loadHandwritingSettings,
} from "../services/handwritingStyle";

export type DistributionOrientation = "portrait" | "landscape";

import { waitForImages } from './exportDom';
import { compactSheetExport } from './compactExportLayout';

export const generateDistributionPdf = async (
  pageElements: HTMLElement[],
  orientation: DistributionOrientation = "portrait",
  filename = "التدرج_السنوي.pdf"
): Promise<void> => {
  const validElements = pageElements.filter(el => el && el.childElementCount > 0);
  if (!validElements.length) throw new Error("لا توجد صفحات صالحة للتصدير");
  const hwStyle = loadHandwritingSettings();
  const hwActive = isHandwritingActiveFor("general", hwStyle);
  const exportFont = getEffectiveExportFontFamily("pdf", hwStyle, "general");
  applyHandwritingCssVars(hwStyle);
  if (document.fonts?.ready) await document.fonts.ready;

  const landscape = orientation === "landscape";
  const pdf = new jsPDF({
    orientation: landscape ? "landscape" : "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
    putOnlyUsedFonts: true,
  });

  const pageWidth = landscape ? 297 : 210;
  const pageHeight = landscape ? 210 : 297;

  for (let i = 0; i < validElements.length; i++) {
    const source = validElements[i];
    const page = source.cloneNode(true) as HTMLElement;

    page.style.width = landscape ? "297mm" : "210mm";
    // ارتفاع الصفحة لا يقل عن A4، ويمتد إن طال المحتوى ثم يُصغَّر ليلائم الصفحة بدل قصّه.
    page.style.height = "auto";
    page.style.minHeight = landscape ? "210mm" : "297mm";
    page.style.maxWidth = "none";
    page.style.margin = "0";
    page.style.padding = "10mm";
    page.style.boxShadow = "none";
    page.style.border = "none";
    page.style.borderRadius = "0";
    page.style.background = "#ffffff";
    page.style.backdropFilter = "none";
    page.style.setProperty("-webkit-backdrop-filter", "none");
    page.style.setProperty("font-family", exportFont);
    if (hwActive) page.classList.add("hw-notebook-scope");
    page.style.setProperty("-webkit-print-color-adjust", "exact");
    page.style.setProperty("print-color-adjust", "exact");

    page.querySelectorAll<HTMLElement>("[class*='print:hidden']").forEach(el => {
      el.style.display = "none";
    });

    const host = document.createElement("div");
    host.style.position = "fixed";
    host.style.left = "0";
    host.style.top = "0";
    host.style.width = page.style.width;
    host.style.height = "auto";
    host.style.overflow = "visible";
    host.style.background = "#ffffff";
    host.style.zIndex = "99999";
    host.style.pointerEvents = "none";
    host.style.opacity = "1";
    host.style.direction = "rtl";
    host.style.fontFamily = exportFont;
    host.appendChild(page);
    document.body.appendChild(host);

    try {
      compactSheetExport(page);
      await waitForImages(page);
      await new Promise<void>(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );

      const canvas = await safeHtml2Canvas(page, {
        scale: 1.8,
        useCORS: true,
        allowTaint: false,
        backgroundColor: "#ffffff",
        logging: false,
        scrollX: 0,
        scrollY: 0,
        onclone: (clonedDoc) => {
          sanitizeOklchForHtml2Canvas(clonedDoc);
        },
      });

      if (i > 0) pdf.addPage("a4", landscape ? "landscape" : "portrait");
      const naturalHeight = (canvas.height / canvas.width) * pageWidth;
      const fitScale = naturalHeight > pageHeight ? pageHeight / naturalHeight : 1;
      const drawWidth = pageWidth * fitScale;
      const drawHeight = Math.min(naturalHeight, pageHeight);
      const offsetX = (pageWidth - drawWidth) / 2;
      pdf.addImage(canvas.toDataURL("image/png"), "PNG", offsetX, 0, drawWidth, drawHeight, undefined, "FAST");

      // تفريغ الذاكرة
      canvas.width = 1;
      canvas.height = 1;
    } finally {
      host.remove();
    }
  }

  pdf.save(filename);
};
