"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "../lib/supabase/client";
import { loadCompleteFinanceRows } from "../lib/finance-pagination";
import { assertRentCompanyRecords, assertRentLeaseRelations } from "../lib/rent-company-scope";
import { requireRentOperationReceipt } from "../lib/rent-collection-operation-validation";
import { validateRentIncreaseRows } from "../lib/rental-ledger-validation";
import MoneyInput, { parseMoney } from "./MoneyInput";

type Lease = {
  id: string;
  company_id: string;
  contract_code: string;
  property_id: string;
  tenant_id: string;
  monthly_rent: number;
  currency: string;
  status: string;
  next_increase_date: string | null;
};

type Increase = {
  id: string;
  company_id: string;
  lease_id: string;
  increase_code: string;
  effective_date: string;
  previous_rent: number;
  new_rent: number;
  increase_rate: number;
  currency: string;
  increase_type: string;
  reference_rate: number | null;
  next_increase_date: string | null;
  status: string;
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
  cpi: "TÜFE",
  fixed: "Sabit Oran",
  manual: "Manuel Artış",
  court_decision: "Mahkeme Kararı",
  mutual_agreement: "Karşılıklı Anlaşma",
};

const statuses: Record<string, string> = {
  draft: "Taslak",
  approved: "Onaylandı",
  applied: "Uygulandı",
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

function dateLabel(value: string | null) {
  return value ? value.split("-").reverse().join(".") : "—";
}

function rateLabel(value: number) {
  return "%" + Number(value).toLocaleString("tr-TR", {
    maximumFractionDigits: 4,
  });
}

export default function RentIncreaseManagement({
  companyId,
}: {
  companyId: string;
}) {

  const [supabase] = useState(() => createClient());

  const [leases, setLeases] = useState<Lease[]>([]);
  const [increases, setIncreases] = useState<Increase[]>([]);
  const [properties, setProperties] = useState<NamedRecord[]>([]);
  const [tenants, setTenants] = useState<NamedRecord[]>([]);

  const [canManage, setCanManage] = useState(false);
  const [canApprove, setCanApprove] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const writeBusy = useRef(false);
  const uncertainWrite = useRef(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [reviewLoaded, setReviewLoaded] = useState(false);
  const [reload, setReload] = useState(0);

  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [leaseId, setLeaseId] = useState("");
  const [effectiveDate, setEffectiveDate] = useState("");
  const [newRent, setNewRent] = useState("");
  const [increaseType, setIncreaseType] = useState("cpi");
  const [referenceRate, setReferenceRate] = useState("");
  const [nextIncreaseDate, setNextIncreaseDate] = useState("");
  const [sourceReference, setSourceReference] = useState("");
  const [description, setDescription] = useState("");

  const [cancelId, setCancelId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [monthFilter, setMonthFilter] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setLoadError("");
      setLeases([]);
      setIncreases([]);
      setProperties([]);
      setTenants([]);
      setCanManage(false);
      setCanApprove(false);
      setShowForm(false);
      setCancelId(null);

      try {
        const [
          leaseRows, increaseRows, propertyRows, tenantRows,
          managePermission, approvePermission,
        ] = await Promise.all([
          loadCompleteFinanceRows<Lease>((from, to) => supabase
            .from("lease_contracts")
            .select("id,company_id,contract_code,property_id,tenant_id,monthly_rent,currency,status,next_increase_date", { count: "exact" })
            .eq("company_id", companyId).order("id").range(from, to)),
          loadCompleteFinanceRows<Increase>((from, to) => supabase
            .from("rent_increases")
            .select("id,company_id,lease_id,increase_code,effective_date,previous_rent,new_rent,increase_rate,currency,increase_type,reference_rate,next_increase_date,status", { count: "exact" })
            .eq("company_id", companyId)
            .order("effective_date", { ascending: false })
            .order("id").range(from, to)),
          loadCompleteFinanceRows<NamedRecord>((from, to) => supabase
            .from("properties")
            .select("id,company_id,name", { count: "exact" })
            .eq("company_id", companyId).order("id").range(from, to)),
          loadCompleteFinanceRows<NamedRecord>((from, to) => supabase
            .from("tenants")
            .select("id,company_id,name", { count: "exact" })
            .eq("company_id", companyId).order("id").range(from, to)),
          supabase.rpc("can_manage_rent_increases", { p_company_id: companyId }),
          supabase.rpc("can_approve_rent_increases", { p_company_id: companyId }),
        ]);

        if (cancelled) return;
        if (managePermission.error || approvePermission.error) {
          throw new Error("Kira artış yetkileri doğrulanamadı.");
        }
        assertRentCompanyRecords(leaseRows, companyId);
        assertRentCompanyRecords(increaseRows, companyId);
        validateRentIncreaseRows(increaseRows);
        assertRentCompanyRecords(propertyRows, companyId);
        assertRentCompanyRecords(tenantRows, companyId);
        assertRentLeaseRelations(leaseRows, propertyRows, tenantRows);
        const leaseMap = new Map(leaseRows.map((row) => [row.id, row]));
        if (increaseRows.some((row) =>
          !leaseMap.has(row.lease_id) ||
          leaseMap.get(row.lease_id)?.currency !== row.currency)) {
          throw new Error("Kira artışının sözleşme veya para birimi doğrulanamadı.");
        }

        setLeases(leaseRows);
        setIncreases(increaseRows);
        setProperties(propertyRows);
        setTenants(tenantRows);
        setCanManage(managePermission.data === true);
        setCanApprove(approvePermission.data === true);
        if (uncertainWrite.current) setReviewLoaded(true);

      } catch (e) {

        if (!cancelled) {
          setLoadError(
            e instanceof Error
              ? e.message
              : "Kira artış bilgileri yüklenemedi."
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

  const selectedLease = leases.find((l) => l.id === leaseId);

  const parsedRent = parseMoney(newRent);

  const currentRent = Number(selectedLease?.monthly_rent || 0);

  const calculatedRate =
    parsedRent !== null && currentRent > 0
      ? (parsedRent - currentRent) / currentRent * 100
      : 0;

  const pendingLeaseIds = new Set(
    increases.filter((i) =>
      ["draft", "approved"].includes(i.status)
    ).map((i) => i.lease_id)
  );

  const eligibleLeases = leases.filter((l) =>
    l.status === "active" && !pendingLeaseIds.has(l.id)
  );

  function closeForms() {
    setShowForm(false);
    setCancelId(null);
  }

  function openForm() {
    closeForms();
    setShowForm(true);
    setLeaseId("");
    setEffectiveDate("");
    setNewRent("");
    setIncreaseType("cpi");
    setReferenceRate("");
    setNextIncreaseDate("");
    setSourceReference("");
    setDescription("");
    setError("");
    setMessage("");
  }

  function parseRate() {
    if (!referenceRate.trim()) return null;

    const normalized = referenceRate.trim().replace(",", ".");

    if (!/^\d+(\.\d{1,4})?$/.test(normalized)) {
      return NaN;
    }

    return Number(normalized);
  }

  function calculateRent() {
    const rate = parseRate();

    if (!selectedLease || rate === null ||
        !Number.isFinite(rate) || rate <= 0) {
      setError("Geçerli sözleşme ve artış oranı giriniz.");
      return;
    }

    setError("");

    setNewRent(
      (currentRent * (1 + rate / 100)).toLocaleString("tr-TR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    );
  }

  async function runOperation(
    operation: () => PromiseLike<{
      error: { message: string } | null;
      data: unknown;
    }>,
    success: string
  ) {

    if (writeBusy.current || uncertainWrite.current || saving || loading || loadError) return;
    writeBusy.current = true;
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
      uncertainWrite.current = true;
      setNeedsReview(true);
      setReviewLoaded(false);
      setError("Artış işleminin sonucu belirsiz. Yeni işlem göndermeden önce kayıtları yenileyip kontrol edin.");
    } finally {
      writeBusy.current = false;
      setSaving(false);
    }
  }

  async function createIncrease() {

    if (!canManage) return;

    const rate = parseRate();

    if (!selectedLease || !effectiveDate ||
        parsedRent === null || parsedRent <= currentRent) {
      setError("Sözleşme, artış tarihi ve yeni kira bedelini kontrol ediniz.");
      return;
    }

    if (!effectiveDate.endsWith("-01")) {
      setError("Artış tarihi ayın ilk günü olmalıdır.");
      return;
    }

    if (rate !== null &&
        (!Number.isFinite(rate) || rate < 0 || rate > 99999.9999)) {
      setError("Referans oranı geçersiz.");
      return;
    }

    if (["cpi", "fixed"].includes(increaseType) && rate === null) {
      setError("Referans artış oranını giriniz.");
      return;
    }

    if (nextIncreaseDate && nextIncreaseDate <= effectiveDate) {
      setError("Sonraki artış tarihi yürürlük tarihinden sonra olmalıdır.");
      return;
    }

    await runOperation(
      () => supabase.rpc("create_rent_increase", {
        p_company_id: companyId,
        p_lease_id: leaseId,
        p_effective_date: effectiveDate,
        p_new_rent: parsedRent,
        p_increase_type: increaseType,
        p_reference_rate: rate,
        p_next_increase_date: nextIncreaseDate || null,
        p_source_reference: sourceReference.trim() || null,
        p_description: description.trim() || null,
      }),
      "Kira artışı taslak olarak oluşturuldu."
    );
  }

  async function approveIncrease(id: string) {

    if (!canApprove) return;

    if (!window.confirm("Kira artışı mali olarak onaylansın mı?")) {
      return;
    }

    await runOperation(
      () => supabase.rpc("approve_rent_increase", {
        p_company_id: companyId,
        p_increase_id: id,
      }),
      "Kira artışı onaylandı."
    );
  }

  async function applyIncrease(id: string) {

    if (!canApprove) return;

    if (!window.confirm(
      "Yeni kira bedeli sözleşmeye uygulansın mı? Geçmiş tahakkuklar değişmeyecektir."
    )) {
      return;
    }

    await runOperation(
      () => supabase.rpc("apply_rent_increase", {
        p_company_id: companyId,
        p_increase_id: id,
      }),
      "Yeni kira bedeli sözleşmeye uygulandı."
    );
  }

  async function cancelIncrease() {

    if (!canManage || !cancelId) return;

    if (cancelReason.trim().length < 5) {
      setError("İptal gerekçesi giriniz.");
      return;
    }

    await runOperation(
      () => supabase.rpc("cancel_rent_increase", {
        p_company_id: companyId,
        p_increase_id: cancelId,
        p_reason: cancelReason.trim(),
      }),
      "Kira artışı iptal edildi."
    );
  }

  const filtered = increases.filter((i) =>
    (statusFilter === "all" || i.status === statusFilter) &&
    (!monthFilter || i.effective_date.startsWith(monthFilter)) &&
    `${i.increase_code} ${leaseLabel(i.lease_id)}`
      .toLocaleLowerCase("tr-TR")
      .includes(search.toLocaleLowerCase("tr-TR"))
  );

  const currencies = Array.from(
    new Set(increases.map((i) => i.currency))
  );

  const upcoming = leases.filter((l) =>
    l.status === "active" &&
    l.next_increase_date &&
    !pendingLeaseIds.has(l.id)
  ).sort((a, b) =>
    (a.next_increase_date || "").localeCompare(
      b.next_increase_date || ""
    )
  );

  return (
    <div className="bg-[#111E31] rounded-xl p-6 text-white space-y-6">

      <div className="flex justify-between items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#B99755]">
            Kira Artışları
          </h2>
          <p className="text-sm text-gray-400">
            Artış planlama, onay ve sözleşme güncelleme
          </p>
        </div>

        {canManage && (
          <button className={buttonClass}
            disabled={loading || saving || !!loadError}
            onClick={openForm}>
            + Yeni Kira Artışı
          </button>
        )}
      </div>

      {(error || loadError) && (
        <div className="bg-red-900/30 text-red-300 p-4 rounded-lg">
          {loadError || error}
        </div>
      )}

      {needsReview && (
        <div role="alert" className="space-y-2 rounded-lg border border-amber-500 p-4">
          <p>Kira artışının sonucu belirsiz. Aynı artışı, onayı veya uygulamayı yeniden göndermeyin.</p>
          <button type="button" className={buttonClass}
            disabled={loading || saving}
            onClick={() => {
              setReviewLoaded(false);
              setReload((r) => r + 1);
            }}>
            Kira artış kayıtlarını yeniden yükle
          </button>
          {reviewLoaded && !loadError && !loading && (
            <button type="button" className="ml-2 rounded-lg border border-amber-400 px-3 py-2"
              onClick={() => {
                uncertainWrite.current = false;
                setNeedsReview(false);
                setReviewLoaded(false);
                setError("");
              }}>
              Yenilenen artış kayıtlarını kontrol ettim
            </button>
          )}
        </div>
      )}
      {message && (
        <div className="bg-green-900/30 text-green-300 p-4 rounded-lg">
          {message}
        </div>
      )}

      <button className="text-sm text-[#B99755]"
        disabled={saving || loading}
        onClick={() => setReload((r) => r + 1)}>
        Kayıtları Yenile
      </button>

      {!loading && !loadError && (
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">

          {[
            ["Taslak Artış", "draft"],
            ["Onaylı Artış", "approved"],
            ["Uygulanan Artış", "applied"],
            ["İptal Edilen", "cancelled"],
          ].map(([label, status]) => (
            <div key={status}
              className="bg-[#0B1424] rounded-xl p-5">
              <p className="text-sm text-gray-400">{label}</p>
              <p className="text-2xl font-bold text-[#B99755] mt-2">
                {increases.filter((i) => i.status === status).length}
              </p>
            </div>
          ))}

        </div>
      )}

      {!loading && !loadError && currencies.map((currency) => {

        const pending = increases.filter((i) =>
          i.currency === currency && i.status === "approved"
        );

        const difference = pending.reduce(
          (sum, i) =>
            sum + Number(i.new_rent) - Number(i.previous_rent),
          0
        );

        return (
          <div key={currency}
            className="grid grid-cols-1 md:grid-cols-2 gap-4">

            <div className="bg-[#0B1424] rounded-xl p-5">
              <p className="text-sm text-gray-400">
                Onaylı Aylık Kira Artışı
              </p>
              <p className="text-xl font-bold text-green-400 mt-2">
                {money(difference, currency)}
              </p>
            </div>

            <div className="bg-[#0B1424] rounded-xl p-5">
              <p className="text-sm text-gray-400">
                12 Aylık Teorik Gelir Artışı
              </p>
              <p className="text-xl font-bold text-green-400 mt-2">
                {money(difference * 12, currency)}
              </p>
            </div>

          </div>
        );
      })}

      <p className="text-xs text-gray-400">
        Özetler yüklenen kayıtlar üzerinden hesaplanır.
        12 aylık tutar, sözleşme bitişi ve KDV dikkate
        alınmadan hesaplanan teorik projeksiyondur.
      </p>

      {showForm && canManage && (
        <div className="bg-[#0B1424] rounded-xl p-5 space-y-4">

          <h3 className="font-bold text-[#B99755]">
            Yeni Kira Artışı
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

            <div>
              <label className="text-sm text-gray-400">
                Kira Sözleşmesi
              </label>
              <select className={inputClass}
                value={leaseId}
                disabled={saving}
                onChange={(e) => {
                  const lease = leases.find(
                    (l) => l.id === e.target.value
                  );

                  setLeaseId(e.target.value);
                  setEffectiveDate(lease?.next_increase_date || "");
                  setNewRent("");
                  setReferenceRate("");
                }}>

                <option value="">Sözleşme seçiniz</option>

                {eligibleLeases.map((l) => (
                  <option key={l.id} value={l.id}>
                    {leaseLabel(l.id)}
                  </option>
                ))}

              </select>
            </div>

            <div>
              <label className="text-sm text-gray-400">
                Artış Yürürlük Tarihi
              </label>
              <input type="date"
                className={inputClass}
                value={effectiveDate}
                disabled={saving}
                onChange={(e) => setEffectiveDate(e.target.value)}
              />
            </div>

            <div>
              <label className="text-sm text-gray-400">
                Artış Yöntemi
              </label>
              <select className={inputClass}
                value={increaseType}
                disabled={saving}
                onChange={(e) => setIncreaseType(e.target.value)}>

                {Object.entries(methods).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}

              </select>
            </div>

            <div>
              <label className="text-sm text-gray-400">
                Referans Artış Oranı (%)
              </label>
              <input className={inputClass}
                inputMode="decimal"
                placeholder="Örn. 35,50"
                value={referenceRate}
                disabled={saving}
                onChange={(e) => setReferenceRate(e.target.value)}
              />
            </div>

            <div>
              <label className="text-sm text-gray-400">
                Yeni Aylık Kira
              </label>

              <MoneyInput
                value={newRent}
                onChange={setNewRent}
                disabled={saving}
                className={inputClass}
                placeholder="Yeni kira bedeli"
              />

              <button className="text-sm text-[#B99755] mt-2"
                disabled={saving}
                onClick={calculateRent}>
                Orandan Kira Hesapla
              </button>
            </div>

            <div>
              <label className="text-sm text-gray-400">
                Sonraki Artış Tarihi
              </label>
              <input type="date"
                className={inputClass}
                value={nextIncreaseDate}
                disabled={saving}
                onChange={(e) => setNextIncreaseDate(e.target.value)}
              />
            </div>

            <input className={inputClass}
              placeholder="Kaynak / Belge Referansı"
              value={sourceReference}
              disabled={saving}
              onChange={(e) => setSourceReference(e.target.value)}
            />

            <input className={inputClass}
              placeholder="Açıklama"
              value={description}
              disabled={saving}
              onChange={(e) => setDescription(e.target.value)}
            />

          </div>

          {selectedLease && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

              <div className="bg-[#111E31] rounded-lg p-4">
                <p className="text-sm text-gray-400">Mevcut Kira</p>
                <p className="font-bold text-xl">
                  {money(currentRent, selectedLease.currency)}
                </p>
              </div>

              <div className="bg-[#111E31] rounded-lg p-4">
                <p className="text-sm text-gray-400">Yeni Kira</p>
                <p className="font-bold text-xl text-green-400">
                  {parsedRent === null ? "—" :
                    money(parsedRent, selectedLease.currency)}
                </p>
              </div>

              <div className="bg-[#111E31] rounded-lg p-4">
                <p className="text-sm text-gray-400">Artış Oranı</p>
                <p className="font-bold text-xl text-[#B99755]">
                  {parsedRent === null ? "—" :
                    rateLabel(calculatedRate)}
                </p>
              </div>

            </div>
          )}

          <p className="text-xs text-yellow-400">
            Girilen oranlar yasal sınır veya resmî TÜFE
            doğrulamasından geçirilmemektedir.
          </p>

          <div className="flex justify-end gap-4">

            <button disabled={saving} onClick={closeForms}>
              Vazgeç
            </button>

            <button className={buttonClass}
              disabled={saving || !leaseId}
              onClick={createIncrease}>
              Artışı Kaydet
            </button>

          </div>
        </div>
      )}

      {cancelId && canManage && (
        <div className="bg-[#0B1424] rounded-xl p-5 space-y-4">

          <h3 className="font-bold text-red-400">
            Kira Artışı İptali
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
            <button className="bg-red-800 px-4 py-3 rounded-lg"
              disabled={saving}
              onClick={cancelIncrease}>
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
                "Sözleşme",
                "Yürürlük",
                "Eski Kira",
                "Yeni Kira",
                "Artış",
                "Yöntem",
                "Durum",
                "İşlem",
              ].map((h) => (
                <th key={h} className="p-3">{h}</th>
              ))}
            </tr>
          </thead>

          <tbody>

            {filtered.map((i) => (
              <tr key={i.id}
                className="border-b border-gray-800">

                <td className="p-3">{leaseLabel(i.lease_id)}</td>
                <td className="p-3">{dateLabel(i.effective_date)}</td>
                <td className="p-3">{money(i.previous_rent, i.currency)}</td>
                <td className="p-3 font-bold text-green-400">
                  {money(i.new_rent, i.currency)}
                </td>
                <td className="p-3 text-[#B99755]">
                  {rateLabel(i.increase_rate)}
                </td>
                <td className="p-3">{methods[i.increase_type]}</td>
                <td className="p-3">{statuses[i.status]}</td>

                <td className="p-3">
                  <div className="flex gap-3">

                    {i.status === "draft" && canApprove && (
                      <button className="text-green-400"
                        disabled={saving}
                        onClick={() => approveIncrease(i.id)}>
                        Onayla
                      </button>
                    )}

                    {i.status === "approved" && canApprove && (
                      <button className="text-[#B99755] disabled:opacity-40"
                        disabled={saving || i.effective_date > today()}
                        onClick={() => applyIncrease(i.id)}>
                        {i.effective_date > today()
                          ? "Tarih Bekleniyor"
                          : "Uygula"}
                      </button>
                    )}

                    {canManage && (
                      i.status === "draft" ||
                      (i.status === "approved" && canApprove)
                    ) && (
                      <button className="text-red-400"
                        disabled={saving}
                        onClick={() => {
                          closeForms();
                          setCancelId(i.id);
                          setCancelReason("");
                          setError("");
                        }}>
                        İptal
                      </button>
                    )}

                  </div>
                </td>

              </tr>
            ))}

            {filtered.length === 0 && (
              <tr>
                <td colSpan={8}
                  className="p-8 text-center text-gray-400">
                  {loading ? "Yükleniyor..." :
                    loadError ? "Kayıtlar yüklenemedi." :
                    "Kira artışı bulunamadı."}
                </td>
              </tr>
            )}

          </tbody>
        </table>
      </div>

      {!loading && !loadError && (
        <div className="space-y-3">

          <h3 className="font-bold text-[#B99755]">
            Artış Kaydı Bekleyen Sözleşmeler
          </h3>

          <div className="overflow-x-auto">

            <table className="w-full text-sm text-left">

              <thead className="bg-[#0B1424] text-gray-400">
                <tr>
                  <th className="p-3">Sözleşme</th>
                  <th className="p-3">Mevcut Kira</th>
                  <th className="p-3">Artış Tarihi</th>
                  <th className="p-3">Durum</th>
                </tr>
              </thead>

              <tbody>

                {upcoming.map((l) => (
                  <tr key={l.id}
                    className="border-b border-gray-800">

                    <td className="p-3">{leaseLabel(l.id)}</td>
                    <td className="p-3">
                      {money(l.monthly_rent, l.currency)}
                    </td>
                    <td className="p-3">
                      {dateLabel(l.next_increase_date)}
                    </td>
                    <td className="p-3">
                      {l.next_increase_date! <= today()
                        ? <span className="text-red-400">
                            Artış tarihi geldi
                          </span>
                        : "Planlanan"}
                    </td>

                  </tr>
                ))}

                {upcoming.length === 0 && (
                  <tr>
                    <td colSpan={4}
                      className="p-6 text-center text-gray-400">
                      Tarihi belirlenmiş bekleyen sözleşme bulunmuyor.
                    </td>
                  </tr>
                )}

              </tbody>
            </table>

          </div>
        </div>
      )}

    </div>
  );
}
