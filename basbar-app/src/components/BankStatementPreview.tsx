"use client";

import { useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  parseStatementCsv,
  suggestBankReconciliation,
  type ReconcilePayment,
  type StatementRow,
} from "../lib/bank-reconciliation";
import { formatCents, parseTryCents } from "../lib/tcmb-fx";

const statusLabels = {
  reference_match: "Referansı eşleşiyor, onay gerekli",
  needs_review: "Olası eşleşme, manuel inceleme",
  ambiguous: "Birden fazla aday",
  not_found: "Uygun banka hareketi yok",
  already_cleared: "Daha önce ödenmiş olarak işaretlenmiş",
  cash_not_applicable: "Kasa işlemi",
} as const;

function BankStatementPreviewInner({
  companyId,
  payments,
  asOf,
}: {
  companyId: string;
  payments: ReconcilePayment[];
  asOf: string;
}) {
  const [rows, setRows] = useState<StatementRow[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const selectionId = useRef(0);

  // Invalid or incomplete financial records must not crash the page or
  // render a plausible-looking zero balance.
  const calculation = useMemo(() => {
    try {
      return {
        report: suggestBankReconciliation(payments, rows, companyId, asOf),
        error: "",
      };
    } catch (cause) {
      return {
        report: null,
        error: cause instanceof Error
          ? cause.message : "Mutabakat verileri doğrulanamadı.",
      };
    }
  }, [companyId, payments, rows, asOf]);
  const report = calculation.report;

  async function importCsv(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    // Reset the file input synchronously; currentTarget is not guaranteed
    // to remain available after an asynchronous file read.
    event.currentTarget.value = "";
    const currentSelection = ++selectionId.current;
    setRows([]);
    setError("");
    setMessage("");
    if (!file) return;
    try {
      if (file.size > 1_000_000) {
        throw new Error("Dosya 1 MB sınırını aşıyor; küçük bir dönem seçin.");
      }
      const content = await file.text();
      if (currentSelection !== selectionId.current) return;
      const parsed = parseStatementCsv(content, companyId);
      setRows(parsed);
      setMessage(
        parsed.length + " ekstre hareketi yalnızca tarayıcı belleğinde inceleniyor.",
      );
    } catch (e) {
      if (currentSelection !== selectionId.current) return;
      setRows([]);
      setError(e instanceof Error ? e.message : "Ekstre dosyası okunamadı.");
    }
  }

  function loadExample() {
    ++selectionId.current;
    // Switching from a real CSV to the demonstration must never leave
    // real movements visible when no safe example can be generated.
    setRows([]);
    setMessage("");
    if (!payments.length) {
      setError("Önce yukarıdaki örnek maliyet ve ödeme senaryosunu yükleyin.");
      return;
    }
    // Synthetic bank rows may only derive from the selected company's
    // still-open, eligible payments. Never mix another company's references.
    const available = payments.filter((p) =>
      p.companyId === companyId &&
      p.kind !== "cash" &&
      p.issueDate <= asOf &&
      !(p.kind === "cheque" && p.clearedDate && p.clearedDate <= asOf));
    if (!available.length) {
      setError("Rapor tarihinde banka ile eşleşebilecek ödeme bulunmuyor.");
      return;
    }
    setRows(available.map((p, index) => {
      const value = parseTryCents(p.amount) ?? BigInt(0);
      const formatted = "-" +
        String(value / BigInt(100)) + "." +
        String(value % BigInt(100)).padStart(2, "0");
      return {
        companyId,
        id: "ORNEK-BANK-" + (index + 1),
        bankAccountId: p.bankAccountId || "ORNEK-BANKA-HESABI",
        date: p.kind === "cheque" ? asOf : p.issueDate,
        reference: "BANKA-" + (index + 1),
        description: "Temsili banka hareketi, " + p.reference,
        signedAmount: formatted,
        currency: p.currency,
      };
    }));
    setError("");
    setMessage(
      "Gerçek banka kaydı değil, kurgusal ekstre hareketleri yüklendi. " +
      "Öneriler bankada ödeme veya çek tahsilatı kanıtı değildir.",
    );
  }

  const suggested = report?.suggestions.filter((row) =>
    row.status === "reference_match" || row.status === "needs_review").length ?? 0;
  const ambiguous = report?.suggestions.filter((row) =>
    row.status === "ambiguous").length ?? 0;
  const maybe = new Map(rows.map((row) => [row.bankAccountId + "|" + row.id, row]));

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-slate-900">
      <header>
        <h3 className="text-lg font-semibold">Banka ekstresi · Ödeme / çek eşleştirme ön izlemesi</h3>
        <p className="text-sm text-slate-600">
          CSV ekstre dosyasını bilgisayarınızdan okuyup proje hareketleriyle
          karşılaştırır. <strong>Hiçbir banka verisi sunucuya yüklenmez;
          hiçbir çek otomatik ödenmiş yapılmaz; yeni gelir veya gider yazılmaz.</strong>
          Eşleşme yalnızca inceleme önerisidir.
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          Banka ekstresi (.csv, en fazla 1 MB)
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            onChange={(event) => { void importCsv(event); }}
            className="max-w-xs rounded-lg border p-2"
          />
        </label>
        <button
          type="button"
          className="rounded-lg border border-slate-400 px-3 py-2 text-sm"
          onClick={loadExample}
        >
          Temsili ekstre oluştur
        </button>
        <button
          type="button"
          className="rounded-lg border border-slate-400 px-3 py-2 text-sm"
          onClick={() => {
            ++selectionId.current;
            setRows([]);
            setError("");
            setMessage("Banka ön izlemesi temizlendi.");
          }}
        >
          Ekstreyi temizle
        </button>
      </div>
      <p className="text-xs text-slate-600">
        Beklenen CSV başlıkları (noktalı virgülle):
        <code className="ml-1 rounded bg-slate-100 px-1">
          tarih;hesap;islem_no;aciklama;tutar;para_birimi
        </code>
        . Örn. <code>-600.000,00</code> bankadan çıkış; <code>600.000,00</code>
        giriş. Hesap ve şirket aidiyeti bankadan ayrıca doğrulanmalıdır.
      </p>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {calculation.error && (
        <p role="alert" className="text-sm text-red-700">
          Mutabakat ön izlemesi durduruldu: {calculation.error}
        </p>
      )}
      {message && <p role="status" className="text-sm text-slate-700">{message}</p>}
      {report && <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["İncelenen ekstre satırı", rows.length],
          ["Tekil eşleşme önerisi", suggested],
          ["Çoklu/çelişkili aday", ambiguous],
        ].map(([title, value]) => (
          <div key={title} className="rounded-lg border p-3">
            <p className="text-xs text-slate-600">{title}</p>
            <p className="text-lg font-semibold">{value}</p>
          </div>
        ))}
      </div>}

      {report && rows.length > 0 && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead>
                <tr>
                  {["Proje ödeme/çek referansı", "Olası banka hareketi", "Tutar", "Durum"].map((title) => (
                    <th key={title} scope="col" className="p-2">{title}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.suggestions.map((item) => {
                  const payment = payments.find((p) => p.id === item.paymentId);
                  const amount = parseTryCents(item.amount) ?? BigInt(0);
                  const currency = payment?.currency ?? "TRY";
                  return (
                    <tr key={item.paymentId} className="border-t align-top [&>td]:p-2">
                      <td>
                        <strong>{item.paymentReference}</strong>
                        <div className="text-xs text-slate-600">
                          {payment?.kind === "cheque" ? "Verilmiş çek" :
                            payment?.kind === "bank" ? "Havale / EFT" : "Kasa"}
                        </div>
                      </td>
                      <td>
                        {item.bankRowIds.length
                          ? item.bankRowIds.map((id) => {
                              const candidate = maybe.get(id);
                              return (
                                <div key={id}>
                                  {id} · {candidate?.date ?? "?"}
                                </div>
                              );
                            })
                          : "—"}
                      </td>
                      <td>{formatCents(amount, currency)}</td>
                      <td>
                        <strong>{statusLabels[item.status]}</strong>
                        <div className="text-xs text-slate-600">
                          {item.reasons.join(" ")}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-600">
            Eşleşmemiş çıkış: {report.unmatchedBankRowIds.length};
            gelir/giriş yönlü satır: {report.incomingBankRowIds.length};
            rapor tarihinden sonraki hareket: {report.ignoredFutureRowIds.length}.
            Banka ekstresiyle ilgili eksik masrafı yalnız bu ekrandan doğrudan
            kaydetmeyin; dekont ve muhasebe kaydıyla ayrıca doğrulayın.
          </p>
        </>
      )}
    </section>
  );
}

/**
 * A company change destroys the old CSV preview and any outstanding file
 * reader's component instance. An async completion for a previous tenant
 * cannot re-populate the newly selected company's UI.
 */
export default function BankStatementPreview(props: {
  companyId: string;
  payments: ReconcilePayment[];
  asOf: string;
}) {
  return <BankStatementPreviewInner key={props.companyId} {...props} />;
}
