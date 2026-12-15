"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
import { formatCents, isValidIsoDate, parseTryCents } from "../lib/tcmb-fx";

type Currency = "TRY" | "USD" | "EUR";
type Instrument = {
  id: string;
  instrument_type: "cheque" | "promissory_note";
  direction: "received" | "issued";
  reference: string;
  counterparty: string;
  bank_name: string | null;
  issue_date: string;
  maturity_date: string;
  currency: Currency;
  face_amount: string;
  status: "open" | "cancelled";
  cancel_reason: string | null;
};
const today = () => new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Istanbul",
}).format(new Date());
const field = "rounded-lg border border-slate-300 px-3 py-2 text-sm";
const button = "rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50";
const currencies: Currency[] = ["TRY", "USD", "EUR"];
const emptyCounts = () => ({ TRY: BigInt(0), USD: BigInt(0), EUR: BigInt(0) });

function amountSql(value: bigint) {
  return (value / BigInt(100)).toString() + "." +
    (value % BigInt(100)).toString().padStart(2, "0");
}

/**
 * Separate register for non-project instruments.
 * Never silently copies project cheques or posts financial movements.
 * No paid/cleared state can be created by this module.
 */
export default function FinanceInstrumentsPanel({ companyId }: { companyId: string }) {
  const [db] = useState(() => createClient());
  const [rows, setRows] = useState<Instrument[]>([]);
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
  const [directionFilter, setDirectionFilter] = useState("open");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [list, permission] = await Promise.all([
          db.from("finance_negotiable_instruments")
            .select("id,instrument_type,direction,reference,counterparty,bank_name,issue_date,maturity_date,currency,face_amount,status,cancel_reason")
            .eq("company_id", companyId)
            .order("maturity_date", { ascending: true }).limit(1001),
          db.rpc("can_access_bank_statement", {
            p_company_id: companyId, p_write: true,
          }),
        ]);
        if (!active) return;
        if (list.error || (list.data?.length ?? 0) > 1000) {
          setRows([]);
          setAvailable(false);
          setError(list.error
            ? "Çek/senet kayıt defteri bu ortamda henüz kurulu değil veya erişim yok."
            : "1.000 kayıt sınırı aşıldı. Eksik mali toplam göstermemek için rapor durduruldu.");
          return;
        }
        const validated = (list.data ?? []) as Instrument[];
        if (validated.some((item) =>
          !currencies.includes(item.currency) ||
          !["cheque", "promissory_note"].includes(item.instrument_type) ||
          !["received", "issued"].includes(item.direction) ||
          !["open", "cancelled"].includes(item.status) ||
          !isValidIsoDate(item.issue_date) ||
          !isValidIsoDate(item.maturity_date) ||
          parseTryCents(String(item.face_amount)) === null ||
          (parseTryCents(String(item.face_amount)) ?? BigInt(0)) <= BigInt(0)
        )) {
          setAvailable(false);
          setRows([]);
          setError("Finansal evrak kayıtları tutarsız; rapor güvenlik için durduruldu.");
          return;
        }
        setRows(validated);
        setAvailable(true);
        setCanWrite(!permission.error && permission.data === true);
        setError("");
      } catch {
        if (active) {
          setAvailable(false);
          setError("Çek/senet kaydına bağlanılamadı.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [companyId, db, revision]);

  const activeRows = useMemo(() => rows.filter((item) => item.status === "open"), [rows]);
  const totals = useMemo(() => {
    const received = emptyCounts();
    const issued = emptyCounts();
    const overdue = emptyCounts();
    for (const item of activeRows) {
      const amount = parseTryCents(String(item.face_amount)) ?? BigInt(0);
      const group = item.direction === "received" ? received : issued;
      group[item.currency] += amount;
      if (item.maturity_date < today()) overdue[item.currency] += amount;
    }
    return { received, issued, overdue };
  }, [activeRows]);

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite || busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const amount = parseTryCents(String(values.get("amount") ?? ""));
    const issue = String(values.get("issue") ?? "");
    const maturity = String(values.get("maturity") ?? "");
    const reference = String(values.get("reference") ?? "").trim();
    if (amount === null || amount <= BigInt(0) ||
      !isValidIsoDate(issue) || issue > today() ||
      !isValidIsoDate(maturity) || maturity < issue ||
      reference.length < 6 || reference.length > 120) {
      setError("Evrak referansı, tarihler veya tutar geçersiz.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await db.rpc("register_finance_instrument", {
        p_company_id: companyId,
        p_type: String(values.get("kind")),
        p_direction: String(values.get("direction")),
        p_reference: reference,
        p_counterparty: String(values.get("party") ?? "").trim(),
        p_bank_name: String(values.get("bank") ?? "").trim() || null,
        p_issue_date: issue,
        p_maturity_date: maturity,
        p_currency: String(values.get("currency")),
        p_amount: amountSql(amount),
        p_memo: String(values.get("memo") ?? "").trim(),
      });
      if (response.error || !response.data) {
        setError(response.error?.code === "42501"
          ? "Bu şirkete evrak kaydetme yetkiniz yok."
          : "Kayıt oluşturulamadı. Aynı referanslı çek/senet veya geçersiz alan olabilir.");
        return;
      }
      form.reset();
      setRevision((number) => number + 1);
      setMessage("Çek/senet kaydedildi; henüz tahsil veya ödeme gerçekleşmiş sayılmaz.");
    } catch {
      setError("Finansal evrak kaydedilemedi.");
    } finally { setBusy(false); }
  }

  async function cancel() {
    if (!canWrite || busy || !cancelApproved ||
      !cancelId || cancelReason.trim().length < 10) return;
    setBusy(true);
    setError("");
    try {
      const response = await db.rpc("cancel_finance_instrument", {
        p_company_id: companyId,
        p_instrument_id: cancelId,
        p_reason: cancelReason.trim(),
      });
      if (response.error || !response.data) {
        setError(response.error?.code === "42501"
          ? "İptal yetkiniz yok."
          : "Evrak iptal edilemedi; durum değişmiş olabilir.");
        return;
      }
      setCancelId("");
      setCancelReason("");
      setCancelApproved(false);
      setRevision((number) => number + 1);
      setMessage("İptal gerekçesi denetim kaydına yazıldı. Para hareketi oluşturulmadı.");
    } catch {
      setError("İptal kaydı tamamlanamadı.");
    } finally { setBusy(false); }
  }

  if (loading) return <p role="status">Çek/senet kayıtları yükleniyor…</p>;
  return (
    <section className="space-y-4 rounded-xl border bg-white p-5">
      <h3 className="font-semibold">Diğer çekler ve senetler · Ayrı evrak defteri</h3>
      <p className="text-sm text-slate-600">
        Projeye bağlı verilen çekler yukarıdaki portföyde izlenir.
        Bu defter <strong>proje dışındaki alınan/verilen çek ve senetler</strong> içindir.
        Aynı çeki iki deftere kaydetmeyin. Evrak girişi veya iptali
        <strong> banka bakiyesini değiştirmez, tahsilat/ödeme ve muhasebe fişi oluşturmaz.</strong>
        Banka teyidi ve gerçek tahsilat/ödeme ayrı süreçtir.
      </p>
      {!available ? <p role="status" className="text-sm text-amber-900">{error}</p> : (
        <>
          <div className="grid gap-2 sm:grid-cols-3">
            {currencies.map((currency) => (
              <div key={currency} className="rounded-lg border p-3 text-sm">
                <p className="font-semibold">{currency}</p>
                <p>Alınan açık: {formatCents(totals.received[currency], currency)}</p>
                <p>Verilen açık: {formatCents(totals.issued[currency], currency)}</p>
                <p>Vadesi geçen açık: {formatCents(totals.overdue[currency], currency)}</p>
              </div>
            ))}
          </div>
          {canWrite ? (
            <form onSubmit={register} className="grid gap-3 rounded-lg border p-3 md:grid-cols-2">
              <h4 className="font-semibold md:col-span-2">Yeni finansal evrak kaydı</h4>
              <label className="grid gap-1 text-sm">Evrak türü
                <select name="kind" className={field}>
                  <option value="cheque">Çek</option>
                  <option value="promissory_note">Senet</option>
                </select>
              </label>
              <label className="grid gap-1 text-sm">Yön
                <select name="direction" className={field}>
                  <option value="received">Alınan</option>
                  <option value="issued">Verilen</option>
                </select>
              </label>
              <label className="grid gap-1 text-sm">Evrak numarası
                <input name="reference" required minLength={6} maxLength={120} className={field}/>
              </label>
              <label className="grid gap-1 text-sm">Karşı taraf
                <input name="party" required minLength={2} maxLength={200} className={field}/>
              </label>
              <label className="grid gap-1 text-sm">Düzenleme tarihi
                <input type="date" name="issue" required max={today()} defaultValue={today()} className={field}/>
              </label>
              <label className="grid gap-1 text-sm">Vade tarihi
                <input type="date" name="maturity" required defaultValue={today()} className={field}/>
              </label>
              <label className="grid gap-1 text-sm">Tutar
                <input name="amount" required inputMode="decimal" placeholder="125.000,50" className={field}/>
              </label>
              <label className="grid gap-1 text-sm">Para birimi
                <select name="currency" className={field}>
                  {currencies.map((currency) => <option key={currency}>{currency}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-sm">Banka (varsa)
                <input name="bank" maxLength={150} className={field}/>
              </label>
              <label className="grid gap-1 text-sm">Açıklama (varsa)
                <input name="memo" maxLength={500} className={field}/>
              </label>
              <button type="submit" disabled={busy} className={button}>Evrakı kaydet · Ödeme oluşturmaz</button>
            </form>
          ) : <p className="text-sm">Bu şirketin çek/senet defterini yalnızca görüntüleyebilirsiniz.</p>}
          <label className="grid max-w-sm gap-1 text-sm">Kayıt filtresi
            <select value={directionFilter} className={field} onChange={(e)=>setDirectionFilter(e.target.value)}>
              <option value="open">Açık evraklar</option>
              <option value="cancelled">İptal edilenler</option>
              <option value="all">Tümü</option>
            </select>
          </label>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead><tr>{["Tür/Yön","Numara","Karşı taraf","Vade","Tutar","Durum"].map((title)=>
                <th scope="col" key={title} className="p-2">{title}</th>)}</tr></thead>
              <tbody>{rows.filter((row) => directionFilter === "all" || row.status === directionFilter)
                .map((row) => (
                <tr key={row.id} className="border-t [&>td]:p-2">
                  <td>{row.instrument_type === "cheque" ? "Çek" : "Senet"} · {row.direction === "received" ? "Alınan" : "Verilen"}</td>
                  <td>{row.reference}</td><td>{row.counterparty}</td>
                  <td>{row.maturity_date}</td>
                  <td>{formatCents(parseTryCents(String(row.face_amount)) ?? BigInt(0),row.currency)}</td>
                  <td>{row.status === "open" ? "Açık · Banka teyidi yok" : "İptal"}</td>
                  {canWrite && row.status === "open" && (
                    <td><button type="button" className="rounded border px-2 py-1"
                      onClick={() => {
                        setCancelId(row.id);
                        setCancelReason("");
                        setCancelApproved(false);
                      }}>İptal incele</button></td>
                  )}
                </tr>))}
              </tbody>
            </table>
          </div>
          {canWrite && cancelId && <div className="space-y-2 rounded-lg border p-3">
            <p className="font-semibold">Evrak iptali · Kayıt silinmez</p>
            <textarea className={field+" w-full"} rows={2} maxLength={500}
              value={cancelReason} onChange={(e)=>setCancelReason(e.target.value)}
              placeholder="İptal gerekçesi (en az 10 karakter)"/>
            <label className="flex gap-2 text-sm">
              <input type="checkbox" checked={cancelApproved}
                onChange={(e)=>setCancelApproved(e.target.checked)}/>
              Bu evrakı iptal etmek istediğimi onaylıyorum; nakit/tahsilat hareketi oluşturulmayacak.
            </label>
            <div className="flex gap-2">
              <button type="button" className={button}
                disabled={busy || !cancelApproved || cancelReason.trim().length < 10}
                onClick={()=>{void cancel();}}>İptali kaydet</button>
              <button type="button" className="rounded border px-3" onClick={()=>setCancelId("")}>Vazgeç</button>
            </div>
          </div>}
        </>
      )}
      {error && available && <p role="alert" className="text-sm text-red-800">{error}</p>}
      {message && <p role="status" className="text-sm text-slate-700">{message}</p>}
    </section>
  );
}
