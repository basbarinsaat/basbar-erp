import { isValidIsoDate, parseTryCents } from "./tcmb-fx.ts";

export type PropertyInvestmentSourceRow = {
  id: string;
  code: string;
  name: string;
  acquisition_cost: string | null;
  book_value: string | null;
  market_value: string | null;
  valuation_date: string | null;
  annual_rent: string | null;
  gross_yield: string | null;
  gross_payback_years: string | null;
  appreciation: string | null;
  monthly_vacancy_cost: string | null;
  portfolio_share: string | null;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const numeric = /^-?\d{1,16}(?:\.\d{1,2})?$/;
const fields = [
  "acquisition_cost", "book_value", "market_value",
  "annual_rent", "appreciation", "monthly_vacancy_cost",
] as const;
const ratios = [
  "gross_yield", "gross_payback_years", "portfolio_share",
] as const;

function money(value: unknown, allowNegative = false): bigint | null {
  if (value === null) return null;
  if (typeof value !== "string" || !numeric.test(value)) {
    throw new Error("Taşınmaz yatırım raporunda geçersiz para tutarı.");
  }
  const cents = parseTryCents(value);
  if (cents === null || (!allowNegative && cents < BigInt(0))) {
    throw new Error("Taşınmaz yatırım raporunda geçersiz para tutarı.");
  }
  return cents;
}
function percentage(value: unknown): bigint | null {
  if (value === null) return null;
  if (typeof value !== "string" || !numeric.test(value)) {
    throw new Error("Taşınmaz yatırım raporunda geçersiz oran.");
  }
  return parseTryCents(value);
}
function roundedRatio(numerator: bigint, denominator: bigint, factor: bigint): bigint {
  if (denominator <= BigInt(0)) throw new Error("Sıfır paydalı yatırım oranı.");
  const product = numerator * factor * BigInt(100);
  const sign = product < BigInt(0) ? -BigInt(1) : BigInt(1);
  const positive = product < BigInt(0) ? -product : product;
  return sign * ((positive * BigInt(2) + denominator) / (denominator * BigInt(2)));
}
function assertRatio(actual: bigint | null, expected: bigint | null) {
  if (actual !== expected) throw new Error("Taşınmaz yatırım raporunun hesaplanan oranı tutarsız.");
}

/** Validate every source and calculated measure; no synthetic zeroes for missing data. */
export function validatePropertyInvestmentRows(
  raw: unknown,
  todayIstanbul: string,
): PropertyInvestmentSourceRow[] {
  if (!Array.isArray(raw) || raw.length > 20_000 || !isValidIsoDate(todayIstanbul)) {
    throw new Error("Taşınmaz yatırım raporunda eksik veya aşırı büyük kaynak.");
  }
  const seenIds = new Set<string>();
  const seenCodes = new Set<string>();
  const amounts: Array<Record<(typeof fields)[number], bigint | null>> = [];
  const parsedShares: Array<bigint | null> = [];
  for (const value of raw) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Taşınmaz yatırım raporu kayıt biçimi geçersiz.");
    }
    const row = value as PropertyInvestmentSourceRow;
    if (typeof row.id !== "string" || !uuid.test(row.id) ||
        typeof row.code !== "string" || !row.code.trim() ||
        typeof row.name !== "string" || !row.name.trim() ||
        seenIds.has(row.id) || seenCodes.has(row.code) ||
        (row.valuation_date !== null &&
          (typeof row.valuation_date !== "string" ||
            !isValidIsoDate(row.valuation_date) ||
            row.valuation_date > todayIstanbul))) {
      throw new Error("Taşınmaz yatırım raporunda yanlış kimlik veya değerleme tarihi.");
    }
    seenIds.add(row.id);
    seenCodes.add(row.code);
    const item = {} as Record<(typeof fields)[number], bigint | null>;
    for (const field of fields) {
      item[field] = money(row[field], field === "appreciation");
    }
    const parsed = {} as Record<(typeof ratios)[number], bigint | null>;
    for (const field of ratios) {
      parsed[field] = percentage(row[field]);
      if (parsed[field] !== null && parsed[field]! < BigInt(0)) {
        throw new Error("Taşınmaz yatırım oranı negatif olamaz.");
      }
    }
    const { acquisition_cost: cost, market_value: market,
      annual_rent: annual, appreciation } = item;
    const expectedAppreciation =
      market === null || cost === null ? null : market - cost;
    if (appreciation !== expectedAppreciation) {
      throw new Error("Taşınmaz değer artışı alış ve piyasa değerleriyle uyuşmuyor.");
    }
    assertRatio(parsed.gross_yield,
      annual === null || market === null || market === BigInt(0)
        ? null : roundedRatio(annual, market, BigInt(100)));
    assertRatio(parsed.gross_payback_years,
      cost === null || annual === null || annual === BigInt(0)
        ? null : roundedRatio(cost, annual, BigInt(1)));
    amounts.push(item);
    parsedShares.push(parsed.portfolio_share);
  }

  const completePortfolio = amounts.every((item) => item.market_value !== null);
  const totalMarket = amounts.reduce((sum, item) =>
    sum + (item.market_value ?? BigInt(0)), BigInt(0));
  for (let i = 0; i < amounts.length; i++) {
    const expectedShare =
      !completePortfolio || totalMarket === BigInt(0)
        ? null
        : roundedRatio(amounts[i].market_value!, totalMarket, BigInt(100));
    assertRatio(parsedShares[i], expectedShare);
  }
  return raw as PropertyInvestmentSourceRow[];
}
