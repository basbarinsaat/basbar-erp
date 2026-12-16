import { isValidIsoDate, parseTryCents } from "./tcmb-fx.ts";

type RentalAccrual = {
  id: string;
  accrual_code: string;
  period_start: string;
  period_end: string;
  accrual_date: string;
  due_date: string;
  currency: string;
  net_amount: number;
  vat_amount: number;
  gross_amount: number;
  status: string;
};

type RentIncrease = {
  id: string;
  increase_code: string;
  effective_date: string;
  previous_rent: number;
  new_rent: number;
  currency: string;
  status: string;
  next_increase_date: string | null;
};

function cents(value: number): bigint {
  if (typeof value !== "number" || !Number.isFinite(value) ||
      !Number.isSafeInteger(Math.round(value * 100)) ||
      Math.abs(value * 100 - Math.round(value * 100)) > 0.000001 ||
      value < 0) {
    throw new Error("Kira tablosunda mali tutarın kuruş hassasiyeti geçersiz.");
  }
  const amount = parseTryCents(String(value));
  if (amount === null || amount < BigInt(0)) {
    throw new Error("Kira tablosunda mali tutar geçersiz.");
  }
  return amount;
}
const supportedCurrencies = ["TRY","USD","EUR"];
export function validateRentalAccrualRows<T extends RentalAccrual>(rows: readonly T[]): T[] {
  if (!Array.isArray(rows) || rows.length > 20_000) {
    throw new Error("Kira tahakkuk defteri eksik veya güvenli sınırı aşıyor.");
  }
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row || !row.id?.trim() || ids.has(row.id) ||
        !row.accrual_code?.trim() ||
        !supportedCurrencies.includes(row.currency) ||
        !["draft","posted","cancelled"].includes(row.status) ||
        !isValidIsoDate(row.period_start) || !isValidIsoDate(row.period_end) ||
        !isValidIsoDate(row.accrual_date) || !isValidIsoDate(row.due_date) ||
        row.period_end < row.period_start) {
      throw new Error("Kira tahakkuk defterinde kimlik, tarih veya durum geçersiz.");
    }
    ids.add(row.id);
    if (cents(row.net_amount) + cents(row.vat_amount) !== cents(row.gross_amount)) {
      throw new Error("Kira tahakkuku net, KDV ve brüt toplamı uyuşmuyor.");
    }
  }
  return [...rows];
}
export function validateRentIncreaseRows<T extends RentIncrease>(rows: readonly T[]): T[] {
  if (!Array.isArray(rows) || rows.length > 20_000) {
    throw new Error("Kira artış defteri eksik veya güvenli sınırı aşıyor.");
  }
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row || !row.id?.trim() || ids.has(row.id) ||
        !row.increase_code?.trim() ||
        !supportedCurrencies.includes(row.currency) ||
        !["draft","approved","applied","cancelled"].includes(row.status) ||
        !isValidIsoDate(row.effective_date) ||
        !row.effective_date.endsWith("-01") ||
        (row.next_increase_date !== null &&
          (!isValidIsoDate(row.next_increase_date) ||
            row.next_increase_date <= row.effective_date))) {
      throw new Error("Kira artış defterinde kimlik, tarih veya durum geçersiz.");
    }
    ids.add(row.id);
    if (cents(row.previous_rent) <= BigInt(0) ||
        cents(row.new_rent) <= cents(row.previous_rent)) {
      throw new Error("Kira artış tutarları mali sözleşmeyle uyuşmuyor.");
    }
  }
  return [...rows];
}
