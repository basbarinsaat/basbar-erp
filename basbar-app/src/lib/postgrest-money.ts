/** Validate a PostgreSQL numeric column selected as text, before using it in a report. */
export function readPostgrestMoney(value: unknown): string {
  if (typeof value !== "string" || !/^-?\d+(?:\.\d{1,2})?$/.test(value)) {
    throw new Error("Kayıt tutarı kuruş hassasiyetiyle okunamadı.");
  }
  return value;
}
