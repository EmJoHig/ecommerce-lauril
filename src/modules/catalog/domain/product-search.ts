export function searchWords(value: string): string[] {
  return normalize(value.slice(0, 200)).trim().split(/\s+/).filter(Boolean);
}

export function matchesProductSearch(words: readonly string[], fields: readonly string[]): boolean {
  const searchable = normalize(fields.join(" "));
  return words.every((word) => searchable.includes(word));
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
