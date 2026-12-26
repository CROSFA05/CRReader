import type { BookRecord, ShelfRecord, SyncedThemePrefs } from '../types';

export function isDemoBookHash(bookHash: string): boolean {
  return bookHash.startsWith('demo-');
}

export function isDemoBookRecord(book: Pick<BookRecord, 'id' | 'bookHash'>): boolean {
  return book.id.startsWith('demo-') || isDemoBookHash(book.bookHash);
}

function toTimestamp(iso?: string): number {
  if (!iso) return 0;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? ts : 0;
}

function pickMaxIso(a?: string, b?: string): string | undefined {
  const ta = toTimestamp(a);
  const tb = toTimestamp(b);
  if (ta === 0 && tb === 0) return undefined;
  return new Date(Math.max(ta, tb)).toISOString();
}

function pickMinIso(a?: string, b?: string): string | undefined {
  const ta = toTimestamp(a);
  const tb = toTimestamp(b);
  if (ta === 0) return b;
  if (tb === 0) return a;
  return new Date(Math.min(ta, tb)).toISOString();
}

export function normalizeShelfId(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function createShelfRecord(name: string, now = new Date().toISOString()): ShelfRecord {
  const clean = name.trim();
  return {
    id: normalizeShelfId(clean),
    name: clean,
    createdAt: now,
    updatedAt: now,
  };
}

export function normalizeShelfRecords(
  input: Array<string | ShelfRecord> | undefined,
  fallbackIso = '1970-01-01T00:00:00.000Z'
): ShelfRecord[] {
  if (!Array.isArray(input)) return [];
  const map = new Map<string, ShelfRecord>();
  for (const raw of input) {
    if (typeof raw === 'string') {
      const clean = raw.trim();
      if (!clean) continue;
      const id = normalizeShelfId(clean);
      if (!map.has(id)) {
        map.set(id, {
          id,
          name: clean,
          createdAt: fallbackIso,
          updatedAt: fallbackIso,
        });
      }
      continue;
    }
    if (!raw || typeof raw !== 'object' || typeof raw.name !== 'string') continue;
    const clean = raw.name.trim();
    if (!clean) continue;
    const id = raw.id?.trim() ? normalizeShelfId(raw.id) : normalizeShelfId(clean);
    map.set(id, {
      id,
      name: clean,
      createdAt: raw.createdAt || raw.updatedAt || fallbackIso,
      updatedAt: raw.updatedAt || raw.createdAt || fallbackIso,
      ...(raw.deletedAt ? { deletedAt: raw.deletedAt } : {}),
    });
  }
  return Array.from(map.values());
}

export function extractActiveShelfNames(shelves: ShelfRecord[]): string[] {
  return shelves.filter((s) => !s.deletedAt && s.name.trim()).map((s) => s.name.trim());
}

export function mergeEntityRecords<
  T extends { id: string; updatedAt?: string; deletedAt?: string },
>(
  localList: T[],
  incomingList: T[],
  getKey: (item: T) => string = (item) => item.id,
  postMerge?: (merged: T, local: T, incoming: T) => T
): T[] {
  const map = new Map<string, T>();

  const upsert = (candidate: T) => {
    const key = getKey(candidate);
    const current = map.get(key);
    if (!current) {
      map.set(key, { ...candidate });
      return;
    }

    const currentMax = Math.max(toTimestamp(current.updatedAt), toTimestamp(current.deletedAt));
    const candidateMax = Math.max(
      toTimestamp(candidate.updatedAt),
      toTimestamp(candidate.deletedAt)
    );

    const winner = candidateMax >= currentMax ? candidate : current;
    const loser = candidateMax >= currentMax ? current : candidate;

    const maxDeleted = Math.max(toTimestamp(current.deletedAt), toTimestamp(candidate.deletedAt));
    const latestEdit = Math.max(toTimestamp(winner.updatedAt), toTimestamp(loser.updatedAt));

    let merged: T = {
      ...loser,
      ...winner,
      updatedAt: new Date(Math.max(latestEdit, maxDeleted)).toISOString(),
    };

    if (maxDeleted > 0 && maxDeleted >= latestEdit) {
      merged.deletedAt = new Date(maxDeleted).toISOString();
    } else {
      delete merged.deletedAt;
    }

    if (postMerge) {
      merged = postMerge(merged, current, candidate);
    }

    map.set(key, merged);
  };

  for (const item of localList) upsert(item);
  for (const item of incomingList) upsert(item);

  return Array.from(map.values());
}

export function mergeBookRecords(localBooks: BookRecord[], incomingBooks: BookRecord[]): BookRecord[] {
  return mergeEntityRecords(
    localBooks,
    incomingBooks,
    (b) => b.bookHash || b.id,
    (merged, current, candidate) => {
      const latestOpened = pickMaxIso(current.lastOpenedAt, candidate.lastOpenedAt);
      const earliestAdded = pickMinIso(current.addedAt, candidate.addedAt);
      const currentOpened = toTimestamp(current.lastOpenedAt);
      const candidateOpened = toTimestamp(candidate.lastOpenedAt);
      const progressSource =
        candidateOpened > currentOpened
          ? candidate
          : currentOpened > candidateOpened
            ? current
            : toTimestamp(candidate.updatedAt) >= toTimestamp(current.updatedAt)
              ? candidate
              : current;
      const rawProgress = Number(progressSource.progress);
      const progress = Number.isFinite(rawProgress)
        ? Math.max(0, Math.min(100, rawProgress))
        : merged.progress;
      const winnerByUpdatedAt =
        toTimestamp(candidate.updatedAt) >= toTimestamp(current.updatedAt) ? candidate : current;
      const completed =
        progress >= 100
          ? true
          : progressSource === winnerByUpdatedAt
            ? merged.completed === true
            : progressSource.completed === true || merged.completed === true;
      const pickText = (a?: string, b?: string) => {
        const av = (a ?? '').trim();
        const bv = (b ?? '').trim();
        if (av && av.toLowerCase() !== 'autor desconocido') return av;
        if (bv) return bv;
        return av;
      };
      const pickList = (a?: string[], b?: string[]) => {
        if (Array.isArray(a) && a.length > 0) return a;
        if (Array.isArray(b) && b.length > 0) return b;
        return Array.isArray(a) ? a : Array.isArray(b) ? b : undefined;
      };
      const other = winnerByUpdatedAt === current ? candidate : current;
      const nextSubjects = pickList(winnerByUpdatedAt.subjects, other.subjects);
      return {
        ...merged,
        title: pickText(winnerByUpdatedAt.title, other.title) || merged.title,
        author: pickText(winnerByUpdatedAt.author, other.author) || merged.author,
        description: pickText(winnerByUpdatedAt.description, other.description) || merged.description,
        ...(nextSubjects ? { subjects: nextSubjects } : {}),

        ...(latestOpened ? { lastOpenedAt: latestOpened } : {}),
        ...(earliestAdded ? { addedAt: earliestAdded } : {}),
        ...(!merged.deletedAt
          ? {
              progress,
              chapterIndex: progressSource.chapterIndex ?? merged.chapterIndex,
              locatorCfi: progressSource.locatorCfi ?? merged.locatorCfi,
              completed,
            }
          : {}),
      };
    }
  );
}


export function mergeThemePrefs(
  local: SyncedThemePrefs,
  incoming?: SyncedThemePrefs
): SyncedThemePrefs {
  if (!incoming) return local;
  return toTimestamp(incoming.updatedAt) >= toTimestamp(local.updatedAt) ? incoming : local;
}
