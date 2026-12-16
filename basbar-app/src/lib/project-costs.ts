import { isValidIsoDate, parseTryCents } from "./tcmb-fx.ts";

export type ProjectCostDocument = {
  id: string;
  date: string;
  reference: string;
  description: string;
  kind: "invoice" | "approved_work" | "cash_expense";
  amount: string;
};

export type ProjectCostPayment = {
  id: string;
  documentId: string | null;
  date: string;
  kind: "bank" | "cash" | "cheque";
  amount: string;
  dueDate?: string;
  clearedDate?: string | null;
  reference: string;
};

type DocumentRow = ProjectCostDocument & {
  amountCents: bigint;
  paidCents: bigint;
  pendingChequeCents: bigint;
  unpaidCents: bigint;
  unchequedCents: bigint;
  overpaidCents: bigint;
};

export type ProjectCostSummary = {
  committedCents: bigint;
  disbursedCents: bigint;
  documentSettledCents: bigint;
  advanceCents: bigint;
  outstandingCents: bigint;
  unpaidChequeCents: bigint;
  uncoveredCents: bigint;
  chequeDueNext90Cents: bigint;
  chequeOverdueCents: bigint;
  chequeDue0to7Cents: bigint;
  chequeDue8to30Cents: bigint;
  chequeDue31to60Cents: bigint;
  chequeDue61to90Cents: bigint;
  chequeDueAfter90Cents: bigint;
  overpaidCents: bigint;
  unmatchedCents: bigint;
  documents: DocumentRow[];
  warnings: string[];
};

function amountInCents(value: string): bigint {
  const amount = parseTryCents(value);
  if (amount === null || amount <= BigInt(0)) {
    throw new Error("Geçersiz veya sıfır tutarlı maliyet/ödeme.");
  }
  return amount;
}

function maxZero(value: bigint): bigint {
  return value < BigInt(0) ? BigInt(0) : value;
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(date + "T00:00:00Z") + days * 86_400_000)
    .toISOString().slice(0, 10);
}

/**
 * Sözleşmesel/tahakkuk eden maliyet, gerçek nakit çıkışı ve verilmiş ama
 * bankada ödenmemiş çek ayrı göstergelerdir.
 * Bu fonksiyon yalnız TRY tutarları kabul eder. USD/EUR'ya çevirmek için
 * her gerçek olayın kendi tarihindeki kur ile AYRI rapor üretilmelidir.
 */
export function summarizeProjectCosts(
  documents: ProjectCostDocument[],
  payments: ProjectCostPayment[],
  asOf: string,
): ProjectCostSummary {
  if (!isValidIsoDate(asOf)) throw new Error("Rapor tarihi geçersiz.");

  const warnings: string[] = [];
  const documentIds = new Set<string>();
  const documentReferences = new Set<string>();
  const activeDocuments = documents.filter((doc) => {
    if (!doc.id?.trim() || !doc.reference?.trim() ||
        !["invoice", "approved_work", "cash_expense"].includes(doc.kind) ||
        !isValidIsoDate(doc.date)) {
      throw new Error("Maliyet belgesi kimliği, türü veya tarihi geçersiz.");
    }
    if (documentIds.has(doc.id)) throw new Error("Maliyet kayıt kimliği tekrarlanıyor.");
    const documentReference = doc.reference.trim();
    if (documentReferences.has(documentReference)) {
      throw new Error("Maliyet belge numarası tekrarlanıyor.");
    }
    documentIds.add(doc.id);
    documentReferences.add(documentReference);
    amountInCents(doc.amount);
    return doc.date <= asOf;
  });

  const documentMap = new Map<string, DocumentRow>();
  for (const doc of activeDocuments) {
    if (documentMap.has(doc.id)) throw new Error("Maliyet kayıt kimliği tekrarlanıyor.");
    documentMap.set(doc.id, {
      ...doc,
      amountCents: amountInCents(doc.amount),
      paidCents: BigInt(0),
      pendingChequeCents: BigInt(0),
      unpaidCents: BigInt(0),
      unchequedCents: BigInt(0),
      overpaidCents: BigInt(0),
    });
  }

  let disbursedCents = BigInt(0);
  let documentSettledCents = BigInt(0);
  let advanceCents = BigInt(0);
  let unpaidChequeCents = BigInt(0);
  let chequeDueNext90Cents = BigInt(0);
  let chequeOverdueCents = BigInt(0);
  let chequeDue0to7Cents = BigInt(0);
  let chequeDue8to30Cents = BigInt(0);
  let chequeDue31to60Cents = BigInt(0);
  let chequeDue61to90Cents = BigInt(0);
  let chequeDueAfter90Cents = BigInt(0);
  let unmatchedCents = BigInt(0);
  const seenPaymentIds = new Set<string>();
  const paymentReferences = new Set<string>();

  for (const payment of payments) {
    if (!payment.id?.trim() || !payment.reference?.trim() ||
        !["bank", "cash", "cheque"].includes(payment.kind) ||
        !isValidIsoDate(payment.date)) {
      throw new Error("Ödeme kimliği, türü veya tarihi geçersiz.");
    }
    if (seenPaymentIds.has(payment.id)) throw new Error("Ödeme kimliği tekrarlanıyor.");
    const paymentReference = payment.reference.trim();
    if (paymentReferences.has(paymentReference)) {
      throw new Error("Ödeme veya çek referansı tekrarlanıyor.");
    }
    seenPaymentIds.add(payment.id);
    paymentReferences.add(paymentReference);
    const cents = amountInCents(payment.amount);
    if (payment.kind === "cheque") {
      if (!payment.dueDate || !isValidIsoDate(payment.dueDate) ||
          payment.dueDate < payment.date) {
        throw new Error("Çek vade tarihi geçersiz.");
      }
    }
    if (payment.clearedDate &&
        (!isValidIsoDate(payment.clearedDate) ||
          payment.clearedDate < payment.date)) {
      throw new Error("Ödeme/çek kapanış tarihi geçersiz.");
    }
    if (payment.date > asOf) continue;
    const doc = payment.documentId
      ? documentMap.get(payment.documentId)
      : undefined;

    if (payment.kind === "cheque") {
      // Retain the local narrowing after the up-front validation; TypeScript
      // cannot carry the optional dueDate guard across both branches.
      const dueDate = payment.dueDate;
      if (!dueDate) throw new Error("Çek vade tarihi geçersiz.");
      if (!payment.clearedDate || payment.clearedDate > asOf) {
        unpaidChequeCents += cents;
        if (dueDate < asOf) {
          chequeOverdueCents += cents;
        } else if (dueDate <= addDays(asOf, 7)) {
          chequeDue0to7Cents += cents;
          chequeDueNext90Cents += cents;
        } else if (dueDate <= addDays(asOf, 30)) {
          chequeDue8to30Cents += cents;
          chequeDueNext90Cents += cents;
        } else if (dueDate <= addDays(asOf, 60)) {
          chequeDue31to60Cents += cents;
          chequeDueNext90Cents += cents;
        } else if (dueDate <= addDays(asOf, 90)) {
          chequeDue61to90Cents += cents;
          chequeDueNext90Cents += cents;
        } else {
          chequeDueAfter90Cents += cents;
        }
        if (doc) doc.pendingChequeCents += cents;
        else warnings.push("Kaynağa eşleşmemiş bekleyen çek: " + payment.reference);
        continue;
      }
    }

    // Banka/kasa ödemesi belge girişinden bağımsız biçimde nakit çıkışıdır;
    // çek ise SADECE bankaca ödendiğinde nakit çıkışına dönüşür.
    disbursedCents += cents;
    if (doc) {
      doc.paidCents += cents;
      documentSettledCents += cents;
    } else if (payment.documentId === null) {
      advanceCents += cents;
    } else {
      unmatchedCents += cents;
      warnings.push("Eşleşmeyen ödeme belgesi: " + payment.reference);
    }
  }

  let committedCents = BigInt(0);
  let outstandingCents = BigInt(0);
  let uncoveredCents = BigInt(0);
  let overpaidCents = BigInt(0);
  for (const doc of documentMap.values()) {
    committedCents += doc.amountCents;
    doc.unpaidCents = maxZero(doc.amountCents - doc.paidCents);
    doc.unchequedCents = maxZero(doc.unpaidCents - doc.pendingChequeCents);
    doc.overpaidCents = maxZero(doc.paidCents - doc.amountCents);
    outstandingCents += doc.unpaidCents;
    uncoveredCents += doc.unchequedCents;
    overpaidCents += doc.overpaidCents;
    if (doc.pendingChequeCents > doc.unpaidCents) {
      warnings.push("Bekleyen çek maliyet bakiyesini aşıyor: " + doc.reference);
    }
    if (doc.overpaidCents > BigInt(0)) {
      warnings.push("Ödeme maliyet tutarını aşıyor: " + doc.reference);
    }
  }

  return {
    committedCents,
    disbursedCents,
    documentSettledCents,
    advanceCents,
    outstandingCents,
    unpaidChequeCents,
    uncoveredCents,
    chequeDueNext90Cents,
    chequeOverdueCents,
    chequeDue0to7Cents,
    chequeDue8to30Cents,
    chequeDue31to60Cents,
    chequeDue61to90Cents,
    chequeDueAfter90Cents,
    overpaidCents,
    unmatchedCents,
    documents: [...documentMap.values()],
    warnings,
  };
}
