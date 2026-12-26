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
    options?: { skipExisting?: boolean }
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
      pct: 5,
      label: entries[0]?.name ?? 'EPUB',
    });

    try {
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i]!;
        const basePct = (i / entries.length) * 100;
        const stepSpan = 100 / entries.length;
        setImportProgress({
          active: true,
          current: i + 1,
          total: entries.length,
          pct: Math.round(basePct + stepSpan * 0.15),
          label: `${entry.name} - leyendo archivo`,
        });

        try {
          const buffer = await entry.getData();
          const bookHash = await computeSha256Hex(buffer);
          const existingByHash = nextBooks.find((b) => b.bookHash === bookHash);
          const hasBinary = localEpubHashes.has(bookHash);
          const hasCover = localCoverHashes.has(bookHash) || bookHash in nextCovers;
          if (existingByHash?.deletedAt) {
            if (options?.skipExisting) {
              // restore soft-deleted book when user imports folder/file manually
            } else {
              // explicit import should restore too
            }
            setImportProgress({
              active: true,
              current: i + 1,
              total: entries.length,
              pct: Math.round(basePct + stepSpan * 0.45),
              label: `${entry.name} - restaurando libro`,
            });
            await saveEpubBinary(bookHash, buffer);
            localEpubHashes.add(bookHash);
            let coverDataUrl: string | undefined;
            if (!hasCover) {
              try {
                const coverFile = new File([buffer], entry.name, { type: 'application/epub+zip' });
                const coverMetadata = await extractEpubMetadata(coverFile);
                coverDataUrl = coverMetadata.coverDataUrl;
                if (coverMetadata.title || coverMetadata.author || coverMetadata.description || coverMetadata.subjects.length > 0) {
                  const idx = nextBooks.findIndex((b) => b.bookHash === bookHash);
                  if (idx >= 0) {
                    const prev = nextBooks[idx]!;
                    nextBooks[idx] = {
                      ...prev,
                      title: prev.title?.trim() ? prev.title : (coverMetadata.title || prev.title),
                      author: prev.author?.trim() && prev.author.trim().toLowerCase() !== 'autor desconocido' ? prev.author : (coverMetadata.author || prev.author),
                      description: prev.description?.trim() ? prev.description : (coverMetadata.description || prev.description),
                      subjects: prev.subjects && prev.subjects.length > 0 ? prev.subjects : coverMetadata.subjects,
                    };
                  }
                }
              } catch {}
            }
            if (coverDataUrl) {
              await saveCoverImage(bookHash, coverDataUrl).catch(() => undefined);
              nextCovers[bookHash] = coverDataUrl;
              localCoverHashes.add(bookHash);
              loadedCoverHashesRef.current.add(bookHash);
            }
            const idx = nextBooks.findIndex((b) => b.bookHash === bookHash);
            if (idx >= 0) {
              const prev = nextBooks[idx]!;
              nextBooks[idx] = {
                ...prev,
                deletedAt: undefined,
                updatedAt: new Date().toISOString(),
              };
            }
            filled += 1;
            continue;
          }
          if (existingByHash && !existingByHash.deletedAt) {
            if (hasBinary) {
              try {
                const metaFile = new File([buffer], entry.name, { type: 'application/epub+zip' });
                const extracted = await extractEpubMetadata(metaFile);
                const idx = nextBooks.findIndex((b) => b.bookHash === bookHash);
                if (idx >= 0) {
                  const prev = nextBooks[idx]!;
                  nextBooks[idx] = {
                    ...prev,
                    title: extracted.title || prev.title,
                    author: extracted.author || prev.author,
                    description: extracted.description || prev.description,
                    subjects: extracted.subjects && extracted.subjects.length > 0 ? extracted.subjects : prev.subjects,
                    updatedAt: new Date().toISOString(),
                  };
                }
                if (!hasCover && extracted.coverDataUrl) {
                  await saveCoverImage(bookHash, extracted.coverDataUrl).catch(() => undefined);
                  nextCovers[bookHash] = extracted.coverDataUrl;
                  localCoverHashes.add(bookHash);
                  loadedCoverHashesRef.current.add(bookHash);
                  filled += 1;
                } else {
                  skipped += 1;
                }
              } catch {
                skipped += 1;
              }
              continue;
            }
          }

          setImportProgress({
            active: true,
            current: i + 1,
            total: entries.length,
            pct: Math.round(basePct + stepSpan * 0.45),
            label: `${entry.name} - guardando en IndexedDB`,
          });
          await saveEpubBinary(bookHash, buffer);
          localEpubHashes.add(bookHash);

          setImportProgress({
            active: true,
            current: i + 1,
            total: entries.length,
            pct: Math.round(basePct + stepSpan * 0.75),
            label: `${entry.name} - extrayendo metadatos y portada`,
          });
          const file = new File([buffer], entry.name, { type: 'application/epub+zip' });
          const extracted = await extractEpubMetadata(file);
          const title = extracted.title || entry.name.replace(/\.epub$/i, '');
          const author = extracted.author || 'Autor desconocido';
          const description = extracted.description;
          const subjects = extracted.subjects;
          const coverDataUrl = extracted.coverDataUrl;

          if (coverDataUrl) {
            await saveCoverImage(bookHash, coverDataUrl).catch(() => undefined);
            nextCovers[bookHash] = coverDataUrl;
            localCoverHashes.add(bookHash);
            loadedCoverHashesRef.current.add(bookHash);
          }
          const existsIdx = nextBooks.findIndex((b) => b.bookHash === bookHash);
          const now = new Date().toISOString();
          const existing = existsIdx >= 0 ? nextBooks[existsIdx]! : undefined;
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
          if (existsIdx >= 0) nextBooks[existsIdx] = record;
          else nextBooks.unshift(record);
          imported += 1;
        } catch (err) {
          failed += 1;
          pushToast(
            `No se pudo importar "${entry.name}": ${
              err instanceof Error ? err.message : 'archivo no válido'
            }`,
            'error'
          );
        }
      }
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
