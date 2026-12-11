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

/**
 * Account-plan RPCs return their normalized account code, rather than UUID.
 * Verify that the acknowledged code is exactly the one being edited.
 */
export function requireFinanceAccountReceipt(
  raw: unknown,
  requestedCode: string,
): string {
  const expected = requestedCode.trim().toUpperCase();
  if (!/^[0-9][0-9A-Z.-]{0,31}$/.test(expected) ||
      typeof raw !== "string" || raw !== expected) {
    throw new Error("Hesap planı kayıt teyidi beklenen hesap koduyla uyuşmuyor.");
  }
  return raw;
}
