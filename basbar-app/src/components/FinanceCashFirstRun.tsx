"use client";

import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";
import {
  planStandardCashAccounts,
  type CashOnboardingExisting,
  type CashOnboardingStep,
} from "../lib/finance-cash-onboarding";

const actionStyle =
  "rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:cursor-not-allowed disabled:opacity-50";

export default function FinanceCashFirstRun({
  companyId,
  onAccountsChanged,
}: {
  companyId: string;
  onAccountsChanged: () => void;
}) {
  const [db] = useState(() => createClient());
  const [steps, setSteps] = useState<CashOnboardingStep[]>([]);
  const [canWrite, setCanWrite] = useState(false);
  const [atomicReady, setAtomicReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    async function inspect() {
      try {
        const [permission, records, preview] = await Promise.all([
          db.rpc("can_access_finance_journal", {
            p_company_id: companyId, p_post: true,
          }),
          db.from("finance_accounts")
            .select("code,kind,is_active,cash_kind")
            .eq("company_id", companyId),
          db.rpc("initialize_finance_cash_control_accounts", {
            p_company_id: companyId, p_apply: false,
          }),
        ]);
        if (!active) return;
        const writable = !permission.error && permission.data === true;
        setCanWrite(writable);
        setAtomicReady(false);
        if (records.error) {
          setError("Finans hesap planına erişim doğrulanamadı.");
          setSteps([]);
          return;
        }
        const planned = planStandardCashAccounts(
          (records.data ?? []) as CashOnboardingExisting[],
        );
        setSteps(planned);
        if (writable && planned.length) {
          if (preview.error) {
            setError(
              preview.error.code === "PGRST202" || preview.error.code === "42883"
                ? "Atomik kontrol hesabı kurulumu bu ortamın veritabanında henüz etkin değil. Güvenli geçiş tamamlanmadan hesap açılmayacak."
                : preview.error.code === "42501"
                  ? "Bu şirkette kontrol hesabı oluşturma yetkiniz yok."
                  : "Kontrol hesabı ön denetimi başarısız; güvenli kurulum durduruldu.",
            );
          } else if (Number(preview.data) !== planned.length) {
            setError("Hesap planı ile sunucu ön denetimi uyuşmuyor. İşlem durduruldu.");
          } else {
            setError("");
            setAtomicReady(true);
          }
        } else {
          setError("");
        }
      } catch (reason) {
        if (active) {
          setError(reason instanceof Error
            ? reason.message
            : "Başlangıç hesapları kontrol edilemedi.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void inspect();
    return () => { active = false; };
  }, [companyId, db, revision]);

  async function initialize() {
    if (busy || !canWrite || !atomicReady || steps.length === 0) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      // A single authorized server-side RPC performs both changes atomically.
      // No client-side sequence of account writes can leave half a setup.
      const result = await db.rpc("initialize_finance_cash_control_accounts", {
        p_company_id: companyId,
        p_apply: true,
      });
      if (result.error || typeof result.data !== "number") {
        throw new Error(
          result.error?.code === "42501"
            ? "Bu şirket için hesap kurma yetkiniz yok."
            : "Atomik finans hesabı kurulumu doğrulanamadı; kayıtlar değişmemiş olabilir.",
        );
      }
      setMessage(
        result.data > 0
          ? result.data +
            " kontrol hesabı hazırlandı. IBAN, gerçek banka bakiyesi veya finansal fiş oluşturulmadı."
          : "100 Kasa ve 102 Bankalar kontrol hesapları zaten hazır; yeni kayıt oluşturulmadı.",
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Hesap planı kurulumu başarısız.");
    } finally {
      setBusy(false);
      setRevision((value) => value + 1);
      onAccountsChanged();
    }
  }

  if (loading || !canWrite && !error) return null;
  if (!steps.length && !error && !message) return null;

  return (
    <section className="space-y-3 rounded-lg border border-slate-300 p-4">
      <h3 className="font-semibold">Banka ve Kasa · İlk kurulum</h3>
      <p className="text-sm text-slate-600">
        Bu şirketin Tekdüzen Hesap Planındaki 100 Kasa / 102 Bankalar
        <strong> kontrol hesaplarını</strong> hazırlayabilirsiniz.
        Bu hesaplar banka hesabı veya IBAN açmaz; gerçek banka tutarı,
        fiilî kasa mevcudu ya da muhasebe fişi kaydetmez. İki kontrol hesabı
        tek bir veritabanı işleminde hazırlanır: hata olursa işlem bütünüyle
        geri alınır.
      </p>
      {!!steps.length && canWrite && (
        <>
          <p className="text-sm">
            Eksik adımlar: {steps.map((step) =>
              step.code + " " + step.name +
              (step.create ? " (hesap aç)" : " (sınıflandır)")
            ).join(", ")}.
          </p>
          <button type="button" onClick={() => { void initialize(); }}
            disabled={busy || !atomicReady} className={actionStyle}>
            {busy ? "Kontrol hesapları hazırlanıyor…" :
              "100 Kasa / 102 Bankalar hesaplarını hazırla"}
          </button>
        </>
      )}
      {error && <p role="alert" className="text-sm text-amber-900">{error}</p>}
      {message && <p role="status" className="text-sm text-slate-700">{message}</p>}
      <p className="text-xs text-slate-600">
        Başlangıç hesapları varsayılan hesap sınıflarıdır. Gerçek banka
        hesaplarınızı, IBAN bilgilerini ve mutabık kalınmış açılış bakiyelerini
        belgelerle doğrulamadan sistemde mevcut saymayın.
      </p>
    </section>
  );
}
