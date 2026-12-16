"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  compareBankPeriodMovements,
  isValidBankReconciliationScope,
  parseBankReconciliationAccounts,
} from "../lib/bank-period-reconciliation";
import { todayIstanbul } from "../lib/department-operations";
import { loadCompleteFinanceRows } from "../lib/finance-pagination";
import { createClient } from "../lib/supabase/client";
import { formatCents } from "../lib/tcmb-fx";

type Currency = "TRY" | "USD" | "EUR";
type BankAccounts = ReturnType<typeof parseBankReconciliationAccounts>;
type Comparison = ReturnType<typeof compareBankPeriodMovements>;
const accountColumns = "company_id,code,name,kind,cash_kind,is_active";

function sourceError(cause: unknown, fallback: string) {
  const code = cause && typeof cause === "object" && "code" in cause ? cause.code : null;
  if (code === "42501") return "Banka arşivi ve muhasebe fişleri için okuma yetkisi gerekiyor.";
  if (["42P01", "42703", "42883", "PGRST202", "PGRST204", "PGRST205"].includes(String(code))) {
    return "Dönem karşılaştırması için banka arşivi ve mali fiş şemaları hazır olmalı.";
  }
  if (cause instanceof Error && cause.message.includes("satır sınırı")) {
    return "Dönem 20.000 hareket sınırını aşıyor. Tarih aralığını daraltın.";
  }
  return fallback;
}

async function requireReadAccess(companyId: string, signal: AbortSignal) {
  const db = createClient();
  const [archive, journal] = await Promise.all([
    db.rpc("can_access_bank_statement", { p_company_id: companyId, p_write: false }).abortSignal(signal),
    db.rpc("can_access_finance_journal", { p_company_id: companyId, p_post: false }).abortSignal(signal),
  ]);
  if (archive.error || journal.error) throw archive.error ?? journal.error;
  if (archive.data !== true || journal.data !== true) throw { code: "42501" };
}

function PeriodComparison({ companyId, currency }: { companyId: string; currency: Currency }) {
  const today = todayIstanbul();
  const [accounts, setAccounts] = useState<BankAccounts | null>(null);
  const [account, setAccount] = useState("");
  const [start, setStart] = useState(() => today.slice(0, 7) + "-01");
  const [end, setEnd] = useState(today);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<Comparison | null>(null);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const signal = controller.signal;
        await requireReadAccess(companyId, signal);
        if (signal.aborted) return;
        const db = createClient();
        const rows = await loadCompleteFinanceRows(async (from, to) => {
          const result = await db.from("finance_accounts").select(accountColumns, { count: "exact" })
            .eq("company_id", companyId).eq("kind", "asset").eq("cash_kind", "bank")
            .order("code").range(from, to).abortSignal(signal);
          if (result.error) throw result.error;
          return result;
        }, undefined, row => "code" in row ? row.code : null);
        if (signal.aborted) return;
        const bankAccounts = parseBankReconciliationAccounts(rows, companyId);
        setAccounts(bankAccounts);
        setAccount(bankAccounts[0]?.code ?? "");
      } catch (cause) {
        if (!controller.signal.aborted) setError(sourceError(cause, "Banka hesap planı yüklenemedi."));
      }
    }
    void load();
    return () => {
      controller.abort();
      const comparison = pending.current;
      pending.current = null;
      comparison?.abort();
    };
  }, [companyId]);

  function clearResult() {
    setReport(null);
    setError("");
  }

  async function compare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    clearResult();
    const scope = { companyId, accountCode: account, currency, start, end };
    if (!accounts?.some(row => row.code === account) || !isValidBankReconciliationScope(scope) || end > todayIstanbul()) {
      setError("Banka hesabını ve dönem tarihlerini kontrol edin.");
      return;
    }

    const controller = new AbortController();
    const signal = controller.signal;
    pending.current = controller;
    setLoading(true);
    try {
      await requireReadAccess(companyId, signal);
      if (signal.aborted) return;
      const db = createClient();
      const current = await db.from("finance_accounts").select(accountColumns)
        .eq("company_id", companyId).eq("code", account).eq("kind", "asset").eq("cash_kind", "bank")
        .abortSignal(signal).maybeSingle();
      if (signal.aborted) return;
      if (current.error) throw current.error;
      if (parseBankReconciliationAccounts(current.data ? [current.data] : [], companyId)[0]?.code !== account) {
        setError("Seçilen hesap artık şirketin banka hesap planında bulunmuyor.");
        return;
      }

      const [archive, posted] = await Promise.all([
        loadCompleteFinanceRows(async (from, to) => {
          const result = await db.from("finance_bank_statement_rows")
            .select("id,company_id,bank_account_code,bank_transaction_id,transaction_date,currency,signed_amount::text", { count: "exact" })
            .eq("company_id", companyId).eq("bank_account_code", account).eq("currency", currency)
            .gte("transaction_date", start).lte("transaction_date", end)
            .order("transaction_date").order("id").range(from, to).abortSignal(signal);
          if (result.error) throw result.error;
          return result;
        }),
        loadCompleteFinanceRows(async (from, to) => {
          const result = await db.from("finance_journal_entries")
            .select("id,company_id,currency,entry_date,debit_account,credit_account,amount::text,source_reference", { count: "exact" })
            .eq("company_id", companyId).eq("currency", currency)
            .gte("entry_date", start).lte("entry_date", end)
            .or(`debit_account.eq.${account},credit_account.eq.${account}`)
            .order("entry_date").order("recorded_at").order("id").range(from, to).abortSignal(signal);
          if (result.error) throw result.error;
          return result;
        }),
      ]);
      if (!signal.aborted) setReport(compareBankPeriodMovements(scope, archive, posted));
    } catch (cause) {
      if (!signal.aborted) {
        controller.abort();
        setError(sourceError(cause, "Dönemin tam arşiv ve yevmiye kayıtları doğrulanamadı."));
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setLoading(false);
      }
    }
  }

  if (!accounts) return error ? <p role="alert">{error}</p> : <p>Banka hesapları yükleniyor…</p>;
  if (!accounts.length) return <p>Hesap planında banka kontrol hesabı bulunmuyor.</p>;

  return (
    <div className="mt-3 space-y-3">
      <form onSubmit={compare}>
        <fieldset disabled={loading} className="flex flex-wrap items-end gap-3 text-sm">
          <label className="grid gap-1">
            Banka hesabı
            <select value={account} className="rounded-lg border p-2"
              onChange={event => { setAccount(event.target.value); clearResult(); }}>
              {accounts.map(item => (
                <option key={item.code} value={item.code}>{item.code} · {item.name}{item.is_active ? "" : " · Pasif"}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            Başlangıç tarihi
            <input type="date" value={start} max={today} required className="rounded-lg border p-2"
              onChange={event => { setStart(event.target.value); clearResult(); }} />
          </label>
          <label className="grid gap-1">
            Bitiş tarihi
            <input type="date" value={end} min={start} max={today} required className="rounded-lg border p-2"
              onChange={event => { setEnd(event.target.value); clearResult(); }} />
          </label>
          <button type="submit" className="rounded-lg border px-3 py-2">
            {loading ? "Dönem hareketleri yükleniyor…" : "Dönemi karşılaştır"}
          </button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      {report && (
        <div className="space-y-3">
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-left text-sm">
              <thead>
                <tr>{["Kaynak", "Hareket", "Giriş", "Çıkış", "Net hareket"].map(label => (
                  <th key={label} scope="col" className="p-2">{label}</th>
                ))}</tr>
              </thead>
              <tbody>
                {([["Yüklenen ekstre arşivi · teyitsiz", report.archive], ["Kesinleşmiş mali fişler", report.posted]] as const)
                  .map(([label, totals]) => (
                    <tr key={label} className="border-t [&>td]:p-2">
                      <th scope="row" className="p-2 font-normal">{label}</th>
                      {totals ? <>
                        <td>{totals.count.toLocaleString("tr-TR")}</td>
                        <td>{formatCents(totals.inflow, currency)}</td>
                        <td>{formatCents(totals.outflow, currency)}</td>
                        <td>{formatCents(totals.net, currency)}</td>
                      </> : <td colSpan={4}>Seçili dönemde kayıt yok.</td>}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm font-semibold">
            Net hareket farkı (ekstre arşivi eksi mali fişler){" "}
            {report.difference === null ? "İki kaynaktan da hareket gerekiyor." : formatCents(report.difference, currency)}
          </p>
          <p className="text-sm text-slate-600">Dönem farkı, yüklenen arşive göre hesaplanan ön mutabakat göstergesidir.</p>
        </div>
      )}
    </div>
  );
}

export default function BankPeriodReconciliation({ companyId, currency }: { companyId: string; currency: string }) {
  const [expanded, setExpanded] = useState(false);
  if (currency !== "TRY" && currency !== "USD" && currency !== "EUR") return null;
  return (
    <details className="rounded-lg border p-4" onToggle={event => setExpanded(event.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">Ekstre arşivi ve mali fiş farkı</summary>
      {expanded && <PeriodComparison companyId={companyId} currency={currency} />}
    </details>
  );
}
