"use client";

import { useEffect, useState, type FormEvent } from "react";
import FinanceIncomeReport from "./FinanceIncomeReport";
import FinanceMonthlyBudget from "./FinanceMonthlyBudget";
import { formatDecimalCurrency } from "../lib/rent-receivable-horizons";
import { createClient } from "../lib/supabase/client";
import {
  validateTrialBalance,
  exportTrialBalanceCsv,
  type TrialBalanceSnapshot,
} from "../lib/finance-trial-balance";

type TrialBalance = TrialBalanceSnapshot;

type Period = { start: string; end: string };

function initialPeriod(): Period {
  const end = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Istanbul",
  }).format(new Date());
  return { start: end.slice(0, 8) + "01", end };
}

const headers = [
  "Hesap kodu",
  "Açılış bakiyesi",
  "Dönem borcu",
  "Dönem alacağı",
  "Kapanış bakiyesi",
];
const amountKeys = ["opening", "debit", "credit", "closing"] as const;

function downloadBalance(
  balance: TrialBalance,
  period: Period,
  currency: string,
) {
  const csv = exportTrialBalanceCsv(balance, period, currency);
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `TASLAK-mizan-${currency}-${period.start}-${period.end}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function BalanceReport({
  companyId,
  currency,
  period,
}: {
  companyId: string;
  currency: string;
  period: Period;
}) {
  const [balance, setBalance] = useState<TrialBalance | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const result = await createClient().rpc("get_finance_trial_balance", {
          p_company_id: companyId,
          p_currency: currency,
          p_start_date: period.start,
          p_end_date: period.end,
        });
        if (!active) return;
        if (result.error || !result.data) {
          const messages: Record<string, string> = {
            "42501": "Bu şirketin mizanını görüntüleme yetkiniz yok.",
            "22023": "Mizan dönemi geçersiz.",
          };
          setError(messages[result.error?.code ?? ""] ?? "Mizan yüklenemedi.");
          return;
        }
        setBalance(validateTrialBalance(
          result.data as TrialBalance, currency, period,
        ));
      } catch {
        if (active) setError("Mizan kaynağı yüklenemedi veya toplamları tutarsız.");
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [companyId, currency, period]);

  if (error) return <p role="alert">{error}</p>;
  if (!balance) return <p>Mizan yükleniyor…</p>;
  if (!balance.rows.length)
    return <p>Bu para biriminde seçilen tarihe kadar fiş bulunmuyor.</p>;

  const format = (amount: string) => formatDecimalCurrency(amount, currency);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <p>Dönem içi fiş sayısı: {balance.period_entry_count}</p>
        <button
          type="button"
          className="rounded-lg border p-2"
          onClick={() => {
            try {
              downloadBalance(balance, period, currency);
              setError("");
            } catch (cause) {
              setError(cause instanceof Error ? cause.message :
                "Mizan CSV verileri doğrulanamadı.");
            }
          }}
        >
          CSV indir
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap text-left text-sm">
          <thead>
            <tr>
              {headers.map((label) => (
                <th key={label} scope="col" className="p-2">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {balance.rows.map((row) => (
              <tr key={row.account} className="border-t">
                <th scope="row" className="p-2 font-normal">
                  {row.account}
                </th>
                {amountKeys.map((key) => (
                  <td key={key} className="p-2">
                    {format(row[key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(
          [
            ["Açılış borç bakiyesi", "opening_debit"],
            ["Açılış alacak bakiyesi", "opening_credit"],
            ["Dönem borç toplamı", "debit"],
            ["Dönem alacak toplamı", "credit"],
            ["Kapanış borç bakiyesi", "closing_debit"],
            ["Kapanış alacak bakiyesi", "closing_credit"],
          ] as const
        ).map(([label, key]) => (
          <div key={key} className="rounded-lg border p-3">
            <dt>{label}</dt>
            <dd className="font-semibold">{format(balance.totals[key])}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function FinanceTrialBalanceInner({
  companyId,
  currency,
}: {
  companyId: string;
  currency: string;
}) {
  const [period, setPeriod] = useState(initialPeriod);
  const [today] = useState(() => initialPeriod().end);

  function selectPeriod(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setPeriod({
      start: String(fields.get("start")),
      end: String(fields.get("end")),
    });
  }

  return (
    <section className="space-y-4">
      <h3 className="font-semibold">Dönem mizanı</h3>
      <p className="text-sm text-slate-600">
        Kapsam, bu sistemde kesinleştirilmiş mali fişlerdir. Negatif bakiye
        alacak bakiyesini gösterir.
      </p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={selectPeriod}>
        <label className="grid gap-1">
          Başlangıç
          <input
            type="date"
            name="start"
            required
            max={today}
            defaultValue={period.start}
            className="rounded-lg border p-2"
          />
        </label>
        <label className="grid gap-1">
          Bitiş
          <input
            type="date"
            name="end"
            required
            max={today}
            defaultValue={period.end}
            className="rounded-lg border p-2"
          />
        </label>
        <button
          type="submit"
          className="rounded-lg bg-slate-900 px-4 py-2 text-white"
        >
          Mizanı getir
        </button>
      </form>
      <BalanceReport
        key={companyId + "|" + currency + "|" + period.start + "|" + period.end}
        companyId={companyId}
        currency={currency}
        period={period}
      />
      <FinanceIncomeReport
        key={"income-" + companyId + "|" + currency + "|" + period.start + "|" + period.end}
        companyId={companyId}
        currency={currency}
        start={period.start}
        end={period.end}
      />
      <FinanceMonthlyBudget key={companyId + "|" + currency} companyId={companyId} currency={currency} />
    </section>
  );
}

/** Company switches discard previous-company trial balance and period form. */
export default function FinanceTrialBalance(props: {
  companyId: string;
  currency: string;
}) {
  return <FinanceTrialBalanceInner key={props.companyId} {...props} />;
}
