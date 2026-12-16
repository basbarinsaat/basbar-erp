import { FINANCE_MAX_ROWS } from "./finance-pagination.ts";
import { isValidIsoDate, parseTryCents } from "./tcmb-fx.ts";

export type BankReconciliationScope = {
  companyId: string;
  accountCode: string;
  currency: string;
  start: string;
  end: string;
};

type MovementTotals = { count: number; inflow: bigint; outflow: bigint; net: bigint };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const accountCode = /^[0-9][0-9A-Z.-]{0,31}$/;
const decimalAmount = /^-?\d{1,16}(?:\.\d{1,2})?$/;
const zero = BigInt(0);

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validText(value: unknown, min: number, max: number): value is string {
  if (typeof value !== "string" || !value.trim()) return false;
  const length = Array.from(value).length;
  return length >= min && length <= max;
}

export function parseBankReconciliationAccounts(raw: unknown, companyId: string) {
  if (!uuid.test(companyId) || !Array.isArray(raw) || raw.length > FINANCE_MAX_ROWS) {
    throw new Error("Banka hesap planı doğrulanamadı.");
  }
  const codes = new Set<string>();
  return raw.map((row) => {
    if (!record(row) || row.company_id !== companyId || row.kind !== "asset" || row.cash_kind !== "bank" ||
      typeof row.code !== "string" || !accountCode.test(row.code) || codes.has(row.code) ||
      !validText(row.name, 1, 120) || typeof row.is_active !== "boolean") {
      throw new Error("Banka hesap planı doğrulanamadı.");
    }
    codes.add(row.code);
    return { code: row.code, name: row.name, is_active: row.is_active };
  });
}

export function isValidBankReconciliationScope(scope: BankReconciliationScope) {
  return uuid.test(scope.companyId) && accountCode.test(scope.accountCode) &&
    ["TRY", "USD", "EUR"].includes(scope.currency) &&
    isValidIsoDate(scope.start) && isValidIsoDate(scope.end) && scope.start <= scope.end;
}

function withinScope(row: Record<string, unknown>, date: unknown, scope: BankReconciliationScope) {
  return row.company_id === scope.companyId && row.currency === scope.currency &&
    typeof date === "string" && isValidIsoDate(date) && date >= scope.start && date <= scope.end;
}

function cents(value: unknown): bigint | null {
  return typeof value === "string" && decimalAmount.test(value) ? parseTryCents(value) : null;
}

function summarizeMovements(raw: unknown, read: (row: Record<string, unknown>) => {
  source: string;
  amount: bigint;
} | null): MovementTotals | null {
  if (!Array.isArray(raw) || raw.length > FINANCE_MAX_ROWS) {
    throw new Error("Dönem hareket listesi eksik veya geçersiz.");
  }
  let inflow = zero;
  let outflow = zero;
  const ids = new Set<string>();
  const sources = new Set<string>();
  for (const row of raw) {
    if (!record(row) || typeof row.id !== "string" || !uuid.test(row.id) || ids.has(row.id.toLowerCase())) {
      throw new Error("Dönem hareket kimliği geçersiz veya mükerrer.");
    }
    const movement = read(row);
    if (!movement || sources.has(movement.source)) {
      throw new Error("Dönem hareketi, kaynak numarası veya tutarı doğrulanamadı.");
    }
    ids.add(row.id.toLowerCase());
    sources.add(movement.source);
    if (movement.amount > zero) inflow += movement.amount;
    else outflow -= movement.amount;
  }
  return raw.length ? { count: raw.length, inflow, outflow, net: inflow - outflow } : null;
}

export function compareBankPeriodMovements(scope: BankReconciliationScope, archive: unknown, ledger: unknown) {
  if (!isValidBankReconciliationScope(scope)) throw new Error("Şirket, hesap, para birimi veya dönem geçersiz.");

  const archiveTotals = summarizeMovements(archive, (row) => {
    const amount = cents(row.signed_amount);
    if (!withinScope(row, row.transaction_date, scope) || row.bank_account_code !== scope.accountCode ||
      !validText(row.bank_transaction_id, 6, 120) || amount === null || amount === zero) return null;
    return { source: row.bank_transaction_id, amount };
  });
  const postedTotals = summarizeMovements(ledger, (row) => {
    const amount = cents(row.amount);
    const isDebit = row.debit_account === scope.accountCode;
    const isCredit = row.credit_account === scope.accountCode;
    if (!withinScope(row, row.entry_date, scope) || isDebit === isCredit ||
      typeof row.debit_account !== "string" || !accountCode.test(row.debit_account) ||
      typeof row.credit_account !== "string" || !accountCode.test(row.credit_account) ||
      !validText(row.source_reference, 1, 120) || amount === null || amount <= zero) return null;
    return { source: row.source_reference, amount: isDebit ? amount : -amount };
  });

  return {
    archive: archiveTotals,
    posted: postedTotals,
    difference: archiveTotals && postedTotals ? archiveTotals.net - postedTotals.net : null,
  };
}
