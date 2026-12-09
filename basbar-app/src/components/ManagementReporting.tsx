"use client";

import { useEffect, useState } from "react";
import RentalReportingHistory from "./RentalReportingHistory";
import { createClient } from "../lib/supabase/client";

type Financial = {
  currency: string;
  month_gross_accrual: number;
  month_collections: number;
  total_receivable: number;
  overdue_receivable: number;
};

type Summary = {
  properties: { total: number; rented: number; vacant: number };
  contracts: { ending_30_days: number };
  financials: Financial[];
};

type Risk = {
  tenant_id: string;
  tenant_name: string;
  currency: string;
  overdue_receivable: number;
  max_overdue_days: number;
};

export default function ManagementReporting({
  companyId,
  companyName,
}: {
  companyId: string;
  companyName: string;
}) {
  const [report, setReport] = useState<{
    summary: Summary;
    risks: Risk[];
  } | null>(null);
  const [error, setError] = useState("");
  const [currency, setCurrency] = useState("TRY");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const db = createClient();
        const args = { p_company_id: companyId };
        const [summary, risks] = await Promise.all([
          db.rpc("get_rent_report_summary", args),
          db.rpc("get_rent_tenant_risk_report", args),
        ]);
        if (!active) return;
        const failure = summary.error ?? risks.error;
        if (failure || !summary.data || !Array.isArray(risks.data)) {
          setError(
            failure?.code === "42501"
              ? "Bu şirketin kira göstergelerini görüntüleme yetkiniz yok."
              : "Yönetici raporu yüklenemedi.",
          );
          return;
        }
        setReport({ summary: summary.data, risks: risks.data });
      } catch {
        if (active) setError("Yönetici raporu yüklenemedi.");
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [companyId]);

  const financial = report?.summary.financials.find(
    (row) => row.currency === currency,
  );
  const risks = report?.risks.filter(
    (row) => row.currency === currency && row.overdue_receivable > 0,
  );
  const money = new Intl.NumberFormat("tr-TR", { style: "currency", currency });
  const metrics = financial
    ? ([
        ["Bu ay brüt kira tahakkuku", financial.month_gross_accrual],
        ["Bu ay kira tahsilatı", financial.month_collections],
        ["Açık kira alacağı", financial.total_receivable],
        ["Gecikmiş kira alacağı", financial.overdue_receivable],
      ] as const)
    : [];

  return (
    <section className="space-y-5 rounded-xl bg-white p-6 text-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Analiz ve Raporlar</h2>
          <p className="text-sm text-slate-600">
            {companyName} · Gayrimenkul ve kira göstergeleri
          </p>
        </div>
        <select
          aria-label="Para birimi"
          className="rounded-lg border p-2"
          value={currency}
          onChange={(event) => setCurrency(event.target.value)}
        >
          {["TRY", "USD", "EUR"].map((code) => (
            <option key={code}>{code}</option>
          ))}
        </select>
      </div>
      {error && <p role="alert">{error}</p>}
      {!error && !report && <p>Rapor yükleniyor…</p>}
      {report && (
        <>
          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {metrics.map(([label, amount]) => (
              <div key={label} className="rounded-lg border p-3">
                <dt>{label}</dt>
                <dd className="font-semibold">{money.format(amount)}</dd>
              </div>
            ))}
          </dl>
          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Toplam taşınmaz", report.summary.properties.total],
              ["Kiradaki taşınmaz", report.summary.properties.rented],
              ["Boş taşınmaz", report.summary.properties.vacant],
              [
                "30 gün içinde sona erecek sözleşme",
                report.summary.contracts.ending_30_days,
              ],
            ].map(([label, count]) => (
              <div key={label} className="rounded-lg border p-3">
                <dt>{label}</dt>
                <dd className="font-semibold">{count}</dd>
              </div>
            ))}
          </dl>
          <div>
            <h3 className="mb-2 font-semibold">
              Gecikmiş kira borcu olan kiracılar
            </h3>
            {risks?.length ? (
              <ul className="divide-y">
                {risks.map((tenant) => (
                  <li
                    key={tenant.tenant_id}
                    className="flex flex-wrap justify-between gap-2 py-2"
                  >
                    <span>{tenant.tenant_name}</span>
                    <span>
                      {money.format(tenant.overdue_receivable)} · En uzun
                      gecikme {tenant.max_overdue_days} gün
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Bu para biriminde gecikmiş kira borcu görünmüyor.</p>
            )}
          </div>
          <RentalReportingHistory
            key={currency}
            companyId={companyId}
            currency={currency}
          />
        </>
      )}
    </section>
  );
}
