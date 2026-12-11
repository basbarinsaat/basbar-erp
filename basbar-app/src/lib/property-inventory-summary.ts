import { parseTryCents } from "./tcmb-fx.ts";

export type PropertyInventoryMoneyRow = {
  id: string;
  currency: string;
  book_value: number | string | null;
  market_value: number | string | null;
};

const currencies = ["TRY","USD","EUR"] as const;
type Currency = (typeof currencies)[number];

export function summarizePropertyInventoryMoney(
  rows: readonly PropertyInventoryMoneyRow[],
  field: "book_value" | "market_value",
): { totals: Partial<Record<Currency, bigint>>; known: number; total: number } {
  if (!Array.isArray(rows) || rows.length > 20_000) {
    throw new Error("Taşınmaz envanterinin mali kaynak boyutu doğrulanamadı.");
  }
  const seen = new Set<string>();
  const totals: Partial<Record<Currency, bigint>> = {};
  let known = 0;
  for (const row of rows) {
    if (!row || typeof row.id !== "string" || !row.id.trim() ||
        seen.has(row.id) || !currencies.includes(row.currency as Currency)) {
      throw new Error("Taşınmaz mali özeti yanlış şirket veya para birimi içeriyor.");
    }
    seen.add(row.id);
    const amount = row[field];
    if (amount === null) continue;
    if (typeof amount === "number" &&
        (!Number.isFinite(amount) ||
         !Number.isSafeInteger(Math.round(amount * 100)) ||
         Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001)) {
      throw new Error("Taşınmaz mali özetinde kuruş hassasiyeti korunmuyor.");
    }
    if (typeof amount !== "number" && typeof amount !== "string") {
      throw new Error("Taşınmaz mali tutarı geçersiz.");
    }
    const value = parseTryCents(String(amount));
    if (value === null || value < BigInt(0)) {
      throw new Error("Taşınmaz mali tutarı geçersiz.");
    }
    known++;
    const currency = row.currency as Currency;
    totals[currency] = (totals[currency] ?? BigInt(0)) + value;
  }
  return { totals, known, total: rows.length };
}
