const allowedCurrencies = ["TRY", "USD", "EUR"] as const;
type Currency = typeof allowedCurrencies[number];

export type RentCollectionForSummary = {
  id: string;
  amount: number | string;
  currency: string;
  status: string;
};
export type RentDebtForSummary = {
  accrual_id: string;
  currency: string;
  remaining_amount: number | string;
  overdue_days: number;
};
export type RentAllocationForSummary = {
  collection_id: string;
  allocated_amount: number | string;
  available_amount: number | string;
};

export type RentCollectionTotals = {
  currency: Currency;
  collectedCents: bigint;
  availableCents: bigint | null;
  remainingCents: bigint | null;
  overdueCents: bigint | null;
  postedCount: number;
  openDebtCount: number | null;
};

export function parseRentCollectionCents(value: string | number, allowZero: boolean): bigint {
  if (typeof value === "number" &&
      (!Number.isFinite(value) ||
        !Number.isSafeInteger(Math.round(value * 100)) ||
        Math.abs(value * 100 - Math.round(value * 100)) > 0.000001)) {
    throw new Error("Tahsilat bakiyesinde güvenli kuruş hassasiyeti yok.");
  }
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) throw new Error("Tahsilat bakiyesinde geçersiz para tutarı.");
  const cents = BigInt(match[1]) * BigInt(100) +
    BigInt((match[2] ?? "").padEnd(2, "0"));
  if ((!allowZero && cents === BigInt(0)) ||
      cents > BigInt("999999999999999")) {
    throw new Error("Tahsilat tutarı sıfır, geçersiz veya aşırı büyük.");
  }
  return cents;
}

/**
 * Read-only amounts from company-scoped rent RPCs and RLS-checked tables.
 * Draft/cancelled collections are NOT cash. Posted amounts do not prove the
 * bank deposited the funds. No cross-company or cross-currency netting.
 */
export function summarizeRentCollections(
  collections: RentCollectionForSummary[],
  balances: RentDebtForSummary[],
  allocationBalances: RentAllocationForSummary[],
  canReadBalances: boolean,
): RentCollectionTotals[] {
  const totals: Record<Currency, RentCollectionTotals> = {
    TRY: makeTotal("TRY", canReadBalances),
    USD: makeTotal("USD", canReadBalances),
    EUR: makeTotal("EUR", canReadBalances),
  };
  const posted = new Map<string, { currency: Currency; cents: bigint }>();
  const collectionIds = new Set<string>();
  for (const row of collections) {
    if (!row.id?.trim() || collectionIds.has(row.id) ||
        !allowedCurrencies.includes(row.currency as Currency) ||
        !["draft", "posted", "cancelled"].includes(row.status)) {
      throw new Error("Kira tahsilat kaydı kimliği, durumu veya para birimi geçersiz.");
    }
    collectionIds.add(row.id);
    const amount = parseRentCollectionCents(row.amount, false);
    if (row.status !== "posted") continue;
    const currency = row.currency as Currency;
    totals[currency].collectedCents += amount;
    totals[currency].postedCount++;
    posted.set(row.id, { currency, cents: amount });
  }
  if (!canReadBalances) return allowedCurrencies.map((currency) => totals[currency]);

  const allocationSeen = new Set<string>();
  for (const row of allocationBalances) {
    const postedRow = posted.get(row.collection_id);
    if (!row.collection_id?.trim() || allocationSeen.has(row.collection_id) ||
        !postedRow) {
      throw new Error("Kira mahsup bakiyesi mükerrer veya onaysız tahsilata bağlı.");
    }
    allocationSeen.add(row.collection_id);
    const allocated = parseRentCollectionCents(row.allocated_amount, true);
    const available = parseRentCollectionCents(row.available_amount, true);
    if (allocated + available !== postedRow.cents) {
      throw new Error("Kira tahsilatı, mahsup ve kullanılabilir tutar uyuşmuyor.");
    }
    totals[postedRow.currency].availableCents =
      (totals[postedRow.currency].availableCents ?? BigInt(0)) + available;
  }
  if (posted.size !== allocationSeen.size) {
    throw new Error("Bazı onaylı kira tahsilatlarının mahsup bakiyesi eksik.");
  }

  const accrualIds = new Set<string>();
  for (const row of balances) {
    if (!row.accrual_id?.trim() || accrualIds.has(row.accrual_id) ||
        !allowedCurrencies.includes(row.currency as Currency) ||
        !Number.isSafeInteger(row.overdue_days) || row.overdue_days < 0) {
      throw new Error("Kira alacağı veya gecikme günü geçersiz/mükerrer.");
    }
    accrualIds.add(row.accrual_id);
    const amount = parseRentCollectionCents(row.remaining_amount, true);
    const currency = row.currency as Currency;
    totals[currency].remainingCents =
      (totals[currency].remainingCents ?? BigInt(0)) + amount;
    if (row.overdue_days > 0) {
      totals[currency].overdueCents =
        (totals[currency].overdueCents ?? BigInt(0)) + amount;
    }
    if (amount > BigInt(0)) {
      totals[currency].openDebtCount =
        (totals[currency].openDebtCount ?? 0) + 1;
    }
  }
  return allowedCurrencies.map((currency) => totals[currency]);
}

function makeTotal(currency: Currency, canRead: boolean): RentCollectionTotals {
  return {
    currency, collectedCents: BigInt(0),
    availableCents: canRead ? BigInt(0) : null,
    remainingCents: canRead ? BigInt(0) : null,
    overdueCents: canRead ? BigInt(0) : null,
    postedCount: 0, openDebtCount: canRead ? 0 : null,
  };
}
