"use client";

import { useEffect, useState } from "react";
import RentalReportingHistory from "./RentalReportingHistory";
import HistoricalFxPanel from "./HistoricalFxPanel";
import { createClient } from "../lib/supabase/client";
import { loadCompleteFinanceRows } from "../lib/finance-pagination";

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

const financialMetrics = [
  ["Bu ay brüt kira tahakkuku", "month_gross_accrual"],
  ["Bu ay kira tahsilatı", "month_collections"],
  ["Açık kira alacağı", "total_receivable"],
  ["Gecikmiş kira alacağı", "overdue_receivable"],
] as const;

type CompanyOption = { id: string; name: string };

function CompanyComparison({
  companyName,
  financial,
  candidate,
  currency,
}: {
  companyName: string;
  financial: Financial | undefined;
  candidate: CompanyOption;
  currency: string;
}) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const result = await createClient().rpc("get_rent_report_summary", {
          p_company_id: candidate.id,
        });
        if (!active) return;
        if (result.error || !result.data) {
          setError(
            result.error?.code === "42501"
              ? "Karşılaştırılan şirketin kira raporunu görüntüleme yetkiniz yok."
              : "Karşılaştırılan şirketin raporu yüklenemedi.",
          );
          return;
        }
        setSummary(result.data);
      } catch {
        if (active) setError("Karşılaştırılan şirketin raporu yüklenemedi.");
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [candidate.id]);

  const comparison = summary?.financials.find(
    (row) => row.currency === currency,
  );
  const money = new Intl.NumberFormat("tr-TR", { style: "currency", currency });

  if (error) return <p role="alert">{error}</p>;
  if (!summary) return <p>Karşılaştırma yükleniyor…</p>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-96 text-left text-sm">
        <thead>
          <tr>
            <th scope="col" className="p-2">
              Gösterge
            </th>
            <th scope="col" className="p-2">
              {companyName}
            </th>
            <th scope="col" className="p-2">
              {candidate.name}
            </th>
          </tr>
        </thead>
        <tbody>
          {financialMetrics.map(([label, key]) => (
            <tr className="border-t" key={key}>
              <th scope="row" className="p-2 font-normal">
                {label}
              </th>
              <td className="p-2">
                {financial ? money.format(financial[key]) : "—"}
              </td>
              <td className="p-2">
                {comparison ? money.format(comparison[key]) : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ManagementReportingInner({
  companyId,
  companyName,
  comparisonCompanies,
}: {
  companyId: string;
  companyName: string;
  comparisonCompanies: CompanyOption[];
}) {
  const [report, setReport] = useState<{
    summary: Summary;
    risks: Risk[];
  } | null>(null);
  const [error, setError] = useState("");
  const [currency, setCurrency] = useState("TRY");
  const [comparisonId, setComparisonId] = useState("");
  const candidate = comparisonCompanies.find(
    (company) => company.id === comparisonId,
  );

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const db = createClient();
        const args = { p_company_id: companyId };
        const [summary, risks] = await Promise.all([
          db.rpc("get_rent_report_summary", args),
          loadCompleteFinanceRows<Risk>(
            (from, to) => db.rpc(
              "get_rent_tenant_risk_report", args, { count: "exact" },
            ).order("tenant_id").order("currency").range(from, to),
            20000,
            (row) => row.tenant_id + "|" + row.currency,
          ),
        ]);
        if (!active) return;
        if (summary.error || !summary.data) {
          setError(
            summary.error?.code === "42501"
              ? "Bu şirketin kira göstergelerini görüntüleme yetkiniz yok."
              : "Yönetici raporu yüklenemedi.",
          );
          return;
        }
        setReport({ summary: summary.data as Summary, risks });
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
    ? financialMetrics.map(([label, key]) => [label, financial[key]] as const)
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
          {comparisonCompanies.length > 0 && (
            <section className="space-y-3">
              <h3 className="font-semibold">Şirket karşılaştırması</h3>
              <label className="flex flex-wrap items-center gap-2">
                Karşılaştırılan şirket
                <select
                  className="rounded-lg border p-2"
                  value={comparisonId}
                  onChange={(event) => setComparisonId(event.target.value)}
                >
                  <option value="">Şirket seçin</option>
                  {comparisonCompanies.map((company) => (
                    <option key={company.id} value={company.id}>
                      {company.name}
                    </option>
                  ))}
                </select>
              </label>
              {candidate && (
                <CompanyComparison
                  key={candidate.id}
                  companyName={companyName}
                  financial={financial}
                  candidate={candidate}
                  currency={currency}
                />
              )}
            </section>
          )}
          <RentalReportingHistory
            key={currency}
            companyId={companyId}
            currency={currency}
          />
          <HistoricalFxPanel />
        </>
      )}
    </section>
  );
}

/**
 * Remounting by company discards previous-company financials, tenant risk
 * records and selected comparison. Authorization stays with each RPC.
 */
export default function ManagementReporting(props: {
  companyId: string;
  companyName: string;
  comparisonCompanies: CompanyOption[];
}) {
  return <ManagementReportingInner key={props.companyId} {...props} />;
}
