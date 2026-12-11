"use client";

import { useState, type FormEvent } from "react";
import {
  formatCents,
  parseTryCents,
  toForeignCents,
  validateTcmbRates,
  type TcmbRates,
} from "../lib/tcmb-fx";

type RateType = "selling" | "buying";
type HistoryRow = TcmbRates & {
  id: string;
  tryCents: bigint;
  transactionDate: string;
};

function todayIstanbul() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (name: string) =>
    parts.find((part) => part.type === name)?.value ?? "";
  return value("year") + "-" + value("month") + "-" + value("day");
}

export default function HistoricalFxPanel() {
  const [date, setDate] = useState(todayIstanbul);
  const [amount, setAmount] = useState("");
  const [side, setSide] = useState<RateType>("selling");
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function addTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cents = parseTryCents(amount);
    if (cents === null || cents <= BigInt(0)) {
      setError("Geçerli ve sıfırdan büyük bir TL tutarı girin.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/tcmb-rates?date=" + encodeURIComponent(date), {
        cache: "no-store",
      });
      const raw: unknown = await response.json();
      if (!response.ok) {
        const apiError = raw && typeof raw === "object" && "error" in raw &&
          typeof raw.error === "string" ? raw.error : "TCMB kuru alınamadı.";
        setError(apiError);
        return;
      }
      const data = validateTcmbRates(raw, date);
      setRows((items) => [...items, {
        ...data,
        transactionDate: date,
        tryCents: cents,
        id: crypto.randomUUID(),
      }]);
      setAmount("");
    } catch {
      setError("TCMB kur verisi doğrulanamadı veya servise bağlanılamadı.");
    } finally {
      setBusy(false);
    }
  }

  const totals = rows.reduce((acc, row) => {
    acc.tryCents += row.tryCents;
    acc.usdCents += toForeignCents(
      row.tryCents, row.currencies.USD[side], row.currencies.USD.unit,
    );
    acc.eurCents += toForeignCents(
      row.tryCents, row.currencies.EUR[side], row.currencies.EUR.unit,
    );
    return acc;
  }, { tryCents: BigInt(0), usdCents: BigInt(0), eurCents: BigInt(0) });

  return (
    <section className="space-y-4 rounded-xl border bg-white p-6 text-slate-900">
      <div>
        <h3 className="text-lg font-semibold">Tarihsel TCMB döviz analizi</h3>
        <p className="text-sm text-slate-600">
          Her TL hareketini kendi tarihinin USD/EUR kuruyla hesaplar. Toplamı
          bugünkü kura bölmez. Bu geçici analiz ekranı kayıt oluşturmaz;
          cari hesap ve proje maliyeti entegrasyonu ayrıca yapılacaktır.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <label className="flex items-center gap-2 text-sm">
          Kur tipi
          <select
            className="rounded-lg border p-2"
            value={side}
            onChange={(event) => setSide(event.target.value as RateType)}
          >
            <option value="selling">Döviz satış</option>
            <option value="buying">Döviz alış</option>
          </select>
        </label>
      </div>
      <form onSubmit={addTransaction} className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          İşlem tarihi
          <input
            className="rounded-lg border p-2"
            type="date"
            min="2005-01-01"
            max={todayIstanbul()}
            required
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          TL tutarı
          <input
            className="rounded-lg border p-2"
            value={amount}
            placeholder="100.000,00"
            inputMode="decimal"
            required
            onChange={(event) => setAmount(event.target.value)}
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50"
        >
          {busy ? "Kur kontrol ediliyor…" : "Hareket ekle"}
        </button>
      </form>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      {rows.length > 0 && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ["Toplam TL", formatCents(totals.tryCents, "TRY")],
              ["Tarihsel USD", formatCents(totals.usdCents, "USD")],
              ["Tarihsel EUR", formatCents(totals.eurCents, "EUR")],
            ].map(([label, value]) => (
              <div className="rounded-lg border p-3" key={label}>
                <p className="text-xs text-slate-600">{label}</p>
                <p className="font-semibold">{value}</p>
              </div>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[48rem] text-left text-sm">
              <thead>
                <tr>
                  {["İşlem günü", "TCMB kur günü", "TL", "USD kuru", "USD karşılığı", "EUR kuru", "EUR karşılığı", "İşlem"].map((title) => (
                    <th className="p-2" key={title} scope="col">{title}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-t [&>td]:p-2">
                    <td>{row.transactionDate}</td>
                    <td>
                      <a href={row.url} target="_blank" rel="noreferrer" className="underline">
                        {row.rateDate}
                      </a>
                      {row.rateDate !== row.transactionDate && (
                        <span className="block text-xs text-amber-800">
                          Son yayımlanan iş günü
                        </span>
                      )}
                    </td>
                    <td>{formatCents(row.tryCents, "TRY")}</td>
                    <td>{row.currencies.USD[side]}</td>
                    <td>{formatCents(
                      toForeignCents(row.tryCents, row.currencies.USD[side], row.currencies.USD.unit),
                      "USD",
                    )}</td>
                    <td>{row.currencies.EUR[side]}</td>
                    <td>{formatCents(
                      toForeignCents(row.tryCents, row.currencies.EUR[side], row.currencies.EUR.unit),
                      "EUR",
                    )}</td>
                    <td>
                      <button
                        type="button"
                        className="rounded-lg border px-2 py-1"
                        onClick={() => setRows((items) => items.filter((item) => item.id !== row.id))}
                        aria-label={row.transactionDate + " tarihli hareketi kaldır"}
                      >
                        Kaldır
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="text-xs text-slate-600">
        Kaynak: TCMB gösterge niteliğindeki günlük döviz kurları. İş günü olmayan
        tarihlerde son yayımlanmış kur günü ayrıca gösterilir. Bu rapor
        yönetimsel karşılaştırmadır; tek başına muhasebe kur değerlemesi değildir.
      </p>
    </section>
  );
}
