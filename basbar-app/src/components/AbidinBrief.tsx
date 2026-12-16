"use client";
import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";
import {
  figures,
  minor,
  purchase,
  totals,
  type DocumentFlow,
} from "../lib/flow";
import { formatMoney, type FamilyCurrency } from "../lib/family-finance";
export default function AbidinBrief({
  company,
  open,
}: {
  company: string;
  open: (v: string) => void;
}) {
  const [db] = useState(createClient),
    [currency, choose] = useState<FamilyCurrency>("TRY");
  const [today] = useState(() =>
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(
      new Date(),
    ),
  );
  const [report, show] = useState<DocumentFlow[]>(),
    [error, fail] = useState(false);
  useEffect(() => {
    let alive = true;
    db.rpc("finance_flow", {
      c: company,
      op: "read",
      body: { currency, day: today },
    }).then((r) => {
      if (!alive) return;
      if (r.error || !Array.isArray(r.data?.invoices)) {
        fail(true);
        return;
      }
      show(r.data.invoices);
    });
    return () => {
      alive = false;
    };
  }, [db, company, currency, today]);
  const money = (v: bigint) => formatMoney(v, currency);
  const a = totals(report ?? []);
  const items = (report ?? [])
    .flatMap((d) => {
      const due = figures(d).available;
      return [
        ...(due > 0 ? [{ day: d.due, ref: d.number, value: due }] : []),
        ...d.promises.map((p) => ({
          day: p.due,
          ref: d.number + " / " + p.ref,
          value: minor(p.amount),
        })),
      ].map((v) => ({ ...v, party: d.party, out: purchase(d) }));
    })
    .filter((t) => Date.parse(t.day) - Date.parse(today) <= 7 * 86400000)
    .sort((x, y) => x.day.localeCompare(y.day));
  return (
    <section className="bg-white rounded-xl border p-6 space-y-4">
      <h2 className="text-xl font-bold">Günün finans özeti · {today}</h2>
      <p className="text-sm">
        Proje bağlantılı faturalar üzerinden kurallı hesaplama. Yapay zekâ
        bağlantısı kapalı. Bu ekran işlem yapmaz.
      </p>
      <select
        aria-label="Özet para birimi"
        className="border rounded p-2"
        value={currency}
        onChange={(e) => {
          show(undefined);
          fail(false);
          choose(e.target.value as FamilyCurrency);
        }}
      >
        {["TRY", "USD", "EUR"].map((k) => (
          <option key={k}>{k}</option>
        ))}
      </select>
      {error ? (
        <p>Finans ve proje erişimi doğrulanamadı.</p>
      ) : !report ? (
        <p>Okunuyor…</p>
      ) : !report.length ? (
        <p>Bu para biriminde bağlı fatura yok.</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ["Kalan borç", money(a[8])],
              ["Kalan alacak", money(a[9])],
              ["Gerçekleşen net nakit", money(a[10])],
            ].map(([label, sum]) => (
              <div key={label} className="bg-slate-50 rounded-lg p-4">
                {label}
                <strong className="block text-xl">{sum}</strong>
              </div>
            ))}
          </div>
          <h3 className="font-semibold">Gecikenler ve önümüzdeki 7 gün</h3>
          {!items.length && <p>Bu aralıkta açık vade yok.</p>}
          {items.map((item, i) => (
            <p
              key={i}
              className={
                "border-b py-2 " + (item.day < today ? "text-red-800" : "")
              }
            >
              {item.day} · {item.day < today ? "Vadesi geçti · " : ""}
              {item.out ? "Ödeme" : "Tahsilat"} · {item.party} · {item.ref} ·{" "}
              {money(item.value)}
            </p>
          ))}
          <button
            className="rounded bg-slate-900 text-white p-3"
            onClick={() => open("Fatura Yönetimi")}
          >
            İlgili faturalara git
          </button>
        </>
      )}
    </section>
  );
}
