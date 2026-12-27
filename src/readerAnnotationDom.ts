import * as CFI from './foliate-js/epubcfi.js';

const NON_TEXT_SELECTOR = 'style, script, noscript, template';

export function isExactRangeCfi(cfi: string): boolean {
  const trimmed = cfi.trim();
  return trimmed.startsWith('epubcfi(') && trimmed.includes(',');
}

export function isRenderableTextNode(node: Node): boolean {
  if (!node.nodeValue) return false;
  const parent = node.parentElement;
  if (!parent) return true;
  return !parent.closest(NON_TEXT_SELECTOR);
}

export function createContentTextWalker(root: Node): TreeWalker {
  const doc = root.ownerDocument ?? document;
  return doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      return isRenderableTextNode(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
}

export function countRenderableText(root: Node): number {
  const walker = createContentTextWalker(root);
  let total = 0;
  let node = walker.nextNode();
  while (node) {
    total += node.nodeValue?.length ?? 0;
    node = walker.nextNode();
  }
  return total;
}

export function getBoundaryTextOffset(root: Element, container: Node, offset: number): number | null {
  if (container !== root && !root.contains(container)) return null;
  try {
    const doc = root.ownerDocument ?? document;
    const prefix = doc.createRange();
    prefix.setStart(root, 0);
    prefix.setEnd(container, offset);
    if (prefix.collapsed) return 0;
    return countRenderableText(prefix.cloneContents());
  } catch {
    return null;
  }
}

export function getRangeTextOffset(
  root: Element,
  range: Range
): { start: number; end: number } | null {
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const start = getBoundaryTextOffset(root, range.startContainer, range.startOffset);
  const end = getBoundaryTextOffset(root, range.endContainer, range.endOffset);
  if (start === null || end === null) return null;
  return start <= end ? { start, end } : { start: end, end: start };
}

export function getDocTextRoot(doc: Document): Element | null {
  return doc.body ?? doc.documentElement ?? null;
}

export function getTextOffsetRangeInRoot(root: Element, start: number, end: number): Range | null {
  if (end < start) return null;
  const doc = root.ownerDocument ?? document;
  const walker = createContentTextWalker(root);
  let offset = 0;
  let startNode: Text | null = null;
  let startOffset = 0;
  let endNode: Text | null = null;
  let endOffset = 0;
  let node = walker.nextNode() as Text | null;
  while (node) {
    const len = node.nodeValue?.length ?? 0;
    if (len > 0) {
      if (!startNode && offset + len >= start) {
        startNode = node;
        startOffset = Math.max(0, start - offset);
      }
      if (!endNode && offset + len >= end) {
        endNode = node;
        endOffset = Math.max(0, end - offset);
        break;
      }
      offset += len;
    }
    node = walker.nextNode() as Text | null;
  }
  if (!startNode || !endNode) {
    if (startNode && end >= offset) {
      const range = doc.createRange();
      const nodeLength = startNode.nodeValue?.length ?? 0;
      range.setStart(startNode, Math.max(0, Math.min(startOffset, nodeLength)));
      range.setEnd(startNode, nodeLength);
      return range;
    }
    return null;
  }
  const range = doc.createRange();
  range.setStart(startNode, Math.max(0, Math.min(startOffset, startNode.nodeValue!.length)));
  range.setEnd(endNode, Math.max(0, Math.min(endOffset, endNode.nodeValue!.length)));
  return range;
}

export function getTextOffsetRange(doc: Document, start: number, end: number): Range | null {
  const root = getDocTextRoot(doc);
  if (!root) return null;
  return getTextOffsetRangeInRoot(root, start, end);
}

export function cfiToOffset(cfi: string, doc: Document): { start: number; end: number } | null {
  try {
    const parsed = CFI.parse(cfi) as
      | unknown[]
      | { parent?: unknown[]; start?: unknown[]; end?: unknown[] };
    let rangeParts: unknown;
    if (Array.isArray(parsed)) {
      rangeParts = parsed.length > 1 ? parsed.slice(1) : parsed;
    } else if (parsed && typeof parsed === 'object') {
      const parent = Array.isArray(parsed.parent) ? parsed.parent.slice() : [];
      if (parent.length > 1) parent.shift();
      rangeParts = { ...parsed, parent };
    } else {
      return null;
    }
    const range = CFI.toRange(doc, rangeParts);
    if (!range || typeof range === 'number') return null;
    const root = getDocTextRoot(doc);
    if (!root) return null;
    return getRangeTextOffset(root, range as Range);
  } catch {
    return null;
  }
}

export function offsetToCfi(
  offsetStart: number,
  offsetEnd: number,
  doc: Document,
  sectionCfi: string
): string | null {
  try {
    const range = getTextOffsetRange(doc, offsetStart, offsetEnd);
    if (!range) return null;
    const inner = CFI.fromRange(range);
    if (!inner) return null;
    return CFI.joinIndir(sectionCfi, inner);
  } catch {
    return null;
  }
}

export function getTextAtOffsets(
  root: Element,
  start: number,
  end: number
): string {
  const range = getTextOffsetRangeInRoot(root, start, end);
  if (!range) return '';
  return range.toString();
}

export function normalizeTextForMatch(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function quoteMatchesAtOffsets(
  root: Element,
  offsets: { start: number; end: number } | null,
  quote?: string
): boolean {
  if (!offsets || !quote) return false;
  const actual = normalizeTextForMatch(getTextAtOffsets(root, offsets.start, offsets.end));
  const expected = normalizeTextForMatch(quote);
  if (!actual || !expected) return false;
  return actual === expected || actual.includes(expected) || expected.includes(actual);
}

export function sectionIndexFromCfi(cfi: string): number | null {
  try {
    const parsed = CFI.parse(cfi) as unknown;
    if (!parsed) return null;
    const paths = Array.isArray(parsed)
      ? parsed
      : (parsed as { parent?: unknown }).parent;
    if (!Array.isArray(paths) || paths.length === 0) return null;
    const first = paths[0];
    if (!Array.isArray(first) || first.length === 0) return null;
    const last = first[first.length - 1] as { index?: unknown } | undefined;
    if (!last || typeof last.index !== 'number' || last.index < 2 || last.index % 2 !== 0) {
      return null;
    }
    const idx = last.index / 2 - 1;
    return idx >= 0 ? idx : null;
  } catch {
    return null;
  }
}

export function mapOffsetsByQuote(
  toRoot: Element,
  offsets: { start: number; end: number },
  quote?: string
): { start: number; end: number } {
  const expected = normalizeTextForMatch(quote ?? '');
  if (!expected) return offsets;
  if (quoteMatchesAtOffsets(toRoot, offsets, quote)) return offsets;

  const walker = createContentTextWalker(toRoot);
  let text = '';
  let node = walker.nextNode();
  while (node) {
    text += node.nodeValue ?? '';
    node = walker.nextNode();
  }
  if (!text) return offsets;

  const rawNeedle = (quote ?? '').trim();
  let bestStart = -1;
  let bestEnd = -1;
  let bestDist = Number.POSITIVE_INFINITY;
  const consider = (start: number, end: number) => {
    const dist = Math.abs(start - offsets.start);
    if (dist < bestDist) { bestDist = dist; bestStart = start; bestEnd = end; }
  };

  if (rawNeedle) {
    let pos = 0;
    while (pos <= text.length) {
      const idx = text.indexOf(rawNeedle, pos);
      if (idx === -1) break;
      consider(idx, idx + rawNeedle.length);
      pos = idx + 1;
    }
  }

  if (!Number.isFinite(bestDist)) {
    const targetLen = rawNeedle.length || expected.length;
    const minLen = Math.max(1, targetLen - 10);
    const maxLen = targetLen + 10;
    const from = Math.max(0, offsets.start - 500);
    const to = Math.min(text.length, offsets.end + 500);
    for (let i = from; i < to; i++) {
      for (let len = minLen; len <= maxLen && i + len <= text.length; len++) {
        const slice = text.slice(i, i + len);
        if (normalizeTextForMatch(slice) === expected) {
          consider(i, i + len);
          break;
        }
      }
      if (bestDist === 0) break;
    }
  }

  return Number.isFinite(bestDist) ? { start: bestStart, end: bestEnd } : offsets;
}
