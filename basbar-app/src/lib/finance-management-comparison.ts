import {
  validateIncomeReport,
  type IncomeReportSnapshot,
} from "./finance-income-validation.ts";
import { isValidIsoDate, parseTryCents } from "./tcmb-fx.ts";

export type FinanceComparisonPeriod = {
  start: string;
  end: string;
};

export function financeComparisonPeriods(asOf: string) {
  if (!isValidIsoDate(asOf)) throw new Error("Karşılaştırma tarihi geçersiz.");
  const currentMonth = asOf.slice(0, 7) + "-01T00:00:00Z";
  function month(offset: number): FinanceComparisonPeriod {
    const start = new Date(currentMonth);
    start.setUTCMonth(start.getUTCMonth() + offset);
    const end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
    const period = {
      start: start.toISOString().slice(0, 10),
      end: end.toISOString().slice(0, 10),
    };
    if (!isValidIsoDate(period.start) || !isValidIsoDate(period.end)) {
      throw new Error("Karşılaştırma dönemi geçersiz.");
    }
    return period;
  }

  return [month(-1), month(-2), month(-13)] as const;
}

type Figures = {
  revenue: bigint;
  expense: bigint;
  result: bigint;
};

export type FinanceComparisonSnapshot =
  | { status: "empty" | "unclassified" }
  | { status: "complete"; figures: Figures };

export function summarizeFinanceComparisonPeriod(
  raw: unknown,
  currency: string,
  period: FinanceComparisonPeriod,
): FinanceComparisonSnapshot {
  const report = validateIncomeReport(
    raw as IncomeReportSnapshot, currency, period.start, period.end,
  );
  if (report.entry_count === 0) return { status: "empty" };
  if (report.result === null) return { status: "unclassified" };

  const revenue = parseTryCents(report.revenue);
  const expense = parseTryCents(report.expense);
  const result = parseTryCents(report.result);
  if (revenue === null || expense === null || result === null) {
    throw new Error("Dönem gelir/gider tutarı doğrulanamadı.");
  }
  return { status: "complete", figures: { revenue, expense, result } };
}

export function financeComparisonDifference(
  recent: FinanceComparisonSnapshot | null,
  base: FinanceComparisonSnapshot | null,
): Figures | null {
  if (recent?.status !== "complete" || base?.status !== "complete") return null;
  return {
    revenue: recent.figures.revenue - base.figures.revenue,
    expense: recent.figures.expense - base.figures.expense,
    result: recent.figures.result - base.figures.result,
  };
}
