"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "../lib/supabase/client";
import { loadCompleteFinanceRows } from "../lib/finance-pagination";
import { readPostgrestMoney } from "../lib/postgrest-money";
import {
  summarizeReconciliationRisk,
  exportReconciliationRiskCsv,
  bankAuditIstanbulDate,
  type BankRiskCheque,
  type BankRiskRow,
  type BankRiskMatch,
  type RiskCurrency,
} from "../lib/bank-reconciliation-risk";
import { formatCents } from "../lib/tcmb-fx";

type SourceMode = "loading" | "unavailable" | "live" | "demo";

const today = () => new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Istanbul",
}).format(new Date());

const dateToDays = (iso: string, offset: number) =>
  new Date(Date.parse(iso + "T00:00:00Z") + offset * 86_400_000)
    .toISOString().slice(0, 10);

const currencyList: RiskCurrency[] = ["TRY", "USD", "EUR"];

const statusDescriptions = {
  overdue: "Vadesi geçmiş",
  due_30: "30 gün içinde",
  due_31_60: "31–60 gün",
  due_61_90: "61–90 gün",
  later: "90 günden sonra",
};
const matchDescriptions = {
  none: "Banka eşleştirmesi yok",
  pending: "İkinci inceleme bekleniyor",
  reviewed_unverified: "İncelendi · bankaca doğrulanmadı",
};

type ChequeRecord = {
  id: string; company_id: string; project_id: string;
  reference: string; issue_date: string; due_date: string | null;
  cleared_date: string | null; currency: string; amount: string;
};
type BankRecord = {
  id: string; company_id: string; bank_account_code: string;
  transaction_date: string; currency: string; signed_amount: string;
};
type ReviewRecord = {
  id: string; company_id: string; cheque_payment_id: string;
  bank_statement_row_id: string; status: string;
  proposed_at: string; reviewed_at: string | null;
};

type Data = {
  cheques: BankRiskCheque[];
  bankRows: BankRiskRow[];
  reviews: BankRiskMatch[];
};

function syntheticScenario(companyId: string, asOf: string): Data {
  const date = dateToDays(asOf, -5);
  const cheque = (
    id: string, amount: string, dueOffset: number, currency: RiskCurrency = "TRY",
  ): BankRiskCheque => ({
    id, companyId, projectId: "ORNEK-PROJE",
    issueDate: date, dueDate: dateToDays(asOf, dueOffset),
    clearedDate: null, currency, amount,
    reference: "ORNEK-CEK-" + id,
  });
  const chequeRows = [
    cheque("001", "600000.00", -2),
    cheque("002", "400000.00", 17),
    cheque("003", "300000.00", 48),
    cheque("004", "10000.00", 85, "USD"),
  ];
  const bankRows: BankRiskRow[] = [
    {
      id: "ornek-banka-1", companyId, bankAccountCode: "102",
      transactionDate: asOf, currency: "TRY", signedAmount: "-600000.00",
      sourceStatus: "unverified",
    },
    {
      id: "ornek-banka-2", companyId, bankAccountCode: "102",
      transactionDate: asOf, currency: "TRY", signedAmount: "-400000.00",
      sourceStatus: "unverified",
    },
    {
      id: "ornek-banka-3", companyId, bankAccountCode: "102",
      transactionDate: asOf, currency: "TRY", signedAmount: "-150.00",
      sourceStatus: "unverified",
    },
  ];
  const reviews: BankRiskMatch[] = [
    {
      id: "ornek-eslesme-1", companyId,
      chequePaymentId: "001", bankStatementRowId: "ornek-banka-1",
      status: "pending", proposedDate: asOf, reviewedDate: null,
    },
    {
      id: "ornek-eslesme-2", companyId,
      chequePaymentId: "002", bankStatementRowId: "ornek-banka-2",
      status: "reviewed_unverified", proposedDate: date,
      reviewedDate: asOf,
    },
  ];
  return { cheques: chequeRows, bankRows, reviews };
}

function BankReconciliationRiskDashboardInner({
  companyId,
}: {
  companyId: string;
}) {
  const [db] = useState(() => createClient());
  const [asOf, setAsOf] = useState(today);
  const [source, setSource] = useState<SourceMode>("loading");
  const [records, setRecords] = useState<Data>({
    cheques: [], bankRows: [], reviews: [],
  });
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [bankAccess, projectAccess] = await Promise.all([
          db.rpc("can_access_bank_statement", {
            p_company_id: companyId,
            p_write: false,
          }),
          db.rpc("can_access_project_cost", {
            p_company_id: companyId,
            p_write: false,
          }),
        ]);
        if (!active) return;
        if (bankAccess.error || bankAccess.data !== true ||
            projectAccess.error || projectAccess.data !== true) {
          setSource("unavailable");
          setError("Şirketin banka ve proje finans yetkileri birlikte doğrulanamadı.");
          return;
        }

        const [cheques, bankRows, reviews] = await Promise.all([
          loadCompleteFinanceRows<ChequeRecord>((from, to) =>
            db.from("project_cost_payments")
              .select("id,company_id,project_id,reference,issue_date,due_date,cleared_date,currency,amount::text", { count: "exact" })
              .eq("company_id", companyId).eq("kind", "cheque")
              .order("issue_date", { ascending: false }).order("id")
              .range(from, to),
          ),
          loadCompleteFinanceRows<BankRecord>((from, to) =>
            db.from("finance_bank_statement_rows")
              .select("id,company_id,bank_account_code,transaction_date,currency,signed_amount::text", { count: "exact" })
              .eq("company_id", companyId)
              .order("transaction_date", { ascending: false }).order("id")
              .range(from, to),
          ),
          loadCompleteFinanceRows<ReviewRecord>((from, to) =>
            db.from("project_cheque_match_reviews")
              .select("id,company_id,cheque_payment_id,bank_statement_row_id,status,proposed_at,reviewed_at", { count: "exact" })
              .eq("company_id", companyId)
              .order("proposed_at", { ascending: false }).order("id")
              .range(from, to),
          ),
        ]);
        if (!active) return;
        if ((cheques).some((row) => row.due_date === null)) {
          setSource("unavailable");
          setError("Bazı çeklerin vade tarihi eksik. Eksik kayıtlardan banka/çek risk raporu oluşturulamaz.");
          return;
        }

        const data: Data = {
          cheques: (cheques).map((x) => ({
              id: x.id, companyId: x.company_id, projectId: x.project_id,
              reference: x.reference, issueDate: x.issue_date,
              // Null maturities were rejected above for the entire batch.
              dueDate: x.due_date as string, clearedDate: x.cleared_date,
              currency: x.currency as RiskCurrency, amount: readPostgrestMoney(x.amount),
            })),
          bankRows: (bankRows).map((x) => ({
            id: x.id, companyId: x.company_id,
            bankAccountCode: x.bank_account_code,
            transactionDate: x.transaction_date,
            currency: x.currency as RiskCurrency,
            signedAmount: readPostgrestMoney(x.signed_amount),
            sourceStatus: "unverified" as const,
          })),
          reviews: (reviews).map((x) => ({
            id: x.id, companyId: x.company_id,
            chequePaymentId: x.cheque_payment_id,
            bankStatementRowId: x.bank_statement_row_id,
            status: x.status as BankRiskMatch["status"],
            proposedDate: bankAuditIstanbulDate(x.proposed_at),
            reviewedDate: x.reviewed_at ? bankAuditIstanbulDate(x.reviewed_at) : null,
          })),
        };
        // Fail closed on bad/inconsistent data: don't render misleading totals.
        summarizeReconciliationRisk(companyId, data.cheques,
          data.bankRows, data.reviews, today());
        setRecords(data);
        setSource("live");
        setError("");
      } catch {
        if (active) {
          setSource("unavailable");
          setError("Mutabakat raporu doğrulanamadı; mali tutarlar gösterilmiyor.");
        }
      }
    }
    void load();
    return () => { active = false; };
  }, [companyId, db, refresh]);

  const calculation = useMemo(() => {
    try {
      return {
        report: summarizeReconciliationRisk(
          companyId, records.cheques, records.bankRows, records.reviews, asOf,
        ),
        error: "",
      };
    } catch (e) {
      return {
        report: null,
        error: e instanceof Error ? e.message : "Rapordaki kayıtlar geçersiz.",
      };
    }
  }, [companyId, records, asOf]);

  const report = calculation.report;
  const isDemo = source === "demo";

  function downloadRiskCsv() {
    if (!report || (source !== "live" && source !== "demo")) return;
    try {
      const csv = exportReconciliationRiskCsv(report);
      const url = URL.createObjectURL(
        new Blob([csv], { type: "text/csv;charset=utf-8" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = (source === "demo" ? "TEMSILI-" : "") +
        "cek-banka-risk-" + asOf + ".csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error
        ? cause.message : "Risk CSV raporu oluşturulamadı.");
    }
  }

  function loadDemo() {
    setRecords(syntheticScenario(companyId, asOf));
    setSource("demo");
    setError("");
  }

  return (
    <section className="space-y-4 rounded-xl border bg-white p-5 text-slate-900">
      <div className="space-y-1">
        <h3 className="text-lg font-semibold">Banka ve Çek · Mutabakat risk raporu</h3>
        <p className="text-sm text-slate-600">
          Vadesi geçen ve yaklaşan çekleri, incelenmiş ama <strong>bankadan
          doğrulanmamış</strong> eşleşmeleri ve bankadaki eşleşmemiş çıkış
          kayıtlarını birbirinden ayırır. Bu bir banka bakiyesi veya yasal
          muhasebe raporu değildir.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          Rapor tarihi
          <input type="date" className="rounded-lg border px-3 py-2"
            value={asOf} max={today()}
            onChange={(e) => { if (e.target.value) setAsOf(e.target.value); }} />
        </label>
        <button type="button" onClick={downloadRiskCsv}
          disabled={!report || (source !== "live" && source !== "demo")}
          className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
          Açık çek risk raporunu CSV indir
        </button>
        <button type="button" onClick={loadDemo} disabled={source === "loading"}
          className="rounded-lg border px-3 py-2 text-sm">
          Temsili risk senaryosunu göster
        </button>
        <button type="button" onClick={() => {
          setSource("loading");
          setRecords({ cheques: [], bankRows: [], reviews: [] });
          setRefresh((v) => v + 1);
        }} className="rounded-lg border px-3 py-2 text-sm">
          Yetkili kayıtları yeniden kontrol et
        </button>
      </div>

      {isDemo && (
        <p role="status" className="text-sm font-semibold text-amber-900">
          TEMSİLİ SENARYO — gerçek banka, şirket veya çek kaydı kullanılmıyor.
          Bu veriler hiçbir yere kaydedilmiyor.
        </p>
      )}
      {source === "loading" && <p className="text-sm text-slate-600">
        Yetkili banka ve proje verileri kontrol ediliyor…
      </p>}
      {source === "unavailable" && <p role="status" className="text-sm text-slate-600">
        {error} İsterseniz temsili senaryoyla hesaplama yöntemini inceleyebilirsiniz.
      </p>}
      {error && (source === "live" || source === "demo") &&
        <p role="alert" className="text-sm text-red-700">{error}</p>}
      {calculation.error && source !== "loading" &&
        <p role="alert" className="text-sm text-red-700">{calculation.error}</p>}

      {(source === "live" || isDemo) && report && (
        <>
          {source === "live" && (
            <p className="text-sm font-semibold">
              Yetkili kayıtlar · Şirket kapsamı · {asOf}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {[
              ["Ödenmemiş çek", report.chequeCount],
              ["Vadesi geçmiş çek", report.overdueCount],
              ["İkinci inceleme bekleyen", report.pendingReviewCount],
              ["İncelenmiş · teyitsiz", report.reviewedUnverifiedCount],
              ["Banka çıkışı · eşleşmemiş", report.unmatchedBankOutflowCount],
            ].map(([label, value]) => (
              <div className="rounded-lg border p-3" key={label}>
                <p className="text-xs text-slate-600">{label}</p>
                <p className="mt-1 text-xl font-bold">{value}</p>
              </div>
            ))}
          </div>
          <h4 className="font-semibold">Para birimine göre bağımsız risk tutarları</h4>
          <div className="grid gap-3 lg:grid-cols-3">
            {currencyList.map((currency) => {
              const t = report.totals[currency];
              const items = [
                ["Açık çek yükümlülüğü", t.outstandingCents],
                ["Vadesi geçmiş", t.overdueCents],
                ["0–30 gün", t.due30Cents],
                ["31–60 gün", t.due31to60Cents],
                ["61–90 gün", t.due61to90Cents],
                ["90+ gün", t.dueAfter90Cents],
                ["İkinci inceleme bekliyor", t.awaitingReviewCents],
                ["İncelendi, bankaca teyitsiz", t.reviewedButUnverifiedCents],
                ["Eşleşmemiş banka çıkışları", t.unmatchedBankOutflowCents],
              ] as const;
              return (
                <div className="rounded-lg border p-4" key={currency}>
                  <h5 className="mb-2 font-semibold">{currency}</h5>
                  <div className="space-y-2">
                    {items.map(([label, value]) => (
                      <div className="flex flex-wrap justify-between gap-1 border-b pb-1 text-sm" key={label}>
                        <span className="text-slate-600">{label}</span>
                        <strong>{formatCents(value, currency)}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-slate-600">
            Banka çıkışları çek yükümlülüğüne veya proje maliyetine EKLENMEZ.
            Banka arşivindeki hareketler kaynak doğrulamasından geçmediğinden
            burada görünen bir eşleştirme ödeme kanıtı değildir.
          </p>
          <div className="overflow-x-auto">
            <h4 className="mb-2 font-semibold">Ödenmemiş çeklerin vade durumu</h4>
            <table className="w-full min-w-[42rem] text-left text-sm">
              <thead>
                <tr>
                  {["Çek referansı", "Vade", "Tutar", "Vade durumu", "Banka eşleştirmesi"].map((title) => (
                    <th scope="col" className="p-2" key={title}>{title}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.chequeRows.map((row) => (
                  <tr key={row.id} className="border-t">
                    <th scope="row" className="p-2 font-normal">{row.reference}</th>
                    <td className="p-2">{row.dueDate}</td>
                    <td className="p-2">{formatCents(row.amountCents, row.currency)}</td>
                    <td className="p-2">
                      {statusDescriptions[row.status]}
                      {row.overdueDays > 0 ? " · " + row.overdueDays + " gün" : ""}
                    </td>
                    <td className="p-2">{matchDescriptions[row.reviewStatus]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!report.chequeRows.length && (
              <p className="text-sm text-slate-600">Bu rapor tarihinde açık çek yok.</p>
            )}
          </div>
          {report.warnings.length > 0 && (
            <div role="alert" className="space-y-1 text-sm text-amber-900">
              <p className="font-semibold">Mutabakat veri kontrol uyarıları</p>
              {report.warnings.map((w, i) => <p key={i}>{w}</p>)}
            </div>
          )}
          <p className="text-xs text-slate-600">
            İşlem tarihi kesiminde kaynak satırlar değerlendirilir. Daha
            sonra düzenlenmiş banka dosyası veya geçmişte yapılmış düzeltmeler
            için bu rapor hukuki dönem sonu mutabakatının yerine geçmez.
            Kayıtlar dönem boyunca değişebildiğinden yetkili muhasebe teyidi gerekir.
          </p>
        </>
      )}
    </section>
  );
}

/** Clears the prior company's cached risk rows and demo on tenant switch. */
export default function BankReconciliationRiskDashboard({
  companyId,
}: {
  companyId: string;
}) {
  return <BankReconciliationRiskDashboardInner
    key={companyId} companyId={companyId}
  />;
}
