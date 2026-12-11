
"use client";

import { useState } from "react";
import { createClient } from "../lib/supabase/client";
import { requireRentOperationReceipt } from "../lib/rent-collection-operation-validation";
import { Save, X, ShieldCheck } from "lucide-react";

const statuses = [
  { value: "unknown", label: "Belirlenmedi" },
  { value: "vacant", label: "Boş" },
  { value: "rented", label: "Kirada" },
  { value: "company_use", label: "Şirket Kullanımında" },
  { value: "under_construction", label: "İnşaat Halinde" },
  { value: "sold", label: "Satıldı" },
];

type Props = {
  companyId: string;
  property: {
    id: string;
    name: string;
    property_code: string;
    status: string;
  };
  canManage: boolean;
  isOwner: boolean;
  onClose: () => void;
  onSaved: () => void;
};

export default function PropertyStatus({
  companyId,
  property,
  canManage,
  isOwner,
  onClose,
  onSaved,
}: Props) {
  const [supabase] = useState(() => createClient());
  const [status, setStatus] = useState(property.status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const editable =
    canManage &&
    (property.status !== "sold" || isOwner);

  const saleChange =
    status !== property.status &&
    (status === "sold" || property.status === "sold");

  async function saveStatus() {
    if (!editable || saving || status === property.status) return;
    if (saleChange && (!isOwner || !confirmed)) return;

    setSaving(true);
    setError("");

    try {
      const { data, error } = await supabase.rpc(
        "update_property_status",
        {
          p_company_id: companyId,
          p_property_id: property.id,
          p_status: status,
        }
      );

      if (error) {
        setError(error.message);
        return;
      }

      requireRentOperationReceipt(data);
      onSaved();
    } catch {
      setError("Durum güncellemesi doğrulanamadı. Yeniden göndermeden önce taşınmaz durumunu kontrol edin.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bg-[#111E31] border border-[#B99755]/30 rounded-xl p-6 mb-6 text-white">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h2 className="text-xl font-bold text-[#B99755]">
            Taşınmaz Durum Yönetimi
          </h2>
          <p className="text-sm text-gray-400 mt-1">
            {property.property_code} — {property.name}
          </p>
        </div>

        <button
          onClick={onClose}
          disabled={saving}
          className="text-gray-400 hover:text-white"
        >
          <X size={22} />
        </button>
      </div>

      {!editable && (
        <div className="bg-[#0B1424] p-4 rounded-lg mb-4 text-gray-400">
          Bu taşınmazın durumunu değiştirme yetkiniz yok.
        </div>
      )}

      <label className="block text-sm text-gray-400 mb-2">
        Taşınmaz Durumu
      </label>

      <select
        value={status}
        disabled={!editable || saving}
        onChange={(e) => {
          setStatus(e.target.value);
          setConfirmed(false);
          setError("");
        }}
        className="w-full bg-[#0B1424] border border-gray-700 rounded-lg p-3 text-white"
      >
        {statuses
          .filter(
            (item) =>
              item.value !== "sold" ||
              isOwner ||
              property.status === "sold"
          )
          .map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
      </select>

      {saleChange && (
        <div className="mt-4 border border-amber-600/40 bg-amber-900/20 rounded-lg p-4">
          <p className="text-sm text-amber-300 mb-3">
            Satış durumunun değiştirilmesi aktif portföy
            hesaplamalarını etkileyecektir.
            Geçmiş kayıtlar korunacaktır.
          </p>

          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={saving}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            Durum değişikliğini onaylıyorum.
          </label>
        </div>
      )}

      {error && (
        <p className="text-red-400 mt-4">{error}</p>
      )}

      <div className="flex items-center justify-between mt-6 gap-4">
        <div className="flex items-center gap-2 text-xs text-gray-400">
          <ShieldCheck size={18} />
          Değişiklikler işlem geçmişine kaydedilir.
        </div>

        {editable && (
          <button
            onClick={saveStatus}
            disabled={
              saving ||
              status === property.status ||
              (saleChange && !confirmed)
            }
            className="flex items-center gap-2 bg-[#B99755] text-[#0B1424] px-5 py-3 rounded-lg font-bold disabled:opacity-40"
          >
            <Save size={18} />
            {saving ? "Kaydediliyor..." : "Kaydet"}
          </button>
        )}
      </div>
    </div>
  );
}
