import { isValidIsoDate, parseTryCents } from "./tcmb-fx.ts";
import type { ReceivedInstrument } from "./received-instruments.ts";

const MAX_RECORDS = 500;
const MAX_BACKUP_CHARS = 250_000;
const schema = "basbar.received-instruments.draft";
const version = 1;
const allowedKinds = new Set(["received_cheque", "received_note"]);
const allowedCurrencies = new Set(["TRY", "USD", "EUR"]);

type Backup = {
  schema: typeof schema;
  version: typeof version;
  companyId: string;
  exportedAt: string;
  records: ReceivedInstrument[];
};
type JsonObject = Record<string, unknown>;
const object = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function stringField(value: unknown, max: number): string {
  if (typeof value !== "string" || value.length > max || !value.trim() ||
      /[\u0000-\u001f\u007f]/u.test(value)) {
    throw new Error("Taslak yedeğinde zorunlu metin alanı geçersiz.");
  }
  return value;
}

function validateRecords(value: unknown, companyId: string): ReceivedInstrument[] {
  if (!Array.isArray(value) || value.length > MAX_RECORDS) {
    throw new Error("Alınan çek/senet taslağı 500 belge sınırını aşıyor.");
  }
  const seenIds = new Set<string>();
  const seenRefs = new Set<string>();
  return value.map((raw) => {
    if (!object(raw)) throw new Error("Taslak belge nesnesi geçersiz.");
    const id = stringField(raw.id, 128);
    const recordCompany = stringField(raw.companyId, 128);
    if (recordCompany !== companyId) {
      throw new Error("Yedekte başka şirkete ait çek veya senet var.");
    }
    const reference = stringField(raw.reference, 100);
    const counterparty = stringField(raw.counterparty, 160);
    if (!allowedKinds.has(raw.kind as string) ||
        !allowedCurrencies.has(raw.currency as string)) {
      throw new Error("Taslak belge türü veya para birimi geçersiz.");
    }
    const kind = raw.kind as ReceivedInstrument["kind"];
    const currency = raw.currency as ReceivedInstrument["currency"];
    const issueDate = stringField(raw.issueDate, 10);
    const dueDate = stringField(raw.dueDate, 10);
    if (!isValidIsoDate(issueDate) || !isValidIsoDate(dueDate) ||
        dueDate < issueDate) {
      throw new Error("Taslak belge tarihi veya vadesi geçersiz.");
    }
    const amount = stringField(raw.amount, 48);
    const cents = parseTryCents(amount);
    if (cents === null || cents <= BigInt(0)) {
      throw new Error("Taslak belge tutarı geçersiz.");
    }
    const refKey = kind + ":" + reference.toLocaleLowerCase("tr-TR");
    if (seenIds.has(id) || seenRefs.has(refKey)) {
      throw new Error("Taslak belge kimliği veya referansı tekrarlanıyor.");
    }
    seenIds.add(id);
    seenRefs.add(refKey);
    // Strictly reconstruct known fields instead of trusting any uploaded
    // bookkeeping status, settlement flag or unexpected object properties.
    return {
      id, companyId, kind, reference, counterparty,
      issueDate, dueDate, currency, amount,
    };
  });
}

/**
 * Portable browser-only backup, not a server write or bank validation.
 * Never exports arbitrary future fields or personal audit credentials.
 */
export function exportReceivedDraftBackup(
  companyId: string,
  records: ReceivedInstrument[],
  exportedAt: string,
): string {
  stringField(companyId, 128);
  if (!isValidIsoDate(exportedAt)) throw new Error("Yedek tarihi geçersiz.");
  const checked = validateRecords(records, companyId);
  const result: Backup = {
    schema, version, companyId, exportedAt, records: checked,
  };
  const text = JSON.stringify(result, null, 2) + "\n";
  if (text.length > MAX_BACKUP_CHARS) {
    throw new Error("Taslak yedeği boyut sınırını aşıyor.");
  }
  return text;
}

/**
 * Parse untrusted local JSON with an explicit company match and schema version.
 * No network calls. Caller must request explicit approval before replacing
 * an existing in-memory draft.
 */
export function importReceivedDraftBackup(
  text: string,
  expectedCompanyId: string,
): { exportedAt: string; records: ReceivedInstrument[] } {
  stringField(expectedCompanyId, 128);
  if (text.length === 0 || text.length > MAX_BACKUP_CHARS) {
    throw new Error("Taslak yedeği boş veya boyut sınırını aşıyor.");
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Taslak yedeği geçerli JSON değil.");
  }
  if (!object(raw) || raw.schema !== schema || raw.version !== version ||
      raw.companyId !== expectedCompanyId ||
      typeof raw.exportedAt !== "string" ||
      !isValidIsoDate(raw.exportedAt)) {
    throw new Error("Yedek sürümü, tarihi veya şirket kimliği uyuşmuyor.");
  }
  return {
    exportedAt: raw.exportedAt,
    records: validateRecords(raw.records, expectedCompanyId),
  };
}
