import { isValidIsoDate } from "./tcmb-fx.ts";
import {
  summarizeRentCollections,
  parseRentCollectionCents,
  type RentCollectionForSummary,
  type RentDebtForSummary,
  type RentAllocationForSummary,
} from "./rent-collection-summary.ts";

export type RentCollectionExportRow = RentCollectionForSummary & {
  collection_code: string;
  collection_date: string;
  lease_label: string;
  payment_method: string;
};

const methodNames: Record<string, string> = {
  bank_transfer: "Banka Havalesi / EFT",
  cash: "Nakit",
  credit_card: "Kredi Kartı",
  other: "Diğer",
};
const statusNames: Record<string, string> = {
  draft: "TASLAK",
  posted: "MUHASEBE ONAYLI",
  cancelled: "İPTAL",
};
const csvCell = (value: string) => {
  const safe = /^[\s\u0000-\u001f]*[=+\-@]/u.test(value)
    ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
};
const amount = (value: bigint) =>
  String(value / BigInt(100)) + "." +
  String(value % BigInt(100)).padStart(2, "0");

/**
 * Client-side, company-scoped collection register. This is not proof of
 * actual bank settlement. No data is sent to a server and no new receipt
 * or accounting journal is created by export.
 */
export function exportRentCollectionRegisterCsv(
  collections: RentCollectionExportRow[],
  balances: RentDebtForSummary[],
  allocations: RentAllocationForSummary[],
  canReadBalances: boolean,
  asOf: string,
): string {
  if (!isValidIsoDate(asOf) || !Array.isArray(collections) ||
      collections.length > 5000) {
    throw new Error("Kira tahsilat CSV tarihi veya kayıt sayısı geçersiz.");
  }
  // All source records, statuses and cents must be validated consistently.
  summarizeRentCollections(collections, balances, allocations, canReadBalances);
  const allocationMap = new Map(allocations.map((x) => [x.collection_id, x]));
  const headers = [
    "Tahsilat Kodu", "Sözleşme", "Tarih", "Ödeme Yöntemi",
    "Durum", "Para Birimi", "Nominal Tutar",
    "Mahsup", "Kullanılabilir", "Rapor Tarihi", "Banka Teyidi",
  ];
  const lines = [headers.map(csvCell).join(";")];
  for (const c of collections) {
    if (!c.collection_code?.trim() || c.collection_code.length > 128 ||
        !c.lease_label?.trim() || c.lease_label.length > 400 ||
        !isValidIsoDate(c.collection_date) ||
        c.collection_date > asOf ||
        !Object.prototype.hasOwnProperty.call(methodNames, c.payment_method)) {
      throw new Error("Kira tahsilat CSV kaynak açıklaması geçersiz.");
    }
    const cents = parseRentCollectionCents(c.amount, false);
    const p = c.status === "posted" && canReadBalances
      ? allocationMap.get(c.id)
      : null;
    if (c.status === "posted" && canReadBalances && !p) {
      throw new Error("Tahsilata bağlı mahsup verisi eksik.");
    }
    const allocated = p ? amount(parseRentCollectionCents(
      p.allocated_amount, true)) : "YETKİ YOK / UYGULANMAZ";
    const available = p ? amount(parseRentCollectionCents(
      p.available_amount, true)) : "YETKİ YOK / UYGULANMAZ";
    lines.push([
      c.collection_code, c.lease_label, c.collection_date,
      methodNames[c.payment_method], statusNames[c.status],
      c.currency, amount(cents), allocated, available,
      asOf, "BANKA KAYNAĞINDAN DOĞRULANMADI",
    ].map(csvCell).join(";"));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
