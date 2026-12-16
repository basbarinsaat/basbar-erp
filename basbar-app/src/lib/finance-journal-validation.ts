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

type JournalEntryFields = Omit<JournalSourceEntry, "is_reversed">;

export function hasFinanceJournalFields(value: unknown): value is JournalEntryFields {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entry = value as Partial<JournalEntryFields>;
  return typeof entry.id === "string" && uuid.test(entry.id) &&
    typeof entry.entry_date === "string" && isValidIsoDate(entry.entry_date) &&
    typeof entry.debit_account === "string" && account.test(entry.debit_account) &&
    typeof entry.credit_account === "string" && account.test(entry.credit_account) &&
    entry.debit_account !== entry.credit_account &&
    typeof entry.amount === "string" && amount.test(entry.amount) && /[1-9]/.test(entry.amount) &&
    typeof entry.description === "string" && !!entry.description.trim() &&
    Array.from(entry.description).length <= 500 &&
    typeof entry.source_reference === "string" && !!entry.source_reference.trim() &&
    Array.from(entry.source_reference).length <= 120 &&
    (entry.reverses_entry_id == null ||
      (typeof entry.reverses_entry_id === "string" && uuid.test(entry.reverses_entry_id)));
}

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
    if (!hasFinanceJournalFields(row) ||
        ids.has(row.id.toLowerCase()) ||
        row.entry_date > previousDate || !("is_reversed" in row) ||
        typeof row.is_reversed !== "boolean" ||
        row.reverses_entry_id?.toLowerCase() === row.id.toLowerCase()) {
      throw new Error("Mali fiş kaydında tarih, hesap, tutar veya kimlik tutarsız.");
    }
    ids.add(row.id.toLowerCase());
    previousDate = row.entry_date;
  }
  return raw as JournalSourceEntry[];
}
