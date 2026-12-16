function isValidIsoDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date + "T00:00:00.000Z");
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === date;
}

export type FinanceCashAccount = {
  code: string;
  name: string;
  kind: "bank" | "cash";
  is_active: boolean;
  balance: string;
};
export type FinanceCashMovement = {
  id: string;
  code: string;
  date: string;
  source_reference: string;
  description: string;
  amount: string;
};
export type FinanceCashReport = {
  accounts: FinanceCashAccount[];
  movements: FinanceCashMovement[];
};

function decimal(value: unknown): bigint {
  if (typeof value !== "string") {
    throw new Error("Banka/kasa hareketi geçerli tutar metni olmalı.");
  }
  const parts = /^(-?)(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(value);
  if (!parts) throw new Error("Banka/kasa tutarı iki ondalık haneli olmalı.");
  const cents = BigInt(parts[2]) * BigInt(100) +
    BigInt((parts[3] ?? "").padEnd(2, "0"));
  if (cents > BigInt("999999999999999999")) {
    throw new Error("Banka/kasa tutarı sınırı aşıyor.");
  }
  return parts[1] === "-" ? -cents : cents;
}
const text = (value: unknown, max=200): value is string =>
  typeof value === "string" && value.trim().length > 0 &&
  value.length <= max && !/[\u0000-\u001f\u007f]/u.test(value);

/**
 * Check the company-authorized get_finance_cash_accounts RPC response.
 * Account balances are all posted journal entries, whereas recent
 * movements are a limited excerpt and must never be summed to a balance.
 * A bank accounting account is NOT an externally verified bank balance.
 */
export function validateFinanceCashReport(raw: unknown): FinanceCashReport {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Banka/kasa raporu kaynağı geçersiz.");
  }
  const report = raw as Partial<FinanceCashReport>;
  if (!Array.isArray(report.accounts) ||
      !Array.isArray(report.movements) ||
      report.accounts.length > 20000 || report.movements.length > 50) {
    throw new Error("Banka/kasa hesapları veya hareket listesi geçersiz.");
  }
  const accounts = new Set<string>();
  for (const row of report.accounts) {
    if (!row || !text(row.code,64) || !text(row.name) ||
        !["bank","cash"].includes(row.kind) ||
        typeof row.is_active !== "boolean" ||
        accounts.has(row.code)) {
      throw new Error("Banka/kasa hesap kimliği veya türü geçersiz.");
    }
    accounts.add(row.code);
    decimal(row.balance);
  }
  const movements = new Set<string>();
  for (const row of report.movements) {
    if (!row || !text(row.id,128) || !text(row.code,64) ||
        !accounts.has(row.code) ||
        !isValidIsoDate(row.date) || !text(row.source_reference,160) ||
        !text(row.description,500) ||
        movements.has(row.id + "|" + row.code)) {
      throw new Error("Banka/kasa hareketi hesabı veya tarihi geçersiz.");
    }
    movements.add(row.id + "|" + row.code);
    decimal(row.amount);
  }
  return report as FinanceCashReport;
}
