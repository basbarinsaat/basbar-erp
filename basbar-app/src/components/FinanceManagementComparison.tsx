"use client";

import { useEffect, useState } from "react";
import {
  financeComparisonDifference,
  financeComparisonPeriods,
  summarizeFinanceComparisonPeriod,
  type FinanceComparisonPeriod,
  type FinanceComparisonSnapshot,
} from "../lib/finance-management-comparison";
import { formatRentReceivable } from "../lib/rent-receivable-horizons";
import { createClient } from "../lib/supabase/client";

const headings = ["Son tamamlanan ay", "Önceki ay", "Geçen yılın aynı ayı"];
const figureKeys = ["revenue", "expense", "result"] as const;
const monthFormatter = new Intl.DateTimeFormat("tr-TR", {
  year: "numeric", month: "long", timeZone: "Europe/Istanbul",
});

type PeriodRow = {
  period: FinanceComparisonPeriod;
  snapshot: FinanceComparisonSnapshot | null;
  error?: string;
};

function FinanceComparisonTable({ companyId, currency }: {
  companyId: string;
  currency: string;
}) {
  const [rows, setRows] = useState<PeriodRow[] | "failed" | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      const asOf = new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
      }).format(new Date());
      const db = createClient();
      const periods = financeComparisonPeriods(asOf);
      const results = await Promise.all(periods.map(async (period): Promise<PeriodRow> => {
        try {
          const { data, error } = await db.rpc("get_finance_income_report", {
            p_company_id: companyId, p_currency: currency,
            p_start_date: period.start, p_end_date: period.end,
          });
          if (error) {
            return {
              period, snapshot: null, error: error.code === "42501"
                ? "Bu şirketin gelir ve gider raporunu görüntüleme yetkiniz yok."
                : "Dönem raporu alınamadı.",
            };
          }
          return { period, snapshot: summarizeFinanceComparisonPeriod(data, currency, period) };
        } catch {
          return { period, snapshot: null, error: "Dönem raporu doğrulanamadı." };
        }
      }));
      if (active) setRows(results);
    }

    void load().catch(() => {
      if (active) setRows("failed");
    });
    return () => { active = false; };
  }, [companyId, currency]);

  if (!rows) return <p>Finans dönemleri yükleniyor…</p>;
  if (rows === "failed") return <p role="alert">Finans dönemleri yüklenemedi.</p>;
  const monthly = financeComparisonDifference(rows[0].snapshot, rows[1].snapshot);
  const yearly = financeComparisonDifference(rows[0].snapshot, rows[2].snapshot);
  const amount = (cents: bigint) => {
    const negative = cents < BigInt(0);
    return (negative ? "-" : "") + formatRentReceivable(negative ? -cents : cents, currency);
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        Seçili şirket ve para biriminin tamamlanan aylarındaki kesinleşmiş mali fişler karşılaştırılır.
        Eksik veya sınıflandırılmamış dönemler fark hesabına girmez.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead>
            <tr>{["Dönem", "Gelir", "Gider", "Sonuç", "Durum"].map((label) => (
              <th key={label} scope="col" className="p-2">{label}</th>
            ))}</tr>
          </thead>
          <tbody>
            {rows.map(({ period, snapshot, error }, index) => (
              <tr key={period.start} className="border-t [&>td]:p-2">
                <th scope="row" className="p-2 font-normal">
                  {headings[index]} · {monthFormatter.format(new Date(period.start + "T00:00:00Z"))}
                </th>
                {figureKeys.map((key) => (
                  <td key={key}>{snapshot?.status === "complete" ? amount(snapshot.figures[key]) : "—"}</td>
                ))}
                <td>{error ?? (snapshot?.status === "empty" ? "Kesinleşmiş fiş yok" :
                  snapshot?.status === "unclassified" ? "Sınıflandırma eksik" : "")}</td>
              </tr>
            ))}
            {([
              ["Aylık fark", monthly],
              ["Yıllık fark", yearly],
            ] as const).map(([label, difference]) => (
              <tr key={label} className="border-t font-semibold [&>td]:p-2">
                <th scope="row" className="p-2">{label}</th>
                {figureKeys.map((key) => (
                  <td key={key}>{difference ? amount(difference[key]) : "—"}</td>
                ))}
                <td>{difference ? "" : "Karşılaştırılabilir dönem yok"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function FinanceManagementComparison({ companyId, currency }: {
  companyId: string;
  currency: string;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-semibold">Kesinleşmiş finans dönemleri</h3>
      <button type="button" aria-expanded={expanded} className="rounded-lg border px-3 py-2 text-sm"
        onClick={() => setExpanded((current) => !current)}>
        {expanded ? "Dönem karşılaştırmasını gizle" : "Dönem karşılaştırmasını göster"}
      </button>
      {expanded && <FinanceComparisonTable key={companyId + ":" + currency} companyId={companyId} currency={currency} />}
    </section>
  );
}
