"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
import { loadCompleteFinanceRows } from "../lib/finance-pagination";
import { requireFinanceWriteReceipt } from "../lib/financial-write-receipt";
import { formatCents, parseTryCents } from "../lib/tcmb-fx";
import {
  firstIssuedInstrumentDate,
  isIssuedInstrumentDate,
  issuedCurrencies,
  lastIssuedInstrumentDate,
  maxIssuedInstrumentCents,
  requireIssuedInstrumentCancellation,
  validateIssuedInstrumentRows,
  type IssuedInstrument,
} from "../lib/issued-instruments";

const istanbulDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Istanbul",
  year: "numeric", month: "2-digit", day: "2-digit",
});
const displayDate = new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeZone: "Europe/Istanbul" });
const field = "rounded-lg border border-slate-300 px-3 py-2 text-sm";
const button = "rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50";
const emptyCounts = () => ({ TRY: BigInt(0), USD: BigInt(0), EUR: BigInt(0) });
const visiblePageSize = 50;

function amountSql(value: bigint) {
  return (value / BigInt(100)).toString() + "." +
    (value % BigInt(100)).toString().padStart(2, "0");
}

/**
 * Separate register for non-project instruments.
 * Never silently copies project cheques or posts financial movements.
 * No paid/cleared state can be created by this module.
 */
function IssuedInstrumentRegistry({ companyId }: { companyId: string }) {
  const [db] = useState(() => createClient());
  const [rows, setRows] = useState<IssuedInstrument[]>([]);
  const [canWrite, setCanWrite] = useState(false);
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [cancelId, setCancelId] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [cancelApproved, setCancelApproved] = useState(false);
  const [statusFilter, setStatusFilter] = useState("open");
  const [page, setPage] = useState(0);
  const submitLock = useRef(false);
  const asOf = istanbulDay.format(new Date());

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const permissionArgs = { p_company_id: companyId };
        const read = await db.rpc("can_access_bank_statement", {
          ...permissionArgs, p_write: false,
        }).abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (read.error || read.data !== true) {
          setAvailable(false);
          setCanWrite(false);
          setRows([]);
          setError(read.error ? "Çek ve senet okuma yetkisi doğrulanamadı." : "Bu şirketin evrak defterini görüntüleme yetkiniz yok.");
          return;
        }
        const [list, write] = await Promise.all([
          loadCompleteFinanceRows(
            (from, to) => db.from("finance_issued_instruments")
              .select("id,company_id,instrument_type,direction,reference,counterparty,bank_name,issue_date,maturity_date,currency,face_amount::text,status,cancelled_at,cancel_reason", { count: "exact" })
              .eq("company_id", companyId)
              .order("maturity_date").order("id").range(from, to)
              .abortSignal(controller.signal),
          ),
          db.rpc("can_access_bank_statement", {
            ...permissionArgs, p_write: true,
          }).abortSignal(controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setRows(validateIssuedInstrumentRows(list, companyId, asOf));
        setAvailable(true);
        setCanWrite(!write.error && write.data === true);
      } catch {
        if (!controller.signal.aborted) {
          setAvailable(false);
          setCanWrite(false);
          setRows([]);
          setError("Şirketin çek ve senet kayıtları yüklenemedi veya doğrulanamadı.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [asOf, companyId, db, revision]);

  const activeRows = useMemo(() => rows.filter((item) => item.status === "open"), [rows]);
  const totals = useMemo(() => {
    const issued = emptyCounts();
    const overdue = emptyCounts();
    for (const item of activeRows) {
      issued[item.currency] += item.amountCents;
      if (item.maturity_date < asOf) overdue[item.currency] += item.amountCents;
    }
    return { issued, overdue };
  }, [activeRows, asOf]);
  const filteredRows = rows.filter((row) => statusFilter === "all" || row.status === statusFilter);
  const pageStart = page * visiblePageSize;
  const visibleRows = filteredRows.slice(pageStart, pageStart + visiblePageSize);
  const cancelling = activeRows.find((row) => row.id === cancelId);

  function refresh() {
    setLoading(true);
    setCanWrite(false);
    setAvailable(false);
    setRows([]);
    setCancelId("");
    setCancelReason("");
    setCancelApproved(false);
    setPage(0);
    setRevision((number) => number + 1);
  }

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!available || !canWrite || submitLock.current) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const amountInput = String(values.get("amount") ?? "").trim();
    const amount = amountInput.length <= 24 ? parseTryCents(amountInput) : null;
    const issue = String(values.get("issue") ?? "");
    const maturity = String(values.get("maturity") ?? "");
    const reference = String(values.get("reference") ?? "").trim();
    const counterparty = String(values.get("party") ?? "").trim();
    const bank = String(values.get("bank") ?? "").trim();
    const kind = values.get("kind");
    const currency = values.get("currency");
    const memo = String(values.get("memo") ?? "").trim();
    if (amount === null || amount <= BigInt(0) || amount > maxIssuedInstrumentCents ||
        !isIssuedInstrumentDate(issue) || issue > asOf ||
        !isIssuedInstrumentDate(maturity) || maturity < issue ||
        reference.length < 6 || reference.length > 120 ||
        counterparty.length < 2 || counterparty.length > 200 ||
        (bank.length !== 0 && (bank.length < 2 || bank.length > 150)) || memo.length > 500 ||
        (kind !== "cheque" && kind !== "promissory_note") ||
        (currency !== "TRY" && currency !== "USD" && currency !== "EUR")) {
      setError("Evrak referansı, tarihler veya tutar geçersiz.");
      return;
    }
    submitLock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await db.rpc("register_finance_instrument", {
        p_company_id: companyId,
        p_type: kind,
        p_direction: "issued",
        p_reference: reference,
        p_counterparty: counterparty,
        p_bank_name: bank || null,
        p_issue_date: issue,
        p_maturity_date: maturity,
        p_currency: currency,
        p_amount: amountSql(amount),
        p_memo: memo,
      });
      if (response.error?.code === "42501" || response.error?.code === "22023" || response.error?.code === "23505") {
        setError(response.error.code === "42501" ? "Bu şirkete evrak kaydetme yetkiniz yok."
          : "Evrak alanlarını ve referans numarasını kontrol edin.");
        return;
      }
      if (response.error) throw response.error;
      requireFinanceWriteReceipt(response.data);
      form.reset();
      refresh();
      setMessage("Verilen evrak kaydedildi. Ödeme teyidi bekliyor.");
    } catch {
      refresh();
      setError("Kayıt teyidi alınamadı. Tekrar denemeden önce yenilenen defteri kontrol edin.");
    } finally {
      submitLock.current = false;
      setBusy(false);
    }
  }

  async function cancel() {
    const reason = cancelReason.trim();
    if (!available || !canWrite || submitLock.current || !cancelApproved ||
        !cancelling || reason.length < 10 || reason.length > 500) return;
    submitLock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await db.rpc("cancel_finance_instrument", {
        p_company_id: companyId,
        p_instrument_id: cancelling.id,
        p_reason: reason,
      });
      if (response.error?.code === "42501") {
        setError("İptal yetkiniz yok.");
        return;
      }
      if (response.error) throw response.error;
      requireIssuedInstrumentCancellation(response.data, cancelling.id);
      refresh();
      setMessage("İptal gerekçesi denetim kaydına yazıldı.");
    } catch {
      refresh();
      setError("İptal teyidi alınamadı. Yenilenen defterden evrak durumunu kontrol edin.");
    } finally {
      submitLock.current = false;
      setBusy(false);
    }
  }

  if (loading) return <p role="status">Çek/senet kayıtları yükleniyor…</p>;
  return (
    <section className="space-y-4 rounded-xl border bg-white p-5">
      <h3 className="font-semibold">Proje dışı verilen çek ve senetler</h3>
      <p className="text-sm text-slate-600">
        Evrakı bir kez ve bağlı olduğu portföye kaydedin. Banka teyidi ödeme sürecinde ayrıca aranır.
      </p>
      {!available ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <p role="status" className="text-amber-900">{error}</p>
          <button type="button" className="rounded border px-2 py-1" onClick={() => {
            setError("");
            setMessage("");
            refresh();
          }}>Yenile</button>
        </div>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-3">
            {issuedCurrencies.map((currency) => (
              <div key={currency} className="rounded-lg border p-3 text-sm">
                <p className="font-semibold">{currency}</p>
                <p>Açık evrak {formatCents(totals.issued[currency], currency)}</p>
                <p>Vadesi geçen {formatCents(totals.overdue[currency], currency)}</p>
              </div>
            ))}
          </div>
          {canWrite ? (
            <form onSubmit={register} className="rounded-lg border p-3">
              <fieldset disabled={busy} className="grid gap-3 md:grid-cols-2">
                <h4 className="font-semibold md:col-span-2">Yeni verilen çek/senet kaydı</h4>
                <label className="grid gap-1 text-sm">Evrak türü
                  <select name="kind" className={field}>
                    <option value="cheque">Çek</option>
                    <option value="promissory_note">Senet</option>
                  </select>
                </label>
                <label className="grid gap-1 text-sm">Evrak numarası
                  <input name="reference" required minLength={6} maxLength={120} className={field}/>
                </label>
                <label className="grid gap-1 text-sm">Karşı taraf
                  <input name="party" required minLength={2} maxLength={200} className={field}/>
                </label>
                <label className="grid gap-1 text-sm">Düzenleme tarihi
                  <input type="date" name="issue" required min={firstIssuedInstrumentDate} max={asOf} defaultValue={asOf} className={field}/>
                </label>
                <label className="grid gap-1 text-sm">Vade tarihi
                  <input type="date" name="maturity" required min={firstIssuedInstrumentDate} max={lastIssuedInstrumentDate} defaultValue={asOf} className={field}/>
                </label>
                <label className="grid gap-1 text-sm">Tutar
                  <input name="amount" required inputMode="decimal" maxLength={24} placeholder="125.000,50" className={field}/>
                </label>
                <label className="grid gap-1 text-sm">Para birimi
                  <select name="currency" className={field}>
                    {issuedCurrencies.map((currency) => <option key={currency}>{currency}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-sm">Banka (varsa)
                  <input name="bank" maxLength={150} className={field}/>
                </label>
                <label className="grid gap-1 text-sm">Açıklama (varsa)
                  <input name="memo" maxLength={500} className={field}/>
                </label>
                <button type="submit" className={button}>Evrakı kaydet</button>
              </fieldset>
            </form>
          ) : <p className="text-sm">Bu şirketin çek/senet defterini yalnızca görüntüleyebilirsiniz.</p>}
          <label className="grid max-w-sm gap-1 text-sm">Kayıt filtresi
            <select value={statusFilter} className={field} onChange={(event) => {
              setStatusFilter(event.target.value);
              setPage(0);
              setCancelId("");
            }}>
              <option value="open">Açık evraklar</option>
              <option value="cancelled">İptal edilenler</option>
              <option value="all">Tümü</option>
            </select>
          </label>
          {visibleRows.length === 0 ? <p className="text-sm">Filtreye uygun evrak bulunamadı.</p> : <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead><tr>{["Tür", "Numara", "Karşı taraf", "Banka", "Vade", "Tutar", "Durum", ...(canWrite ? ["İşlem"] : [])].map((title) =>
                <th scope="col" key={title} className="p-2">{title}</th>)}</tr></thead>
              <tbody>{visibleRows.map((row) => (
                <tr key={row.id} className="border-t [&>td]:p-2">
                  <td>{row.instrument_type === "cheque" ? "Çek" : "Senet"}</td>
                  <td>{row.reference}</td>
                  <td>{row.counterparty}</td>
                  <td>{row.bank_name ?? "—"}</td>
                  <td>{displayDate.format(new Date(row.maturity_date + "T00:00:00Z"))}</td>
                  <td>{formatCents(row.amountCents, row.currency)}</td>
                  <td>{row.cancelled_at === null ? "Açık" : (
                    <><span>İptal · {displayDate.format(new Date(row.cancelled_at))}</span>
                      <p className="text-xs text-slate-600">{row.cancel_reason}</p></>
                  )}</td>
                  {canWrite && <td>{row.status === "open" && (
                    <button type="button" disabled={busy} className="rounded border px-2 py-1"
                      onClick={() => {
                        setCancelId(row.id);
                        setCancelReason("");
                        setCancelApproved(false);
                      }}>İptal incele</button>
                  )}</td>}
                </tr>))}
              </tbody>
            </table>
          </div>}
          {filteredRows.length > visiblePageSize && (
            <nav aria-label="Verilen evrak sayfaları" className="flex items-center gap-3 text-sm">
              <button type="button" disabled={page === 0 || busy} className="rounded border px-2 py-1"
                onClick={() => setPage((current) => current - 1)}>Önceki</button>
              <span>{pageStart + 1}–{pageStart + visibleRows.length} / {filteredRows.length}</span>
              <button type="button" disabled={pageStart + visiblePageSize >= filteredRows.length || busy} className="rounded border px-2 py-1"
                onClick={() => setPage((current) => current + 1)}>Sonraki</button>
            </nav>
          )}
          {canWrite && cancelling && <fieldset disabled={busy} className="space-y-2 rounded-lg border p-3">
            <legend className="font-semibold">{cancelling.reference} numaralı evrakın iptali</legend>
            <label className="grid gap-1 text-sm">İptal gerekçesi (en az 10 karakter)
              <textarea className={field + " w-full"} rows={2} maxLength={500}
                value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} />
            </label>
            <label className="flex gap-2 text-sm">
              <input type="checkbox" checked={cancelApproved}
                onChange={(e)=>setCancelApproved(e.target.checked)}/>
              Seçili evrakın defter kaydındaki iptalini onaylıyorum.
            </label>
            <div className="flex gap-2">
              <button type="button" className={button}
                disabled={busy || !cancelApproved || cancelReason.trim().length < 10}
                onClick={()=>{void cancel();}}>İptali kaydet</button>
              <button type="button" className="rounded border px-3" onClick={()=>setCancelId("")}>Vazgeç</button>
            </div>
          </fieldset>}
        </>
      )}
      {error && available && <p role="alert" className="text-sm text-red-800">{error}</p>}
      {message && <p role="status" className="text-sm text-slate-700">{message}</p>}
    </section>
  );
}

export default function IssuedInstrumentPanel({ companyId }: { companyId: string }) {
  return <IssuedInstrumentRegistry key={companyId} companyId={companyId} />;
}
