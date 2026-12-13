"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
import { loadCompleteFinanceRows } from "../lib/finance-pagination";
import { readPostgrestMoney } from "../lib/postgrest-money";
import { assertProjectScope } from "../lib/project-ledger-scope";
import ProjectHistoricalFxReport from "./ProjectHistoricalFxReport";
import BankStatementPreview from "./BankStatementPreview";
import ChequeReviewQueue from "./ChequeReviewQueue";
import { formatCents, isValidIsoDate, parseTryCents } from "../lib/tcmb-fx";
import {
  summarizeProjectCosts,
  type ProjectCostDocument,
  type ProjectCostPayment,
} from "../lib/project-costs";

type Project = { id: string; company_id: string; code: string; name: string; is_active: boolean };
type Document = {
  id: string; company_id: string; project_id: string; kind: ProjectCostDocument["kind"];
  document_date: string; reference: string; description: string; currency: string;
  amount: string;
};
type Payment = {
  id: string; company_id: string; project_id: string; document_id: string | null;
  kind: ProjectCostPayment["kind"]; issue_date: string; due_date: string | null;
  cleared_date: string | null; reference: string; currency: string; amount: string;
};
type Currency = "TRY" | "USD" | "EUR";

const input = "rounded-lg border border-slate-300 px-3 py-2";
const primary = "rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50";
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(new Date());
const kinds: Record<ProjectCostDocument["kind"], string> = {
  invoice: "Fatura", approved_work: "Onaylı hakediş", cash_expense: "Belgeli nakit gider",
};
const paymentTypes: Record<ProjectCostPayment["kind"], string> = {
  bank: "Banka", cash: "Kasa", cheque: "Verilen çek",
};
const format = (n: bigint, currency: Currency) => formatCents(n, currency);

function amountOrNull(text: string) {
  const cents = parseTryCents(text);
  if (cents === null || cents <= BigInt(0)) return null;
  return String(cents / BigInt(100)) + "." + String(cents % BigInt(100)).padStart(2, "0");
}

function ProjectLedgerPanelInner({ companyId }: { companyId: string }) {
  const [db] = useState(() => createClient());
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [projectId, setProjectId] = useState("");
  const [currency, setCurrency] = useState<Currency>("TRY");
  const [asOf, setAsOf] = useState(today);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [permission, setPermission] = useState(false);
  const [loading, setLoading] = useState(true);
  const [ledgerReady, setLedgerReady] = useState(false);
  const [unavailable, setUnavailable] = useState("");
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [revision, setRevision] = useState(0);
  const busy = useRef(false);

  useEffect(() => {
    let live = true;
    async function load() {
      setLoading(true);
      setError("");
      setFeedback("");
      setProjects(null);
      setLedgerReady(false);
      setDocuments([]);
      setPayments([]);
      setUnavailable("");
      setProjectId("");
      try {
        const [access, projectRows] = await Promise.all([
          db.rpc("can_access_project_cost", {
            p_company_id: companyId, p_write: true,
          }),
          loadCompleteFinanceRows<Project>((from, to) =>
            db.from("construction_projects")
              .select("id,company_id,code,name,is_active", { count: "exact" })
              .eq("company_id", companyId)
              .order("code").order("id").range(from, to),
          ),
        ]);
        if (!live) return;
        if (access.error) throw new Error("Proje yetkisi doğrulanamadı.");
        assertProjectScope(projectRows, { companyId });
        setPermission(access.data === true);
        setProjects(projectRows);
      } catch {
        if (live) setUnavailable("Proje veritabanına erişilemedi.");
      } finally {
        if (live) setLoading(false);
      }
    }
    void load();
    return () => { live = false; };
  }, [companyId, db]);

  useEffect(() => {
    let live = true;
    if (!projectId) return;
    async function load() {
      setLoading(true);
      setLedgerReady(false);
      setDocuments([]);
      setPayments([]);
      setError("");
      try {
        const [docRows, payRows] = await Promise.all([
          loadCompleteFinanceRows<Document>((from, to) =>
            db.from("project_cost_documents")
              .select("id,company_id,project_id,kind,document_date,reference,description,currency,amount::text", { count: "exact" })
              .eq("company_id", companyId).eq("project_id", projectId)
              .eq("currency", currency)
              .order("document_date", { ascending: true }).order("id")
              .range(from, to),
          ),
          loadCompleteFinanceRows<Payment>((from, to) =>
            db.from("project_cost_payments")
              .select("id,company_id,project_id,document_id,kind,issue_date,due_date,cleared_date,reference,currency,amount::text", { count: "exact" })
              .eq("company_id", companyId).eq("project_id", projectId)
              .eq("currency", currency)
              .order("issue_date", { ascending: true }).order("id")
              .range(from, to),
          ),
        ]);
        if (!live) return;
        assertProjectScope(docRows, { companyId, projectId, currency });
        assertProjectScope(payRows, { companyId, projectId, currency });
        const exactDocuments = docRows.map((row) => ({ ...row, amount: readPostgrestMoney(row.amount) }));
        const exactPayments = payRows.map((row) => ({ ...row, amount: readPostgrestMoney(row.amount) }));
        setDocuments(exactDocuments);
        setPayments(exactPayments);
        setLedgerReady(true);
      } catch {
        if (live) setError("Proje maliyet/ödeme hareketleri eksiksiz getirilemedi. Kısmi rapor gösterilmeyecek.");
      } finally {
        if (live) setLoading(false);
      }
    }
    void load();
    return () => { live = false; };
  }, [companyId, projectId, currency, db, revision]);

  const calculation = useMemo(() => {
    try {
      return {
        summary: summarizeProjectCosts(
          documents.map((item) => ({
            id: item.id, date: item.document_date, kind: item.kind,
            reference: item.reference, description: item.description,
            amount: item.amount,
          })),
          payments.map((item) => ({
            id: item.id, documentId: item.document_id, date: item.issue_date,
            kind: item.kind, amount: item.amount, reference: item.reference,
            dueDate: item.due_date ?? undefined, clearedDate: item.cleared_date,
          })),
          asOf,
        ),
        error: "",
      };
    } catch (cause) {
      return {
        summary: null,
        error: cause instanceof Error
          ? cause.message : "Proje maliyetleri doğrulanamadı.",
      };
    }
  }, [documents, payments, asOf]);
  const summary = calculation.summary;

  async function saveProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!permission || busy.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const code = String(fields.get("code") ?? "").toUpperCase().trim();
    const name = String(fields.get("name") ?? "").trim();
    if (!/^[A-Z0-9_-]{2,64}$/.test(code) || name.length < 2 || name.length > 200) {
      setError("Proje kodu ve adını kontrol edin.");
      return;
    }
    busy.current = true; setError(""); setFeedback("");
    try {
      const result = await db.rpc("create_construction_project", {
        p_company_id: companyId, p_code: code, p_name: name,
      });
      if (result.error || !result.data) {
        setError(result.error?.code === "42501"
          ? "Proje açma yetkiniz yok." : "Proje kaydı oluşturulamadı.");
        return;
      }
      const list = await loadCompleteFinanceRows<Project>((from, to) =>
        db.from("construction_projects")
          .select("id,company_id,code,name,is_active", { count: "exact" })
          .eq("company_id", companyId)
          .order("code").order("id").range(from, to),
      );
      assertProjectScope(list, { companyId });
      setProjects(list);
      setProjectId(String(result.data));
      setFeedback("Proje kaydı oluşturuldu.");
      form.reset();
    } catch {
      setError("Proje kaydı oluşturulamadı.");
    } finally { busy.current = false; }
  }

  async function saveDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!permission || !projectId || busy.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const amount = amountOrNull(String(fields.get("amount") ?? ""));
    const date = String(fields.get("date") ?? "");
    if (!amount || !isValidIsoDate(date) || date > today()) {
      setError("Maliyet tarihini ve tutarı kontrol edin."); return;
    }
    busy.current = true; setError(""); setFeedback("");
    try {
      const result = await db.rpc("post_project_cost_document", {
        p_company_id: companyId, p_project_id: projectId,
        p_kind: String(fields.get("kind")),
        p_date: date, p_currency: currency, p_amount: amount,
        p_reference: String(fields.get("reference") ?? "").trim(),
        p_description: String(fields.get("description") ?? "").trim(),
      });
      if (result.error) {
        setError(result.error.code === "42501"
          ? "Bu projeye maliyet kaydetme yetkiniz yok."
          : "Maliyet kaydedilemedi. Referans ve belge bilgilerini kontrol edin.");
        return;
      }
      setRevision((n) => n + 1);
      setFeedback("Maliyet kayıt altına alındı.");
      form.reset();
    } catch { setError("Maliyet kaydedilemedi."); }
    finally { busy.current = false; }
  }

  async function savePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!permission || !projectId || busy.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const kind = String(fields.get("kind")) as ProjectCostPayment["kind"];
    const amount = amountOrNull(String(fields.get("amount") ?? ""));
    const date = String(fields.get("date") ?? "");
    const due = kind === "cheque" ? String(fields.get("dueDate") ?? "") : null;
    if (!amount || !isValidIsoDate(date) || date > today() ||
      (kind === "cheque" && (!due || !isValidIsoDate(due) || due < date))) {
      setError("Ödeme tutarı, tarihini veya çek vadesini kontrol edin."); return;
    }
    busy.current = true; setError(""); setFeedback("");
    try {
      const result = await db.rpc("post_project_cost_payment", {
        p_company_id: companyId,
        p_project_id: projectId,
        p_document_id: String(fields.get("documentId") ?? "") || null,
        p_kind: kind, p_date: date, p_due_date: due,
        p_currency: currency, p_amount: amount,
        p_reference: String(fields.get("reference") ?? "").trim(),
      });
      if (result.error) {
        setError(result.error.code === "42501" ? "Ödeme yazma yetkiniz yok." :
          "Ödeme kaydedilemedi. Aynı belgenin ödemeleri tutarını aşamaz; referansı kontrol edin.");
        return;
      }
      setRevision((n) => n + 1);
      setFeedback("Ödeme/çek kaydedildi. Verilen çek bankaca ödenene kadar nakit çıkışına eklenmez.");
      form.reset();
    } catch { setError("Ödeme kaydedilemedi."); }
    finally { busy.current = false; }
  }

  return (
    <section className="space-y-4 rounded-xl border bg-white p-6 text-slate-900">
      <div>
        <h2 className="text-xl font-semibold">Kalıcı proje kayıtları</h2>
        <p className="text-sm text-slate-600">
          Şirket ve proje bazında yetkili maliyet, banka/kasa ödemesi ve
          verilmiş çek kaydı. Belgeler muhasebe veya banka ekstresiyle henüz
          otomatik eşleşmez; teyitsiz çek ödeme tarihi burada girilemez.
        </p>
      </div>
      {unavailable && <p role="status" className="rounded-lg border p-3 text-sm">{unavailable}</p>}
      {!unavailable && projects && (
        <>
          {permission && (
            <form onSubmit={saveProject} className="flex flex-wrap items-end gap-2 rounded-lg border p-3">
              <label className="grid gap-1 text-sm">Yeni proje kodu
                <input name="code" className={input} maxLength={64} placeholder="NUANS" required />
              </label>
              <label className="grid gap-1 text-sm">Proje adı
                <input name="name" className={input} maxLength={200} placeholder="BAŞBAR NÜANS" required />
              </label>
              <button type="submit" className={primary}>Proje aç</button>
            </form>
          )}
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm">Proje
              <select className={input} value={projectId}
                onChange={(event) => {
                  setDocuments([]);
                  setPayments([]);
                  setError("");
                  setProjectId(event.target.value);
                }}>
                <option value="">Proje seçin</option>
                {projects.filter((p) => p.is_active).map((p) => (
                  <option value={p.id} key={p.id}>{p.code} · {p.name}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">Para birimi
              <select className={input} value={currency}
                onChange={(event) => {
                  setDocuments([]);
                  setPayments([]);
                  setError("");
                  setCurrency(event.target.value as Currency);
                }}>
                {(["TRY", "USD", "EUR"] as Currency[]).map((code) => (
                  <option key={code} value={code}>{code}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">Rapor tarihi
              <input type="date" className={input} value={asOf} max={today()}
                onChange={(event) => { if (isValidIsoDate(event.target.value)) setAsOf(event.target.value); }} />
            </label>
          </div>
          {projectId && !loading && ledgerReady && calculation.error && (
            <p role="alert" className="rounded-lg border p-3 text-sm text-red-700">
              Proje maliyet raporu durduruldu: {calculation.error}
            </p>
          )}
          {projectId && !loading && ledgerReady && summary && (
            <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {[
                  ["Kesinleşmiş maliyet", summary.committedCents],
                  ["Fiilî nakit çıkışı", summary.disbursedCents],
                  ["Ödenmemiş maliyet", summary.outstandingCents],
                  ["Verilmiş ödenmemiş çek", summary.unpaidChequeCents],
                  ["Çek dışı açık borç", summary.uncoveredCents],
                  ["Avans nakit çıkışı", summary.advanceCents],
                ].map(([label, value]) => (
                  <div className="rounded-lg border p-3" key={String(label)}>
                    <p className="text-sm text-slate-600">{label}</p>
                    <p className="font-semibold">{format(value as bigint, currency)}</p>
                  </div>
                ))}
              </div>
              {summary.warnings.length > 0 && (
                <ul className="text-sm text-amber-800">
                  {summary.warnings.map((warning, i) => <li key={i}>{warning}</li>)}
                </ul>
              )}
              {permission && <div className="grid gap-4 xl:grid-cols-2">
                <form className="grid gap-2 rounded-lg border p-3" onSubmit={saveDocument}>
                  <h3 className="font-semibold">Yeni maliyet belgesi</h3>
                  <label className="grid gap-1 text-sm">Tür
                    <select className={input} name="kind">
                      {Object.entries(kinds).map(([key, label]) => (
                        <option key={key} value={key}>{label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm">Tarih
                    <input className={input} type="date" name="date"
                      defaultValue={today()} max={today()} required />
                  </label>
                  <label className="grid gap-1 text-sm">Kaynak referansı
                    <input className={input} name="reference" maxLength={100} required />
                  </label>
                  <label className="grid gap-1 text-sm">Tutar
                    <input className={input} name="amount" inputMode="decimal"
                      placeholder="100.000,00" required />
                  </label>
                  <label className="grid gap-1 text-sm">Açıklama
                    <input className={input} name="description" maxLength={500} required />
                  </label>
                  <button type="submit" className={primary}>Maliyet kaydet</button>
                </form>
                <form className="grid gap-2 rounded-lg border p-3" onSubmit={savePayment}>
                  <h3 className="font-semibold">Yeni ödeme / verilmiş çek</h3>
                  <label className="grid gap-1 text-sm">Ödeme türü
                    <select className={input} name="kind" id="project-payment-kind"
                      onChange={(event) => {
                        const due = event.currentTarget.form?.elements.namedItem("dueDate") as HTMLInputElement | null;
                        if (due) {
                          due.required = event.currentTarget.value === "cheque";
                          due.disabled = event.currentTarget.value !== "cheque";
                          if (due.disabled) due.value = "";
                        }
                      }}>
                      {Object.entries(paymentTypes).map(([key, label]) => (
                        <option key={key} value={key}>{label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm">Bağlı maliyet
                    <select className={input} name="documentId">
                      <option value="">Belgeye bağlı olmayan avans</option>
                      {documents.filter((doc) => doc.document_date <= asOf).map((doc) => (
                        <option key={doc.id} value={doc.id}>{doc.reference} · {doc.description}</option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm">Ödeme/çek tarihi
                    <input className={input} type="date" name="date"
                      defaultValue={today()} max={today()} required />
                  </label>
                  <label className="grid gap-1 text-sm">Çek vadesi (sadece çek)
                    <input className={input} type="date" name="dueDate" disabled />
                  </label>
                  <label className="grid gap-1 text-sm">Referans
                    <input className={input} name="reference" maxLength={120} required />
                  </label>
                  <label className="grid gap-1 text-sm">Tutar
                    <input className={input} name="amount" inputMode="decimal" required />
                  </label>
                  <button type="submit" className={primary}>Ödeme/çek kaydet</button>
                </form>
              </div>}
              <div className="overflow-x-auto">
                <h3 className="font-semibold">Maliyet belgeleri · {documents.length}</h3>
                <table className="w-full min-w-[40rem] text-left text-sm">
                  <thead><tr>{["Belge", "Tarih", "Tür", "Tutar", "Ödenmiş", "Açık"].map((t) =>
                    <th key={t} className="p-2" scope="col">{t}</th>)}</tr></thead>
                  <tbody>{summary.documents.map((doc) =>
                    <tr key={doc.id} className="border-t">
                      <th className="p-2 font-normal" scope="row">{doc.reference}</th>
                      <td className="p-2">{doc.date}</td>
                      <td className="p-2">{kinds[doc.kind]}</td>
                      <td className="p-2">{format(doc.amountCents, currency)}</td>
                      <td className="p-2">{format(doc.paidCents, currency)}</td>
                      <td className="p-2">{format(doc.unpaidCents, currency)}</td>
                    </tr>)}</tbody>
                </table>
              </div>
              <div className="overflow-x-auto">
                <h3 className="font-semibold">Ödemeler / çekler · {payments.length}</h3>
                <table className="w-full min-w-[38rem] text-left text-sm">
                  <thead><tr>{["Referans", "Tür", "Tarih", "Vade", "Banka ödeme", "Tutar"].map((t) =>
                    <th key={t} className="p-2" scope="col">{t}</th>)}</tr></thead>
                  <tbody>{payments.map((p) =>
                    <tr key={p.id} className="border-t">
                      <th scope="row" className="p-2 font-normal">{p.reference}</th>
                      <td className="p-2">{paymentTypes[p.kind]}</td>
                      <td className="p-2">{p.issue_date}</td>
                      <td className="p-2">{p.due_date ?? "—"}</td>
                      <td className="p-2">{p.cleared_date ?? "Ödenmedi"}</td>
                      <td className="p-2">{format(parseTryCents(p.amount) ?? BigInt(0), currency)}</td>
                    </tr>)}</tbody>
                </table>
              </div>
              <ChequeReviewQueue
                key={"review:" + projectId + ":" + currency}
                companyId={companyId}
                projectId={projectId}
                currency={currency}
                payments={payments}
              />
              <BankStatementPreview
                key={projectId + ":" + currency}
                companyId={companyId}
                asOf={asOf}
                payments={payments.map((payment) => ({
                  id: payment.id,
                  companyId,
                  kind: payment.kind,
                  reference: payment.reference,
                  issueDate: payment.issue_date,
                  dueDate: payment.due_date,
                  clearedDate: payment.cleared_date,
                  currency,
                  amount: payment.amount,
                  bankAccountId: null,
                }))}
              />
              {currency === "TRY" && (
                <ProjectHistoricalFxReport
                  documents={documents.map((doc) => ({
                    id: doc.id, date: doc.document_date,
                    reference: doc.reference, amount: doc.amount,
                  }))}
                  payments={payments.map((payment) => ({
                    id: payment.id, date: payment.issue_date,
                    reference: payment.reference, amount: payment.amount,
                    kind: payment.kind, clearedDate: payment.cleared_date,
                  }))}
                  asOf={asOf}
                />
              )}
            </>
          )}
        </>
      )}
      {loading && !unavailable && <p className="text-sm">Proje verileri yükleniyor…</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {feedback && <p role="status" className="text-sm text-green-800">{feedback}</p>}
      <p className="text-xs text-slate-600">
        Kalıcı defter bağımsızdır: Banka hareketiyle otomatik mutabakat ve
        onaylı çek ödeme teyidi henüz yoktur. Yalnız yetkili kullanıcılar kayıt
        açabilir. Farklı para birimlerinin toplamı birleştirilmez.
      </p>
    </section>
  );
}

/** Prevent selected project, unverified payments and draft forms moving tenants. */
export default function ProjectLedgerPanel({ companyId }: { companyId: string }) {
  return <ProjectLedgerPanelInner key={companyId} companyId={companyId} />;
}
