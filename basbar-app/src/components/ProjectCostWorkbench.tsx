"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  summarizeProjectCosts,
  type ProjectCostDocument,
  type ProjectCostPayment,
} from "../lib/project-costs";
import { formatCents, isValidIsoDate, parseTryCents } from "../lib/tcmb-fx";
import {
  buildProjectChequeSchedule,
  exportProjectChequeScheduleCsv,
} from "../lib/project-cheque-schedule";

import ProjectHistoricalFxReport from "./ProjectHistoricalFxReport";
import BankStatementPreview from "./BankStatementPreview";

const money = (amount: bigint) => formatCents(amount, "TRY");
const inputClass = "rounded-lg border border-slate-300 px-3 py-2";
const buttonClass = "rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50";
const localToday = () => new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Istanbul",
}).format(new Date());
const kinds = {
  invoice: "Alış faturası",
  approved_work: "Onaylı hakediş",
  cash_expense: "Belgelendirilmiş nakit gider",
} as const;
const paymentKinds = {
  bank: "Banka",
  cash: "Kasa",
  cheque: "Verilen çek",
} as const;

export default function ProjectCostWorkbench({ companyId }: { companyId: string }) {
  const [documents, setDocuments] = useState<ProjectCostDocument[]>([]);
  const [payments, setPayments] = useState<ProjectCostPayment[]>([]);
  const [asOf, setAsOf] = useState(localToday);
  const [costKind, setCostKind] = useState<ProjectCostDocument["kind"]>("invoice");
  const [paymentKind, setPaymentKind] = useState<ProjectCostPayment["kind"]>("bank");
  const [documentId, setDocumentId] = useState("advance");
  const [dueDate, setDueDate] = useState("");
  const [clearedDate, setClearedDate] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const summary = useMemo(
    () => summarizeProjectCosts(documents, payments, asOf),
    [documents, payments, asOf],
  );

  function addCost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const amount = String(fields.get("amount") ?? "").trim();
    const date = String(fields.get("date") ?? "");
    const reference = String(fields.get("reference") ?? "").trim();
    const description = String(fields.get("description") ?? "").trim();
    const validAmount = parseTryCents(amount);
    if (validAmount === null || validAmount <= BigInt(0) || !isValidIsoDate(date) ||
        !reference || !description || date > localToday()) {
      setError("Geçerli tarih, belge numarası, açıklama ve pozitif tutar girin.");
      return;
    }
    if (documents.some((doc) => doc.reference === reference)) {
      setError("Aynı belge numarası ikinci kez eklenemez.");
      return;
    }
    const id = crypto.randomUUID();
    setDocuments((items) => [...items, {
      id, date, reference, description, kind: costKind, amount,
    }]);
    if (costKind === "cash_expense") {
      setPayments((items) => [...items, {
        id: crypto.randomUUID(),
        documentId: id,
        date,
        kind: "cash",
        amount,
        reference: "KASA-" + reference,
      }]);
    }
    setError("");
    setNote("Maliyet taslağa eklendi. Gerçek veritabanına kaydedilmedi.");
    form.reset();
  }

  function addPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const amount = String(fields.get("amount") ?? "").trim();
    const date = String(fields.get("date") ?? "");
    const reference = String(fields.get("reference") ?? "").trim();
    const validAmount = parseTryCents(amount);
    if (validAmount === null || validAmount <= BigInt(0) || !isValidIsoDate(date) ||
        date > localToday() || !reference) {
      setError("Geçerli ödeme tarihi, referansı ve pozitif tutar girin.");
      return;
    }
    if (paymentKind === "cheque" &&
        (!isValidIsoDate(dueDate) || dueDate < date ||
         (clearedDate && (!isValidIsoDate(clearedDate) ||
           clearedDate < date || clearedDate > localToday())))) {
      setError("Çek vadesini ve varsa bankada ödeme tarihini kontrol edin.");
      return;
    }
    if (payments.some((payment) => payment.reference === reference)) {
      setError("Bu ödeme/çek referansı zaten mevcut.");
      return;
    }
    setPayments((items) => [...items, {
      id: crypto.randomUUID(),
      documentId: documentId === "advance" ? null : documentId,
      date,
      amount,
      kind: paymentKind,
      reference,
      ...(paymentKind === "cheque" ? {
        dueDate,
        clearedDate: clearedDate || null,
      } : {}),
    }]);
    setError("");
    setNote("Ödeme/çek taslağa eklendi. Gerçek veritabanına kaydedilmedi.");
    form.reset();
    setDueDate("");
    setClearedDate("");
  }

  function loadExample() {
    const invoiceId = "example-invoice";
    setDocuments([{
      id: invoiceId,
      date: "2026-12-01",
      reference: "ORNEK-F-001",
      kind: "invoice",
      amount: "1000000.00",
      description: "Örnek taşeron maliyeti",
    }]);
    setPayments([
      {
        id: "example-bank",
        documentId: invoiceId,
        kind: "bank",
        amount: "400000.00",
        date: "2026-12-02",
        reference: "ORNEK-HVL-001",
      },
      {
        id: "example-cheque",
        documentId: invoiceId,
        kind: "cheque",
        amount: "600000.00",
        date: "2026-12-03",
        dueDate: "2027-02-15",
        clearedDate: null,
        reference: "ORNEK-CEK-001",
      },
    ]);
    setAsOf(localToday());
    setNote("Temsili fatura + havale + ödenmemiş çek örneği yüklendi.");
    setError("");
  }

  function downloadChequeSchedule() {
    try {
      const schedule = buildProjectChequeSchedule(payments, asOf);
      if (!schedule.rows.length) {
        setError("Bu rapor tarihinde dışa aktarılacak açık çek bulunmuyor.");
        return;
      }
      const csv = exportProjectChequeScheduleCsv(schedule);
      const url = URL.createObjectURL(new Blob([csv], {
        type: "text/csv;charset=utf-8",
      }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "TASLAK-proje-cek-vade-" + asOf + ".csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setError("");
      setNote("Çek vade takvimi yalnızca bu tarayıcıdaki taslaktan CSV olarak oluşturuldu.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "CSV raporu oluşturulamadı.");
    }
  }

  const cards = [
    ["Kesinleşmiş maliyet", summary.committedCents,
      "Fatura + kabul edilmiş iş + belgeli gider"],
    ["Fiilen çıkan para", summary.disbursedCents,
      "Banka, kasa ve yalnızca ödenmiş çekler; avanslar dahil"],
    ["Ödenmemiş kesin borç", summary.outstandingCents,
      "Tahakkuk eden tutar eksi ödenen/mahsup edilen"],
    ["Verilen, ödenmemiş çek", summary.unpaidChequeCents,
      "Nakit çıkışı değildir; ödeme yükümlülüğüdür"],
    ["Çek dışındaki açık borç", summary.uncoveredCents,
      "Henüz ödenmeyen ve çekle karşılanmayan bakiye"],
    ["Maliyet dışı avans ödemesi", summary.advanceCents,
      "Para çıkmıştır; teslim/hakediş olmadan maliyet değildir"],
  ] as const;

  return (
    <section className="space-y-5 rounded-xl bg-white p-6 text-slate-900">
      <header className="space-y-2">
        <h2 className="text-xl font-semibold">Proje ve İnşaat · Maliyet kontrolü</h2>
        <p className="text-sm text-slate-600">
          Bu ilk ekran bir <strong>hesaplama taslağıdır</strong>. İşlemler yalnız
          bu sayfa açıkken tutulur; henüz şirket kayıtlarına veya Supabase&apos;e
          yazılmaz. Ama maliyet, fiilî nakit çıkışı ve çek yükümlülüklerini
          ayrı hesaplar.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            Rapor tarihi
            <input type="date" className={inputClass}
              min="2020-01-01" max={localToday()}
              value={asOf}
              onChange={(event) => {
                if (isValidIsoDate(event.target.value)) setAsOf(event.target.value);
              }} />
          </label>
          <button type="button" onClick={loadExample}
            className="rounded-lg border border-slate-400 px-3 py-2 text-sm">
            Örnek senaryoyu yükle
          </button>
          <button type="button"
            onClick={() => {
              setDocuments([]);
              setPayments([]);
              setNote("Taslak temizlendi.");
              setError("");
            }}
            className="rounded-lg border border-slate-400 px-3 py-2 text-sm">
            Taslağı temizle
          </button>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map(([label, value, explanation]) => (
          <div key={label} className="rounded-lg border p-4">
            <p className="text-sm text-slate-600">{label}</p>
            <p className="mt-2 text-xl font-bold">{money(value)}</p>
            <p className="mt-2 text-xs text-slate-500">{explanation}</p>
          </div>
        ))}
      </div>

      <div className="rounded-lg border p-3 text-sm">
        <p>Önümüzdeki 90 gün vadeli çek: <strong>{money(summary.chequeDueNext90Cents)}</strong></p>
        <p>Vadesi geçmiş, ödenmemiş çek: <strong>{money(summary.chequeOverdueCents)}</strong></p>
        {summary.overpaidCents > BigInt(0) && (
          <p className="text-amber-900">Maliyet üstü ödeme: {money(summary.overpaidCents)}</p>
        )}
        {summary.unmatchedCents > BigInt(0) && (
          <p className="text-amber-900">Belgesi eşleşmeyen ödeme: {money(summary.unmatchedCents)}</p>
        )}
      </div>

      <div className="rounded-lg border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Verilen çekler · Beklenen nakit çıkış takvimi</h3>
          <button type="button"
            disabled={summary.unpaidChequeCents <= BigInt(0)}
            onClick={downloadChequeSchedule}
            className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
            Açık çek vade takvimini CSV indir
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-600">
          Bunlar hâlâ açık çek yükümlülükleridir; gerçek banka çıkışı,
          kesin ödeme veya ek proje maliyeti değildir.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {([
            ["Vadesi geçmiş", summary.chequeOverdueCents],
            ["Bugün – 7 gün", summary.chequeDue0to7Cents],
            ["8 – 30 gün", summary.chequeDue8to30Cents],
            ["31 – 60 gün", summary.chequeDue31to60Cents],
            ["61 – 90 gün", summary.chequeDue61to90Cents],
            ["90 günden sonra", summary.chequeDueAfter90Cents],
          ] as const).map(([label, amount]) => (
            <div key={label} className="rounded-lg border p-3">
              <p className="text-xs text-slate-600">{label}</p>
              <p className="mt-1 font-semibold">{money(amount)}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-600">
          Vade dilimleri yalnız verilen ve rapor tarihinde henüz kapanmamış
          çekleri içerir. Aynı çek birden fazla dilime eklenmez.
        </p>
      </div>

      {error && <p role="alert" className="text-red-700">{error}</p>}
      {note && <p role="status" className="text-sm text-slate-600">{note}</p>}
      {summary.warnings.length > 0 && (
        <ul className="rounded-lg border border-amber-300 p-3 text-sm text-amber-950">
          {summary.warnings.map((warning, index) => (
            <li key={index}>{warning}</li>
          ))}
        </ul>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <form onSubmit={addCost} className="space-y-3 rounded-lg border p-4">
          <h3 className="font-semibold">1. Maliyet / belge ekle</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              Belge türü
              <select className={inputClass}
                value={costKind}
                onChange={(event) => setCostKind(event.target.value as ProjectCostDocument["kind"])}>
                {Object.entries(kinds).map(([code, name]) => (
                  <option value={code} key={code}>{name}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Belge tarihi
              <input name="date" type="date" required defaultValue={localToday()} max={localToday()} className={inputClass} />
            </label>
            <label className="grid gap-1 text-sm">
              Belge numarası
              <input name="reference" required maxLength={80} className={inputClass} placeholder="F-2026-001" />
            </label>
            <label className="grid gap-1 text-sm">
              Tutar (TL)
              <input name="amount" inputMode="decimal" required className={inputClass} placeholder="250.000,00" />
            </label>
            <label className="grid gap-1 text-sm sm:col-span-2">
              Açıklama
              <input name="description" required maxLength={250} className={inputClass} placeholder="Taşeron işçilik, beton, malzeme..." />
            </label>
          </div>
          {costKind === "cash_expense" && (
            <p className="text-xs text-slate-600">
              Belgeli nakit gideri eklediğinizde aynı tutarda kasa ödemesi
              otomatik ilişkilendirilir; ikinci maliyet oluşturulmaz.
            </p>
          )}
          <button className={buttonClass} type="submit">Maliyet ekle</button>
        </form>

        <form onSubmit={addPayment} className="space-y-3 rounded-lg border p-4">
          <h3 className="font-semibold">2. Ödeme veya çek ekle</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm sm:col-span-2">
              Bağlı maliyet
              <select value={documentId} onChange={(e) => setDocumentId(e.target.value)}
                className={inputClass}>
                <option value="advance">Belgeye bağlı değil (tedarikçi avansı)</option>
                {documents.map((doc) => (
                  <option value={doc.id} key={doc.id}>{doc.reference} · {doc.description}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Ödeme türü
              <select value={paymentKind} className={inputClass}
                onChange={(event) => {
                  setPaymentKind(event.target.value as ProjectCostPayment["kind"]);
                  setClearedDate("");
                }}>
                {Object.entries(paymentKinds).map(([kind, name]) => (
                  <option value={kind} key={kind}>{name}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Ödeme/çek tarihi
              <input name="date" type="date" required defaultValue={localToday()}
                max={localToday()} className={inputClass} />
            </label>
            <label className="grid gap-1 text-sm">
              Ödeme/çek referansı
              <input name="reference" required maxLength={80}
                placeholder="HVL-001 / ÇEK-001" className={inputClass} />
            </label>
            <label className="grid gap-1 text-sm">
              Tutar (TL)
              <input name="amount" inputMode="decimal" required className={inputClass}
                placeholder="100.000,00" />
            </label>
            {paymentKind === "cheque" && (
              <>
                <label className="grid gap-1 text-sm">
                  Çek vadesi
                  <input type="date" required value={dueDate} className={inputClass}
                    onChange={(e) => setDueDate(e.target.value)} />
                </label>
                <label className="grid gap-1 text-sm">
                  Bankadan ödendiği tarih (boşsa ödenmedi)
                  <input type="date" value={clearedDate} className={inputClass}
                    max={localToday()}
                    onChange={(e) => setClearedDate(e.target.value)} />
                </label>
              </>
            )}
          </div>
          <button type="submit" className={buttonClass}>Ödeme / çek ekle</button>
        </form>
      </div>

      <div className="overflow-x-auto space-y-2">
        <h3 className="font-semibold">Maliyet ve borç dökümü</h3>
        <table className="w-full min-w-[42rem] text-left text-sm">
          <thead><tr>
            {["Belge", "Tür", "Kesinleşmiş maliyet", "Ödenen", "Ödenmemiş", "Çek dışı açık", "İşlem"].map((label) => (
              <th key={label} scope="col" className="p-2">{label}</th>
            ))}
          </tr></thead>
          <tbody>
            {summary.documents.map((doc) => (
              <tr className="border-t" key={doc.id}>
                <th scope="row" className="p-2 font-normal">{doc.reference}</th>
                <td className="p-2">{kinds[doc.kind]}</td>
                <td className="p-2">{money(doc.amountCents)}</td>
                <td className="p-2">{money(doc.paidCents)}</td>
                <td className="p-2">{money(doc.unpaidCents)}</td>
                <td className="p-2">{money(doc.unchequedCents)}</td>
                <td className="p-2"><button type="button"
                  className="rounded border px-2 py-1"
                  onClick={() => {
                    setDocuments((items) => items.filter((item) => item.id !== doc.id));
                    setPayments((items) => items.filter((item) => item.documentId !== doc.id));
                  }}>Kaldır</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!summary.documents.length && <p className="text-sm text-slate-600">Henüz maliyet taslağı bulunmuyor.</p>}
      </div>

      <div className="overflow-x-auto space-y-2">
        <h3 className="font-semibold">Ödeme / çek hareketleri</h3>
        <table className="w-full min-w-[38rem] text-left text-sm">
          <thead><tr>
            {["Referans", "Tür", "Tarih", "Vade", "Gerçek ödeme tarihi", "Tutar", "İşlem"].map((label) => (
              <th key={label} scope="col" className="p-2">{label}</th>
            ))}
          </tr></thead>
          <tbody>
            {payments.map((payment) => (
              <tr className="border-t" key={payment.id}>
                <th scope="row" className="p-2 font-normal">{payment.reference}</th>
                <td className="p-2">{paymentKinds[payment.kind]}</td>
                <td className="p-2">{payment.date}</td>
                <td className="p-2">{payment.dueDate ?? "—"}</td>
                <td className="p-2">
                  {payment.kind === "cheque" ? (
                    <input type="date" aria-label={payment.reference + " çek ödeme tarihi"}
                      className="rounded border p-1" value={payment.clearedDate ?? ""}
                      min={payment.date} max={localToday()}
                      onChange={(event) => {
                        const next = event.target.value;
                        if (!next || (isValidIsoDate(next) && next >= payment.date && next <= localToday())) {
                          setPayments((items) => items.map((row) =>
                            row.id === payment.id ? { ...row, clearedDate: next || null } : row));
                        }
                      }} />
                  ) : payment.date}
                </td>
                <td className="p-2">{money(parseTryCents(payment.amount) ?? BigInt(0))}</td>
                <td className="p-2"><button type="button"
                  className="rounded border px-2 py-1"
                  onClick={() => setPayments((items) => items.filter((item) => item.id !== payment.id))}>
                  Kaldır
                </button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!payments.length && <p className="text-sm text-slate-600">Henüz ödeme taslağı bulunmuyor.</p>}
      </div>
      <ProjectHistoricalFxReport
        documents={documents}
        payments={payments}
        asOf={asOf}
      />
      <BankStatementPreview
        companyId={companyId}
        asOf={asOf}
        payments={payments.map((payment) => ({
          id: payment.id,
          companyId,
          kind: payment.kind,
          reference: payment.reference,
          issueDate: payment.date,
          dueDate: payment.dueDate,
          clearedDate: payment.clearedDate,
          currency: "TRY" as const,
          amount: payment.amount,
          bankAccountId: null,
        }))}
      />
      <p className="text-xs text-slate-600">
        KDV, iade, çek iptali, çoklu fatura mahsubu, gerçek proje seçimi ve
        kalıcı kayıt henüz eklenmedi. Bu rapor mali müşavir defteri değildir;
        gerçek iş kayıtları için belge doğrulaması ve yetki kontrolü gerekir.
      </p>
    </section>
  );
}
