
"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "../lib/supabase/client";
import { loadCompleteFinanceRows } from "../lib/finance-pagination";
import { assertRentCompanyRecords, assertRentLeaseRelations } from "../lib/rent-company-scope";
import { requireRentOperationReceipt } from "../lib/rent-collection-operation-validation";
import MoneyInput, {
  parseMoney,
  formatMoneyInput,
} from "./MoneyInput";

type Lease = {
  id: string;
  company_id: string;
  property_id: string;
  tenant_id: string;
  contract_code: string;
  monthly_rent: number;
  currency: string;
  vat_type: string;
  vat_rate: number | null;
  start_date: string;
  end_date: string | null;
  status: string;
};

type Property = {
  id: string;
  company_id: string;
  name: string;
  property_code: string;
  status: string;
  is_active: boolean;
};

type Tenant = {
  id: string;
  company_id: string;
  name: string;
  tenant_code: string;
  is_active: boolean;
};

const statusNames: Record<string, string> = {
  draft: "Taslak",
  active: "Aktif",
  expired: "Sona Ermiş",
  terminated: "Feshedilmiş",
  cancelled: "İptal",
};

const inputClass =
  "w-full bg-[#0B1424] border border-gray-700 rounded-lg p-3 text-white outline-none focus:border-[#B99755] disabled:opacity-50";

const buttonClass =
  "bg-[#B99755] text-[#0B1424] px-4 py-3 rounded-lg font-bold disabled:opacity-50";

const initialForm: Record<string, string> = {
  contract_code: "",
  property_id: "",
  tenant_id: "",
  signature_date: "",
  start_date: "",
  end_date: "",
  monthly_rent: "",
  currency: "TRY",
  vat_type: "unknown",
  vat_rate: "",
  payment_day: "",
  payment_frequency: "monthly",
  deposit_amount: "",
  deposit_currency: "TRY",
  guarantee_amount: "",
  guarantee_currency: "TRY",
  guarantee_description: "",
  next_increase_date: "",
  increase_type: "unknown",
  increase_rate: "",
  notes: "",
  source_reference: "",
};

const fields = [
  { key: "contract_code", label: "Sözleşme Kodu" },
  { key: "signature_date", label: "İmza Tarihi", type: "date" },
  { key: "start_date", label: "Başlangıç Tarihi", type: "date" },
  { key: "end_date", label: "Bitiş Tarihi", type: "date" },
  { key: "monthly_rent", label: "Aylık Kira Bedeli", type: "money" },
  { key: "vat_rate", label: "KDV Oranı (%)", type: "number" },
  { key: "payment_day", label: "Ödeme Günü (1-31)", type: "number" },
  { key: "deposit_amount", label: "Depozito Bedeli", type: "money" },
  { key: "guarantee_amount", label: "Teminat Bedeli", type: "money" },
  { key: "guarantee_description", label: "Teminat Açıklaması" },
  { key: "next_increase_date", label: "Sonraki Artış Tarihi", type: "date" },
  { key: "increase_rate", label: "Sabit Artış Oranı (%)", type: "number" },
  { key: "source_reference", label: "Bilgi Kaynağı" },
  { key: "notes", label: "Sözleşme Notları" },
];

const currencies = [
  ["TRY", "Türk Lirası"],
  ["USD", "Amerikan Doları"],
  ["EUR", "Euro"],
];

function formatMoney(value: number, currency: string) {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency,
  }).format(value);
}

export default function LeaseManagement({
  companyId,
}: {
  companyId: string;
}) {
  const [supabase] = useState(() => createClient());
  const [leases, setLeases] = useState<Lease[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const writeBusy = useRef(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [reload, setReload] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...initialForm });

  const [closingLease, setClosingLease] =
    useState<Lease | null>(null);

  const [closeAction, setCloseAction] = useState("terminated");
  const [closeDate, setCloseDate] = useState("");
  const [closeReason, setCloseReason] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError("");
      setCanManage(false);
      setLeases([]);
      setProperties([]);
      setTenants([]);
      setShowForm(false);
      setClosingLease(null);
      setEditingId(null);
      setForm({ ...initialForm });

      try {
        const [leaseRows, propertyRows, tenantRows, permission] =
          await Promise.all([
            loadCompleteFinanceRows<Lease>((from, to) => supabase
              .from("lease_contracts")
              .select(
                "id,company_id,property_id,tenant_id,contract_code,monthly_rent,currency,vat_type,vat_rate,start_date,end_date,status",
                { count: "exact" },
              )
              .eq("company_id", companyId)
              .order("start_date", { ascending: false })
              .order("id")
              .range(from, to)),
            loadCompleteFinanceRows<Property>((from, to) => supabase
              .from("properties")
              .select("id,company_id,name,property_code,status,is_active", { count: "exact" })
              .eq("company_id", companyId)
              .order("name")
              .order("id")
              .range(from, to)),
            loadCompleteFinanceRows<Tenant>((from, to) => supabase
              .from("tenants")
              .select("id,company_id,name,tenant_code,is_active", { count: "exact" })
              .eq("company_id", companyId)
              .order("name")
              .order("id")
              .range(from, to)),
            supabase.rpc("can_manage_leases", {
              p_company_id: companyId,
            }),
          ]);

        if (cancelled) return;
        if (permission.error) throw new Error(permission.error.message);
        assertRentCompanyRecords(leaseRows, companyId);
        assertRentCompanyRecords(propertyRows, companyId);
        assertRentCompanyRecords(tenantRows, companyId);
        assertRentLeaseRelations(leaseRows, propertyRows, tenantRows);

        setLeases(leaseRows);
        setProperties(propertyRows);
        setTenants(tenantRows);
        setCanManage(permission.data === true);
      } catch {
        if (!cancelled) {
          setError("Sözleşmeler yüklenemedi.");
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

  function change(key: string, value: string) {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  }

  function openNew() {
    if (!canManage || saving || loading) return;

    setError("");
    setMessage("");
    setEditingId(null);
    setClosingLease(null);
    setForm({ ...initialForm });
    setShowForm(true);
  }

  async function openEdit(lease: Lease) {
    if (!canManage || saving || lease.status !== "draft") return;

    setSaving(true);
    setError("");
    setMessage("");
    setClosingLease(null);
    setShowForm(false);

    try {
      const { data, error } = await supabase.rpc(
        "get_lease_details",
        {
          p_company_id: companyId,
          p_lease_id: lease.id,
        }
      );

      if (error || !data) {
        setError(error?.message || "Sözleşme bulunamadı.");
        return;
      }

      const next = { ...initialForm };

      Object.keys(next).forEach((key) => {
        if (
          ["monthly_rent", "deposit_amount", "guarantee_amount"]
            .includes(key)
        ) {
          next[key] = formatMoneyInput(
            data[key] == null ? null : Number(data[key])
          );
        } else {
          next[key] = data[key] == null ? "" : String(data[key]);
        }
      });

      setForm(next);
      setEditingId(lease.id);
      setShowForm(true);
    } catch {
      setError("Sözleşme detayları alınamadı.");
    } finally {
      setSaving(false);
    }
  }

  async function saveLease() {
    if (!canManage || saving || loading || writeBusy.current) return;

    setError("");
    setMessage("");

    const rent = parseMoney(form.monthly_rent);

    if (
      !form.contract_code.trim() ||
      !form.property_id ||
      !form.tenant_id ||
      !form.start_date ||
      rent === null ||
      rent <= 0
    ) {
      setError(
        "Sözleşme kodu, taşınmaz, kiracı, başlangıç tarihi ve pozitif kira bedeli zorunludur."
      );
      return;
    }

    if (form.end_date && form.end_date < form.start_date) {
      setError("Bitiş tarihi başlangıç tarihinden önce olamaz.");
      return;
    }

    const deposit = parseMoney(form.deposit_amount);
    const guarantee = parseMoney(form.guarantee_amount);

    if (
      (form.deposit_amount.trim() && deposit === null) ||
      (form.guarantee_amount.trim() && guarantee === null)
    ) {
      setError("Depozito veya teminat bedeli geçersiz.");
      return;
    }

    const vatRate =
      form.vat_rate === "" ? null : Number(form.vat_rate);

    const paymentDay =
      form.payment_day === "" ? null : Number(form.payment_day);

    const increaseRate =
      form.increase_rate === "" ? null : Number(form.increase_rate);

    if (
      vatRate !== null &&
      (!Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100)
    ) {
      setError("KDV oranı 0 ile 100 arasında olmalıdır.");
      return;
    }

    if (
      ["included", "excluded"].includes(form.vat_type) &&
      vatRate === null
    ) {
      setError("KDV oranı belirtilmelidir.");
      return;
    }

    if (
      paymentDay !== null &&
      (!Number.isInteger(paymentDay) ||
        paymentDay < 1 ||
        paymentDay > 31)
    ) {
      setError("Ödeme günü 1 ile 31 arasında olmalıdır.");
      return;
    }

    if (
      increaseRate !== null &&
      (!Number.isFinite(increaseRate) || increaseRate < 0)
    ) {
      setError("Artış oranı geçersiz.");
      return;
    }

    if (form.increase_type === "fixed" && increaseRate === null) {
      setError("Sabit artış oranı belirtilmelidir.");
      return;
    }

    const payload = {
      contract_code: form.contract_code.trim(),
      property_id: form.property_id,
      tenant_id: form.tenant_id,
      signature_date: form.signature_date || null,
      start_date: form.start_date,
      end_date: form.end_date || null,
      monthly_rent: rent,
      currency: form.currency,
      vat_type: form.vat_type,
      vat_rate: form.vat_type === "exempt" ? 0 : vatRate,
      payment_day: paymentDay,
      payment_frequency: form.payment_frequency,
      deposit_amount: deposit,
      deposit_currency:
        deposit === null ? null : form.deposit_currency,
      guarantee_amount: guarantee,
      guarantee_currency:
        guarantee === null ? null : form.guarantee_currency,
      guarantee_description:
        form.guarantee_description.trim() || null,
      next_increase_date: form.next_increase_date || null,
      increase_type: form.increase_type,
      increase_rate: increaseRate,
      notes: form.notes.trim() || null,
      source_reference: form.source_reference.trim() || null,
    };

    writeBusy.current = true;
    setSaving(true);

    try {
      const result = editingId
        ? await supabase
            .from("lease_contracts")
            .update(payload)
            .eq("company_id", companyId)
            .eq("id", editingId)
            .select("id")
            .single()
        : await supabase
            .from("lease_contracts")
            .insert({ ...payload, company_id: companyId })
            .select("id")
            .single();

      if (result.error) {
        setError(
          result.error.code === "23505"
            ? "Sözleşme kodu zaten kullanılıyor."
            : result.error.message
        );
        return;
      }

      if (!result.data || typeof result.data.id !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(result.data.id) ||
          (editingId && result.data.id !== editingId)) {
        throw new Error("Sözleşme kayıt kimliği doğrulanamadı.");
      }
      setMessage("Taslak sözleşme kaydedildi.");
      setShowForm(false);
      setReload((previous) => previous + 1);
    } catch {
      setError("Sözleşme kaydedilemedi.");
    } finally {
      writeBusy.current = false;
      setSaving(false);
    }
  }

  async function activate(lease: Lease) {
    if (!canManage || saving || writeBusy.current || lease.status !== "draft") return;

    if (
      !window.confirm(
        "Sözleşme aktifleştirilecek ve taşınmaz kirada olarak işaretlenecek. Onaylıyor musunuz?"
      )
    ) return;

    writeBusy.current = true;
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const { data, error } = await supabase.rpc("activate_lease", {
        p_company_id: companyId,
        p_lease_id: lease.id,
      });

      if (error) {
        setError(error.message);
        return;
      }

      requireRentOperationReceipt(data);
      setMessage("Sözleşme aktifleştirildi.");
      setReload((previous) => previous + 1);
    } catch {
      setError("Aktifleştirme yanıtı belirsiz. Aynı işlemi tekrarlamadan önce sözleşme durumunu yenileyin.");
    } finally {
      writeBusy.current = false;
      setSaving(false);
    }
  }

  function openClose(lease: Lease) {
    if (!canManage || saving) return;

    setShowForm(false);
    setError("");
    setMessage("");
    setClosingLease(lease);
    setCloseAction(
      lease.status === "draft" ? "cancelled" : "terminated"
    );
    setCloseDate(
      new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Europe/Istanbul",
      }).format(new Date())
    );
    setCloseReason("");
  }

  async function closeLease() {
    if (!closingLease || !canManage || saving || writeBusy.current) return;

    if (closeReason.trim().length < 5) {
      setError("İşlem gerekçesi belirtilmelidir.");
      return;
    }

    if (closeAction !== "cancelled" && !closeDate) {
      setError("Kapanış tarihi belirtilmelidir.");
      return;
    }

    if (!window.confirm("Sözleşme kapatılsın mı?")) return;

    writeBusy.current = true;
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const { data, error } = await supabase.rpc("close_lease", {
        p_company_id: companyId,
        p_lease_id: closingLease.id,
        p_action: closeAction,
        p_date: closeAction === "cancelled" ? null : closeDate,
        p_reason: closeReason.trim(),
      });

      if (error) {
        setError(error.message);
        return;
      }

      requireRentOperationReceipt(data);
      setMessage("Sözleşme kapatıldı.");
      setClosingLease(null);
      setReload((previous) => previous + 1);
    } catch {
      setError("Kapatma yanıtı belirsiz. Yeniden denemeden önce sözleşme durumunu kontrol edin.");
    } finally {
      writeBusy.current = false;
      setSaving(false);
    }
  }

  const activeLeases = leases.filter(
    (lease) => lease.status === "active"
  );

  const rent = parseMoney(form.monthly_rent);
  const rate = form.vat_rate === "" ? null : Number(form.vat_rate);

  let netRent: number | null = null;
  let vatAmount: number | null = null;
  let grossRent: number | null = null;

  if (rent !== null) {
    if (form.vat_type === "exempt") {
      netRent = rent;
      vatAmount = 0;
      grossRent = rent;
    } else if (
      rate !== null &&
      Number.isFinite(rate) &&
      rate >= 0 &&
      rate <= 100
    ) {
      if (form.vat_type === "excluded") {
        netRent = rent;
        vatAmount = rent * rate / 100;
        grossRent = rent + vatAmount;
      } else if (form.vat_type === "included") {
        grossRent = rent;
        netRent = rent / (1 + rate / 100);
        vatAmount = rent - netRent;
      }
    }
  }

  const propertyName = (id: string) =>
    properties.find((p) => p.id === id)?.name ||
    "Bilgiye erişilemiyor";

  const tenantName = (id: string) =>
    tenants.find((t) => t.id === id)?.name ||
    "Bilgiye erişilemiyor";

  const filtered = leases.filter((lease) => {
    const text = `${lease.contract_code} ${propertyName(
      lease.property_id
    )} ${tenantName(lease.tenant_id)}`;

    return (
      (statusFilter === "all" || lease.status === statusFilter) &&
      text.toLocaleLowerCase("tr-TR").includes(
        search.toLocaleLowerCase("tr-TR")
      )
    );
  });

  function selectField(
    key: string,
    label: string,
    options: string[][]
  ) {
    return (
      <div key={key}>
        <label className="block text-sm text-gray-400 mb-2">
          {label}
        </label>

        <select
          value={form[key]}
          disabled={saving}
          onChange={(e) => change(key, e.target.value)}
          className={inputClass}
        >
          {options.map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <div className="bg-[#111E31] rounded-xl p-6 text-white space-y-6">
      <div className="flex justify-between items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#B99755]">
            Kira Sözleşmeleri
          </h2>
          <p className="text-sm text-gray-400">
            Sözleşme ve kira koşulları yönetimi
          </p>
        </div>

        {canManage && (
          <button
            className={buttonClass}
            disabled={saving || loading}
            onClick={openNew}
          >
            + Yeni Sözleşme
          </button>
        )}
      </div>

      {error && (
        <div className="bg-red-900/30 text-red-300 p-4 rounded-lg">
          {error}
        </div>
      )}

      {message && (
        <div className="bg-green-900/30 text-green-300 p-4 rounded-lg">
          {message}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          ["Toplam Sözleşme", leases.length],
          ["Aktif Sözleşme", activeLeases.length],
          ["Taslak", leases.filter((l) => l.status === "draft").length],
          ["Kapalı Sözleşme", leases.filter(
            (l) => !["active", "draft"].includes(l.status)
          ).length],
        ].map(([label, value]) => (
          <div
            key={label}
            className="bg-[#0B1424] rounded-xl p-5"
          >
            <p className="text-sm text-gray-400">{label}</p>
            <p className="text-3xl text-[#B99755] font-bold mt-2">
              {loading || error && leases.length === 0 ? "—" : value}
            </p>
          </div>
        ))}
      </div>

      {showForm && canManage && (
        <div className="bg-[#0B1424] rounded-xl p-5 space-y-5">
          <h3 className="text-lg font-bold text-[#B99755]">
            {editingId ? "Taslak Düzenle" : "Yeni Sözleşme"}
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {selectField("property_id", "Taşınmaz", [
              ["", "Taşınmaz seçiniz"],
              ...properties
                .filter((p) =>
                  p.id === form.property_id ||
                  (p.is_active && ![
                    "sold", "company_use", "under_construction"
                  ].includes(p.status))
                )
                .map((p) => [
                  p.id,
                  `${p.property_code} - ${p.name}`,
                ]),
            ])}

            {selectField("tenant_id", "Kiracı", [
              ["", "Kiracı seçiniz"],
              ...tenants
                .filter((t) => t.is_active || t.id === form.tenant_id)
                .map((t) => [t.id, `${t.tenant_code} - ${t.name}`]),
            ])}

            {fields.map((field) => (
              <div key={field.key}>
                <label className="block text-sm text-gray-400 mb-2">
                  {field.label}
                </label>

                {field.type === "money" ? (
                  <MoneyInput
                    value={form[field.key]}
                    onChange={(value) => change(field.key, value)}
                    disabled={saving}
                    className={inputClass}
                  />
                ) : (
                  <input
                    type={field.type || "text"}
                    step={field.type === "number" ? "any" : undefined}
                    value={form[field.key]}
                    disabled={saving}
                    onChange={(e) => change(field.key, e.target.value)}
                    className={inputClass}
                  />
                )}
              </div>
            ))}

            {selectField("currency", "Kira Para Birimi", currencies)}

            {selectField("vat_type", "KDV Durumu", [
              ["unknown", "Belirlenmedi"],
              ["excluded", "KDV Hariç"],
              ["included", "KDV Dahil"],
              ["exempt", "KDV Muaf"],
            ])}

            {selectField("payment_frequency", "Ödeme Periyodu", [
              ["monthly", "Aylık"],
              ["quarterly", "3 Aylık"],
              ["semiannual", "6 Aylık"],
              ["annual", "Yıllık"],
            ])}

            {selectField(
              "deposit_currency",
              "Depozito Para Birimi",
              currencies
            )}

            {selectField(
              "guarantee_currency",
              "Teminat Para Birimi",
              currencies
            )}

            {selectField("increase_type", "Artış Türü", [
              ["unknown", "Belirlenmedi"],
              ["cpi", "TÜFE"],
              ["fixed", "Sabit Oran"],
              ["manual", "Manuel"],
              ["none", "Artış Yok"],
            ])}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              ["KDV Hariç Kira", netRent],
              ["KDV Tutarı", vatAmount],
              ["KDV Dahil Kira", grossRent],
            ].map(([label, value]) => (
              <div
                key={String(label)}
                className="bg-[#111E31] p-4 rounded-lg"
              >
                <p className="text-gray-400 text-sm">{label}</p>
                <p className="text-xl font-bold text-[#B99755] mt-2">
                  {typeof value === "number"
                    ? formatMoney(value, form.currency)
                    : "Belirlenmedi"}
                </p>
              </div>
            ))}
          </div>

          <p className="text-xs text-gray-400">
            Hesaplamalar aylık ve ön izleme niteliğindedir.
            Stopaj ve diğer kesintiler dahil değildir.
          </p>

          <div className="flex justify-end gap-3">
            <button
              disabled={saving}
              className="border border-gray-700 px-4 py-3 rounded-lg"
              onClick={() => {
                setShowForm(false);
                setForm({ ...initialForm });
                setEditingId(null);
              }}
            >
              İptal
            </button>

            <button
              disabled={saving}
              className={buttonClass}
              onClick={saveLease}
            >
              {saving ? "Kaydediliyor..." : "Taslak Kaydet"}
            </button>
          </div>
        </div>
      )}

      {closingLease && canManage && (
        <div className="bg-[#0B1424] border border-red-900 rounded-xl p-5 space-y-4">
          <h3 className="font-bold text-red-400">
            Sözleşme Kapatma — {closingLease.contract_code}
          </h3>

          <select
            className={inputClass}
            value={closeAction}
            disabled={saving}
            onChange={(e) => setCloseAction(e.target.value)}
          >
            {closingLease.status === "draft" ? (
              <option value="cancelled">Taslak İptali</option>
            ) : (
              <>
                <option value="terminated">Fesih</option>
                <option value="expired">Sona Erme</option>
              </>
            )}
          </select>

          {closeAction !== "cancelled" && (
            <input
              type="date"
              value={closeDate}
              disabled={saving}
              className={inputClass}
              onChange={(e) => setCloseDate(e.target.value)}
            />
          )}

          <textarea
            value={closeReason}
            disabled={saving}
            className={inputClass}
            placeholder="İşlem gerekçesi"
            onChange={(e) => setCloseReason(e.target.value)}
          />

          <p className="text-sm text-gray-400">
            Bu işlem geçmiş sözleşme kayıtlarını silmez.
            Fiziksel tahliye ayrıca doğrulanmalıdır.
          </p>

          <div className="flex justify-end gap-3">
            <button
              disabled={saving}
              onClick={() => setClosingLease(null)}
              className="border border-gray-700 px-4 py-3 rounded-lg"
            >
              Vazgeç
            </button>

            <button
              disabled={saving}
              onClick={closeLease}
              className="bg-red-800 px-4 py-3 rounded-lg disabled:opacity-50"
            >
              Sözleşmeyi Kapat
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <input
          className={inputClass + " flex-1"}
          placeholder="Sözleşme, taşınmaz veya kiracı ara..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <select
          className="bg-[#0B1424] border border-gray-700 rounded-lg p-3"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">Tüm Durumlar</option>

          {Object.entries(statusNames).map(([key, label]) => (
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
                "Taşınmaz",
                "Kiracı",
                "Aylık Kira",
                "Başlangıç",
                "Bitiş",
                "Durum",
                "İşlem",
              ].map((label) => (
                <th key={label} className="p-3">{label}</th>
              ))}
            </tr>
          </thead>

          <tbody>
            {filtered.map((lease) => (
              <tr key={lease.id} className="border-b border-gray-800">
                <td className="p-3 text-[#B99755]">
                  {lease.contract_code}
                </td>
                <td className="p-3">{propertyName(lease.property_id)}</td>
                <td className="p-3">{tenantName(lease.tenant_id)}</td>
                <td className="p-3 whitespace-nowrap">
                  {formatMoney(lease.monthly_rent, lease.currency)}
                  <p className="text-xs text-gray-400">
                    {{
                      excluded: "KDV Hariç",
                      included: "KDV Dahil",
                      exempt: "KDV Muaf",
                      unknown: "KDV Belirsiz",
                    }[lease.vat_type]}
                  </p>
                </td>
                <td className="p-3">
                  {lease.start_date.split("-").reverse().join(".")}
                </td>
                <td className="p-3">
                  {lease.end_date
                    ? lease.end_date.split("-").reverse().join(".")
                    : "Belirlenmedi"}
                </td>
                <td className={`p-3 ${
                  lease.status === "active"
                    ? "text-green-400"
                    : "text-gray-400"
                }`}>
                  {statusNames[lease.status]}
                </td>
                <td className="p-3">
                  {canManage && (
                    <div className="flex flex-wrap gap-3">
                      {lease.status === "draft" && (
                        <>
                          <button
                            disabled={saving}
                            onClick={() => openEdit(lease)}
                            className="text-[#B99755]"
                          >
                            Düzenle
                          </button>
                          <button
                            disabled={saving}
                            onClick={() => activate(lease)}
                            className="text-green-400"
                          >
                            Aktifleştir
                          </button>
                        </>
                      )}

                      {["draft", "active"].includes(lease.status) && (
                        <button
                          disabled={saving}
                          onClick={() => openClose(lease)}
                          className="text-red-400"
                        >
                          {lease.status === "draft" ? "İptal" : "Kapat"}
                        </button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}

            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="p-8 text-center text-gray-400">
                  {loading
                    ? "Sözleşmeler yükleniyor..."
                    : error
                    ? "Sözleşme bilgileri yüklenemedi."
                    : "Sözleşme kaydı bulunamadı."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
