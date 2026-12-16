"use client";
import PeriodComparison from "./PeriodComparison";
import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";

type Currency = "TRY" | "USD" | "EUR";
type BalanceRow = { account: string; opening: string; debit: string; credit: string; closing: string };
type BalanceTotals = { opening_debit: string; opening_credit: string; debit: string; credit: string; closing_debit: string; closing_credit: string };
type Balance = { period_entry_count: number; rows: BalanceRow[]; totals: BalanceTotals };
const fields = ["opening_debit", "opening_credit", "debit", "credit", "closing_debit", "closing_credit"] as const;
const zero = BigInt(0);
function cents(v: unknown, signed = false): bigint {
  if (typeof v !== "string" || !/^-?(0|[1-9]\d*)(?:\.\d{1,2})?$/.test(v)) throw Error("Mizan tutarı geçersiz.");
  const neg = v.startsWith("-");
  if (neg && !signed) throw Error("Mizan toplamında negatif tutar.");
  const [whole, fraction = ""] = (neg ? v.slice(1) : v).split(".");
  const sum = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
  if (sum > BigInt("999999999999999")) throw Error("Mizan tutar sınırı aşıldı.");
  return neg ? -sum : sum;
}
function validate(raw: unknown): Balance {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw Error("Mizan yanıtı geçersiz.");
  const balance = raw as Balance;
  if (!Array.isArray(balance.rows) || balance.rows.length > 10000 ||
      !balance.totals || typeof balance.totals !== "object" ||
      !Number.isSafeInteger(balance.period_entry_count) || balance.period_entry_count < 0)
    throw Error("Mizan satırları veya fiş sayısı geçersiz.");
  const sums: Record<(typeof fields)[number], bigint> = {
    opening_debit: zero, opening_credit: zero, debit: zero, credit: zero,
    closing_debit: zero, closing_credit: zero,
  };
  const seen = new Set<string>();
  for (const r of balance.rows) {
    if (!r || typeof r.account !== "string" || !r.account.trim() ||
        r.account.length > 128 || seen.has(r.account)) throw Error("Mizan hesapları mükerrer veya eksik.");
    seen.add(r.account);
    const opening = cents(r.opening, true), debit = cents(r.debit);
    const credit = cents(r.credit), closing = cents(r.closing, true);
    if (opening + debit - credit !== closing) throw Error("Mizan satırı denk değil.");
    sums.opening_debit += opening > zero ? opening : zero;
    sums.opening_credit += opening < zero ? -opening : zero;
    sums.debit += debit; sums.credit += credit;
    sums.closing_debit += closing > zero ? closing : zero;
    sums.closing_credit += closing < zero ? -closing : zero;
  }
  if (sums.debit !== sums.credit ||
      fields.some(key => cents(balance.totals[key]) !== sums[key]))
    throw Error("Mizan borç-alacak dengesi veya toplamları tutarsız.");
  return balance;
}
function localToday() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(new Date());
}
function money(s: string, c: Currency) {
  const negative = s.startsWith("-");
  const [integer, fraction = ""] = (negative ? s.slice(1) : s).split(".");
  return (negative ? "-" : "") + integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".") +
    "," + fraction.padEnd(2, "0") + " " + (c === "TRY" ? "₺" : c);
}

export default function FinanceTrialBalanceReadOnly({ companyId }: { companyId: string }) {
  const [db] = useState(() => createClient());
  const [currency, setCurrency] = useState<Currency>("TRY");
  const [today] = useState(localToday);
  const [start, setStart] = useState(() => localToday().slice(0, 8) + "01");
  const [end, setEnd] = useState(localToday);
  const [period, setPeriod] = useState({ start: localToday().slice(0, 8) + "01", end: localToday() });
  const [balance, setBalance] = useState<Balance | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true); setBalance(null); setError("");
      try {
        const result = await db.rpc("get_finance_trial_balance", {
          p_company_id: companyId, p_currency: currency,
          p_start_date: period.start, p_end_date: period.end,
        });
        if (!active) return;
        if (result.error) {
          setError(result.error.code === "42501" ? "Bu şirketin mizanını görme yetkiniz yok." :
            "Mizan kaynağı bu ortamda hazır değil veya yüklenemedi.");
        } else setBalance(validate(result.data));
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Mizan doğrulanamadı.");
      } finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, [companyId, currency, period, db]);

  return <section className="rounded-xl border bg-white p-6 space-y-4">
    <h2 className="text-xl font-bold">Genel Muhasebe · Dönem Mizanı</h2>
    <p className="text-sm text-gray-600">Bu ekran yalnızca seçili şirketin kesinleşmiş sistem fişlerine dayanır. Resmî mali tablo veya banka teyidi değildir.</p>
    <form className="flex flex-wrap items-end gap-3" onSubmit={e => {
      e.preventDefault();
      if (!start || !end || start > end || end > today) {
        setError("Başlangıç ve bitiş tarihlerini kontrol edin."); return;
      }
      setPeriod({ start, end });
    }}>
      <label className="grid gap-1 text-sm">Başlangıç
        <input type="date" required max={today} value={start} onChange={e => setStart(e.target.value)} className="rounded-lg border p-2"/>
      </label>
      <label className="grid gap-1 text-sm">Bitiş
        <input type="date" required max={today} value={end} onChange={e => setEnd(e.target.value)} className="rounded-lg border p-2"/>
      </label>
      <label className="grid gap-1 text-sm">Para birimi
        <select value={currency} onChange={e => setCurrency(e.target.value as Currency)} className="rounded-lg border p-2">
          {(["TRY", "USD", "EUR"] as const).map(c => <option key={c}>{c}</option>)}
        </select>
      </label>
      <button type="submit" className="rounded-lg bg-slate-900 text-white px-4 py-2">Mizanı Getir</button>
    </form>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {loading ? <p>Mizan yükleniyor…</p> : balance && <>
      <PeriodComparison key={companyId+period.start+period.end+currency} companyId={companyId} start={period.start} end={period.end} currency={currency} rows={balance.rows}/>
      <p className="text-sm">Dönem içi fiş sayısı: <strong>{balance.period_entry_count}</strong></p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm text-left">
          <thead><tr className="border-b">{["Hesap", "Açılış", "Dönem Borç", "Dönem Alacak", "Kapanış"].map(x => <th className="p-2" key={x}>{x}</th>)}</tr></thead>
          <tbody>{balance.rows.map(r => <tr className="border-b" key={r.account}>
            <th scope="row" className="p-2">{r.account}</th>
            {(["opening", "debit", "credit", "closing"] as const).map(k => <td className="p-2 whitespace-nowrap" key={k}>{money(r[k], currency)}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{fields.map(key =>
        <div className="rounded-lg border p-3" key={key}><p className="text-xs text-gray-600">{({
          opening_debit:"Açılış borç", opening_credit:"Açılış alacak",
          debit:"Dönem borç", credit:"Dönem alacak",
          closing_debit:"Kapanış borç", closing_credit:"Kapanış alacak",
        } as Record<typeof key,string>)[key]}</p>
        <strong>{money(balance.totals[key], currency)}</strong></div>)}
      </div>
    </>}
  </section>;
}
