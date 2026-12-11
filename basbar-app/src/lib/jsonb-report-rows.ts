/**
 * A Supabase RPC returning JSONB array is ONE JSON value, not SETOF SQL rows.
 * PostgREST .range() and exact-count pagination apply to SQL result rows,
 * not elements inside this JSONB value. The server's jsonb_agg returns all
 * matching elements or the request fails; reject incomplete/malformed JSON
 * rather than rendering a misleading financial report.
 */
export function validateCompleteJsonbReportRows<T extends object>(
  raw: unknown,
  identity: (row: T) => unknown,
  maxRows = 20_000,
): T[] {
  if (!Number.isSafeInteger(maxRows) || maxRows < 1 ||
      !Array.isArray(raw) || raw.length > maxRows) {
    throw new Error("Mali JSONB raporu eksik, geçersiz veya güvenli sınırın üzerinde.");
  }
  const seen = new Set<string>();
  for (const item of raw) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      throw new Error("Mali JSONB raporunda bozuk kayıt var.");
    }
    const key = identity(item as T);
    if (typeof key !== "string" || !key.trim() || seen.has(key)) {
      throw new Error("Mali JSONB raporunda eksik veya mükerrer kayıt kimliği.");
    }
    seen.add(key);
  }
  return raw as T[];
}
