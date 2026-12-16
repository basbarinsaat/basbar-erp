"use client";

import { useEffect, useState } from "react";
import { formatDecimalCurrency } from "../lib/rent-receivable-horizons";
import { createClient } from "../lib/supabase/client";
import { validateFinanceCashReport } from "../lib/finance-cash-report-validation";
import BankStatementImportPanel from "./BankStatementImportPanel";
import BankReconciliationRiskDashboard from "./BankReconciliationRiskDashboard";
import BankPeriodReconciliation from "./BankPeriodReconciliation";
import FinanceCashFirstRun from "./FinanceCashFirstRun";

type CashAccount = {
  code: string;
  name: string;
  kind: "bank" | "cash";
  is_active: boolean;
  balance: string;
};

type CashMovement = {
  id: string;
  code: string;
  date: string;
  source_reference: string;
  description: string;
  amount: string;
};

type Report = { accounts: CashAccount[]; movements: CashMovement[] };

const dateFormat = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "short",
  timeZone: "Europe/Istanbul",
});

function CashAccountReport({
  companyId,
  currency,
  refresh,
  onRetry,
}: {
  companyId: string;
  currency: string;
  refresh: number;
  onRetry: () => void;
}) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      setReport(null);
      setError("");
      try {
        const result = await createClient().rpc("get_finance_cash_accounts", {
          p_company_id: companyId,
          p_currency: currency,
        });
        if (!active) return;
        if (result.error || !result.data) {
          setReport(null);
          setError(
            result.error?.code === "42501"
              ? "Bu şirketin banka ve kasa hesaplarını görüntüleme yetkiniz yok."
              : "Banka ve kasa bilgileri yüklenemedi.",
          );
          return;
        }
        setReport(validateFinanceCashReport(result.data) as Report);
        setError("");
      } catch (cause) {
        if (active) {
          setReport(null);
          setError(cause instanceof Error ? cause.message :
            "Banka ve kasa bilgileri doğrulanamadı.");
        }
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [companyId, currency, refresh]);

  if (error) return (
    <div className="space-y-2" role="alert">
      <p>{error}</p>
      <button type="button" onClick={onRetry}
        className="rounded-lg border px-3 py-2 text-sm">Bağlantıyı yeniden kontrol et</button>
    </div>
  );
  if (!report) return <p>Banka ve kasa bilgileri yükleniyor…</p>;
  if (!report.accounts.length) {
    return (
      <p>Bu şirketin hesap planında henüz banka veya kasa kontrol hesabı tanımlanmamış. Bu bilgi gerçek banka/kasa bakiyesinin sıfır olduğu anlamına gelmez.</p>
    );
  }

  const format = (amount: string) => formatDecimalCurrency(amount, currency);
  return (
    <>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {report.accounts.map((account) => (
          <div key={account.code} className="rounded-lg border p-3">
            <dt className="font-semibold">
              {account.code} · {account.name}
            </dt>
            <dd className="text-sm text-slate-600">
              {account.kind === "bank" ? "Banka" : "Kasa"}
              {account.is_active ? "" : " · Pasif"}
            </dd>
            <dd className="mt-1 text-lg font-semibold">
              {format(account.balance)}
            </dd>
          </div>
        ))}
      </dl>
      <div className="space-y-2 overflow-x-auto">
        <h3 className="font-semibold">Son 50 hesap hareketi</h3>
        {report.movements.length ? (
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead>
              <tr>
                {["Tarih", "Hesap", "Kaynak belge", "Açıklama", "Hareket"].map(
                  (label) => (
                    <th key={label} scope="col" className="p-2">
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {report.movements.map((row) => (
                <tr
                  key={row.id + ":" + row.code}
                  className="border-t [&>td]:p-2"
                >
                  <td>
                    {dateFormat.format(new Date(row.date + "T00:00:00Z"))}
                  </td>
                  <td>{row.code}</td>
                  <td>{row.source_reference}</td>
                  <td>{row.description}</td>
                  <td>{format(row.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>Bu para biriminde kesinleşmiş hesap hareketi bulunmuyor.</p>
        )}
      </div>
    </>
  );
}

export default function CashAccounts({ companyId }: { companyId: string }) {
  const [currency, setCurrency] = useState("TRY");
  const [accountsRefresh, setAccountsRefresh] = useState(0);
  return (
    <section className="space-y-5 rounded-xl bg-white p-6 text-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Banka ve Kasa</h2>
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
      </div>
      <p className="text-sm text-slate-600">
        Bakiyeler kesinleşmiş mali fişlerden hesaplanır. Banka veya kasa olarak
        kullanılacak varlık hesapları hesap planında belirlenir.
        Bu ekranda sıfır bakiye görünmesi gerçek bankadaki veya kasadaki paranın sıfır olduğunu kanıtlamaz.
      </p>
      <CashAccountReport
        key={companyId + ":" + currency}
        companyId={companyId}
        currency={currency}
        refresh={accountsRefresh}
        onRetry={() => setAccountsRefresh((value) => value + 1)}
      />
      <FinanceCashFirstRun
        key={companyId}
        companyId={companyId}
        onAccountsChanged={() => setAccountsRefresh((value) => value + 1)}
      />
      <BankReconciliationRiskDashboard
        key={"risk:" + companyId}
        companyId={companyId}
      />
      <BankStatementImportPanel
        key={"import:" + companyId + ":" + currency}
        companyId={companyId}
        currency={currency}
      />
      <BankPeriodReconciliation key={"period:" + companyId + ":" + currency} companyId={companyId} currency={currency} />
    </section>
  );
}
