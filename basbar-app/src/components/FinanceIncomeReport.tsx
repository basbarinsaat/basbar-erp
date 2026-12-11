"use client";

import { useEffect, useState } from "react";
import { formatDecimalCurrency } from "../lib/rent-receivable-horizons";
import { createClient } from "../lib/supabase/client";
import {
  validateIncomeReport,
  exportIncomeReportCsv,
  type IncomeReportSnapshot,
} from "../lib/finance-income-validation";

type Report = IncomeReportSnapshot;

export default function FinanceIncomeReport({
  companyId,
  currency,
  start,
  end,
}: {
  companyId: string;
  currency: string;
  start: string;
  end: string;
}) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const result = await createClient().rpc("get_finance_income_report", {
          p_company_id: companyId,
          p_currency: currency,
          p_start_date: start,
          p_end_date: end,
        });
        if (!active) return;
        if (result.error || !result.data) {
          const messages: Record<string, string> = {
            "42501":
              "Bu şirketin gelir ve gider raporunu görüntüleme yetkiniz yok.",
            "22023": "Gelir ve gider raporu dönemi geçersiz.",
          };
          setError(
            messages[result.error?.code ?? ""] ??
              "Gelir ve gider raporu yüklenemedi.",
          );
          return;
        }
        setReport(validateIncomeReport(
          result.data as Report, currency, start, end,
        ));
      } catch {
        if (active) {
          setReport(null);
          setError("Gelir/gider raporu yüklenemedi veya toplamları tutarsız.");
        }
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [companyId, currency, start, end]);

  const format = (amount: string | null) =>
    formatDecimalCurrency(amount, currency);
  const incomplete = !!report?.unclassified.length;

  function downloadIncomeCsv() {
    if (!report || !report.entry_count) return;
    try {
      const csv = exportIncomeReportCsv(report, currency, start, end);
      const url = URL.createObjectURL(new Blob([csv], {
        type: "text/csv;charset=utf-8",
      }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "TASLAK-donem-gelir-gider-" + currency +
        "-" + start + "-" + end + ".csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message :
        "Dönem gelir/gider CSV verisi doğrulanamadı.");
    }
  }

  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-semibold">Dönem gelir ve gideri</h3>
      {error ? (
        <p role="alert">{error}</p>
      ) : !report ? (
        <p>Gelir ve gider raporu yükleniyor…</p>
      ) : report.entry_count === 0 ? (
        <p>Bu dönem ve para biriminde kesinleşmiş fiş bulunmuyor.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-600">
              Sistem içinde kesinleşmiş mali fişler; resmi vergi veya bilanço beyanı değildir.
            </p>
            <button type="button" className="rounded-lg border px-3 py-2 text-sm"
              onClick={downloadIncomeCsv}>
              Gelir/gider CSV indir
            </button>
          </div>
          <dl className="grid gap-3 sm:grid-cols-3">
            {[
              ["Sınıflandırılmış gelir", report.revenue],
              ["Sınıflandırılmış gider", report.expense],
              ["Dönem sonucu", report.result],
            ].map(([label, amount]) => (
              <div key={label} className="rounded-lg border p-3">
                <dt>{label}</dt>
                <dd className="font-semibold">{format(amount)}</dd>
              </div>
            ))}
          </dl>
          {incomplete && (
            <p role="status" className="text-amber-800">
              Dönem sonucunu hesaplamak için hesap planında tanımlanması gereken
              kodlar: {report.unclassified.join(", ")}.
            </p>
          )}
          {report.rows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    {["Hesap kodu", "Hesap adı", "Sınıf", "Dönem tutarı"].map(
                      (label) => (
                        <th key={label} scope="col" className="p-2">
                          {label}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((row) => (
                    <tr key={row.code} className="border-t [&>td]:p-2">
                      <th scope="row" className="p-2">
                        {row.code}
                      </th>
                      <td>{row.name}</td>
                      <td>{row.kind === "revenue" ? "Gelir" : "Gider"}</td>
                      <td>{format(row.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
