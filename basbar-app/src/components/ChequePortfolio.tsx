"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "../lib/supabase/client";
import { loadCompleteFinanceRows } from "../lib/finance-pagination";
import { readPostgrestMoney } from "../lib/postgrest-money";
import { assertProjectScope } from "../lib/project-ledger-scope";
import { formatCents, isValidIsoDate } from "../lib/tcmb-fx";
import {
  exportIssuedChequeCsv,
  summarizeIssuedCheques,
  type ChequeCurrency,
  type ChequeMaturityStatus,
  type ChequePortfolioRow,
  type IssuedCheque,
} from "../lib/cheque-portfolio";

const today = () => new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Istanbul",
}).format(new Date());

const dayOffset = (date: string, days: number) =>
  new Date(Date.parse(date + "T00:00:00Z") + days * 86_400_000)
    .toISOString().slice(0, 10);

const statusLabels: Record<ChequeMaturityStatus, string> = {
  overdue: "Vadesi geçmiş",
  due_30: "0–30 gün",
  due_31_60: "31–60 gün",
  due_61_90: "61–90 gün",
  later: "90 günden sonra",
  cleared_recorded: "Kayıtta kapanmış (banka teyidi ayrıca gerekir)",
};

type Source = "loading" | "unavailable" | "live" | "demo";
type Filter = "all" | "open" | "overdue" | "closed";

type ChequeRecord = {
  id: string; company_id: string; project_id: string;
  reference: string; issue_date: string; due_date: string | null;
  cleared_date: string | null; currency: string; amount: string;
};
type ProjectRecord = { id: string; company_id: string; name: string };

type PortfolioData = {
  cheques: IssuedCheque[];
  projectNames: Record<string, string>;
};

const emptyData: PortfolioData = {
  cheques: [], projectNames: {},
};

function example(companyId: string, asOf: string): PortfolioData {
  const issue = dayOffset(asOf, -10);
  const cheque = (
    id: string, daysDue: number, amount: string, currency: ChequeCurrency,
    clearedDate: string | null = null,
  ): IssuedCheque => ({
    id,
    companyId,
    projectId: "ornek-proje",
    reference: "ORNEK-VERILEN-CEK-" + id,
    issueDate: issue,
    dueDate: dayOffset(asOf, daysDue),
    clearedDate,
    currency,
    amount,
  });
  return {
    cheques: [
      cheque("001", -5, "600000.00", "TRY"),
      cheque("002", 15, "400000.00", "TRY"),
      cheque("003", 45, "200000.00", "TRY"),
      cheque("004", 75, "10000.00", "USD"),
      cheque("005", 92, "5000.00", "EUR"),
      cheque("006", -2, "50000.00", "TRY", dayOffset(asOf, -1)),
    ],
    projectNames: { "ornek-proje": "TEMSİLİ PROJE – GERÇEK DEĞİL" },
  };
}

function ChequePortfolioInner({ companyId }: { companyId: string }) {
  const [db] = useState(() => createClient());
  const [source, setSource] = useState<Source>("loading");
  const [asOf, setAsOf] = useState(today);
  const [data, setData] = useState<PortfolioData>(emptyData);
  const [filter, setFilter] = useState<Filter>("open");
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      setSource("loading");
      setData(emptyData);
      setError("");
      try {
        const permission = await db.rpc("can_access_project_cost", {
          p_company_id: companyId,
          p_write: false,
        });
        if (!active) return;
        if (permission.error || permission.data !== true) {
          setSource("unavailable");
          setError(
            "Verilen çek defterini okumak için proje finans yetkisi " +
              "ve ilgili veritabanı modülü gerekiyor.",
          );
          return;
        }

        const [cheques, projects] = await Promise.all([
          loadCompleteFinanceRows<ChequeRecord>((from, to) =>
            db.from("project_cost_payments")
              .select("id,company_id,project_id,reference,issue_date,due_date,cleared_date,currency,amount::text", { count: "exact" })
              .eq("company_id", companyId).eq("kind", "cheque")
              .order("issue_date", { ascending: false }).order("id")
              .range(from, to),
          ),
          loadCompleteFinanceRows<ProjectRecord>((from, to) =>
            db.from("construction_projects")
              .select("id,company_id,name", { count: "exact" })
              .eq("company_id", companyId)
              .order("name").order("id")
              .range(from, to),
          ),
        ]);
        if (!active) return;
        assertProjectScope(cheques, { companyId });
        assertProjectScope(projects, { companyId });
        const knownProjects = new Set(projects.map((p) => p.id));
        if (cheques.some((row) => !knownProjects.has(row.project_id))) {
          throw new Error("Çekin proje bağlantısı eksik veya başka şirkete ait.");
        }
        if ((cheques).some((row) => !row.due_date)) {
          setSource("unavailable");
          setError(
            "Çeklerin bir kısmında vade tarihi eksik; eksik kayıtla rapor üretilemez.",
          );
          return;
        }
        const mapped: IssuedCheque[] = (cheques).map((row) => ({
          id: row.id,
          companyId: row.company_id,
          projectId: row.project_id,
          reference: row.reference,
          issueDate: row.issue_date,
          dueDate: row.due_date as string,
          clearedDate: row.cleared_date,
          currency: row.currency as ChequeCurrency,
          amount: readPostgrestMoney(row.amount),
        }));
        // Validate financial data before showing ANY live totals.
        summarizeIssuedCheques(companyId, mapped, today());
        const names = Object.fromEntries(
          (projects).map((project) => [project.id, project.name]),
        );
        setData({ cheques: mapped, projectNames: names });
        setSource("live");
        setError("");
      } catch {
        if (active) {
          setSource("unavailable");
          setError(
            "Çek verilerinin bütünlüğü doğrulanamadı; mali tutarlar gösterilmiyor.",
          );
        }
      }
    }
    void load();
    return () => { active = false; };
  }, [companyId, db, revision]);

  const outcome = useMemo(() => {
    try {
      if (!isValidIsoDate(asOf)) throw new Error("Rapor tarihi geçersiz.");
      return {
        report: summarizeIssuedCheques(companyId, data.cheques, asOf),
        error: "",
      };
    } catch (cause) {
      return {
        report: null,
        error: cause instanceof Error ? cause.message : "Çek verisi geçersiz.",
      };
    }
  }, [companyId, data, asOf]);

  const report = outcome.report;
  const shownRows: ChequePortfolioRow[] = useMemo(
    () => report?.rows.filter((row) =>
      filter === "all" ||
      (filter === "open" && row.status !== "cleared_recorded") ||
      (filter === "overdue" && row.status === "overdue") ||
      (filter === "closed" && row.status === "cleared_recorded"),
    ) ?? [],
    [report, filter],
  );

  function loadExample() {
    setData(example(companyId, asOf));
    setFilter("open");
    setSource("demo");
    setError("");
  }

  function exportCsv() {
    if (!report || (source !== "live" && source !== "demo")) return;
    const csv = exportIssuedChequeCsv(
      { ...report, rows: shownRows },
      data.projectNames,
    );
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = (source === "demo" ? "TEMSILI-" : "") +
      "verilen-cekler-" + asOf + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="space-y-5 rounded-xl bg-white p-6 text-slate-900">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">Çek ve Senet Yönetimi</h2>
        <h3 className="font-semibold">Verilen proje çekleri · Vade portföyü</h3>
        <p className="text-sm text-slate-600">
          Şirketin proje kayıtlarında yer alan <strong>verilen çekler</strong> izlenir.
          Bu modül alınan çekleri veya senetleri henüz kapsamaz.
          Kayıtta kapalı çekler bankanın bağımsız ödeme teyidi yerine geçmez.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          Rapor tarihi
          <input
            type="date"
            max={today()}
            value={asOf}
            onChange={(event) => {
              if (event.target.value) setAsOf(event.target.value);
            }}
            className="rounded-lg border px-3 py-2"
          />
        </label>
        <label className="grid gap-1 text-sm">
          Çekleri filtrele
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value as Filter)}
            className="rounded-lg border px-3 py-2"
          >
            <option value="open">Açık çekler</option>
            <option value="overdue">Vadesi geçmiş</option>
            <option value="closed">Kayıtta kapanmış</option>
            <option value="all">Tümü</option>
          </select>
        </label>
        <button
          type="button"
          onClick={loadExample}
          disabled={source === "loading"}
          className="rounded-lg border px-3 py-2 text-sm"
        >
          Temsili çek portföyü göster
        </button>
        <button
          type="button"
          onClick={() => {
            setSource("loading");
            setData(emptyData);
            setRevision((value) => value + 1);
          }}
          className="rounded-lg border px-3 py-2 text-sm"
        >
          Yetkili kayıtları yenile
        </button>
        <button
          type="button"
          disabled={!report || (source !== "live" && source !== "demo")}
          onClick={exportCsv}
          className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50"
        >
          Görünen çekleri CSV indir
        </button>
      </div>

      {source === "loading" && (
        <p className="text-sm text-slate-600" role="status">
          Çek kayıtları ve şirket yetkisi kontrol ediliyor…
        </p>
      )}
      {source === "unavailable" && (
        <p role="status" className="text-sm text-slate-600">
          {error} Temsili kayıtlarla ekranı inceleyebilirsiniz.
        </p>
      )}
      {source === "demo" && (
        <p role="status" className="text-sm font-semibold text-amber-900">
          TEMSİLİ SENARYO · Gerçek çek, banka ve şirket kayıtları kullanılmıyor.
          Bu bilgiler hiçbir yere kaydedilmiyor.
        </p>
      )}
      {(source === "live" || source === "demo") && outcome.error && (
        <p role="alert" className="text-sm text-red-700">{outcome.error}</p>
      )}

      {(source === "live" || source === "demo") && report && (
        <>
          {source === "live" && (
            <p className="text-sm font-medium">
              Yetkili şirket kayıtları · {asOf} tarihi itibarıyla
            </p>
          )}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Toplam verilen çek kaydı", report.counts.total],
              ["Açık çek", report.counts.outstanding],
              ["Vadesi geçmiş", report.counts.overdue],
              ["Kayıtta kapanmış", report.counts.recordedCleared],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border p-3">
                <p className="text-xs text-slate-600">{label}</p>
                <p className="text-xl font-bold">{value}</p>
              </div>
            ))}
          </div>

          <h4 className="font-semibold">Açık çek yükümlülükleri</h4>
          <div className="grid gap-3 xl:grid-cols-3">
            {(["TRY", "USD", "EUR"] as ChequeCurrency[]).map((currency) => {
              const t = report.totals[currency];
              const totals = [
                ["Açık toplam", t.outstandingCents],
                ["Vadesi geçmiş", t.overdueCents],
                ["0–30 gün", t.due30Cents],
                ["31–60 gün", t.due31to60Cents],
                ["61–90 gün", t.due61to90Cents],
                ["90+ gün", t.laterCents],
                ["Kayıtta kapanmış (ayrı)", t.recordedClearedCents],
              ] as const;
              return (
                <div key={currency} className="rounded-lg border p-4">
                  <h5 className="font-semibold">{currency}</h5>
                  {totals.map(([label, amount]) => (
                    <div
                      key={label}
                      className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm"
                    >
                      <span className="text-slate-600">{label}</span>
                      <strong>{formatCents(amount, currency)}</strong>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>

          <div className="overflow-x-auto">
            <h4 className="mb-2 font-semibold">Verilen çek listesi</h4>
            <table className="w-full min-w-[48rem] text-left text-sm">
              <thead>
                <tr>
                  {[
                    "Proje", "Çek referansı", "Düzenleme", "Vade",
                    "Tutar", "Durum",
                  ].map((title) => (
                    <th key={title} scope="col" className="p-2">{title}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shownRows.map((row) => (
                  <tr key={row.id} className="border-t">
                    <td className="p-2">
                      {data.projectNames[row.projectId] ?? row.projectId}
                    </td>
                    <td className="p-2">{row.reference}</td>
                    <td className="p-2">{row.issueDate}</td>
                    <td className="p-2">{row.dueDate}</td>
                    <td className="p-2">
                      {formatCents(row.amountCents, row.currency)}
                    </td>
                    <td className="p-2">{statusLabels[row.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!shownRows.length && (
              <p className="text-sm text-slate-600">
                Seçilen filtrede çek kaydı bulunmuyor.
              </p>
            )}
          </div>
          <p className="text-xs text-slate-600">
            Rapor yalnız mevcut proje çek defterini esas alır. Açık çek
            tutarlarını banka ekstresi çıkışlarıyla veya proje maliyetleriyle
            toplayarak ikinci yükümlülük/gider üretmeyin. Kapanmış işareti
            gerçek banka doğrulamasını kanıtlamaz. Sınırlı/eksik veriyle
            mali toplam gösterilmez.
          </p>
        </>
      )}
    </section>
  );
}

/**
 * Each company gets a fresh client-side state instance: permission checks,
 * demos and cached financial rows cannot survive a tenant switch.
 */
export default function ChequePortfolio({ companyId }: { companyId: string }) {
  return <ChequePortfolioInner key={companyId} companyId={companyId} />;
}
