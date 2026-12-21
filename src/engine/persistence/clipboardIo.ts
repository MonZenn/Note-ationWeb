import { MusicElement } from '../../types/score';

export const CLIPBOARD_STORAGE_KEY = 'noteationweb:clipboard:v1';

const VALID_ELEMENT_TYPES = new Set([
  'note',
  'rest',
  'bar',
  'clef',
  'key',
  'time',
  'tempo',
  'volta',
  'flow',
  'dynamic',
  'text',
]);

interface SerializedClipboardPayload {
  format: 'noteweb-clipboard';
  version: '1.0';
  elements: MusicElement[];
  updatedAt: number;
}

export function serializeClipboardElements(elements: MusicElement[]): string {
  const payload: SerializedClipboardPayload = {
    format: 'noteweb-clipboard',
    version: '1.0',
    elements,
    updatedAt: Date.now(),
  };
  return JSON.stringify(payload);
}

export function parseClipboardElements(raw: string | null | undefined): MusicElement[] | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SerializedClipboardPayload>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.format !== 'noteweb-clipboard' || !Array.isArray(parsed.elements) || parsed.elements.length === 0) {
      return null;
    }
    const valid = parsed.elements.every(
      (el) =>
        el !== null &&
        typeof el === 'object' &&
        typeof (el as MusicElement).id === 'string' &&
        VALID_ELEMENT_TYPES.has((el as MusicElement).type)
    );
    if (!valid) return null;
    return parsed.elements;
  } catch {
    return null;
  }
}

export function writeSharedClipboard(elements: MusicElement[]): void {
  if (!elements || elements.length === 0) return;
  const serialized = serializeClipboardElements(elements);

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CLIPBOARD_STORAGE_KEY, serialized);
    }
  } catch {
    // Ignore storage quota or private-mode restrictions
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(serialized).catch(() => {});
    }
  } catch {
    // Ignore clipboard permission errors
  }
}

export function readSharedClipboard(): MusicElement[] | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return parseClipboardElements(window.localStorage.getItem(CLIPBOARD_STORAGE_KEY));
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

export async function readSystemClipboardElements(): Promise<MusicElement[] | null> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
      const text = await navigator.clipboard.readText();
      return parseClipboardElements(text);
    }
  } catch {
    // Ignore clipboard permission errors
  }
  return null;
}
