import { isValidIsoDate } from "./tcmb-fx.ts";

export type InvoiceOverviewItem = {
  id: string;
  number: string;
  account_code: string;
  party_name: string;
  kind: "customer" | "supplier";
  issue_date: string;
  due_date: string;
  amount: string;
  allocated: string;
  remaining: string;
  status: "open" | "overdue" | "settled" | "reversed";
  source_reference: string;
};
export type InvoiceOverviewSource = {
  id: string;
  account_code: string;
  party_name: string;
  kind: "customer" | "supplier";
  entry_date: string;
  source_reference: string;
};
export type InvoiceOverview = {
  source_row_limit?: number;
  can_edit: boolean;
  invoices: InvoiceOverviewItem[];
  invoice_sources: (InvoiceOverviewSource & { amount: string })[];
  payment_sources: (InvoiceOverviewSource & { available: string })[];
};

const legacySourceLimit = 100;
const verifiedSourceLimit = 20000;
const money = (value: unknown): bigint => {
  if (typeof value !== "string") {
    throw new Error("Fatura tutarı geçerli SQL numeric metni değil.");
  }
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) throw new Error("Fatura tutarı negatif veya hatalı kuruş.");
  const cents = BigInt(match[1]) * BigInt(100) +
    BigInt((match[2] ?? "").padEnd(2, "0"));
  if (cents > BigInt("999999999999999999")) {
    throw new Error("Fatura tutarı güvenli sınırı aşıyor.");
  }
  return cents;
};
const validText = (s: unknown, max=180): s is string =>
  typeof s === "string" && !!s.trim() && s.length <= max &&
  !/[\u0000-\u001f\u007f]/u.test(s);
const isParty = (k: unknown) => k === "customer" || k === "supplier";

export function validateFinanceInvoiceOverview(raw: unknown): InvoiceOverview {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Fatura liste kaynağı geçersiz.");
  }
  const o = raw as Partial<InvoiceOverview>;
  if (typeof o.can_edit !== "boolean" ||
      !Array.isArray(o.invoices) ||
      !Array.isArray(o.invoice_sources) ||
      !Array.isArray(o.payment_sources)) {
    throw new Error("Fatura kaynak listesinin alanları eksik.");
  }
  // Rolling migration protection: old production servers still cap each
  // array at 100. Only the verified new server explicitly advertises 20000.
  // Missing marker must NEVER turn a truncated 100-row response into cash.
  if (o.source_row_limit !== undefined &&
      o.source_row_limit !== verifiedSourceLimit) {
    throw new Error("Fatura veri kaynağı sunucu sürümü tanınmıyor.");
  }
  const cap = o.source_row_limit === verifiedSourceLimit
    ? verifiedSourceLimit : legacySourceLimit;
  if ([o.invoices,o.invoice_sources,o.payment_sources].some(
    (rows) => rows.length >= cap)) {
    throw new Error(
      "Fatura/mahsup kaynağı " + cap + " kayıt sınırına ulaştı. Tam veri " +
      "alınmadan kayıt veya mahsup işlemi yapılamaz.",
    );
  }

  const seenInvoices = new Set<string>();
  for (const row of o.invoices) {
    if (!row || !validText(row.id,128) || seenInvoices.has(row.id) ||
        !validText(row.number,120) || !validText(row.account_code,64) ||
        !validText(row.party_name) || !isParty(row.kind) ||
        !isValidIsoDate(row.issue_date) || !isValidIsoDate(row.due_date) ||
        row.due_date < row.issue_date ||
        !validText(row.source_reference,180) ||
        !["open","overdue","settled","reversed"].includes(row.status)) {
      throw new Error("Fatura kimliği, cari tarafı veya tarih bilgileri geçersiz.");
    }
    seenInvoices.add(row.id);
    const amount = money(row.amount);
    const allocated = money(row.allocated);
    const remaining = money(row.remaining);
    if (amount <= BigInt(0) || allocated > amount ||
        (row.status !== "reversed" && allocated + remaining !== amount) ||
        (row.status === "reversed" && remaining !== BigInt(0)) ||
        (row.status === "settled" && remaining !== BigInt(0)) ||
        ((row.status === "open" || row.status === "overdue") &&
          remaining === BigInt(0))) {
      throw new Error("Fatura nominal, mahsup veya kalan bakiyesi tutarsız.");
    }
  }

  for (const [sources, field] of [
    [o.invoice_sources,"amount"],
    [o.payment_sources,"available"],
  ] as const) {
    const seen = new Set<string>();
    for (const row of sources) {
      if (!row || !validText(row.id,128) ||
          !validText(row.account_code,64) ||
          !validText(row.party_name) || !isParty(row.kind) ||
          !isValidIsoDate(row.entry_date) ||
          !validText(row.source_reference) ||
          seen.has(row.id + "|" + row.account_code) ||
          money(field === "amount"
            ? ("amount" in row ? row.amount : undefined)
            : ("available" in row ? row.available : undefined)) <= BigInt(0)) {
        throw new Error("Fatura veya tahsilat kaynak satırı eksik/mükerrer.");
      }
      seen.add(row.id + "|" + row.account_code);
    }
  }
  return o as InvoiceOverview;
}

export function summarizeCounterpartyOpenInvoices(
  invoices: readonly InvoiceOverviewItem[],
  party: { code: string; kind: InvoiceOverviewItem["kind"] },
) {
  const rows = invoices.filter((invoice) =>
    invoice.account_code === party.code &&
    (invoice.status === "open" || invoice.status === "overdue"),
  );
  let totalCents = BigInt(0);
  let overdueCents = BigInt(0);

  for (const invoice of rows) {
    if (invoice.kind !== party.kind) {
      throw new Error("Cari hesap türü ile açık fatura kaynağı uyuşmuyor.");
    }
    const remaining = money(invoice.remaining);
    totalCents += remaining;
    if (invoice.status === "overdue") overdueCents += remaining;
  }

  rows.sort((left, right) => left.due_date.localeCompare(right.due_date) ||
    left.id.localeCompare(right.id));
  return { rows, totalCents, overdueCents };
}

// Bir faturaya yalnızca aynı hesap ve cari türündeki ödeme fişi bağlanabilir.
// Bu bir kullanıcı deneyimi filtresidir; nihai yetki ve mahsup doğrulaması
// sunucunun company_id / account_code / kind kontrollerinde kalmalıdır.
export function eligibleInvoicePaymentSources(
  invoice: Pick<InvoiceOverviewItem, "account_code" | "kind">,
  sources: readonly (InvoiceOverviewSource & { available: string })[],
) {
  return sources.filter((source) =>
    source.account_code === invoice.account_code && source.kind === invoice.kind,
  );
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function prepareInvoiceSourceReversal(
  invoice: Pick<InvoiceOverviewItem, "id" | "allocated" | "status">,
  companyId: string,
  currency: string,
  reasonInput: string,
  confirmed: boolean,
) {
  const reason = reasonInput.trim();
  const reasonLength = Array.from(reason).length;
  if (!confirmed || reasonLength < 1 || reasonLength > 500 ||
      !uuid.test(companyId) || !uuid.test(invoice.id) || !["TRY", "USD", "EUR"].includes(currency) ||
      !["open", "overdue", "settled"].includes(invoice.status)) {
    throw new Error("Ters kayıt için geçerli fatura, gerekçe ve açık onay gerekli.");
  }
  money(invoice.allocated);
  return {
    p_company_id: companyId,
    p_invoice_id: invoice.id,
    p_currency: currency,
    p_expected_allocated: invoice.allocated,
    p_reason: reason,
  };
}
