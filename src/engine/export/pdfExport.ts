/**
 * Pure client-side PDF 1.4 generator for Note-ation paginated score sheets.
 * Renders each `.sheet-page` (SVG notation + typography headers/footers) to a crisp
 * 2x high-DPI canvas, embeds JPEG streams into a standards-compliant PDF binary,
 * and opens the native iPad Share Sheet (for AirPrint / Save to Files) or downloads `.pdf`.
 */

import { sanitizeFilename, shareOrDownloadBlob } from './download';
import { renderSheetPageToCanvas } from './svgSnapshot';

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Builds a minimal, standards-compliant PDF 1.4 document from an array of JPEG page images.
 */
export function buildPdfFromJpegPages(
  pages: { jpegBytes: Uint8Array; widthPx: number; heightPx: number; widthPt: number; heightPt: number }[]
): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let cursor = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    cursor += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    cursor += b.length;
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  // Object 1: Catalog, Object 2: Pages
  // Each page i uses 3 objects: Page (3 + 3*i), Image XObject (4 + 3*i), Content Stream (5 + 3*i)
  const pageObjIds = pages.map((_, i) => 3 + i * 3);

  offsets[1] = cursor;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets[2] = cursor;
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`);

  pages.forEach((p, i) => {
    const pageId = 3 + i * 3;
    const imgId = 4 + i * 3;
    const contentId = 5 + i * 3;
    const wPt = p.widthPt.toFixed(2);
    const hPt = p.heightPt.toFixed(2);

    offsets[pageId] = cursor;
    pushStr(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );

    offsets[imgId] = cursor;
    pushStr(
      `${imgId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.widthPx} /Height ${p.heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(p.jpegBytes);
    pushStr('\nendstream\nendobj\n');

    const streamStr = `q\n${wPt} 0 0 ${hPt} 0 0 cm\n/Im0 Do\nQ\n`;
    offsets[contentId] = cursor;
    pushStr(`${contentId} 0 obj\n<< /Length ${streamStr.length} >>\nstream\n${streamStr}endstream\nendobj\n`);
  });

  const xrefOffset = cursor;
  const totalObjs = 3 + pages.length * 3;
  pushStr(`xref\n0 ${totalObjs}\n`);
  pushStr('0000000000 65535 f \n');
  for (let id = 1; id < totalObjs; id++) {
    pushStr(`${String(offsets[id] || 0).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  const out = new Uint8Array(cursor);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

async function renderSheetPageToJpeg(
  pageEl: HTMLElement,
  dpiScale: number = 2
): Promise<{ jpegBytes: Uint8Array; widthPx: number; heightPx: number; widthPt: number; heightPt: number }> {
  const { canvas, widthCssPx, heightCssPx } = await renderSheetPageToCanvas(pageEl, dpiScale);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
  const base64 = dataUrl.split(',')[1] || '';
  const pxToPt = 72 / 96;

  return {
    jpegBytes: base64ToUint8Array(base64),
    widthPx: canvas.width,
    heightPx: canvas.height,
    widthPt: widthCssPx * pxToPt,
    heightPt: heightCssPx * pxToPt,
  };
}

/**
 * Exports all rendered `.sheet-page` elements inside a container to a real `.pdf` file.
 * Uses native Share Sheet on iPadOS/iOS (supporting AirPrint & Save to Files) with Blob download fallback.
 */
export async function exportSheetPagesToPdf(containerEl: HTMLElement, title: string = 'Score'): Promise<boolean> {
  const pageEls = Array.from(containerEl.querySelectorAll('.sheet-page')) as HTMLElement[];
  if (pageEls.length === 0) return false;

  const renderedPages = [];
  for (const pageEl of pageEls) {
    renderedPages.push(await renderSheetPageToJpeg(pageEl, 2));
  }

  const pdfBytes = buildPdfFromJpegPages(renderedPages);
  const filename = `${sanitizeFilename(title, 'Score')}.pdf`;
  const pdfBlob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });

  return shareOrDownloadBlob(pdfBlob, filename, {
    title: title || 'Note-ation Score',
    preferShareSheet: true,
  });
}
