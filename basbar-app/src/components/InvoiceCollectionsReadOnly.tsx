"use client";
import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";
import { validateFinanceInvoiceOverview, type InvoiceOverview } from "../lib/live-invoice-validation";

type Currency = "TRY" | "USD" | "EUR";
function money(input: string, currency: Currency) {
  const [whole, cents = ""] = input.split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," +
    cents.padEnd(2, "0") + " " + (currency === "TRY" ? "₺" : currency);
}
const statuses = {
  open: "Açık", overdue: "Vadesi geçmiş", settled: "Kapandı", reversed: "Ters kayıt",
} as const;
export default function InvoiceCollectionsReadOnly({ companyId }: { companyId: string }) {
  const [db] = useState(() => createClient());
  const [currency, setCurrency] = useState<Currency>("TRY");
  const [report, setReport] = useState<InvoiceOverview | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [limit, setLimit] = useState(50);
  useEffect(() => {
    let active = true;
    async function load() {
      setReport(null); setError(""); setLimit(50);
      try {
        const result = await db.rpc("get_finance_invoice_overview", {
          p_company_id: companyId, p_currency: currency,
        });
        if (!active) return;
        if (result.error) {
          setError(result.error.code === "42501"
            ? "Bu şirketin fatura kayıtlarını görüntüleme yetkiniz yok."
            : "Fatura ve tahsilat kaynağı bu ortamda hazır değil veya yüklenemedi.");
        } else setReport(validateFinanceInvoiceOverview(result.data));
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Fatura kayıtları doğrulanamadı.");
      }
    }
    void load();
    return () => { active = false; };
  }, [companyId, currency, refresh, db]);
  return <section className="space-y-5 rounded-xl border bg-white p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-xl font-bold">Fatura ve Tahsilat</h2>
        <p className="mt-1 text-sm text-gray-600">Kesinleşmiş cari fişlere bağlı faturalar ve mahsup sonrası kalan bakiyeler.</p>
      </div>
      <div className="flex gap-2">
        <select aria-label="Para birimi" className="rounded-lg border p-2"
          value={currency} onChange={e => setCurrency(e.target.value as Currency)}>
          {(["TRY", "USD", "EUR"] as const).map(c => <option key={c}>{c}</option>)}
        </select>
        <button type="button" className="rounded-lg border px-3 py-2"
          onClick={() => setRefresh(n => n + 1)}>Yenile</button>
      </div>
    </div>
    {error ? <p role="alert" className="text-red-700">{error}</p> :
      !report ? <p>Fatura kayıtları yükleniyor…</p> : <>
      <p className="text-sm">Doğrulanmış fatura sayısı: <strong>{report.invoices.length}</strong></p>
      {report.invoices.length === 0 ? <p>Bu para biriminde kayıtlı fatura bulunamadı.</p> :
        <div className="overflow-x-auto"><table className="min-w-[900px] w-full text-sm text-left">
          <thead><tr className="border-b">{["Fatura", "Cari", "Tür", "Vade", "Tutar", "Mahsup", "Kalan", "Durum"].map(h =>
            <th className="p-2" key={h}>{h}</th>)}</tr></thead>
          <tbody>{report.invoices.slice(0, limit).map(i => <tr className="border-b" key={i.id}>
            <th scope="row" className="p-2 font-medium">{i.number}
              <span className="block font-normal text-xs text-gray-500">{i.source_reference}</span></th>
            <td className="p-2">{i.account_code} · {i.party_name}</td>
            <td className="p-2">{i.kind === "customer" ? "Satış" : "Alış"}</td>
            <td className="p-2">{i.due_date}</td>
            <td className="p-2 whitespace-nowrap">{money(i.amount, currency)}</td>
            <td className="p-2 whitespace-nowrap">{money(i.allocated, currency)}</td>
            <td className="p-2 whitespace-nowrap">{money(i.remaining, currency)}</td>
            <td className="p-2">{statuses[i.status]}</td>
          </tr>)}</tbody>
        </table></div>}
      {limit < report.invoices.length &&
        <button type="button" className="rounded-lg border px-3 py-2"
          onClick={() => setLimit(v => v + 50)}>Sonraki faturaları göster</button>}
    </>}
    <p className="text-xs text-gray-500">Salt okunur: fatura veya ödeme oluşturulmaz. Kaynak satır sınırına ulaşılırsa eksik veri tam kabul edilmez.</p>
  </section>;
}
