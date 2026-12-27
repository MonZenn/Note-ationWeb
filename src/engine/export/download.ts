/**
 * Shared client-side download and filename sanitization helpers for all exporters.
 */

export function sanitizeFilename(title: string | undefined, fallback: string = 'Untitled'): string {
  const cleaned = (title || '')
    .replace(/[^a-z0-9_\-\s]/gi, '')
    .trim()
    .replace(/\s+/g, '_');
  return cleaned || fallback;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Uses the native Web Share Sheet (e.g., iPadOS / iOS Save to Files & AirPrint) when
 * preferred and available, falling back cleanly to standard anchor Blob download.
 */
export async function shareOrDownloadBlob(
  blob: Blob,
  filename: string,
  options?: { title?: string; preferShareSheet?: boolean }
): Promise<boolean> {
  if (
    options?.preferShareSheet &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    try {
      const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: options.title || filename,
        });
        return true;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return true;
      }
    }
  }

  triggerBlobDownload(blob, filename);
  return true;
}
