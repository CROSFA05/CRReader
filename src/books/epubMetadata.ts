import { withTimeout } from '../constants/appConfig';

export interface ExtractedEpubMetadata {
  title: string;
  author: string;
  description: string;
  subjects: string[];
  coverDataUrl?: string;
}

export function pickMetadataText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = pickMetadataText(item);
      if (text) return text;
    }
    return '';
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    for (const key of ['name', 'value', 'label', '#text', 'text', 'content', 'title']) {
      const text = pickMetadataText(obj[key]);
      if (text) return text;
    }
    for (const key of ['und', 'en', 'es', 'es-MX', 'es-ES', 'es-419', 'pt', 'fr', 'de', 'it', 'ja', 'zh']) {
      const text = pickMetadataText(obj[key]);
      if (text) return text;
    }
    for (const v of Object.values(obj)) {
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    for (const v of Object.values(obj)) {
      const text = pickMetadataText(v);
      if (text) return text;
    }
  }
  return '';
}

export function pickMetadataList(value: unknown): string {
  if (Array.isArray(value)) {
    const names = value.map((item) => pickMetadataText(item)).filter(Boolean);
    if (names.length > 0) return names.join(', ');
    return '';
  }
  return pickMetadataText(value);
}

export function stripHtmlToText(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export async function extractEpubMetadata(file: File): Promise<ExtractedEpubMetadata> {
  const empty: ExtractedEpubMetadata = {
    title: '',
    author: '',
    description: '',
    subjects: [],
  };
  try {
    const { makeBook } = await import('../foliate-js/view.js');
    const foliateBook = await withTimeout(makeBook(file), 30000, null);
    if (!foliateBook) return empty;
    try {
      const meta = foliateBook.metadata as Record<string, unknown> | undefined;
      const title = pickMetadataText(meta?.title) || pickMetadataText(meta?.subtitle);
      const author =
        pickMetadataList(meta?.author) ||
        pickMetadataList(meta?.authors) ||
        pickMetadataList(meta?.creator) ||
        pickMetadataList(meta?.creators) ||
        pickMetadataList(meta?.contributor) ||
        pickMetadataList(meta?.contributors) ||
        pickMetadataList((meta as any)?.['dc:creator']) ||
        pickMetadataList((meta as any)?.['dc:author']);
      const description = stripHtmlToText(pickMetadataText(meta?.description));
      const rawSubjects = Array.isArray(meta?.subject)
        ? meta.subject
        : meta?.subject
          ? [meta.subject]
          : [];
      const subjects = rawSubjects
        .map((item) => pickMetadataText(item))
        .map((s) => s.trim())
        .filter(Boolean)
        .filter((s, i, arr) => arr.indexOf(s) === i);
      let coverDataUrl: string | undefined;
      try {
        const coverBlob = await foliateBook.getCover?.();
        if (coverBlob instanceof Blob && coverBlob.size > 0) {
          coverDataUrl = await readBlobAsDataUrl(coverBlob);
        }
      } catch {
      }
      return { title, author, description, subjects, coverDataUrl };
    } finally {
      foliateBook.destroy?.();
    }
  } catch {
    return empty;
  }
}
