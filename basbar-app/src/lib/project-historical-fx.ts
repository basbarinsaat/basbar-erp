import {
  isValidIsoDate,
  historicalXmlUrl,
  parseTryCents,
  toForeignCents,
  type TcmbRates,
} from "./tcmb-fx.ts";

export type ProjectFxDocument = {
  id: string;
  date: string;
  reference: string;
  amount: string;
};

export type ProjectFxPayment = {
  id: string;
  date: string;
  reference: string;
  amount: string;
  kind: "bank" | "cash" | "cheque";
  clearedDate?: string | null;
};

export type HistoricalProjectEvent = {
  id: string;
  type: "cost" | "cash";
  date: string;
  reference: string;
  amountCents: bigint;
};

export type ConvertedProjectEvent = HistoricalProjectEvent & {
  rateDate: string;
  rateSourceUrl: string;
  usdRate: string;
  eurRate: string;
  usdCents: bigint;
  eurCents: bigint;
};

export type HistoricalProjectFxTotals = {
  costTryCents: bigint;
  costUsdCents: bigint;
  costEurCents: bigint;
  cashTryCents: bigint;
  cashUsdCents: bigint;
  cashEurCents: bigint;
  rows: ConvertedProjectEvent[];
  fallbackDays: string[];
};

function positiveAmount(text: string): bigint {
  const cents = parseTryCents(text);
  if (cents === null || cents <= BigInt(0)) {
    throw new Error("Geçersiz TL tutarı.");
  }
  return cents;
}

function validateDate(date: string): void {
  if (!isValidIsoDate(date)) throw new Error("Geçersiz işlem tarihi.");
}

/**
 * A cost has its own economic date; bank/cash payments have actual payment date.
 * Issued cheques become cash events ONLY on the verified bank clearance date.
 * Advances (payments not allocated to a cost yet) are cash but NOT cost.
 *
 * Cost and cash are two DIFFERENT views of the same project. Never sum their
 * totals to represent project expenditure.
 */
export function collectHistoricalProjectEvents(
  documents: ProjectFxDocument[],
  payments: ProjectFxPayment[],
  asOf: string,
): HistoricalProjectEvent[] {
  validateDate(asOf);
  const events: HistoricalProjectEvent[] = [];
  const seen = new Set<string>();

  for (const doc of documents) {
    if (!doc.id?.trim() || !doc.reference?.trim()) {
      throw new Error("Maliyet kimliği veya referansı eksik.");
    }
    validateDate(doc.date);
    const key = "cost:" + doc.id;
    if (seen.has(key)) throw new Error("Tekrarlanan maliyet kaydı.");
    seen.add(key);
    const amountCents = positiveAmount(doc.amount);
    if (doc.date > asOf) continue;
    events.push({
      id: key,
      type: "cost",
      date: doc.date,
      reference: doc.reference,
      amountCents,
    });
  }

  for (const payment of payments) {
    if (!payment.id?.trim() || !payment.reference?.trim() ||
        !["bank", "cash", "cheque"].includes(payment.kind)) {
      throw new Error("Ödeme/çek kimliği, referansı veya türü geçersiz.");
    }
    validateDate(payment.date);
    const key = "cash:" + payment.id;
    if (seen.has(key)) throw new Error("Tekrarlanan ödeme/çek kaydı.");
    seen.add(key);
    const amountCents = positiveAmount(payment.amount);
    if (payment.clearedDate) {
      validateDate(payment.clearedDate);
      if (payment.clearedDate < payment.date) {
        throw new Error("Ödeme/çek kapanışı düzenleme tarihinden önce.");
      }
    }
    if (payment.date > asOf) continue;

    let realPaymentDate = payment.date;
    if (payment.kind === "cheque") {
      if (!payment.clearedDate || payment.clearedDate > asOf) continue;
      realPaymentDate = payment.clearedDate;
    }

    events.push({
      id: key,
      type: "cash",
      date: realPaymentDate,
      reference: payment.reference,
      amountCents,
    });
  }

  return events.sort((a, b) =>
    a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/**
 * A changed reference or transaction classification must invalidate the
 * displayed historical report, even if the nominal amount stays the same.
 */
export function historicalProjectFxSignature(
  events: HistoricalProjectEvent[],
  side: "buying" | "selling",
): string {
  if (side !== "buying" && side !== "selling") {
    throw new Error("Geçersiz TCMB kur yönü.");
  }
  return JSON.stringify(events.map((event) => [
    event.id, event.type, event.date, event.reference,
    event.amountCents.toString(),
  ])) + ":" + side;
}

/**
 * Computes each transaction's historical USD/EUR equivalent separately,
 * with half-cent rounding at each transaction. No spot-rate revaluation,
 * no FX balance, and no artificial supplier/customer liability is created.
 */
export function summarizeHistoricalProjectFx(
  events: HistoricalProjectEvent[],
  rates: Record<string, TcmbRates>,
  side: "buying" | "selling",
): HistoricalProjectFxTotals {
  if (side !== "buying" && side !== "selling") {
    throw new Error("Geçersiz TCMB kur yönü.");
  }
  const seenEventIds = new Set<string>();
  const summary: HistoricalProjectFxTotals = {
    costTryCents: BigInt(0),
    costUsdCents: BigInt(0),
    costEurCents: BigInt(0),
    cashTryCents: BigInt(0),
    cashUsdCents: BigInt(0),
    cashEurCents: BigInt(0),
    rows: [],
    fallbackDays: [],
  };

  for (const event of events) {
    if (!event.id?.trim() || !event.reference?.trim() ||
        (event.type !== "cost" && event.type !== "cash") ||
        typeof event.amountCents !== "bigint" ||
        event.amountCents <= BigInt(0)) {
      throw new Error("Tarihsel proje işlemi eksik veya geçersiz.");
    }
    if (seenEventIds.has(event.id)) throw new Error("Mükerrer tarihsel proje işlemi.");
    seenEventIds.add(event.id);
    validateDate(event.date);
    const publication = rates[event.date];
    if (!publication ||
      publication.source !== "TCMB" ||
      publication.requestedDate !== event.date ||
      !isValidIsoDate(publication.rateDate) ||
      publication.rateDate > event.date ||
      (Date.parse(event.date + "T00:00:00Z") -
        Date.parse(publication.rateDate + "T00:00:00Z")) / 86_400_000 > 10 ||
      !publication.currencies?.USD ||
      !publication.currencies?.EUR ||
      publication.url !== historicalXmlUrl(publication.rateDate)) {
      throw new Error(event.date + " için doğrulanmış TCMB bülteni bulunamadı.");
    }

    const usdRate = publication.currencies.USD[side];
    const eurRate = publication.currencies.EUR[side];
    const usdCents = toForeignCents(
      event.amountCents, usdRate, publication.currencies.USD.unit);
    const eurCents = toForeignCents(
      event.amountCents, eurRate, publication.currencies.EUR.unit);

    summary.rows.push({
      ...event,
      rateDate: publication.rateDate,
      rateSourceUrl: publication.url,
      usdRate,
      eurRate,
      usdCents,
      eurCents,
    });

    if (publication.rateDate !== event.date &&
      !summary.fallbackDays.includes(event.date)) {
      summary.fallbackDays.push(event.date);
    }
    if (event.type === "cost") {
      summary.costTryCents += event.amountCents;
      summary.costUsdCents += usdCents;
      summary.costEurCents += eurCents;
    } else {
      summary.cashTryCents += event.amountCents;
      summary.cashUsdCents += usdCents;
      summary.cashEurCents += eurCents;
    }
  }

  return summary;
}
