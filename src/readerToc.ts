import type { TocEntry } from './FoliateReaderStage';

interface ResolveHrefOwner {
  resolveHref?: (href: string) => { index?: number } | null;
}

/**
 * Adds the spine/section index to every TOC entry (including nested subitems)
 * so chapter labels can be matched against annotation chapter indexes.
 */
export function enrichTocWithIndex(
  items: TocEntry[],
  book?: ResolveHrefOwner | null
): TocEntry[] {
  return items.map((item) => {
    let index =
      typeof item.index === 'number' && Number.isFinite(item.index)
        ? item.index
        : undefined;

    if (index == null && typeof item.href === 'string' && item.href && book?.resolveHref) {
      try {
        const resolved = book.resolveHref(item.href);
        if (resolved && typeof resolved.index === 'number' && Number.isFinite(resolved.index)) {
          index = resolved.index;
        }
      } catch {
        // Keep the entry without index if the href cannot be resolved.
      }
    }

    return {
      ...item,
      index,
      subitems: Array.isArray(item.subitems)
        ? enrichTocWithIndex(item.subitems, book)
        : item.subitems,
    };
  });
}
