"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import { createClient } from "../lib/supabase/client";
import MoneyInput from "./MoneyInput";
import { summarizeRentCollections } from "../lib/rent-collection-summary";
import { formatRentReceivable } from "../lib/rent-receivable-horizons";
import { exportRentCollectionRegisterCsv } from "../lib/rent-collection-export";
import { loadCompleteFinanceRows } from "../lib/finance-pagination";
import { assertRentCompanyRecords, assertRentBalanceBindings, assertRentLeaseRelations } from "../lib/rent-company-scope";
import { normalizeRentOperationMoney, validateRentAllocation, requireRentOperationReceipt } from "../lib/rent-collection-operation-validation";

type Collection = {
  id: string;
  company_id: string;
  lease_id: string;
  collection_code: string;
  collection_date: string;
  amount: number;
  currency: string;
  payment_method: string;
  status: string;
};

type Lease = {
  id: string;
  company_id: string;
  contract_code: string;
  property_id: string;
  tenant_id: string;
  currency: string;
  status: string;
};

type Balance = {
  accrual_id: string;
  lease_id: string;
  period_start: string;
  due_date: string;
  currency: string;
  gross_amount: number;
  paid_amount: number;
  remaining_amount: number;
  payment_status: string;
  overdue_days: number;
};

type PaymentBalance = {
  collection_id: string;
  allocated_amount: number;
  available_amount: number;
};

type NamedRecord = {
  id: string;
  company_id: string;
  name: string;
};

const inputClass =
  "w-full bg-[#0B1424] border border-gray-700 rounded-lg p-3 text-white outline-none focus:border-[#B99755]";

const buttonClass =
  "bg-[#B99755] text-[#0B1424] px-4 py-3 rounded-lg font-bold disabled:opacity-50";

const methods: Record<string, string> = {
  bank_transfer: "Banka Havalesi / EFT",
  cash: "Nakit",
  credit_card: "Kredi Kartı",
  other: "Diğer",
};

const statuses: Record<string, string> = {
  draft: "Taslak",
  posted: "Onaylandı",
  cancelled: "İptal Edildi",
};

function money(value: number, currency: string) {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency,
  }).format(value);
}

function today() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function dateLabel(value: string) {
  return value.split("-").reverse().join(".");
}

function RentCollectionManagementInner({
  companyId,
}: {
  companyId: string;
}) {
  const [supabase] = useState(() => createClient());

  const [collections, setCollections] = useState<Collection[]>([]);
  const [leases, setLeases] = useState<Lease[]>([]);
  const [properties, setProperties] = useState<NamedRecord[]>([]);
  const [tenants, setTenants] = useState<NamedRecord[]>([]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [paymentBalances, setPaymentBalances] =
    useState<PaymentBalance[]>([]);

  const [canManage, setCanManage] = useState(false);
  const [canPost, setCanPost] = useState(false);
  const [canReadBalances, setCanReadBalances] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const operationBusy = useRef(false);
  // Rent creation and allocation RPCs do not take an idempotency key.
  // An interrupted response may mean the write succeeded. Fail closed
  // until the authorized register is reloaded and explicitly reviewed.
  const unknownWrite = useRef(false);
  const [needsWriteReview, setNeedsWriteReview] = useState(false);
  const [readBackReady, setReadBackReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reload, setReload] = useState(0);

  const [showForm, setShowForm] = useState(false);
  const [leaseId, setLeaseId] = useState("");
  const [collectionDate, setCollectionDate] = useState(today);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("bank_transfer");
  const [reference, setReference] = useState("");
  const [description, setDescription] = useState("");

  const [allocationId, setAllocationId] =
    useState<string | null>(null);

  const [accrualId, setAccrualId] = useState("");
  const [allocationAmount, setAllocationAmount] = useState("");

  const [cancelId, setCancelId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const collectionCalculation = useMemo(() => {
    try {
      return {
        totals: summarizeRentCollections(
          collections, balances, paymentBalances, canReadBalances,
        ),
        error: "",
      };
    } catch (cause) {
      return {
        totals: null,
        error: cause instanceof Error
          ? cause.message : "Kira tahsilat toplamları doğrulanamadı.",
      };
    }
  }, [collections, balances, paymentBalances, canReadBalances]);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [monthFilter, setMonthFilter] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setLoadError("");
      setCollections([]);
      setLeases([]);
      setProperties([]);
      setTenants([]);
      setBalances([]);
      setPaymentBalances([]);
      setCanManage(false);
      setCanPost(false);
      setCanReadBalances(false);
      setShowForm(false);
      setAllocationId(null);
      setCancelId(null);

      try {
        // Fetch every authorized company-scoped page. Supabase commonly
        // caps select/RPC results at 1,000 rows; stopping there can understate
        // collections and open debts or make an export look complete.
        const [
          collectionRows, leaseRows, propertyRows, tenantRows,
          manageResult, postResult, readResult,
        ] = await Promise.all([
          loadCompleteFinanceRows<Collection>((from, to) =>
            supabase.from("rent_collections")
              .select("id,company_id,lease_id,collection_code,collection_date,amount,currency,payment_method,status", { count: "exact" })
              .eq("company_id", companyId)
              .order("collection_date", { ascending: false })
              .order("id", { ascending: false })
              .range(from, to)
          ),
          loadCompleteFinanceRows<Lease>((from, to) =>
            supabase.from("lease_contracts")
              .select("id,company_id,contract_code,property_id,tenant_id,currency,status", { count: "exact" })
              .eq("company_id", companyId)
              .order("id", { ascending: true })
              .range(from, to)
          ),
          loadCompleteFinanceRows<NamedRecord>((from, to) =>
            supabase.from("properties")
              .select("id,company_id,name", { count: "exact" })
              .eq("company_id", companyId)
              .order("id", { ascending: true })
              .range(from, to)
          ),
          loadCompleteFinanceRows<NamedRecord>((from, to) =>
            supabase.from("tenants")
              .select("id,company_id,name", { count: "exact" })
              .eq("company_id", companyId)
              .order("id", { ascending: true })
              .range(from, to)
          ),
          supabase.rpc("can_manage_rent_collections", {
            p_company_id: companyId,
          }),
          supabase.rpc("can_post_rent_collections", {
            p_company_id: companyId,
          }),
          supabase.rpc("can_read_rent_balances", {
            p_company_id: companyId,
          }),
        ]);

        if (cancelled) return;
        const failed = [manageResult, postResult, readResult]
          .find((result) => result.error);
        if (failed?.error) throw new Error(failed.error.message);

        const readBalances = readResult.data === true;
        let accrualRows: Balance[] = [];
        let collectionBalances: PaymentBalance[] = [];

        if (readBalances) {
          [accrualRows, collectionBalances] = await Promise.all([
            loadCompleteFinanceRows<Balance>((from, to) =>
              supabase.rpc("get_rent_accrual_balances", {
                p_company_id: companyId,
              }, { count: "exact" }).order("accrual_id", { ascending: true }).range(from, to),
              20000, (row) => row.accrual_id,
            ),
            loadCompleteFinanceRows<PaymentBalance>((from, to) =>
              supabase.rpc("get_rent_collection_balances", {
                p_company_id: companyId,
              }, { count: "exact" }).order("collection_id", { ascending: true }).range(from, to),
              20000, (row) => row.collection_id,
            ),
          ]);
        }

        if (cancelled) return;
        assertRentCompanyRecords(collectionRows, companyId);
        assertRentCompanyRecords(leaseRows, companyId);
        assertRentCompanyRecords(propertyRows, companyId);
        assertRentCompanyRecords(tenantRows, companyId);
        assertRentLeaseRelations(leaseRows, propertyRows, tenantRows);
        assertRentBalanceBindings(
          leaseRows, collectionRows, accrualRows, collectionBalances,
        );
        setCollections(collectionRows);
        setLeases(leaseRows);
        setProperties(propertyRows);
        setTenants(tenantRows);
        setBalances(accrualRows);
        setPaymentBalances(collectionBalances);
        setCanManage(manageResult.data === true);
        setCanPost(postResult.data === true);
        setCanReadBalances(readBalances);
        if (unknownWrite.current) setReadBackReady(true);

      } catch (e) {
        if (!cancelled) {
          setLoadError(
            e instanceof Error
              ? e.message
              : "Tahsilat bilgileri yüklenemedi."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, [companyId, reload, supabase]);

  function leaseLabel(id: string) {
    const lease = leases.find((l) => l.id === id);

    if (!lease) return "Sözleşme bilgisine erişilemiyor";

    return [
      lease.contract_code,
      properties.find((p) => p.id === lease.property_id)?.name,
      tenants.find((t) => t.id === lease.tenant_id)?.name,
    ].filter(Boolean).join(" — ");
  }

  function downloadCollectionCsv() {
    if (loading || loadError || collectionCalculation.error ||
        !collections.length) return;
    try {
      const csv = exportRentCollectionRegisterCsv(
        collections.map((entry) => ({
          ...entry,
          lease_label: leaseLabel(entry.lease_id),
        })),
        balances, paymentBalances, canReadBalances, today(),
      );
      const url = URL.createObjectURL(new Blob([csv], {
        type: "text/csv;charset=utf-8",
      }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "TASLAK-kira-tahsilat-kayitlari-" + today() + ".csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setError("");
      setMessage("Kira tahsilatları yalnız cihazınızda CSV olarak oluşturuldu; banka teyidi veya muhasebe kaydı eklenmedi.");
    } catch (cause) {
      setError(cause instanceof Error
        ? cause.message : "Tahsilat raporu dışa aktarılamadı.");
    }
  }

  const selectedLease = leases.find((l) => l.id === leaseId);

  const selectedCollection = collections.find(
    (c) => c.id === allocationId
  );

  const selectedPaymentBalance = paymentBalances.find(
    (p) => p.collection_id === allocationId
  );

  const eligibleAccruals = balances.filter(
    (b) =>
      b.lease_id === selectedCollection?.lease_id &&
      b.currency === selectedCollection?.currency &&
      Number(b.remaining_amount) > 0
  );

  const selectedAccrual = eligibleAccruals.find(
    (b) => b.accrual_id === accrualId
  );

  function closeForms() {
    setShowForm(false);
    setAllocationId(null);
    setCancelId(null);
  }

  async function runOperation(
    operation: () => PromiseLike<{
      error: { message: string } | null;
      data: unknown;
    }>,
    success: string
  ) {
    if (unknownWrite.current) {
      setError("Önce tahsilat kayıtlarını yenileyip önceki işlemi inceleyin.");
      return;
    }
    if (operationBusy.current || loading || loadError || collectionCalculation.error) return;
    operationBusy.current = true;
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const result = await operation();

      if (result.error) {
        setError(result.error.message);
        return;
      }
      requireRentOperationReceipt(result.data);
      setMessage(success);
      closeForms();
      setReload((r) => r + 1);

    } catch {
      unknownWrite.current = true;
      setNeedsWriteReview(true);
      setReadBackReady(false);
      setError("İşlem yanıtı doğrulanamadı. Aynı tahsilatı veya mahsubu yeniden göndermeyin; kayıtları yenileyerek kontrol edin.");
    } finally {
      operationBusy.current = false;
      setSaving(false);
    }
  }

  async function createCollection() {
    if (!canManage) return;

    const value = normalizeRentOperationMoney(amount);

    if (!selectedLease || value === null ||
        !collectionDate) {
      setError("Sözleşme, tarih ve geçerli tutar giriniz.");
      return;
    }

    await runOperation(
      () => supabase.rpc("create_rent_collection", {
        p_company_id: companyId,
        p_lease_id: leaseId,
        p_collection_date: collectionDate,
        p_amount: value,
        p_currency: selectedLease.currency,
        p_payment_method: method,
        p_bank_reference: reference.trim() || null,
        p_description: description.trim() || null,
      }),
      "Taslak tahsilat oluşturuldu."
    );
  }

  async function postCollection(id: string) {
    if (!canPost) return;

    if (!window.confirm("Tahsilat mali olarak onaylansın mı?")) {
      return;
    }

    await runOperation(
      () => supabase.rpc("post_rent_collection", {
        p_company_id: companyId,
        p_collection_id: id,
      }),
      "Tahsilat onaylandı. Borca mahsup edilebilir."
    );
  }

  async function allocateCollection() {
    if (!canPost || !allocationId || !selectedAccrual ||
        !selectedPaymentBalance) return;

    let value: string;
    try {
      if (!selectedCollection) throw new Error("Tahsilat bulunamadı.");
      value = validateRentAllocation({
        collection: selectedCollection,
        accrual: selectedAccrual,
        balance: selectedPaymentBalance,
      }, allocationAmount);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Mahsup tutarı geçersiz.");
      return;
    }

    if (!window.confirm("Ödeme seçili kira borcuna mahsup edilsin mi?")) {
      return;
    }

    await runOperation(
      () => supabase.rpc("allocate_rent_collection", {
        p_company_id: companyId,
        p_collection_id: allocationId,
        p_accrual_id: accrualId,
        p_amount: value,
      }),
      "Tahsilat borca mahsup edildi."
    );
  }

  async function cancelCollection() {
    if (!canManage || !cancelId) return;

    if (cancelReason.trim().length < 5) {
      setError("İptal gerekçesi giriniz.");
      return;
    }

    await runOperation(
      () => supabase.rpc("cancel_rent_collection", {
        p_company_id: companyId,
        p_collection_id: cancelId,
        p_reason: cancelReason.trim(),
      }),
      "Taslak tahsilat iptal edildi."
    );
  }

  const filtered = collections.filter((c) =>
    (statusFilter === "all" || c.status === statusFilter) &&
    (!monthFilter || c.collection_date.startsWith(monthFilter)) &&
    `${c.collection_code} ${leaseLabel(c.lease_id)}`
      .toLocaleLowerCase("tr-TR")
      .includes(search.toLocaleLowerCase("tr-TR"))
  );

  const visibleCurrencies = new Set([
    ...collections.map((row) => row.currency),
    ...(canReadBalances ? balances.map((row) => row.currency) : []),
  ]);
  const summaries = (collectionCalculation.totals ?? []).filter((row) =>
    visibleCurrencies.has(row.currency));

  return (
    <div className="bg-[#111E31] rounded-xl p-6 text-white space-y-6">

      <div className="flex justify-between items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#B99755]">
            Kira Tahsilatları
          </h2>
          <p className="text-sm text-gray-400">
            Ödeme, mahsup ve kalan alacak yönetimi
          </p>
        </div>

        {canManage && (
          <button
            className={buttonClass}
            disabled={loading || saving || !!loadError}
            onClick={() => {
              closeForms();
              setShowForm(true);
              setLeaseId("");
              setAmount("");
              setCollectionDate(today());
              setMethod("bank_transfer");
              setReference("");
              setDescription("");
              setError("");
              setMessage("");
            }}
          >
            + Yeni Tahsilat
          </button>
        )}
      </div>

      {(error || loadError) && (
        <div role="alert" className="bg-red-900/30 text-red-300 p-4 rounded-lg">
          {loadError || error}
        </div>
      )}
      {needsWriteReview && (
        <div role="alert" className="space-y-2 rounded-lg border border-amber-500 p-3 text-sm text-amber-100">
          <p>Önceki tahsilat/mahsup işleminin sonucu belirsiz. Aynı işlemi tekrarlamak mükerrer tahsilat veya mahsup doğurabilir.</p>
          <button type="button" className={buttonClass} disabled={loading || saving}
            onClick={() => { setReadBackReady(false); setReload((r) => r + 1); }}>
            Tahsilat kayıtlarını yeniden yükle
          </button>
          {readBackReady && !loadError && !loading && (
            <button type="button" className="ml-2 rounded-lg border border-amber-400 px-3 py-2"
              onClick={() => {
                unknownWrite.current = false;
                setNeedsWriteReview(false);
                setReadBackReady(false);
                setError("");
              }}>
              Yenilenen kayıtları kontrol ettim
            </button>
          )}
        </div>
      )}

      {message && (
        <div className="bg-green-900/30 text-green-300 p-4 rounded-lg">
          {message}
        </div>
      )}

      <div className="flex flex-wrap gap-3 items-center">
        <button
          className="text-sm text-[#B99755]"
          disabled={saving || loading}
          onClick={() => setReload((r) => r + 1)}
        >
          Kayıtları Yenile
        </button>
        <button type="button"
          className="rounded-lg border border-[#B99755] px-3 py-2 text-sm disabled:opacity-50"
          disabled={saving || loading || !!loadError ||
            !!collectionCalculation.error || !collections.length}
          onClick={downloadCollectionCsv}>
          Tahsilat kayıtlarını CSV indir
        </button>
      </div>

      {!loading && !loadError && collectionCalculation.error && (
        <p role="alert" className="text-sm text-red-300">
          Kira tahsilat özeti durduruldu: {collectionCalculation.error}
          Eksik veya tutarsız mali veriler giderilene kadar yeni işlem yapılmaz.
        </p>
      )}

      {!loading && !loadError && !collectionCalculation.error &&
        summaries.map((s) => (
        <div key={s.currency}
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {([
            ["Onaylı Tahsilat", s.collectedCents],
            ["Dağıtılmamış Ödeme", s.availableCents],
            ["Kalan Kira Alacağı", s.remainingCents],
            ["Gecikmiş Alacak", s.overdueCents],
          ] as const).map(([label, value]) => (
            <div key={label} className="bg-[#0B1424] rounded-xl p-5">
              <p className="text-sm text-gray-400">{label}</p>
              <p className="text-xl font-bold text-[#B99755] mt-2">
                {value === null
                  ? "Yetki yok"
                  : formatRentReceivable(value, s.currency)}
              </p>
            </div>
          ))}
        </div>
      ))}

      <p className="text-xs text-gray-400">
        Özetler şirket genelindeki yüklenen kayıtları gösterir.
        Tablo filtrelerinden bağımsızdır.
      </p>

      {showForm && canManage && (
        <div className="bg-[#0B1424] rounded-xl p-5 space-y-4">

          <h3 className="font-bold text-[#B99755]">
            Yeni Tahsilat
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

            <select className={inputClass}
              value={leaseId}
              disabled={saving}
              onChange={(e) => setLeaseId(e.target.value)}>

              <option value="">Sözleşme seçiniz</option>

              {leases.filter((l) =>
                ["active", "expired", "terminated"].includes(l.status)
              ).map((l) => (
                <option key={l.id} value={l.id}>
                  {leaseLabel(l.id)}
                </option>
              ))}
            </select>

            <input type="date"
              className={inputClass}
              value={collectionDate}
              max={today()}
              disabled={saving}
              onChange={(e) => setCollectionDate(e.target.value)}
            />

            <MoneyInput
              value={amount}
              onChange={setAmount}
              disabled={saving}
              className={inputClass}
              placeholder="Tahsilat tutarı"
            />

            <select className={inputClass}
              value={method}
              disabled={saving}
              onChange={(e) => setMethod(e.target.value)}>

              {Object.entries(methods).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>

            <input className={inputClass}
              placeholder="Banka referansı (isteğe bağlı)"
              value={reference}
              disabled={saving}
              onChange={(e) => setReference(e.target.value)}
            />

            <input className={inputClass}
              placeholder="Açıklama (isteğe bağlı)"
              value={description}
              disabled={saving}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <p className="text-sm text-gray-400">
            Para birimi: {selectedLease?.currency || "—"}
          </p>

          <div className="flex justify-end gap-4">
            <button disabled={saving} onClick={closeForms}>
              Vazgeç
            </button>

            <button className={buttonClass}
              disabled={saving || !leaseId}
              onClick={createCollection}>
              Tahsilatı Kaydet
            </button>
          </div>
        </div>
      )}

      {allocationId && selectedCollection &&
        selectedPaymentBalance && canPost && (

        <div className="bg-[#0B1424] rounded-xl p-5 space-y-4">

          <h3 className="font-bold text-[#B99755]">
            Borca Mahsup
          </h3>

          <p>{leaseLabel(selectedCollection.lease_id)}</p>

          <p className="text-green-400">
            Kullanılabilir ödeme: {
              money(
                selectedPaymentBalance.available_amount,
                selectedCollection.currency
              )
            }
          </p>

          <select className={inputClass}
            value={accrualId}
            disabled={saving}
            onChange={(e) => {
              setAccrualId(e.target.value);
              setAllocationAmount("");
            }}>

            <option value="">Kira borcu seçiniz</option>

            {eligibleAccruals.map((b) => (
              <option key={b.accrual_id} value={b.accrual_id}>
                {dateLabel(b.period_start)} — {
                  money(b.remaining_amount, b.currency)
                }
              </option>
            ))}
          </select>

          {eligibleAccruals.length === 0 && (
            <p className="text-gray-400">
              Mahsup edilebilecek açık kira borcu bulunmuyor.
            </p>
          )}

          <MoneyInput
            value={allocationAmount}
            onChange={setAllocationAmount}
            disabled={saving}
            className={inputClass}
            placeholder="Mahsup tutarı"
          />

          {selectedAccrual && (
            <button
              className="text-sm text-[#B99755]"
              disabled={saving}
              onClick={() => setAllocationAmount(
                Math.min(
                  Number(selectedAccrual.remaining_amount),
                  Number(selectedPaymentBalance.available_amount)
                ).toLocaleString("tr-TR", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })
              )}>
              Kullanılabilir tutarın tamamını uygula
            </button>
          )}

          <div className="flex justify-end gap-4">
            <button disabled={saving} onClick={closeForms}>
              Vazgeç
            </button>

            <button className={buttonClass}
              disabled={saving || !accrualId}
              onClick={allocateCollection}>
              Borca Mahsup Et
            </button>
          </div>
        </div>
      )}

      {cancelId && canManage && (
        <div className="bg-[#0B1424] rounded-xl p-5 space-y-4">

          <h3 className="font-bold text-red-400">
            Tahsilat İptali
          </h3>

          <textarea className={inputClass}
            placeholder="İptal gerekçesi"
            value={cancelReason}
            disabled={saving}
            onChange={(e) => setCancelReason(e.target.value)}
          />

          <div className="flex justify-end gap-4">
            <button disabled={saving} onClick={closeForms}>
              Vazgeç
            </button>

            <button className="bg-red-800 rounded-lg px-4 py-3"
              disabled={saving}
              onClick={cancelCollection}>
              İptal Et
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">

        <input className={inputClass}
          placeholder="Kiracı veya sözleşme ara..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <input type="month"
          className={inputClass}
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
        />

        <select className={inputClass}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}>

          <option value="all">Tüm Durumlar</option>

          {Object.entries(statuses).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">

          <thead className="bg-[#0B1424] text-gray-400">
            <tr>
              {[
                "Sözleşme", "Tarih", "Ödeme Yöntemi",
                "Tahsilat", "Mahsup", "Kullanılabilir",
                "Durum", "İşlem",
              ].map((h) => (
                <th key={h} className="p-3">{h}</th>
              ))}
            </tr>
          </thead>

          <tbody>
            {filtered.map((c) => {
              const balance = paymentBalances.find(
                (p) => p.collection_id === c.id
              );

              return (
                <tr key={c.id} className="border-b border-gray-800">

                  <td className="p-3">{leaseLabel(c.lease_id)}</td>
                  <td className="p-3">{dateLabel(c.collection_date)}</td>
                  <td className="p-3">{methods[c.payment_method]}</td>

                  <td className="p-3 font-bold text-[#B99755]">
                    {money(c.amount, c.currency)}
                  </td>

                  <td className="p-3">
                    {balance ? money(balance.allocated_amount, c.currency) : "—"}
                  </td>

                  <td className="p-3">
                    {balance ? money(balance.available_amount, c.currency) : "—"}
                  </td>

                  <td className="p-3">{statuses[c.status]}</td>

                  <td className="p-3">
                    <div className="flex gap-3">

                      {c.status === "draft" && canPost && (
                        <button className="text-green-400"
                          disabled={saving}
                          onClick={() => postCollection(c.id)}>
                          Onayla
                        </button>
                      )}

                      {c.status === "draft" && canManage && (
                        <button className="text-red-400"
                          disabled={saving}
                          onClick={() => {
                            closeForms();
                            setCancelId(c.id);
                            setCancelReason("");
                            setError("");
                          }}>
                          İptal
                        </button>
                      )}

                      {c.status === "posted" && canPost &&
                        balance && Number(balance.available_amount) > 0 && (
                        <button className="text-[#B99755]"
                          disabled={saving}
                          onClick={() => {
                            closeForms();
                            setAllocationId(c.id);
                            setAccrualId("");
                            setAllocationAmount("");
                            setError("");
                          }}>
                          Mahsup
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}

            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="p-8 text-center text-gray-400">
                  {loading ? "Yükleniyor..." :
                    loadError ? "Kayıtlar yüklenemedi." :
                    "Tahsilat kaydı bulunamadı."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {canReadBalances && !loadError && (
        <div className="space-y-3">
          <h3 className="font-bold text-[#B99755]">
            Açık Kira Alacakları
          </h3>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#0B1424] text-gray-400">
                <tr>
                  {["Sözleşme", "Dönem", "Vade", "Borç",
                    "Ödenen", "Kalan", "Gecikme"].map((h) => (
                    <th key={h} className="p-3">{h}</th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {balances.filter(
                  (b) => Number(b.remaining_amount) > 0
                ).map((b) => (
                  <tr key={b.accrual_id}
                    className="border-b border-gray-800">

                    <td className="p-3">{leaseLabel(b.lease_id)}</td>
                    <td className="p-3">{dateLabel(b.period_start)}</td>
                    <td className="p-3">{dateLabel(b.due_date)}</td>
                    <td className="p-3">{money(b.gross_amount, b.currency)}</td>
                    <td className="p-3 text-green-400">
                      {money(b.paid_amount, b.currency)}
                    </td>
                    <td className="p-3 text-red-400">
                      {money(b.remaining_amount, b.currency)}
                    </td>
                    <td className="p-3">{b.overdue_days} gün</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

    </div>
  );
}

/**
 * Destroy previous-company receipts, permissions, selected lease and form
 * state synchronously on tenant change. The server RLS/RPC layer remains
 * the authoritative access control.
 */
export default function RentCollectionManagement({
  companyId,
}: {
  companyId: string;
}) {
  return <RentCollectionManagementInner
    key={companyId} companyId={companyId}
  />;
}
