/**
 * Pure client-side PDF 1.4 generator for Note-ation paginated score sheets.
 * Renders each `.sheet-page` (SVG notation + typography headers/footers) to a crisp
 * 2x high-DPI canvas, embeds JPEG streams into a standards-compliant PDF binary,
 * and opens the native iPad Share Sheet (for AirPrint / Save to Files) or downloads `.pdf`.
 */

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

function loadSvgAsImage(svgEl: SVGSVGElement, width: number, height: number): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    if (!clone.getAttribute('width')) clone.setAttribute('width', String(width));
    if (!clone.getAttribute('height')) clone.setAttribute('height', String(height));

    // Inline computed fills/strokes for Tailwind SVG classes (e.g. fill-slate-800) so standalone SVG renders identically
    const origNodes = svgEl.querySelectorAll('text, path, line, rect, circle, ellipse, polygon');
    const cloneNodes = clone.querySelectorAll('text, path, line, rect, circle, ellipse, polygon');
    for (let i = 0; i < origNodes.length && i < cloneNodes.length; i++) {
      const cs = window.getComputedStyle(origNodes[i]);
      const target = cloneNodes[i] as SVGElement;
      if (cs.fill && cs.fill !== 'none' && !target.getAttribute('fill')) {
        target.setAttribute('fill', cs.fill);
      }
      if (cs.stroke && cs.stroke !== 'none' && !target.getAttribute('stroke')) {
        target.setAttribute('stroke', cs.stroke);
      }
      if (origNodes[i].tagName.toLowerCase() === 'text') {
        if (!target.getAttribute('font-family') && cs.fontFamily) target.setAttribute('font-family', cs.fontFamily);
        if (!target.getAttribute('font-size') && cs.fontSize) target.setAttribute('font-size', cs.fontSize);
        if (!target.getAttribute('font-weight') && cs.fontWeight) target.setAttribute('font-weight', cs.fontWeight);
        if (!target.getAttribute('font-style') && cs.fontStyle) target.setAttribute('font-style', cs.fontStyle);
      }
    }

    const xml = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

async function renderSheetPageToJpeg(
  pageEl: HTMLElement,
  dpiScale: number = 2
): Promise<{ jpegBytes: Uint8Array; widthPx: number; heightPx: number; widthPt: number; heightPt: number }> {
  const pageRect = pageEl.getBoundingClientRect();
  const w = Math.max(1, Math.round(pageRect.width));
  const h = Math.max(1, Math.round(pageRect.height));

  const canvas = document.createElement('canvas');
  canvas.width = w * dpiScale;
  canvas.height = h * dpiScale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.scale(dpiScale, dpiScale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  // 1. Draw border lines of header / footer containers (excluding .no-print drag guides)
  const borderedEls = pageEl.querySelectorAll('div');
  borderedEls.forEach((el) => {
    if (el.closest('.no-print')) return;
    const cs = window.getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const x = r.left - pageRect.left;
    const y = r.top - pageRect.top;
    if (parseFloat(cs.borderBottomWidth) > 0 && cs.borderBottomStyle !== 'none') {
      ctx.strokeStyle = cs.borderBottomColor || '#cbd5e1';
      ctx.lineWidth = parseFloat(cs.borderBottomWidth);
      ctx.beginPath();
      ctx.moveTo(x, y + r.height);
      ctx.lineTo(x + r.width, y + r.height);
      ctx.stroke();
    }
    if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') {
      ctx.strokeStyle = cs.borderTopColor || '#cbd5e1';
      ctx.lineWidth = parseFloat(cs.borderTopWidth);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + r.width, y);
      ctx.stroke();
    }
  });

  // 2. Draw all SVG notation layers at their exact bounding boxes
  const svgs = Array.from(pageEl.querySelectorAll('svg'));
  for (const svg of svgs) {
    if (svg.closest('.no-print')) continue;
    const r = svg.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    try {
      const img = await loadSvgAsImage(svg, r.width, r.height);
      ctx.drawImage(img, r.left - pageRect.left, r.top - pageRect.top, r.width, r.height);
    } catch {
      // Continue rendering remaining SVGs if one fails
    }
  }

  // 3. Draw HTML text nodes (title, subtitle, composer, arranger, tempo, measure numbers, staff labels, footer)
  const walker = document.createTreeWalker(pageEl, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const text = node.textContent?.trim();
    const parent = node.parentElement;
    if (text && parent && !parent.closest('svg') && !parent.closest('.no-print')) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        const cs = window.getComputedStyle(parent);
        const fontStyle = cs.fontStyle && cs.fontStyle !== 'normal' ? `${cs.fontStyle} ` : '';
        const fontWeight = cs.fontWeight && cs.fontWeight !== '400' ? `${cs.fontWeight} ` : '';
        ctx.font = `${fontStyle}${fontWeight}${cs.fontSize} ${cs.fontFamily}`;
        ctx.fillStyle = cs.color || '#0f172a';
        ctx.textBaseline = 'top';
        ctx.fillText(text, r.left - pageRect.left, r.top - pageRect.top);
      }
    }
    node = walker.nextNode();
  }

  const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
  const base64 = dataUrl.split(',')[1] || '';
  const pxToPt = 72 / 96;

  return {
    jpegBytes: base64ToUint8Array(base64),
    widthPx: canvas.width,
    heightPx: canvas.height,
    widthPt: w * pxToPt,
    heightPt: h * pxToPt,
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
  const safeName = (title || 'Score').replace(/[^a-z0-9_\-\s]/gi, '').trim().replace(/\s+/g, '_') || 'Score';
  const filename = `${safeName}.pdf`;
  const pdfBlob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });

  // Prefer native Share Sheet on iPadOS / iOS PWAs (opens AirPrint, Save to Files, AirDrop, etc.)
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const pdfFile = new File([pdfBlob], filename, { type: 'application/pdf' });
      if (!navigator.canShare || navigator.canShare({ files: [pdfFile] })) {
        await navigator.share({
          files: [pdfFile],
          title: title || 'Note-ation Score',
        });
        return true;
      }
    } catch (err) {
      // If user dismissed share sheet (AbortError), treat as handled; otherwise fall back to download
      if (err instanceof Error && err.name === 'AbortError') {
        return true;
      }
    }
  }

  // Standard client-side Blob download fallback (works on Desktop Chrome, Safari, Firefox, Edge)
  const url = URL.createObjectURL(pdfBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}
