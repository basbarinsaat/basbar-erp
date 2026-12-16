"use client";
import { useState } from "react";
import { createClient } from "../lib/supabase/client";
import { statements } from "../lib/period-totals";
import { formatMoney, type FamilyCurrency } from "../lib/family-finance";
type Lines = Parameters<typeof statements>[0];
const labels = [
  "Varlıklar",
  "Yükümlülükler",
  "Özkaynak hesapları",
  "Kapanmamış gelir ve gider bakiyesi",
  "Dönem geliri",
  "Dönem gideri",
  "Dönem sonucu",
];
const box = "rounded border bg-white p-2";
export default function PeriodComparison({
  companyId,
  rows,
  start,
  end,
  currency,
}: {
  companyId: string;
  rows: Lines;
  start: string;
  end: string;
  currency: FamilyCurrency;
}) {
  const [db] = useState(createClient);
  const [lines, set] = useState<bigint[][]>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [company, name] = useState("");
  const previous = (day: string) => {
    const d = new Date(day + "T00:00:00Z");
    d.setUTCFullYear(d.getUTCFullYear() - 1);
    if (d.getUTCMonth() + 1 !== Number(day.slice(5, 7))) d.setUTCDate(0);
    return d.toISOString().slice(0, 10);
  };
  const a = previous(start),
    b = previous(end);
  async function compare() {
    wait(true);
    fail("");
    set(undefined);
    try {
      const [accounts, history, org] = await Promise.all([
        db
          .from("finance_accounts")
          .select("code,kind", { count: "exact" })
          .eq("company_id", companyId),
        db.rpc("get_finance_trial_balance", {
          p_company_id: companyId,
          p_currency: currency,
          p_start_date: a,
          p_end_date: b,
        }),
        db.from("companies").select("name").eq("id", companyId).single(),
      ]);
      if (
        accounts.error ||
        history.error ||
        org.error ||
        accounts.count !== accounts.data.length
      )
        throw Error("Karşılaştırma yüklenemedi.");
      name(org.data.name);
      const values = (r: Lines) => {
        const s = statements(r, accounts.data);
        if (s.missing.length)
          throw Error("Sınıflandırılmamış hesaplar · " + s.missing.join(", "));
        return [
          s.assets,
          s.liabilities,
          s.equity,
          s.carry,
          s.income,
          s.expense,
          s.result,
        ];
      };
      const current = values(rows);
      const prior = history.data?.rows?.length
        ? values(history.data.rows)
        : null;
      set(current.map((v, i) => (prior ? [v, prior[i], v - prior[i]] : [v])));
    } catch (e) {
      fail(e instanceof Error ? e.message : "Dönem okunamadı.");
    } finally {
      wait(false);
    }
  }
  const titles = [
    "Hesap grubu",
    start + " / " + end,
    ...(lines?.[0].length === 3 ? [a + " / " + b, "Değişim"] : []),
  ];
  function download() {
    if (!lines) return;
    const table = [
      ["BAŞBAR DİJİTAL YAZILIM", company, currency],
      titles,
      ...lines.map((row, i) => [
        labels[i],
        ...row.map((n) =>
          formatMoney(n, currency).split(" ")[0].replaceAll(".", ""),
        ),
      ]),
    ];
    const csv = table
      .map((r) =>
        r
          .map(
            (v) =>
              '"' +
              (/^[=+@\t]/.test(v) ? "'" : "") +
              v.replaceAll('"', '""') +
              '"',
          )
          .join(";"),
      )
      .join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }),
    );
    link.download = "Basbar-" + end + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }
  return (
    <section className="bg-slate-50 p-4 rounded-lg space-y-3 text-sm">
      <button className={box} disabled={busy || !rows.length} onClick={compare}>
        Bilanço ve gelir tablosu · Geçen yılla karşılaştır
      </button>
      {!rows.length && (
        <p>Hesap hareketi bulunmadığı için rapor oluşturulmadı.</p>
      )}
      {error && <p role="alert">{error}</p>}
      {lines && (
        <>
          <div className="period-print overflow-auto">
            <h3 className="font-bold">
              BAŞBAR DİJİTAL YAZILIM · {company} · Yönetim raporu
            </h3>
            <p>
              ERP hesap sınıflarından türetilmiştir. Resmî mali tablo yerine
              kullanılmaz.
            </p>
            {lines[0].length === 1 && (
              <p>Geçen yılın aynı dönemi için kayıt bulunamadı.</p>
            )}
            <table className="w-full text-right whitespace-nowrap">
              <thead>
                <tr>
                  {titles.map((t) => (
                    <th key={t} className="p-2">
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lines.map((row, i) => (
                  <tr className="border-t" key={i}>
                    <th className="text-left py-2">{labels[i]}</th>
                    {row.map((n, j) => (
                      <td key={j} className="p-2">
                        {formatMoney(n, currency)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className={box} onClick={download}>
            Excel için CSV
          </button>{" "}
          <button
            className={box}
            onClick={() => {
              document.body.classList.add("printing-period");
              try {
                window.print();
              } finally {
                document.body.classList.remove("printing-period");
              }
            }}
          >
            PDF / Yazdır
          </button>
        </>
      )}
    </section>
  );
}
