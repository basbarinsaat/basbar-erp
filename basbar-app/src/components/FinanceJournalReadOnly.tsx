"use client";

import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";

type JournalRow = {
  id: string;
  entry_date: string;
  debit_account: string;
  credit_account: string;
  amount: string;
  description: string;
  source_reference: string;
  reverses_entry_id: string | null;
  is_reversed: boolean;
};
type Currency = "TRY" | "USD" | "EUR";
const currencyChoices: Currency[] = ["TRY", "USD", "EUR"];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const amountPattern = /^(?:0|[1-9]\\d{0,15})(?:\\.\\d{1,2})?$/;
const datePattern = /^\\d{4}-\\d{2}-\\d{2}$/;
function validDate(day: unknown): day is string {
  if (typeof day !== "string" || !datePattern.test(day)) return false;
  const value = new Date(day + "T00:00:00.000Z");
  return Number.isFinite(value.valueOf()) && value.toISOString().slice(0, 10) === day;
}
function validateRows(raw: unknown): JournalRow[] {
  if (!Array.isArray(raw) || raw.length > 50) {
    throw new Error("Mali fiş kaynağı geçersiz veya liste sınırı aşıldı.");
  }
  const seen = new Set<string>();
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(new Date());
  let previous = today;
  for (const row of raw) {
    if (!row || typeof row !== "object" || !uuid.test(row.id) ||
        seen.has(row.id.toLowerCase()) || !validDate(row.entry_date) ||
        row.entry_date > previous ||
        typeof row.debit_account !== "string" ||
        !/^[0-9][0-9A-Z.-]{0,31}$/.test(row.debit_account) ||
        typeof row.credit_account !== "string" ||
        !/^[0-9][0-9A-Z.-]{0,31}$/.test(row.credit_account) ||
        row.debit_account === row.credit_account ||
        typeof row.amount !== "string" || !amountPattern.test(row.amount) ||
        !/[1-9]/.test(row.amount) ||
        typeof row.source_reference !== "string" ||
        !row.source_reference.trim() || row.source_reference.length > 120 ||
        typeof row.description !== "string" ||
        !row.description.trim() || row.description.length > 500 ||
        (row.reverses_entry_id !== null &&
          (typeof row.reverses_entry_id !== "string" ||
           !uuid.test(row.reverses_entry_id) ||
           row.reverses_entry_id.toLowerCase() === row.id.toLowerCase())) ||
        typeof row.is_reversed !== "boolean") {
      throw new Error("Mali fişlerden birinin kimliği, tarihi, hesabı veya tutarı geçersiz.");
    }
    seen.add(row.id.toLowerCase());
    previous = row.entry_date;
  }
  return raw as JournalRow[];
}
function displayAmount(value: string, currency: Currency): string {
  const [whole, fraction = ""] = value.split(".");
  return whole.replace(/\\B(?=(\\d{3})+(?!\\d))/g, ".") + "," +
    fraction.padEnd(2, "0") + " " + (currency === "TRY" ? "₺" : currency);
}

export default function FinanceJournalReadOnly({ companyId }: { companyId: string }) {
  const [db] = useState(() => createClient());
  const [currency, setCurrency] = useState<Currency>("TRY");
  const [rows, setRows] = useState<JournalRow[] | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let current = true;
    async function load() {
      setRows(null);
      setError("");
      try {
        const result = await db.rpc("get_finance_journal", {
          p_company_id: companyId,
          p_currency: currency,
        });
        if (!current) return;
        if (result.error) {
          setError(result.error.code === "42501"
            ? "Bu şirketin mali fişlerini görme yetkiniz yok."
            : "Mali fiş kaynağı bu ortamda hazır değil veya yüklenemedi.");
          return;
        }
        setRows(validateRows(result.data));
      } catch {
        if (current) setError("Mali fişler güvenilir biçimde doğrulanamadı.");
      }
    }
    void load();
    return () => { current = false; };
  }, [db, companyId, currency, revision]);

  return (
    <section className="rounded-xl border bg-white p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Finans ve Muhasebe · Son Mali Fişler</h2>
          <p className="mt-2 text-sm text-gray-600">
            Yalnızca seçili şirkette yetkili olduğunuz son 50 kesinleşmiş fiş.
            Bu liste tam mizan, banka bakiyesi veya resmî mali tablo değildir.
          </p>
        </div>
        <div className="flex gap-2">
          <select aria-label="Para birimi" className="rounded-lg border p-2"
            value={currency} onChange={e => setCurrency(e.target.value as Currency)}>
            {currencyChoices.map(code => <option key={code} value={code}>{code}</option>)}
          </select>
          <button type="button" className="rounded-lg border px-3 py-2"
            onClick={() => setRevision(v => v + 1)}>Yenile</button>
        </div>
      </div>
      {error ? <p role="alert" className="text-red-700">{error}</p> :
       rows === null ? <p>Yetkili mali fişler yükleniyor…</p> :
       rows.length === 0 ? <p>Seçili para biriminde görüntülenecek fiş bulunamadı.</p> :
       <div className="overflow-x-auto">
         <table className="w-full min-w-[760px] text-left text-sm">
           <thead><tr className="border-b">
             {["Tarih", "Belge", "Borç hesabı", "Alacak hesabı", "Tutar", "Durum"].map(name =>
               <th scope="col" className="p-2" key={name}>{name}</th>)}
           </tr></thead>
           <tbody>{rows.map(row => <tr className="border-b" key={row.id}>
             <td className="p-2">{row.entry_date}</td>
             <td className="p-2">
               <span className="font-medium">{row.source_reference}</span>
               <span className="block max-w-sm text-xs text-gray-600">{row.description}</span>
             </td>
             <td className="p-2">{row.debit_account}</td>
             <td className="p-2">{row.credit_account}</td>
             <td className="p-2 whitespace-nowrap">{displayAmount(row.amount, currency)}</td>
             <td className="p-2">{row.reverses_entry_id
               ? "Ters fiş" : row.is_reversed ? "Terslendi" : "Kesinleşti"}</td>
           </tr>)}</tbody>
         </table>
       </div>}
      <p className="text-xs text-gray-500">Salt okunur görünüm; kayıt oluşturma, mahsup veya çek kapatma işlemi yapılmaz.</p>
    </section>
  );
}
