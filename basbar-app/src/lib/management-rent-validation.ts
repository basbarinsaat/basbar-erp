import { isValidIsoDate, previousIsoDay } from "./tcmb-fx.ts";

/**
 * The executive snapshot is company-specific and generated for Istanbul's
 * calendar day. Reject responses with a different company or an inconsistent
 * publication period. Allow the immediately preceding date for requests
 * crossing midnight, but always expose its actual source date to the user.
 */
export function validateManagementReportSource(
  raw: unknown,
  companyId: string,
  todayIstanbul: string,
): string {
  if (!obj(raw) || typeof companyId !== "string" || !companyId.trim() ||
      !isValidIsoDate(todayIstanbul) ||
      raw.company_id !== companyId ||
      typeof raw.report_date !== "string" ||
      !isValidIsoDate(raw.report_date) ||
      ![todayIstanbul, previousIsoDay(todayIstanbul)].includes(raw.report_date)) {
    throw new Error("Yönetici raporunun şirketi veya rapor tarihi doğrulanamadı.");
  }
  const date = raw.report_date;
  const expectedMonthStart = date.slice(0, 7) + "-01";
  const [year, month] = date.slice(0, 7).split("-").map(Number);
  const expectedMonthEnd = new Date(Date.UTC(year, month, 0))
    .toISOString().slice(0, 10);
  if (raw.month_start !== expectedMonthStart ||
      raw.month_end !== expectedMonthEnd) {
    throw new Error("Yönetici raporunun aylık dönem sınırı tutarsız.");
  }
  return date;
}

export type ManagementFinancial = {
  currency: string;
  month_gross_accrual: number;
  month_collections: number;
  total_receivable: number;
  overdue_receivable: number;
};
export type ManagementSummary = {
  properties: { total: number; rented: number; vacant: number };
  contracts: { ending_30_days: number };
  financials: ManagementFinancial[];
};
export type ManagementTenantRisk = {
  tenant_id: string;
  tenant_name: string;
  currency: string;
  overdue_receivable: number;
  max_overdue_days: number;
};

const currencies = new Set(["TRY", "USD", "EUR"]);
const fields = [
  "month_gross_accrual", "month_collections",
  "total_receivable", "overdue_receivable",
] as const;
const obj = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const integer = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const money = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) &&
  Number.isSafeInteger(Math.round(v * 100)) &&
  Math.abs(v * 100 - Math.round(v * 100)) < 0.000001;
const safeString = (v: unknown): v is string => typeof v === "string" &&
  v.length > 0 && v.length <= 200 && !!v.trim() &&
  !/[\u0000-\u001f\u007f]/u.test(v);

/**
 * Fail closed on malformed management RPC numbers. These are company
 * separately-authorized reports, NOT consolidated company financials.
 */
export function validateManagementReport(
  rawSummary: unknown,
  rawRisks: unknown,
): { summary: ManagementSummary; risks: ManagementTenantRisk[] } {
  if (!obj(rawSummary) || !obj(rawSummary.properties) ||
      !obj(rawSummary.contracts) ||
      !integer(rawSummary.properties.total) ||
      !integer(rawSummary.properties.rented) ||
      !integer(rawSummary.properties.vacant) ||
      rawSummary.properties.rented + rawSummary.properties.vacant >
        rawSummary.properties.total ||
      !integer(rawSummary.contracts.ending_30_days) ||
      !Array.isArray(rawSummary.financials) ||
      rawSummary.financials.length > 3 ||
      !Array.isArray(rawRisks) || rawRisks.length > 20000) {
    throw new Error("Yönetici kira raporu kaynağı eksik veya geçersiz.");
  }
  const seenFinancial = new Set<string>();
  const summaryFinancials: ManagementFinancial[] = [];
  for (const row of rawSummary.financials) {
    if (!obj(row) || !currencies.has(row.currency as string) ||
        seenFinancial.has(row.currency as string) ||
        fields.some((f) => !money(row[f])) ||
        (row.total_receivable as number) < 0 ||
        (row.overdue_receivable as number) < 0 ||
        (row.overdue_receivable as number) >
          (row.total_receivable as number) + 0.000001) {
      throw new Error("Yönetici raporunun para birimi veya finansal tutarı geçersiz.");
    }
    const currency = row.currency as string;
    seenFinancial.add(currency);
    summaryFinancials.push({
      currency,
      month_gross_accrual: row.month_gross_accrual as number,
      month_collections: row.month_collections as number,
      total_receivable: row.total_receivable as number,
      overdue_receivable: row.overdue_receivable as number,
    });
  }
  const seenRisk = new Set<string>();
  const risks: ManagementTenantRisk[] = [];
  for (const row of rawRisks) {
    if (!obj(row) || !safeString(row.tenant_id) ||
        !safeString(row.tenant_name) ||
        !currencies.has(row.currency as string) ||
        !money(row.overdue_receivable) ||
        (row.overdue_receivable as number) < 0 ||
        !integer(row.max_overdue_days)) {
      throw new Error("Kiracı risk raporu kimliği, para birimi veya tutarı geçersiz.");
    }
    const currency = row.currency as string;
    const key = row.tenant_id + "|" + currency;
    if (seenRisk.has(key)) {
      throw new Error("Kiracı risk raporunda mükerrer kiracı ve para birimi.");
    }
    seenRisk.add(key);
    risks.push({
      tenant_id: row.tenant_id as string,
      tenant_name: row.tenant_name as string,
      currency,
      overdue_receivable: row.overdue_receivable as number,
      max_overdue_days: row.max_overdue_days as number,
    });
  }
  // The per-tenant arrears cannot exceed the corresponding company/currency
  // arrears. A mismatch must not appear as a trustworthy executive report.
  const arrearsByCurrency = new Map<string, bigint>();
  for (const risk of risks) {
    const cents = BigInt(Math.round(risk.overdue_receivable * 100));
    arrearsByCurrency.set(
      risk.currency,
      (arrearsByCurrency.get(risk.currency) ?? BigInt(0)) + cents,
    );
  }
  for (const [currency, riskCents] of arrearsByCurrency) {
    const company = summaryFinancials.find((row) => row.currency === currency);
    if (!company || riskCents > BigInt(Math.round(company.overdue_receivable * 100))) {
      throw new Error("Kiracı riskleri şirket gecikmiş alacak toplamıyla uyuşmuyor.");
    }
  }

  return {
    summary: {
      properties: {
        total: rawSummary.properties.total,
        rented: rawSummary.properties.rented,
        vacant: rawSummary.properties.vacant,
      },
      contracts: {
        ending_30_days: rawSummary.contracts.ending_30_days,
      },
      financials: summaryFinancials,
    },
    risks,
  };
}
