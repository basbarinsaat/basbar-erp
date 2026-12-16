"use client";
import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";
import BankStatementImportPanel from "./BankStatementImportPanel";
import { validateFinanceCashReport, type FinanceCashReport } from "../lib/live-cash-validation";

type Currency = "TRY" | "USD" | "EUR";
function money(input: string, currency: Currency) {
  const neg = input.startsWith("-");
  const [whole, cents = ""] = (neg ? input.slice(1) : input).split(".");
  return (neg ? "-" : "") + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".") +
    "," + cents.padEnd(2, "0") + " " + (currency === "TRY" ? "₺" : currency);
}
export default function BankCashReadOnly({ companyId }: { companyId: string }) {
  const [db] = useState(() => createClient());
  const [currency, setCurrency] = useState<Currency>("TRY");
  const [report, setReport] = useState<FinanceCashReport | null>(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      setReport(null); setError("");
      try {
        const result = await db.rpc("get_finance_cash_accounts", {
          p_company_id: companyId, p_currency: currency,
        });
        if (!active) return;
        if (result.error) {
          setError(result.error.code === "42501"
            ? "Seçili şirketin banka ve kasa hesaplarını görüntüleme yetkiniz yok."
            : "Banka/kasa muhasebe kaynağı bu ortamda hazır değil veya yüklenemedi.");
        } else setReport(validateFinanceCashReport(result.data));
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Banka/kasa kayıtları doğrulanamadı.");
      }
    }
    void load();
    return () => { active = false; };
  }, [companyId, currency, reload, db]);
  return <section className="rounded-xl border bg-white p-6 space-y-5">
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <div><h2 className="text-xl font-bold">Banka ve Kasa · Muhasebe Kayıtları</h2>
        <p className="mt-1 text-sm text-gray-600">Şirketin yetkili, kesinleşmiş muhasebe fişlerinden hesaplanan bakiyeler.</p>
      </div>
      <div className="flex gap-2">
        <select className="rounded-lg border p-2" aria-label="Para birimi"
          value={currency} onChange={e => setCurrency(e.target.value as Currency)}>
          {(["TRY", "USD", "EUR"] as const).map(c => <option key={c}>{c}</option>)}
        </select>
        <button type="button" className="rounded-lg border px-3 py-2"
          onClick={() => setReload(n => n + 1)}>Yenile</button>
      </div>
    </div>
    <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
      Buradaki banka bakiyesi bankaca doğrulanmış hesap bakiyesi değildir. Muhasebe hesabındaki kayıt durumunu gösterir;
      banka ekstresi, banka teyidi veya fiilî kasa sayımı yerine geçmez.
    </p>
    {error ? <p role="alert" className="text-red-700">{error}</p> :
      report === null ? <p>Yetkili muhasebe kayıtları yükleniyor…</p> :
      <>
        {report.accounts.length === 0 ?
          <p>Bu şirkette henüz banka veya kasa kontrol hesabı tanımlanmamış.</p> :
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{report.accounts.map(a =>
            <div key={a.code} className="rounded-lg border p-4">
              <p className="font-semibold">{a.code} · {a.name}</p>
              <p className="mt-1 text-xs text-gray-600">{a.kind === "bank" ? "Banka muhasebe hesabı" : "Kasa muhasebe hesabı"} · {a.is_active ? "Aktif" : "Pasif"}</p>
              <p className="mt-2 text-xl font-bold">{money(a.balance, currency)}</p>
            </div>)}</div>}
        <h3 className="font-semibold">Son 50 hesap hareketi</h3>
        {report.movements.length === 0 ? <p>Bu para biriminde kayıtlı hareket bulunmuyor.</p> :
          <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm">
            <thead><tr className="border-b">{["Tarih", "Hesap", "Belge", "Açıklama", "Tutar"].map(h =>
              <th className="p-2" key={h}>{h}</th>)}</tr></thead>
            <tbody>{report.movements.map(m => <tr className="border-b" key={m.id + ":" + m.code}>
              <td className="p-2">{m.date}</td><td className="p-2">{m.code}</td>
              <td className="p-2">{m.source_reference}</td>
              <td className="p-2">{m.description}</td>
              <td className="p-2 whitespace-nowrap">{money(m.amount, currency)}</td>
            </tr>)}</tbody>
          </table></div>}
      </>
    }
    <BankStatementImportPanel companyId={companyId} currency={currency} />
    <p className="text-xs text-gray-500">Salt-okunur görünüm. Muhasebe görünümü salt okunurdur. Aşağıdaki arşive ekstre aktarmak yalnız kaynağı bankaca doğrulanmamış belge olarak saklar; muhasebe fişi, banka teyidi veya ödeme kaydı oluşturmaz.</p>
  </section>;
}
