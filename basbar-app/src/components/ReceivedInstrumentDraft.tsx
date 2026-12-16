"use client";

import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { formatCents, isValidIsoDate, parseTryCents } from "../lib/tcmb-fx";
import {
  summarizeReceivedInstruments,
  exportReceivedInstrumentsCsv,
  exportReceivedInstrumentFollowupCsv,
  type ReceivedInstrument,
  type ReceivedInstrumentKind,
  type ReceivedInstrumentCurrency,
} from "../lib/received-instruments";
import {
  exportReceivedDraftBackup,
  importReceivedDraftBackup,
} from "../lib/received-instruments-backup";

const today = () => new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Istanbul",
}).format(new Date());
const addDays = (day: string, offset: number) =>
  new Date(Date.parse(day + "T00:00:00Z") + offset * 86_400_000)
    .toISOString().slice(0, 10);

const kinds: Record<ReceivedInstrumentKind, string> = {
  received_cheque: "Alınan çek",
  received_note: "Alınan senet",
};
const buckets = {
  overdue: "Vadesi geçmiş",
  due_0_30: "0–30 gün",
  due_31_60: "31–60 gün",
  due_61_90: "61–90 gün",
  later: "90 günden sonra",
};
const inputClass = "rounded-lg border border-slate-300 px-3 py-2";

function ReceivedInstrumentDraftInner({ companyId }: { companyId: string }) {
  const [items, setItems] = useState<ReceivedInstrument[]>([]);
  const [asOf, setAsOf] = useState(today);
  const [kind, setKind] = useState<ReceivedInstrumentKind>("received_cheque");
  const [currency, setCurrency] = useState<ReceivedInstrumentCurrency>("TRY");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const backupReadId = useRef(0);
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | ReceivedInstrumentKind>("all");
  const [currencyFilter, setCurrencyFilter] = useState<"all" | ReceivedInstrumentCurrency>("all");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<{
    name: string;
    exportedAt: string;
    records: ReceivedInstrument[];
  } | null>(null);

  const calculation = useMemo(() => {
    try {
      return {
        report: summarizeReceivedInstruments(companyId, items, asOf),
        error: "",
      };
    } catch (cause) {
      return {
        report: null,
        error: cause instanceof Error
          ? cause.message : "Alınan çek/senet kayıtları doğrulanamadı.",
      };
    }
  }, [companyId, items, asOf]);
  const report = calculation.report;
  const filteredRows = useMemo(() => (report?.rows ?? []).filter((entry) => {
    if (kindFilter !== "all" && entry.kind !== kindFilter) return false;
    if (currencyFilter !== "all" && entry.currency !== currencyFilter) return false;
    if (overdueOnly && entry.bucket !== "overdue") return false;
    const query = search.trim().toLocaleLowerCase("tr-TR");
    return !query ||
      entry.reference.toLocaleLowerCase("tr-TR").includes(query) ||
      entry.counterparty.toLocaleLowerCase("tr-TR").includes(query);
  }), [report, kindFilter, currencyFilter, overdueOnly, search]);

  function addInstrument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const reference = String(fields.get("reference") ?? "").trim();
    const counterparty = String(fields.get("counterparty") ?? "").trim();
    const issueDate = String(fields.get("issueDate") ?? "");
    const dueDate = String(fields.get("dueDate") ?? "");
    const amount = String(fields.get("amount") ?? "").trim();
    const cents = parseTryCents(amount);
    if (!reference || !counterparty ||
        !isValidIsoDate(issueDate) || !isValidIsoDate(dueDate) ||
        issueDate > today() || dueDate < issueDate ||
        cents === null || cents <= BigInt(0)) {
      setError("Geçerli taraf, referans, tarih ve pozitif tutar girin.");
      return;
    }
    if (items.some((item) => item.kind === kind &&
        item.reference.toLocaleLowerCase("tr-TR") ===
        reference.toLocaleLowerCase("tr-TR"))) {
      setError("Bu türde aynı referanslı belge taslakta zaten var.");
      return;
    }
    const next: ReceivedInstrument = {
      id: crypto.randomUUID(), companyId, kind, reference, counterparty,
      issueDate, dueDate, amount, currency,
    };
    try {
      summarizeReceivedInstruments(companyId, [...items, next], asOf);
      setItems((previous) => [...previous, next]);
      setPendingBackup(null);
      setError("");
      setNotice("Alınan çek/senet taslağa eklendi. Hiçbir sunucuya kaydedilmedi.");
      form.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Kayıt doğrulanamadı.");
    }
  }

  function addExample() {
    if (items.length && !window.confirm(
      "Mevcut " + items.length + " taslak belge temsili verilerle değiştirilecek. " +
      "Gerekirse önce JSON yedeği indirin. Devam edilsin mi?",
    )) return;
    ++backupReadId.current;
    setPendingBackup(null);
    const date = today();
    const issueDate = addDays(date, -4);
    setItems([
      {
        id: "ornek-alinan-cek", companyId,
        kind: "received_cheque", reference: "ORNEK-ALINAN-CEK-001",
        counterparty: "TEMSİLİ MÜŞTERİ",
        issueDate, dueDate: addDays(date, 20),
        amount: "250000.00", currency: "TRY",
      },
      {
        id: "ornek-alinan-senet", companyId,
        kind: "received_note", reference: "ORNEK-ALINAN-SENET-001",
        counterparty: "TEMSİLİ BORÇLU",
        issueDate, dueDate: addDays(date, 50),
        amount: "5000.00", currency: "USD",
      },
    ]);
    setAsOf(date);
    setError("");
    setNotice("Yalnızca temsili çek ve senet kayıtları yüklendi.");
  }

  function downloadCsv() {
    if (!report || !report.rows.length) return;
    try {
      const csv = exportReceivedInstrumentsCsv(report);
      const url = URL.createObjectURL(new Blob([csv], {
        type: "text/csv;charset=utf-8",
      }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "TASLAK-alinan-cek-senet-" + asOf + ".csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "CSV dışa aktarılamadı.");
    }
  }

  function downloadFollowupCsv() {
    if (!report || (!report.overdueCount && !report.dueNext7Count)) return;
    try {
      const csv = exportReceivedInstrumentFollowupCsv(report);
      const url = URL.createObjectURL(new Blob([csv], {
        type: "text/csv;charset=utf-8",
      }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "TASLAK-alinan-cek-senet-vade-takip-" + asOf + ".csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setError("");
      setNotice("Gecikmiş ve 7 gün içinde vadesi gelen belgelerin manuel takip listesi indirildi. Bildirim veya tahsilat gönderilmedi.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Vade takip CSV'si oluşturulamadı.");
    }
  }

  function downloadBackup() {
    try {
      const json = exportReceivedDraftBackup(companyId, items, today());
      const url = URL.createObjectURL(new Blob([json], {
        type: "application/json;charset=utf-8",
      }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "TASLAK-alinan-cek-senet-yedek-" + today() + ".json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setError("");
      setNotice("Şirket kapsamlı taslak JSON yedeği cihazınıza indirildi. Sunucuya kaydedilmedi.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Taslak yedeği oluşturulamadı.");
    }
  }

  async function selectBackup(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    const token = ++backupReadId.current;
    setPendingBackup(null);
    setError("");
    if (!selected) return;
    try {
      if (!selected.name.toLowerCase().endsWith(".json") ||
          selected.size === 0 || selected.size > 250_000) {
        throw new Error("En fazla 250 KB büyüklüğünde bir JSON taslak yedeği seçin.");
      }
      const content = await selected.text();
      if (token !== backupReadId.current) return;
      const loaded = importReceivedDraftBackup(content, companyId);
      // Explicit review/confirmation is required before replacing local rows.
      setPendingBackup({ name: selected.name, ...loaded });
      setNotice("Yedek yalnızca cihazınızda doğrulandı. Mevcut taslak henüz değişmedi.");
    } catch (cause) {
      if (token !== backupReadId.current) return;
      setError(cause instanceof Error ? cause.message : "Taslak yedeği okunamadı.");
    }
  }

  function applyBackup() {
    if (!pendingBackup) return;
    try {
      const validated = importReceivedDraftBackup(
        exportReceivedDraftBackup(companyId, pendingBackup.records, pendingBackup.exportedAt),
        companyId,
      );
      setItems(validated.records);
      setPendingBackup(null);
      setAsOf(today());
      setError("");
      setNotice("Onaylanan yerel yedek geçici taslağa aktarıldı. Gerçek banka veya şirket kayıtları değişmedi.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Yedek uygulanamadı.");
    }
  }

  return (
    <section className="space-y-5 rounded-xl bg-white p-6 text-slate-900">
      <header className="space-y-2">
        <h3 className="text-lg font-semibold">Alınan Çekler ve Senetler · Vade Taslağı</h3>
        <p className="text-sm text-slate-600">
          Alınan çekler ve alınan senetleri, verilmiş proje çeklerinden ayrı
          izlemek için geçici çalışma alanı. <strong>Yalnızca tarayıcı belleğinde
          tutulur; gerçek banka tahsilatı veya muhasebe kaydı değildir.</strong>
          Tahsil edildi işaretlemesi, banka doğrulaması ve kalıcı kayıt henüz yoktur.
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          Rapor tarihi
          <input type="date" className={inputClass} value={asOf} max={today()}
            onChange={(event) => {
              if (isValidIsoDate(event.target.value) &&
                  event.target.value <= today()) setAsOf(event.target.value);
            }} />
        </label>
        <button type="button" onClick={downloadBackup}
          disabled={!items.length}
          className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
          Taslağı JSON olarak yedekle
        </button>
        <label className="grid gap-1 text-sm">
          JSON taslak yedeğini yükle
          <input type="file" accept=".json,application/json"
            onChange={(event) => { void selectBackup(event); }}
            className={inputClass} />
        </label>
        <button type="button" onClick={addExample}
          className="rounded-lg border px-3 py-2 text-sm">
          Temsili alacak portföyü göster
        </button>
        <button type="button" disabled={!items.length}
          onClick={() => {
          if (!window.confirm(
            "Mevcut " + items.length + " taslak belge tarayıcı belleğinden silinecek. " +
            "JSON yedeği almadıysanız geri getirilemez. Devam edilsin mi?",
          )) return;
          ++backupReadId.current;
          setPendingBackup(null);
          setItems([]); setNotice("Alınan çek ve senet taslağı temizlendi.");
          setError("");
        }} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
          Taslağı temizle
        </button>
        <button type="button" onClick={downloadCsv}
          disabled={!report || !report.rows.length}
          className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
          Vade portföyünü CSV indir
        </button>
        <button type="button" onClick={downloadFollowupCsv}
          disabled={!report || (!report.overdueCount && !report.dueNext7Count)}
          className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
          Geciken / 7 günlük takip listesini indir
        </button>
      </div>

      {pendingBackup && (
        <div className="space-y-2 rounded-lg border border-amber-300 p-4 text-sm">
          <p className="font-semibold">Yedek incelenmeyi bekliyor</p>
          <p>{pendingBackup.name} · {pendingBackup.exportedAt} tarihli · {pendingBackup.records.length} belge</p>
          <p>
            Onaylarsanız mevcut {items.length} taslak kayıt silinerek yedekteki
            kayıtlarla değiştirilecek. Bu işlem yalnızca tarayıcı belleğini etkiler.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={applyBackup}
              className="rounded-lg bg-slate-900 px-3 py-2 text-white">
              Mevcut taslağı yedekle değiştir
            </button>
            <button type="button" onClick={() => {
              ++backupReadId.current;
              setPendingBackup(null);
              setNotice("Yedek yükleme iptal edildi; taslak korunuyor.");
            }} className="rounded-lg border px-3 py-2">
              İptal et
            </button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {calculation.error &&
        <p role="alert" className="text-sm text-red-700">{calculation.error}</p>}
      {notice && <p role="status" className="text-sm text-slate-600">{notice}</p>}

      {report && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border p-3">
              <p className="text-xs text-slate-600">Alınan çek/senet adedi</p>
              <p className="text-xl font-semibold">{report.instrumentCount}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-slate-600">Vadesi geçmiş belge adedi</p>
              <p className="text-xl font-semibold">{report.overdueCount}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-slate-600">7 gün içinde vadesi gelen belge</p>
              <p className="text-xl font-semibold">{report.dueNext7Count}</p>
            </div>
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            {(["TRY", "USD", "EUR"] as const).map((unit) => {
              const t = report.totals[unit];
              const values = [
                ["Toplam nominal belge", t.totalCents],
                ["Alınan çek", t.chequeCents],
                ["Alınan senet", t.noteCents],
                ["Vadesi geçmiş", t.overdueCents],
                ["Önümüzdeki 7 gün (0–30 gün içinde)", t.due7Cents],
                ["0–30 gün", t.due30Cents],
                ["31–60 gün", t.due31to60Cents],
                ["61–90 gün", t.due61to90Cents],
                ["90+ gün", t.laterCents],
              ] as const;
              return (
                <div key={unit} className="rounded-lg border p-4">
                  <h4 className="font-semibold">{unit}</h4>
                  {values.map(([label, amount]) => (
                    <div key={label}
                      className="flex flex-wrap justify-between gap-2 border-b py-1 text-sm">
                      <span className="text-slate-600">{label}</span>
                      <strong>{formatCents(amount, unit)}</strong>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </>
      )}

      <form onSubmit={addInstrument} className="space-y-3 rounded-lg border p-4">
        <h4 className="font-semibold">Alınan çek veya senet ekle</h4>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="grid gap-1 text-sm">
            Belge türü
            <select className={inputClass} value={kind}
              onChange={(e) => setKind(e.target.value as ReceivedInstrumentKind)}>
              <option value="received_cheque">Alınan çek</option>
              <option value="received_note">Alınan senet</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Para birimi
            <select className={inputClass} value={currency}
              onChange={(e) => setCurrency(e.target.value as ReceivedInstrumentCurrency)}>
              <option value="TRY">TRY</option>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Belge referansı
            <input className={inputClass} name="reference" required maxLength={100}
              placeholder="ALINAN-CEK-001" />
          </label>
          <label className="grid gap-1 text-sm">
            Borçlu / düzenleyen
            <input className={inputClass} name="counterparty" required maxLength={160}
              placeholder="Firma veya kişi" />
          </label>
          <label className="grid gap-1 text-sm">
            Düzenleme tarihi
            <input className={inputClass} name="issueDate" type="date"
              max={today()} defaultValue={today()} required />
          </label>
          <label className="grid gap-1 text-sm">
            Vade tarihi
            <input className={inputClass} name="dueDate" type="date" required />
          </label>
          <label className="grid gap-1 text-sm">
            Nominal tutar
            <input className={inputClass} name="amount" inputMode="decimal"
              placeholder="125.000,00" required />
          </label>
        </div>
        <button type="submit"
          className="rounded-lg bg-slate-900 px-4 py-2 text-white">
          Belgeyi taslağa ekle
        </button>
      </form>

      <div className="space-y-3 overflow-x-auto">
        <h4 className="font-semibold">Alınan çek ve senet listesi</h4>
        <div className="flex flex-wrap gap-3 items-end">
          <label className="grid gap-1 text-sm">
            Referans veya düzenleyen ara
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)}
              className={inputClass} placeholder="Belge veya kişi/firma" />
          </label>
          <label className="grid gap-1 text-sm">
            Belge türü filtresi
            <select value={kindFilter} onChange={(e) =>
              setKindFilter(e.target.value as "all" | ReceivedInstrumentKind)}
              className={inputClass}>
              <option value="all">Tüm belgeler</option>
              <option value="received_cheque">Alınan çekler</option>
              <option value="received_note">Alınan senetler</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Para birimi filtresi
            <select value={currencyFilter} onChange={(e) =>
              setCurrencyFilter(e.target.value as "all" | ReceivedInstrumentCurrency)}
              className={inputClass}>
              <option value="all">Tüm para birimleri</option>
              <option value="TRY">TRY</option>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={overdueOnly}
              onChange={(e) => setOverdueOnly(e.target.checked)} />
            Sadece vadesi geçenler
          </label>
        </div>
        <p className="text-xs text-slate-600">
          Filtrelenen {filteredRows.length} / {report?.instrumentCount ?? 0} belge.
          Üstteki para birimi ve vade toplamları tüm şirket taslağına aittir.
        </p>
        <table className="w-full min-w-[45rem] text-left text-sm">
          <thead>
            <tr>
              {["Tür", "Referans", "Borçlu / Düzenleyen", "Vade", "Tutar", "Durum", "İşlem"]
                .map((label) => <th scope="col" key={label} className="p-2">{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((entry) => (
              <tr key={entry.id} className="border-t">
                <td className="p-2">{kinds[entry.kind]}</td>
                <td className="p-2">{entry.reference}</td>
                <td className="p-2">{entry.counterparty}</td>
                <td className="p-2">{entry.dueDate}</td>
                <td className="p-2">{formatCents(entry.amountCents, entry.currency)}</td>
                <td className="p-2">{buckets[entry.bucket]}</td>
                <td className="p-2">
                  <button type="button" className="rounded border px-2 py-1"
                    onClick={() => {
                      if (!window.confirm(
                        entry.reference + " (" + kinds[entry.kind] +
                        ") taslaktan kaldırılacak. İşlem geri alınamaz. Devam edilsin mi?",
                      )) return;
                      ++backupReadId.current;
                      setPendingBackup(null);
                      setItems((previous) =>
                        previous.filter((item) => item.id !== entry.id));
                      setNotice("Belge yalnızca geçici taslaktan kaldırıldı.");
                    }}>Taslak kaydını kaldır</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filteredRows.length === 0 && (
          <p className="text-sm text-slate-600">
            Bu rapor tarihinde filtreye uyan alınan çek veya senet yok.
          </p>
        )}
      </div>
      <p className="text-xs text-slate-600">
        Bu portföy alacak tahmini niteliğindedir; nakit ve muhasebe bakiyesi,
        banka teyidi veya icra kabiliyeti değerlendirmesi değildir. Verilen
        çek borçlarını düşürmek için mahsup edilmez. Tarayıcı kapanınca silinir;
        isterseniz geçici taslağın şirket kapsamlı JSON yedeğini bilgisayarınıza indirebilirsiniz.
        JSON yedeği belge referansları ve düzenleyenlerin isimlerini içerir; hassas
        şirket bilgisi olarak güvenli saklayın, herkese açık bağlantıda paylaşmayın.
      </p>
    </section>
  );
}

/** Do not carry temporary receivables from one company to the next. */
export default function ReceivedInstrumentDraft({ companyId }: { companyId: string }) {
  return <ReceivedInstrumentDraftInner key={companyId} companyId={companyId} />;
}
