"use client";

import { useMemo, useState } from "react";
import {
  collectHistoricalProjectEvents,
  summarizeHistoricalProjectFx,
  type HistoricalProjectFxTotals,
  type ProjectFxDocument,
  type ProjectFxPayment,
} from "../lib/project-historical-fx";
import { formatCents, validateTcmbRates, type TcmbRates } from "../lib/tcmb-fx";

type RateSide = "selling" | "buying";

export default function ProjectHistoricalFxReport({
  documents,
  payments,
  asOf,
}: {
  documents: ProjectFxDocument[];
  payments: ProjectFxPayment[];
  asOf: string;
}) {
  const [side, setSide] = useState<RateSide>("selling");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<{
    key: string;
    totals: HistoricalProjectFxTotals;
  } | null>(null);

  const eventResult = useMemo(() => {
    try {
      return {
        events: collectHistoricalProjectEvents(documents, payments, asOf),
        error: "",
      };
    } catch (error) {
      return {
        events: [] as ReturnType<typeof collectHistoricalProjectEvents>,
        error: error instanceof Error ? error.message : "Proje kaynak kayıtları geçersiz.",
      };
    }
  }, [documents, payments, asOf]);
  const { events } = eventResult;
  const key = useMemo(
    () => JSON.stringify(events.map((event) => [
      event.id, event.date, event.amountCents.toString(),
    ])) + ":" + side,
    [events, side],
  );
  const totals = result?.key === key ? result.totals : null;

  async function calculate() {
    if (!events.length || eventResult.error || loading) return;
    const uniqueDays = [...new Set(events.map((event) => event.date))];
    if (uniqueDays.length > 90) {
      setMessage("90 farklı işlem gününden fazlası için dönem veya proje seçimini daraltın.");
      return;
    }

    setLoading(true);
    setMessage("");
    try {
      // The server only sees public calendar dates; company amounts and
      // transaction descriptions are never submitted to the rate endpoint.
      const rates: Record<string, TcmbRates> = {};
      let current = 0;
      async function worker() {
        while (current < uniqueDays.length) {
          const date = uniqueDays[current++];
          const response = await fetch(
            "/api/tcmb-rates?date=" + encodeURIComponent(date),
            { cache: "no-store" },
          );
          if (!response.ok) {
            throw new Error(date + " tarihli TCMB kuru alınamadı (HTTP " +
              response.status + ").");
          }
          const parsed: unknown = await response.json();
          rates[date] = validateTcmbRates(parsed, date);
        }
      }
      await Promise.all(
        Array.from({ length: Math.min(uniqueDays.length, 4) }, () => worker()),
      );
      const converted = summarizeHistoricalProjectFx(events, rates, side);
      setResult({ key, totals: converted });
    } catch (error) {
      setResult(null);
      setMessage(error instanceof Error
        ? error.message
        : "Tarihsel TCMB kurları doğrulanamadı.");
    } finally {
      setLoading(false);
    }
  }

  const fmt = (amount: bigint, currency: "TRY" | "USD" | "EUR") =>
    formatCents(amount, currency);

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-slate-900">
      <div className="space-y-1">
        <h3 className="text-lg font-semibold">Proje maliyeti · Tarihsel USD/EUR</h3>
        <p className="text-sm text-slate-600">
          Maliyet belgelerini belge gününün, fiilen yapılan ödemeleri ödeme
          gününün TCMB kuruna çevirir. Henüz bankadan ödenmemiş çekler nakit
          karşılığına girmez. İki toplam birbirinden bağımsızdır;
          birlikte toplanmaz, kur farkından yeni borç oluşturulmaz.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          TCMB kur tipi
          <select
            aria-label="Proje kur tipi"
            className="rounded-lg border px-3 py-2"
            value={side}
            onChange={(event) => setSide(event.target.value as RateSide)}
          >
            <option value="selling">Döviz satış</option>
            <option value="buying">Döviz alış</option>
          </select>
        </label>
        <button
          type="button"
          disabled={loading || !!eventResult.error || events.length === 0}
          onClick={() => { void calculate(); }}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          {loading ? "Kurlar doğrulanıyor…" : "İşlem tarihlerine göre hesapla"}
        </button>
        <span className="text-sm text-slate-600">
          {events.length} maliyet/ödeme hareketi · {
            new Set(events.map((event) => event.date)).size
          } farklı tarih
        </span>
      </div>

      {eventResult.error && <p role="alert" className="text-sm text-red-700">{eventResult.error}</p>}
      {message && <p role="alert" className="text-sm text-amber-900">{message}</p>}
      {!events.length && !eventResult.error && <p className="text-sm text-slate-600">Bu rapor tarihinde TL hareketi bulunmuyor.</p>}
      {events.length > 0 && !totals && !loading && (
        <p className="text-sm text-slate-600">
          Hesaplamayı başlatın. İşlemler değişirse yeniden hesaplamak gerekir.
        </p>
      )}

      {totals && (
        <>
          <div className="grid gap-3 lg:grid-cols-2">
            {[
              {
                title: "Kesinleşmiş maliyet (tahakkuk)",
                try: totals.costTryCents,
                usd: totals.costUsdCents,
                eur: totals.costEurCents,
              },
              {
                title: "Fiilî nakit çıkışı (avanslar dahil)",
                try: totals.cashTryCents,
                usd: totals.cashUsdCents,
                eur: totals.cashEurCents,
              },
            ].map((item) => (
              <div className="rounded-lg border p-3" key={item.title}>
                <h4 className="text-sm font-semibold">{item.title}</h4>
                <p className="mt-2">{fmt(item.try, "TRY")}</p>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                  <span>USD: <strong>{fmt(item.usd, "USD")}</strong></span>
                  <span>EUR: <strong>{fmt(item.eur, "EUR")}</strong></span>
                </div>
              </div>
            ))}
          </div>
          {totals.fallbackDays.length > 0 && (
            <p className="text-sm text-amber-900">
              {totals.fallbackDays.length} işlem gününde resmi bülten
              yayımlanmadığından önceki son bülten kullanıldı. Kaynak tarihi
              aşağıdaki tabloda gösterilir.
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem] text-left text-sm">
              <thead>
                <tr>
                  {["İşlem", "Referans", "İşlem günü", "TCMB bülteni", "TL", "USD kuru", "USD karşılığı", "EUR kuru", "EUR karşılığı"].map((title) => (
                    <th scope="col" key={title} className="p-2">{title}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {totals.rows.map((row) => (
                  <tr key={row.id} className="border-t [&>td]:p-2">
                    <td>{row.type === "cost" ? "Maliyet" : "Nakit çıkışı"}</td>
                    <td>{row.reference}</td>
                    <td>{row.date}</td>
                    <td>
                      <a
                        className="underline underline-offset-2"
                        href={row.rateSourceUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {row.rateDate}
                      </a>
                    </td>
                    <td>{fmt(row.amountCents, "TRY")}</td>
                    <td>{row.usdRate}</td>
                    <td>{fmt(row.usdCents, "USD")}</td>
                    <td>{row.eurRate}</td>
                    <td>{fmt(row.eurCents, "EUR")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <p className="text-xs text-slate-600">
        TCMB gösterge kurları yönetimsel karşılaştırma içindir; banka işlem
        kuru, gerçek döviz alış/satışı veya resmî muhasebe değerlemesi değildir.
        Bu ekran döviz kurunu veri tabanına kaydetmez; tarihsel kur arşivi ve
        rapor mutabakatı ayrıca geliştirilecektir.
      </p>
    </section>
  );
}
