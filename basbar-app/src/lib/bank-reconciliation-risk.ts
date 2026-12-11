import { isValidIsoDate, parseTryCents } from "./tcmb-fx.ts";

export type RiskCurrency = "TRY" | "USD" | "EUR";

export type BankRiskCheque = {
  id: string;
  companyId: string;
  projectId: string;
  reference: string;
  issueDate: string;
  dueDate: string;
  clearedDate: string | null;
  currency: RiskCurrency;
  amount: string;
};

export type BankRiskRow = {
  id: string;
  companyId: string;
  bankAccountCode: string;
  transactionDate: string;
  currency: RiskCurrency;
  signedAmount: string;
  sourceStatus: "unverified";
};

export type BankRiskMatch = {
  id: string;
  companyId: string;
  chequePaymentId: string;
  bankStatementRowId: string;
  status: "pending" | "reviewed_unverified" | "rejected";
  proposedDate: string;
  reviewedDate?: string | null;
};

export type ReconciliationCurrencyTotals = {
  outstandingCents: bigint;
  overdueCents: bigint;
  due30Cents: bigint;
  due31to60Cents: bigint;
  due61to90Cents: bigint;
  dueAfter90Cents: bigint;
  awaitingReviewCents: bigint;
  reviewedButUnverifiedCents: bigint;
  unmatchedBankOutflowCents: bigint;
};

export type ReconciliationRiskReport = {
  companyId: string;
  asOf: string;
  chequeCount: number;
  clearedCount: number;
  overdueCount: number;
  pendingReviewCount: number;
  reviewedUnverifiedCount: number;
  unmatchedBankOutflowCount: number;
  totals: Record<RiskCurrency, ReconciliationCurrencyTotals>;
  chequeRows: Array<{
    id: string;
    reference: string;
    dueDate: string;
    currency: RiskCurrency;
    amountCents: bigint;
    overdueDays: number;
    status: "overdue" | "due_30" | "due_31_60" | "due_61_90" | "later";
    reviewStatus: "none" | "pending" | "reviewed_unverified";
    bankSourceStatus: "unverified" | "not_linked";
  }>;
  warnings: string[];
};

/**
 * Date-only periods use Istanbul time. Supabase timestamptz is normally
 * serialized in UTC; near midnight UTC its calendar date differs from TR.
 */
export function bankAuditIstanbulDate(timestamp: string): string {
  const value = new Date(timestamp);
  if (!Number.isFinite(value.getTime())) {
    throw new Error("Geçersiz denetim zaman damgası.");
  }
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
}

const zeroTotals = (): ReconciliationCurrencyTotals => ({
  outstandingCents: BigInt(0),
  overdueCents: BigInt(0),
  due30Cents: BigInt(0),
  due31to60Cents: BigInt(0),
  due61to90Cents: BigInt(0),
  dueAfter90Cents: BigInt(0),
  awaitingReviewCents: BigInt(0),
  reviewedButUnverifiedCents: BigInt(0),
  unmatchedBankOutflowCents: BigInt(0),
});

function cents(value: string): bigint {
  const amount = parseTryCents(value);
  if (amount === null || amount === BigInt(0)) {
    throw new Error("Banka veya çek tutarı geçersiz.");
  }
  return amount;
}

function validDate(value: string, label: string) {
  if (!isValidIsoDate(value)) throw new Error(label + " tarihi geçersiz.");
}

function dayDifference(later: string, earlier: string): number {
  return Math.round(
    (Date.parse(later + "T00:00:00Z") -
      Date.parse(earlier + "T00:00:00Z")) / 86_400_000,
  );
}

function assertCurrency(currency: string) {
  if (currency !== "TRY" && currency !== "USD" && currency !== "EUR") {
    throw new Error("Tanımsız para birimi: " + currency);
  }
}

/**
 * A read-only OPERATIONAL RISK report, not a bank balance or a GL report.
 * - All bank source rows are UNVERIFIED.
 * - Neither a pending nor a two-person reviewed match clears a cheque.
 * - Bank outflows and cheque obligations are INDEPENDENT indicators and must
 *   NEVER be added to project cost or each other.
 * - Totals are kept separate for TRY, USD and EUR.
 */
export function summarizeReconciliationRisk(
  companyId: string,
  cheques: BankRiskCheque[],
  bankRows: BankRiskRow[],
  reviews: BankRiskMatch[],
  asOf: string,
): ReconciliationRiskReport {
  if (!companyId || !companyId.trim()) throw new Error("Şirket kimliği gerekli.");
  validDate(asOf, "Rapor");

  const totals: ReconciliationRiskReport["totals"] = {
    TRY: zeroTotals(),
    USD: zeroTotals(),
    EUR: zeroTotals(),
  };
  const warnings: string[] = [];
  const activeCheques = new Map<string, BankRiskCheque & { cents: bigint }>();
  const activeRows = new Map<string, BankRiskRow & { cents: bigint }>();
  const activeReviews = new Map<string, BankRiskMatch>();
  const bankReviewIds = new Set<string>();
  const seenChequeIds = new Set<string>();
  const seenBankRows = new Set<string>();
  const seenReviewIds = new Set<string>();
  let clearedCount = 0;

  for (const cheque of cheques) {
    if (cheque.companyId !== companyId) continue;
    if (!cheque.id || !cheque.projectId || !cheque.reference) {
      throw new Error("Çek kayıt kimliği veya kaynağı eksik.");
    }
    if (seenChequeIds.has(cheque.id)) throw new Error("Mükerrer çek kimliği.");
    seenChequeIds.add(cheque.id);
    validDate(cheque.issueDate, "Çek düzenleme");
    validDate(cheque.dueDate, "Çek vade");
    if (cheque.dueDate < cheque.issueDate) throw new Error("Çek vadesi düzenlemeden önce.");
    if (cheque.clearedDate) {
      validDate(cheque.clearedDate, "Çek kapanış");
      if (cheque.clearedDate < cheque.issueDate) throw new Error("Çek ödeme tarihi düzenlemeden önce.");
    }
    assertCurrency(cheque.currency);
    const amount = cents(cheque.amount);
    if (amount < BigInt(0)) throw new Error("Çek tutarı pozitif olmalı.");
    if (cheque.issueDate > asOf) continue;
    if (cheque.clearedDate && cheque.clearedDate <= asOf) {
      clearedCount++;
      continue;
    }
    activeCheques.set(cheque.id, { ...cheque, cents: amount });
  }

  for (const row of bankRows) {
    if (row.companyId !== companyId) continue;
    if (!row.id || !row.bankAccountCode) throw new Error("Banka hareket kimliği eksik.");
    // Reviews refer only to bankStatementRowId, so the same row ID across
    // accounts would overwrite a Map entry and silently undercount outflows.
    // Fail closed even when the bank account codes differ.
    if (seenBankRows.has(row.id)) throw new Error("Tekrarlanan banka hareket kimliği.");
    seenBankRows.add(row.id);
    validDate(row.transactionDate, "Banka işlem");
    assertCurrency(row.currency);
    if (row.sourceStatus !== "unverified") {
      throw new Error("Bankaca doğrulanmış kaynağa ilişkin kanıt bu sistemde bulunmuyor.");
    }
    const amount = cents(row.signedAmount);
    if (row.transactionDate > asOf) continue;
    if (amount >= BigInt(0)) continue;
    activeRows.set(row.id, { ...row, cents: amount });
  }

  for (const match of reviews) {
    if (match.companyId !== companyId) continue;
    if (!match.id || !match.chequePaymentId || !match.bankStatementRowId) {
      throw new Error("Mutabakat kimlikleri eksik.");
    }
    if (seenReviewIds.has(match.id)) throw new Error("Tekrarlanan inceleme kaydı.");
    seenReviewIds.add(match.id);
    if (match.status !== "pending" && match.status !== "reviewed_unverified" &&
        match.status !== "rejected") {
      warnings.push("Mutabakatın durumu tanımsız: " + match.id);
      continue;
    }
    validDate(match.proposedDate, "Öneri");
    if (match.reviewedDate) validDate(match.reviewedDate, "İnceleme");
    if ((match.status === "pending" && match.reviewedDate) ||
      (match.status !== "pending" && !match.reviewedDate) ||
      (match.reviewedDate && match.reviewedDate < match.proposedDate)) {
      warnings.push("Mutabakatın karar tarihi veya durumu tutarsız: " + match.id);
      continue;
    }
    if (match.proposedDate > asOf) continue;
    // An already rejected match ceases to reserve its cheque or bank row,
    // but historic as-of reports must still treat future rejection as pending.
    const effectiveStatus = match.reviewedDate && match.reviewedDate > asOf
      ? "pending"
      : match.status;
    if (effectiveStatus === "rejected") continue;
    const cheque = activeCheques.get(match.chequePaymentId);
    const bank = activeRows.get(match.bankStatementRowId);
    if (!cheque || !bank) {
      warnings.push("Rapor tarihinde bulunmayan çek veya banka satırına inceleme: " + match.id);
      continue;
    }
    if (cheque.currency !== bank.currency ||
        bank.cents !== -cheque.cents ||
        bank.transactionDate < cheque.issueDate ||
        // A proposal cannot predate the very bank movement it claims to match.
        match.proposedDate < bank.transactionDate) {
      warnings.push("Çek/banka eşleştirme içeriği uyumsuz: " + match.id);
      continue;
    }
    if (activeReviews.has(match.chequePaymentId) ||
      bankReviewIds.has(match.bankStatementRowId)) {
      warnings.push("Birden fazla etkin mutabakat bağlantısı: " + match.id);
      continue;
    }
    activeReviews.set(match.chequePaymentId, { ...match, status: effectiveStatus });
    bankReviewIds.add(match.bankStatementRowId);
  }

  const chequeRows: ReconciliationRiskReport["chequeRows"] = [];
  let overdueCount = 0;
  let pendingReviewCount = 0;
  let reviewedUnverifiedCount = 0;
  for (const cheque of activeCheques.values()) {
    const total = totals[cheque.currency];
    const days = dayDifference(cheque.dueDate, asOf);
    const overdueDays = Math.max(0, -days);
    let status: ReconciliationRiskReport["chequeRows"][number]["status"];

    total.outstandingCents += cheque.cents;
    if (days < 0) {
      status = "overdue";
      total.overdueCents += cheque.cents;
      overdueCount++;
    } else if (days <= 30) {
      status = "due_30";
      total.due30Cents += cheque.cents;
    } else if (days <= 60) {
      status = "due_31_60";
      total.due31to60Cents += cheque.cents;
    } else if (days <= 90) {
      status = "due_61_90";
      total.due61to90Cents += cheque.cents;
    } else {
      status = "later";
      total.dueAfter90Cents += cheque.cents;
    }

    const match = activeReviews.get(cheque.id);
    const reviewStatus = match?.status === "pending"
      ? "pending"
      : match?.status === "reviewed_unverified"
        ? "reviewed_unverified" : "none";
    if (reviewStatus === "pending") {
      total.awaitingReviewCents += cheque.cents;
      pendingReviewCount++;
    } else if (reviewStatus === "reviewed_unverified") {
      total.reviewedButUnverifiedCents += cheque.cents;
      reviewedUnverifiedCount++;
    }
    chequeRows.push({
      id: cheque.id,
      reference: cheque.reference,
      dueDate: cheque.dueDate,
      currency: cheque.currency,
      amountCents: cheque.cents,
      overdueDays,
      status,
      reviewStatus,
      bankSourceStatus: match ? "unverified" : "not_linked",
    });
  }

  let unmatchedBankOutflowCount = 0;
  for (const row of activeRows.values()) {
    if (!bankReviewIds.has(row.id)) {
      totals[row.currency].unmatchedBankOutflowCents += -row.cents;
      unmatchedBankOutflowCount++;
    }
  }
  chequeRows.sort((a, b) =>
    a.dueDate.localeCompare(b.dueDate) || a.reference.localeCompare(b.reference));

  return {
    companyId,
    asOf,
    chequeCount: activeCheques.size,
    clearedCount,
    overdueCount,
    pendingReviewCount,
    reviewedUnverifiedCount,
    unmatchedBankOutflowCount,
    totals,
    chequeRows,
    warnings,
  };
}

const riskCsvCell = (value: string): string => {
  const sanitized = /^[\s\u0000-\u001f]*[=+\-@]/u.test(value) ? "'" + value : value;
  return '"' + sanitized.replaceAll('"', '""') + '"';
};

/**
 * Exports ONLY open issued-cheque risk rows already validated for one company.
 * This is not a bank statement, bank verification, payment or GL entry.
 * It intentionally excludes cleared records and keeps currency nominal.
 */
export function exportReconciliationRiskCsv(
  report: ReconciliationRiskReport,
): string {
  if (!report.companyId?.trim() || !isValidIsoDate(report.asOf) ||
      report.chequeRows.length !== report.chequeCount) {
    throw new Error("Risk raporu kapsamı veya satır sayısı geçersiz.");
  }
  const sums: Record<RiskCurrency, bigint> = {
    TRY: BigInt(0), USD: BigInt(0), EUR: BigInt(0),
  };
  const ids = new Set<string>();
  const headers = [
    "Çek Referansı", "Vade", "Para Birimi", "Tutar",
    "Vade Durumu", "İnceleme Durumu", "Banka Kaynağı",
    "Rapor Tarihi", "Ödeme Teyidi",
  ];
  const lines = [headers.map(riskCsvCell).join(";")];

  for (const row of report.chequeRows) {
    if (!row.id?.trim() || !row.reference?.trim() ||
        ids.has(row.id) || !isValidIsoDate(row.dueDate) ||
        (row.currency !== "TRY" && row.currency !== "USD" && row.currency !== "EUR") ||
        typeof row.amountCents !== "bigint" || row.amountCents <= BigInt(0) ||
        !["overdue", "due_30", "due_31_60", "due_61_90", "later"].includes(row.status) ||
        !["none", "pending", "reviewed_unverified"].includes(row.reviewStatus) ||
        !["unverified", "not_linked"].includes(row.bankSourceStatus)) {
      throw new Error("Risk CSV satırında geçersiz çek veya mutabakat kaydı.");
    }
    ids.add(row.id);
    sums[row.currency] += row.amountCents;
    const amount = (row.amountCents / BigInt(100)).toString() + "." +
      (row.amountCents % BigInt(100)).toString().padStart(2, "0");
    const values = [
      row.reference, row.dueDate, row.currency, amount,
      row.status, row.reviewStatus, row.bankSourceStatus,
      report.asOf, "BANKACA DOĞRULANMADI",
    ];
    lines.push(values.map(riskCsvCell).join(";"));
  }

  for (const currency of ["TRY", "USD", "EUR"] as const) {
    if (sums[currency] !== report.totals[currency].outstandingCents) {
      throw new Error("Risk CSV toplamları şirket raporuyla uyuşmuyor.");
    }
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
