"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "../lib/supabase/client";
import { loadCompleteFinanceRows } from "../lib/finance-pagination";
import { assertRentCompanyRecords, assertRentLeaseRelations } from "../lib/rent-company-scope";
import { requireRentOperationReceipt } from "../lib/rent-collection-operation-validation";
import { validateRentalAccrualRows } from "../lib/rental-ledger-validation";

type Accrual = {
  id: string;
  company_id: string;
  lease_id: string;
  accrual_code: string;
  period_start: string;
  period_end: string;
  accrual_date: string;
  due_date: string;
  currency: string;
  net_amount: number;
  vat_amount: number;
  gross_amount: number;
  status: string;
};

type Lease = {
  id: string;
  company_id: string;
  contract_code: string;
  property_id: string;
  tenant_id: string;
  monthly_rent: number;
  currency: string;
  status: string;
};

type NamedRecord = {
  id: string;
  company_id: string;
  name: string;
};

const statusNames: Record<string, string> = {
  draft: "Taslak",
  posted: "Onaylandı",
  cancelled: "İptal Edildi",
};

const inputClass =
  "w-full bg-[#0B1424] border border-gray-700 rounded-lg p-3 text-white outline-none focus:border-[#B99755] disabled:opacity-50";

const buttonClass =
  "bg-[#B99755] text-[#0B1424] px-4 py-3 rounded-lg font-bold disabled:opacity-50";

function money(value: number, currency: string) {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency,
  }).format(value);
}

function dateLabel(value: string) {
  return value.split("-").reverse().join(".");
}

function currentMonth() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
  }).format(new Date());
}

export default function RentAccrualManagement({
  companyId,
}: {
  companyId: string;
}) {
  const [supabase] = useState(() => createClient());

  const [accruals, setAccruals] = useState<Accrual[]>([]);
  const [leases, setLeases] = useState<Lease[]>([]);
  const [properties, setProperties] = useState<NamedRecord[]>([]);
  const [tenants, setTenants] = useState<NamedRecord[]>([]);

  const [canManage, setCanManage] = useState(false);
  const [canPost, setCanPost] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const operationBusy = useRef(false);
  const uncertainWrite = useRef(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [reviewLoaded, setReviewLoaded] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reload, setReload] = useState(0);

  const [showForm, setShowForm] = useState(false);
  const [leaseId, setLeaseId] = useState("");
  const [period, setPeriod] = useState(currentMonth);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [monthFilter, setMonthFilter] = useState("");
  const [currencyFilter, setCurrencyFilter] = useState("all");

  const [cancelId, setCancelId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError("");
      setCanManage(false);
      setCanPost(false);
      setAccruals([]);
      setLeases([]);
      setProperties([]);
      setTenants([]);
      setShowForm(false);
      setCancelId(null);

      try {
        const [
          accrualRows, leaseRows, propertyRows, tenantRows,
          managePermission, postPermission,
        ] = await Promise.all([
          loadCompleteFinanceRows<Accrual>((from, to) => supabase
            .from("rent_accruals")
            .select("id,company_id,lease_id,accrual_code,period_start,period_end,accrual_date,due_date,currency,net_amount,vat_amount,gross_amount,status", { count: "exact" })
            .eq("company_id", companyId)
            .order("period_start", { ascending: false })
            .order("id").range(from, to)),
          loadCompleteFinanceRows<Lease>((from, to) => supabase
            .from("lease_contracts")
            .select("id,company_id,contract_code,property_id,tenant_id,monthly_rent,currency,status", { count: "exact" })
            .eq("company_id", companyId)
            .order("contract_code").order("id").range(from, to)),
          loadCompleteFinanceRows<NamedRecord>((from, to) => supabase
            .from("properties")
            .select("id,company_id,name", { count: "exact" })
            .eq("company_id", companyId).order("id").range(from, to)),
          loadCompleteFinanceRows<NamedRecord>((from, to) => supabase
            .from("tenants")
            .select("id,company_id,name", { count: "exact" })
            .eq("company_id", companyId).order("id").range(from, to)),
          supabase.rpc("can_manage_rent_accruals", { p_company_id: companyId }),
          supabase.rpc("can_post_rent_accruals", { p_company_id: companyId }),
        ]);

        if (cancelled) return;
        if (managePermission.error || postPermission.error) {
          throw new Error("Kira tahakkuk yetkileri doğrulanamadı.");
        }
        assertRentCompanyRecords(accrualRows, companyId);
        validateRentalAccrualRows(accrualRows);
        assertRentCompanyRecords(leaseRows, companyId);
        assertRentCompanyRecords(propertyRows, companyId);
        assertRentCompanyRecords(tenantRows, companyId);
        assertRentLeaseRelations(leaseRows, propertyRows, tenantRows);
        const leaseMap = new Map(leaseRows.map((row) => [row.id, row]));
        if (accrualRows.some((row) =>
          !leaseMap.has(row.lease_id) ||
          leaseMap.get(row.lease_id)?.currency !== row.currency)) {
          throw new Error("Kira tahakkukunun sözleşme veya para birimi doğrulanamadı.");
        }
        setAccruals(accrualRows);
        setLeases(leaseRows);
        setProperties(propertyRows);
        setTenants(tenantRows);
        setCanManage(managePermission.data === true);
        setCanPost(postPermission.data === true);
        if (uncertainWrite.current) setReviewLoaded(true);

      } catch {
        if (!cancelled) {
          setError("Tahakkuk bilgileri yüklenemedi.");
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

    const property =
      properties.find((p) => p.id === lease.property_id)?.name;

    const tenant =
      tenants.find((t) => t.id === lease.tenant_id)?.name;

    return [
      lease.contract_code,
      property,
      tenant,
    ].filter(Boolean).join(" — ");
  }

  async function createAccrual() {
    if (!canManage || saving || loading || operationBusy.current || uncertainWrite.current) return;

    setError("");
    setMessage("");

    if (!leaseId || !period) {
      setError("Sözleşme ve tahakkuk dönemi seçilmelidir.");
      return;
    }

    operationBusy.current = true;
    setSaving(true);

    try {
      const { data, error } = await supabase.rpc(
        "create_rent_accrual",
        {
          p_company_id: companyId,
          p_lease_id: leaseId,
          p_period_start: period + "-01",
        }
      );

      if (error) {
        setError(error.message);
        return;
      }

      requireRentOperationReceipt(data);
      setMessage("Taslak kira tahakkuku oluşturuldu.");
      setShowForm(false);
      setReload((r) => r + 1);

    } catch {
      uncertainWrite.current = true;
      setNeedsReview(true);
      setReviewLoaded(false);
      setError("İşlem yanıtı belirsiz. Kayıtları yenileyip tahakkuku kontrol etmeden yeniden göndermeyin.");
    } finally {
      operationBusy.current = false;
      setSaving(false);
    }
  }

  async function postAccrual(id: string) {
    if (!canPost || saving || loading || operationBusy.current || uncertainWrite.current) return;

    if (!window.confirm(
      "Tahakkuk onaylanarak kesinleşmiş alacak kaydına dönüştürülecek. Onaylıyor musunuz?"
    )) return;

    operationBusy.current = true;
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const { data, error } = await supabase.rpc(
        "post_rent_accrual",
        {
          p_company_id: companyId,
          p_accrual_id: id,
        }
      );

      if (error) {
        setError(error.message);
        return;
      }

      requireRentOperationReceipt(data);
      setMessage("Kira tahakkuku onaylandı.");
      setReload((r) => r + 1);

    } catch {
      uncertainWrite.current = true;
      setNeedsReview(true);
      setReviewLoaded(false);
      setError("İşlem yanıtı belirsiz. Kayıtları yenileyip tahakkuku kontrol etmeden yeniden göndermeyin.");
    } finally {
      operationBusy.current = false;
      setSaving(false);
    }
  }

  async function cancelAccrual() {
    if (!canManage || !cancelId || saving || loading || operationBusy.current || uncertainWrite.current) return;

    if (cancelReason.trim().length < 5) {
      setError("İptal gerekçesi belirtilmelidir.");
      return;
    }

    if (!window.confirm("Taslak tahakkuk iptal edilsin mi?")) {
      return;
    }

    operationBusy.current = true;
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const { data, error } = await supabase.rpc(
        "cancel_rent_accrual",
        {
          p_company_id: companyId,
          p_accrual_id: cancelId,
          p_reason: cancelReason.trim(),
        }
      );

      if (error) {
        setError(error.message);
        return;
      }

      requireRentOperationReceipt(data);
      setMessage("Taslak tahakkuk iptal edildi.");
      setCancelId(null);
      setReload((r) => r + 1);

    } catch {
      uncertainWrite.current = true;
      setNeedsReview(true);
      setReviewLoaded(false);
      setError("İşlem yanıtı belirsiz. Kayıtları yenileyip tahakkuku kontrol etmeden yeniden göndermeyin.");
    } finally {
      operationBusy.current = false;
      setSaving(false);
    }
  }

  const activeLeases = leases.filter(
    (l) => l.status === "active"
  );

  const filtered = accruals.filter((a) => {
    const text = `${a.accrual_code} ${leaseLabel(a.lease_id)}`;

    return (
      (statusFilter === "all" || a.status === statusFilter) &&
      (currencyFilter === "all" || a.currency === currencyFilter) &&
      (!monthFilter || a.period_start.startsWith(monthFilter)) &&
      text.toLocaleLowerCase("tr-TR").includes(
        search.toLocaleLowerCase("tr-TR")
      )
    );
  });

  const posted = filtered.filter(
    (a) => a.status === "posted"
  );

  const drafts = filtered.filter(
    (a) => a.status === "draft"
  );

  function totals(
    records: Accrual[],
    field: "net_amount" | "vat_amount" | "gross_amount"
  ) {
    const result: Record<string, number> = {};

    records.forEach((a) => {
      result[a.currency] =
        (result[a.currency] || 0) + Number(a[field]);
    });

    return Object.entries(result);
  }

  const summaryCards = [
    {
      label: "Onaylı Net Kira",
      values: totals(posted, "net_amount"),
    },
    {
      label: "Onaylı KDV",
      values: totals(posted, "vat_amount"),
    },
    {
      label: "Onaylı Toplam Tahakkuk",
      values: totals(posted, "gross_amount"),
    },
    {
      label: "Onay Bekleyen Tahakkuk",
      values: totals(drafts, "gross_amount"),
    },
  ];

  return (
    <div className="bg-[#111E31] rounded-xl p-6 text-white space-y-6">

      <div className="flex justify-between items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#B99755]">
            Kira Tahakkukları
          </h2>
          <p className="text-sm text-gray-400">
            Dönemsel kira borçları ve mali onay yönetimi
          </p>
        </div>

        {canManage && (
          <button
            className={buttonClass}
            disabled={loading || saving}
            onClick={() => {
              setShowForm(true);
              setCancelId(null);
              setLeaseId("");
              setPeriod(currentMonth());
              setError("");
              setMessage("");
            }}
          >
            + Yeni Tahakkuk
          </button>
        )}
      </div>

      {error && (
        <div className="bg-red-900/30 text-red-300 p-4 rounded-lg">
          {error}
        </div>
      )}

      {needsReview && (
        <div role="alert" className="rounded-lg border border-amber-500 bg-amber-950/30 p-4 space-y-2">
          <p>Önceki tahakkuk işleminin sonucu belirsiz. Aynı işlemi tekrar göndermeyin.</p>
          <button type="button" className={buttonClass}
            disabled={saving || loading}
            onClick={() => {
              setReviewLoaded(false);
              setReload((r) => r + 1);
            }}>
            Tahakkuk kayıtlarını yeniden yükle
          </button>
          {reviewLoaded && !loading && !error && (
            <button type="button"
              className="ml-2 rounded-lg border border-amber-400 px-4 py-2"
              onClick={() => {
                uncertainWrite.current = false;
                setNeedsReview(false);
                setReviewLoaded(false);
                setError("");
              }}>
              Yenilenen tahakkukları kontrol ettim
            </button>
          )}
        </div>
      )}

      {message && (
        <div className="bg-green-900/30 text-green-300 p-4 rounded-lg">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {summaryCards.map((card) => (
          <div
            key={card.label}
            className="bg-[#0B1424] rounded-xl p-5"
          >
            <p className="text-sm text-gray-400">
              {card.label}
            </p>

            {loading ? (
              <p className="text-xl mt-2">—</p>
            ) : card.values.length === 0 ? (
              <p className="text-xl text-[#B99755] mt-2">
                Kayıt yok
              </p>
            ) : (
              card.values.map(([currency, amount]) => (
                <p
                  key={currency}
                  className="text-xl font-bold text-[#B99755] mt-2"
                >
                  {money(amount, currency)}
                </p>
              ))
            )}
          </div>
        ))}
      </div>

      <p className="text-xs text-gray-400">
        Özetler seçili filtrelere göre hesaplanır.
        Tahakkuk tutarı tahsil edilen para veya kalan
        alacak anlamına gelmez.
      </p>

      {showForm && canManage && (
        <div className="bg-[#0B1424] rounded-xl p-5 space-y-4">

          <h3 className="font-bold text-[#B99755]">
            Yeni Kira Tahakkuku
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

            <div>
              <label className="block text-sm text-gray-400 mb-2">
                Aktif Kira Sözleşmesi
              </label>

              <select
                className={inputClass}
                value={leaseId}
                disabled={saving}
                onChange={(e) => setLeaseId(e.target.value)}
              >
                <option value="">Sözleşme seçiniz</option>

                {activeLeases.map((lease) => (
                  <option key={lease.id} value={lease.id}>
                    {leaseLabel(lease.id)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm text-gray-400 mb-2">
                Dönem Başlangıcı
              </label>

              <input
                type="month"
                value={period}
                max={currentMonth()}
                disabled={saving}
                onChange={(e) => setPeriod(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <p className="text-sm text-gray-400">
            Kira bedeli, KDV, ödeme periyodu ve vade
            sözleşmeden otomatik hesaplanacaktır.
          </p>

          <div className="flex justify-end gap-3">
            <button
              disabled={saving}
              onClick={() => setShowForm(false)}
              className="border border-gray-700 rounded-lg px-4 py-3"
            >
              Vazgeç
            </button>

            <button
              disabled={saving || !leaseId || !period}
              onClick={createAccrual}
              className={buttonClass}
            >
              {saving ? "İşleniyor..." : "Tahakkuk Oluştur"}
            </button>
          </div>
        </div>
      )}

      {cancelId && canManage && (
        <div className="bg-[#0B1424] border border-red-900 rounded-xl p-5 space-y-4">
          <h3 className="font-bold text-red-400">
            Taslak Tahakkuk İptali
          </h3>

          <textarea
            className={inputClass}
            placeholder="İptal gerekçesi"
            value={cancelReason}
            disabled={saving}
            onChange={(e) => setCancelReason(e.target.value)}
          />

          <div className="flex justify-end gap-3">
            <button
              disabled={saving}
              onClick={() => setCancelId(null)}
              className="border border-gray-700 rounded-lg px-4 py-3"
            >
              Vazgeç
            </button>

            <button
              disabled={saving}
              onClick={cancelAccrual}
              className="bg-red-800 rounded-lg px-4 py-3 disabled:opacity-50"
            >
              Tahakkuku İptal Et
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">

        <input
          className={inputClass}
          placeholder="Sözleşme veya kiracı ara..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <input
          type="month"
          className={inputClass}
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
        />

        <select
          className={inputClass}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">Tüm Durumlar</option>

          {Object.entries(statusNames).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>

        <select
          className={inputClass}
          value={currencyFilter}
          onChange={(e) => setCurrencyFilter(e.target.value)}
        >
          <option value="all">Tüm Para Birimleri</option>
          <option value="TRY">Türk Lirası</option>
          <option value="USD">Amerikan Doları</option>
          <option value="EUR">Euro</option>
        </select>

      </div>

      <button
        className="text-sm text-[#B99755]"
        onClick={() => {
          setSearch("");
          setMonthFilter("");
          setStatusFilter("all");
          setCurrencyFilter("all");
        }}
      >
        Filtreleri Temizle
      </button>

      <div className="overflow-x-auto">

        <table className="w-full text-sm text-left">

          <thead className="bg-[#0B1424] text-gray-400">
            <tr>
              {[
                "Sözleşme",
                "Dönem",
                "Vade",
                "Net Kira",
                "KDV",
                "Toplam",
                "Durum",
                "İşlem",
              ].map((label) => (
                <th key={label} className="p-3">
                  {label}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>

            {filtered.map((a) => (
              <tr
                key={a.id}
                className="border-b border-gray-800"
              >
                <td className="p-3">
                  {leaseLabel(a.lease_id)}
                  <p className="text-xs text-gray-500 break-all mt-1">
                    {a.accrual_code}
                  </p>
                </td>

                <td className="p-3 whitespace-nowrap">
                  {dateLabel(a.period_start)}
                  <p className="text-xs text-gray-400">
                    {dateLabel(a.period_end)}
                  </p>
                </td>

                <td className="p-3 whitespace-nowrap">
                  {dateLabel(a.due_date)}
                </td>

                <td className="p-3 whitespace-nowrap">
                  {money(a.net_amount, a.currency)}
                </td>

                <td className="p-3 whitespace-nowrap">
                  {money(a.vat_amount, a.currency)}
                </td>

                <td className="p-3 font-bold text-[#B99755] whitespace-nowrap">
                  {money(a.gross_amount, a.currency)}
                </td>

                <td className={`p-3 ${
                  a.status === "posted"
                    ? "text-green-400"
                    : a.status === "cancelled"
                    ? "text-red-400"
                    : "text-yellow-400"
                }`}>
                  {statusNames[a.status]}
                </td>

                <td className="p-3">
                  {a.status === "draft" && (
                    <div className="flex gap-3">

                      {canPost && (
                        <button
                          disabled={saving}
                          className="text-green-400"
                          onClick={() => postAccrual(a.id)}
                        >
                          Onayla
                        </button>
                      )}

                      {canManage && (
                        <button
                          disabled={saving}
                          className="text-red-400"
                          onClick={() => {
                            setCancelId(a.id);
                            setCancelReason("");
                            setShowForm(false);
                            setError("");
                            setMessage("");
                          }}
                        >
                          İptal
                        </button>
                      )}

                    </div>
                  )}
                </td>
              </tr>
            ))}

            {filtered.length === 0 && (
              <tr>
                <td
                  colSpan={8}
                  className="p-8 text-center text-gray-400"
                >
                  {loading
                    ? "Tahakkuklar yükleniyor..."
                    : error
                    ? "Tahakkuk bilgilerini kontrol ediniz."
                    : "Tahakkuk kaydı bulunamadı."}
                </td>
              </tr>
            )}

          </tbody>
        </table>
      </div>

    </div>
  );
}
