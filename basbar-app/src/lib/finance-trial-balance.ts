import { isValidIsoDate } from "./tcmb-fx.ts";

export type TrialBalanceRow = {
  account: string;
  opening: string;
  debit: string;
  credit: string;
  closing: string;
};
export type TrialBalanceTotals = {
  opening_debit: string;
  opening_credit: string;
  debit: string;
  credit: string;
  closing_debit: string;
  closing_credit: string;
};
export type TrialBalanceSnapshot = {
  period_entry_count: number;
  rows: TrialBalanceRow[];
  totals: TrialBalanceTotals;
};
export type TrialBalancePeriod = { start: string; end: string };
const amountKeys = ["opening", "debit", "credit", "closing"] as const;
const totalKeys = [
  "opening_debit", "opening_credit", "debit", "credit",
  "closing_debit", "closing_credit",
] as const;
const maxCents = BigInt("999999999999999");

function parseCents(value: string, mayNegative: boolean): bigint {
  if (typeof value !== "string") {
    throw new Error("Mizan tutarı metin olarak bekleniyor.");
  }
  const parts = /^(-?)(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(value);
  if (!parts) throw new Error("Mizan tutarı iki ondalıklı geçerli bir sayı olmalı.");
  const cents = BigInt(parts[2]) * BigInt(100) +
    BigInt((parts[3] ?? "").padEnd(2, "0"));
  if (cents > maxCents || (!mayNegative && parts[1])) {
    throw new Error("Mizan tutarı işaret veya büyüklük sınırını aşıyor.");
  }
  return parts[1] ? -cents : cents;
}
const positive = (amount: bigint) => amount > BigInt(0) ? amount : BigInt(0);
const negative = (amount: bigint) => amount < BigInt(0) ? -amount : BigInt(0);
const csvCell = (value: string) => {
  const safe = /^[\s\u0000-\u001f]*[=+\-@]/u.test(value)
    ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
};

/**
 * The journal RPC is already company-authorized. This pure function verifies
 * totals before exporting or displaying, without ever posting journal entries.
 */
export function validateTrialBalance(
  source: TrialBalanceSnapshot,
  currency: string,
  period: TrialBalancePeriod,
): TrialBalanceSnapshot {
  if (!["TRY", "USD", "EUR"].includes(currency) ||
      !isValidIsoDate(period.start) || !isValidIsoDate(period.end) ||
      period.start > period.end || !source || !Array.isArray(source.rows) ||
      source.rows.length > 10000 || !source.totals ||
      !Number.isSafeInteger(source.period_entry_count) ||
      source.period_entry_count < 0) {
    throw new Error("Mizan şirket dönemi, para birimi veya kaynak yapısı geçersiz.");
  }
  const expected: Record<keyof TrialBalanceTotals, bigint> = {
    opening_debit: BigInt(0), opening_credit: BigInt(0),
    debit: BigInt(0), credit: BigInt(0),
    closing_debit: BigInt(0), closing_credit: BigInt(0),
  };
  const seen = new Set<string>();
  for (const row of source.rows) {
    if (!row || typeof row.account !== "string" || !row.account.trim() ||
        row.account.length > 128 || seen.has(row.account)) {
      throw new Error("Mizan hesabı eksik veya mükerrer.");
    }
    seen.add(row.account);
    const opening = parseCents(row.opening, true);
    const debit = parseCents(row.debit, false);
    const credit = parseCents(row.credit, false);
    const closing = parseCents(row.closing, true);
    if (opening + debit - credit !== closing) {
      throw new Error("Mizan hesap satırında devir ve kapanış eşitliği bozuk.");
    }
    expected.opening_debit += positive(opening);
    expected.opening_credit += negative(opening);
    expected.debit += debit;
    expected.credit += credit;
    expected.closing_debit += positive(closing);
    expected.closing_credit += negative(closing);
  }
  if (expected.debit !== expected.credit ||
      totalKeys.some((key) =>
        parseCents(source.totals[key], false) !== expected[key])) {
    throw new Error("Mizan çift taraflı kayıt veya toplam dengesi tutarsız.");
  }
  return source;
}

/**
 * Formula-safe UTF-8 semicolon CSV from a validated trial balance.
 * Account identifiers are treated as untrusted text (not spreadsheet code).
 */
export function exportTrialBalanceCsv(
  source: TrialBalanceSnapshot,
  period: TrialBalancePeriod,
  currency: string,
): string {
  validateTrialBalance(source, currency, period);
  const lines = [[
    "Dönem Başlangıcı", "Dönem Bitişi", "Para Birimi",
    "Hesap Kodu", "Açılış", "Borç", "Alacak", "Kapanış",
  ].map(csvCell).join(";")];
  for (const row of source.rows) {
    lines.push([
      period.start, period.end, currency, row.account,
      ...amountKeys.map((key) => row[key]),
    ].map(csvCell).join(";"));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
