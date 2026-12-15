"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import FinanceAccountPlan from "./FinanceAccountPlan";
import FinanceTrialBalance from "./FinanceTrialBalance";
import FinanceJournalExport from "./FinanceJournalExport";
import { formatDecimalCurrency } from "../lib/rent-receivable-horizons";
import { createClient } from "../lib/supabase/client";
import { requireFinanceWriteReceipt } from "../lib/financial-write-receipt";
import { validateFinanceJournalRows } from "../lib/finance-journal-validation";
import {
  journalPostingKey, resolveJournalRequest, journalReceiptIsReused,
  type PendingJournalRequest,
} from "../lib/finance-journal-request";

type Entry = {
  id: string;
  entry_date: string;
  debit_account: string;
  credit_account: string;
  amount: string;
  description: string;
  source_reference: string;
  reverses_entry_id?: string | null;
  is_reversed?: boolean;
};

type Journal = { entries: Entry[]; canPost: boolean };

const dateFormat = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "short",
  timeZone: "Europe/Istanbul",
});
const localDay = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(
    new Date(),
  );

function JournalEntries({
  companyId,
  currency,
}: {
  companyId: string;
  currency: string;
}) {
  const [db] = useState(() => createClient());
  const [journal, setJournal] = useState<Journal | null>(null);
  const [loadingError, setLoadingError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);
  const [reversal, setReversal] = useState<Entry | null>(null);
  const [reversalError, setReversalError] = useState("");
  const requestId = useRef<PendingJournalRequest | null>(null);
  const postingBusy = useRef(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setJournal(null);
      setLoadingError("");
      try {
        const [entries, permission] = await Promise.all([
          db.rpc("get_finance_journal", {
            p_company_id: companyId,
            p_currency: currency,
          }),
          db.rpc("can_access_finance_journal", {
            p_company_id: companyId,
            p_post: true,
          }),
        ]);
        if (!active) return;
        if (entries.error || permission.error || !Array.isArray(entries.data)) {
          setLoadingError(
            entries.error?.code === "42501"
              ? "Bu şirketin mali fişlerini görüntüleme yetkiniz yok."
              : "Mali fişler yüklenemedi.",
          );
          return;
        }
        setLoadingError("");
        setJournal({
          entries: validateFinanceJournalRows(entries.data, localDay()),
          canPost: permission.data === true,
        });
      } catch {
        if (active) setLoadingError("Mali fiş kaynağı yüklenemedi veya kayıtlar doğrulanamadı.");
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [companyId, currency, db, revision]);

  async function post(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (postingBusy.current || saving || journal?.canPost !== true) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const amount = String(fields.get("amount") ?? "")
      .trim()
      .replace(",", ".");
    if (!/^\d{1,16}(\.\d{1,2})?$/.test(amount) || !/[1-9]/.test(amount)) {
      setFeedback(
        "Sıfırdan büyük bir tutarı en fazla iki ondalık hane ile girin.",
      );
      return;
    }

    const key = journalPostingKey({
      companyId,
      currency,
      date: String(fields.get("date") ?? ""),
      debit: String(fields.get("debit") ?? ""),
      credit: String(fields.get("credit") ?? ""),
      amount,
      description: String(fields.get("description") ?? ""),
      source: String(fields.get("source") ?? ""),
    });
    requestId.current = resolveJournalRequest(
      requestId.current, key, () => crypto.randomUUID(),
    );
    postingBusy.current = true;
    setSaving(true);
    setFeedback("");
    try {
      const result = await db.rpc("post_finance_journal_entry", {
        p_company_id: companyId,
        p_request_id: requestId.current.id,
        p_entry_date: fields.get("date"),
        p_currency: currency,
        p_debit_account: fields.get("debit"),
        p_credit_account: fields.get("credit"),
        p_amount: amount,
        p_description: fields.get("description"),
        p_source_reference: fields.get("source"),
      });
      if (result.error) {
        const messages: Record<string, string> = {
          "42501": "Mali fiş kaydetme yetkiniz yok.",
          "22023": "Fiş tarihini, hesap kodlarını ve tutarı kontrol edin.",
          "23505":
            "Kaynak numarası veya kayıt isteği başka bir fişte kullanılmış.",
        };
        setFeedback(
          messages[result.error.code] ?? "Fiş kaydedilemedi. Tekrar deneyin.",
        );
        if (result.error.code === "23505") requestId.current = null;
        return;
      }
      const returnedId = requireFinanceWriteReceipt(result.data);
      const wasAlreadyRecorded = journalReceiptIsReused(
        requestId.current.id, returnedId,
      );

      requestId.current = null;
      form.reset();
      setFeedback(wasAlreadyRecorded
        ? "Aynı kaynak ve tutardaki mali fiş zaten kayıtlı. Yeni fiş oluşturulmadı."
        : "Mali fiş kaydedildi.");
      setRevision((value) => value + 1);
    } catch {
      setFeedback("Fiş yanıtı doğrulanamadı; aynı işlem kimliğiyle yeniden denemeden önce kayıtları kontrol edin.");
    } finally {
      postingBusy.current = false;
      setSaving(false);
    }
  }

  async function reverse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (postingBusy.current || saving || !reversal || journal?.canPost !== true) return;
    const reason = String(
      new FormData(event.currentTarget).get("reason") ?? "",
    ).trim();
    if (!reason) {
      setReversalError("Ters kayıt gerekçesini girin.");
      return;
    }

    postingBusy.current = true;
    setSaving(true);
    setReversalError("");
    try {
      const result = await db.rpc("reverse_finance_journal_entry", {
        p_company_id: companyId,
        p_entry_id: reversal.id,
        p_reason: reason,
      });
      if (result.error) {
        setReversalError(
          result.error.code === "42501"
            ? "Ters kayıt oluşturma yetkiniz yok."
            : "Ters kayıt oluşturulamadı.",
        );
        return;
      }
      requireFinanceWriteReceipt(result.data);
      setReversal(null);
      setFeedback("Ters kayıt oluşturuldu.");
      setRevision((value) => value + 1);
    } catch {
      setReversalError(
        "Ters kayıt oluşturulamadı. Aynı isteği yeniden deneyebilirsiniz.",
      );
    } finally {
      postingBusy.current = false;
      setSaving(false);
    }
  }

  if (loadingError) return <p role="alert">{loadingError}</p>;
  if (!journal) return <p>Mali fişler yükleniyor…</p>;

  const fieldStyle = "rounded-lg border border-slate-300 p-2";
  return (
    <>
      {journal.canPost && (
        <form onSubmit={post} className="space-y-3 rounded-lg border p-4">
          <h3 className="font-semibold">Dengeli mali fiş kaydet</h3>
          <p className="text-sm text-slate-600">
            Tutar hem borç hem alacak hesabına işlenir. Kaydedilen fiş
            kesinleşir.
          </p>
          <fieldset disabled={saving} className="grid gap-3 md:grid-cols-3">
            <label className="grid gap-1">
              Fiş tarihi
              <input
                name="date"
                type="date"
                required
                defaultValue={localDay()}
                max={localDay()}
                className={fieldStyle}
              />
            </label>
            <label className="grid gap-1">
              Borç hesap kodu
              <input
                name="debit"
                required
                maxLength={32}
                className={fieldStyle}
              />
            </label>
            <label className="grid gap-1">
              Alacak hesap kodu
              <input
                name="credit"
                required
                maxLength={32}
                className={fieldStyle}
              />
            </label>
            <label className="grid gap-1">
              Tutar ({currency})
              <input
                name="amount"
                inputMode="decimal"
                required
                maxLength={19}
                className={fieldStyle}
              />
            </label>
            <label className="grid gap-1">
              Kaynak belge numarası
              <input
                name="source"
                required
                maxLength={120}
                className={fieldStyle}
              />
            </label>
            <label className="grid gap-1">
              Açıklama
              <input
                name="description"
                required
                maxLength={500}
                className={fieldStyle}
              />
            </label>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 p-2 text-white"
            >
              {saving ? "Kaydediliyor…" : "Fişi kesinleştir"}
            </button>
          </fieldset>
          {feedback && <p role="status">{feedback}</p>}
        </form>
      )}
      {reversal && (
        <form onSubmit={reverse} className="space-y-3 rounded-lg border p-4">
          <h3 className="font-semibold">
            Ters kayıt · {reversal.source_reference}
          </h3>
          <p>
            Bugünün tarihiyle ters fiş oluşturulur. Orijinal fiş kayıtlı kalır.
          </p>
          <fieldset disabled={saving} className="space-y-3">
            <label className="grid gap-1">
              Ters kayıt gerekçesi
              <input
                name="reason"
                required
                maxLength={500}
                className={fieldStyle}
              />
            </label>
            <div className="flex gap-2">
              <button
                type="submit"
                className="rounded-lg bg-slate-900 p-2 text-white"
              >
                Ters fişi kesinleştir
              </button>
              <button
                type="button"
                className="rounded-lg border p-2"
                onClick={() => setReversal(null)}
              >
                Vazgeç
              </button>
            </div>
          </fieldset>
          {reversalError && <p role="alert">{reversalError}</p>}
        </form>
      )}
      <div className="space-y-2 overflow-x-auto">
        <h3 className="font-semibold">Son 50 mali fiş</h3>
        {journal.entries.length === 0 ? (
          <p>Bu para biriminde kayıt bulunmuyor.</p>
        ) : (
          <table className="w-full whitespace-nowrap text-left text-sm">
            <thead>
              <tr>
                {[
                  "Tarih",
                  "Belge",
                  "Borç hesabı",
                  "Alacak hesabı",
                  "Tutar",
                  "Açıklama",
                  "Durum",
                ].map((label) => (
                  <th key={label} scope="col" className="p-2">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {journal.entries.map((entry) => (
                <tr key={entry.id} className="border-t [&>td]:p-2">
                  <td>
                    {dateFormat.format(
                      new Date(entry.entry_date + "T00:00:00Z"),
                    )}
                  </td>
                  <td>{entry.source_reference}</td>
                  <td>{entry.debit_account}</td>
                  <td>{entry.credit_account}</td>
                  <td>{formatDecimalCurrency(entry.amount, currency)}</td>
                  <td className="whitespace-normal">{entry.description}</td>
                  <td>
                    {entry.reverses_entry_id ? (
                      "Ters fiş"
                    ) : entry.is_reversed ? (
                      "Terslendi"
                    ) : journal.canPost ? (
                      <button
                        type="button"
                        disabled={saving}
                        className="rounded-lg border px-2 py-1"
                        aria-label={entry.source_reference + " için ters kayıt"}
                        onClick={() => {
                          setReversalError("");
                          setReversal(entry);
                        }}
                      >
                        Ters kayıt
                      </button>
                    ) : (
                      "Kesinleşti"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

export default function FinanceJournal({ companyId }: { companyId: string }) {
  const [currency, setCurrency] = useState("TRY");
  const [view, setView] = useState<"journals" | "balance" | "accounts">(
    "journals",
  );
  return (
    <section className="space-y-5 rounded-xl bg-white p-6 text-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Finans ve Muhasebe</h2>
        {view !== "accounts" && (
          <select
            aria-label="Para birimi"
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
            className="rounded-lg border p-2"
          >
            {["TRY", "USD", "EUR"].map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        )}
      </div>
      <nav aria-label="Finans görünümleri" className="flex gap-2">
        <button
          type="button"
          aria-pressed={view === "journals"}
          onClick={() => setView("journals")}
          className="rounded-lg border p-2 aria-pressed:bg-slate-100"
        >
          Mali fişler
        </button>
        <button
          type="button"
          aria-pressed={view === "balance"}
          onClick={() => setView("balance")}
          className="rounded-lg border p-2 aria-pressed:bg-slate-100"
        >
          Mizan
        </button>
        <button
          type="button"
          aria-pressed={view === "accounts"}
          onClick={() => setView("accounts")}
          className="rounded-lg border p-2 aria-pressed:bg-slate-100"
        >
          Hesap planı
        </button>
      </nav>
      {view === "journals" ? (
        <div key={companyId + ":" + currency} className="space-y-5">
          <JournalEntries companyId={companyId} currency={currency} />
          <FinanceJournalExport companyId={companyId} currency={currency} />
        </div>
      ) : view === "accounts" ? (
        <FinanceAccountPlan key={companyId} companyId={companyId} />
      ) : (
        <FinanceTrialBalance key={companyId + ":" + currency} companyId={companyId} currency={currency} />
      )}
    </section>
  );
}
