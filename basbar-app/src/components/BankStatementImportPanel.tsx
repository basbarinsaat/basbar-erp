"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { createClient } from "../lib/supabase/client";
import { parseStatementCsv, type MoneyCurrency, type StatementRow } from "../lib/bank-reconciliation";
import { formatCents, parseTryCents } from "../lib/tcmb-fx";
import {
  validateBankStatementImportRows,
  validateBankStatementImportAck,
  bankImportRequiresReconciliation,
} from "../lib/bank-statement-import-validation";

type Account = {
  code: string;
  name: string;
  kind: "bank" | "cash";
  is_active: boolean;
};

type CashReport = { accounts: Account[] };

type ImportedFile = {
  companyId: string;
  bankAccountCode: string;
  currency: string;
  name: string;
  sha256: string;
  rows: StatementRow[];
};

type Batch = {
  id: string;
  source_name: string;
  bank_account_code: string;
  currency: string;
  imported_at: string;
  source_status: string;
};

const button =
  "rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:cursor-not-allowed disabled:opacity-50";
const select =
  "rounded-lg border border-slate-300 px-3 py-2 text-sm";

function amountAsSql(text: string): string {
  const amount = parseTryCents(text);
  if (amount === null || amount === BigInt(0)) {
    throw new Error("Tutar geçersiz.");
  }
  const absolute = amount < BigInt(0) ? -amount : amount;
  return (amount < BigInt(0) ? "-" : "") +
    (absolute / BigInt(100)).toString() + "." +
    (absolute % BigInt(100)).toString().padStart(2, "0");
}

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Explicitly staged, company-scoped Supabase import.
 * No bank login, no bank authenticity verification and no general-ledger posts.
 */
function BankStatementImportPanelInner({
  companyId,
  currency,
}: {
  companyId: string;
  currency: string;
}) {
  const [db] = useState(() => createClient());
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccount, setSelectedAccount] = useState("");
  const [canImport, setCanImport] = useState(false);
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadedScope, setLoadedScope] = useState("");
  const requestedScope = companyId + "|" + currency;
  const [file, setFile] = useState<ImportedFile | null>(null);
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [imports, setImports] = useState<Batch[]>([]);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const selectionId = useRef(0);
  const writeLock = useRef(false);
  const uncertainWrite = useRef(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [reviewChecked, setReviewChecked] = useState(false);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const [cash, access, previous] = await Promise.all([
          db.rpc("get_finance_cash_accounts", {
            p_company_id: companyId,
            p_currency: currency,
          }),
          db.rpc("can_access_bank_statement", {
            p_company_id: companyId,
            p_write: true,
          }),
          db.from("finance_bank_statement_imports")
            .select("id,source_name,bank_account_code,currency,imported_at,source_status")
            .eq("company_id", companyId).eq("currency", currency)
            .order("imported_at", { ascending: false }).limit(15),
        ]);

        if (!active) return;
        // Reset staged bank data only after async permission loading.
        // The loadedScope guard hides previous-company content meanwhile.
        setFile(null);
        setApproved(false);
        setSelectedAccount("");
        setError("");
        setInfo("");
        setLoadedScope(companyId + "|" + currency);
        const usable = cash.error ? [] : ((cash.data as CashReport)?.accounts ?? [])
          .filter((item) => item.kind === "bank" && item.is_active);
        const migrationExists = !previous.error;
        setAvailable(migrationExists);
        setCanImport(migrationExists && !access.error && access.data === true);
        setAccounts(usable);
        setImports(migrationExists ? (previous.data ?? []) as Batch[] : []);
      } catch {
        if (active) {
          setFile(null);
          setApproved(false);
          setCanImport(false);
          setAvailable(false);
          setAccounts([]);
          setImports([]);
          setLoadedScope(companyId + "|" + currency);
          setError("Banka ekstre modülü yüklenemedi.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [companyId, currency, db]);

  // Keep previous selections invisible across tenant/account switches,
  // including when an asynchronous file read finishes after a switch.
  const currentFile = file &&
    file.companyId === companyId &&
    file.currency === currency &&
    file.bankAccountCode === selectedAccount ? file : null;
  const rows = useMemo(() => currentFile?.rows ?? [], [currentFile]);
  const outCount = rows.filter((row) =>
    (parseTryCents(row.signedAmount) ?? BigInt(0)) < BigInt(0)).length;

  async function selectFile(event: ChangeEvent<HTMLInputElement>) {
    if (uncertainWrite.current) {
      event.currentTarget.value = "";
      setError("Önceki aktarımın sonucu belirsiz. Arşivde dosyayı kontrol etmeden yeni dosya seçmeyin.");
      return;
    }
    const selected = event.currentTarget.files?.[0];
    const currentSelection = ++selectionId.current;
    event.currentTarget.value = "";
    setApproved(false);
    setFile(null);
    setInfo("");
    setError("");
    if (!selected) return;

    try {
      if (selected.size > 1_000_000 || selected.size === 0) {
        throw new Error("Ekstre dosyası 1 MB sınırında ve boş olmayan bir CSV olmalıdır.");
      }
      if (!selected.name.toLowerCase().endsWith(".csv") ||
        selected.name.length > 180) {
        throw new Error("Uzantısı .csv olan, en fazla 180 karakterli bir dosya seçin.");
      }
      const bytes = await selected.arrayBuffer();
      if (currentSelection !== selectionId.current) return;
      const encoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const parsed = parseStatementCsv(encoded, companyId);
      if (!parsed.length) {
        throw new Error("Ekstre dosyasında aktarılacak banka hareketi bulunamadı.");
      }

      validateBankStatementImportRows(
        parsed, companyId, selectedAccount, currency,
        new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" })
          .format(new Date()),
      );
      const sha256 = hex(await crypto.subtle.digest("SHA-256", bytes));
      if (currentSelection !== selectionId.current) return;
      setFile({
        companyId,
        bankAccountCode: selectedAccount,
        currency,
        name: selected.name,
        sha256,
        rows: parsed,
      });
      setInfo(
        parsed.length + " hareket kontrol edildi. Henüz hiçbir veri sunucuya gönderilmedi.",
      );
    } catch (e) {
      if (currentSelection !== selectionId.current) return;
      setError(e instanceof Error ? e.message : "CSV dosyası okunamadı.");
    }
  }

  async function save() {
    if (writeLock.current || busy) return;
    if (uncertainWrite.current || needsReview) {
      setError("Önceki aktarım belirsiz. Aynı dosyayı tekrar göndermeden önce arşiv kontrolünü tamamlayın.");
      setApproved(false);
      return;
    }
    if (loadedScope !== requestedScope || !canImport || !file || !approved || !selectedAccount ||
        file.companyId !== companyId ||
        file.bankAccountCode !== selectedAccount ||
        file.currency !== currency ||
        file.rows.some((row) =>
          row.companyId !== companyId ||
          row.bankAccountId !== selectedAccount ||
          row.currency !== currency)) {
      setError("Dosya seçili şirket, banka hesabı ve para birimiyle uyuşmuyor. Ekstreyi yeniden seçin.");
      setApproved(false);
      return;
    }
    // Validate and serialize before the network request: local failures
    // cannot be mistaken for ambiguous server-side financial writes.
    let requestRows: Array<{
      transaction_id: string; date: string; signed_amount: string; description: string;
    }>;
    try {
      validateBankStatementImportRows(
        file.rows, companyId, selectedAccount, currency,
        new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" })
          .format(new Date()),
      );
      requestRows = file.rows.map((row) => ({
        transaction_id: row.id,
        date: row.date,
        signed_amount: amountAsSql(row.signedAmount),
        description: row.description,
      }));
    } catch {
      setError("CSV satırları tekrar doğrulanamadı. Dosyayı yeniden seçin.");
      setApproved(false);
      return;
    }

    writeLock.current = true;
    setBusy(true);
    setError("");
    setInfo("");
    let acknowledged = false;
    try {
      const response = await db.rpc("import_finance_bank_statement", {
        p_company_id: companyId,
        p_bank_account_code: selectedAccount,
        p_currency: currency,
        p_source_name: file.name,
        p_source_sha256: file.sha256,
        p_rows: requestRows,
      });

      if (response.error || !response.data) {
        if (bankImportRequiresReconciliation(response.error, Boolean(response.data))) {
          uncertainWrite.current = true;
          setNeedsReview(true);
          setReviewChecked(false);
          setApproved(false);
          setError("Ekstre aktarımının sunucuda tamamlanıp tamamlanmadığı bilinmiyor. " +
            "Aynı dosyayı yeniden göndermeyin; önce arşiv kaydını kontrol edin.");
        } else {
          setApproved(false);
          setError(response.error?.code === "42501"
            ? "Bu şirkete banka ekstresi kaydetme yetkiniz yok."
            : "Ekstre doğrulaması reddedildi: dosya içeriği veya işlem kimliği uyuşmuyor.");
        }
        return;
      }

      const data = validateBankStatementImportAck(
        response.data, file.rows.length,
      );
      acknowledged = true;
      setInfo(data.already_imported
        ? "Bu dosya önceden aktarılmış. Yeni banka veya finans kaydı oluşmadı."
        : "Aktarım tamamlandı: " + data.inserted + " yeni banka hareketi, " +
          data.reused + " mevcut hareket. Tamamı doğrulanmamış ekstre kaydıdır.");
      setFile(null);
      setApproved(false);
      const previous = await db.from("finance_bank_statement_imports")
        .select("id,source_name,bank_account_code,currency,imported_at,source_status")
        .eq("company_id", companyId).eq("currency", currency)
        .order("imported_at", { ascending: false }).limit(15);
      if (!previous.error) setImports((previous.data ?? []) as Batch[]);
    } catch {
      if (acknowledged) {
        setError("Aktarım onaylandı ancak son arşiv listesi yüklenemedi. Sayfayı yenileyebilirsiniz.");
      } else {
        uncertainWrite.current = true;
        setNeedsReview(true);
        setReviewChecked(false);
        setApproved(false);
        setError("Ekstre aktarım yanıtı veya sunucu teyidi belirsiz. " +
          "Arşivde kontrol etmeden aynı dosyayı yeniden göndermeyin.");
      }
    } finally {
      writeLock.current = false;
      setBusy(false);
    }
  }

  async function checkUncertainImport() {
    if (!needsReview || !uncertainWrite.current || !file ||
        reviewing || writeLock.current) return;
    setReviewing(true);
    setReviewChecked(false);
    setError("");
    try {
      // A company, account, currency and file-hash scoped read. Missing results
      // are NOT treated as evidence that an in-flight import cannot commit.
      const result = await db.from("finance_bank_statement_imports")
        .select("id,source_name,source_status")
        .eq("company_id", file.companyId)
        .eq("bank_account_code", file.bankAccountCode)
        .eq("currency", file.currency)
        .eq("source_sha256", file.sha256)
        .maybeSingle();
      if (result.error) throw new Error("Banka arşivi okunamadı.");
      if (result.data) {
        uncertainWrite.current = false;
        setNeedsReview(false);
        setFile(null);
        setApproved(false);
        setInfo("Dosyanın aynı şirkette ve banka hesabında arşiv kaydı bulundu. " +
          "Yeniden gönderim yapılmadı; banka teyidi hâlâ yok.");
      } else {
        setReviewChecked(true);
        setError("Bu dosya özetine ait arşiv kaydı bulunamadı. " +
          "Gecikmiş bir isteğin tamamlanmış olabileceğini göz önüne alın. " +
          "Banka arşivindeki hareketleri ayrıca kontrol etmeden yeniden göndermeyin.");
      }
    } catch {
      setError("Arşiv sorgusu doğrulanamadı. Belirsiz aktarım kilidi devam ediyor.");
    } finally {
      setReviewing(false);
    }
  }

  if (loading || loadedScope !== requestedScope) {
    return <p className="text-sm">Ekstre aktarım yetkileri kontrol ediliyor…</p>;
  }
  if (!available) {
    return (
      <div className="rounded-lg border p-4 text-sm text-slate-600">
        Güvenli ekstre arşivi henüz bu ortamda etkinleştirilmedi.
        Önce izole testten geçen veritabanı geçişi kontrollü olarak kurulmalıdır.
        CSV dosyası seçimi ve kalıcı kayıt şu anda devre dışı.
      </div>
    );
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="text-lg font-semibold">Banka ekstresi – Kontrollü içe aktarma</h3>
      <p className="text-sm text-slate-600">
        Kaynak dosyayı sunucuya yüklemeden, yalnızca onayladığınız hareketleri
        şirkete ve banka hesabına bağlı özel kayıtlara aktarır.
        <strong> Bankadan doğrulanmış sayılmaz; çek kapatmaz, yeni muhasebe
        fişi veya proje gideri oluşturmaz.</strong>
      </p>
      {!canImport ? (
        <p className="text-sm text-slate-700">
          Bu ekrana bakabilirsiniz ancak banka ekstresi kaydetme yetkiniz bulunmuyor.
        </p>
      ) : (
        <>
          <label className="grid max-w-xl gap-1 text-sm">
            Şirket hesap planındaki banka hesabı
            <select
              value={selectedAccount}
              disabled={busy || needsReview}
              className={select}
              onChange={(event) => {
                ++selectionId.current;
                setSelectedAccount(event.target.value);
                setFile(null);
                setApproved(false);
                setInfo("");
              }}
            >
              <option value="">Banka hesabı seçin</option>
              {accounts.map((account) => (
                <option key={account.code} value={account.code}>
                  {account.code} · {account.name}
                </option>
              ))}
            </select>
          </label>
          {!accounts.length && <p className="text-sm text-amber-800">
            Şirket hesap planında aktif banka hesabı tanımlanmadığından
            içe aktarma yapılamaz.
          </p>}
          <label className="grid max-w-xl gap-1 text-sm">
            Banka CSV dosyası (en fazla 1 MB)
            <input
              type="file" accept=".csv,text/csv" disabled={!selectedAccount || busy || needsReview}
              onChange={(event) => { void selectFile(event); }}
              className={select}
            />
          </label>
          <p className="text-xs text-slate-600">
            Beklenen sütunlar:
            <code className="mx-1 rounded bg-slate-100 px-1">
              tarih;hesap;islem_no;aciklama;tutar;para_birimi
            </code>
            Hesap sütunu, seçtiğiniz muhasebe banka hesap koduyla birebir aynı olmalı.
            Para çıkışları eksi tutarlı olmalıdır.
          </p>
          {currentFile && (
            <div className="space-y-3 rounded-lg border p-3">
              <p className="font-medium">{currentFile.name}</p>
              <p className="text-sm text-slate-600">
                {rows.length} toplam hareket · {outCount} çıkış ·
                {rows.length - outCount} giriş · {currency}
              </p>
              <p className="text-xs text-slate-600">
                Dosya SHA-256: {currentFile.sha256.slice(0, 16)}…
              </p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[34rem] text-left text-sm">
                  <thead><tr>
                    {["Tarih", "İşlem No", "Açıklama", "Tutar"].map((title) =>
                      <th scope="col" key={title} className="p-2">{title}</th>)}
                  </tr></thead>
                  <tbody>{rows.slice(0, 20).map((row) => (
                    <tr className="border-t" key={row.bankAccountId + ":" + row.id}>
                      <td className="p-2">{row.date}</td>
                      <td className="p-2">{row.id}</td>
                      <td className="p-2">{row.description}</td>
                      <td className="p-2">
                        {formatCents(parseTryCents(row.signedAmount) ?? BigInt(0), row.currency)}
                      </td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              {rows.length > 20 && <p className="text-xs text-slate-600">
                İlk 20 hareket önizleniyor; onayla birlikte tüm {rows.length} satır aktarılır.
              </p>}
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={approved}
                  onChange={(event) => setApproved(event.target.checked)} />
                <span>
                  Seçtiğim şirket, banka hesabı ve tüm ekstre hareketlerini kontrol ettim.
                  Bunların <strong>doğrulanmamış arşiv kayıtları</strong> olarak saklanmasını
                  istiyorum. Bu işlem finansal borç, alacak, tahsilat veya çek kapatma
                  kaydı oluşturmaz.
                </span>
              </label>
              <button type="button" className={button}
                disabled={!approved || busy || needsReview || !currentFile}
                onClick={() => { void save(); }}>
                {busy ? "Kaydediliyor…" : "Hareketleri güvenli arşive aktar"}
              </button>
            </div>
          )}
        </>
      )}
      {needsReview && (
        <div role="alert" className="space-y-2 rounded-lg border border-amber-600 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">Ekstre aktarım yanıtı belirsiz — yeniden gönderim durduruldu.</p>
          <p>Şifreli dosya veya banka teyidi değil, yalnız sunucuya ait arşiv kimliği kontrol edilir.</p>
          <button type="button" className={button}
            disabled={reviewing || busy || !file}
            onClick={() => { void checkUncertainImport(); }}>
            {reviewing ? "Arşiv kontrol ediliyor…" : "Aynı dosyanın arşiv kaydını kontrol et"}
          </button>
          {reviewChecked && (
            <button type="button" className={button}
              onClick={() => {
                // Never automatically resend an ambiguous import. The user
                // must select and explicitly approve a new file.
                uncertainWrite.current = false;
                setNeedsReview(false);
                setReviewChecked(false);
                setFile(null);
                setApproved(false);
                setError("");
                setInfo("Arşivi ayrıca kontrol ettikten sonra yeni bir dosya seçebilirsiniz. " +
                  "Önceki isteğin sonucu otomatik olarak doğrulanmış sayılmadı.");
              }}>
              Arşivi ayrıca kontrol ettim · Yeni dosya seçeceğim
            </button>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {info && <p role="status" className="text-sm text-slate-700">{info}</p>}
      <div className="space-y-1">
        <h4 className="font-semibold">Son içe aktarmalar</h4>
        {!imports.length && <p className="text-sm text-slate-600">
          Bu şirket ve para biriminde arşivlenen ekstre bulunmuyor.
        </p>}
        {imports.map((entry) => (
          <div key={entry.id} className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm">
            <span>{entry.source_name} · {entry.bank_account_code} · {entry.currency}</span>
            <span className="text-slate-600">
              {entry.imported_at.slice(0, 10)} · Kaynak doğrulanmadı
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * A company/currency switch unmounts the old importer, revoking its local
 * file selection, user approval and outstanding asynchronous callbacks.
 * The server-side company/RLS checks are still mandatory.
 */
export default function BankStatementImportPanel(props: {
  companyId: string;
  currency: string;
}) {
  return <BankStatementImportPanelInner
    key={JSON.stringify([props.companyId, props.currency])}
    {...props}
  />;
}
