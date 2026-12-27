/**
 * Pure client-side PNG (2x / 3x high-DPI) and vector SVG exporter for NoteationWeb.
 * Works on paginated `.sheet-page` containers or standalone staff SVG elements.
 */

import { sanitizeFilename, triggerBlobDownload } from './download';
import {
  cloneSvgWithInlinedStyles,
  getEmbeddedMusicFontsCss,
  renderSheetPageToCanvas,
} from './svgSnapshot';

export type ImageDpiScale = 2 | 3;

export interface ImageExportOptions {
  title?: string;
  dpiScale?: ImageDpiScale;
  pageScope?: 'all' | 'first';
  onProgress?: (progress: number, stage: string) => void;
}

/**
 * Composes a full `.sheet-page` DOM element (its header/footer text + all notation SVGs)
 * into a single standalone vector SVG document string.
 */
export function buildStandalonePageSvg(pageEl: HTMLElement, embeddedFontCss?: string): string {
  const pageRect = pageEl.getBoundingClientRect();
  const w = Math.max(1, Math.round(pageRect.width) || 820);
  const h = Math.max(1, Math.round(pageRect.height) || 1060);

  const svgNS = 'http://www.w3.org/2000/svg';
  const root = document.createElementNS(svgNS, 'svg');
  root.setAttribute('xmlns', svgNS);
  root.setAttribute('width', String(w));
  root.setAttribute('height', String(h));
  root.setAttribute('viewBox', `0 0 ${w} ${h}`);

  if (embeddedFontCss && embeddedFontCss.trim().length > 0) {
    const defs = document.createElementNS(svgNS, 'defs');
    const styleEl = document.createElementNS(svgNS, 'style');
    styleEl.textContent = embeddedFontCss;
    defs.appendChild(styleEl);
    root.appendChild(defs);
  }

  const bg = document.createElementNS(svgNS, 'rect');
  bg.setAttribute('x', '0');
  bg.setAttribute('y', '0');
  bg.setAttribute('width', String(w));
  bg.setAttribute('height', String(h));
  bg.setAttribute('fill', '#ffffff');
  root.appendChild(bg);

  const svgs = Array.from(pageEl.querySelectorAll('svg'));
  for (const svg of svgs) {
    if (svg.closest('.no-print')) continue;
    const r = svg.getBoundingClientRect();
    const x = Math.round((r.left - pageRect.left) * 10) / 10;
    const y = Math.round((r.top - pageRect.top) * 10) / 10;
    const sw = r.width > 0 ? r.width : Number(svg.getAttribute('width')) || w;
    const sh = r.height > 0 ? r.height : Number(svg.getAttribute('height')) || 120;

    const cloned = cloneSvgWithInlinedStyles(svg, sw, sh);
    cloned.setAttribute('x', String(x));
    cloned.setAttribute('y', String(y));
    cloned.setAttribute('width', String(sw));
    cloned.setAttribute('height', String(sh));
    root.appendChild(cloned);
  }

  // Inline HTML text nodes (title, composer, footer, page numbers)
  if (typeof document.createTreeWalker === 'function' && typeof document.createRange === 'function') {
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
          const textEl = document.createElementNS(svgNS, 'text');
          textEl.setAttribute('x', String(Math.round((r.left - pageRect.left) * 10) / 10));
          textEl.setAttribute('y', String(Math.round((r.top - pageRect.top + r.height * 0.82) * 10) / 10));
          textEl.setAttribute('fill', cs.color || '#0f172a');
          if (cs.fontFamily) textEl.setAttribute('font-family', cs.fontFamily);
          if (cs.fontSize) textEl.setAttribute('font-size', cs.fontSize);
          if (cs.fontWeight && cs.fontWeight !== '400') textEl.setAttribute('font-weight', cs.fontWeight);
          if (cs.fontStyle && cs.fontStyle !== 'normal') textEl.setAttribute('font-style', cs.fontStyle);
          textEl.textContent = text;
          root.appendChild(textEl);
        }
      }
      node = walker.nextNode();
    }
  }

  const xml = new XMLSerializer().serializeToString(root);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${xml}`;
}

export async function exportSheetPagesToSvg(
  containerEl: HTMLElement,
  options: ImageExportOptions = {}
): Promise<number> {
  const { title = 'Score', pageScope = 'all', onProgress } = options;
  const allPages = Array.from(containerEl.querySelectorAll('.sheet-page')) as HTMLElement[];
  const pages = pageScope === 'first' ? allPages.slice(0, 1) : allPages;
  if (pages.length === 0) return 0;

  const baseName = sanitizeFilename(title, 'Score');
  const embeddedFontCss = await getEmbeddedMusicFontsCss();
  pages.forEach((pageEl, idx) => {
    onProgress?.(idx / pages.length, `Exporting SVG page ${idx + 1} of ${pages.length}…`);
    const svgString = buildStandalonePageSvg(pageEl, embeddedFontCss);
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const filename = pages.length === 1 ? `${baseName}.svg` : `${baseName}_p${idx + 1}.svg`;
    triggerBlobDownload(blob, filename);
  });

  onProgress?.(1.0, 'SVG ready');
  return pages.length;
}

export async function exportSheetPagesToPng(
  containerEl: HTMLElement,
  options: ImageExportOptions = {}
): Promise<number> {
  const { title = 'Score', dpiScale = 2, pageScope = 'all', onProgress } = options;
  const allPages = Array.from(containerEl.querySelectorAll('.sheet-page')) as HTMLElement[];
  const pages = pageScope === 'first' ? allPages.slice(0, 1) : allPages;
  if (pages.length === 0) return 0;

  const baseName = sanitizeFilename(title, 'Score');
  for (let idx = 0; idx < pages.length; idx++) {
    onProgress?.(idx / pages.length, `Rendering PNG page ${idx + 1} of ${pages.length}…`);
    const { canvas } = await renderSheetPageToCanvas(pages[idx], dpiScale);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG'))),
        'image/png'
      );
    });
    const filename = pages.length === 1 ? `${baseName}.png` : `${baseName}_p${idx + 1}.png`;
    triggerBlobDownload(blob, filename);
  }

  onProgress?.(1.0, 'PNG ready');
  return pages.length;
}
