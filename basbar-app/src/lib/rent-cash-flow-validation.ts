import { isValidIsoDate } from "./tcmb-fx.ts";

export type RentProjectionHorizon = {
  days: number;
  net: string;
  vat: string;
  gross: string;
  uncertain_periods: number;
};
export type RentProjectionSnapshot = {
  report_date: string;
  currency: string;
  incomplete_leases: number;
  horizons: RentProjectionHorizon[];
};
const days = [30, 60, 90, 365] as const;
const validCurrency = (value: string) =>
  value === "TRY" || value === "USD" || value === "EUR";
const cents = (value: string) => {
  if (typeof value !== "string") throw new Error("Kira tahmini tutarı metin olmalı.");
  const parts = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(value);
  if (!parts) throw new Error("Kira tahmini tutarı geçersiz.");
  const amount = BigInt(parts[1]) * BigInt(100) +
    BigInt((parts[2] ?? "").padEnd(2, "0"));
  if (amount > BigInt("999999999999999")) {
    throw new Error("Kira tahmini kabul edilen üst sınırı aşıyor.");
  }
  return amount;
};

/** Verifies the server's read-only estimate before displaying any cash totals. */
export function validateRentCashFlowProjection(
  raw: unknown,
  requestedCurrency: string,
): RentProjectionSnapshot {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error("Kira tahmin kaynağı geçersiz.");
  }
  const p = raw as Partial<RentProjectionSnapshot>;
  if (!validCurrency(requestedCurrency) ||
      p.currency !== requestedCurrency ||
      !isValidIsoDate(p.report_date ?? "") ||
      !Number.isSafeInteger(p.incomplete_leases) ||
      (p.incomplete_leases ?? -1) < 0 ||
      !Array.isArray(p.horizons) || p.horizons.length !== 4) {
    throw new Error("Kira tahmini şirket/para birimi veya dönem yapısı geçersiz.");
  }

  let lastNet = BigInt(0);
  let lastVat = BigInt(0);
  let lastGross = BigInt(0);
  let lastUncertain = 0;
  for (let i = 0; i < days.length; i++) {
    const row = p.horizons[i];
    if (!row || row.days !== days[i] ||
        !Number.isSafeInteger(row.uncertain_periods) ||
        row.uncertain_periods < lastUncertain) {
      throw new Error("Kira tahmininde vade dilimi veya belirsizlik sayısı geçersiz.");
    }
    const net = cents(row.net);
    const vat = cents(row.vat);
    const gross = cents(row.gross);
    if (net + vat !== gross ||
        net < lastNet || vat < lastVat || gross < lastGross) {
      throw new Error("Kira tahmininin brüt, KDV ve birikimli tutarları uyuşmuyor.");
    }
    lastNet = net;
    lastVat = vat;
    lastGross = gross;
    lastUncertain = row.uncertain_periods;
  }
  return p as RentProjectionSnapshot;
}
