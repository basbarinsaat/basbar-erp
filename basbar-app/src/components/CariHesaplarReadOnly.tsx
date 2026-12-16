"use client";
import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";
import { validateFinanceCounterpartyReport, type FinanceCounterpartyReport } from "../lib/live-cari-validation";

type Currency = "TRY" | "USD" | "EUR";
function amount(value: string, currency: Currency): string {
  const negative = value.startsWith("-");
  const [whole, decimal = ""] = (negative ? value.slice(1) : value).split(".");
  return (negative ? "-" : "") + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".") +
    "," + decimal.padEnd(2, "0") + " " + (currency === "TRY" ? "₺" : currency);
}
export default function CariHesaplarReadOnly({ companyId }: { companyId: string }) {
  const [db] = useState(() => createClient());
  const [currency, setCurrency] = useState<Currency>("TRY");
  const [report, setReport] = useState<FinanceCounterpartyReport | null>(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      setReport(null); setError("");
      try {
        const result = await db.rpc("get_finance_counterparties", {
          p_company_id: companyId, p_currency: currency,
        });
        if (!active) return;
        if (result.error) {
          setError(result.error.code === "42501"
            ? "Seçili şirketin cari hesaplarını görüntüleme yetkiniz yok."
            : "Cari hesap kaynağı bu ortamda hazır değil veya yüklenemedi.");
          return;
        }
        setReport(validateFinanceCounterpartyReport(result.data));
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Cari raporu doğrulanamadı.");
      }
    }
    void load();
    return () => { active = false; };
  }, [companyId, currency, reload, db]);

  return <section className="rounded-xl border bg-white p-6 space-y-5">
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <div><h2 className="text-xl font-bold">Cari Hesaplar</h2>
        <p className="mt-1 text-sm text-gray-600">Şirket bazında yetkili, salt-okunur cari hesap ve son 50 hareket.</p>
      </div>
      <div className="flex gap-2">
        <select className="rounded-lg border p-2" aria-label="Para birimi"
          value={currency} onChange={e => setCurrency(e.target.value as Currency)}>
          {(["TRY", "USD", "EUR"] as const).map(v => <option key={v}>{v}</option>)}
        </select>
        <button type="button" className="rounded-lg border px-3 py-2"
          onClick={() => setReload(v => v + 1)}>Yenile</button>
      </div>
    </div>
    {error ? <p role="alert" className="text-red-700">{error}</p> :
      report === null ? <p>Cari hesaplar yükleniyor…</p> :
      <>
        <h3 className="font-semibold">Cari kartlar · {report.parties.length} kayıt</h3>
        {report.parties.length === 0 ? <p>Bu şirkette kayıtlı cari hesap bulunmuyor.</p> :
          <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm text-left">
            <thead><tr className="border-b">{["Kod", "Cari adı", "Tür", "Durum", "Bakiye"].map(h =>
              <th className="p-2" key={h}>{h}</th>)}</tr></thead>
            <tbody>{report.parties.map(p => <tr className="border-b" key={p.code}>
              <th className="p-2 font-medium">{p.code}</th>
              <td className="p-2">{p.name}</td>
              <td className="p-2">{p.kind === "customer" ? "Alıcı" : "Satıcı"}</td>
              <td className="p-2">{p.is_active ? "Aktif" : "Pasif"}</td>
              <td className="p-2 whitespace-nowrap">{amount(p.balance, currency)}</td>
            </tr>)}</tbody>
          </table></div>}
        <h3 className="font-semibold">Son cari hareketler</h3>
        {report.movements.length === 0 ? <p>Bu para biriminde hareket bulunmuyor.</p> :
          <div className="overflow-x-auto"><table className="w-full min-w-[730px] text-sm text-left">
            <thead><tr className="border-b">{["Tarih", "Cari kod", "Kaynak belge", "Açıklama", "Hareket"].map(h =>
              <th className="p-2" key={h}>{h}</th>)}</tr></thead>
            <tbody>{report.movements.map(m => <tr className="border-b" key={m.id + ":" + m.code}>
              <td className="p-2">{m.date}</td>
              <td className="p-2">{m.code}</td>
              <td className="p-2">{m.source_reference}</td>
              <td className="p-2">{m.description}</td>
              <td className="p-2 whitespace-nowrap">{amount(m.amount, currency)}</td>
            </tr>)}</tbody>
          </table></div>}
      </>
    }
    <p className="text-xs text-gray-500">Bu ekran yalnızca mevcut kesinleşmiş mali fişlerin cari özetini gösterir. Cari hesap ekleme, değiştirme veya mahsup işlemi yapılmaz.</p>
  </section>;
}
