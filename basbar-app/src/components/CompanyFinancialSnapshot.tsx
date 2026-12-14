"use client";

import { useEffect, useState } from "react";
import {
  dashboardCashPosition,
  dashboardCounterpartyPosition,
} from "../lib/dashboard-financial-position";
import { createClient } from "../lib/supabase/client";
import { formatCents } from "../lib/tcmb-fx";

const currencies = ["TRY", "USD", "EUR"] as const;
type Currency = typeof currencies[number];
type Source<T> = { value: T; error?: never } | { value?: never; error: string } | null;
type CashPosition = ReturnType<typeof dashboardCashPosition>;
type PartyPosition = ReturnType<typeof dashboardCounterpartyPosition>;

function SnapshotCards({ companyId, currency }: { companyId: string; currency: Currency }) {
  const [cash, setCash] = useState<Source<CashPosition>>(null);
  const [parties, setParties] = useState<Source<PartyPosition>>(null);

  useEffect(() => {
    const db = createClient();
    const controller = new AbortController();

    async function read<T>(procedure: string, parse: (raw: unknown) => T,
      save: (source: Source<T>) => void) {
      try {
        const { data, error } = await db.rpc(procedure, {
          p_company_id: companyId, p_currency: currency,
        }).abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error) {
          save({ error: error.code === "42501" ? "Görüntüleme yetkisi yok." : "Kaynak yüklenemedi." });
          return;
        }
        save({ value: parse(data) });
      } catch {
        if (!controller.signal.aborted) save({ error: "Kaynak verisi doğrulanamadı." });
      }
    }

    void read("get_finance_cash_accounts", dashboardCashPosition, setCash);
    void read("get_finance_counterparties", dashboardCounterpartyPosition, setParties);
    return () => controller.abort();
  }, [companyId, currency]);

  const cards = [
    { label: "Cari alacağı", amount: parties?.value?.receivable, source: parties, empty: "Cari hesap tanımlı değil." },
    { label: "Cari borcu", amount: parties?.value?.payable, source: parties, empty: "Cari hesap tanımlı değil." },
    { label: "Banka muhasebe bakiyesi", amount: cash?.value?.bank, source: cash, empty: "Banka hesabı tanımlı değil." },
    { label: "Kasa muhasebe bakiyesi", amount: cash?.value?.cash, source: cash, empty: "Kasa hesabı tanımlı değil." },
  ];

  return (
    <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(({ label, amount, source, empty }) => (
        <div className="space-y-2 rounded-lg border p-4" key={label}>
          <dt className="text-sm text-slate-600">{label}</dt>
          <dd className="font-semibold">
            {typeof amount === "bigint" ? formatCents(amount, currency) : (source?.error ?? (source ? empty : "Yükleniyor…"))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function CompanyFinancialSnapshot({ companyId }: { companyId: string }) {
  const [currency, setCurrency] = useState<Currency>("TRY");

  return (
    <section className="space-y-4 rounded-xl border bg-white p-6 text-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Mali görünüm</h2>
        <label className="flex items-center gap-2 text-sm">
          Para birimi
          <select className="rounded-lg border p-2" value={currency}
            onChange={(event) => setCurrency(event.target.value as Currency)}>
            {currencies.map((code) => <option key={code}>{code}</option>)}
          </select>
        </label>
      </div>
      <p className="text-sm text-slate-600">Kaynak kesinleşmiş muhasebe fişleridir. Bakiyeler banka teyidi içermez.</p>
      <SnapshotCards key={companyId + ":" + currency} companyId={companyId} currency={currency} />
    </section>
  );
}
