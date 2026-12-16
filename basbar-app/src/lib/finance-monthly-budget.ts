import { validateIncomeReport, type IncomeReportSnapshot } from "./finance-income-validation.ts";
import { parseTurkishMoneyCents } from "./money-input-precision.ts";
import { isValidIsoDate, parseTryCents } from "./tcmb-fx.ts";

type BudgetScope = { companyId: string; currency: string; month: string };
type Figures = { revenue: bigint; expense: bigint; result: bigint };
type BudgetPlan = Figures & { sourceReference: string; revision: number; updatedAt: string };

export type FinanceMonthBudget = {
  plan: BudgetPlan | null;
  actual: Figures | null;
  variance: Figures | null;
  status: "future" | "empty" | "unclassified" | "partial" | "complete";
  actualThrough: string | null;
  reportDate: string;
  canEdit: boolean;
};

const zero = BigInt(0);
const hundred = BigInt(100);
const maxPlanCents = BigInt("999999999999999999");
const planDecimal = /^(0|[1-9]\d{0,15})(?:\.\d{1,2})?$/;

export function budgetMonthEnd(month: string): string {
  if (!isValidIsoDate(month) || !month.endsWith("-01") || month.startsWith("0000-")) {
    throw new Error("Geçersiz bütçe ayı.");
  }
  const date = new Date(month + "T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return date.toISOString().slice(0, 10);
}

/** Convert a Turkish money input to the canonical PostgreSQL numeric string. */
export function normalizeBudgetAmount(input: string): string | null {
  const cents = parseTurkishMoneyCents(input);
  if (cents === null || cents > maxPlanCents) return null;
  return String(cents / hundred) + "." + String(cents % hundred).padStart(2, "0");
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function cents(value: string): bigint {
  const parsed = parseTryCents(value);
  if (parsed === null) throw new Error("Bütçe tutarı doğrulanamadı.");
  return parsed;
}

function readPlan(value: unknown): BudgetPlan | null {
  if (value === null) return null;
  if (!record(value) || typeof value.planned_revenue !== "string" || !planDecimal.test(value.planned_revenue) ||
      typeof value.planned_expense !== "string" || !planDecimal.test(value.planned_expense) ||
      typeof value.source_reference !== "string" || !value.source_reference.trim() ||
      [...value.source_reference].length > 120 || /[\u0000-\u001f\u007f]/.test(value.source_reference) ||
      typeof value.revision !== "number" || !Number.isSafeInteger(value.revision) ||
      value.revision < 1 || value.revision > 2_147_483_647 ||
      typeof value.updated_at !== "string" || !Number.isFinite(Date.parse(value.updated_at))) {
    throw new Error("Kayıtlı bütçe bilgileri doğrulanamadı.");
  }
  const revenue = cents(value.planned_revenue);
  const expense = cents(value.planned_expense);
  if (revenue < zero || expense < zero) throw new Error("Bütçe tutarı negatif olamaz.");
  return { revenue, expense, result: revenue - expense, sourceReference: value.source_reference,
    revision: value.revision, updatedAt: value.updated_at };
}

export function validateFinanceMonthBudget(raw: unknown, scope: BudgetScope): FinanceMonthBudget {
  const end = budgetMonthEnd(scope.month);
  if (!record(raw) || !["TRY", "USD", "EUR"].includes(scope.currency) ||
      !scope.companyId || raw.company_id !== scope.companyId || raw.currency !== scope.currency ||
      raw.month !== scope.month || typeof raw.report_date !== "string" ||
      !isValidIsoDate(raw.report_date) || typeof raw.can_edit !== "boolean") {
    throw new Error("Bütçenin şirketi, para birimi veya dönemi doğrulanamadı.");
  }

  const actualThrough = raw.report_date < scope.month ? null : raw.report_date < end ? raw.report_date : end;
  if (raw.actual_through !== actualThrough || (actualThrough === null && raw.actual !== null)) {
    throw new Error("Bütçenin gerçekleşen dönemi doğrulanamadı.");
  }

  const plan = readPlan(raw.plan);
  const result: FinanceMonthBudget = {
    plan, actual: null, variance: null, status: "future", actualThrough,
    reportDate: raw.report_date, canEdit: raw.can_edit,
  };
  if (actualThrough === null) return result;

  const actual = validateIncomeReport(raw.actual as IncomeReportSnapshot, scope.currency, scope.month, actualThrough);
  if (actual.entry_count === 0) return { ...result, status: "empty" };
  if (actual.result === null) return { ...result, status: "unclassified" };

  const values = { revenue: cents(actual.revenue), expense: cents(actual.expense), result: cents(actual.result) };
  if (raw.report_date <= end) return { ...result, status: "partial", actual: values };

  return { ...result, status: "complete", actual: values, variance: plan ? {
    revenue: values.revenue - plan.revenue, expense: values.expense - plan.expense,
    result: values.result - plan.result,
  } : null };
}
