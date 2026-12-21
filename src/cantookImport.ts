import type { AnnotationRecord, BookRecord, HighlightColor } from './types';

export interface CantookImportResult {
  books: BookRecord[];
  annotations: AnnotationRecord[];
  matchedCount: number;
  createdCount: number;
  notesImported: number;
}

function normalizeKey(title: string, author: string): string {
  return `${title.trim().toLowerCase()}|${author.trim().toLowerCase()}`;
}

function stableHashHex(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function encodeCantookHash(key: string): string {
  const bytes = new TextEncoder().encode(key);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  const safeBase64 = btoa(binary).replace(/[^a-zA-Z0-9]/g, '');
  return `cantook-${safeBase64.slice(0, 16) || 'book'}`;
}

export function mergeCantookPayload(
  rawText: string,
  existingBooks: BookRecord[],
  existingAnnotations: AnnotationRecord[]
): CantookImportResult {
  const now = new Date().toISOString();
  const booksMap = new Map<string, BookRecord>();
  existingBooks.forEach((b) => booksMap.set(b.bookHash, { ...b }));

  const keyToHash = new Map<string, string>();
  existingBooks.forEach((b) => keyToHash.set(normalizeKey(b.title, b.author), b.bookHash));

  let matchedCount = 0;
  let createdCount = 0;

  const incomingAnnotations: AnnotationRecord[] = [];

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    parsed = null;
  }

  const rawBooks: Array<Record<string, unknown>> = Array.isArray(parsed)
    ? (parsed as Array<Record<string, unknown>>)
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { books?: unknown }).books)
      ? ((parsed as { books: Array<Record<string, unknown>> }).books)
      : [];

  for (const item of rawBooks) {
    if (!item || typeof item !== 'object') continue;

    const title = String(item.title ?? item.name ?? 'Sin título').trim() || 'Sin título';
    const author = String(item.author ?? item.creator ?? 'Autor desconocido').trim() || 'Autor desconocido';
    const normKey = normalizeKey(title, author);
    const explicitHash =
      typeof item.bookHash === 'string' && item.bookHash.trim()
        ? item.bookHash.trim()
        : undefined;
    const matchedHash = explicitHash ?? keyToHash.get(normKey);

    const progress = Math.max(0, Math.min(100, Number(item.progress ?? item.percent ?? 0) || 0));
    const completed = Boolean(item.completed ?? progress >= 100);
    const shelves = Array.isArray(item.shelves)
      ? item.shelves.map(String).filter(Boolean)
      : ['Cantook'];

    let targetHash: string;

    if (matchedHash && booksMap.has(matchedHash)) {
      const current = booksMap.get(matchedHash)!;
      booksMap.set(matchedHash, {
        ...current,
        progress: Math.max(current.progress, progress),
        completed: current.completed || completed,
        shelves: Array.from(new Set([...current.shelves, ...shelves])),
        updatedAt: now,
      });
      targetHash = matchedHash;
      matchedCount++;
    } else {
      const hash = explicitHash ?? encodeCantookHash(normKey);
      booksMap.set(hash, {
        id: hash.slice(0, 12),
        bookHash: hash,
        title,
        author,
        shelves,
        favorite: false,
        progress,
        chapterIndex: Number(item.chapterIndex ?? 0) || 0,
        locatorCfi: '',
        completed,
        updatedAt: now,
        sampleText: String(item.sampleText ?? ''),
      });
      keyToHash.set(normKey, hash);
      targetHash = hash;
      createdCount++;
    }

    const rawNotes = Array.isArray(item.annotations)
      ? item.annotations
      : Array.isArray(item.notes)
        ? item.notes
        : [];

    for (const rawNote of rawNotes) {
      if (!rawNote || typeof rawNote !== 'object') continue;
      const n = rawNote as Record<string, unknown>;
      const quote = String(n.quote ?? n.highlight ?? '').trim();
      const note = String(n.note ?? n.text ?? n.comment ?? '').trim();
      if (!quote && !note) continue;

      const colorRaw = String(n.color ?? 'amber');
      const color: HighlightColor =
        colorRaw === 'rose' || colorRaw === 'mint' || colorRaw === 'sky' ? colorRaw : 'amber';

      const chapterIndex = Number(n.chapterIndex ?? 0) || 0;
      const cfi = typeof n.cfi === 'string' ? n.cfi : '';
      const stableId = `cantook-${stableHashHex(`${targetHash}|${chapterIndex}|${cfi}|${quote}|${note}`)}`;

      incomingAnnotations.push({
        id: stableId,
        bookHash: targetHash,
        chapterIndex,
        cfi,
        quote,
        note,
        color,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  const existingIds = new Set(existingAnnotations.map((a) => a.id));
  const uniqueIncoming = incomingAnnotations.filter((a) => {
    if (existingIds.has(a.id)) return false;
    existingIds.add(a.id);
    return true;
  });

  return {
    books: Array.from(booksMap.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    annotations: [...uniqueIncoming, ...existingAnnotations],
    matchedCount,
    createdCount,
    notesImported: uniqueIncoming.length,
  };
}