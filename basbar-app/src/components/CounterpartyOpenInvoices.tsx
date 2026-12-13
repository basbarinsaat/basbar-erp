"use client";

import { useEffect, useMemo, useState } from "react";
import {
  summarizeCounterpartyOpenInvoices,
  validateFinanceInvoiceOverview,
  type InvoiceOverviewItem,
} from "../lib/finance-invoice-validation";
import { formatDecimalCurrency, formatRentReceivable } from "../lib/rent-receivable-horizons";
import { createClient } from "../lib/supabase/client";

type Party = { code: string; name: string; kind: "customer" | "supplier" };

const dateFormat = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "short",
  timeZone: "Europe/Istanbul",
});
const pageSize = 50;

export default function CounterpartyOpenInvoices({ companyId, currency, parties }: {
  companyId: string;
  currency: string;
  parties: readonly Party[];
}) {
  const [expanded, setExpanded] = useState(false);
  const [invoices, setInvoices] = useState<InvoiceOverviewItem[] | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState("");
  const [visible, setVisible] = useState(pageSize);
  const party = parties.find(({ code }) => code === selected);

  useEffect(() => {
    if (!expanded) return;
    let active = true;

    async function load() {
      try {
        const { data, error: rpcError } = await createClient().rpc("get_finance_invoice_overview", {
          p_company_id: companyId,
          p_currency: currency,
        });
        if (!active) return;
        if (rpcError) {
          setError(rpcError.code === "42501" ?
            "Bu şirketin fatura kayıtlarını görüntüleme yetkiniz yok." :
            "Açık fatura kalemleri yüklenemedi.");
          return;
        }
        setInvoices(validateFinanceInvoiceOverview(data).invoices);
      } catch {
        if (active) setError("Fatura kaynağı eksik veya tutarsız. Açık kalemler gösterilemiyor.");
      }
    }

    void load();
    return () => { active = false; };
  }, [companyId, currency, expanded]);

  const summary = useMemo(() => {
    if (!invoices || !party) return null;
    try {
      return { items: summarizeCounterpartyOpenInvoices(invoices, party), error: "" };
    } catch {
      return { items: null, error: "Cari hesap türü ile fatura kayıtları uyuşmuyor." };
    }
  }, [invoices, party]);

  return (
    <section className="space-y-3 border-t pt-4">
      <button type="button" aria-expanded={expanded} className="rounded-lg border px-3 py-2 text-sm"
        onClick={() => {
          setInvoices(null);
          setError("");
          setVisible(pageSize);
          setExpanded(!expanded);
        }}>
        {expanded ? "Açık fatura kalemlerini gizle" : "Açık fatura kalemlerini göster"}
      </button>
      {expanded && (
        error ? <p role="alert">{error}</p> : !invoices ? <p>Açık fatura kalemleri yükleniyor…</p> : (
          <>
            <label className="grid max-w-md gap-1 text-sm">
              Fatura kalemleri için cari hesap
              <select value={party?.code ?? ""} className="rounded-lg border p-2"
                onChange={(event) => {
                  setSelected(event.target.value);
                  setVisible(pageSize);
                }}>
                <option value="">Cari hesap seçin</option>
                {parties.map((item) => <option key={item.code} value={item.code}>{item.code} · {item.name}</option>)}
              </select>
            </label>
            {summary?.error && <p role="alert">{summary.error}</p>}
            {summary?.items && (summary.items.rows.length ? (
              <div className="space-y-3">
                <dl className="flex flex-wrap gap-6 text-sm">
                  <div><dt>Açık fatura toplamı</dt><dd className="font-semibold">{formatRentReceivable(summary.items.totalCents, currency)}</dd></div>
                  <div><dt>Vadesi geçmiş tutar</dt><dd className="font-semibold">{formatRentReceivable(summary.items.overdueCents, currency)}</dd></div>
                </dl>
                <p className="text-sm text-slate-600">
                  Ödeme mahsuplarından sonra faturalarda kalan tutarlar gösterilir. Cari hesap bakiyesi tüm kesinleşmiş fişleri kapsar.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[32rem] text-left text-sm">
                    <thead><tr>{["Fatura", "Kaynak fiş", "Vade", "Durum", "Kalan"].map((label) => (
                      <th key={label} scope="col" className="p-2">{label}</th>
                    ))}</tr></thead>
                    <tbody>{summary.items.rows.slice(0, visible).map((invoice) => (
                      <tr key={invoice.id} className="border-t [&>td]:p-2">
                        <th scope="row" className="p-2 font-normal">{invoice.number}</th>
                        <td>{invoice.source_reference}</td>
                        <td>{dateFormat.format(new Date(invoice.due_date + "T00:00:00Z"))}</td>
                        <td>{invoice.status === "overdue" ? "Vadesi geçmiş" : "Açık"}</td>
                        <td>{formatDecimalCurrency(invoice.remaining, currency)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
                {visible < summary.items.rows.length && (
                  <button type="button" className="rounded-lg border px-3 py-2 text-sm"
                    onClick={() => setVisible((current) => current + pageSize)}>
                    Daha fazla fatura göster
                  </button>
                )}
              </div>
            ) : <p>Bu cari hesabın seçilen para biriminde açık faturası yok.</p>)}
          </>
        )
      )}
    </section>
  );
}
