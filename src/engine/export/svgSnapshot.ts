/**
 * Shared SVG cloning, style-inlining, and sheet-page canvas rasterization helpers.
 * Reused across PDF, PNG, SVG, and MP4 Video exporters for 100% visual consistency.
 */

export function cloneSvgWithInlinedStyles(
  svgEl: SVGSVGElement,
  width?: number,
  height?: number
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

export function loadSvgAsImage(
  svgEl: SVGSVGElement,
  width: number,
  height: number
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const clone = cloneSvgWithInlinedStyles(svgEl, width, height);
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
