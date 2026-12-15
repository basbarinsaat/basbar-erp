import { isValidIsoDate, parseTryCents } from "./tcmb-fx.ts";

export type CounterpartyStatementScope = {
  companyId: string;
  accountCode: string;
  currency: string;
  start: string;
  end: string;
};

type StatementMovement = {
  id: string;
  date: string;
  source_reference: string;
  description: string;
  side: "debit" | "credit";
  amount: string;
  running: string;
};

export type CounterpartyStatement = {
  company_id: string;
  account_code: string;
  currency: string;
  start_date: string;
  end_date: string;
  opening: string;
  debit: string;
  credit: string;
  closing: string;
  movement_count: number;
  movements: StatementMovement[];
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const code = /^[0-9][0-9A-Z.-]{0,31}$/;
const signedMoney = /^-?(?:0|[1-9]\d*)(?:\.\d{1,2})?$/;
const movementMoney = /^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/;
const zero = BigInt(0);
const hundred = BigInt(100);

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requiredText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && !!value.trim() &&
    Array.from(value).length <= maxLength;
}

function statementTotal(value: unknown): { text: string; cents: bigint } {
  const cents = typeof value === "string" && signedMoney.test(value)
    ? parseTryCents(value) : null;
  if (cents === null || typeof value !== "string") {
    throw new Error("Cari ekstre tutarı kuruş hassasiyetiyle okunamadı.");
  }
  return { text: value, cents };
}

function decimal(cents: bigint): string {
  const absolute = cents < zero ? -cents : cents;
  return (cents < zero ? "-" : "") + String(absolute / hundred) + "." +
    String(absolute % hundred).padStart(2, "0");
}

export function validateCounterpartyStatement(
  raw: unknown,
  scope: CounterpartyStatementScope,
): CounterpartyStatement {
  if (!record(raw) || !uuid.test(scope.companyId) ||
      !code.test(scope.accountCode) || !["TRY", "USD", "EUR"].includes(scope.currency) ||
      !isValidIsoDate(scope.start) || !isValidIsoDate(scope.end) || scope.start > scope.end ||
      raw.company_id !== scope.companyId || raw.account_code !== scope.accountCode ||
      raw.currency !== scope.currency || raw.start_date !== scope.start || raw.end_date !== scope.end) {
    throw new Error("Cari ekstre şirketi, hesabı, para birimi veya dönemi uyuşmuyor.");
  }
  if (!Array.isArray(raw.movements) || raw.movements.length > 500 ||
      raw.movement_count !== raw.movements.length) {
    throw new Error("Cari ekstre hareket listesi eksik veya 500 kayıt sınırını aşıyor.");
  }

  const opening = statementTotal(raw.opening);
  const debit = statementTotal(raw.debit);
  const credit = statementTotal(raw.credit);
  const closing = statementTotal(raw.closing);
  let running = opening.cents;
  let debitTotal = zero;
  let creditTotal = zero;
  let previousDate = scope.start;
  const seen = new Set<string>();
  const movements: StatementMovement[] = [];
  for (const row of raw.movements) {
    if (!record(row) || typeof row.id !== "string" || !uuid.test(row.id) ||
        typeof row.date !== "string" || !isValidIsoDate(row.date) ||
        row.date < previousDate || row.date > scope.end ||
        !requiredText(row.source_reference, 120) || !requiredText(row.description, 500) ||
        (row.side !== "debit" && row.side !== "credit") ||
        typeof row.amount !== "string" || !movementMoney.test(row.amount)) {
      throw new Error("Cari ekstre hareketi, tarihi veya tutarı geçersiz.");
    }
    const id = row.id.toLowerCase();
    const amount = parseTryCents(row.amount);
    if (seen.has(id) || amount === null || amount <= zero) {
      throw new Error("Cari ekstre hareketi mükerrer veya tutarı geçersiz.");
    }

    seen.add(id);
    previousDate = row.date;
    if (row.side === "debit") {
      debitTotal += amount;
      running += amount;
    } else {
      creditTotal += amount;
      running -= amount;
    }
    movements.push({
      id: row.id,
      date: row.date,
      source_reference: row.source_reference,
      description: row.description,
      side: row.side,
      amount: row.amount,
      running: decimal(running),
    });
  }
  if (debitTotal !== debit.cents || creditTotal !== credit.cents ||
      running !== closing.cents) {
    throw new Error("Cari ekstre açılış, hareket veya kapanış toplamı uyuşmuyor.");
  }

  return {
    company_id: scope.companyId,
    account_code: scope.accountCode,
    currency: scope.currency,
    start_date: scope.start,
    end_date: scope.end,
    opening: opening.text,
    debit: debit.text,
    credit: credit.text,
    closing: closing.text,
    movement_count: movements.length,
    movements,
  };
}

function csvCell(value: string): string {
  const safe = /^[\s\u0000-\u001f]*[=+\-@]/u.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export type ExternalCounterpartyBalance = {
  date: string;
  reference: string;
  amount: string;
  direction: "receivable" | "payable";
};

export function reconcileCounterpartyBalance(
  raw: unknown,
  scope: CounterpartyStatementScope,
  external: ExternalCounterpartyBalance,
) {
  const statement = validateCounterpartyStatement(raw, scope);
  if (external.date !== statement.end_date) {
    throw new Error("Karşı taraf ekstresi ile ERP kapanış tarihi aynı olmalı.");
  }

  const reference = external.reference.trim();
  const amount = external.amount.trim();
  if (!requiredText(reference, 120) || /[\u0000-\u001f\u007f]/u.test(reference)) {
    throw new Error("Karşı taraf ekstresinin geçerli belge numarasını girin.");
  }
  // Reject ambiguous grouped input such as 1.234. The comparison uses one currency.
  if (!/^\d{1,24}(?:[.,]\d{1,2})?$/.test(amount) ||
      (external.direction !== "receivable" && external.direction !== "payable")) {
    throw new Error("Tutarı binlik ayırıcı olmadan girin ve bakiye yönünü seçin.");
  }

  const externalAmount = statementTotal(amount.replace(",", ".").replace(/^0+(?=\d)/u, "")).cents;
  const externalCents = external.direction === "payable" ? -externalAmount : externalAmount;
  const closingCents = statementTotal(statement.closing).cents;
  return {
    date: statement.end_date,
    reference,
    closing: decimal(closingCents),
    external: decimal(externalCents),
    difference: decimal(closingCents - externalCents),
  };
}

export function exportCounterpartyReconciliationCsv(
  raw: unknown,
  scope: CounterpartyStatementScope,
  external: ExternalCounterpartyBalance,
): string {
  const result = reconcileCounterpartyBalance(raw, scope, external);
  const lines = [[
    "Şirket Kimliği", "Cari Hesap", "Para Birimi", "Dönem Başlangıcı",
    "Kapanış Tarihi", "Bildirilen Belge Numarası", "ERP Kapanış Bakiyesi",
    "Elle Bildirilen Bakiye", "Fark (ERP eksi bildirilen)",
  ], [
    scope.companyId, scope.accountCode, scope.currency, scope.start,
    result.date, result.reference, result.closing, result.external, result.difference,
  ]];
  return "\uFEFF" + lines.map((line) => line.map(csvCell).join(";")).join("\r\n") + "\r\n";
}

export function exportCounterpartyStatementCsv(report: CounterpartyStatement): string {
  const statement = validateCounterpartyStatement(report, {
    companyId: report.company_id,
    accountCode: report.account_code,
    currency: report.currency,
    start: report.start_date,
    end: report.end_date,
  });
  const keys = [
    statement.company_id, statement.account_code, statement.currency,
    statement.start_date, statement.end_date,
  ];
  const lines = [[
    "Şirket Kimliği", "Cari Hesap", "Para Birimi", "Başlangıç", "Bitiş",
    "Satır Türü", "Tarih", "Kaynak Belge", "Açıklama", "Borç", "Alacak", "Bakiye",
  ], [
    ...keys, "Açılış", statement.start_date, "", "", "", "", statement.opening,
  ]];
  for (const row of statement.movements) {
    lines.push([
      ...keys, "Hareket", row.date, row.source_reference, row.description,
      row.side === "debit" ? row.amount : "",
      row.side === "credit" ? row.amount : "",
      row.running,
    ]);
  }
  lines.push([
    ...keys, "Kapanış", statement.end_date, "", "", statement.debit, statement.credit,
    statement.closing,
  ]);
  return "\uFEFF" + lines.map((line) => line.map(csvCell).join(";")).join("\r\n") + "\r\n";
}
