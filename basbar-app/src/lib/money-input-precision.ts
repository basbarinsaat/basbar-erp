/**
 * Turkish-form money input must never pass through binary floating point
 * for display. Only the legacy number API returns a number, and only when
 * its JavaScript string round-trip still preserves exact kuruş.
 */
export function parseTurkishMoneyCents(value: string): bigint | null {
  const text = value.trim();
  if (text.length > 80 ||
      !/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{0,2})?$/.test(text)) return null;
  const normalized = text.replaceAll(".", "").replace(",", ".");
  const [whole, fraction = ""] = normalized.split(".");
  if (!whole) return null;
  const cents = BigInt(whole) * BigInt(100) +
    BigInt(fraction.padEnd(2, "0") || "0");
  return cents;
}

export function formatTurkishMoneyCents(cents: bigint): string {
  if (cents < BigInt(0)) throw new Error("Para girişi negatif olamaz.");
  const whole = (cents / BigInt(100)).toString();
  const separated = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return separated + "," + (cents % BigInt(100)).toString().padStart(2, "0");
}

export function exactTurkishMoneyNumber(value: string): number | null {
  const cents = parseTurkishMoneyCents(value);
  if (cents === null || cents > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  const asNumber = Number(cents) / 100;
  const serialized = String(asNumber);
  if (!Number.isFinite(asNumber) || serialized.includes("e")) return null;
  const parts = serialized.split(".");
  const reconstructed = BigInt(parts[0]) * BigInt(100) +
    BigInt((parts[1] || "").padEnd(2, "0"));
  return reconstructed === cents ? asNumber : null;
}
