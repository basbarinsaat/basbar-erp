import { parseTryCents } from "./tcmb-fx.ts";
import { parseRentCollectionCents } from "./rent-collection-summary.ts";

// Match the stricter finance summary limit, not only the SQL RPC cap.
// Never accept a collection amount that the current summary cannot verify.
const UI_MAX_CENTS = BigInt("999999999999999");

export function normalizeRentOperationMoney(input: string): string | null {
  const cents = parseTryCents(input);
  if (cents === null || cents <= BigInt(0) || cents > UI_MAX_CENTS) {
    return null;
  }
  return (cents / BigInt(100)).toString() + "." +
    (cents % BigInt(100)).toString().padStart(2, "0");
}

export type RentAllocationSource = {
  collection: {
    id: string;
    lease_id: string;
    currency: string;
    status: string;
  };
  accrual: {
    accrual_id: string;
    lease_id: string;
    currency: string;
    remaining_amount: number | string;
  };
  balance: {
    collection_id: string;
    available_amount: number | string;
  };
};

/**
 * The RPC remains the source of truth and row-locks both records. This local
 * check prevents floating-point overpayments, mismatched leases/currencies,
 * and accidental draft allocations before ANY financial write request.
 */
export function validateRentAllocation(
  input: RentAllocationSource,
  rawAmount: string,
): string {
  const { collection, accrual, balance } = input;
  if (!collection || !accrual || !balance ||
      !collection.id?.trim() || !accrual.accrual_id?.trim() ||
      collection.status !== "posted" ||
      collection.id !== balance.collection_id ||
      collection.lease_id !== accrual.lease_id ||
      collection.currency !== accrual.currency ||
      !["TRY", "USD", "EUR"].includes(collection.currency)) {
    throw new Error("Tahsilat, sözleşme, vade veya para birimi eşleşmiyor.");
  }
  const sql = normalizeRentOperationMoney(rawAmount);
  if (!sql) throw new Error("Geçersiz mahsup tutarı.");
  const cents = parseTryCents(sql);
  const remaining = parseRentCollectionCents(accrual.remaining_amount, true);
  const available = parseRentCollectionCents(balance.available_amount, true);
  if (cents === null || cents > remaining || cents > available) {
    throw new Error("Mahsup tutarı kullanılabilir bakiyeyi veya kalan borcu aşamaz.");
  }
  return sql;
}

export function requireRentOperationReceipt(value: unknown): string {
  if (typeof value !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new Error("Tahsilat işleminin sunucu kayıt kimliği doğrulanamadı.");
  }
  return value;
}
