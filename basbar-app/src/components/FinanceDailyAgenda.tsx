"use client";

import { useEffect, useState } from "react";
import { todayIstanbul } from "../lib/department-operations";
import { summarizeDailyInvoices } from "../lib/finance-daily-agenda";
import { summarizeFinanceComparisonPeriod } from "../lib/finance-management-comparison";
import { createClient } from "../lib/supabase/client";
import { formatCents } from "../lib/tcmb-fx";

const currencies = ["TRY", "USD", "EUR"] as const;
type Currency = typeof currencies[number];
type Source<T> = { value: T; error?: never } | { value?: never; error: string } | null;
type Invoices = ReturnType<typeof summarizeDailyInvoices>;
type Income = ReturnType<typeof summarizeFinanceComparisonPeriod>;
const windows = { overdue: "Gecikmiş", today: "Bugün", next7: "1–7 gün", next30: "8–30 gün" };
const dateFormat = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeZone: "Europe/Istanbul" });
const formatDate = (date: string) => dateFormat.format(new Date(date + "T00:00:00Z"));

function DailyReport({ companyId, currency }: { companyId: string; currency: Currency }) {
  const [day] = useState(todayIstanbul);
  const [invoices, setInvoices] = useState<Source<Invoices>>(null);
  const [income, setIncome] = useState<Source<Income>>(null);
  const [visible, setVisible] = useState(20);

  useEffect(() => {
    const db = createClient();
    const controller = new AbortController();
    const scope = { p_company_id: companyId, p_currency: currency };
    async function load<T>(procedure: string, range: object, parse: (raw: unknown) => T,
      save: (value: Source<T>) => void) {
      try {
        const result = await db.rpc(procedure, { ...scope, ...range }).abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (result.error) {
          save({ error: result.error.code === "42501" ? "Bu kaynak için görüntüleme yetkiniz yok." : "Kaynak yüklenemedi." });
        } else {
          save({ value: parse(result.data) });
        }
      } catch {
        if (!controller.signal.aborted) save({ error: "Kaynak eksiksiz doğrulanamadı." });
      }
    }
    void load("get_finance_invoice_overview", {}, raw => summarizeDailyInvoices(raw, day), setInvoices);
    void load("get_finance_income_report", { p_start_date: day, p_end_date: day },
      raw => summarizeFinanceComparisonPeriod(raw, currency, { start: day, end: day }), setIncome);
    return () => controller.abort();
  }, [companyId, currency, day]);

  const agenda = invoices?.value;
  const incomeSnapshot = income?.value;
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">Rapor tarihi <time dateTime={day}>{formatDate(day)}</time> · {currency}</p>
      <div className="space-y-2">
        <h3 className="font-medium">Kesinleşmiş günlük gelir ve gider</h3>
        {incomeSnapshot?.status === "complete" ? (
          <dl className="flex flex-wrap gap-4 text-sm">
            <div><dt>Gelir</dt><dd>{formatCents(incomeSnapshot.figures.revenue, currency)}</dd></div>
            <div><dt>Gider</dt><dd>{formatCents(incomeSnapshot.figures.expense, currency)}</dd></div>
            <div><dt>Sonuç</dt><dd>{formatCents(incomeSnapshot.figures.result, currency)}</dd></div>
          </dl>
        ) : <p className="text-sm" role={income?.error ? "alert" : "status"}>{income?.error ??
          (incomeSnapshot?.status === "empty" ? "Gün için kesinleşmiş mali fiş bulunmuyor." :
            incomeSnapshot?.status === "unclassified" ? "Hesap sınıflandırması eksik." : "Günlük fişler yükleniyor…")}</p>}
      </div>
      <div className="space-y-2">
        <h3 className="font-medium">Açık fatura vadeleri</h3>
        {!agenda ? <p role={invoices?.error ? "alert" : "status"}>{invoices?.error ?? "Fatura vadeleri yükleniyor…"}</p> : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[24rem] text-left text-sm">
                <thead><tr><th scope="col" className="p-2">Vade</th><th scope="col">Alacak</th><th scope="col">Borç</th></tr></thead>
                <tbody>{agenda.windows.map(window => (
                  <tr key={window} className="border-t">
                    <th scope="row" className="p-2 font-normal">{windows[window]}</th>
                    {(["customer", "supplier"] as const).map((kind) => {
                      const amount = agenda.amounts[kind][window];
                      return <td key={kind}>{formatCents(amount.cents, currency)} · {amount.count} fatura</td>;
                    })}
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {agenda.rows.length > 0 && (
              <details className="space-y-2 rounded-lg border p-3 text-sm">
                <summary className="cursor-pointer">Fatura kaynakları ({agenda.rows.length})</summary>
                <ul className="divide-y">
                  {agenda.rows.slice(0, visible).map(row => (
                    <li key={row.id} className="py-2">
                      {formatDate(row.due_date)} · {row.kind === "customer" ? "Alacak" : "Borç"} · {formatCents(row.cents, currency)}
                      <div className="break-words text-slate-600">{row.number} · {row.source_reference} · {row.party_name}</div>
                    </li>
                  ))}
                </ul>
                {visible < agenda.rows.length && <button type="button" className="rounded border px-3 py-1"
                  onClick={() => setVisible(count => count + 20)}>Daha fazla fatura göster</button>}
              </details>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function FinanceDailyAgenda({ companyId, currency }: { companyId: string; currency?: string }) {
  const [localCurrency, setLocalCurrency] = useState<Currency>("TRY");
  const [open, setOpen] = useState(false);
  const selected = currencies.find(code => code === currency) ?? localCurrency;
  return (
    <section className="space-y-3 rounded-xl border bg-white p-4 text-slate-900">
      <div className="flex flex-wrap items-center gap-3">
        <button className="rounded-lg border px-3 py-2 text-sm" type="button" aria-expanded={open}
          onClick={() => setOpen(value => !value)}>{open ? "Mali gündemi gizle" : "Mali gündemi göster"}</button>
        {open && currency === undefined && <label className="flex items-center gap-2 text-sm">
          Gündem para birimi
          <select className="rounded border p-2" value={selected}
            onChange={event => setLocalCurrency(event.target.value as Currency)}>
            {currencies.map(code => <option key={code}>{code}</option>)}
          </select>
        </label>}
      </div>
      {open && <DailyReport key={companyId + "|" + selected} companyId={companyId} currency={selected} />}
    </section>
  );
}
