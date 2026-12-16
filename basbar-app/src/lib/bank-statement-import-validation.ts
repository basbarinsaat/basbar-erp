import { isValidIsoDate, parseTryCents } from "./tcmb-fx.ts";
import type { StatementRow } from "./bank-reconciliation.ts";

export type BankStatementImportAck = {
  import_id: string;
  inserted: number;
  reused: number;
  already_imported: boolean;
};

const moneyLimit = BigInt("999999999999999999");

export function validateBankStatementImportRows(
  rows: unknown,
  companyId: string,
  accountCode: string,
  currency: string,
  todayIstanbul: string,
): asserts rows is StatementRow[] {
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 1000 ||
      typeof companyId !== "string" || !companyId.trim() ||
      typeof accountCode !== "string" ||
      !/^[0-9][0-9A-Z.-]{0,31}$/.test(accountCode) ||
      !["TRY", "USD", "EUR"].includes(currency) ||
      !isValidIsoDate(todayIstanbul)) {
    throw new Error("Banka ekstresi şirket, hesap, para birimi veya satır sayısı geçersiz.");
  }
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== "object" ||
        row.companyId !== companyId ||
        row.bankAccountId !== accountCode ||
        row.currency !== currency ||
        typeof row.id !== "string" ||
        row.id.trim() !== row.id || row.id.length < 6 || row.id.length > 120 ||
        seen.has(row.id) ||
        typeof row.description !== "string" || row.description.length > 1000 ||
        !isValidIsoDate(row.date) || row.date < "2005-01-01" ||
        row.date > todayIstanbul ||
        typeof row.signedAmount !== "string") {
      throw new Error("Banka ekstresi işlem kimliği, tarihi veya şirket kapsamı tutarsız.");
    }
    seen.add(row.id);
    const cents = parseTryCents(row.signedAmount);
    if (cents === null || cents === BigInt(0) ||
        (cents < BigInt(0) ? -cents : cents) > moneyLimit) {
      throw new Error("Banka ekstresi işlem tutarı geçersiz.");
    }
  }
}

/**
 * A deterministic SQL rejection means the transaction did not commit.
 * Network failures, timeouts, missing responses and unknown PostgREST errors
 * remain ambiguous; the operator must check the archive before another import.
 */
export function bankImportRequiresReconciliation(
  error: { code?: string } | null | undefined,
  receivedData: boolean,
): boolean {
  if (error) {
    return !["42501", "22023", "23505"].includes(error.code ?? "");
  }
  return !receivedData;
}

/**
 * A JSONB RPC acknowledgement is untrusted until it matches the number of
 * submitted movements. This checks the record count but does NOT claim bank
 * authenticity, confirmed payment, or a new general-ledger posting.
 */
export function validateBankStatementImportAck(
  raw: unknown,
  submittedRows: number,
): BankStatementImportAck {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) ||
      !Number.isSafeInteger(submittedRows) ||
      submittedRows < 1 || submittedRows > 1000) {
    throw new Error("Banka ekstresi aktarım sonuç kaynağı geçersiz.");
  }
  const item = raw as Partial<BankStatementImportAck>;
  if (typeof item.import_id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.import_id) ||
      typeof item.already_imported !== "boolean" ||
      !Number.isSafeInteger(item.inserted) || !Number.isSafeInteger(item.reused) ||
      (item.inserted as number) < 0 || (item.reused as number) < 0 ||
      (item.inserted as number) + (item.reused as number) !== submittedRows ||
      (item.already_imported && (
        item.inserted !== 0 || item.reused !== submittedRows
      ))) {
    throw new Error("Banka ekstresi aktarım ve sunucu sayımları uyuşmuyor.");
  }
  return item as BankStatementImportAck;
}
