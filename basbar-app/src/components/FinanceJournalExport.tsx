"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { financeJournalCsv, isValidJournalExportScope } from "../lib/finance-journal-export";
import { loadCompleteFinanceRows } from "../lib/finance-pagination";
import { createClient } from "../lib/supabase/client";

const istanbul = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
});

export default function FinanceJournalExport({ companyId, currency }: {
  companyId: string;
  currency: string;
}) {
  const today = istanbul.format(new Date());
  const [start, setStart] = useState(() => today.slice(0, 7) + "-01");
  const [end, setEnd] = useState(today);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    setError("");
    setNotice("");
    const scope = { companyId, currency, start, end };
    if (!isValidJournalExportScope(scope, istanbul.format(new Date()))) {
      setError("Başlangıç ve bitiş tarihlerini kontrol edin.");
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    const db = createClient();
    try {
      const permission = await db.rpc("can_access_finance_journal", {
        p_company_id: companyId, p_post: false,
      }).abortSignal(controller.signal);
      if (controller.signal.aborted) return;
      if (permission.error || permission.data !== true) {
        setError(permission.error ? "Mali fiş okuma yetkisi doğrulanamadı." : "Mali fiş okuma yetkiniz yok.");
        return;
      }
      const rows = await loadCompleteFinanceRows((from, to) => db.from("finance_journal_entries")
        .select("id,company_id,currency,entry_date,debit_account,credit_account,amount::text,description,source_reference,reverses_entry_id", { count: "exact" })
        .eq("company_id", companyId).eq("currency", currency)
        .gte("entry_date", start).lte("entry_date", end)
        .order("entry_date").order("recorded_at").order("id").range(from, to)
        .abortSignal(controller.signal));
      if (controller.signal.aborted) return;
      if (!rows.length) {
        setNotice("Seçili dönemde kesinleşmiş mali fiş bulunamadı.");
        return;
      }
      const csv = financeJournalCsv(rows, scope, istanbul.format(new Date()));
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `mali-fisler-${currency}-${start}-${end}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice(`${rows.length.toLocaleString("tr-TR")} doğrulanmış fiş dışa aktarıldı.`);
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error && cause.message.includes("satır sınırı")
          ? "Dönem 20.000 fişi aşıyor. Tarih aralığını daraltın."
          : "Dönemin tam mali fiş listesi doğrulanamadı. CSV oluşturulamadı.");
      }
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null;
        setLoading(false);
      }
    }
  }

  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-semibold">Dönem mali fişlerini dışa aktar</h3>
      <form onSubmit={download}>
        <fieldset disabled={loading} className="flex flex-wrap items-end gap-3 text-sm">
          <label className="grid gap-1">
            Fiş başlangıç tarihi
            <input className="rounded-lg border p-2" type="date" required value={start} max={today}
              onChange={event => { setStart(event.target.value); setNotice(""); setError(""); }} />
          </label>
          <label className="grid gap-1">
            Fiş bitiş tarihi
            <input className="rounded-lg border p-2" type="date" required value={end} min={start} max={today}
              onChange={event => { setEnd(event.target.value); setNotice(""); setError(""); }} />
          </label>
          <button className="rounded-lg border px-3 py-2" type="submit">
            {loading ? "Dönem fişleri doğrulanıyor…" : "Mali fiş CSV indir"}
          </button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
