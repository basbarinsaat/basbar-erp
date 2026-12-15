"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";
import { formatDecimalCurrency } from "../lib/rent-receivable-horizons";
import { createClient } from "../lib/supabase/client";
import { requireFinanceWriteReceipt } from "../lib/financial-write-receipt";
import {
  eligibleInvoicePaymentSources,
  prepareInvoiceSourceReversal,
  validateFinanceInvoiceOverview,
} from "../lib/finance-invoice-validation";
import { parseTryCents } from "../lib/tcmb-fx";

type PartyKind = "customer" | "supplier";

type Invoice = {
  id: string;
  number: string;
  account_code: string;
  party_name: string;
  kind: PartyKind;
  issue_date: string;
  due_date: string;
  amount: string;
  allocated: string;
  remaining: string;
  status: "open" | "overdue" | "settled" | "reversed";
  source_reference: string;
};

type Source = {
  id: string;
  account_code: string;
  party_name: string;
  kind: PartyKind;
  entry_date: string;
  source_reference: string;
};

type InvoiceSource = Source & { amount: string };
type PaymentSource = Source & { available: string };

type Report = {
  can_edit: boolean;
  invoices: Invoice[];
  invoice_sources: InvoiceSource[];
  payment_sources: PaymentSource[];
};

const invoiceTypes = {
  customer: "Satış",
  supplier: "Alış",
} as const;

const invoiceStatuses = {
  open: "Açık",
  overdue: "Vadesi geçmiş",
  settled: "Kapandı",
  reversed: "Ters kayıt",
} as const;

const dateFormat = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "short",
  timeZone: "Europe/Istanbul",
});

const inputStyle = "rounded-lg border p-2";
const primaryButton =
  "rounded-lg bg-slate-900 p-2 text-white disabled:opacity-60";

function displayDate(date: string) {
  return dateFormat.format(new Date(date + "T00:00:00Z"));
}

function invoiceSourceKey(source: InvoiceSource) {
  return source.id + ":" + source.account_code;
}

function paymentScope(source: Pick<Source, "kind" | "account_code">) {
  return source.kind + ":" + source.account_code;
}

function normalizeAmount(input: string) {
  const raw = input.trim();
  const grouped = /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(raw);
  const value = (grouped ? raw.replaceAll(".", "") : raw).replace(",", ".");
  const match = /^(\d{1,16})(?:\.(\d{1,2}))?$/.exec(value);
  if (!match || !/[1-9]/.test(value)) return null;
  return BigInt(match[1]).toString() + "." + (match[2] ?? "").padEnd(2, "0");
}

function InvoiceForm({
  sources,
  currency,
  saving,
  onSubmit,
}: {
  sources: InvoiceSource[];
  currency: string;
  saving: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [selection, setSelection] = useState("");
  const source = sources.find((item) => invoiceSourceKey(item) === selection);

  if (!sources.length) {
    return (
      <p>
        Bu para biriminde fatura kaydına uygun kesinleşmiş cari fiş bulunmuyor.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold">Fatura takip kaydı</h3>
      <fieldset
        disabled={saving}
        className="grid items-end gap-3 md:grid-cols-2"
      >
        <label className="grid gap-1 md:col-span-2">
          Fatura kaynağı
          <select
            name="source"
            required
            className={inputStyle}
            value={selection}
            onChange={(event) => setSelection(event.target.value)}
          >
            <option value="">Cari fiş seçin</option>
            {sources.map((item) => (
              <option
                key={invoiceSourceKey(item)}
                value={invoiceSourceKey(item)}
              >
                {item.source_reference} · {item.account_code} ·{" "}
                {item.party_name} ·{" "}
                {formatDecimalCurrency(item.amount, currency)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          Fatura numarası
          <input
            name="number"
            required
            maxLength={120}
            className={inputStyle}
          />
        </label>
        <label className="grid gap-1">
          Vade tarihi
          <input
            name="dueDate"
            type="date"
            required
            min={source?.entry_date}
            className={inputStyle}
          />
        </label>
        {source && (
          <p className="text-sm text-slate-600">
            {invoiceTypes[source.kind]} · Fiş tarihi{" "}
            {displayDate(source.entry_date)}
          </p>
        )}
        <button type="submit" disabled={!source} className={primaryButton}>
          {saving ? "Kaydediliyor…" : "Faturayı kaydet"}
        </button>
      </fieldset>
    </form>
  );
}

function PaymentForm({
  invoice,
  sources,
  currency,
  saving,
  onSubmit,
  onCancel,
}: {
  invoice: Invoice;
  sources: PaymentSource[];
  currency: string;
  saving: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold">Ödeme bağla · {invoice.number}</h3>
      <p className="text-sm text-slate-600">
        Kalan tutar {formatDecimalCurrency(invoice.remaining, currency)}
      </p>
      <fieldset
        disabled={saving}
        className="grid items-end gap-3 md:grid-cols-2"
      >
        <label className="grid gap-1 md:col-span-2">
          Ödeme kaynağı
          <select
            name="payment"
            required
            defaultValue=""
            className={inputStyle}
          >
            <option value="">Ödeme fişi seçin</option>
            {sources.map((item) => (
              <option key={item.id} value={item.id}>
                {item.source_reference} · {displayDate(item.entry_date)} ·
                Kullanılabilir {formatDecimalCurrency(item.available, currency)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          Mahsup tutarı
          <input
            name="amount"
            required
            inputMode="decimal"
            maxLength={24}
            className={inputStyle}
          />
        </label>
        <div className="flex gap-2">
          <button type="submit" className={primaryButton}>
            {saving ? "Kaydediliyor…" : "Ödemeyi bağla"}
          </button>
          <button type="button" onClick={onCancel} className={inputStyle}>
            Vazgeç
          </button>
        </div>
      </fieldset>
    </form>
  );
}

function SourceReversalForm({ invoice, currency, saving, onSubmit, onCancel }: {
  invoice: Invoice;
  currency: string;
  saving: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold">Kaynak fişi tersle · {invoice.number}</h3>
      <p className="text-sm text-slate-600">
        {invoice.source_reference} fişindeki {formatDecimalCurrency(invoice.amount, currency)}
        {" "}karşı yönlü bir muhasebe fişiyle terslenir. Bağlı
        {" "}{formatDecimalCurrency(invoice.allocated, currency)} ödeme tutarı tekrar mahsup edilebilir.
        Fatura ve ödeme kayıtları korunur. E-fatura iptali dış sistemde değerlendirilir.
      </p>
      <fieldset disabled={saving} className="space-y-3">
        <label className="grid gap-1">
          Ters kayıt gerekçesi
          <textarea name="reason" required maxLength={500} rows={3} className={inputStyle} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input name="confirmed" type="checkbox" required />
          Kaynak fişin terslenmesini ve faturanın mahsuplarının çözülmesini onaylıyorum.
        </label>
        <div className="flex gap-2">
          <button type="submit" className={primaryButton}>
            {saving ? "Kaydediliyor…" : "Ters kaydı oluştur"}
          </button>
          <button type="button" onClick={onCancel} className={inputStyle}>Vazgeç</button>
        </div>
      </fieldset>
    </form>
  );
}

function InvoiceReport({
  companyId,
  currency,
  saving,
  setSaving,
  pendingRequests,
}: {
  companyId: string;
  currency: string;
  saving: boolean;
  setSaving: (value: boolean) => void;
  pendingRequests: RefObject<Map<string, string>>;
}) {
  const [db] = useState(() => createClient());
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [selectedInvoiceId, setSelectedInvoiceId] = useState("");
  const [reversalInvoiceId, setReversalInvoiceId] = useState("");
  const [revision, setRevision] = useState(0);
  const [visibleInvoices, setVisibleInvoices] = useState(50);
  const busy = useRef(false);

  useEffect(() => {
    let active = true;

    async function load() {
      setReport(null);
      setError("");
      try {
        const result = await db.rpc("get_finance_invoice_overview", {
          p_company_id: companyId,
          p_currency: currency,
        });
        if (!active) return;
        if (result.error || !result.data) {
          setError(
            result.error?.code === "42501"
              ? "Bu şirketin fatura ve tahsilat kayıtlarını görüntüleme yetkiniz yok."
              : "Fatura ve tahsilat bilgileri yüklenemedi.",
          );
          return;
        }
        setReport(validateFinanceInvoiceOverview(result.data) as Report);
        setVisibleInvoices(50);
        setError("");
      } catch (cause) {
        if (active) {
          setReport(null);
          setError(cause instanceof Error ? cause.message :
            "Fatura ve tahsilat bilgileri doğrulanamadı.");
        }
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [companyId, currency, db, revision]);

  function refresh(message: string) {
    setFeedback(message);
    setSelectedInvoiceId("");
    setReversalInvoiceId("");
    setReport(null);
    setRevision((value) => value + 1);
  }

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!report?.can_edit || busy.current) return;

    const fields = new FormData(event.currentTarget);
    const source = report.invoice_sources.find(
      (item) => invoiceSourceKey(item) === fields.get("source"),
    );
    const number = String(fields.get("number") ?? "").trim();
    const dueDate = String(fields.get("dueDate") ?? "");
    if (!source || !number || !dueDate || dueDate < source.entry_date) {
      setFeedback(
        "Cari fişi, fatura numarasını ve vade tarihini kontrol edin.",
      );
      return;
    }

    busy.current = true;
    setSaving(true);
    setFeedback("");
    try {
      const result = await db.rpc("register_finance_invoice", {
        p_company_id: companyId,
        p_journal_entry_id: source.id,
        p_account_code: source.account_code,
        p_number: number,
        p_due_date: dueDate,
      });
      if (result.error || !result.data) {
        const messages: Record<string, string> = {
          "42501": "Fatura kaydetme yetkiniz yok.",
          "22023":
            "Fatura kaynağını, numarasını ve vade tarihini kontrol edin.",
          "23505": "Bu fatura numarası veya cari fiş zaten kullanılmış.",
        };
        setFeedback(
          messages[result.error?.code ?? ""] ??
            "Fatura takip kaydı oluşturulamadı.",
        );
        return;
      }
      requireFinanceWriteReceipt(result.data);
      refresh("Fatura takip kaydı oluşturuldu.");
    } catch {
      setFeedback("Fatura takip kaydı oluşturulamadı. Tekrar deneyin.");
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const selectedInvoice = report?.invoices.find(
    (item) => item.id === selectedInvoiceId,
  );
  const selectedPayments = selectedInvoice
    ? eligibleInvoicePaymentSources(selectedInvoice, report?.payment_sources ?? [])
    : [];
  const reversalInvoice = report?.invoices.find((item) => item.id === reversalInvoiceId);

  async function reverseSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!report?.can_edit || !reversalInvoice || busy.current) return;

    const fields = new FormData(event.currentTarget);
    let request;
    try {
      request = prepareInvoiceSourceReversal(reversalInvoice, companyId, currency,
        String(fields.get("reason") ?? ""), fields.get("confirmed") === "on");
    } catch {
      setFeedback("Ters kayıt için gerekçeyi yazın ve onay kutusunu işaretleyin.");
      return;
    }

    busy.current = true;
    setSaving(true);
    setFeedback("");
    try {
      const { data, error } = await db.rpc("reverse_finance_invoice_source", request);
      if (error?.code === "40001" || error?.code === "P0002") {
        refresh("Fatura veya mahsup değişti. Güncel kaydı yeniden inceleyin.");
        return;
      }
      if (error?.code === "42501" || error?.code === "22023" || error?.code === "PGRST202" || error?.code === "42883") {
        const messages: Record<string, string> = {
          "42501": "Fatura kaynağını tersleme yetkiniz yok.",
          "22023": "Ters kayıt gerekçesini ve fatura durumunu kontrol edin.",
          "PGRST202": "Kaynak fişi tersleme bu veritabanında kullanıma hazır değil.",
          "42883": "Kaynak fişi tersleme bu veritabanında kullanıma hazır değil.",
        };
        setFeedback(messages[error.code]);
        return;
      }
      if (error) throw error;
      requireFinanceWriteReceipt(data);
      refresh("Fatura kaynağı terslendi. Ödeme fişlerinin kullanılabilir tutarları güncellendi.");
    } catch {
      refresh("Ters kayıt sonucu teyit edilemedi. Yeniden işlem yapmadan önce güncel listeyi kontrol edin.");
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  async function allocate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!report?.can_edit || !selectedInvoice || busy.current) return;

    const fields = new FormData(event.currentTarget);
    const source = selectedPayments.find(
      (item) => item.id === fields.get("payment"),
    );
    const amount = normalizeAmount(String(fields.get("amount") ?? ""));
    if (!source || !amount) {
      setFeedback("Bir ödeme kaynağı seçin ve sıfırdan büyük bir tutar girin.");
      return;
    }
    const cents = parseTryCents(amount);
    const remaining = parseTryCents(selectedInvoice.remaining);
    const available = parseTryCents(source.available);
    if (cents === null || remaining === null || available === null ||
        cents <= BigInt(0) || cents > remaining || cents > available) {
      setFeedback("Mahsup tutarı faturanın açık bakiyesini veya " +
        "ödeme fişinin kullanılabilir tutarını aşamaz.");
      return;
    }

    const requestKey = [companyId, selectedInvoice.id, source.id, amount].join(
      ":",
    );
    let requestId = pendingRequests.current.get(requestKey);
    if (!requestId) {
      requestId = crypto.randomUUID();
      pendingRequests.current.set(requestKey, requestId);
    }
    busy.current = true;
    setSaving(true);
    setFeedback("");
    try {
      const result = await db.rpc("allocate_finance_invoice_payment", {
        p_company_id: companyId,
        p_invoice_id: selectedInvoice.id,
        p_payment_entry_id: source.id,
        p_amount: amount,
        p_request_id: requestId,
      });
      if (result.error || !result.data) {
        const messages: Record<string, string> = {
          "42501": "Ödeme bağlama yetkiniz yok.",
          "22023":
            "Mahsup tutarı fatura bakiyesini veya kullanılabilir fiş tutarını aşıyor olabilir.",
          "23505": "Bu ödeme isteği daha önce farklı bilgilerle kullanılmış.",
        };
        setFeedback(
          messages[result.error?.code ?? ""] ??
            "Ödeme bağlanamadı. Aynı işlemi tekrar deneyin.",
        );
        return;
      }
      requireFinanceWriteReceipt(result.data);
      pendingRequests.current.delete(requestKey);
      refresh("Ödeme faturaya bağlandı.");
    } catch {
      setFeedback("Ödeme bağlanamadı. Aynı işlemi tekrar deneyin.");
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  if (error) return <p role="alert">{error}</p>;
  if (!report) return <p>Fatura ve tahsilat bilgileri yükleniyor…</p>;
  const paymentScopes = new Set(report.payment_sources.map(paymentScope));

  return (
    <>
      {report.can_edit ? (
        <InvoiceForm
          sources={report.invoice_sources}
          currency={currency}
          saving={saving}
          onSubmit={register}
        />
      ) : (
        <p className="text-sm text-slate-600">Salt okunur erişim.</p>
      )}
      {report.can_edit && selectedInvoice && selectedPayments.length > 0 && (
        <PaymentForm
          key={selectedInvoice.id}
          invoice={selectedInvoice}
          sources={selectedPayments}
          currency={currency}
          saving={saving}
          onSubmit={allocate}
          onCancel={() => {
            setSelectedInvoiceId("");
            setFeedback("");
          }}
        />
      )}
      {report.can_edit && reversalInvoice && reversalInvoice.status !== "reversed" && (
        <SourceReversalForm
          key={reversalInvoice.id}
          invoice={reversalInvoice}
          currency={currency}
          saving={saving}
          onSubmit={reverseSource}
          onCancel={() => {
            setReversalInvoiceId("");
            setFeedback("");
          }}
        />
      )}
      {feedback && <p role="status">{feedback}</p>}
      <div className="space-y-2 overflow-x-auto">
        <h3 className="font-semibold">Fatura takibi · {report.invoices.length} kayıt</h3>
        {report.invoices.length ? (
          <table className="w-full min-w-[55rem] text-left text-sm">
            <thead>
              <tr>
                {[
                  "Fatura",
                  "Cari hesap",
                  "Tür",
                  "Fiş tarihi",
                  "Vade",
                  "Tutar",
                  "Mahsup",
                  "Kalan",
                  "Durum",
                  ...(report.can_edit ? ["İşlem"] : []),
                ].map((label) => (
                  <th key={label} scope="col" className="p-2">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.invoices.slice(0, visibleInvoices).map((invoice) => (
                <tr key={invoice.id} className="border-t [&>td]:p-2">
                  <th scope="row" className="p-2 font-normal">
                    {invoice.number}
                    <span className="block text-slate-600">
                      {invoice.source_reference}
                    </span>
                  </th>
                  <td>
                    {invoice.account_code} · {invoice.party_name}
                  </td>
                  <td>{invoiceTypes[invoice.kind]}</td>
                  <td>{displayDate(invoice.issue_date)}</td>
                  <td>{displayDate(invoice.due_date)}</td>
                  <td>{formatDecimalCurrency(invoice.amount, currency)}</td>
                  <td>{formatDecimalCurrency(invoice.allocated, currency)}</td>
                  <td>{formatDecimalCurrency(invoice.remaining, currency)}</td>
                  <td>{invoiceStatuses[invoice.status]}</td>
                  {report.can_edit && (
                    <td>
                      <div className="flex flex-wrap items-center gap-2">
                        {(invoice.status === "open" || invoice.status === "overdue") &&
                          (paymentScopes.has(paymentScope(invoice)) ? (
                          <button
                            type="button"
                            disabled={saving}
                            aria-label={
                              invoice.number + " faturasına ödeme bağla"
                            }
                            className="rounded-lg border px-2 py-1"
                            onClick={() => {
                              setFeedback("");
                              setReversalInvoiceId("");
                              setSelectedInvoiceId(invoice.id);
                            }}
                          >
                            Ödeme bağla
                          </button>
                        ) : (
                          <span className="text-slate-600">
                            Uygun ödeme kaynağı yok
                          </span>
                        ))}
                        {invoice.status !== "reversed" && (
                          <button type="button" disabled={saving}
                            aria-label={invoice.number + " kaynak fişini tersle"}
                            className="rounded-lg border px-2 py-1"
                            onClick={() => {
                              setFeedback("");
                              setSelectedInvoiceId("");
                              setReversalInvoiceId(invoice.id);
                            }}>
                            Kaynak fişi tersle
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>Bu para biriminde fatura takip kaydı bulunmuyor.</p>
        )}
        {visibleInvoices < report.invoices.length && (
          <button type="button" className="rounded-lg border px-3 py-2 text-sm"
            onClick={() => setVisibleInvoices((n) => n + 50)}>
            Sonraki {Math.min(50, report.invoices.length - visibleInvoices)} faturayı göster
          </button>
        )}
      </div>
    </>
  );
}

export default function InvoiceCollections({
  companyId,
}: {
  companyId: string;
}) {
  const [currency, setCurrency] = useState("TRY");
  const [saving, setSaving] = useState(false);
  const pendingRequests = useRef(new Map<string, string>());

  return (
    <section className="space-y-5 rounded-xl bg-white p-6 text-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Fatura ve Tahsilat</h2>
        <select
          aria-label="Para birimi"
          value={currency}
          disabled={saving}
          className={inputStyle}
          onChange={(event) => setCurrency(event.target.value)}
        >
          {["TRY", "USD", "EUR"].map((code) => (
            <option key={code}>{code}</option>
          ))}
        </select>
      </div>
      <p className="text-sm text-slate-600">
        Fatura takibi ve mahsup kesinleşmiş cari fişlere dayanır. Fatura ve
        ödeme kaynakları şirket ve para birimi bazında doğrulanır. Liste
        güvenli sunucu sınırına ulaşırsa eksik veriyle mahsup yaptırılmaz.
      </p>
      <InvoiceReport
        key={companyId + ":" + currency}
        companyId={companyId}
        currency={currency}
        saving={saving}
        setSaving={setSaving}
        pendingRequests={pendingRequests}
      />
    </section>
  );
}
