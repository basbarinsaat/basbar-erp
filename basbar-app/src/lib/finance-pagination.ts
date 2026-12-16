export const FINANCE_PAGE_SIZE = 500;
export const FINANCE_MAX_ROWS = 20000;

export type FinancePageResult<T> = {
  data: T[] | null;
  error: { message: string } | null;
  count?: number | null;
};

/**
 * Fetches *every* authorized company-scoped page. PostgREST commonly caps
 * list responses (often 1,000 records), so a successful first page is NOT
 * evidence that the ledger/report is complete.
 *
 * The caller must always enforce server-side company filtering/RLS. This
 * helper provides no permissions; it fails closed on errors, duplicate IDs,
 * missing arrays, over-limit results and malformed page sizes.
 */
export async function loadCompleteFinanceRows<T extends object>(
  fetchPage: (from: number, to: number) => PromiseLike<FinancePageResult<T>>,
  maxRows = FINANCE_MAX_ROWS,
  identify: (row: T) => unknown = (row) =>
    ("id" in row ? row.id : undefined),
): Promise<T[]> {
  if (!Number.isSafeInteger(maxRows) || maxRows < FINANCE_PAGE_SIZE) {
    throw new Error("Finansal liste satır limiti geçersiz.");
  }
  const rows: T[] = [];
  const seen = new Set<string>();
  let expectedCount: number | null = null;
  for (let offset = 0; offset <= maxRows; offset += FINANCE_PAGE_SIZE) {
    const result = await fetchPage(offset, offset + FINANCE_PAGE_SIZE - 1);
    if (result.error) throw new Error(result.error.message);
    if (!Array.isArray(result.data) ||
        result.data.length > FINANCE_PAGE_SIZE) {
      throw new Error("Finansal liste sayfası beklenen biçimde değil.");
    }
    // An otherwise successful truncated RPC response without exact count
    // must never pass for a complete cash or receivables ledger.
    if (typeof result.count !== "number" ||
        !Number.isSafeInteger(result.count) || result.count < 0) {
      throw new Error("Finansal listenin kesin sayfa toplamı sağlanmadı.");
    }
    if (expectedCount !== null && expectedCount !== result.count) {
      throw new Error("Finansal liste sayfaları arasında kaynak sayısı değişti.");
    }
    expectedCount = result.count;
    if (expectedCount > maxRows) {
      throw new Error(
        "Finansal rapor güvenli satır sınırını aşıyor; eksik toplam gösterilmez.",
      );
    }
    for (const row of result.data) {
      if (!row || typeof row !== "object") {
        throw new Error("Finansal listede bozuk kayıt var.");
      }
      const key = identify(row);
      if (typeof key !== "string" || !key.trim() || seen.has(key)) {
        throw new Error("Finansal listede yinelenen veya bozuk kayıt kimliği.");
      }
      seen.add(key);
      rows.push(row);
      if (rows.length > maxRows) {
        throw new Error("Finansal rapor güvenli satır sınırını aşıyor; eksik toplam gösterilmez.");
      }
    }
    if (result.data.length < FINANCE_PAGE_SIZE) {
      if (expectedCount !== null && expectedCount !== rows.length) {
        throw new Error("Finansal listenin bazı satırları yüklenemedi.");
      }
      return rows;
    }
  }
  throw new Error("Finansal liste tamamen yüklenemedi; kısmi toplam gösterilemez.");
}
