type Currency = "TRY" | "USD" | "EUR";
export type Doc = {
  id: string;
  company_id: string;
  project_id: string;
  kind: "invoice" | "approved_work" | "cash_expense";
  document_date: string;
  reference: string;
  description: string;
  currency: Currency;
  amount: string;
};
export type Payment = {
  id: string;
  company_id: string;
  project_id: string;
  document_id: string | null;
  kind: "bank" | "cash" | "cheque";
  issue_date: string;
  due_date: string | null;
  cleared_date: string | null;
  reference: string;
  currency: Currency;
  amount: string;
};
export const validDay = (s: unknown): s is string => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === s;
};
export function cents(value: unknown): bigint {
  if (
    typeof value !== "string" ||
    !/^(0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(value)
  )
    throw Error("Maliyet tutarı doğrulanamadı.");
  const [integer, fraction = ""] = value.split(".");
  const result =
    BigInt(integer) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
  if (result <= BigInt(0))
    throw Error("Sıfır veya negatif proje tutarı kabul edilemez.");
  return result;
}
type Summary = {
  documents: number;
  payments: number;
  committed: bigint;
  cashOut: bigint;
  pendingCheque: bigint;
  unlinkedPayments: number;
  warnings: string[];
};
export function summarize(
  documents: Doc[],
  payments: Payment[],
  company: string,
  project: string,
  currency: Currency,
  asOf: string,
): Summary {
  if (!validDay(asOf)) throw Error("Geçersiz rapor tarihi.");
  const refs = new Set<string>(),
    paymentRefs = new Set<string>(),
    docIds = new Set<string>();
  let committed = BigInt(0),
    cashOut = BigInt(0),
    pendingCheque = BigInt(0),
    docCount = 0,
    paymentCount = 0,
    unlinkedPayments = 0;
  const warnings: string[] = [];
  for (const d of documents) {
    if (
      d.company_id !== company ||
      d.project_id !== project ||
      d.currency !== currency ||
      !["invoice", "approved_work", "cash_expense"].includes(d.kind) ||
      !validDay(d.document_date) ||
      typeof d.reference !== "string" ||
      !d.reference.trim() ||
      refs.has(d.reference.trim()) ||
      docIds.has(d.id) ||
      !d.description?.trim()
    )
      throw Error("Maliyet belgesi referansı, türü veya kapsamı tutarsız.");
    refs.add(d.reference.trim());
    docIds.add(d.id);
    const value = cents(d.amount);
    if (d.document_date <= asOf) {
      committed += value;
      docCount++;
    }
  }
  for (const p of payments) {
    if (
      p.company_id !== company ||
      p.project_id !== project ||
      p.currency !== currency ||
      !["bank", "cash", "cheque"].includes(p.kind) ||
      !validDay(p.issue_date) ||
      typeof p.reference !== "string" ||
      !p.reference.trim() ||
      paymentRefs.has(p.reference.trim()) ||
      (p.document_id !== null && !docIds.has(p.document_id)) ||
      (p.kind === "cheque" &&
        (!validDay(p.due_date) || p.due_date < p.issue_date)) ||
      (p.cleared_date !== null &&
        (!validDay(p.cleared_date) || p.cleared_date < p.issue_date))
    )
      throw Error(
        "Ödeme/çek referansı, belge bağlantısı veya tarihi geçersiz.",
      );
    paymentRefs.add(p.reference.trim());
    const value = cents(p.amount);
    if (p.issue_date > asOf) continue;
    paymentCount++;
    if (p.document_id === null) unlinkedPayments++;
    if (
      p.kind === "cheque" &&
      (p.cleared_date === null || p.cleared_date > asOf)
    ) {
      pendingCheque += value;
    } else {
      cashOut += value;
    }
  }
  if (unlinkedPayments)
    warnings.push("Belgeye bağlı olmayan avans/ödemeler mevcut.");
  return {
    documents: docCount,
    payments: paymentCount,
    committed,
    cashOut,
    pendingCheque,
    unlinkedPayments,
    warnings,
  };
}

export function paymentState(p: Payment, asOf: string) {
  if (p.issue_date > asOf) return "Henüz düzenlenmedi";
  if (p.kind !== "cheque") return "Ödendi";
  if (p.cleared_date && p.cleared_date <= asOf)
    return "Bankadan ödendi · " + p.cleared_date;
  return p.due_date && p.due_date < asOf ? "Vadesi geçti" : "Açık";
}
