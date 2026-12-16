import { isValidIsoDate } from "./tcmb-fx.ts";

export const HISTORY_AMOUNT_KEYS = [
  "gross", "last_year_gross", "cash", "last_year_cash",
] as const;
export type HistoryAmountKey = (typeof HISTORY_AMOUNT_KEYS)[number];
export type RentalHistoryAmounts = Record<HistoryAmountKey, string>;
export type RentalHistory = {
  months: ({ month: string } & RentalHistoryAmounts)[];
  totals: RentalHistoryAmounts;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function toCents(value: unknown): bigint {
  // PostgreSQL numeric::text is a decimal string. Never round unknown
  // precision or coerce a missing value to zero in a financial report.
  if (typeof value !== "string" ||
      !/^-?(?:0|[1-9]\d{0,20})(?:\.\d{1,2})?$/.test(value)) {
    throw new Error("Kira geçmişinde eksik veya geçersiz mali tutar.");
  }
  const negative = value.startsWith("-");
  const abs = negative ? value.slice(1) : value;
  const [whole, fraction = ""] = abs.split(".");
  const cents = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
  return negative ? -cents : cents;
}

function validateAmounts(raw: unknown): RentalHistoryAmounts {
  if (!isRecord(raw)) {
    throw new Error("Kira geçmişi tutar kaynağı geçersiz.");
  }
  const amounts = {} as RentalHistoryAmounts;
  for (const key of HISTORY_AMOUNT_KEYS) {
    toCents(raw[key]);
    amounts[key] = raw[key] as string;
  }
  return amounts;
}

function currentMonthIstanbul(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  return year + "-" + month;
}

/**
 * Verify the 12 completed months and exact column totals returned by the
 * company-authorized RPC. This is read-only; it does not authorize access.
 */
export function validateRentalReportingHistory(
  raw: unknown,
  referenceMonth = currentMonthIstanbul(),
): RentalHistory {
  if (!/^\d{4}-\d{2}$/.test(referenceMonth) ||
      !isValidIsoDate(referenceMonth + "-01") ||
      !isRecord(raw) || !Array.isArray(raw.months) ||
      raw.months.length !== 12) {
    throw new Error("Kira geçmişi dönemi veya kaynağı eksik.");
  }
  const totals = validateAmounts(raw.totals);
  const sums = Object.fromEntries(
    HISTORY_AMOUNT_KEYS.map((key) => [key, BigInt(0)]),
  ) as Record<HistoryAmountKey, bigint>;
  const months = raw.months.map((rawMonth, index) => {
    if (!isRecord(rawMonth) || typeof rawMonth.month !== "string") {
      throw new Error("Kira geçmişi ay bilgisi geçersiz.");
    }
    const [year, month] = referenceMonth.split("-").map(Number);
    const expected = new Date(Date.UTC(year, month - 1 - index - 1, 1))
      .toISOString().slice(0, 10);
    if (rawMonth.month !== expected) {
      throw new Error("Kira geçmişinde eksik, mükerrer veya sırasız ay var.");
    }
    const amounts = validateAmounts(rawMonth);
    for (const key of HISTORY_AMOUNT_KEYS) {
      sums[key] += toCents(amounts[key]);
    }
    return { month: rawMonth.month, ...amounts };
  });
  for (const key of HISTORY_AMOUNT_KEYS) {
    if (toCents(totals[key]) !== sums[key]) {
      throw new Error("Kira geçmişi 12 aylık toplamlarla uyuşmuyor.");
    }
  }
  return { months, totals };
}
