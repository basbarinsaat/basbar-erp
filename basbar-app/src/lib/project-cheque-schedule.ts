import { summarizeProjectCosts, type ProjectCostPayment } from "./project-costs.ts";
import { isValidIsoDate, parseTryCents } from "./tcmb-fx.ts";

export type ProjectChequeScheduleBucket =
  | "overdue" | "due_0_7" | "due_8_30" | "due_31_60"
  | "due_61_90" | "due_after_90";

export type ProjectChequeScheduleRow = {
  id: string;
  reference: string;
  issueDate: string;
  dueDate: string;
  amountCents: bigint;
  bucket: ProjectChequeScheduleBucket;
  documentId: string | null;
};

export type ProjectChequeSchedule = {
  asOf: string;
  rows: ProjectChequeScheduleRow[];
  totalCents: bigint;
  bucketTotals: Record<ProjectChequeScheduleBucket, bigint>;
};

const buckets: ProjectChequeScheduleBucket[] = [
  "overdue", "due_0_7", "due_8_30", "due_31_60",
  "due_61_90", "due_after_90",
];

const dayDiff = (date: string, asOf: string) =>
  Math.round((Date.parse(date + "T00:00:00Z") -
    Date.parse(asOf + "T00:00:00Z")) / 86_400_000);

const csvCell = (text: string) => {
  // Quote and neutralize spreadsheet formula injection, even after whitespace.
  const safe = /^[\s\u0000-\u001f]*[=+\-@]/u.test(text)
    ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
};

/**
 * Pure TRY-only liquidity schedule from LOCAL drafts; never confirms bank
 * settlement, books an expense or sends anything to the server.
 * Only cheques already issued and not recorded closed as-of the report day
 * are included. The record's closure flag is not proof of bank settlement.
 */
export function buildProjectChequeSchedule(
  payments: ProjectCostPayment[],
  asOf: string,
): ProjectChequeSchedule {
  if (!isValidIsoDate(asOf)) throw new Error("Rapor tarihi geçersiz.");
  // Reuse the ledger's validation to reject malformed or duplicate payment
  // records before reporting. No cost document is needed to list cash dates.
  const validated = summarizeProjectCosts([], payments, asOf);
  const bucketTotals = Object.fromEntries(
    buckets.map((bucket) => [bucket, BigInt(0)]),
  ) as Record<ProjectChequeScheduleBucket, bigint>;
  const rows: ProjectChequeScheduleRow[] = [];
  let totalCents = BigInt(0);

  for (const payment of payments) {
    if (payment.kind !== "cheque" || payment.date > asOf ||
        (payment.clearedDate && payment.clearedDate <= asOf)) continue;
    // Already validated above; this guard avoids inventing a numeric zero.
    const amountCents = parseTryCents(payment.amount);
    if (!payment.dueDate || amountCents === null || amountCents <= BigInt(0)) {
      throw new Error("Çek vadesi veya tutarı eksik.");
    }
    const days = dayDiff(payment.dueDate, asOf);
    const bucket: ProjectChequeScheduleBucket = days < 0 ? "overdue"
      : days <= 7 ? "due_0_7"
      : days <= 30 ? "due_8_30"
      : days <= 60 ? "due_31_60"
      : days <= 90 ? "due_61_90" : "due_after_90";
    bucketTotals[bucket] += amountCents;
    totalCents += amountCents;
    rows.push({
      id: payment.id,
      reference: payment.reference,
      issueDate: payment.date,
      dueDate: payment.dueDate,
      documentId: payment.documentId,
      amountCents,
      bucket,
    });
  }
  rows.sort((a, b) =>
    a.dueDate.localeCompare(b.dueDate) ||
    a.reference.localeCompare(b.reference) || a.id.localeCompare(b.id));

  // The same source data must reconcile with the project's obligation total.
  if (totalCents !== validated.unpaidChequeCents ||
      bucketTotals.overdue !== validated.chequeOverdueCents ||
      bucketTotals.due_0_7 !== validated.chequeDue0to7Cents ||
      bucketTotals.due_8_30 !== validated.chequeDue8to30Cents ||
      bucketTotals.due_31_60 !== validated.chequeDue31to60Cents ||
      bucketTotals.due_61_90 !== validated.chequeDue61to90Cents ||
      bucketTotals.due_after_90 !== validated.chequeDueAfter90Cents) {
    throw new Error("Çek takvimi ile proje yükümlülükleri uyuşmuyor.");
  }
  return { asOf, rows, totalCents, bucketTotals };
}

/** In-memory UTF-8 CSV, always showing original TRY amounts with two decimals. */
export function exportProjectChequeScheduleCsv(
  report: ProjectChequeSchedule,
): string {
  const headers = [
    "Çek Referansı", "Düzenleme Tarihi", "Vade",
    "Bağlı Belge Kimliği", "Tutar TL", "Vade Dilimi",
    "Rapor Tarihi", "Banka Teyidi",
  ];
  const lines = [headers.map(csvCell).join(";")];
  for (const row of report.rows) {
    const cents = row.amountCents;
    if (cents <= BigInt(0) || !isValidIsoDate(row.dueDate) ||
        !isValidIsoDate(row.issueDate) || !isValidIsoDate(report.asOf) ||
        !buckets.includes(row.bucket)) {
      throw new Error("CSV için çek verisi geçersiz.");
    }
    const amount = String(cents / BigInt(100)) + "." +
      String(cents % BigInt(100)).padStart(2, "0");
    lines.push([
      row.reference, row.issueDate, row.dueDate, row.documentId ?? "",
      amount, row.bucket, report.asOf, "DOĞRULANMADI",
    ].map(csvCell).join(";"));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
