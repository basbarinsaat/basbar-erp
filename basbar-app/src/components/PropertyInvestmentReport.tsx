"use client";

import { useEffect, useState } from "react";
import { formatRentReceivable } from "../lib/rent-receivable-horizons";
import { createClient } from "../lib/supabase/client";

type Investment = {
  id: string;
  code: string;
  name: string;
  acquisition_cost: string | null;
  book_value: string | null;
  market_value: string | null;
  valuation_date: string | null;
  annual_rent: string | null;
  gross_yield: string | null;
  gross_payback_years: string | null;
  appreciation: string | null;
  monthly_vacancy_cost: string | null;
  portfolio_share: string | null;
};

const unavailable = "—";

function money(value: string | null, currency: string) {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value ?? "");
  if (!match) return unavailable;
  const cents =
    BigInt(match[2]) * BigInt(100) + BigInt((match[3] ?? "").padEnd(2, "0"));
  return match[1] + formatRentReceivable(cents, currency);
}

function percent(value: string | null) {
  return value === null ? unavailable : "%" + value.replace(".", ",");
}

const dateFormatter = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "short",
  timeZone: "Europe/Istanbul",
});

function InvestmentTable({
  companyId,
  currency,
}: {
  companyId: string;
  currency: string;
}) {
  const [rows, setRows] = useState<Investment[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const result = await createClient().rpc(
          "get_property_investment_report",
          {
            p_company_id: companyId,
            p_currency: currency,
          },
        );
        if (!active) return;
        if (result.error || !Array.isArray(result.data)) {
          setError(
            result.error?.code === "42501"
              ? "Bu şirketin yatırım raporunu görüntüleme yetkiniz yok."
              : "Taşınmaz yatırım raporu yüklenemedi.",
          );
          return;
        }
        setRows(result.data);
      } catch {
        if (active) setError("Taşınmaz yatırım raporu yüklenemedi.");
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [companyId, currency]);

  if (error) return <p role="alert">{error}</p>;
  if (!rows) return <p>Yatırım raporu yükleniyor…</p>;
  if (!rows.length) return <p>Bu para biriminde aktif taşınmaz bulunmuyor.</p>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full whitespace-nowrap text-left text-sm">
        <thead>
          <tr>
            {[
              "Taşınmaz",
              "Alış maliyeti",
              "Defter değeri",
              "Piyasa değeri",
              "Değerleme tarihi",
              "Yıllıklandırılmış kira",
              "Brüt getiri",
              "Brüt geri dönüş",
              "Değer artışı",
              "Aylık boş kalma maliyeti",
              "Portföy payı",
            ].map((label) => (
              <th key={label} scope="col" className="p-2">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-t border-gray-700 [&>td]:p-2">
              <th scope="row" className="p-2">
                {row.code} · {row.name}
              </th>
              <td>{money(row.acquisition_cost, currency)}</td>
              <td>{money(row.book_value, currency)}</td>
              <td>{money(row.market_value, currency)}</td>
              <td>
                {row.valuation_date
                  ? dateFormatter.format(
                      new Date(row.valuation_date + "T00:00:00Z"),
                    )
                  : unavailable}
              </td>
              <td>{money(row.annual_rent, currency)}</td>
              <td>{percent(row.gross_yield)}</td>
              <td>
                {row.gross_payback_years === null
                  ? unavailable
                  : row.gross_payback_years.replace(".", ",") + " yıl"}
              </td>
              <td>{money(row.appreciation, currency)}</td>
              <td>{money(row.monthly_vacancy_cost, currency)}</td>
              <td>{percent(row.portfolio_share)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PropertyInvestmentReport({
  companyId,
}: {
  companyId: string;
}) {
  const [currency, setCurrency] = useState("TRY");

  return (
    <section className="space-y-4 rounded-xl bg-[#111E31] p-6 text-white">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-[#B99755]">
          Taşınmaz yatırım verimliliği
        </h2>
        <select
          aria-label="Para birimi"
          value={currency}
          onChange={(event) => setCurrency(event.target.value)}
          className="rounded-lg bg-[#0B1424] p-2"
        >
          {["TRY", "USD", "EUR"].map((code) => (
            <option key={code}>{code}</option>
          ))}
        </select>
      </div>
      <p className="text-sm text-gray-300">
        Yıllık tutar, yürürlükteki sözleşme kirasının KDV hariç yıllık
        karşılığıdır. Brüt getiri piyasa değerine, brüt geri dönüş alış
        maliyetine göre hesaplanır. Net getiri için işletme gideri verisi
        gerekiyor. Eksik göstergeler — ile gösterilir.
      </p>
      <InvestmentTable
        key={companyId + currency}
        companyId={companyId}
        currency={currency}
      />
    </section>
  );
}
