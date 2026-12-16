/**
 * Retry an unchanged financial posting with exactly the same idempotency key.
 * A changed draft must not accidentally reuse a different posting's key.
 * The RPC and its database uniqueness constraint remain the final safeguard.
 */
export type PendingJournalRequest = {
  key: string;
  id: string;
};

export function journalPostingKey(fields: {
  companyId: string;
  currency: string;
  date: string;
  debit: string;
  credit: string;
  amount: string;
  description: string;
  source: string;
}): string {
  return JSON.stringify([
    fields.companyId, fields.currency, fields.date,
    fields.debit, fields.credit, fields.amount,
    fields.description, fields.source,
  ]);
}

export function resolveJournalRequest(
  current: PendingJournalRequest | null,
  key: string,
  createId: () => string,
): PendingJournalRequest {
  let fields: unknown;
  try {
    fields = JSON.parse(key);
  } catch {
    throw new Error("Mali fiş idempotency anahtarı geçersiz.");
  }
  if (!Array.isArray(fields) || fields.length !== 8 ||
      fields.some((field) => typeof field !== "string")) {
    throw new Error("Mali fiş idempotency anahtarı geçersiz.");
  }
  if (current?.key === key) return current;
  const id = createId();
  if (!id || !id.trim()) throw new Error("Mali fiş istek kimliği üretilemedi.");
  return { key, id };
}

/**
 * A journal RPC can deliberately return an EXISTING entry UUID when the
 * exact same source reference, accounts and amount were posted earlier.
 * Only a matching submitted UUID is evidence of a newly created entry.
 */
export function journalReceiptIsReused(
  requestId: string,
  returnedEntryId: string,
): boolean {
  const isUuid = (value: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
  if (!isUuid(requestId) || !isUuid(returnedEntryId)) {
    throw new Error("Mali fiş kayıt veya tekrar-deneme kimliği geçersiz.");
  }
  return requestId.toLowerCase() !== returnedEntryId.toLowerCase();
}
