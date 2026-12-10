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
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    async function inspect() {
      try {
        const [permission, records] = await Promise.all([
          db.rpc("can_access_finance_journal", {
            p_company_id: companyId, p_post: true,
          }),
          db.from("finance_accounts")
            .select("code,kind,is_active,cash_kind")
            .eq("company_id", companyId),
        ]);
        if (!active) return;
        const writable = !permission.error && permission.data === true;
        setCanWrite(writable);
        if (records.error) {
          setError("Finans hesap planına erişim doğrulanamadı.");
          setSteps([]);
          return;
        }
        const planned = planStandardCashAccounts(
          (records.data ?? []) as CashOnboardingExisting[],
        );
        setSteps(planned);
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
    if (busy || !canWrite || steps.length === 0) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      // Do not silently overwrite another accountant's pre-existing codes
      // if a concurrent session has changed the chart of accounts.
      const permission = await db.rpc("can_access_finance_journal", {
        p_company_id: companyId, p_post: true,
      });
      if (permission.error || permission.data !== true) {
        throw new Error("Bu şirketin hesap planını güncelleme yetkiniz yok.");
      }
      const accounts = await db.from("finance_accounts")
        .select("code,kind,is_active,cash_kind")
        .eq("company_id", companyId);
      if (accounts.error) {
        throw new Error("Hesap planı güncelleme öncesinde doğrulanamadı.");
      }
      const currentSteps = planStandardCashAccounts(
        (accounts.data ?? []) as CashOnboardingExisting[],
      );

      for (const step of currentSteps) {
        if (step.create) {
          const created = await db.rpc("save_finance_account", {
            p_company_id: companyId,
            p_code: step.code,
            p_name: step.name,
            p_kind: "asset",
            p_is_active: true,
          });
          if (created.error) {
            throw new Error(step.code + " kontrol hesabı açılamadı.");
          }
        }
        const classified = await db.rpc("set_finance_cash_account", {
          p_company_id: companyId,
          p_code: step.code,
          p_cash_kind: step.cashKind,
        });
        if (classified.error) {
          throw new Error(step.code + " hesabının banka/kasa sınıfı atanamadı.");
        }
      }

      setMessage(currentSteps.length
        ? "100 Kasa ve 102 Bankalar kontrol hesapları hazır. Para, IBAN veya banka bakiyesi kaydedilmedi."
        : "Başlangıç kontrol hesapları zaten tanımlı; yeni kayıt oluşturulmadı.");
    } catch (reason) {
      setError(
        (reason instanceof Error ? reason.message : "Hesap planı hazırlanamadı.") +
        " Kısmen tamamlanan işlemler denetim kayıtlarında görünür; aynı işlemi tekrar deneyebilirsiniz.",
      );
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
        fiilî kasa mevcudu ya da muhasebe fişi kaydetmez.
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
            disabled={busy} className={actionStyle}>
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
