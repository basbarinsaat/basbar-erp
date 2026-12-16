"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  budgetMonthEnd,
  normalizeBudgetAmount,
  validateFinanceMonthBudget,
  type FinanceMonthBudget,
} from "../lib/finance-monthly-budget";
import { formatTurkishMoneyCents } from "../lib/money-input-precision";
import { createClient } from "../lib/supabase/client";
import { formatCents } from "../lib/tcmb-fx";

type Currency = "TRY" | "USD" | "EUR";
type Scope = { companyId: string; currency: Currency; month: string };

const IstanbulDate = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeZone: "Europe/Istanbul" });
const currentMonth = () => new Intl.DateTimeFormat("sv-SE", {
  year: "numeric", month: "2-digit", timeZone: "Europe/Istanbul",
}).format(new Date());
const showDay = (value: string) => IstanbulDate.format(new Date(value + "T00:00:00Z"));
const inputStyle = "rounded-lg border px-3 py-2";

const statusText: Record<FinanceMonthBudget["status"], string> = {
  future: "Seçilen ay henüz başlamadı.",
  empty: "Bu dönem ve para biriminde kesinleşmiş fiş bulunmuyor.",
  unclassified: "Hesap sınıflandırması eksik. Gerçekleşen tutarlar ve fark hesaplanamıyor.",
  partial: "Cari dönemin gerçekleşeni rapor tarihine kadardır. Aylık fark dönem bittikten sonra gösterilir.",
  complete: "Gerçekleşen tutarlar ayın kesinleşmiş gelir ve gider fişlerinden alınır.",
};

function BudgetDetails({ companyId, currency, month }: Scope) {
  const [db] = useState(() => createClient());
  const [report, setReport] = useState<FinanceMonthBudget | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const args = { p_company_id: companyId, p_currency: currency, p_month: month };

  useEffect(() => {
    let active = true;

    async function load() {
      const result = await db.rpc("get_finance_monthly_budget", {
        p_company_id: companyId, p_currency: currency, p_month: month,
      });
      if (!active) return;
      if (result.error) {
        const messages: Record<string, string> = {
          "42501": "Bu şirketin bütçesini görüntüleme yetkiniz yok.",
          PGRST202: "Bütçe raporu bu ortamda henüz kurulmamış.",
          "42883": "Bütçe raporu bu ortamda henüz kurulmamış.",
        };
        setError(messages[result.error.code ?? ""] ?? "Bütçe ve gerçekleşen raporu alınamadı.");
        return;
      }
      setReport(validateFinanceMonthBudget(result.data, { companyId, currency, month }));
    }

    void load().catch(() => {
      if (active) setError("Bütçe ve gerçekleşen raporunun kaynağı doğrulanamadı.");
    });
    return () => { active = false; };
  }, [companyId, currency, db, month, revision]);

  function refresh() {
    setReport(null);
    setError("");
    setRevision((value) => value + 1);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!report?.canEdit || savingRef.current) return;
    const data = new FormData(event.currentTarget);
    const revenue = normalizeBudgetAmount(String(data.get("revenue") ?? ""));
    const expense = normalizeBudgetAmount(String(data.get("expense") ?? ""));
    const source = String(data.get("source") ?? "").trim();
    setMessage("");
    if (revenue === null || expense === null || !source || [...source].length > 120) {
      setError("Gelir ve gider tutarını kuruş hassasiyetinde girin ve kaynak numarasını belirtin.");
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      const result = await db.rpc("save_finance_monthly_budget", {
        ...args, p_planned_revenue: revenue, p_planned_expense: expense,
        p_source_reference: source, p_expected_revision: report.plan?.revision ?? 0,
      });
      if (result.error) {
        const messages: Record<string, string> = {
          "42501": "Bu şirketin bütçesini düzenleme yetkiniz yok.",
          "40001": "Bütçe başka bir işlemde değişti. Düzenlemeden önce raporu yenileyin.",
          "22023": "Bütçe dönemi, tutarları veya kaynak numarası geçersiz.",
        };
        setError(messages[result.error.code ?? ""] ?? "Bütçe kaydı doğrulanamadı. Tekrarlamadan önce raporu yenileyin.");
        return;
      }
      if (!Number.isInteger(result.data) || result.data < 1 || result.data > 2_147_483_647) {
        throw new Error("Geçersiz bütçe revizyonu.");
      }
      setMessage("Bütçe kaydedildi.");
      refresh();
    } catch {
      setError("Bütçe kaydı doğrulanamadı. Tekrarlamadan önce raporu yenileyin.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const display = (value: bigint | undefined) => value === undefined ? "—" : formatCents(value, currency);
  return (
    <div className="space-y-3">
      {message && <p role="status">{message}</p>}
      {error && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-red-700">{error}</p>
          <button type="button" onClick={refresh} disabled={saving} className="rounded-lg border px-3 py-2 text-sm">
            Raporu yenile
          </button>
        </div>
      )}
      {!error && !report && <p>Bütçe ve gerçekleşen yükleniyor…</p>}
      {report && (
        <>
          <p className="text-sm text-slate-600">
            Rapor tarihi {showDay(report.reportDate)}
            {report.actualThrough && " · Fiş dönemi " + showDay(month) + " – " + showDay(report.actualThrough)}
          </p>
          <p className="text-sm text-slate-600">{statusText[report.status]}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr>
                {["Kalem", "Bütçe", "Gerçekleşen", "Fark (gerçekleşen eksi bütçe)"].map((label) => (
                  <th key={label} scope="col" className="p-2">{label}</th>
                ))}
              </tr></thead>
              <tbody>
                {([ ["Gelir", "revenue"], ["Gider", "expense"], ["Gelir eksi gider", "result"] ] as const)
                  .map(([label, key]) => (
                    <tr key={key} className="border-t [&>td]:p-2">
                      <th scope="row" className="p-2 font-normal">{label}</th>
                      <td>{display(report.plan?.[key])}</td>
                      <td>{display(report.actual?.[key])}</td>
                      <td>{display(report.variance?.[key])}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {report.plan ? (
            <p className="text-sm text-slate-600">
              Bütçe kaynağı {report.plan.sourceReference} · Revizyon {report.plan.revision}
              {" · Güncelleme " + IstanbulDate.format(new Date(report.plan.updatedAt))}
            </p>
          ) : <p>Bu ay ve para birimi için kayıtlı bütçe yok.</p>}
          {report.canEdit && (
            <form key={report.plan?.revision ?? 0} className="space-y-2" onSubmit={save}>
              <fieldset disabled={saving} className="flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-sm">Planlanan gelir
                  <input className={inputStyle} name="revenue" required inputMode="decimal" maxLength={30}
                    defaultValue={report.plan ? formatTurkishMoneyCents(report.plan.revenue) : ""} />
                </label>
                <label className="grid gap-1 text-sm">Planlanan gider
                  <input className={inputStyle} name="expense" required inputMode="decimal" maxLength={30}
                    defaultValue={report.plan ? formatTurkishMoneyCents(report.plan.expense) : ""} />
                </label>
                <label className="grid gap-1 text-sm">Kaynak numarası
                  <input className={inputStyle} name="source" required maxLength={120} defaultValue={report.plan?.sourceReference} />
                </label>
                <button type="submit" className="rounded-lg bg-slate-900 px-3 py-2 text-white">
                  {saving ? "Kaydediliyor…" : "Bütçeyi kaydet"}
                </button>
              </fieldset>
            </form>
          )}
        </>
      )}
    </div>
  );
}

export default function FinanceMonthlyBudget({ companyId, currency }: { companyId: string; currency: string }) {
  const [month, setMonth] = useState(() => currentMonth() + "-01");
  const [error, setError] = useState("");
  const [request, setRequest] = useState(0);

  function selectMonth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selected = String(new FormData(event.currentTarget).get("month") ?? "") + "-01";
    setError("");
    try {
      budgetMonthEnd(selected);
      setMonth(selected);
      setRequest((value) => value + 1);
    } catch {
      setError("Geçerli bir bütçe ayı seçin.");
    }
  }

  if (currency !== "TRY" && currency !== "USD" && currency !== "EUR") return null;
  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-semibold">Aylık bütçe ve gerçekleşen</h3>
      <form className="flex flex-wrap items-end gap-2" onSubmit={selectMonth}>
        <label className="grid gap-1 text-sm">Bütçe ayı
          <input className={inputStyle} type="month" name="month" required defaultValue={month.slice(0, 7)} />
        </label>
        <button type="submit" className="rounded-lg border px-3 py-2">Bütçe ayını getir</button>
      </form>
      {error && <p role="alert">{error}</p>}
      <BudgetDetails key={companyId + "|" + currency + "|" + month + "|" + request}
        companyId={companyId} currency={currency} month={month} />
    </section>
  );
}
