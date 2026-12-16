"use client";

import { useMemo, useState } from "react";
import {
  buildRentFollowupReport,
  exportRentFollowupCsv,
  exportRentMaturityCsv,
  type RentFollowupSource,
  type RentFollowupCurrency,
} from "../lib/rent-collection-followup";
import { formatRentReceivable } from "../lib/rent-receivable-horizons";

type Props = {
  companyId: string;
  asOf: string;
  currency: RentFollowupCurrency;
  receivables: RentFollowupSource[];
};

/** A read-only child of the existing company-authorized rent RPC result. */
function RentFollowupExportInner({
  asOf, currency, receivables,
}: Props) {
  const [error, setError] = useState("");
  const result = useMemo(() => {
    try {
      return {
        report: buildRentFollowupReport(receivables, asOf, currency),
        error: "",
      };
    } catch (cause) {
      return {
        report: null,
        error: cause instanceof Error
          ? cause.message : "Kira takip raporu doğrulanamadı.",
      };
    }
  }, [receivables, asOf, currency]);
  const report = result.report;

  function download(scope: "followup" | "full") {
    if (!report || !report.rows.length ||
        (scope === "followup" &&
          report.overdueCents === BigInt(0) &&
          report.dueNext7Cents === BigInt(0))) return;
    try {
      // Both CSV routines recheck every row and all totals.
      const csv = scope === "followup"
        ? exportRentFollowupCsv(report)
        : exportRentMaturityCsv(report);
      const url = URL.createObjectURL(new Blob([csv], {
        type: "text/csv;charset=utf-8",
      }));
      const link = document.createElement("a");
      link.href = url;
      link.download = (scope === "followup"
        ? "TASLAK-kira-alacak-takip-"
        : "TASLAK-kira-vade-envanter-") + currency + "-" + asOf + ".csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error
        ? cause.message : "Kira takip listesi dışa aktarılamadı.");
    }
  }

  return (
    <section className="rounded-xl bg-[#0B1424] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold">Kira alacakları · Manuel takip listesi</h3>
          <p className="text-xs text-gray-400">
            {asOf} itibarıyla kesinleşmiş açık kira alacakları.
            Vadesi geçen ve gelecek 7 gün içinde vadesi gelen kayıtlar.
            Yalnız salt okunur; kimseye mesaj veya ödeme talebi gönderilmez.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => download("followup")}
            disabled={!report || (report.overdueCents === BigInt(0) &&
              report.dueNext7Cents === BigInt(0))}
            className="rounded-lg border border-[#B99755] px-3 py-2 text-sm disabled:opacity-50">
            Geciken / 7 günlük takip CSV
          </button>
          <button type="button" onClick={() => download("full")}
            disabled={!report || !report.rows.length}
            className="rounded-lg border border-[#B99755] px-3 py-2 text-sm disabled:opacity-50">
            Tüm açık kira vade envanteri CSV
          </button>
        </div>
      </div>
      {(result.error || error) && (
        <p role="alert" className="text-sm text-red-300">
          Kira takip çıktısı oluşturulamadı: {result.error || error}.
          Kaynak kayıtları doğrulayın; eksik alacak toplamı gösterilmeyecek.
        </p>
      )}
      {report && (
        <>
          <dl className="grid gap-3 sm:grid-cols-3">
            <div>
              <dt className="text-xs text-gray-400">Gecikmiş brüt alacak</dt>
              <dd className="font-semibold">
                {formatRentReceivable(report.overdueCents, currency)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-gray-400">7 gün içinde vadesi gelen</dt>
              <dd className="font-semibold">
                {formatRentReceivable(report.dueNext7Cents, currency)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-gray-400">Rapordaki toplam açık alacak</dt>
              <dd className="font-semibold">
                {formatRentReceivable(report.totalCents, currency)}
              </dd>
            </div>
          </dl>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {([
              ["Vadesi geçmiş", report.bucketTotals.overdue],
              ["Bugün – 7 gün", report.bucketTotals.due_today_7],
              ["8 – 30 gün", report.bucketTotals.due_8_30],
              ["31 – 60 gün", report.bucketTotals.due_31_60],
              ["61 – 90 gün", report.bucketTotals.due_61_90],
              ["91 – 365 gün", report.bucketTotals.due_91_365],
              ["365 günden sonra", report.bucketTotals.later],
            ] as const).map(([label, cents]) => (
              <div key={label} className="rounded-lg border border-gray-700 p-3">
                <p className="text-xs text-gray-400">{label}</p>
                <p className="font-semibold">
                  {formatRentReceivable(cents, currency)}
                </p>
              </div>
            ))}
          </div>
          <p className="text-xs text-gray-400">
            {report.rows.length} açık kira tahakkuku · Diğer para birimlerinde
            {report.excludedOtherCurrencies} kayıt ayrı tutuldu.
            Vade dilimleri birbirini tekrar etmez; toplamları açık alacağı verir.
            Liste otomatik tahsilat, banka teyidi, faiz veya hukuki işlem içermez.
          </p>
        </>
      )}
    </section>
  );
}

/** Clearing the component by tenant prevents old export controls persisting. */
export default function RentFollowupExport(props: Props) {
  return <RentFollowupExportInner key={props.companyId + "|" +
    props.currency + "|" + props.asOf} {...props} />;
}
