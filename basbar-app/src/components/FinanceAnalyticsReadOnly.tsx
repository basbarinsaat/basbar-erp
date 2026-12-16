"use client";

import LiveExecutiveFinance from "./LiveExecutiveFinance";
import FinanceTrialBalanceReadOnly from "./FinanceTrialBalanceReadOnly";
import InvoiceCollectionsReadOnly from "./InvoiceCollectionsReadOnly";
import BankReconciliationRiskDashboard from "./BankReconciliationRiskDashboard";

/**
 * Read-only reporting hub. Every child uses its own authorized company
 * RPC and fails closed if FIN/FAT access is absent. No data is
 * accumulated across tenants or currencies.
 */
export default function FinanceAnalyticsReadOnly({ companyId }: { companyId: string }) {
  return (
    <section className="space-y-6">
      <div className="rounded-xl border bg-white p-6">
        <h2 className="text-xl font-bold">Analiz ve Raporlar · Mali Görünüm</h2>
        <p className="mt-2 text-sm text-gray-600">
          Seçili şirketin yetkili, kesinleşmiş muhasebe verileri üzerinden
          oluşturulan salt-okunur raporlar. Banka teyidi, denetim raporu veya
          resmî finansal tablo yerine geçmez.
        </p>
        <p className="mt-2 text-xs text-gray-500">
          Her rapor kendi yetkisini denetler. Farklı şirket veya para birimi
          tutarları birleştirilmez. Yetkiniz olmayan bir raporda veri yerine
          erişim uyarısı gösterilir.
        </p>
      </div>
      <LiveExecutiveFinance key={"overview-" + companyId} companyId={companyId} />
      <FinanceTrialBalanceReadOnly key={"trial-" + companyId} companyId={companyId} />
      <InvoiceCollectionsReadOnly key={"invoice-" + companyId} companyId={companyId} />
      <BankReconciliationRiskDashboard key={"bankrisk-" + companyId} companyId={companyId} />
    </section>
  );
}
