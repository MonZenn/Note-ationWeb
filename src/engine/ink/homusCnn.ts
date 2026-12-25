import type { InkStroke } from './musicInkRecognizer';

export type HomusClassName =
  | 'Whole-Note'
  | 'Half-Note'
  | 'Quarter-Note'
  | 'Eighth-Note'
  | 'Sixteenth-Note'
  | 'Thirty-Two-Note'
  | 'Whole-Half-Rest'
  | 'Quarter-Rest'
  | 'Eighth-Rest'
  | 'Sixteenth-Rest'
  | 'Barline'
  | 'Sharp'
  | 'Flat'
  | 'Natural'
  | 'Dot';

export interface HomusPrediction {
  label: HomusClassName;
  probability: number;
}

export interface HomusLayerSpec {
  weightShape: number[];
  weightOffset: number;
  weightLength: number;
  weightScale: number;
  biasOffset: number;
  biasLength: number;
}

export interface HomusModelManifest {
  version: number;
  inputSize: number;
  classes: HomusClassName[];
  valTop1Accuracy?: number;
  layers: {
    conv1: HomusLayerSpec;
    conv2: HomusLayerSpec;
    conv3: HomusLayerSpec;
    fc1: HomusLayerSpec;
    fc2: HomusLayerSpec;
  };
}

/**
 * Exact 28x28 aspect-preserving stroke rasterizer matched 1:1 with train_homus_cnn.py.
 * Invariant to stroke order, stroke count, and drawing speed.
 */
export function rasterizeStrokesToGrid(strokes: InkStroke[], size = 28): Float32Array {
  const grid = new Float32Array(size * size);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let hasPoints = false;

  for (const s of strokes) {
    for (const p of s.points) {
      hasPoints = true;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }
  if (!hasPoints) return grid;

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const span = Math.max(maxX - minX, maxY - minY, 1.0);
  const normScale = (size - 6.0) / span;
  const centerPx = (size - 1) * 0.5;

  const splat = (px: number, py: number) => {
    const ix = Math.round(px);
    const iy = Math.round(py);
    if (ix < 0 || ix >= size || iy < 0 || iy >= size) return;
    const base = iy * size + ix;
    grid[base] = 1.0;
    if (ix > 0 && grid[base - 1] < 0.45) grid[base - 1] = 0.45;
    if (ix + 1 < size && grid[base + 1] < 0.45) grid[base + 1] = 0.45;
    if (iy > 0 && grid[base - size] < 0.45) grid[base - size] = 0.45;
    if (iy + 1 < size && grid[base + size] < 0.45) grid[base + size] = 0.45;
  };

  for (const s of strokes) {
    const pts = s.points;
    if (pts.length === 0) continue;
    if (pts.length === 1) {
      splat((pts[0].x - cx) * normScale + centerPx, (pts[0].y - cy) * normScale + centerPx);
      continue;
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const x0 = (pts[i].x - cx) * normScale + centerPx;
      const y0 = (pts[i].y - cy) * normScale + centerPx;
      const x1 = (pts[i + 1].x - cx) * normScale + centerPx;
      const y1 = (pts[i + 1].y - cy) * normScale + centerPx;
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.max(1, Math.ceil(dist * 2.0));
      for (let step = 0; step <= steps; step++) {
        const t = step / steps;
        splat(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
      }
    }
  }

  return grid;
}

/**
 * Produces a lightly blurred & L2-normalized raster grid for tolerant
 * few-shot template matching against a user's personal handwriting samples.
 */
export function rasterizeBlurredGrid(strokes: InkStroke[], size = 16): Float32Array {
  const raw = rasterizeStrokesToGrid(strokes, size);
  const out = new Float32Array(size * size);
  let normSq = 0;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let acc = raw[y * size + x] * 4;
      let w = 4;
      if (x > 0) {
        acc += raw[y * size + (x - 1)] * 2;
        w += 2;
      }
      if (x + 1 < size) {
        acc += raw[y * size + (x + 1)] * 2;
        w += 2;
      }
      if (y > 0) {
        acc += raw[(y - 1) * size + x] * 2;
        w += 2;
      }
      if (y + 1 < size) {
        acc += raw[(y + 1) * size + x] * 2;
        w += 2;
      }
      if (x > 0 && y > 0) {
        acc += raw[(y - 1) * size + (x - 1)];
        w += 1;
      }
      if (x + 1 < size && y > 0) {
        acc += raw[(y - 1) * size + (x + 1)];
        w += 1;
      }
      if (x > 0 && y + 1 < size) {
        acc += raw[(y + 1) * size + (x - 1)];
        w += 1;
      }
      if (x + 1 < size && y + 1 < size) {
        acc += raw[(y + 1) * size + (x + 1)];
        w += 1;
      }
      const val = acc / w;
      out[y * size + x] = val;
      normSq += val * val;
    }
  }

  const norm = Math.sqrt(normSq);
  if (norm > 1e-6) {
    for (let i = 0; i < out.length; i++) {
      out[i] /= norm;
    }
  }
  return out;
}

interface DequantizedLayer {
  weights: Float32Array;
  bias: Float32Array;
  shape: number[];
}

function dequantizeLayer(spec: HomusLayerSpec, buffer: ArrayBuffer): DequantizedLayer {
  const q = new Int8Array(buffer, spec.weightOffset, spec.weightLength);
  const weights = new Float32Array(spec.weightLength);
  const scale = spec.weightScale;
  for (let i = 0; i < q.length; i++) {
    weights[i] = q[i] * scale;
  }
  const bias = new Float32Array(buffer, spec.biasOffset, spec.biasLength);
  return { weights, bias, shape: spec.weightShape };
}

/**
 * 3x3 Conv2D (padding=1) + ReLU + 2x2 MaxPool2D (stride=2, floor).
 */
function conv3x3ReluPool2x2(
  input: Float32Array,
  inC: number,
  inH: number,
  inW: number,
  layer: DequantizedLayer
): { data: Float32Array; outC: number; outH: number; outW: number } {
  const outC = layer.shape[0];
  const convOut = new Float32Array(outC * inH * inW);
  const w = layer.weights;
  const b = layer.bias;
  const inHW = inH * inW;

  for (let oc = 0; oc < outC; oc++) {
    const ocWBase = oc * inC * 9;
    const ocOutBase = oc * inHW;
    const biasVal = b[oc];

    for (let y = 0; y < inH; y++) {
      for (let x = 0; x < inW; x++) {
        let sum = biasVal;
        for (let ic = 0; ic < inC; ic++) {
          const icInBase = ic * inHW;
          const icWBase = ocWBase + ic * 9;
          for (let ky = -1; ky <= 1; ky++) {
            const iy = y + ky;
            if (iy < 0 || iy >= inH) continue;
            const rowIn = icInBase + iy * inW;
            const rowW = icWBase + (ky + 1) * 3;
            for (let kx = -1; kx <= 1; kx++) {
              const ix = x + kx;
              if (ix < 0 || ix >= inW) continue;
              sum += input[rowIn + ix] * w[rowW + (kx + 1)];
            }
          }
        }
        convOut[ocOutBase + y * inW + x] = sum > 0 ? sum : 0;
      }
    }
  }

  // 2x2 MaxPool (stride=2, floor dimensions)
  const outH = Math.floor(inH / 2);
  const outW = Math.floor(inW / 2);
  const pooled = new Float32Array(outC * outH * outW);
  const outHW = outH * outW;

  for (let c = 0; c < outC; c++) {
    const cIn = c * inHW;
    const cOut = c * outHW;
    for (let py = 0; py < outH; py++) {
      const y0 = py * 2;
      const y1 = y0 + 1;
      for (let px = 0; px < outW; px++) {
        const x0 = px * 2;
        const x1 = x0 + 1;
        const v00 = convOut[cIn + y0 * inW + x0];
        const v01 = convOut[cIn + y0 * inW + x1];
        const v10 = convOut[cIn + y1 * inW + x0];
        const v11 = convOut[cIn + y1 * inW + x1];
        let m = v00 > v01 ? v00 : v01;
        if (v10 > m) m = v10;
        if (v11 > m) m = v11;
        pooled[cOut + py * outW + px] = m;
      }
    }
  }

  return { data: pooled, outC, outH, outW };
}

function linearLayer(
  input: Float32Array,
  layer: DequantizedLayer,
  applyRelu: boolean
): Float32Array {
  const outDim = layer.shape[0];
  const inDim = layer.shape[1];
  const out = new Float32Array(outDim);
  const w = layer.weights;
  const b = layer.bias;

  for (let o = 0; o < outDim; o++) {
    let sum = b[o];
    const rowBase = o * inDim;
    for (let i = 0; i < inDim; i++) {
      sum += input[i] * w[rowBase + i];
    }
    out[o] = applyRelu ? (sum > 0 ? sum : 0) : sum;
  }
  return out;
}

export class HomusCnnModel {
  public readonly classes: HomusClassName[];
  public readonly inputSize: number;
  private readonly conv1: DequantizedLayer;
  private readonly conv2: DequantizedLayer;
  private readonly conv3: DequantizedLayer;
  private readonly fc1: DequantizedLayer;
  private readonly fc2: DequantizedLayer;

  constructor(manifest: HomusModelManifest, buffer: ArrayBuffer) {
    this.classes = manifest.classes;
    this.inputSize = manifest.inputSize;
    this.conv1 = dequantizeLayer(manifest.layers.conv1, buffer);
    this.conv2 = dequantizeLayer(manifest.layers.conv2, buffer);
    this.conv3 = dequantizeLayer(manifest.layers.conv3, buffer);
    this.fc1 = dequantizeLayer(manifest.layers.fc1, buffer);
    this.fc2 = dequantizeLayer(manifest.layers.fc2, buffer);
  }

  public predictGrid(grid: Float32Array, topK = 3): HomusPrediction[] {
    const p1 = conv3x3ReluPool2x2(grid, 1, this.inputSize, this.inputSize, this.conv1);
    const p2 = conv3x3ReluPool2x2(p1.data, p1.outC, p1.outH, p1.outW, this.conv2);
    const p3 = conv3x3ReluPool2x2(p2.data, p2.outC, p2.outH, p2.outW, this.conv3);
    const h1 = linearLayer(p3.data, this.fc1, true);
    const logits = linearLayer(h1, this.fc2, false);

    // Numerically stable softmax
    let maxLogit = -Infinity;
    for (let i = 0; i < logits.length; i++) {
      if (logits[i] > maxLogit) maxLogit = logits[i];
    }
    const exps = new Float32Array(logits.length);
    let sumExp = 0;
    for (let i = 0; i < logits.length; i++) {
      const e = Math.exp(logits[i] - maxLogit);
      exps[i] = e;
      sumExp += e;
    }

    const preds: HomusPrediction[] = [];
    for (let i = 0; i < this.classes.length; i++) {
      preds.push({
        label: this.classes[i],
        probability: sumExp > 0 ? exps[i] / sumExp : 0,
      });
    }
    preds.sort((a, b) => b.probability - a.probability);
    return preds.slice(0, topK);
  }

  public predict(strokes: InkStroke[], topK = 3): HomusPrediction[] {
    const grid = rasterizeStrokesToGrid(strokes, this.inputSize);
    return this.predictGrid(grid, topK);
  }

  /**
   * Extracts the L2-normalized penultimate (fc1) visual feature embedding
   * for few-shot prototypical matching against a user's calibrated handwriting.
   */
  public extractEmbedding(strokes: InkStroke[]): Float32Array {
    const grid = rasterizeStrokesToGrid(strokes, this.inputSize);
    const p1 = conv3x3ReluPool2x2(grid, 1, this.inputSize, this.inputSize, this.conv1);
    const p2 = conv3x3ReluPool2x2(p1.data, p1.outC, p1.outH, p1.outW, this.conv2);
    const p3 = conv3x3ReluPool2x2(p2.data, p2.outC, p2.outH, p2.outW, this.conv3);
    const h1 = linearLayer(p3.data, this.fc1, true);

    let normSq = 0;
    for (let i = 0; i < h1.length; i++) {
      normSq += h1[i] * h1[i];
    }
    const norm = Math.sqrt(normSq);
    if (norm > 1e-6) {
      for (let i = 0; i < h1.length; i++) {
        h1[i] /= norm;
      }
    }
    return h1;
  }
}

let loadedModel: HomusCnnModel | null = null;
let loadPromise: Promise<HomusCnnModel | null> | null = null;

export function getLoadedHomusCnnModel(): HomusCnnModel | null {
  return loadedModel;
}

export function setLoadedHomusCnnModel(model: HomusCnnModel | null): void {
  loadedModel = model;
}

export function loadHomusCnnModel(baseUrl?: string): Promise<HomusCnnModel | null> {
  if (loadedModel) return Promise.resolve(loadedModel);
  if (loadPromise) return loadPromise;
  if (typeof fetch !== 'function') return Promise.resolve(null);

  const viteBase = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL;
  const resolvedBase = baseUrl ?? viteBase ?? './';
  const prefix = resolvedBase.endsWith('/') ? resolvedBase : `${resolvedBase}/`;

  loadPromise = (async () => {
    try {
      const [manifestRes, binRes] = await Promise.all([
        fetch(`${prefix}models/homus-cnn.json`),
        fetch(`${prefix}models/homus-cnn.bin`),
      ]);
      if (!manifestRes.ok || !binRes.ok) {
        loadPromise = null;
        return null;
      }
      const [manifest, buffer] = await Promise.all([
        manifestRes.json() as Promise<HomusModelManifest>,
        binRes.arrayBuffer(),
      ]);
      loadedModel = new HomusCnnModel(manifest, buffer);
      return loadedModel;
    } catch {
      loadPromise = null;
      return null;
    }
  })();

  return loadPromise;
}
