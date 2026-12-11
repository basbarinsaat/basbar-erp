export type CurrencyCode = "USD" | "EUR";

export type TcmbRate = {
  buying: string;
  selling: string;
  unit: number;
};

export type TcmbRates = {
  requestedDate: string;
  rateDate: string;
  source: "TCMB";
  url: string;
  currencies: Record<CurrencyCode, TcmbRate>;
};

export function isValidIsoDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const time = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 10) === date;
}

export function previousIsoDay(date: string): string {
  if (!isValidIsoDate(date)) throw new Error("Geçersiz tarih");
  return new Date(Date.parse(date + "T00:00:00Z") - 86_400_000)
    .toISOString().slice(0, 10);
}

export function historicalXmlUrl(date: string): string {
  if (!isValidIsoDate(date)) throw new Error("Geçersiz tarih");
  const [year, month, day] = date.split("-");
  return "https://www.tcmb.gov.tr/kurlar/" + year + month +
    "/" + day + month + year + ".xml";
}

export function parseTcmbXml(
  xml: string,
  expectedDate: string,
): Record<CurrencyCode, TcmbRate> {
  if (!isValidIsoDate(expectedDate)) throw new Error("Geçersiz tarih");
  const rootDate = /<Tarih_Date\b[^>]*\bTarih=["'](\d{2})\.(\d{2})\.(\d{4})["'][^>]*>/.exec(xml);
  const documentDate = rootDate
    ? rootDate[3] + "-" + rootDate[2] + "-" + rootDate[1]
    : "";
  if (documentDate !== expectedDate) {
    throw new Error("TCMB bülten tarihi eşleşmiyor");
  }

  const rates = {} as Record<CurrencyCode, TcmbRate>;
  for (const code of ["USD", "EUR"] as const) {
    const match = xml.match(
      new RegExp('<Currency\\b[^>]*\\bKod=["\x27]' + code + '["\x27][^>]*>([\\s\\S]*?)<\\/Currency>'),
    );
    if (!match) throw new Error(code + " kuru bulunamadı");
    const text = match[1];
    const field = (name: string) => {
      const tag = new RegExp("<" + name + ">([^<]+)</" + name + ">");
      return tag.exec(text)?.[1]?.trim() ?? "";
    };
    const buying = field("ForexBuying");
    const selling = field("ForexSelling");
    const unit = Number(field("Unit"));
    if (!/^\d+(?:\.\d{1,6})?$/.test(buying) ||
        !/^\d+(?:\.\d{1,6})?$/.test(selling) ||
        !Number.isInteger(unit) || unit < 1 || unit > 1000 ||
        Number(buying) <= 0 || Number(selling) <= 0 ||
        Number(buying) > Number(selling)) {
      throw new Error(code + " kur bilgisi geçersiz");
    }
    rates[code] = { buying, selling, unit };
  }
  return rates;
}

/**
 * Never trust browser JSON type assertions as proof of a published rate.
 * Validate source provenance, bulletin date and both quoted sides before
 * a rate can affect a financial management report.
 */
export function validateTcmbRates(raw: unknown, requestedDate: string): TcmbRates {
  const record = (v: unknown): v is Record<string, unknown> =>
    v !== null && typeof v === "object" && !Array.isArray(v);
  const validRate = (v: unknown): v is string =>
    typeof v === "string" &&
    /^\\d+(?:\\.\\d{1,6})?$/.test(v) &&
    Number.isFinite(Number(v)) && Number(v) > 0;

  if (!isValidIsoDate(requestedDate) || !record(raw) ||
      raw.source !== "TCMB" || raw.requestedDate !== requestedDate ||
      typeof raw.rateDate !== "string" || !isValidIsoDate(raw.rateDate) ||
      raw.rateDate > requestedDate ||
      (Date.parse(requestedDate + "T00:00:00Z") -
        Date.parse(raw.rateDate + "T00:00:00Z")) / 86_400_000 > 10 ||
      raw.url !== historicalXmlUrl(raw.rateDate) ||
      !record(raw.currencies)) {
    throw new Error("TCMB bülteni kaynağı veya tarihi geçersiz.");
  }

  const currencies = {} as Record<CurrencyCode, TcmbRate>;
  for (const code of ["USD", "EUR"] as const) {
    const value = raw.currencies[code];
    if (!record(value) || !validRate(value.buying) ||
        !validRate(value.selling) ||
        Number(value.buying) > Number(value.selling) ||
        typeof value.unit !== "number" ||
        !Number.isInteger(value.unit) || value.unit < 1 || value.unit > 1000) {
      throw new Error(code + " TCMB kuru eksik veya geçersiz.");
    }
    currencies[code] = {
      buying: value.buying,
      selling: value.selling,
      unit: value.unit,
    };
  }
  return {
    requestedDate,
    rateDate: raw.rateDate,
    source: "TCMB",
    url: raw.url as string,
    currencies,
  };
}

/** TRY tutarını kuruş cinsinden kesin tamsayıya çevirir. */
export function parseTryCents(input: string): bigint | null {
  const text = input.trim();
  let normalized = text;
  if (/^-?\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(text)) {
    normalized = text.replaceAll(".", "").replace(",", ".");
  } else if (/^-?\d+(?:[.,]\d{1,2})?$/.test(text)) {
    normalized = text.replace(",", ".");
  } else {
    return null;
  }
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) return null;
  const minor = BigInt(match[2]) * BigInt(100) +
    BigInt((match[3] ?? "").padEnd(2, "0"));
  return match[1] ? -minor : minor;
}

/**
 * TCMB kuruyla TRY kuruşunu USD/EUR cent'e çevirir.
 * Finansal hesaplamada ikili kayan nokta kullanmaz; yarım cent yukarı yuvarlar.
 * TCMB kurları 1 veya daha fazla yabancı para birimi başına TL olarak verilir.
 */
export function toForeignCents(
  tryCents: bigint,
  rate: string,
  unit = 1,
): bigint {
  if (!/^\d+(?:\.\d{1,6})?$/.test(rate) ||
      !Number.isInteger(unit) || unit < 1 || unit > 1000) {
    throw new Error("Geçersiz döviz kuru");
  }
  const [whole, frac = ""] = rate.split(".");
  const scale = BigInt(10) ** BigInt(frac.length);
  const divisor = BigInt(whole) * scale + BigInt(frac || "0");
  if (divisor <= BigInt(0)) throw new Error("Geçersiz döviz kuru");
  const sign = tryCents < BigInt(0) ? -BigInt(1) : BigInt(1);
  const positive = tryCents < BigInt(0) ? -tryCents : tryCents;
  const numerator = positive * scale * BigInt(unit);
  return sign * ((numerator + divisor / BigInt(2)) / divisor);
}

export function formatCents(cents: bigint, currency: "TRY" | CurrencyCode) {
  const absolute = cents < BigInt(0) ? -cents : cents;
  const fraction = String(absolute % BigInt(100)).padStart(2, "0");
  const formatter = new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const rendered = formatter.formatToParts(absolute / BigInt(100))
    .map((part) => part.type === "fraction" ? fraction : part.value)
    .join("");
  return cents < BigInt(0) ? "-" + rendered : rendered;
}
