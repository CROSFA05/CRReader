export interface TocItem {
  id: string;
  label: string;
  href: string;
  chapterIndex: number;
  anchor?: string;
}

export interface EpubSection {
  index: number;
  id: string;
  href: string;
  title: string;
  html: string;
  plainText: string;
}

export interface LoadedEpubBook {
  title: string;
  author: string;
  coverDataUrl?: string | null;
  toc: TocItem[];
  sections: EpubSection[];
}

type ZipEntries = Map<string, Uint8Array>;

const MAX_INFLATE_BYTES = 18 * 1024 * 1024;
const MAX_COVER_BYTES = 8 * 1024 * 1024;
const MAX_INLINE_IMAGE_BYTES = 8 * 1024 * 1024;

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _match;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _match;
    });
}

function stripHtmlToText(html: string): string {
  const withoutTags = html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeXmlEntities(withoutTags).replace(/\s+/g, ' ').trim();
}

function readUint16(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function readUint32(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

export function safeDecodeUri(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isUsefulEpubEntry(name: string): boolean {
  const lower = name.toLowerCase();
  if (lower === 'mimetype' || lower === 'meta-inf/container.xml') return true;
  if (lower.endsWith('.opf') || lower.endsWith('.ncx')) return true;
  if (/\.(x?html?|htm)$/i.test(lower)) return true;
  if (/\.(jpe?g|png|webp|gif|svg|avif)$/i.test(lower)) return true;
  return false;
}

async function inflateFormatStream(
  bytes: Uint8Array,
  format: 'deflate-raw' | 'deflate'
): Promise<Uint8Array> {
  const ds = new DecompressionStream(format);
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();

  const writePromise = (async () => {
    await writer.write(new Uint8Array(bytes));
    await writer.close();
  })();

  const chunks: Uint8Array[] = [];
  let total = 0;

  const readPromise = (async () => {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > MAX_INFLATE_BYTES) {
          throw new Error('Entrada ZIP demasiado grande');
        }
        chunks.push(new Uint8Array(value));
      }
    }
  })();

  await Promise.all([writePromise, readPromise]);

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function inflateRawBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes.byteLength === 0) return new Uint8Array(0);
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream no disponible en este navegador');
  }
  try {
    return await inflateFormatStream(bytes, 'deflate-raw');
  } catch {
    return await inflateFormatStream(bytes, 'deflate');
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function findNextZipSignatureOffset(view: DataView, start: number, limit: number): number {
  for (let p = start; p + 4 <= limit; p++) {
    const sig = readUint32(view, p);
    if (sig === 0x04034b50 || sig === 0x02014b50 || sig === 0x06054b50) {
      return p;
    }
  }
  return limit;
}

async function unzipEntries(
  buffer: ArrayBuffer,
  options?: { onlyMetadataAndCover?: boolean }
): Promise<ZipEntries> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const entries: ZipEntries = new Map();

  if (bytes.length < 22) return entries;

  let eocdOffset = -1;
  const minSearch = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minSearch; i--) {
    if (readUint32(view, i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return entries;

  const totalEntries = readUint16(view, eocdOffset + 10);
  let cdOffset = readUint32(view, eocdOffset + 16);
  const decoder = new TextDecoder('utf-8', { fatal: false });

  for (let i = 0; i < totalEntries; i++) {
    if (cdOffset + 46 > bytes.length || readUint32(view, cdOffset) !== 0x02014b50) break;
    const method = readUint16(view, cdOffset + 10);
    const compSize = readUint32(view, cdOffset + 20);
    const nameLen = readUint16(view, cdOffset + 28);
    const extraLen = readUint16(view, cdOffset + 30);
    const commentLen = readUint16(view, cdOffset + 32);
    const localHeaderOffset = readUint32(view, cdOffset + 42);

    const nameBytes = bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen);
    const name = safeDecodeUri(decoder.decode(nameBytes))
      .replace(/\\/g, '/')
      .replace(/^\.?\//, '');

    const shouldKeep = options?.onlyMetadataAndCover
      ? name === 'META-INF/container.xml' ||
        name.toLowerCase().endsWith('.opf') ||
        /(cover|portada).*\.(jpe?g|png|webp)$/i.test(name)
      : isUsefulEpubEntry(name);

    if (
      !name.endsWith('/') &&
      shouldKeep &&
      localHeaderOffset + 30 <= bytes.length &&
      readUint32(view, localHeaderOffset) === 0x04034b50
    ) {
      const localNameLen = readUint16(view, localHeaderOffset + 26);
      const localExtraLen = readUint16(view, localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;

      let safeEnd = Math.min(bytes.length, dataStart + compSize);
      if (compSize === 0 && method === 8 && dataStart < bytes.length) {
        safeEnd = findNextZipSignatureOffset(view, dataStart, Math.min(bytes.length, cdOffset));
      }

      if (dataStart <= safeEnd) {
        const raw = bytes.subarray(dataStart, safeEnd);
        try {
          if (method === 0) {
            entries.set(name, new Uint8Array(raw));
          } else if (method === 8) {
            if (raw.byteLength === 0) {
              entries.set(name, new Uint8Array(0));
            } else {
              const inflated = await withTimeout(inflateRawBytes(raw), 5000, null);
              if (inflated) entries.set(name, inflated);
            }
          }
        } catch {
          // Omitir entrada corrupta sin bloquear el resto del EPUB
        }
      }
    }

    cdOffset += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

function getEntry(files: ZipEntries, path: string): Uint8Array | undefined {
  const normalized = path.replace(/\\/g, '/').replace(/^\/+/, '');
  const direct = files.get(normalized);
  if (direct) return direct;

  const decoded = safeDecodeUri(normalized);
  const byDecoded = files.get(decoded);
  if (byDecoded) return byDecoded;

  const targetLower = decoded.toLowerCase();
  for (const [k, v] of files.entries()) {
    if (k.toLowerCase() === targetLower) return v;
  }
  return undefined;
}

export function resolveZipPath(baseDir: string, href: string): string {
  const cleanHref = safeDecodeUri(href.split('#')[0]?.split('?')[0] ?? '')
    .replace(/\\/g, '/')
    .trim();
  const parts = `${baseDir}/${cleanHref}`.split('/');
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
}

function normalizeHrefKey(baseDir: string, rawHref: string): { path: string; anchor?: string } {
  const [rawPath, rawHash] = rawHref.split('#');
  const resolved = resolveZipPath(baseDir, rawPath ?? '');
  const anchor = rawHash ? safeDecodeUri(rawHash).trim() : undefined;
  return { path: resolved.toLowerCase(), anchor: anchor || undefined };
}

function guessMime(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.avif')) return 'image/avif';
  return 'image/jpeg';
}

function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, i + chunk);
    for (let j = 0; j < slice.length; j++) {
      binary += String.fromCharCode(slice[j]!);
    }
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

function resolveImageEntry(
  files: ZipEntries,
  secDir: string,
  opfDir: string,
  rawSrc: string
): { path: string; bytes: Uint8Array } | null {
  const cleanSrc = safeDecodeUri(rawSrc.split('#')[0]?.split('?')[0] ?? '')
    .replace(/\\/g, '/')
    .trim();
  if (!cleanSrc) return null;

  const candidates = [
    resolveZipPath(secDir, cleanSrc),
    resolveZipPath(opfDir, cleanSrc),
    resolveZipPath('', cleanSrc.replace(/^(\.\/|\.\.\/)+/, '')),
  ];

  for (const candidate of candidates) {
    const hit = getEntry(files, candidate);
    if (hit && hit.length > 0 && hit.length <= MAX_INLINE_IMAGE_BYTES) {
      return { path: candidate, bytes: hit };
    }
  }

  const fileName = cleanSrc.split('/').pop()?.toLowerCase();
  if (fileName) {
    for (const [entryPath, bytes] of files.entries()) {
      const lower = entryPath.toLowerCase();
      if (
        (lower.endsWith(`/${fileName}`) || lower === fileName) &&
        bytes.length > 0 &&
        bytes.length <= MAX_INLINE_IMAGE_BYTES
      ) {
        return { path: entryPath, bytes };
      }
    }
  }

  return null;
}

function rewriteSectionImages(
  html: string,
  files: ZipEntries,
  secDir: string,
  opfDir: string,
  cache: Map<string, string>
): string {
  const toUrl = (rawSrc: string): string | null => {
    if (/^(data:|https?:|blob:)/i.test(rawSrc)) return rawSrc;
    const cacheKey = `${secDir}::${rawSrc}`;
    const cached = cache.get(cacheKey);
    if (cached) return cached;

    const resolved = resolveImageEntry(files, secDir, opfDir, rawSrc);
    if (!resolved) return null;

    const url = bytesToDataUrl(resolved.bytes, guessMime(resolved.path));
    cache.set(cacheKey, url);
    return url;
  };

  let out = html.replace(
    /<image\b([^>]*?)(?:xlink:href|href)=(["'])([^"']+)\2([^>]*?)\/?>/gi,
    (full: string, before: string, _q: string, src: string, after: string) => {
      const url = toUrl(src);
      if (!url) return full;
      const cleanAttrs = `${before} ${after}`.replace(/\s*(width|height)=["'][^"']*["']/gi, '');
      return `<img${cleanAttrs} src="${url}" loading="eager" decoding="async" />`;
    }
  );

  out = out.replace(
    /(<img\b[^>]*?\bsrc=)(["'])([^"']+)\2/gi,
    (full: string, prefix: string, quote: string, src: string) => {
      const url = toUrl(src);
      if (!url) return full;
      return `${prefix}${quote}${url}${quote}`;
    }
  );

  return out;
}

function findCoverDataUrlFromOpf(files: ZipEntries, opfDir: string, opfXml: string): string | null {
  const tryHref = (rawHref: string | undefined): string | null => {
    if (!rawHref) return null;
    const resolved = resolveImageEntry(files, opfDir, opfDir, rawHref);
    if (!resolved || resolved.bytes.length > MAX_COVER_BYTES) return null;
    return bytesToDataUrl(resolved.bytes, guessMime(resolved.path));
  };

  const propItem =
    opfXml.match(
      /<item\b[^>]*\bproperties=["'][^"']*\bcover-image\b[^"']*["'][^>]*\bhref=["']([^"']+)["']/i
    ) ??
    opfXml.match(
      /<item\b[^>]*\bhref=["']([^"']+)["'][^>]*\bproperties=["'][^"']*\bcover-image\b[^"']*["']/i
    );
  const fromProp = tryHref(propItem?.[1]);
  if (fromProp) return fromProp;

  const metaCover =
    opfXml.match(/<meta\b[^>]*\bname=["']cover["'][^>]*\bcontent=["']([^"']+)["']/i) ??
    opfXml.match(/<meta\b[^>]*\bcontent=["']([^"']+)["'][^>]*\bname=["']cover["']/i);
  const coverId = metaCover?.[1];
  if (coverId) {
    const safeId = escapeRegExp(coverId);
    const itemById =
      opfXml.match(
        new RegExp(`<item\\b[^>]*\\bid=["']${safeId}["'][^>]*\\bhref=["']([^"']+)["']`, 'i')
      ) ??
      opfXml.match(
        new RegExp(`<item\\b[^>]*\\bhref=["']([^"']+)["'][^>]*\\bid=["']${safeId}["']`, 'i')
      );
    const fromMeta = tryHref(itemById?.[1]);
    if (fromMeta) return fromMeta;
  }

  const guideCover = opfXml.match(
    /<reference\b[^>]*\btype=["']cover["'][^>]*\bhref=["']([^"']+)["']/i
  );
  const fromGuide = tryHref(guideCover?.[1]);
  if (fromGuide) return fromGuide;

  for (const [path, bytes] of files.entries()) {
    const lower = path.toLowerCase();
    if (
      (lower.includes('cover') || lower.includes('portada')) &&
      /\.(jpe?g|png|webp)$/i.test(lower) &&
      bytes.length > 0 &&
      bytes.length <= MAX_COVER_BYTES
    ) {
      return bytesToDataUrl(bytes, guessMime(lower));
    }
  }

  return null;
}

function findOpfPath(files: ZipEntries, decoder: TextDecoder): string {
  const containerBytes = getEntry(files, 'META-INF/container.xml');
  if (containerBytes) {
    const match = decoder.decode(containerBytes).match(/full-path=["']([^"']+)["']/i);
    const rawPath = match?.[1];
    if (rawPath) return resolveZipPath('', rawPath);
  }
  for (const key of files.keys()) {
    if (key.toLowerCase().endsWith('.opf')) return key;
  }
  return '';
}

function extractRealToc(
  files: ZipEntries,
  opfDir: string,
  opfXml: string,
  sections: EpubSection[]
): TocItem[] {
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const sectionIndexByPath = new Map<string, number>();
  sections.forEach((sec, idx) => {
    sectionIndexByPath.set(sec.href.toLowerCase(), idx);
  });

  const items: TocItem[] = [];
  const seenChapters = new Set<number>();
  const seenLabels = new Set<string>();
  const ignoredLabels = new Set([
    'cover',
    'portada',
    'cubierta',
    'title',
    'title page',
    'titlepage',
    'portadilla',
    'copyright',
    'copyright page',
    'créditos',
    'credits',
    'legal',
    'colophon',
    'contents',
    'toc',
    'indice',
    'índice',
  ]);

  const pushEntry = (label: string, rawHref: string, id: string) => {
    const cleanLabel = stripHtmlToText(label).replace(/\s+/g, ' ').trim();
    if (!cleanLabel || !rawHref) return;
    const { path, anchor } = normalizeHrefKey(opfDir, rawHref);
    const chapterIndex = sectionIndexByPath.get(path);
    if (chapterIndex === undefined) return;
    if (seenChapters.has(chapterIndex)) return;
    const normLabel = cleanLabel
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!normLabel || normLabel.length < 2 || ignoredLabels.has(normLabel)) return;
    if (/^(xhtml|text|ops|oebps|chapter|section)?[-_ ]?\d{1,3}\.(x?html?|xml)$/i.test(normLabel)) return;
    if (/^(cover|portada|title|copyright|toc|indice|indice|content)([-_ ]|$)/i.test(normLabel)) return;
    if (seenLabels.has(normLabel)) return;

    seenChapters.add(chapterIndex);
    seenLabels.add(normLabel);

    items.push({
      id,
      label: cleanLabel,
      href: anchor ? `${path}#${anchor}` : path,
      chapterIndex,
      anchor,
    });
  };

  let navPath = '';
  const itemRegex = /<item\b([^>]*)>/gi;
  let itemMatch: RegExpExecArray | null;
  while ((itemMatch = itemRegex.exec(opfXml)) !== null) {
    const attrs = itemMatch[1] ?? '';
    if (!/\bproperties=["'][^"']*\bnav\b[^"']*["']/i.test(attrs)) continue;
    const href = attrs.match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (href) {
      navPath = resolveZipPath(opfDir, href);
      break;
    }
  }
  if (navPath) {
    const navBytes = getEntry(files, navPath);
    if (navBytes) {
      const navXml = decoder.decode(navBytes);
      const navDir = navPath.includes('/') ? navPath.slice(0, navPath.lastIndexOf('/')) : '';
      const tocBlock =
        navXml.match(/<nav\b[^>]*epub:type=["']toc["'][^>]*>([\s\S]*?)<\/nav>/i)?.[1] ?? navXml;
      const linkRegex = /<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let m: RegExpExecArray | null;
      let i = 0;
      while ((m = linkRegex.exec(tocBlock)) !== null) {
        const { path, anchor } = normalizeHrefKey(navDir, m[1]!);
        pushEntry(m[2]!, anchor ? `${path}#${anchor}` : path, `toc-nav-${i++}`);
      }
      if (items.length > 0) return items;
    }
  }

  const ncxMatch = opfXml.match(
    /<item\b[^>]*\bmedia-type=["']application\/x-dtbncx\+xml["'][^>]*\bhref=["']([^"']+)["']/i
  );
  if (ncxMatch?.[1]) {
    const ncxPath = resolveZipPath(opfDir, ncxMatch[1]);
    const ncxBytes = getEntry(files, ncxPath);
    if (ncxBytes) {
      const ncxXml = decoder.decode(ncxBytes);
      const ncxDir = ncxPath.includes('/') ? ncxPath.slice(0, ncxPath.lastIndexOf('/')) : '';
      const navPointRegex =
        /<navPoint\b[^>]*>[\s\S]*?<text[^>]*>([\s\S]*?)<\/text>[\s\S]*?<content\b[^>]*\bsrc=["']([^"']+)["'][^>]*\/?>/gi;
      let m: RegExpExecArray | null;
      let i = 0;
      while ((m = navPointRegex.exec(ncxXml)) !== null) {
        const { path, anchor } = normalizeHrefKey(ncxDir, m[2]!);
        pushEntry(m[1]!, anchor ? `${path}#${anchor}` : path, `toc-ncx-${i++}`);
      }
      if (items.length > 0) return items;
    }
  }

  return [];
}

export async function extractEpubCoverDataUrl(buffer: ArrayBuffer): Promise<string | null> {
  try {
    const files = await unzipEntries(buffer, { onlyMetadataAndCover: true });
    if (files.size === 0) return null;
    const decoder = new TextDecoder('utf-8', { fatal: false });

    const opfPath = findOpfPath(files, decoder);
    const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
    const opfBytes = opfPath ? getEntry(files, opfPath) : undefined;
    const opfXml = opfBytes ? decoder.decode(opfBytes) : '';

    return findCoverDataUrlFromOpf(files, opfDir, opfXml);
  } catch {
    return null;
  }
}

export async function loadFullEpubBook(
  buffer: ArrayBuffer,
  fallbackName = 'Libro.epub'
): Promise<LoadedEpubBook> {
  const fallbackTitle = fallbackName.replace(/\.epub$/i, '').trim() || 'Libro sin título';
  const files = await unzipEntries(buffer);
  const decoder = new TextDecoder('utf-8', { fatal: false });

  if (files.size === 0) {
    return {
      title: fallbackTitle,
      author: 'Autor desconocido',
      coverDataUrl: null,
      toc: [{ id: 'sec-0', label: 'Contenido', href: '', chapterIndex: 0 }],
      sections: [
        {
          index: 0,
          id: 'sec-0',
          href: '',
          title: 'Contenido',
          html: '<p>No se pudo leer el contenedor ZIP del EPUB.</p>',
          plainText: 'No se pudo leer el contenedor ZIP del EPUB.',
        },
      ],
    };
  }

  const opfPath = findOpfPath(files, decoder);
  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
  const opfBytes = opfPath ? getEntry(files, opfPath) : undefined;
  const opfXml = opfBytes ? decoder.decode(opfBytes) : '';

  const titleMatch = opfXml.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i);
  const creatorMatch = opfXml.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i);
  const titleRaw = titleMatch?.[1];
  const creatorRaw = creatorMatch?.[1];
  const title = titleRaw ? stripHtmlToText(titleRaw) || fallbackTitle : fallbackTitle;
  const author = creatorRaw ? stripHtmlToText(creatorRaw) || 'Autor desconocido' : 'Autor desconocido';

  const manifest = new Map<string, string>();
  const itemRegex = /<item\b([^>]*)\/?>/gi;
  let itemMatch: RegExpExecArray | null = itemRegex.exec(opfXml);
  while (itemMatch) {
    const attrs = itemMatch[1] ?? '';
    const id = attrs.match(/\bid=["']([^"']+)["']/i)?.[1];
    const href = attrs.match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (id && href) manifest.set(id, resolveZipPath(opfDir, href));
    itemMatch = itemRegex.exec(opfXml);
  }

  const spineIds: string[] = [];
  const itemrefRegex = /<itemref\b[^>]*idref=["']([^"']+)["']/gi;
  let refMatch: RegExpExecArray | null = itemrefRegex.exec(opfXml);
  while (refMatch) {
    const idref = refMatch[1];
    if (idref) spineIds.push(idref);
    refMatch = itemrefRegex.exec(opfXml);
  }

  const spinePaths: string[] = [];
  const seenSpinePaths = new Set<string>();
  for (const id of spineIds) {
    const resolvedPath = manifest.get(id);
    if (!resolvedPath || !getEntry(files, resolvedPath)) continue;
    const key = resolvedPath.toLowerCase();
    if (seenSpinePaths.has(key)) continue;
    seenSpinePaths.add(key);
    spinePaths.push(resolvedPath);
  }

  const fallbackHtmlPaths =
    spinePaths.length > 0
      ? spinePaths
      : Array.from(files.keys())
          .filter((p) => /\.(x?html?|htm)$/i.test(p) && !p.toLowerCase().includes('nav'))
          .sort();

  const imageUrlCache = new Map<string, string>();
  const sections: EpubSection[] = [];

  fallbackHtmlPaths.forEach((path, idx) => {
    const entryBytes = getEntry(files, path);
    if (!entryBytes) return;

    const rawHtml = decoder.decode(entryBytes);
    const bodyMatch = rawHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    const html = (bodyMatch?.[1] ?? rawHtml)
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '');

    const secDir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    const resolvedHtml = rewriteSectionImages(html, files, secDir, opfDir, imageUrlCache);

    const headingMatch = resolvedHtml.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
    const headingText = headingMatch?.[1] ? stripHtmlToText(headingMatch[1]) : '';
    const plainText = stripHtmlToText(resolvedHtml);

    sections.push({
      index: idx,
      id: `sec-${idx}`,
      href: path,
      title: headingText || `Capítulo ${idx + 1}`,
      html: resolvedHtml,
      plainText,
    });
  });

  if (sections.length === 0) {
    sections.push({
      index: 0,
      id: 'sec-0',
      href: '',
      title: 'Contenido',
      html: '<p>El EPUB no contiene secciones HTML legibles.</p>',
      plainText: 'El EPUB no contiene secciones HTML legibles.',
    });
  }

  const toc = extractRealToc(files, opfDir, opfXml, sections);
  const coverDataUrl = findCoverDataUrlFromOpf(files, opfDir, opfXml);
  return { title, author, coverDataUrl, toc, sections };
}