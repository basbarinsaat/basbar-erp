/**
 * Received cheque/note custody RPCs return the UUID of the inserted record
 * or append-only event. A successful HTTP response with null or a malformed
 * payload is NOT evidence of a committed custody/audit entry.
 *
 * This validates acknowledgement shape, not third-party bank authenticity.
 */
export function requireReceivedInstrumentReceipt(raw: unknown): string {
  if (typeof raw !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw)) {
    throw new Error("Alınan çek/senet kaydı sunucu işlem kimliğiyle doğrulanamadı.");
  }
  return raw;
}
