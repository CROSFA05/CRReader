export interface DictionaryEntry {
  word: string;
  word_norm: string;
  pos: string;
  definition: string;
}

export function normalizeDictionaryWord(input: string): { word: string; wordNorm: string } | null {
  // Remove spaces to be forgiving (selections often include accidental spaces).
  const compact = input.toLowerCase().replace(/\s+/gu, '');
  if (!compact) return null;
  // Strip surrounding punctuation/symbols but keep inner letters/marks.
  const cleaned = compact.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (!cleaned) return null;
  const wordNorm = cleaned
    .normalize('NFD')
    .replace(/\p{Mn}+/gu, '')
    .toLowerCase();
  return { word: cleaned, wordNorm };
}

type DictionaryApi = {
  lookupDictionary?: (query: { word: string; wordNorm: string }) => Promise<DictionaryEntry[] | null>;
};

function getDictionaryApi(): DictionaryApi | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { CRReaderNative?: DictionaryApi }).CRReaderNative;
  return api && typeof api.lookupDictionary === 'function' ? api : null;
}

async function lookupViaDevEndpoint(word: string, wordNorm: string): Promise<DictionaryEntry[]> {
  try {
    const params = new URLSearchParams({ word, wordNorm });
    const res = await fetch(`/__dict/lookup?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { entries?: unknown };
    return Array.isArray(data?.entries)
      ? (data.entries.filter(
          (entry): entry is DictionaryEntry =>
            !!entry &&
            typeof (entry as DictionaryEntry).word === 'string' &&
            typeof (entry as DictionaryEntry).definition === 'string' &&
            typeof (entry as DictionaryEntry).pos === 'string'
        ) as DictionaryEntry[])
      : [];
  } catch {
    return [];
  }
}

export async function lookupDictionaryDefinition(raw: string): Promise<DictionaryEntry[]> {
  const normalized = normalizeDictionaryWord(raw);
  if (!normalized) return [];
  const api = getDictionaryApi();
  try {
    if (api?.lookupDictionary) {
      const result = await api.lookupDictionary({ word: normalized.word, wordNorm: normalized.wordNorm });
      if (!Array.isArray(result)) return [];
      return result.filter(
        (entry): entry is DictionaryEntry =>
          !!entry &&
          typeof entry.word === 'string' &&
          typeof entry.definition === 'string' &&
          typeof entry.pos === 'string'
      );
    }

    // Web dev fallback (Vite middleware serves /__dict/lookup)
    return await lookupViaDevEndpoint(normalized.word, normalized.wordNorm);
  } catch {
    return [];
  }
}
