import { isValidIsoDate, parseTryCents } from "./tcmb-fx.ts";

export type ChequeCurrency = "TRY" | "USD" | "EUR";

export type IssuedCheque = {
  id: string;
  companyId: string;
  projectId: string;
  reference: string;
  issueDate: string;
  dueDate: string;
  clearedDate: string | null;
  currency: ChequeCurrency;
  amount: string;
};

export type ChequeMaturityStatus =
  | "overdue"
  | "due_30"
  | "due_31_60"
  | "due_61_90"
  | "later"
  | "cleared_recorded";

export type ChequePortfolioRow = IssuedCheque & {
  amountCents: bigint;
  status: ChequeMaturityStatus;
  daysToDue: number;
};

export type ChequePortfolioCurrencySummary = {
  outstandingCents: bigint;
  overdueCents: bigint;
  due30Cents: bigint;
  due31to60Cents: bigint;
  due61to90Cents: bigint;
  laterCents: bigint;
  recordedClearedCents: bigint;
};

export type ChequePortfolioSummary = {
  companyId: string;
  asOf: string;
  rows: ChequePortfolioRow[];
  counts: {
    total: number;
    outstanding: number;
    overdue: number;
    recordedCleared: number;
  };
  totals: Record<ChequeCurrency, ChequePortfolioCurrencySummary>;
};

const zero = (): ChequePortfolioCurrencySummary => ({
  outstandingCents: BigInt(0),
  overdueCents: BigInt(0),
  due30Cents: BigInt(0),
  due31to60Cents: BigInt(0),
  due61to90Cents: BigInt(0),
  laterCents: BigInt(0),
  recordedClearedCents: BigInt(0),
});

const currencies: ChequeCurrency[] = ["TRY", "USD", "EUR"];

function dayDiff(day: string, base: string): number {
  return Math.round(
    (Date.parse(day + "T00:00:00Z") - Date.parse(base + "T00:00:00Z")) /
      86_400_000,
  );
}

/**
 * Read-only portfolio of ISSUED PROJECT CHEQUES, not received cheques or notes.
 * A cleared_date supplied by the existing ledger means "marked as cleared"
 * but is not independent proof of bank settlement. Never net bank statement
 * outflows against these obligations and never convert TRY to FX debt.
 */
export function summarizeIssuedCheques(
  companyId: string,
  cheques: IssuedCheque[],
  asOf: string,
): ChequePortfolioSummary {
  if (!companyId.trim() || !isValidIsoDate(asOf)) {
    throw new Error("Şirket veya rapor tarihi geçersiz.");
  }
  const totals: ChequePortfolioSummary["totals"] = {
    TRY: zero(),
    USD: zero(),
    EUR: zero(),
  };
  const seen = new Set<string>();
  const rows: ChequePortfolioRow[] = [];
  let outstanding = 0;
  let overdue = 0;
  let recordedCleared = 0;

  for (const cheque of cheques) {
    // Company scope is mandatory even when a caller accidentally supplies
    // a mixed array; no cross-company calculations or output are allowed.
    if (cheque.companyId !== companyId) continue;

    if (!cheque.id || !cheque.projectId || !cheque.reference.trim()) {
      throw new Error("Çek kimliği, proje veya referans eksik.");
    }
    if (seen.has(cheque.id)) throw new Error("Aynı çek birden çok kez listelenmiş.");
    seen.add(cheque.id);

    if (!isValidIsoDate(cheque.issueDate) || !isValidIsoDate(cheque.dueDate) ||
        cheque.dueDate < cheque.issueDate ||
        (cheque.clearedDate !== null &&
          (!isValidIsoDate(cheque.clearedDate) ||
            cheque.clearedDate < cheque.issueDate))) {
      throw new Error("Çek düzenleme, vade veya kapanış tarihi geçersiz.");
    }
    if (!currencies.includes(cheque.currency)) {
      throw new Error("Bilinmeyen çek para birimi.");
    }
    const amountCents = parseTryCents(cheque.amount);
    if (amountCents === null || amountCents <= BigInt(0)) {
      throw new Error("Çek tutarı pozitif ve kuruş hassasiyetinde olmalı.");
    }
    // A cheque created in the future is not a liability as-of the report day.
    if (cheque.issueDate > asOf) continue;

    const daysToDue = dayDiff(cheque.dueDate, asOf);
    const isRecordedCleared =
      cheque.clearedDate !== null && cheque.clearedDate <= asOf;

    let status: ChequeMaturityStatus;
    if (isRecordedCleared) status = "cleared_recorded";
    else if (daysToDue < 0) status = "overdue";
    else if (daysToDue <= 30) status = "due_30";
    else if (daysToDue <= 60) status = "due_31_60";
    else if (daysToDue <= 90) status = "due_61_90";
    else status = "later";

    const summary = totals[cheque.currency];
    if (isRecordedCleared) {
      summary.recordedClearedCents += amountCents;
      recordedCleared++;
    } else {
      summary.outstandingCents += amountCents;
      outstanding++;
      if (status === "overdue") {
        summary.overdueCents += amountCents;
        overdue++;
      } else if (status === "due_30") {
        summary.due30Cents += amountCents;
      } else if (status === "due_31_60") {
        summary.due31to60Cents += amountCents;
      } else if (status === "due_61_90") {
        summary.due61to90Cents += amountCents;
      } else {
        summary.laterCents += amountCents;
      }
    }

    rows.push({ ...cheque, amountCents, daysToDue, status });
  }

  rows.sort((a, b) =>
    Number(a.status === "cleared_recorded") -
      Number(b.status === "cleared_recorded") ||
    a.dueDate.localeCompare(b.dueDate) ||
    a.reference.localeCompare(b.reference) ||
    a.id.localeCompare(b.id),
  );

  return {
    companyId,
    asOf,
    rows,
    counts: { total: rows.length, outstanding, overdue, recordedCleared },
    totals,
  };
}

const csvEscape = (input: string): string => {
  // Spreadsheet formulas can execute if an attacker controls a reference.
  // Quote every field and prefix risky formula-like text with an apostrophe.
  const guarded = /^[\s\u0000-\u001f]*[=+\-@]/u.test(input)
    ? "'" + input
    : input;
  return '"' + guarded.replaceAll('"', '""') + '"';
};

/**
 * CSV contains only the already-authorized/current company's in-memory rows.
 * Always export nominal original currencies: no synthetic FX conversions.
 */
export function exportIssuedChequeCsv(
  report: ChequePortfolioSummary,
  projectNames: Readonly<Record<string, string>> = {},
): string {
  const header = [
    "Proje", "Çek Referansı", "Düzenleme Tarihi", "Vade",
    "Kayıtlı Kapanış Tarihi", "Para Birimi", "Tutar",
    "Durum", "Rapor Tarihi",
  ];
  const lines = [header.map(csvEscape).join(";")];
  for (const cheque of report.rows) {
    if (cheque.companyId !== report.companyId) {
      throw new Error("İhracatta başka şirkete ait çek bulundu.");
    }
    const amount = cheque.amountCents;
    const decimal = String(amount / BigInt(100)) + "." +
      String(amount % BigInt(100)).padStart(2, "0");
    const values = [
      projectNames[cheque.projectId] ?? cheque.projectId,
      cheque.reference,
      cheque.issueDate,
      cheque.dueDate,
      // A later closure must not appear as a completed closure in a historical CSV.
      // Keep the as-of export consistent with the outstanding/overdue totals.
      cheque.status === "cleared_recorded" ? (cheque.clearedDate ?? "") : "",
      cheque.currency,
      decimal,
      cheque.status,
      report.asOf,
    ];
    lines.push(values.map(csvEscape).join(";"));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
