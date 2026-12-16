import { FINANCE_MAX_ROWS } from "./finance-pagination.ts";
import { requireFinanceWriteReceipt } from "./financial-write-receipt.ts";
import { readPostgrestMoney } from "./postgrest-money.ts";
import { isValidIsoDate, parseTryCents } from "./tcmb-fx.ts";

export const issuedCurrencies = ["TRY", "USD", "EUR"] as const;
export const firstIssuedInstrumentDate = "2005-01-01";
export const lastIssuedInstrumentDate = "9999-12-31";
export const maxIssuedInstrumentCents = BigInt("999999999999999999");

type Currency = typeof issuedCurrencies[number];
type Kind = "cheque" | "promissory_note";
type Status = "open" | "cancelled";

export type IssuedInstrument = {
  id: string;
  company_id: string;
  instrument_type: Kind;
  direction: "issued";
  reference: string;
  counterparty: string;
  bank_name: string | null;
  issue_date: string;
  maturity_date: string;
  currency: Currency;
  face_amount: string;
  status: Status;
  cancelled_at: string | null;
  cancel_reason: string | null;
  amountCents: bigint;
};

export function isIssuedInstrumentDate(value: unknown): value is string {
  return typeof value === "string" && isValidIsoDate(value) &&
    value >= firstIssuedInstrumentDate && value <= lastIssuedInstrumentDate;
}

function isText(value: unknown, min: number, max: number): value is string {
  if (typeof value !== "string" || value.trim() === "") return false;
  const length = Array.from(value).length;
  return length >= min && length <= max;
}

export function validateIssuedInstrumentRows(raw: unknown, companyId: string, asOf: string): IssuedInstrument[] {
  requireFinanceWriteReceipt(companyId);
  if (!Array.isArray(raw) || raw.length > FINANCE_MAX_ROWS || !isIssuedInstrumentDate(asOf)) {
    throw new Error("Verilen çek ve senet raporu doğrulanamadı.");
  }

  const seenIds = new Set<string>();
  const seenReferences = new Set<string>();
  return raw.map((input) => {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new Error("Verilen çek ve senet kaydı doğrulanamadı.");
    }
    const row = input as Omit<IssuedInstrument, "amountCents">;
    const id = requireFinanceWriteReceipt(row.id).toLowerCase();
    const faceAmount = readPostgrestMoney(row.face_amount);
    const cents = parseTryCents(faceAmount);
    if (row.company_id !== companyId || row.direction !== "issued" ||
        (row.instrument_type !== "cheque" && row.instrument_type !== "promissory_note") ||
        !issuedCurrencies.includes(row.currency) ||
        !isText(row.reference, 6, 120) || !isText(row.counterparty, 2, 200) ||
        (row.bank_name !== null && !isText(row.bank_name, 2, 150)) ||
        !isIssuedInstrumentDate(row.issue_date) || row.issue_date > asOf ||
        !isIssuedInstrumentDate(row.maturity_date) || row.maturity_date < row.issue_date ||
        !/^\d{1,16}(?:\.\d{1,2})?$/.test(faceAmount) || cents === null || cents <= BigInt(0)) {
      throw new Error("Verilen çek ve senet kaydının şirketi, türü, tarihi veya tutarı geçersiz.");
    }
    const referenceKey = `${row.instrument_type}:${row.reference}`;
    if (seenIds.has(id) || seenReferences.has(referenceKey)) {
      throw new Error("Verilen çek ve senet defterinde mükerrer kayıt var.");
    }
    seenIds.add(id);
    seenReferences.add(referenceKey);

    const validStatus = row.status === "open"
      ? row.cancelled_at === null && row.cancel_reason === null
      : row.status === "cancelled" && typeof row.cancelled_at === "string" &&
        Number.isFinite(Date.parse(row.cancelled_at)) && isText(row.cancel_reason, 10, 500);
    if (!validStatus) throw new Error("Evrakın iptal bilgileri doğrulanamadı.");
    return { ...row, id, face_amount: faceAmount, amountCents: cents };
  });
}

export function requireIssuedInstrumentCancellation(value: unknown, expectedId: string): string {
  const id = requireFinanceWriteReceipt(value).toLowerCase();
  if (id !== requireFinanceWriteReceipt(expectedId).toLowerCase()) {
    throw new Error("İptal teyidi seçilen evrakla uyuşmuyor.");
  }
  return id;
}
