import { isValidIsoDate } from "./tcmb-fx.ts";

const currencies = ["TRY", "USD", "EUR"] as const;
export type RentFollowupCurrency = typeof currencies[number];

export type RentFollowupSource = {
  accrual_id: string;
  tenant_name: string;
  property_name: string;
  due_date: string;
  currency: string;
  remaining_amount: number | string;
};

export type RentFollowupBucket =
  | "overdue" | "due_today_7" | "due_8_30"
  | "due_31_60" | "due_61_90" | "due_91_365" | "later";

export type RentFollowupRow = {
  accrualId: string;
  tenantName: string;
  propertyName: string;
  dueDate: string;
  daysToDue: number;
  amountCents: bigint;
  bucket: RentFollowupBucket;
};

export type RentFollowupReport = {
  asOf: string;
  currency: RentFollowupCurrency;
  rows: RentFollowupRow[];
  excludedOtherCurrencies: number;
  totalCents: bigint;
  overdueCents: bigint;
  dueNext7Cents: bigint;
  bucketTotals: Record<RentFollowupBucket, bigint>;
};

const bucketNames: Record<RentFollowupBucket, string> = {
  overdue: "Vadesi geçmiş",
  due_today_7: "Bugün – 7 gün",
  due_8_30: "8 – 30 gün",
  due_31_60: "31 – 60 gün",
  due_61_90: "61 – 90 gün",
  due_91_365: "91 – 365 gün",
  later: "365 günden sonra",
};
const zero = () => BigInt(0);
const validMoney = (value: string | number) => {
  // The RPC may encode PostgreSQL numeric as JSON number. Permit exactly
  // representable two-decimal values; reject unsafe or exponent notation.
  if (typeof value === "number" && (!Number.isFinite(value) ||
      !Number.isSafeInteger(Math.round(value * 100)) ||
      Math.abs(value * 100 - Math.round(value * 100)) > 0.000001)) {
    throw new Error("Kira tutarında kuruş hassasiyeti kaybı var.");
  }
  const text = String(value);
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) throw new Error("Kira alacağının tutarı geçersiz.");
  const cents = BigInt(match[1]) * BigInt(100) +
    BigInt((match[2] ?? "").padEnd(2, "0"));
  if (cents <= zero() || cents > BigInt("999999999999999")) {
    throw new Error("Kira alacağının pozitif kuruş tutarı geçersiz.");
  }
  return cents;
};

const safeText = (value: string, label: string) => {
  if (typeof value !== "string" || !value.trim() ||
      value.length > 250 || /[\u0000-\u001f\u007f]/u.test(value)) {
    throw new Error(label + " alanı geçersiz.");
  }
  return value;
};

const dayDifference = (date: string, asOf: string) =>
  Math.round((Date.parse(date + "T00:00:00Z") -
    Date.parse(asOf + "T00:00:00Z")) / 86_400_000);

const csvCell = (value: string) => {
  const safe = /^[\s\u0000-\u001f]*[=+\-@]/u.test(value)
    ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
};

/**
 * Read-only manual follow-up from authorized open-rent RPC rows.
 * This function does not grant access, create a debt, send messages,
 * confirm payment or post a collection. The caller must supply only
 * records from a server-authorized, company-scoped RPC response.
 */
export function buildRentFollowupReport(
  source: RentFollowupSource[],
  asOf: string,
  currency: RentFollowupCurrency,
): RentFollowupReport {
  if (!isValidIsoDate(asOf) || !currencies.includes(currency)) {
    throw new Error("Kira takip raporunun tarihi veya para birimi geçersiz.");
  }
  if (!Array.isArray(source) || source.length > 5000) {
    throw new Error("Kira alacak listesi boyut sınırını aşıyor.");
  }
  const bucketTotals: Record<RentFollowupBucket, bigint> = {
    overdue: zero(), due_today_7: zero(), due_8_30: zero(),
    due_31_60: zero(), due_61_90: zero(),
    due_91_365: zero(), later: zero(),
  };
  const rows: RentFollowupRow[] = [];
  const seen = new Set<string>();
  let excludedOtherCurrencies = 0;
  let totalCents = zero();

  for (const sourceRow of source) {
    if (!currencies.includes(sourceRow.currency as RentFollowupCurrency)) {
      throw new Error("Açık kira alacağında tanımsız para birimi var.");
    }
    if (sourceRow.currency !== currency) {
      excludedOtherCurrencies++;
      continue;
    }
    const accrualId = safeText(sourceRow.accrual_id, "Tahakkuk kimliği");
    if (seen.has(accrualId)) throw new Error("Mükerrer açık kira tahakkuku.");
    seen.add(accrualId);
    const tenantName = safeText(sourceRow.tenant_name, "Kiracı");
    const propertyName = safeText(sourceRow.property_name, "Taşınmaz");
    if (!isValidIsoDate(sourceRow.due_date)) {
      throw new Error("Açık kira alacağının vadesi geçersiz.");
    }
    const amountCents = validMoney(sourceRow.remaining_amount);
    const daysToDue = dayDifference(sourceRow.due_date, asOf);
    const bucket: RentFollowupBucket = daysToDue < 0 ? "overdue"
      : daysToDue <= 7 ? "due_today_7"
      : daysToDue <= 30 ? "due_8_30"
      : daysToDue <= 60 ? "due_31_60"
      : daysToDue <= 90 ? "due_61_90"
      : daysToDue <= 365 ? "due_91_365" : "later";
    bucketTotals[bucket] += amountCents;
    totalCents += amountCents;
    rows.push({
      accrualId, tenantName, propertyName,
      dueDate: sourceRow.due_date, daysToDue, amountCents, bucket,
    });
  }
  rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate) ||
    a.accrualId.localeCompare(b.accrualId));
  return {
    asOf, currency, rows, excludedOtherCurrencies, totalCents,
    overdueCents: bucketTotals.overdue,
    dueNext7Cents: bucketTotals.due_today_7,
    bucketTotals,
  };
}

/**
 * Export only late and next-7-day items, with explicit manual/unverified labels.
 * Does not infer bank verification, interest, legal action or payment requests.
 */
export function exportRentFollowupCsv(report: RentFollowupReport): string {
  if (!currencies.includes(report.currency) || !isValidIsoDate(report.asOf)) {
    throw new Error("Kira takip raporunun kapsamı geçersiz.");
  }
  const bucketTotals: Record<RentFollowupBucket, bigint> = {
    overdue: zero(), due_today_7: zero(), due_8_30: zero(),
    due_31_60: zero(), due_61_90: zero(),
    due_91_365: zero(), later: zero(),
  };
  let total = zero();
  const seen = new Set<string>();
  const lines = [[
    "Tahakkuk", "Kiracı", "Taşınmaz", "Vade", "Kalan Gün",
    "Durum", "Para Birimi", "Kalan Brüt Kira", "Rapor Tarihi",
    "Tahsilat Teyidi", "Takip İşlemi",
  ].map(csvCell).join(";")];
  for (const row of report.rows) {
    if (!row.accrualId?.trim() || seen.has(row.accrualId) ||
        !isValidIsoDate(row.dueDate) ||
        row.daysToDue !== dayDifference(row.dueDate, report.asOf) ||
        typeof row.amountCents !== "bigint" || row.amountCents <= zero()) {
      throw new Error("Kira takip satırı değişmiş veya geçersiz.");
    }
    const expected: RentFollowupBucket = row.daysToDue < 0 ? "overdue"
      : row.daysToDue <= 7 ? "due_today_7"
      : row.daysToDue <= 30 ? "due_8_30"
      : row.daysToDue <= 60 ? "due_31_60"
      : row.daysToDue <= 90 ? "due_61_90"
      : row.daysToDue <= 365 ? "due_91_365" : "later";
    if (expected !== row.bucket) throw new Error("Kira vade dilimi değişmiş.");
    seen.add(row.accrualId);
    bucketTotals[row.bucket] += row.amountCents;
    total += row.amountCents;
    if (row.daysToDue > 7) continue;
    const amount = String(row.amountCents / BigInt(100)) + "." +
      String(row.amountCents % BigInt(100)).padStart(2, "0");
    lines.push([
      row.accrualId, row.tenantName, row.propertyName, row.dueDate,
      String(row.daysToDue), bucketNames[row.bucket], report.currency,
      amount, report.asOf, "BANKA TEYİDİ YOK", "HENÜZ PLANLANMADI",
    ].map(csvCell).join(";"));
  }
  if (total !== report.totalCents ||
      bucketTotals.overdue !== report.overdueCents ||
      bucketTotals.due_today_7 !== report.dueNext7Cents ||
      Object.keys(bucketTotals).some((key) =>
        bucketTotals[key as RentFollowupBucket] !==
          report.bucketTotals[key as RentFollowupBucket])) {
    throw new Error("Kira takip raporunun toplamları uyuşmuyor.");
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

/**
 * Full open-receivable maturity register, never a future rent forecast.
 * Verifies the full report using the manual follow-up validator first.
 */
export function exportRentMaturityCsv(report: RentFollowupReport): string {
  exportRentFollowupCsv(report);
  const headers = [
    "Tahakkuk", "Kiracı", "Taşınmaz", "Vade", "Kalan Gün",
    "Vade Dilimi", "Para Birimi", "Kalan Brüt Kira", "Rapor Tarihi",
    "Tahsilat Teyidi", "İşlem",
  ];
  const lines = [headers.map(csvCell).join(";")];
  for (const row of report.rows) {
    const amount = String(row.amountCents / BigInt(100)) + "." +
      String(row.amountCents % BigInt(100)).padStart(2, "0");
    lines.push([
      row.accrualId, row.tenantName, row.propertyName, row.dueDate,
      String(row.daysToDue), bucketNames[row.bucket], report.currency,
      amount, report.asOf, "BANKA TEYİDİ YOK", "MANUEL İNCELEME",
    ].map(csvCell).join(";"));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
