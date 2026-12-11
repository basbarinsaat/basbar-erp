/**
 * All existing journal and invoice mutation RPCs return the UUID they wrote.
 * A network response with a null/malformed payload is not a verified
 * financial posting or invoice allocation. The database audit and
 * idempotency constraints remain authoritative.
 */
export function requireFinanceWriteReceipt(value: unknown): string {
  if (typeof value !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new Error("Finansal işlem sunucu kayıt kimliğiyle doğrulanamadı.");
  }
  return value;
}
