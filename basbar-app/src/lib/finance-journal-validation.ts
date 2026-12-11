import { isValidIsoDate } from "./tcmb-fx.ts";

export type JournalSourceEntry = {
  id: string;
  entry_date: string;
  debit_account: string;
  credit_account: string;
  amount: string;
  description: string;
  source_reference: string;
  reverses_entry_id: string | null;
  is_reversed: boolean;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const account = /^[0-9][0-9A-Z.-]{0,31}$/;
const amount = /^\d{1,16}(?:\.\d{1,2})?$/;

/**
 * The authenticated get_finance_journal RPC returns the newest 50 rows,
 * not all historical postings. Fail closed if even one entry is malformed;
 * never render a partially trusted register as complete financial data.
 */
export function validateFinanceJournalRows(raw: unknown, todayIstanbul: string): JournalSourceEntry[] {
  if (!Array.isArray(raw) || raw.length > 50 || !isValidIsoDate(todayIstanbul)) {
    throw new Error("Mali fiş kaynağı veya 50 kayıt sınırı geçersiz.");
  }
  const ids = new Set<string>();
  let previousDate = todayIstanbul;
  for (const row of raw) {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new Error("Mali fiş satırı bozuk.");
    }
    const entry = row as Partial<JournalSourceEntry>;
    if (typeof entry.id !== "string" || !uuid.test(entry.id) ||
        ids.has(entry.id) || typeof entry.entry_date !== "string" ||
        !isValidIsoDate(entry.entry_date) ||
        entry.entry_date > todayIstanbul ||
        entry.entry_date > previousDate ||
        typeof entry.debit_account !== "string" ||
        typeof entry.credit_account !== "string" ||
        !account.test(entry.debit_account) ||
        !account.test(entry.credit_account) ||
        entry.debit_account === entry.credit_account ||
        typeof entry.amount !== "string" || !amount.test(entry.amount) ||
        Number(entry.amount) <= 0 ||
        typeof entry.description !== "string" ||
        entry.description.trim().length < 1 ||
        entry.description.length > 500 ||
        typeof entry.source_reference !== "string" ||
        entry.source_reference.trim().length < 1 ||
        entry.source_reference.length > 120 ||
        (entry.reverses_entry_id != null &&
          (typeof entry.reverses_entry_id !== "string" ||
            !uuid.test(entry.reverses_entry_id))) ||
        typeof entry.is_reversed !== "boolean") {
      throw new Error("Mali fiş kaydında tarih, hesap, tutar veya kimlik tutarsız.");
    }
    ids.add(entry.id);
    previousDate = entry.entry_date;
  }
  return raw as JournalSourceEntry[];
}
