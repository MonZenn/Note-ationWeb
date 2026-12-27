/**
 * Shared SVG cloning, style-inlining, SMuFL font-embedding, and sheet-page canvas
 * rasterization helpers. Reused across PDF, PNG, SVG, and MP4 Video exporters.
 */

const SMUFL_FONT_URLS: Record<string, string> = {
  Bravura: 'https://cdn.jsdelivr.net/npm/@vexflow-fonts/bravura/bravura.woff2',
  Leland: 'https://cdn.jsdelivr.net/npm/@vexflow-fonts/leland/leland.woff2',
  Petaluma: 'https://cdn.jsdelivr.net/npm/@vexflow-fonts/petaluma/petaluma.woff2',
};

const embeddedFontDataUriCache = new Map<string, string>();
let embeddedFontsCssPromise: Promise<string> | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Fetches and base64-encodes NoteationWeb's SMuFL music engraving fonts (Bravura,
 * Leland, Petaluma) as inline `@font-face` data URIs. Required because browsers block
 * external font URLs inside `<img src="blob:...svg">` rasterization.
 */
export async function getEmbeddedMusicFontsCss(): Promise<string> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return '';
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  if (/jsdom|happy-dom/i.test(ua)) return '';
  if (
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: { MODE?: string } }).env?.MODE === 'test'
  ) {
    return '';
  }

  if (embeddedFontsCssPromise) return embeddedFontsCssPromise;

  embeddedFontsCssPromise = (async () => {
    const rules: string[] = [];
    await Promise.all(
      Object.entries(SMUFL_FONT_URLS).map(async ([family, url]) => {
        try {
          let dataUri = embeddedFontDataUriCache.get(family);
          if (!dataUri) {
            const resp = await fetch(url, { mode: 'cors' });
            if (!resp.ok) return;
            const buf = await resp.arrayBuffer();
            dataUri = `data:font/woff2;base64,${arrayBufferToBase64(buf)}`;
            embeddedFontDataUriCache.set(family, dataUri);
          }
          rules.push(
            `@font-face { font-family: '${family}'; src: url('${dataUri}') format('woff2'); font-weight: normal; font-style: normal; }`
          );
        } catch {
          // Ignore network failures for individual fonts
        }
      })
    );
    return rules.join('\n');
  })();

  return embeddedFontsCssPromise;
}

export function cloneSvgWithInlinedStyles(
  svgEl: SVGSVGElement,
  width?: number,
  height?: number,
  embeddedFontCss?: string
): SVGSVGElement {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  if (width !== undefined && !clone.getAttribute('width')) {
    clone.setAttribute('width', String(width));
  }
  if (height !== undefined && !clone.getAttribute('height')) {
    clone.setAttribute('height', String(height));
  }

  // Strip interactive-only / non-print overlays (e.g. cursor, ghost note, drag selection)
  const noPrintNodes = clone.querySelectorAll('.no-print, [data-testid="insertion-cursor"], [data-testid="ghost-note"]');
  noPrintNodes.forEach((node) => node.remove());

  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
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
        if (!target.getAttribute('font-family') && cs.fontFamily) {
          target.setAttribute('font-family', cs.fontFamily);
        }
        if (!target.getAttribute('font-size') && cs.fontSize) {
          target.setAttribute('font-size', cs.fontSize);
        }
        if (!target.getAttribute('font-weight') && cs.fontWeight) {
          target.setAttribute('font-weight', cs.fontWeight);
        }
        if (!target.getAttribute('font-style') && cs.fontStyle) {
          target.setAttribute('font-style', cs.fontStyle);
        }
      }
    }
  }

  if (embeddedFontCss && embeddedFontCss.trim().length > 0) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const defs = document.createElementNS(svgNS, 'defs');
    const styleEl = document.createElementNS(svgNS, 'style');
    styleEl.textContent = embeddedFontCss;
    defs.appendChild(styleEl);
    clone.insertBefore(defs, clone.firstChild);
  }

  return clone;
}

export function serializeSvgElement(
  svgEl: SVGSVGElement,
  width?: number,
  height?: number
): string {
  const clone = cloneSvgWithInlinedStyles(svgEl, width, height);
  const xml = new XMLSerializer().serializeToString(clone);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${xml}`;
}

export async function loadSvgAsImage(
  svgEl: SVGSVGElement,
  width: number,
  height: number
): Promise<HTMLImageElement> {
  const fontCss = await getEmbeddedMusicFontsCss();
  return new Promise((resolve, reject) => {
    const clone = cloneSvgWithInlinedStyles(svgEl, width, height, fontCss);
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

export interface RenderedSheetCanvas {
  canvas: HTMLCanvasElement;
  widthCssPx: number;
  heightCssPx: number;
  dpiScale: number;
}

/**
 * Renders a `.sheet-page` DOM element (SVG notation + HTML headers/footers/borders)
 * onto an offscreen white-backed Canvas at the specified DPI scale.
 */
export async function renderSheetPageToCanvas(
  pageEl: HTMLElement,
  dpiScale: number = 2
): Promise<RenderedSheetCanvas> {
  const pageRect = pageEl.getBoundingClientRect();
  const w = Math.max(1, Math.round(pageRect.width));
  const h = Math.max(1, Math.round(pageRect.height));

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * dpiScale);
  canvas.height = Math.round(h * dpiScale);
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

  return { canvas, widthCssPx: w, heightCssPx: h, dpiScale };
}
