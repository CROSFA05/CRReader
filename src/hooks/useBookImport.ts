import { useCallback, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  extractEpubMetadata,
  stripHtmlToText,
} from '../books/epubMetadata';
import {
  computeSha256Hex,
  listLocalCoverHashes,
  listLocalEpubHashes,
  saveCoverImage,
  saveEpubBinary,
} from '../storage';
import type { BookRecord } from '../types';
import type { useToasts } from './useToasts';

interface UseBookImportOptions {
  booksRef: MutableRefObject<BookRecord[]>;
  coversRef: MutableRefObject<Record<string, string>>;
  loadedCoverHashesRef: MutableRefObject<Set<string>>;
  setBooks: Dispatch<SetStateAction<BookRecord[]>>;
  setCovers: Dispatch<SetStateAction<Record<string, string>>>;
  activeBookId: string | null;
  setActiveEpubData: Dispatch<SetStateAction<ArrayBuffer | null>>;
  setReaderError: Dispatch<SetStateAction<string | null>>;
  pushToast: ReturnType<typeof useToasts>['pushToast'];
}

export interface ImportProgress {
  active: boolean;
  current: number;
  total: number;
  pct: number;
  label: string;
}

export function useBookImport({
  booksRef,
  coversRef,
  loadedCoverHashesRef,
  setBooks,
  setCovers,
  activeBookId,
  setActiveEpubData,
  setReaderError,
  pushToast,
}: UseBookImportOptions) {
  const [importProgress, setImportProgress] = useState<ImportProgress>({
    active: false,
    current: 0,
    total: 0,
    pct: 0,
    label: '',
  });

  const uploadBookFile = useCallback(
    (book: BookRecord) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.epub,application/epub+zip';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        try {
          const buffer = await file.arrayBuffer();
          if (!buffer.byteLength) throw new Error('El archivo está vacío.');
          await saveEpubBinary(book.bookHash, buffer);
          const extracted = await extractEpubMetadata(file);
          if (extracted.coverDataUrl) {
            await saveCoverImage(book.bookHash, extracted.coverDataUrl).catch(() => undefined);
            loadedCoverHashesRef.current.add(book.bookHash);
            setCovers((prev) =>
              prev[book.bookHash] === extracted.coverDataUrl
                ? prev
                : { ...prev, [book.bookHash]: extracted.coverDataUrl! }
            );
          }
          const now = new Date().toISOString();
          setBooks((prev) =>
            prev.map((b) => {
              if (b.id !== book.id) return b;
              const nextAuthor =
                (!b.author?.trim() || b.author.trim().toLowerCase() === 'autor desconocido') &&
                extracted.author
                  ? extracted.author
                  : b.author;
              const nextTitle =
                !b.title?.trim() && extracted.title ? extracted.title : b.title;
              const nextDescription =
                !b.description?.trim() && extracted.description
                  ? extracted.description
                  : b.description;
              const nextSubjects =
                (!b.subjects || b.subjects.length === 0) && extracted.subjects.length > 0
                  ? extracted.subjects
                  : b.subjects;
              return {
                ...b,
                title: nextTitle,
                author: nextAuthor,
                description: nextDescription,
                subjects: nextSubjects,
                updatedAt: now,
              };
            })
          );
          if (activeBookId === book.id) {
            setReaderError(null);
            setActiveEpubData(buffer);
          }
          pushToast(`Archivo EPUB actualizado para "${book.title}".`, 'success');
        } catch (err) {
          pushToast(
            `No se pudo actualizar el archivo de "${book.title}": ${
              err instanceof Error ? err.message : 'error desconocido'
            }`,
            'error'
          );
        }
      };
      input.click();
    },
    [activeBookId, loadedCoverHashesRef, pushToast, setActiveEpubData, setBooks, setCovers, setReaderError]
  );

    async function importEpubEntries(
    entries: Array<{ name: string; getData: () => Promise<ArrayBuffer> }>,
    _options?: { skipExisting?: boolean }
  ) {
    if (!entries.length) return { imported: 0, failed: 0, skipped: 0, filled: 0 };
    const nextBooks = [...booksRef.current];
    const nextCovers = { ...coversRef.current };
    const localEpubHashes = new Set(await listLocalEpubHashes().catch(() => []));
    const localCoverHashes = new Set(await listLocalCoverHashes().catch(() => []));
    let imported = 0;
    let failed = 0;
    let skipped = 0;
    let filled = 0;

    setImportProgress({
      active: true,
      current: 0,
      total: entries.length,
      pct: 2,
      label: entries[0]?.name ?? 'EPUB',
    });

    type EntryResult =
      | { status: 'failed'; name: string; error: unknown }
      | { status: 'skipped' }
      | { status: 'filled'; hash: string; coverDataUrl?: string; recordPatch?: Partial<BookRecord>; restoreDeleted?: boolean }
      | { status: 'imported'; hash: string; record: BookRecord; coverDataUrl?: string };

    const existingByHash = new Map(nextBooks.map((b) => [b.bookHash, b] as const));
    const inFlightHashes = new Set<string>();

    const processEntry = async (entry: { name: string; getData: () => Promise<ArrayBuffer> }): Promise<EntryResult> => {
      const buffer = await entry.getData();
      const bookHash = await computeSha256Hex(buffer);
      const existing = existingByHash.get(bookHash);
      const hasBinary = localEpubHashes.has(bookHash);
      const hasCover = localCoverHashes.has(bookHash) || bookHash in nextCovers;

      // Avoid duplicate work when same file/hash appears twice in the same import batch.
      if (inFlightHashes.has(bookHash)) {
        return { status: 'skipped' };
      }
      inFlightHashes.add(bookHash);

      if (existing?.deletedAt) {
        await saveEpubBinary(bookHash, buffer);
        localEpubHashes.add(bookHash);
        let coverDataUrl: string | undefined;
        let recordPatch: Partial<BookRecord> | undefined;
        if (!hasCover) {
          try {
            const coverFile = new File([buffer], entry.name, { type: 'application/epub+zip' });
            const coverMetadata = await extractEpubMetadata(coverFile);
            coverDataUrl = coverMetadata.coverDataUrl;
            if (coverMetadata.title || coverMetadata.author || coverMetadata.description || coverMetadata.subjects.length > 0) {
              recordPatch = {
                title: existing.title?.trim() ? existing.title : (coverMetadata.title || existing.title),
                author: existing.author?.trim() && existing.author.trim().toLowerCase() !== 'autor desconocido'
                  ? existing.author
                  : (coverMetadata.author || existing.author),
                description: existing.description?.trim() ? existing.description : (coverMetadata.description || existing.description),
                subjects: existing.subjects && existing.subjects.length > 0 ? existing.subjects : coverMetadata.subjects,
              };
            }
          } catch {
            // ignore metadata errors; restore still succeeds
          }
        }
        if (coverDataUrl) {
          await saveCoverImage(bookHash, coverDataUrl).catch(() => undefined);
          localCoverHashes.add(bookHash);
          loadedCoverHashesRef.current.add(bookHash);
        }
        return { status: 'filled', hash: bookHash, coverDataUrl, recordPatch, restoreDeleted: true };
      }

      if (existing && !existing.deletedAt) {
        if (hasBinary && hasCover && existing.title?.trim() && existing.author?.trim()) {
          // Already fully present; skip expensive metadata parse.
          return { status: 'skipped' };
        }
        if (hasBinary) {
          try {
            const metaFile = new File([buffer], entry.name, { type: 'application/epub+zip' });
            const extracted = await extractEpubMetadata(metaFile);
            const recordPatch: Partial<BookRecord> = {
              title: existing.title?.trim() ? existing.title : (extracted.title || existing.title),
              author: existing.author?.trim() && existing.author.trim().toLowerCase() !== 'autor desconocido'
                ? existing.author
                : (extracted.author || existing.author),
              description: existing.description?.trim() ? existing.description : (extracted.description || existing.description),
              subjects: existing.subjects && existing.subjects.length > 0 ? existing.subjects : extracted.subjects,
              updatedAt: new Date().toISOString(),
            };
            let coverDataUrl: string | undefined;
            if (!hasCover && extracted.coverDataUrl) {
              await saveCoverImage(bookHash, extracted.coverDataUrl).catch(() => undefined);
              localCoverHashes.add(bookHash);
              loadedCoverHashesRef.current.add(bookHash);
              coverDataUrl = extracted.coverDataUrl;
            }
            return { status: 'filled', hash: bookHash, coverDataUrl, recordPatch };
          } catch {
            return { status: 'skipped' };
          }
        }
      }

      // New import (or existing without binary)
      await saveEpubBinary(bookHash, buffer);
      localEpubHashes.add(bookHash);

      const file = new File([buffer], entry.name, { type: 'application/epub+zip' });
      const extracted = await extractEpubMetadata(file);
      const title = extracted.title || entry.name.replace(/\.epub$/i, '');
      const author = extracted.author || 'Autor desconocido';
      const description = extracted.description;
      const subjects = extracted.subjects;
      const coverDataUrl = extracted.coverDataUrl;

      if (coverDataUrl) {
        await saveCoverImage(bookHash, coverDataUrl).catch(() => undefined);
        localCoverHashes.add(bookHash);
        loadedCoverHashesRef.current.add(bookHash);
      }

      const now = new Date().toISOString();
      const record: BookRecord = {
        id: existing ? existing.id : bookHash.slice(0, 16),
        bookHash,
        title: existing?.title?.trim() ? existing.title : title,
        author: existing?.author?.trim() ? existing.author : author,
        description: existing?.description?.trim()
          ? stripHtmlToText(existing.description)
          : description || undefined,
        subjects:
          existing?.subjects && existing.subjects.length > 0
            ? existing.subjects
            : subjects.length > 0
              ? subjects
              : undefined,
        shelves: existing ? existing.shelves : [],
        favorite: existing ? existing.favorite : false,
        progress: existing ? existing.progress : 0,
        chapterIndex: existing ? existing.chapterIndex : 0,
        locatorCfi: existing ? existing.locatorCfi : '',
        completed: existing ? existing.completed : false,
        addedAt: existing ? existing.addedAt ?? existing.updatedAt : now,
        lastOpenedAt: existing ? existing.lastOpenedAt : undefined,
        updatedAt: now,
        deletedAt: undefined,
      };
      return { status: 'imported', hash: bookHash, record, coverDataUrl };
    };

    const concurrency = Math.min(4, Math.max(1, entries.length));
    let nextIndex = 0;
    let completed = 0;

    const applyResult = (entry: { name: string }, result: EntryResult) => {
      if (result.status === 'failed') {
        failed += 1;
        pushToast(
          `No se pudo importar "${entry.name}": ${
            result.error instanceof Error ? result.error.message : 'archivo no válido'
          }`,
          'error'
        );
        return;
      }
      if (result.status === 'skipped') {
        skipped += 1;
        return;
      }
      if (result.status === 'filled') {
        filled += 1;
        if (result.coverDataUrl) nextCovers[result.hash] = result.coverDataUrl;
        const idx = nextBooks.findIndex((b) => b.bookHash === result.hash);
        if (idx >= 0) {
          const prev = nextBooks[idx]!;
          nextBooks[idx] = {
            ...prev,
            ...(result.recordPatch ?? {}),
            ...(result.restoreDeleted ? { deletedAt: undefined } : {}),
            updatedAt: new Date().toISOString(),
          };
        }
        return;
      }
      // imported
      imported += 1;
      if (result.coverDataUrl) nextCovers[result.hash] = result.coverDataUrl;
      const idx = nextBooks.findIndex((b) => b.bookHash === result.hash);
      if (idx >= 0) nextBooks[idx] = result.record;
      else nextBooks.unshift(result.record);
      existingByHash.set(result.hash, result.record);
    };

    try {
      const worker = async () => {
        while (true) {
          const current = nextIndex++;
          if (current >= entries.length) return;
          const entry = entries[current]!;
          setImportProgress({
            active: true,
            current: completed + 1,
            total: entries.length,
            pct: Math.round((completed / entries.length) * 100),
            label: entry.name,
          });
          let result: EntryResult;
          try {
            result = await processEntry(entry);
          } catch (error) {
            result = { status: 'failed', name: entry.name, error };
          }
          applyResult(entry, result);
          completed += 1;
          setImportProgress({
            active: true,
            current: completed,
            total: entries.length,
            pct: Math.round((completed / entries.length) * 100),
            label: entry.name,
          });
          // Yield to UI so progress/bar remains responsive during large imports.
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => worker()));
      setCovers(nextCovers);
      setBooks(nextBooks);
      return { imported, failed, skipped, filled };
    } finally {
      setImportProgress({ active: false, current: 0, total: 0, pct: 0, label: '' });
    }
  }

  const handleImportFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) return;
    const files = Array.from(fileList);
    const result = await importEpubEntries(
      files.map((file) => ({ name: file.name, getData: () => file.arrayBuffer() }))
    );
    if (result.skipped > 0 && result.imported === 0 && result.filled === 0) {
      pushToast(
        result.skipped === 1
          ? 'Ese EPUB ya estaba en tu biblioteca.'
          : `${result.skipped} EPUBs ya estaban en tu biblioteca.`,
        'info'
      );
    }
  };

  return {
    importProgress,
    importEpubEntries,
    handleImportFiles,
    uploadBookFile,
  };
}
