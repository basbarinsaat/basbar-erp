"use client";
import { useEffect, useMemo, useState } from "react";
import RentCashFlowProjection from "./RentCashFlowProjection";
import RentFollowupExport from "./RentFollowupExport";
import {
  formatRentReceivable,
  summarizeRentReceivables,
} from "../lib/rent-receivable-horizons";
import { createClient } from "../lib/supabase/client";
import { loadCompleteFinanceRows } from "../lib/finance-pagination";
import { validateCompleteJsonbReportRows } from "../lib/jsonb-report-rows";
import { assertRentReportReconciliation } from "../lib/rent-report-reconciliation";

type Financial = {
  currency: string;
  monthly_contract_rent: number;
  month_net_accrual: number;
  month_vat: number;
  month_gross_accrual: number;
  month_collections: number;
  total_receivable: number;
  overdue_receivable: number;
  unallocated_collections: number;
  vacant_rent_potential: number | null;
  vacant_without_rent_estimate: number;
  approved_monthly_increase: number;
};
type Summary = {
  report_date: string;
  properties: Record<string, number>;
  contracts: {
    active: number;
    ending_30_days: number;
    ending_60_days: number;
    ending_90_days: number;
  };
  active_tenants: number;
  financials: Financial[];
};
type Aging = {
  currency: string;
  not_due: number;
  overdue_1_30: number;
  overdue_31_60: number;
  overdue_61_90: number;
  overdue_over_90: number;
  total_receivable: number;
};
type Receivable = {
  accrual_id: string;
  tenant_name: string;
  property_name: string;
  due_date: string;
  currency: string;
  gross_amount: number;
  paid_amount: number;
  remaining_amount: number;
  overdue_days: number;
};
type Risk = {
  tenant_id: string;
  tenant_name: string;
  currency: string;
  total_receivable: number;
  overdue_receivable: number;
  max_overdue_days: number;
  collection_rate: number | null;
  risk_level: string;
};
const money = (v: number | null, currency: string) =>
  v === null
    ? "Belirlenmedi"
    : new Intl.NumberFormat("tr-TR", { style: "currency", currency }).format(v);
const todayIstanbul = () => new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Istanbul",
}).format(new Date());
const dateFormatter = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "short",
  timeZone: "Europe/Istanbul",
});
const percentage = new Intl.NumberFormat("tr-TR", {
  style: "percent",
  maximumFractionDigits: 2,
});
const riskLabels: Record<string, string> = {
  critical: "Kritik",
  high: "Yüksek",
  medium: "Orta",
  low: "Düşük",
  no_overdue: "Gecikme yok",
};
const formatDate = (date: string) =>
  dateFormatter.format(new Date(date + "T00:00:00Z"));

const panel = "bg-[#0B1424] rounded-xl p-4";
const increasePageSize = 50;

type ApprovedIncrease = {
  id: string;
  increase_code: string;
  effective_date: string;
  previous_rent: number;
  new_rent: number;
};

type IncreaseSchedule =
  | { status: "loading" | "denied" | "error" }
  | { status: "ready"; rows: ApprovedIncrease[] };

function ApprovedIncreaseSchedule({
  db,
  companyId,
  date,
  currency,
}: {
  db: ReturnType<typeof createClient>;
  companyId: string;
  date: string;
  currency: string;
}) {
  const [schedule, setSchedule] = useState<IncreaseSchedule>({
    status: "loading",
  });
  const [visibleCount, setVisibleCount] = useState(increasePageSize);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const permission = await db.rpc("can_read_rent_increases", {
          p_company_id: companyId,
        });
        if (!active) return;
        if (permission.error) throw permission.error;
        if (permission.data !== true) {
          setSchedule({ status: "denied" });
          return;
        }

        const rows = await loadCompleteFinanceRows<ApprovedIncrease>(
          (from, to) =>
            db.from("rent_increases")
              .select(
                "id,increase_code,effective_date,previous_rent,new_rent",
                { count: "exact" },
              )
              .eq("company_id", companyId)
              .eq("currency", currency)
              .eq("status", "approved")
              .gte("effective_date", date)
              .order("effective_date")
              .order("id")
              .range(from, to),
        );
        if (active) {
          setVisibleCount(increasePageSize);
          setSchedule({ status: "ready", rows });
        }
      } catch {
        if (active) setSchedule({ status: "error" });
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [db, companyId, date, currency]);

  return (
    <section className={panel}>
      <h3 className="font-bold mb-3">Yaklaşan onaylı kira artışları</h3>
      {schedule.status === "loading" && <p>Artış takvimi yükleniyor…</p>}
      {schedule.status === "denied" && (
        <p>Bu şirketin artış takvimini görüntüleme yetkiniz yok.</p>
      )}
      {schedule.status === "error" && (
        <p role="alert">Artış takvimi yüklenemedi. Tekrar deneyiniz.</p>
      )}
      {schedule.status === "ready" &&
        (schedule.rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr>
                  <th scope="col" className="p-2">
                    Artış kodu
                  </th>
                  <th scope="col">Yürürlük tarihi</th>
                  <th scope="col">Önceki kira</th>
                  <th scope="col">Yeni kira</th>
                </tr>
              </thead>
              <tbody>
                {schedule.rows.slice(0, visibleCount).map((row) => (
                  <tr key={row.id} className="border-t border-gray-700">
                    <td className="p-2">{row.increase_code}</td>
                    <td>{formatDate(row.effective_date)}</td>
                    <td>{money(row.previous_rent, currency)}</td>
                    <td>{money(row.new_rent, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-gray-300">
              {Math.min(visibleCount, schedule.rows.length)} / {schedule.rows.length}
              {" "}onaylı artış gösteriliyor.
            </p>
            {visibleCount < schedule.rows.length && (
              <button type="button"
                onClick={() => setVisibleCount((count) => count + increasePageSize)}
                className="mt-2 rounded-lg border border-gray-500 px-3 py-2 text-sm">
                Sonraki {Math.min(increasePageSize, schedule.rows.length - visibleCount)}
                {" "}artışı göster
              </button>
            )}
          </div>
        ) : (
          <p>Bu para biriminde yaklaşan onaylı artış bulunmuyor.</p>
        ))}
    </section>
  );
}
function RentReportManagementInner({
  companyId,
}: {
  companyId: string;
}) {
  const [db] = useState(() => createClient());
  const [summary, setSummary] = useState<Summary | null>(null);
  const [aging, setAging] = useState<Aging[]>([]);
  const [receivables, setReceivables] = useState<Receivable[]>([]);
  const [risks, setRisks] = useState<Risk[]>([]);
  const [currency, setCurrency] = useState("TRY");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      setSummary(null);
      setAging([]);
      setReceivables([]);
      setRisks([]);
      try {
        const args = { p_company_id: companyId };
        // These four RPCs return JSONB objects/arrays, not SQL SETOF rows.
        // Never apply PostgREST range/count/order to nested JSONB arrays.
        const [summaryResult, agingResult, receivableResult, riskResult] =
          await Promise.all([
            db.rpc("get_rent_report_summary", args),
            db.rpc("get_rent_receivable_aging", args),
            db.rpc("get_rent_open_receivables", args),
            db.rpc("get_rent_tenant_risk_report", args),
          ]);
        if (!active) return;
        const failed = summaryResult.error ?? agingResult.error ??
          receivableResult.error ?? riskResult.error;
        if (failed) throw new Error(
          failed.code === "42501"
            ? "Bu şirketin kira raporlarını görüntüleme yetkiniz yok."
            : "Kira raporları yüklenemedi. Tekrar deneyiniz.",
        );
        if (!summaryResult.data || !Array.isArray(agingResult.data)) {
          throw new Error("Kira raporlarının kaynak veri biçimi geçersiz.");
        }
        const allReceivables = validateCompleteJsonbReportRows<Receivable>(
          receivableResult.data,
          (row) => typeof row.accrual_id === "string" ? row.accrual_id : undefined,
        );
        const allRisks = validateCompleteJsonbReportRows<Risk>(
          riskResult.data,
          (row) => typeof row.tenant_id === "string" &&
            typeof row.currency === "string"
            ? row.tenant_id + "|" + row.currency : undefined,
        );
        assertRentReportReconciliation(
          summaryResult.data, agingResult.data,
          allReceivables, allRisks, companyId, todayIstanbul(),
        );
        setSummary(summaryResult.data as Summary);
        setAging(agingResult.data as Aging[]);
        setReceivables(allReceivables);
        setRisks(allRisks);
      } catch (e) {
        if (active)
          setError(e instanceof Error ? e.message : "Rapor yüklenemedi.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [db, companyId, revision]);
  const f = summary?.financials.find((x) => x.currency === currency);
  const a = aging.find((x) => x.currency === currency);
  const maturityCalculation = useMemo(() => {
    if (!summary) return { maturities: null, error: "" };
    try {
      return {
        maturities: summarizeRentReceivables(
          receivables, summary.report_date, currency,
        ),
        error: "",
      };
    } catch (cause) {
      return {
        maturities: null,
        error: cause instanceof Error ? cause.message :
          "Kira alacak vade raporu doğrulanamadı.",
      };
    }
  }, [receivables, summary, currency]);
  const maturities = maturityCalculation.maturities;
  const metrics: [string, number | null][] = f
    ? [
        ["Aylık sözleşme bedeli", f.monthly_contract_rent],
        ["Bu ay net tahakkuk", f.month_net_accrual],
        ["Bu ay KDV", f.month_vat],
        ["Bu ay brüt tahakkuk", f.month_gross_accrual],
        ["Bu ay tahsilat", f.month_collections],
        ["Açık alacak", f.total_receivable],
        ["Gecikmiş alacak", f.overdue_receivable],
        ["Mahsup edilmemiş tahsilat", f.unallocated_collections],
        ["Boş taşınmaz kira potansiyeli", f.vacant_rent_potential],
        ["Onaylı aylık artış farkı", f.approved_monthly_increase],
      ]
    : [];
  const buckets: [string, number][] = a
    ? [
        ["Vadesi gelmemiş", a.not_due],
        ["1–30 gün", a.overdue_1_30],
        ["31–60 gün", a.overdue_31_60],
        ["61–90 gün", a.overdue_61_90],
        ["90 gün üzeri", a.overdue_over_90],
      ]
    : [];
  return (
    <section className="bg-[#111E31] rounded-xl p-6 text-white space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-[#B99755]">Kira Raporları</h2>
        <div className="flex gap-3">
          <select
            aria-label="Para birimi"
            className={panel}
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
          >
            {["TRY", "USD", "EUR"].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <button disabled={loading} onClick={() => setRevision((r) => r + 1)}>
            Yenile
          </button>
        </div>
      </div>
      {loading ? (
        <p>Rapor yükleniyor…</p>
      ) : error ? (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      ) : (
        summary && (
          <>
            <p className="text-sm text-gray-400">
              Rapor tarihi: {formatDate(summary.report_date)} · Sözleşme
              bedelleri farklı KDV koşulları içerebilir.
            </p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                ["Taşınmaz", summary.properties.total],
                ["Kirada", summary.properties.rented],
                ["Boş", summary.properties.vacant],
                ["Aktif sözleşme", summary.contracts.active],
                ["Aktif kiracı", summary.active_tenants],
              ].map(([label, value]) => (
                <div key={label} className={panel}>
                  <p className="text-gray-400">{label}</p>
                  <strong className="text-xl">{value}</strong>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
              {metrics.map(([label, value]) => (
                <div key={label} className={panel}>
                  <p className="text-sm text-gray-400">{label}</p>
                  <strong className="text-xl">{money(value, currency)}</strong>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-400">
              Kira beklentisi girilmemiş boş taşınmaz:{" "}
              {f?.vacant_without_rent_estimate ?? 0}. Tahsilat ve tahakkuk
              farklı tarih esaslarına göre hesaplanır.
            </p>
            <div className={panel}>
              <h3 className="font-bold mb-2">Yaklaşan sözleşme bitişleri</h3>
              <dl className="grid grid-cols-3 gap-3">
                <div>
                  <dt>30 gün içinde</dt>
                  <dd>{summary.contracts.ending_30_days}</dd>
                </div>
                <div>
                  <dt>60 gün içinde</dt>
                  <dd>{summary.contracts.ending_60_days}</dd>
                </div>
                <div>
                  <dt>90 gün içinde</dt>
                  <dd>{summary.contracts.ending_90_days}</dd>
                </div>
              </dl>
            </div>
            {maturityCalculation.error && (
              <p role="alert" className="text-sm text-red-300">
                Kira alacak vade özeti durduruldu: {maturityCalculation.error}
              </p>
            )}
            {maturities && (
              <section className={panel}>
                <h3 className="font-bold mb-2">
                  Kesinleşmiş kira alacaklarının vadeleri
                </h3>
                <p className="mb-3 text-sm text-gray-400">
                  Mahsup sonrası kalan brüt tutarlar. Vade aralıkları
                  birikimlidir ve gecikmiş alacaklar ayrı gösterilir.
                </p>
                <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
                  <div>
                    <dt>Gecikmiş</dt>
                    <dd>
                      {formatRentReceivable(maturities.overdue, currency)}
                    </dd>
                  </div>
                  {maturities.upcoming.map(({ days, amount }) => (
                    <div key={days}>
                      <dt>{days} gün içinde</dt>
                      <dd>{formatRentReceivable(amount, currency)}</dd>
                    </div>
                  ))}
                </dl>
                {maturities.excluded > 0 && (
                  <p role="status" className="mt-3 text-amber-200">
                    {maturities.excluded} kaydın vadesi veya tutarı
                    doğrulanamadı. Gösterilen tutarlar eksik olabilir.
                  </p>
                )}
              </section>
            )}
            <RentFollowupExport
              key={companyId + "|" + currency + "|" + summary.report_date}
              companyId={companyId}
              asOf={summary.report_date}
              currency={currency as "TRY" | "USD" | "EUR"}
              receivables={receivables}
            />
            <RentCashFlowProjection
              key={`projection-${currency}`}
              db={db}
              companyId={companyId}
              currency={currency}
            />
            <ApprovedIncreaseSchedule
              key={currency}
              db={db}
              companyId={companyId}
              date={summary.report_date}
              currency={currency}
            />
            <div className={panel}>
              <h3 className="font-bold mb-4">Alacak yaşlandırması</h3>
              {buckets.length ? (
                buckets.map(([label, value]) => (
                  <div key={label} className="mb-3">
                    <div className="flex justify-between text-sm">
                      <span>{label}</span>
                      <span>{money(value, currency)}</span>
                    </div>
                    <div className="h-2 bg-gray-700 rounded">
                      <div
                        className="h-2 bg-[#B99755] rounded"
                        style={{
                          width:
                            Math.min(
                              100,
                              Math.max(
                                0,
                                a?.total_receivable
                                  ? (value / a.total_receivable) * 100
                                  : 0,
                              ),
                            ) + "%",
                        }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <p>Açık alacak bulunmuyor.</p>
              )}
            </div>
            <div className="overflow-x-auto">
              <h3 className="font-bold mb-3">Açık kira alacakları</h3>
              <table className="w-full text-sm text-left">
                <thead>
                  <tr>
                    {[
                      "Kiracı",
                      "Taşınmaz",
                      "Vade",
                      "Tahakkuk",
                      "Ödenen",
                      "Kalan",
                      "Gecikme",
                    ].map((h) => (
                      <th key={h} className="p-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {receivables
                    .filter((r) => r.currency === currency)
                    .map((r) => (
                      <tr
                        key={r.accrual_id}
                        className="border-t border-gray-700"
                      >
                        <td className="p-2">{r.tenant_name}</td>
                        <td>{r.property_name}</td>
                        <td>{formatDate(r.due_date)}</td>
                        <td>{money(r.gross_amount, currency)}</td>
                        <td>{money(r.paid_amount, currency)}</td>
                        <td>{money(r.remaining_amount, currency)}</td>
                        <td>{r.overdue_days} gün</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {!receivables.some((r) => r.currency === currency) && (
                <p>Açık alacak bulunmuyor.</p>
              )}
            </div>
            <div className="overflow-x-auto">
              <h3 className="font-bold mb-3">Kiracı tahsilat analizi</h3>
              <table className="w-full text-sm text-left">
                <thead>
                  <tr>
                    {[
                      "Kiracı",
                      "Açık alacak",
                      "Gecikmiş",
                      "En uzun gecikme",
                      "Risk düzeyi",
                      "Tahsilat oranı",
                    ].map((h) => (
                      <th key={h} className="p-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {risks
                    .filter((r) => r.currency === currency)
                    .map((r) => (
                      <tr
                        key={r.tenant_id}
                        className="border-t border-gray-700"
                      >
                        <td className="p-2">{r.tenant_name}</td>
                        <td>{money(r.total_receivable, currency)}</td>
                        <td>{money(r.overdue_receivable, currency)}</td>
                        <td>{r.max_overdue_days} gün</td>
                        <td>{riskLabels[r.risk_level] ?? "Belirlenmedi"}</td>
                        <td>
                          {r.collection_rate === null
                            ? "—"
                            : percentage.format(r.collection_rate / 100)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {!risks.some((r) => r.currency === currency) && (
                <p>Tahakkuk kaydı bulunmuyor.</p>
              )}
            </div>
          </>
        )
      )}
    </section>
  );
}

/** Clear all financial report state on BAŞBAR company context changes. */
export default function RentReportManagement({ companyId }: { companyId: string }) {
  return <RentReportManagementInner key={companyId} companyId={companyId} />;
}
