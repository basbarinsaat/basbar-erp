import { isValidIsoDate } from "./tcmb-fx.ts";

export type IncomeReportRow = {
  code: string;
  name: string;
  kind: "revenue" | "expense";
  amount: string;
};
export type IncomeReportSnapshot = {
  entry_count: number;
  revenue: string;
  expense: string;
  result: string | null;
  unclassified: string[];
  rows: IncomeReportRow[];
};
const maxCents = BigInt("999999999999999");
function cents(value: string): bigint {
  if (typeof value !== "string") {
    throw new Error("Dönem gelir/gider tutarı geçersiz.");
  }
  const parts = /^(-?)(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(value);
  if (!parts) throw new Error("Dönem gelir/gider tutarında kuruş hassasiyeti bozuk.");
  const magnitude = BigInt(parts[2]) * BigInt(100) +
    BigInt((parts[3] ?? "").padEnd(2, "0"));
  if (magnitude > maxCents) throw new Error("Dönem gelir/gider tutarı çok büyük.");
  return parts[1] ? -magnitude : magnitude;
}

/**
 * Validate a read-only, company-scoped finance journal RPC result. This
 * report is NOT a statutory income statement or tax return.
 */
export function validateIncomeReport(
  report: IncomeReportSnapshot,
  currency: string,
  start: string,
  end: string,
): IncomeReportSnapshot {
  if (!["TRY", "USD", "EUR"].includes(currency) ||
      !isValidIsoDate(start) || !isValidIsoDate(end) || start > end ||
      !report || !Number.isSafeInteger(report.entry_count) ||
      report.entry_count < 0 || !Array.isArray(report.rows) ||
      !Array.isArray(report.unclassified) ||
      report.rows.length > 10000 || report.unclassified.length > 10000) {
    throw new Error("Dönem gelir/gider raporunun kapsamı geçersiz.");
  }
  let revenue = BigInt(0);
  let expense = BigInt(0);
  const seenCodes = new Set<string>();
  for (const row of report.rows) {
    if (!row || typeof row.code !== "string" || !row.code.trim() ||
        row.code.length > 128 || seenCodes.has(row.code) ||
        typeof row.name !== "string" || !row.name.trim() ||
        !["revenue", "expense"].includes(row.kind)) {
      throw new Error("Gelir/gider hesap satırı mükerrer veya geçersiz.");
    }
    seenCodes.add(row.code);
    const value = cents(row.amount);
    if (row.kind === "revenue") revenue += value;
    else expense += value;
  }
  const unclassifiedCodes = new Set<string>();
  for (const code of report.unclassified) {
    if (typeof code !== "string" || !code.trim() ||
        code.length > 128 || seenCodes.has(code) ||
        unclassifiedCodes.has(code)) {
      throw new Error("Sınıflandırılmamış hesap kaydı geçersiz/mükerrer.");
    }
    unclassifiedCodes.add(code);
  }
  if (revenue !== cents(report.revenue) ||
      expense !== cents(report.expense)) {
    throw new Error("Gelir/gider hesap satırları ve toplamlar uyuşmuyor.");
  }
  if (report.entry_count === 0) {
    if (report.rows.length || report.unclassified.length ||
        report.result !== null || revenue !== BigInt(0) ||
        expense !== BigInt(0)) {
      throw new Error("Kayıtsız dönemde gelir/gider raporunda veri var.");
    }
  } else if (report.unclassified.length) {
    if (report.result !== null) {
      throw new Error("Sınıflandırılmamış hesap varken dönem sonucu kesinleştirilemez.");
    }
  } else if (report.result === null ||
      cents(report.result) !== revenue - expense) {
    throw new Error("Dönem sonucu gelir eksi gider ile uyuşmuyor.");
  }
  return report;
}

const csvCell = (value: string) => {
  const safe = /^[\s\u0000-\u001f]*[=+\-@]/u.test(value)
    ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
};

/** Read-only, formula-safe journal classification export. */
export function exportIncomeReportCsv(
  report: IncomeReportSnapshot,
  currency: string,
  start: string,
  end: string,
): string {
  validateIncomeReport(report, currency, start, end);
  const lines = [[
    "Dönem Başlangıcı", "Dönem Bitişi", "Para Birimi",
    "Hesap Kodu", "Hesap Adı", "Sınıf",
    "Tutar", "Sınıflandırma / Hesaplama Durumu",
  ].map(csvCell).join(";")];
  for (const row of report.rows) {
    lines.push([
      start, end, currency, row.code, row.name,
      row.kind === "revenue" ? "GELİR" : "GİDER",
      row.amount, "SINIFLANDIRILDI",
    ].map(csvCell).join(";"));
  }
  for (const code of report.unclassified) {
    lines.push([
      start, end, currency, code, "HESAP PLANI TANIMI EKSİK",
      "SINIFLANDIRILMAMIŞ", "", "DÖNEM SONUCU HESAPLANAMAZ",
    ].map(csvCell).join(";"));
  }
  for (const [label, value] of [
    ["SINIFLANDIRILMIŞ GELİR", report.revenue],
    ["SINIFLANDIRILMIŞ GİDER", report.expense],
    ["DÖNEM SONUCU", report.result ?? "BELİRLENEMEDİ"],
  ]) {
    lines.push([
      start, end, currency, "", "", label, value,
      report.result === null ? "KESİN SONUÇ YOK" : "MALİ FİŞLERDEN",
    ].map(csvCell).join(";"));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
