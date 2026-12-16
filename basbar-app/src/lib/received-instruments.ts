import { isValidIsoDate, parseTryCents } from "./tcmb-fx.ts";

export type ReceivedInstrumentKind = "received_cheque" | "received_note";
export type ReceivedInstrumentCurrency = "TRY" | "USD" | "EUR";
export type ReceivedInstrument = {
  id: string;
  companyId: string;
  kind: ReceivedInstrumentKind;
  reference: string;
  counterparty: string;
  issueDate: string;
  dueDate: string;
  currency: ReceivedInstrumentCurrency;
  amount: string;
};

export type ReceivableMaturityBucket =
  | "overdue" | "due_0_30" | "due_31_60" | "due_61_90" | "later";

export type ReceivedInstrumentRow = ReceivedInstrument & {
  amountCents: bigint;
  bucket: ReceivableMaturityBucket;
  daysToDue: number;
};

export type ReceivableInstrumentTotals = {
  totalCents: bigint;
  chequeCents: bigint;
  noteCents: bigint;
  overdueCents: bigint;
  due7Cents: bigint;
  due30Cents: bigint;
  due31to60Cents: bigint;
  due61to90Cents: bigint;
  laterCents: bigint;
};

export type ReceivedInstrumentReport = {
  companyId: string;
  asOf: string;
  rows: ReceivedInstrumentRow[];
  totals: Record<ReceivedInstrumentCurrency, ReceivableInstrumentTotals>;
  instrumentCount: number;
  overdueCount: number;
  dueNext7Count: number;
};

const currencies = ["TRY", "USD", "EUR"] as const;
const kinds = ["received_cheque", "received_note"] as const;
const empty = (): ReceivableInstrumentTotals => ({
  totalCents: BigInt(0), chequeCents: BigInt(0), noteCents: BigInt(0),
  overdueCents: BigInt(0), due7Cents: BigInt(0), due30Cents: BigInt(0),
  due31to60Cents: BigInt(0), due61to90Cents: BigInt(0),
  laterCents: BigInt(0),
});
const diff = (day: string, base: string) =>
  Math.round((Date.parse(day + "T00:00:00Z") -
    Date.parse(base + "T00:00:00Z")) / 86_400_000);
const csvValue = (s: string) => {
  const text = /^[\s\u0000-\u001f]*[=+\-@]/u.test(s) ? "'" + s : s;
  return '"' + text.replaceAll('"', '""') + '"';
};

/**
 * Unverified RECEIVED cheque/note portfolio. No collection event, bank
 * settlement, journal posting, GL receivable or debtor confirmation exists.
 * Rows are independent of issued project cheques and are never netted off.
 */
export function summarizeReceivedInstruments(
  companyId: string,
  entries: ReceivedInstrument[],
  asOf: string,
  maxRecords = 500,
): ReceivedInstrumentReport {
  if (!companyId.trim() || !isValidIsoDate(asOf)) {
    throw new Error("Şirket veya rapor tarihi geçersiz.");
  }
  const totals = {
    TRY: empty(), USD: empty(), EUR: empty(),
  };
  // A limit is enforced per selected company, never on another tenant's
  // unrelated entries that a caller may include in a combined batch.
  if (!Number.isSafeInteger(maxRecords) || maxRecords < 1 ||
      maxRecords > 20000) {
    throw new Error("Alınan çek/senet raporu kapasitesi geçersiz.");
  }
  if (entries.filter((entry) => entry.companyId === companyId).length > maxRecords) {
    throw new Error("Alınan çek/senet kayıt sayısı güvenli sınırı aşıyor.");
  }
  const seen = new Set<string>();
  const seenReferences = new Set<string>();
  const rows: ReceivedInstrumentRow[] = [];
  let overdueCount = 0;
  let dueNext7Count = 0;

  for (const item of entries) {
    if (item.companyId !== companyId) continue;
    if (!item.id?.trim() || !item.reference?.trim() ||
        !item.counterparty?.trim() ||
        !kinds.includes(item.kind) || !currencies.includes(item.currency) ||
        !isValidIsoDate(item.issueDate) || !isValidIsoDate(item.dueDate) ||
        item.dueDate < item.issueDate) {
      throw new Error("Alınan çek/senet kimliği, türü, tarihi veya tarafı geçersiz.");
    }
    if (seen.has(item.id)) throw new Error("Mükerrer alınan çek/senet kimliği.");
    const refKey = item.kind + ":" + item.reference.toLocaleLowerCase("tr-TR");
    if (seenReferences.has(refKey)) {
      throw new Error("Alınan çek/senet referansı aynı türde tekrarlanıyor.");
    }
    seen.add(item.id);
    seenReferences.add(refKey);
    const cents = parseTryCents(item.amount);
    if (cents === null || cents <= BigInt(0)) {
      throw new Error("Çek/senet tutarı pozitif ve iki ondalıklı olmalı.");
    }
    if (item.issueDate > asOf) continue;

    const daysToDue = diff(item.dueDate, asOf);
    const bucket: ReceivableMaturityBucket = daysToDue < 0 ? "overdue" :
      daysToDue <= 30 ? "due_0_30" :
      daysToDue <= 60 ? "due_31_60" :
      daysToDue <= 90 ? "due_61_90" : "later";
    const total = totals[item.currency];
    total.totalCents += cents;
    if (item.kind === "received_cheque") total.chequeCents += cents;
    else total.noteCents += cents;
    if (daysToDue >= 0 && daysToDue <= 7) {
      total.due7Cents += cents;
      dueNext7Count++;
    }
    if (bucket === "overdue") {
      total.overdueCents += cents;
      overdueCount++;
    } else if (bucket === "due_0_30") total.due30Cents += cents;
    else if (bucket === "due_31_60") total.due31to60Cents += cents;
    else if (bucket === "due_61_90") total.due61to90Cents += cents;
    else total.laterCents += cents;
    rows.push({ ...item, amountCents: cents, bucket, daysToDue });
  }
  rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate) ||
    a.reference.localeCompare(b.reference) || a.id.localeCompare(b.id));
  return {
    companyId, asOf, rows, totals,
    instrumentCount: rows.length, overdueCount, dueNext7Count,
  };
}

export function exportReceivedInstrumentsCsv(
  report: ReceivedInstrumentReport,
): string {
  if (!report.companyId?.trim() || !isValidIsoDate(report.asOf) ||
      report.rows.length !== report.instrumentCount) {
    throw new Error("Alınan çek/senet raporu geçersiz.");
  }
  // Recreate the report from source fields; callers must not be able to
  // mutate a row's maturity bucket or nominal cents after calculation.
  const recomputed = summarizeReceivedInstruments(
    report.companyId, report.rows, report.asOf,
  );
  if (recomputed.rows.length !== report.rows.length ||
      recomputed.overdueCount !== report.overdueCount ||
      recomputed.dueNext7Count !== report.dueNext7Count) {
    throw new Error("Alınan çek/senet CSV raporunun sayımları tutarsız.");
  }
  for (let index = 0; index < recomputed.rows.length; index++) {
    const expected = recomputed.rows[index];
    const actual = report.rows[index];
    if (expected.id !== actual.id ||
        expected.bucket !== actual.bucket ||
        expected.daysToDue !== actual.daysToDue ||
        expected.amountCents !== actual.amountCents) {
      throw new Error("Alınan çek/senet CSV vade bilgisi değiştirilmiş.");
    }
  }
  for (const currency of currencies) {
    const expected = recomputed.totals[currency];
    const actual = report.totals[currency];
    if (!actual || Object.keys(expected).some(
      (field) => expected[field as keyof ReceivableInstrumentTotals] !==
        actual[field as keyof ReceivableInstrumentTotals]
    )) {
      throw new Error("Alınan çek/senet CSV ara toplamları tutarsız.");
    }
  }
  const headers = [
    "Tür", "Referans", "Borçlu / Düzenleyen",
    "Düzenleme", "Vade", "Para Birimi", "Tutar",
    "Vade Durumu", "Rapor Tarihi", "Tahsilat Teyidi",
  ];
  const lines = [headers.map(csvValue).join(";")];
  const sums = { TRY: BigInt(0), USD: BigInt(0), EUR: BigInt(0) };
  for (const item of report.rows) {
    if (item.companyId !== report.companyId ||
        !currencies.includes(item.currency) || !kinds.includes(item.kind) ||
        !isValidIsoDate(item.issueDate) || !isValidIsoDate(item.dueDate) ||
        item.issueDate > report.asOf ||
        item.dueDate < item.issueDate || item.amountCents <= BigInt(0)) {
      throw new Error("CSV içinde geçersiz veya yabancı şirkete ait senet/çek.");
    }
    sums[item.currency] += item.amountCents;
    const value = String(item.amountCents / BigInt(100)) + "." +
      String(item.amountCents % BigInt(100)).padStart(2, "0");
    lines.push([
      item.kind, item.reference, item.counterparty, item.issueDate, item.dueDate,
      item.currency, value, item.bucket, report.asOf, "DOĞRULANMADI",
    ].map(csvValue).join(";"));
  }
  for (const currency of currencies) {
    if (sums[currency] !== report.totals[currency].totalCents) {
      throw new Error("CSV ve vade raporu tutarları uyuşmuyor.");
    }
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

/**
 * Manual contact planning list only. Neither a reminder nor a collection
 * instruction is sent. An overdue or <=7-day receivable is an unverified
 * nominal document, not bank cash or a confirmed customer balance.
 */
export function exportReceivedInstrumentFollowupCsv(
  report: ReceivedInstrumentReport,
): string {
  // Revalidate the entire original report before selecting a subset.
  // A corrupted summary must never become a plausible collection queue.
  exportReceivedInstrumentsCsv(report);
  const headers = [
    "Öncelik", "Tür", "Belge Referansı", "Borçlu / Düzenleyen",
    "Vade", "Vade Gün Farkı", "Para Birimi", "Nominal Tutar",
    "Rapor Tarihi", "Tahsilat Teyidi", "Takip İşlemi",
  ];
  const lines = [headers.map(csvValue).join(";")];
  for (const row of report.rows.filter((item) => item.daysToDue <= 7)) {
    const priority = row.daysToDue < 0 ? "VADESİ GEÇMİŞ" : "7 GÜN İÇİNDE";
    const value = String(row.amountCents / BigInt(100)) + "." +
      String(row.amountCents % BigInt(100)).padStart(2, "0");
    lines.push([
      priority, row.kind, row.reference, row.counterparty,
      row.dueDate, String(row.daysToDue), row.currency, value,
      report.asOf, "DOĞRULANMADI", "HENÜZ PLANLANMADI",
    ].map(csvValue).join(";"));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
