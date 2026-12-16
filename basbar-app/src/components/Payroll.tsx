"use client";
import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
import PayrollPeriod from "./PayrollPeriod";
import WageCheck from "./WageCheck";
import { excel } from "./TradeGrid";
import { formatMoney } from "../lib/family-finance";
import { movementNames, payroll, type Movement } from "../lib/period-totals";
const box = "rounded-lg bg-white border p-2 min-w-0";
const money = (v: bigint | null) =>
  v === null ? "Ücret bekleniyor" : formatMoney(v, "TRY");
export default function Payroll({
  pane = 0,
  company,
  people,
  today,
}: {
  pane?: number;
  company: string;
  people: { id: string; full_name: string; employee_code: string }[];
  today: string;
}) {
  const [employee, select] = useState(""),
    [month, period] = useState(today.slice(0, 7));
  return (
    <details
      open={pane > 0 && pane < 6}
      className="rounded-xl border p-4 text-sm"
    >
      <summary className="font-bold cursor-pointer">
        Personel hareketleri ve ön bordro
      </summary>
      <p className="my-3">
        Net ücret ve onaylı TL karşılıklarından hesaplanır. Resmî bordro ve SGK
        hesabı yapılmaz. Ödeme kaydı bankaya talimat göndermez.
      </p>
      <select
        className={box}
        aria-label="Personel"
        value={employee}
        onChange={(e) => select(e.target.value)}
      >
        <option value="">Personel seçin</option>
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.employee_code} · {p.full_name}
          </option>
        ))}
      </select>
      <input
        className={box}
        type="month"
        value={month}
        max={today.slice(0, 7)}
        onChange={(e) => period(e.target.value)}
      />
      {employee && month && month <= today.slice(0, 7) && (
        <Entries
          pane={pane}
          key={company + employee + month}
          company={company}
          employee={employee}
          fullName={people.find((p) => p.id === employee)?.full_name || ""}
          month={month}
          today={today}
        />
      )}
    </details>
  );
}
function Entries({
  fullName,
  pane,
  company,
  employee,
  month,
  today,
}: {
  pane: number;
  company: string;
  fullName: string;
  employee: string;
  month: string;
  today: string;
}) {
  const [db] = useState(createClient),
    [rows, load] = useState<Movement[]>(),
    [msg, message] = useState(""),
    [version, refresh] = useState(0),
    [kind, choose] = useState(
      pane === 2 ? "paid_leave" : pane === 3 ? "worked" : "base",
    ),
    [busy, wait] = useState(false);
  const [y, m] = month.split("-").map(Number);
  const end = [
    month + "-" + new Date(Date.UTC(y, m, 0)).getUTCDate(),
    today,
  ].sort()[0];
  useEffect(() => {
    let live = true;
    db.from("payroll_inputs")
      .select("reference,occurred_on,kind,amount::text,quantity", {
        count: "exact",
      })
      .eq("company_id", company)
      .eq("employee_id", employee)
      .gte("occurred_on", month + "-01")
      .lte("occurred_on", end)
      .order("occurred_on")
      .then((r) => {
        if (!live) return;
        if (r.error || r.count !== r.data.length) {
          message("Dönem hareketleri tam okunamadı.");
          return;
        }
        load(r.data as unknown as Movement[]);
      });
    return () => {
      live = false;
    };
  }, [db, company, employee, month, end, version]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !rows) return;
    const form = e.currentTarget;
    const d = Object.fromEntries(new FormData(form));
    if (!confirm("Hareket personel kartına kalıcı olarak eklensin mi?")) return;
    wait(true);
    const r = await db.from("payroll_inputs").insert({
      company_id: company,
      employee_id: employee,
      kind,
      amount: String(d.amount ?? "0").replace(",", "."),
      reference: String(d.reference).trim().toUpperCase(),
      quantity: d.quantity,
      occurred_on: d.day,
    });
    wait(false);
    if (r.error) {
      message(
        r.error.code === "23505"
          ? "Ücret veya referans zaten kayıtlı."
          : "Tutar, yetki ve tarih bilgilerini kontrol edin.",
      );
      return;
    }
    form.reset();
    choose("base");
    load(undefined);
    refresh((n) => n + 1);
    message("Hareket kaydedildi.");
  }
  const allowed = (k: string) =>
    pane === 2
      ? k.includes("leave") || k === "sick"
      : pane === 3
        ? k.includes("leave") || ["worked","overtime", "absence", "sick"].includes(k)
        : true;
  const t = payroll(rows ?? []);
  return (
    <div className="space-y-3 mt-3">
      {msg && <p role="status">{msg}</p>}
      {rows && [4,5].includes(pane) && <PayrollPeriod company={company} employee={employee} month={month} fullName={fullName} rows={rows}/>}
      {rows && pane === 4 && <WageCheck month={month}/> }
      {rows && (
        <>
          {pane >= 2 && pane <= 5 && (
            <section className="overflow-auto p-2">
              <h3 className="font-bold">
                {fullName} · {month} · Dönem dökümü
              </h3>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th>Hareket</th>
                    <th>Gün / saat / adet</th>
                    <th>TL karşılığı</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(movementNames)
                    .filter(
                      ([k]) => allowed(k) && rows.some((r) => r.kind === k),
                    )
                    .map(([k, label]) => {
                      const group = rows.filter((r) => r.kind === k);
                      return (
                        <tr key={k}>
                          <td>{label}</td>
                          <td>
                            {(
                              group.reduce(
                                (n, r) =>
                                  n + Math.round(Number(r.quantity) * 100),
                                0,
                              ) / 100
                            ).toLocaleString("tr-TR")}
                          </td>
                          <td>
                            {money(
                              group.reduce(
                                (n, r) =>
                                  n +
                                  BigInt(Math.round(Number(r.amount) * 100)),
                                BigInt(0),
                              ),
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
              <button
                className={box}
                onClick={() =>
                  excel(
                    rows
                      .filter((r) => allowed(r.kind))
                      .map((r) => ({
                        id: r.reference,
                        cells: [
                          r.occurred_on,
                          r.reference,
                          movementNames[r.kind],
                          String(r.quantity),
                          Math.round(Number(r.amount) * 100),
                        ],
                      })),
                    ["Tarih", "Belge", "İşlem", "Miktar", "Tutar (TL)"],
                    fullName + " · " + month,
                    "Dönem sonu kalan " + money(t.remaining),
                  )
                }
              >
                Excel indir
              </button>
            </section>
          )}
          <div className="grid gap-2 md:grid-cols-5">
            {[t.base, t.add, t.cut, t.paid, t.remaining].map((n, i) => (
              <div className="bg-slate-100 p-3 rounded-lg" key={i}>
                {
                  [
                    "Net ücret",
                    "Ek kazanç",
                    "Kesinti",
                    "Avans ve ödemeler",
                    "Kalan",
                  ][i]
                }
                <b className="block">{money(n)}</b>
              </div>
            ))}
          </div>
          <form
            hidden={pane === 5}
            className={pane === 5 ? "hidden" : "grid gap-2 sm:grid-cols-3"}
            onSubmit={submit}
          >
            <input
              className={box}
              type="date"
              name="day"
              min={month + "-01"}
              max={end}
              defaultValue={end}
              required
            />
            <select
              className={box}
              value={kind}
              onChange={(e) => choose(e.target.value)}
            >
              {Object.entries(movementNames)
                .filter(([k]) => allowed(k))
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </select>
            <label>
              Miktar (
              {kind === "overtime"
                ? "saat"
                : kind.includes("leave") || ["worked","absence", "sick"].includes(kind)
                  ? "gün"
                  : "adet"}
              ){" "}
              <input
                className={box + " w-24"}
                type="number"
                step=".01"
                min=".01"
                max={kind==="worked"?1:366}
                name="quantity"
                defaultValue="1"
                required
              />
            </label>
            <input
              key={kind}
              disabled={["worked","paid_leave", "annual_leave"].includes(kind)}
              name="amount"
              type="number"
              className={box}
              placeholder="Toplam TL karşılığı"
              min="0"
              step=".01"
              required
            />
            <input
              className={box}
              placeholder="Benzersiz belge referansı"
              name="reference"
              maxLength={120}
              required
            />
            <button
              disabled={busy}
              className="bg-slate-900 rounded text-white p-2"
            >
              Hareket ekle
            </button>
          </form>
          {pane === 5 && (
            <button onClick={() => window.print()}>Raporu yazdır</button>
          )}
          {rows
            .filter((r) => allowed(r.kind))
            .map((r) => (
              <p key={r.reference} className="border-b py-2">
                {r.occurred_on} · {r.reference} · {movementNames[r.kind]} ·{" "}
                {r.quantity} · {r.amount} TL
              </p>
            ))}
        </>
      )}
    </div>
  );
}
