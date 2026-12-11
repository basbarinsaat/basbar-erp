import {
  validateManagementReport,
  validateManagementReportSource,
} from "./management-rent-validation.ts";
import { isValidIsoDate } from "./tcmb-fx.ts";

const currencies = ["TRY", "USD", "EUR"] as const;
type Currency = typeof currencies[number];

const buckets = [
  "not_due", "overdue_1_30", "overdue_31_60",
  "overdue_61_90", "overdue_over_90",
] as const;

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** Validates a JSONB PostgreSQL numeric before converting to exact cents. */
function cents(value: unknown, strictlyPositive = false): bigint {
  if (typeof value !== "number" || !Number.isFinite(value) ||
      !Number.isSafeInteger(Math.round(value * 100)) ||
      Math.abs(value * 100 - Math.round(value * 100)) > 0.000001 ||
      value < 0 || (strictlyPositive && value <= 0)) {
    throw new Error("Kira raporunda geçersiz veya hassasiyeti kaybolmuş mali tutar.");
  }
  return BigInt(Math.round(value * 100));
}

const empty = (): Record<Currency, bigint> => ({
  TRY: BigInt(0), USD: BigInt(0), EUR: BigInt(0),
});

function currencyOf(raw: unknown): Currency {
  if (!currencies.includes(raw as Currency)) {
    throw new Error("Kira raporunda tanınmayan para birimi.");
  }
  return raw as Currency;
}

/**
 * Cross-check all four company-authorized JSONB report RPCs. Reports are
 * taken separately and may straddle concurrent payments: in that case
 * reject a partial/mixed-period result instead of showing plausible cash.
 */
export function assertRentReportReconciliation(
  rawSummary: unknown,
  rawAging: unknown,
  rawReceivables: unknown,
  rawRisks: unknown,
  companyId: string,
  todayIstanbul: string,
): void {
  validateManagementReportSource(rawSummary, companyId, todayIstanbul);
  const { summary, risks } = validateManagementReport(rawSummary, rawRisks);

  if (!Array.isArray(rawAging) || rawAging.length > 3 ||
      !Array.isArray(rawReceivables) || rawReceivables.length > 20000) {
    throw new Error("Kira raporu kaynak listesi eksik veya güvenli sınırın üzerinde.");
  }

  const received = empty();
  const overdue = empty();
  const accruedCount: Record<Currency, number> = { TRY: 0, USD: 0, EUR: 0 };
  const seenAccruals = new Set<string>();
  for (const raw of rawReceivables) {
    if (!record(raw) || typeof raw.accrual_id !== "string" ||
        !raw.accrual_id.trim() || seenAccruals.has(raw.accrual_id) ||
        typeof raw.due_date !== "string" || !isValidIsoDate(raw.due_date) ||
        typeof raw.overdue_days !== "number" ||
        !Number.isSafeInteger(raw.overdue_days) || raw.overdue_days < 0 ||
        typeof raw.is_overdue !== "boolean" ||
        raw.is_overdue !== (raw.overdue_days > 0)) {
      throw new Error("Kira raporu tahakkuk/vade satırı bozuk veya mükerrer.");
    }
    const currency = currencyOf(raw.currency);
    seenAccruals.add(raw.accrual_id);
    const value = cents(raw.remaining_amount, true);
    received[currency] += value;
    accruedCount[currency] += 1;
    if (raw.is_overdue) overdue[currency] += value;
  }

  const agingTotals = empty();
  const seenCurrencies = new Set<Currency>();
  for (const raw of rawAging) {
    if (!record(raw)) throw new Error("Kira vade tablosunun satırı geçersiz.");
    const currency = currencyOf(raw.currency);
    if (seenCurrencies.has(currency)) throw new Error("Mükerrer para birimi vade tablosu.");
    seenCurrencies.add(currency);
    if (typeof raw.open_accrual_count !== "number" ||
        !Number.isSafeInteger(raw.open_accrual_count) ||
        raw.open_accrual_count < 0 ||
        raw.open_accrual_count !== accruedCount[currency]) {
      throw new Error("Kira vade kaydı sayısı açık tahakkuklarla uyuşmuyor.");
    }
    const total = cents(raw.total_receivable);
    const group = buckets.map((bucket) => cents(raw[bucket]));
    const bucketsTotal = group.reduce((a, b) => a + b, BigInt(0));
    if (total !== bucketsTotal || total !== received[currency] ||
        group.slice(1).reduce((a, b) => a + b, BigInt(0)) !== overdue[currency] ||
        cents(raw.total_overdue) !== overdue[currency]) {
      throw new Error("Kira vadesi, açık alacak ve gecikme toplamları uyuşmuyor.");
    }
    agingTotals[currency] = total;
  }

  const risksByCurrency = empty();
  for (const risk of risks) {
    risksByCurrency[currencyOf(risk.currency)] += cents(risk.overdue_receivable);
  }
  for (const currency of currencies) {
    const financial = summary.financials.find((row) => row.currency === currency);
    if (!financial || cents(financial.total_receivable) !== received[currency] ||
        cents(financial.overdue_receivable) !== overdue[currency] ||
        risksByCurrency[currency] !== overdue[currency] ||
        agingTotals[currency] !== received[currency]) {
      throw new Error("Kira raporu şirket, kiracı riski ve açık alacak toplamları uyuşmuyor.");
    }
  }
}
