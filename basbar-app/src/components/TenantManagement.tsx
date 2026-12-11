
"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "../lib/supabase/client";
import { loadCompleteFinanceRows } from "../lib/finance-pagination";
import {
  Users,
  Plus,
  Search,
  Pencil,
  Save,
  X,
  Building2,
  UserRound,
} from "lucide-react";

type Tenant = {
  id: string;
  company_id: string;
  tenant_code: string;
  tenant_type: string;
  name: string;
  is_active: boolean;
};

const fields = [
  { key: "tenant_code", label: "Kiracı Kodu" },
  { key: "name", label: "Ad Soyad / Ticari Unvan" },
  { key: "identity_number", label: "T.C. Kimlik Numarası" },
  { key: "tax_number", label: "Vergi Numarası" },
  { key: "tax_office", label: "Vergi Dairesi" },
  { key: "authorized_person", label: "Yetkili Kişi" },
  { key: "phone", label: "Telefon" },
  { key: "email", label: "E-posta" },
  { key: "address", label: "Adres" },
  { key: "source_reference", label: "Bilgi Kaynağı" },
  { key: "notes", label: "Açıklamalar" },
];

const inputClass =
  "w-full bg-[#0B1424] border border-gray-700 rounded-lg p-3 text-white outline-none focus:border-[#B99755] disabled:opacity-60";

export default function TenantManagement({
  companyId,
}: {
  companyId: string;
}) {
  const [supabase] = useState(() => createClient());
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const writeBusy = useRef(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [form, setForm] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;

    async function loadTenants() {
      setLoading(true);
      setError("");
      setTenants([]);
      setCanManage(false);
      setShowForm(false);
      setForm({});
      setEditingId(null);

      try {
        const [tenantRows, permissionResult] =
          await Promise.all([
            loadCompleteFinanceRows<Tenant>(
              (from, to) => supabase
                .from("tenants")
                .select(
                  "id,company_id,tenant_code,tenant_type,name,is_active",
                  { count: "exact" },
                )
                .eq("company_id", companyId)
                .order("name")
                .order("id")
                .range(from, to),
            ),
            supabase.rpc("can_manage_tenants", {
              p_company_id: companyId,
            }),
          ]);

        if (cancelled) return;
        if (permissionResult.error ||
            tenantRows.some((tenant) => tenant.company_id !== companyId)) {
          throw new Error("Kiracı bilgileri veya şirket kapsamı doğrulanamadı.");
        }
        setTenants(tenantRows);
        setCanManage(permissionResult.data === true);
      } catch {
        if (!cancelled) {
          setError("Kiracılar yüklenirken hata oluştu.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadTenants();

    return () => {
      cancelled = true;
    };
  }, [companyId, reload, supabase]);

  function openNewTenant() {
    if (!canManage || saving) return;

    setForm({ tenant_type: "individual" });
    setEditingId(null);
    setFormError("");
    setMessage("");
    setShowForm(true);
  }

  async function openEditTenant(tenant: Tenant) {
    if (!canManage || saving) return;

    setSaving(true);
    setError("");
    setFormError("");
    setMessage("");
    setShowForm(false);

    try {
      const { data, error } = await supabase.rpc(
        "get_tenant_details",
        {
          p_company_id: companyId,
          p_tenant_id: tenant.id,
        }
      );

      if (error || !data) {
        setError(error?.message || "Kiracı bulunamadı.");
        return;
      }

      const nextForm: Record<string, string> = {
        tenant_type: data.tenant_type,
      };

      fields.forEach((field) => {
        nextForm[field.key] =
          data[field.key] == null
            ? ""
            : String(data[field.key]);
      });

      setForm(nextForm);
      setEditingId(tenant.id);
      setShowForm(true);
    } catch {
      setError("Kiracı bilgileri alınamadı.");
    } finally {
      setSaving(false);
    }
  }

  async function saveTenant() {
    if (writeBusy.current || !canManage || saving || loading) return;

    setFormError("");

    if (!form.tenant_code?.trim() || !form.name?.trim()) {
      setFormError("Kiracı kodu ve unvan zorunludur.");
      return;
    }

    if (!["individual", "corporate"].includes(form.tenant_type)) {
      setFormError("Geçersiz kiracı türü.");
      return;
    }

    if (
      form.identity_number?.trim() &&
      !/^\d{11}$/.test(form.identity_number.trim())
    ) {
      setFormError("T.C. kimlik numarası 11 haneli olmalıdır.");
      return;
    }

    if (
      form.tax_number?.trim() &&
      !/^\d{10}$/.test(form.tax_number.trim())
    ) {
      setFormError("Vergi numarası 10 haneli olmalıdır.");
      return;
    }

    const payload: Record<string, string | null> = {
      tenant_type: form.tenant_type,
    };

    fields.forEach((field) => {
      payload[field.key] = form[field.key]?.trim() || null;
    });

    writeBusy.current = true;
    setSaving(true);

    try {
      const result = editingId
        ? await supabase
            .from("tenants")
            .update(payload)
            .eq("id", editingId)
            .eq("company_id", companyId)
            .select("id")
            .single()
        : await supabase
            .from("tenants")
            .insert({
              ...payload,
              company_id: companyId,
            })
            .select("id")
            .single();

      if (result.error) {
        setFormError(
          result.error.code === "23505"
            ? "Bu kiracı kodu zaten kullanılıyor."
            : result.error.message
        );
        return;
      }

      if (!result.data || typeof result.data.id !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(result.data.id) ||
          (editingId && result.data.id !== editingId)) {
        throw new Error("Kayıt kimliği sunucuyla doğrulanamadı.");
      }
      setMessage("Kiracı başarıyla kaydedildi.");
      setShowForm(false);
      setForm({});
      setEditingId(null);
      setReload((previous) => previous + 1);
    } catch {
      setFormError("Kayıt sırasında hata oluştu.");
    } finally {
      writeBusy.current = false;
      setSaving(false);
    }
  }

  const activeTenants = tenants.filter((t) => t.is_active);

  const filteredTenants = tenants.filter((t) =>
    `${t.tenant_code} ${t.name}`
      .toLocaleLowerCase("tr-TR")
      .includes(search.toLocaleLowerCase("tr-TR"))
  );

  return (
    <div className="bg-[#111E31] rounded-xl p-6 text-white">
      <div className="flex items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <Users size={28} className="text-[#B99755]" />
          <div>
            <h2 className="text-xl font-bold text-[#B99755]">
              Kiracı Yönetimi
            </h2>
            <p className="text-sm text-gray-400">
              Şirkete ait kiracı kayıtları
            </p>
          </div>
        </div>

        {canManage && (
          <button
            onClick={openNewTenant}
            disabled={saving || loading}
            className="flex items-center gap-2 bg-[#B99755] text-[#0B1424] px-4 py-3 rounded-lg font-bold disabled:opacity-50"
          >
            <Plus size={18} />
            Yeni Kiracı
          </button>
        )}
      </div>

      {error && (
        <div className="bg-red-900/30 text-red-300 p-4 rounded-lg mb-4">
          {error}
        </div>
      )}

      {message && (
        <div className="bg-green-900/30 text-green-300 p-4 rounded-lg mb-4">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        {[
          {
            label: "Aktif Kiracılar",
            value: activeTenants.length,
          },
          {
            label: "Şahıs Kiracılar",
            value: activeTenants.filter(
              (t) => t.tenant_type === "individual"
            ).length,
          },
          {
            label: "Kurumsal Kiracılar",
            value: activeTenants.filter(
              (t) => t.tenant_type === "corporate"
            ).length,
          },
        ].map((item) => (
          <div
            key={item.label}
            className="bg-[#0B1424] border border-gray-800 rounded-xl p-5"
          >
            <p className="text-sm text-gray-400">
              {item.label}
            </p>
            <p className="text-3xl font-bold text-[#B99755] mt-2">
              {loading ? "—" : item.value}
            </p>
          </div>
        ))}
      </div>

      {showForm && canManage && (
        <div className="bg-[#0B1424] border border-[#B99755]/30 rounded-xl p-5 mb-6">
          <h3 className="text-lg font-bold text-[#B99755] mb-4">
            {editingId ? "Kiracı Düzenle" : "Yeni Kiracı"}
          </h3>

          <label className="block text-sm text-gray-400 mb-2">
            Kiracı Türü
          </label>

          <select
            value={form.tenant_type || "individual"}
            disabled={saving}
            onChange={(e) =>
              setForm((previous) => ({
                ...previous,
                tenant_type: e.target.value,
              }))
            }
            className={inputClass + " mb-4"}
          >
            <option value="individual">Şahıs</option>
            <option value="corporate">Kurumsal</option>
          </select>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {fields.map((field) => (
              <div key={field.key}>
                <label className="block text-sm text-gray-400 mb-2">
                  {field.label}
                </label>

                <input
                  type="text"
                  autoComplete="off"
                  value={form[field.key] || ""}
                  disabled={saving}
                  onChange={(e) =>
                    setForm((previous) => ({
                      ...previous,
                      [field.key]: e.target.value,
                    }))
                  }
                  className={inputClass}
                />
              </div>
            ))}
          </div>

          {formError && (
            <p className="text-red-400 mt-4">{formError}</p>
          )}

          <div className="flex justify-end gap-3 mt-5">
            <button
              disabled={saving}
              onClick={() => {
                setShowForm(false);
                setForm({});
                setEditingId(null);
                setFormError("");
              }}
              className="flex items-center gap-2 border border-gray-700 px-4 py-3 rounded-lg"
            >
              <X size={18} />
              İptal
            </button>

            <button
              onClick={saveTenant}
              disabled={saving}
              className="flex items-center gap-2 bg-[#B99755] text-[#0B1424] px-4 py-3 rounded-lg font-bold disabled:opacity-50"
            >
              <Save size={18} />
              {saving ? "Kaydediliyor..." : "Kaydet"}
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center gap-3 mb-4">
        <Search size={20} className="text-[#B99755]" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Kiracı adı veya kodu ara..."
          className={inputClass}
        />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#0B1424] text-gray-400">
            <tr>
              <th className="p-4">Kiracı Kodu</th>
              <th className="p-4">Ad Soyad / Unvan</th>
              <th className="p-4">Tür</th>
              <th className="p-4">Durum</th>
              {canManage && <th className="p-4">İşlem</th>}
            </tr>
          </thead>

          <tbody>
            {filteredTenants.map((tenant) => (
              <tr
                key={tenant.id}
                className="border-b border-gray-800"
              >
                <td className="p-4 text-[#B99755]">
                  {tenant.tenant_code}
                </td>

                <td className="p-4 font-medium">
                  {tenant.name}
                </td>

                <td className="p-4">
                  <div className="flex items-center gap-2">
                    {tenant.tenant_type === "corporate" ? (
                      <Building2 size={16} />
                    ) : (
                      <UserRound size={16} />
                    )}

                    {tenant.tenant_type === "corporate"
                      ? "Kurumsal"
                      : "Şahıs"}
                  </div>
                </td>

                <td className="p-4">
                  <span
                    className={
                      tenant.is_active
                        ? "text-green-400"
                        : "text-gray-400"
                    }
                  >
                    {tenant.is_active ? "Aktif" : "Pasif"}
                  </span>
                </td>

                {canManage && (
                  <td className="p-4">
                    <button
                      disabled={saving}
                      onClick={() => openEditTenant(tenant)}
                      className="text-[#B99755] hover:text-white"
                      title="Kiracıyı Düzenle"
                    >
                      <Pencil size={18} />
                    </button>
                  </td>
                )}
              </tr>
            ))}

            {filteredTenants.length === 0 && (
              <tr>
                <td
                  colSpan={canManage ? 5 : 4}
                  className="p-8 text-center text-gray-400"
                >
                  {loading
                    ? "Kiracılar yükleniyor..."
                    : error
                    ? "Kiracı listesi yüklenemedi."
                    : "Kiracı kaydı bulunamadı."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-gray-500 mt-5">
        Hassas kiracı bilgileri yalnızca yetkili kullanıcılar
        tarafından görüntülenebilir ve düzenlenebilir.
        Kayıt işlemleri denetim geçmişine kaydedilir.
      </p>
    </div>
  );
}
