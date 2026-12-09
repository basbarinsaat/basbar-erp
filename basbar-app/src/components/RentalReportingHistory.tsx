"use client";

import { useEffect, useState } from "react";
import { formatDecimalCurrency } from "../lib/rent-receivable-horizons";
import { createClient } from "../lib/supabase/client";

type Amounts = {
  gross: string;
  cash: string;
  last_year_gross: string;
  last_year_cash: string;
};

type History = {
  months: ({ month: string } & Amounts)[];
  totals: Amounts;
};

const monthFormat = new Intl.DateTimeFormat("tr-TR", {
  month: "long",
  year: "numeric",
  timeZone: "Europe/Istanbul",
});
const columns = ["gross", "last_year_gross", "cash", "last_year_cash"] as const;

export default function RentalReportingHistory({
  companyId,
  currency,
}: {
  companyId: string;
  currency: string;
}) {
  const [history, setHistory] = useState<History | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const result = await createClient().rpc("get_rent_reporting_history", {
          p_company_id: companyId,
          p_currency: currency,
        });
        if (!active) return;
        if (result.error || !result.data) {
          setError(
            result.error?.code === "42501"
              ? "Bu şirketin kira geçmişini görüntüleme yetkiniz yok."
              : "Kira geçmişi yüklenemedi.",
          );
          return;
        }
        setHistory(result.data as History);
      } catch {
        if (active) setError("Kira geçmişi yüklenemedi.");
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [companyId, currency]);

  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Aylık ve yıllık kira karşılaştırması</h3>
      {error ? (
        <p role="alert">{error}</p>
      ) : history ? (
        <>
          <p className="text-sm text-slate-600">
            Tamamlanan aylar geçen yılın aynı ayıyla karşılaştırılır. Tahakkuk
            ve tahsilat kendi işlem tarihine göre gösterilir.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-left text-sm">
              <thead>
                <tr>
                  {[
                    "Ay",
                    "Brüt tahakkuk",
                    "Geçen yıl tahakkuk",
                    "Tahsilat",
                    "Geçen yıl tahsilat",
                  ].map((label) => (
                    <th key={label} scope="col" className="p-2">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {history.months.map((row) => (
                  <tr key={row.month} className="border-t">
                    <th scope="row" className="p-2 font-normal">
                      {monthFormat.format(new Date(row.month + "T00:00:00Z"))}
                    </th>
                    {columns.map((key) => (
                      <td key={key} className="p-2">
                        {formatDecimalCurrency(row[key], currency)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t font-semibold">
                  <th scope="row" className="p-2">
                    12 ay toplamı
                  </th>
                  {columns.map((key) => (
                    <td key={key} className="p-2">
                      {formatDecimalCurrency(history.totals[key], currency)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      ) : (
        <p>Kira geçmişi yükleniyor…</p>
      )}
    </section>
  );
}
