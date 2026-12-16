import { hasFinanceJournalFields } from "./finance-journal-validation.ts";
import { FINANCE_MAX_ROWS } from "./finance-pagination.ts";
import { isValidIsoDate } from "./tcmb-fx.ts";

export type JournalExportScope = {
  companyId: string;
  currency: string;
  start: string;
  end: string;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidJournalExportScope(scope: JournalExportScope, today: string) {
  return uuid.test(scope.companyId) && ["TRY", "USD", "EUR"].includes(scope.currency) &&
    isValidIsoDate(scope.start) && isValidIsoDate(scope.end) && isValidIsoDate(today) &&
    scope.start <= scope.end && scope.end <= today;
}

function csvCell(value: string) {
  const safe = /^[\s\u0000-\u001f]*[=+\-@]/u.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function financeJournalCsv(raw: unknown, scope: JournalExportScope, today: string): string {
  if (!isValidJournalExportScope(scope, today) || !Array.isArray(raw) || raw.length > FINANCE_MAX_ROWS) {
    throw new Error("Mali fiş dışa aktarımının dönemi veya satır sınırı geçersiz.");
  }

  const lines = [["Şirket Kimliği", "Para Birimi", "Dönem Başlangıcı", "Dönem Bitişi",
    "Fiş Tarihi", "Fiş Kimliği", "Borç Hesabı", "Alacak Hesabı", "Tutar", "Kaynak Belge",
    "Açıklama", "Terslenen Fiş Kimliği"]];
  const ids = new Set<string>();
  const sources = new Set<string>();
  let previousDate = scope.start;
  for (const row of raw) {
    if (!hasFinanceJournalFields(row) || !("company_id" in row) || !("currency" in row) ||
        row.company_id !== scope.companyId || row.currency !== scope.currency ||
        row.entry_date < previousDate || row.entry_date > scope.end ||
        ids.has(row.id.toLowerCase()) || sources.has(row.source_reference) ||
        row.reverses_entry_id?.toLowerCase() === row.id.toLowerCase()) {
      throw new Error("Mali fiş kapsamı, kaynak numarası veya tutarı doğrulanamadı.");
    }
    ids.add(row.id.toLowerCase());
    sources.add(row.source_reference);
    previousDate = row.entry_date;
    lines.push([scope.companyId, scope.currency, scope.start, scope.end, row.entry_date, row.id,
      row.debit_account, row.credit_account, row.amount, row.source_reference, row.description,
      row.reverses_entry_id ?? ""]);
  }
  return "\uFEFF" + lines.map(line => line.map(csvCell).join(";")).join("\r\n") + "\r\n";
}
