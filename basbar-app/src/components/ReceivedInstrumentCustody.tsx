"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
import { requireReceivedInstrumentReceipt } from "../lib/received-instrument-receipt";
import { loadCompleteFinanceRows } from "../lib/finance-pagination";
import { readPostgrestMoney } from "../lib/postgrest-money";
import { formatCents, isValidIsoDate, parseTryCents } from "../lib/tcmb-fx";
import {
  summarizeReceivedInstruments,
  type ReceivedInstrument,
  type ReceivedInstrumentKind,
  type ReceivedInstrumentCurrency,
} from "../lib/received-instruments";

const today = () => new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Istanbul",
}).format(new Date());

type CustodyEvent = {
  id: string;
  company_id: string;
  instrument_id: string;
  event_kind: "registered" | "custody_note" | "dispute_noted";
  event_note: string;
  occurred_at: string;
};
type Stored = {
  id: string;
  company_id: string;
  kind: ReceivedInstrumentKind;
  reference: string;
  counterparty: string;
  issue_date: string;
  due_date: string;
  currency: ReceivedInstrumentCurrency;
  nominal_amount: string;
  custody_status: string;
};

const inputClass = "rounded-lg border border-slate-300 px-3 py-2 text-sm";
const labels = {
  received_cheque: "Alınan çek",
  received_note: "Alınan senet",
};

function CustodyInner({ companyId }: { companyId: string }) {
  const [db] = useState(createClient);
  const [status, setStatus] = useState<"loading" | "unavailable" | "ready">("loading");
  const [canWrite, setCanWrite] = useState(false);
  const [rows, setRows] = useState<ReceivedInstrument[]>([]);
  const [events, setEvents] = useState<CustodyEvent[]>([]);
  const [noteInstrument, setNoteInstrument] = useState("");
  const [noteKind, setNoteKind] = useState<"custody_note" | "dispute_noted">("custody_note");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [kind, setKind] = useState<ReceivedInstrumentKind>("received_cheque");
  const [currency, setCurrency] = useState<ReceivedInstrumentCurrency>("TRY");

  useEffect(() => {
    let active = true;
    async function load() {
      setStatus("loading");
      setRows([]);
      setEvents([]);
      setError("");
      setNotice("");
      try {
        const [read, write] = await Promise.all([
          db.rpc("can_access_bank_statement", {
            p_company_id: companyId, p_write: false,
          }),
          db.rpc("can_access_bank_statement", {
            p_company_id: companyId, p_write: true,
          }),
        ]);
        if (!active) return;
        if (read.error || read.data !== true) {
          throw new Error("Şirketin alınan çek/senet defteri okuma yetkisi yok.");
        }
        if (write.error) throw write.error;
        setCanWrite(write.data === true);

        const [records, auditRows] = await Promise.all([
          loadCompleteFinanceRows<Stored>(
            (from, to) => db.from("finance_received_instruments")
              .select(
                "id,company_id,kind,reference,counterparty,issue_date,due_date,currency,nominal_amount::text,custody_status",
                { count: "exact" },
              )
              .eq("company_id", companyId)
              .order("due_date").order("id").range(from, to),
            20000,
          ),
          loadCompleteFinanceRows<CustodyEvent>(
            (from, to) => db.from("finance_received_instrument_events")
              .select(
                "id,company_id,instrument_id,event_kind,event_note,occurred_at",
                { count: "exact" },
              )
              .eq("company_id", companyId)
              .order("occurred_at", { ascending: false })
              .order("id").range(from, to),
            20000,
          ),
        ]);
        if (!active) return;
        if (records.some((item) =>
          item.company_id !== companyId ||
          item.custody_status !== "unverified")) {
          throw new Error("Şirket kapsamı veya belge teyit durumu hatalı.");
        }
        const recordIds = new Set(records.map((item) => item.id));
        if (auditRows.some((event) =>
          event.company_id !== companyId ||
          !recordIds.has(event.instrument_id) ||
          !["registered", "custody_note", "dispute_noted"].includes(event.event_kind))) {
          throw new Error("Alınan belge olaylarında şirket/bağlantı tutarsızlığı.");
        }
        const converted: ReceivedInstrument[] = records.map((item) => ({
          id: item.id, companyId,
          kind: item.kind, reference: item.reference,
          counterparty: item.counterparty,
          issueDate: item.issue_date, dueDate: item.due_date,
          currency: item.currency,
          amount: readPostgrestMoney(item.nominal_amount),
        }));
        // Server custody can contain up to the full bounded page count;
        // the independent offline JSON draft stays limited to 500 records.
        summarizeReceivedInstruments(companyId, converted, today(), 20000);
        setRows(converted);
        setEvents(auditRows);
        setStatus("ready");
      } catch (cause) {
        if (!active) return;
        setRows([]);
        setEvents([]);
        setStatus("unavailable");
        setError(cause instanceof Error ? cause.message :
          "Kalıcı çek/senet defterine erişilemiyor.");
      }
    }
    void load();
    return () => { active = false; };
  }, [db, companyId, refresh]);

  const reportResult = useMemo(() => {
    try {
      return {
        report: summarizeReceivedInstruments(companyId, rows, today(), 20000),
        error: "",
      };
    } catch (cause) {
      return { report: null, error: cause instanceof Error
        ? cause.message : "Kalıcı belge raporu doğrulanamadı." };
    }
  }, [companyId, rows]);

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite || status !== "ready" || saving) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const reference = String(fields.get("reference") ?? "").trim();
    const counterparty = String(fields.get("counterparty") ?? "").trim();
    const issueDate = String(fields.get("issueDate") ?? "");
    const dueDate = String(fields.get("dueDate") ?? "");
    const amount = String(fields.get("amount") ?? "").trim();
    const cents = parseTryCents(amount);
    if (!reference || reference.length > 100 ||
        !counterparty || counterparty.length > 160 ||
        !isValidIsoDate(issueDate) || issueDate > today() ||
        !isValidIsoDate(dueDate) || dueDate < issueDate ||
        cents === null || cents <= BigInt(0) ||
        rows.some((row) => row.kind === kind &&
          row.reference.toLocaleLowerCase("tr-TR") ===
            reference.toLocaleLowerCase("tr-TR"))) {
      setError("Mükerrer veya geçersiz referans, vade, taraf ya da tutar.");
      return;
    }
    if (!window.confirm(
      "Bu alınan " + (kind === "received_cheque" ? "çek" : "senet") +
      " şirketin kalıcı fakat BANKACA DOĞRULANMAMIŞ defterine " +
      "kaydedilecek. Bu bir tahsilat veya muhasebe fişi değildir. Onaylıyor musunuz?",
    )) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const normalized = String(cents / BigInt(100)) + "." +
        String(cents % BigInt(100)).padStart(2, "0");
      const result = await db.rpc("register_received_instrument", {
        p_company_id: companyId,
        p_kind: kind,
        p_reference: reference,
        p_counterparty: counterparty,
        p_issue_date: issueDate,
        p_due_date: dueDate,
        p_currency: currency,
        p_nominal_amount: normalized,
      });
      if (result.error) throw result.error;
      requireReceivedInstrumentReceipt(result.data);
      setNotice("Belge güvenli custody defterine kaydedildi; banka teyidi yok.");
      form.reset();
      setRefresh((count) => count + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message :
        "Kalıcı çek/senet kaydı oluşturulamadı.");
    } finally {
      setSaving(false);
    }
  }

  async function addCustodyNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite || status !== "ready" || saving ||
        !rows.some((record) => record.id === noteInstrument)) return;
    const form = event.currentTarget;
    const text = String(new FormData(form).get("note") ?? "").trim();
    if (text.length < 10 || text.length > 500) {
      setError("Olay açıklaması 10 ile 500 karakter arasında olmalı.");
      return;
    }
    if (!window.confirm(
      "Bu olay açıklaması kalıcı denetim günlüğüne eklenecek. " +
      "Banka teyidi, tahsilat veya çek kapatma değildir. Onaylıyor musunuz?",
    )) return;
    setSaving(true);
    setError("");
    try {
      const result = await db.rpc("note_received_instrument", {
        p_company_id: companyId,
        p_instrument_id: noteInstrument,
        p_kind: noteKind,
        p_note: text,
      });
      if (result.error) throw result.error;
      requireReceivedInstrumentReceipt(result.data);
      form.reset();
      setNoteInstrument("");
      setNotice("Olay notu denetim günlüğüne eklendi; mali durum değişmedi.");
      setRefresh((count) => count + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message :
        "Belge olay günlüğüne kayıt yapılamadı.");
    } finally {
      setSaving(false);
    }
  }

  const report = reportResult.report;
  return (
    <section className="space-y-4 rounded-xl border bg-white p-5 text-slate-900">
      <div>
        <h3 className="font-semibold">Alınan çek ve senet · Kalıcı kayıt defteri</h3>
        <p className="text-sm text-slate-600">
          Yalnız şirket yetkisi bulunan kullanıcılar, RLS kapsamındaki fiziksel
          belge kayıtlarını görebilir. Her belge bankaca doğrulanmamış kabul
          edilir. Kayıt bir alacak muhasebesi, tahsilat veya nakit girişi değildir.
        </p>
      </div>
      {status === "loading" && <p>Belge kayıtları yükleniyor…</p>}
      {status === "unavailable" && (
        <p role="alert" className="text-sm text-amber-800">
          Kalıcı defter henüz kurulmamış veya şirket yetkisi bulunmuyor.
          Üretim veritabanına izinli kurulum yapılmadan kayıt oluşturulamaz.
          {error && " " + error}
        </p>
      )}
      {status === "ready" && (
        <>
          <p className="text-sm">
            {rows.length} belge · {report?.overdueCount ?? 0} vadesi geçmiş ·
            {" "}{report?.dueNext7Count ?? 0} belge 7 gün içinde vadeli.
            Nominal tutarlar para birimine göre ayrı tutulur.
          </p>
          {reportResult.error && (
            <p role="alert">{reportResult.error}</p>
          )}
          {report && (
            <div className="grid gap-2 sm:grid-cols-3">
              {(["TRY","USD","EUR"] as const).map((code) => (
                <div key={code} className="rounded-lg border p-3">
                  <p className="text-xs text-slate-500">{code} nominal belge toplamı</p>
                  <strong>{formatCents(report.totals[code].totalCents, code)}</strong>
                </div>
              ))}
            </div>
          )}
          {canWrite && report && (
            <form onSubmit={(event) => { void register(event); }}
              className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">Belge türü
                <select className={inputClass} value={kind}
                  onChange={(e) => setKind(e.target.value as ReceivedInstrumentKind)}>
                  <option value="received_cheque">Alınan çek</option>
                  <option value="received_note">Alınan senet</option>
                </select>
              </label>
              <label className="grid gap-1 text-sm">Para birimi
                <select className={inputClass} value={currency}
                  onChange={(e) => setCurrency(e.target.value as ReceivedInstrumentCurrency)}>
                  <option>TRY</option><option>USD</option><option>EUR</option>
                </select>
              </label>
              <label className="grid gap-1 text-sm">Belge referansı
                <input className={inputClass} name="reference"
                  maxLength={100} required />
              </label>
              <label className="grid gap-1 text-sm">Borçlu / düzenleyen
                <input className={inputClass} name="counterparty"
                  maxLength={160} required />
              </label>
              <label className="grid gap-1 text-sm">Düzenleme tarihi
                <input type="date" className={inputClass} name="issueDate"
                  max={today()} required />
              </label>
              <label className="grid gap-1 text-sm">Vade tarihi
                <input type="date" className={inputClass} name="dueDate" required />
              </label>
              <label className="grid gap-1 text-sm">Nominal tutar
                <input className={inputClass} name="amount"
                  placeholder="1500.00" required />
              </label>
              <button type="submit" disabled={saving}
                className="rounded-lg bg-slate-900 px-3 py-2 text-white disabled:opacity-50">
                {saving ? "Kaydediliyor…" : "Doğrulanmamış belgeyi kaydet"}
              </button>
            </form>
          )}
          {canWrite && rows.length > 0 && (
            <form onSubmit={(event) => { void addCustodyNote(event); }}
              className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
              <h4 className="sm:col-span-2 font-semibold">
                Fiziksel belge hareketi / itiraz notu (tahsilat değil)
              </h4>
              <label className="grid gap-1 text-sm">İlgili belge
                <select className={inputClass} value={noteInstrument}
                  onChange={(e) => setNoteInstrument(e.target.value)} required>
                  <option value="">Belge seçin</option>
                  {rows.map((row) => <option key={row.id} value={row.id}>
                    {row.reference} · {labels[row.kind]}
                  </option>)}
                </select>
              </label>
              <label className="grid gap-1 text-sm">Olay türü
                <select className={inputClass} value={noteKind}
                  onChange={(e) => setNoteKind(
                    e.target.value as "custody_note" | "dispute_noted",
                  )}>
                  <option value="custody_note">Teslim / muhafaza notu</option>
                  <option value="dispute_noted">İtiraz notu</option>
                </select>
              </label>
              <label className="grid gap-1 text-sm sm:col-span-2">Açıklama
                <textarea name="note" className={inputClass}
                  minLength={10} maxLength={500} required />
              </label>
              <button type="submit" disabled={saving || !noteInstrument}
                className="rounded-lg bg-slate-900 px-3 py-2 text-white disabled:opacity-50">
                Olayı denetim günlüğüne ekle
              </button>
            </form>
          )}
          <section className="space-y-2">
            <h4 className="font-semibold">Belge olay günlüğü</h4>
            {events.length === 0 ? (
              <p className="text-sm text-slate-600">Henüz olay kaydı yok.</p>
            ) : (
              <div className="max-h-72 overflow-auto rounded-lg border">
                <table className="w-full min-w-[36rem] text-left text-xs">
                  <thead><tr>
                    {["Kayıt zamanı","Belge","Olay türü","Açıklama"].map(
                      (value) => <th key={value} className="p-2">{value}</th>,
                    )}
                  </tr></thead>
                  <tbody>
                    {events.map((event) => (
                      <tr key={event.id} className="border-t">
                        <td className="p-2">{event.occurred_at}</td>
                        <td className="p-2">
                          {rows.find((row) => row.id === event.instrument_id)?.reference}
                        </td>
                        <td className="p-2">{event.event_kind}</td>
                        <td className="p-2">{event.event_note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[42rem] text-left text-sm">
              <thead><tr>
                {["Belge","Referans","Düzenleyen","Vade","Nominal","Durum"].map(
                  (heading) => <th key={heading} scope="col" className="p-2">{heading}</th>,
                )}
              </tr></thead>
              <tbody>
                {report?.rows.map((item) => (
                  <tr key={item.id} className="border-t">
                    <td className="p-2">{labels[item.kind]}</td>
                    <td className="p-2">{item.reference}</td>
                    <td className="p-2">{item.counterparty}</td>
                    <td className="p-2">{item.dueDate}</td>
                    <td className="p-2">{formatCents(item.amountCents,item.currency)}</td>
                    <td className="p-2">Bankaca doğrulanmadı</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" onClick={() => setRefresh((r) => r + 1)}
            className="rounded border px-3 py-2 text-sm">
            Kayıtları yenile
          </button>
        </>
      )}
      {notice && <p role="status" className="text-sm text-green-800">{notice}</p>}
      {error && status === "ready" && (
        <p role="alert" className="text-sm text-red-800">{error}</p>
      )}
    </section>
  );
}

export default function ReceivedInstrumentCustody({
  companyId,
}: { companyId: string }) {
  return <CustodyInner key={companyId} companyId={companyId} />;
}
