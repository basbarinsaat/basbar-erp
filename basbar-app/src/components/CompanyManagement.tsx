"use client";

import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";
import OrganizationStructure from "./OrganizationStructure";
import UserManagement from "./UserManagement";
import PermissionManagement from "./PermissionManagement";
import AuditHistory from "./AuditHistory";
import {
  Building2,
  Network,
  Users,
  ShieldCheck,
  History,
  Save,
} from "lucide-react";

type Props = {
  companyId: string;
  role: string;
  departmentCodes: string[];
};

const fields = [
  { key: "legal_name", label: "Resmî Şirket Unvanı", type: "text" },
  { key: "tax_number", label: "Vergi Numarası", type: "text" },
  { key: "tax_office", label: "Vergi Dairesi", type: "text" },
  { key: "mersis_number", label: "MERSİS Numarası", type: "text" },
  { key: "trade_registry_number", label: "Ticaret Sicil Numarası", type: "text" },
  { key: "establishment_date", label: "Kuruluş Tarihi", type: "date" },
  { key: "capital", label: "Şirket Sermayesi (TL)", type: "number" },
  { key: "address", label: "Şirket Adresi", type: "text" },
  { key: "phone", label: "Telefon", type: "tel" },
  { key: "email", label: "E-posta", type: "email" },
  { key: "website", label: "Web Sitesi", type: "url" },
  { key: "logo_url", label: "Logo Adresi", type: "url" },
];

const tabs = [
  { name: "Şirket Künyesi", icon: Building2 },
  { name: "Organizasyon Yapısı", icon: Network },
  { name: "Kullanıcı Yönetimi", icon: Users },
  { name: "Yetki Yönetimi", icon: ShieldCheck },
  { name: "İşlem Geçmişi", icon: History },
];

export default function CompanyManagement({
  companyId,
  role,
  departmentCodes,
}: Props) {
  const [supabase] = useState(() => createClient());
  const [activeTab, setActiveTab] = useState("Şirket Künyesi");
  const [companyName, setCompanyName] = useState("");
  const [form, setForm] = useState<Record<string, string>>({});
  const [loadedCompanyId, setLoadedCompanyId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const canEdit = role === "owner";
  const isOwner = role === "owner";
const isAdmin = role === "admin";
const isGM = departmentCodes.includes("GM");

const visibleTabs = tabs.filter((tab) => {
  if (tab.name === "Şirket Künyesi") return true;

  if (tab.name === "Organizasyon Yapısı") {
    return isOwner || isAdmin || isGM;
  }

  if (
    tab.name === "Kullanıcı Yönetimi" ||
    tab.name === "Yetki Yönetimi"
  ) {
    return isOwner || isAdmin;
  }

  if (tab.name === "İşlem Geçmişi") {
    return isOwner;
  }

  return false;
});

  useEffect(() => {
    let cancelled = false;

    async function loadCompany() {
      setLoading(true);
      setError("");
      setMessage("");
      setForm({});
      setCompanyName("");
      setLoadedCompanyId("");

      const { data, error } = await supabase
  .rpc("get_company_profile", {
    p_company_id: companyId,
  });

      if (cancelled) return;

      if (error || !data) {
        setError("Şirket bilgileri yüklenemedi.");
        setLoading(false);
        return;
      }

      const record = data as unknown as Record<string, unknown>;
      const values: Record<string, string> = {};

      fields.forEach((field) => {
        values[field.key] = String(record[field.key] ?? "");
      });

      setCompanyName(String(record.name ?? ""));
      setForm(values);
      setLoadedCompanyId(companyId);
      setLoading(false);
    }

    if (companyId) {
      loadCompany();
    }

    return () => {
      cancelled = true;
    };
  }, [companyId, supabase]);

  async function saveCompany() {
    if (
      !canEdit ||
      saving ||
      loading ||
      loadedCompanyId !== companyId
    ) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const updates: Record<string, string | null> = {};

      fields.forEach((field) => {
        updates[field.key] = form[field.key]?.trim() || null;
      });

      if (
        updates.capital !== null &&
        (!Number.isFinite(Number(updates.capital)) ||
          Number(updates.capital) < 0)
      ) {
        setError("Geçerli bir sermaye tutarı giriniz.");
        return;
      }

      const { data, error } = await supabase
        .from("companies")
        .update(updates)
        .eq("id", companyId)
        .select("id")
        .single();

      if (error || !data) {
        setError("Bilgiler kaydedilemedi. Yetkinizi ve girilen değerleri kontrol edin.");
      } else {
        setMessage("Şirket bilgileri başarıyla kaydedildi.");
      }
    } catch {
      setError("İşlem sırasında beklenmeyen bir hata oluştu.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">

      <div>
        <h1 className="text-2xl font-bold text-white">
          Şirket Yönetimi
        </h1>

        <p className="mt-1 text-sm text-slate-400">
          Kurumsal bilgiler, organizasyon ve yetki yönetimi
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
{visibleTabs.map(({ name, icon: Icon }) => (          <button
            key={name}
            onClick={() => setActiveTab(name)}
            className={`flex items-center gap-2 rounded-lg px-4 py-3 text-sm transition ${
              activeTab === name
                ? "bg-[#B99755] text-[#0B1424] font-semibold"
                : "bg-[#142238] text-slate-300 hover:bg-[#1C2D45]"
            }`}
          >
            <Icon size={17} />
            {name}
          </button>
        ))}
      </div>

      {activeTab === "Şirket Künyesi" ? (
        <div className="rounded-xl border border-slate-700 bg-[#111E31] p-6">

          <div className="mb-6 flex items-center justify-between border-b border-slate-700 pb-5">
            <div>
              <h2 className="text-xl font-semibold text-[#B99755]">
                {loadedCompanyId === companyId ? companyName : ""} — Şirket Künyesi
              </h2>

              <p className="mt-1 text-sm text-slate-400">
                Resmî şirket ve iletişim bilgileri
              </p>
            </div>

            <Building2 className="text-[#B99755]" size={32} />
          </div>

          {error && (
            <div className="mb-4 rounded-lg bg-red-950 p-3 text-sm text-red-300">
              {error}
            </div>
          )}

          {message && (
            <div className="mb-4 rounded-lg bg-green-950 p-3 text-sm text-green-300">
              {message}
            </div>
          )}

          {loading ? (
            <p className="text-slate-400">
              Şirket bilgileri yükleniyor...
            </p>
          ) : loadedCompanyId === companyId ? (
            <>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">

                {fields.map((field) => (
                  <div key={field.key}>
                    <label className="mb-2 block text-sm text-slate-300">
                      {field.label}
                    </label>

                    <input
                      type={field.type}
                      step={field.type === "number" ? "0.01" : undefined}
                      min={field.type === "number" ? "0" : undefined}
                      value={form[field.key] ?? ""}
                      disabled={!canEdit || saving}
                      onChange={(e) =>
                        setForm((previous) => ({
                          ...previous,
                          [field.key]: e.target.value,
                        }))
                      }
                      placeholder="Henüz girilmedi"
                      className="w-full rounded-lg border border-slate-700 bg-[#0B1424] px-4 py-3 text-sm text-white outline-none focus:border-[#B99755] disabled:opacity-60"
                    />
                  </div>
                ))}

              </div>

              <div className="mt-6 flex justify-end border-t border-slate-700 pt-5">

                {canEdit ? (
                  <button
                    onClick={saveCompany}
                    disabled={saving}
                    className="flex items-center gap-2 rounded-lg bg-[#B99755] px-6 py-3 font-semibold text-[#0B1424] hover:bg-[#C9AA6D] disabled:opacity-50"
                  >
                    <Save size={18} />

                    {saving
                      ? "Kaydediliyor..."
                      : "Bilgileri Kaydet"}
                  </button>
                ) : (
                  <p className="text-sm text-slate-400">
                    Şirket bilgilerini yalnızca şirket sahibi düzenleyebilir.
                  </p>
                )}

              </div>
            </>
                    ) : null}
        </div>
      ) : activeTab === "Organizasyon Yapısı" &&
        (isOwner || isAdmin || isGM) ? (
        <OrganizationStructure
          key={companyId}
          companyId={companyId}
        />
      ) : activeTab === "Kullanıcı Yönetimi" &&
        (isOwner || isAdmin) ? (
                <UserManagement
          key={companyId}
          companyId={companyId}
        />
      ) : activeTab === "Yetki Yönetimi" &&
        (isOwner || isAdmin) ? (
                <PermissionManagement
          key={companyId}
          companyId={companyId}
        />
      ) : activeTab === "İşlem Geçmişi" &&
        isOwner ? (
        <AuditHistory
          key={companyId}
          companyId={companyId}
        />
      ) : (
        <div className="rounded-xl border border-slate-700 bg-[#111E31] p-8">
          <h2 className="text-lg font-semibold text-[#B99755]">
            {activeTab}
          </h2>

          <p className="mt-2 text-sm text-slate-400">
            Bu bölüm sonraki geliştirme aşamasında aktif edilecektir.
          </p>
        </div>
      )}

    </div>
  );
}