
"use client";

import { useState } from "react";
import { createClient } from "../lib/supabase/client";
import { requireRentOperationReceipt } from "../lib/rent-collection-operation-validation";

import MoneyInput, {
  parseMoney,
  formatMoneyInput,
} from "./MoneyInput";

import {
  Calculator,
  Save,
  X,
  ShieldCheck,
  TrendingUp,
  LockKeyhole,
} from "lucide-react";


type Property = {
  id: string;
  name: string;
  property_code: string;
  acquisition_cost: number | null;
  book_value: number | null;
  market_value: number | null;
  valuation_date: string | null;
  expected_monthly_rent: number | null;
  currency: string;
};

type Props = {
  companyId: string;
  property: Property;
  canManage: boolean;
  onClose: () => void;
  onSaved: () => void;
};

const fields = [
  { key: "acquisition_cost", label: "Alış Bedeli" },
  { key: "book_value", label: "Defter Değeri" },
  { key: "market_value", label: "Piyasa Değeri" },
  { key: "expected_monthly_rent", label: "Beklenen Aylık Kira" },
] as const;

const inputClass =
  "w-full rounded-lg border border-slate-700 bg-[#0B1424] px-4 py-3 text-white outline-none focus:border-[#B99755] disabled:opacity-60";

export default function PropertyFinancials({
  companyId,
  property,
  canManage,
  onClose,
  onSaved,
}: Props) {

  const [supabase] = useState(() => createClient());

  
  const [form, setForm] = useState({
    acquisition_cost: formatMoneyInput(
      property.acquisition_cost
    ),
    book_value: formatMoneyInput(
      property.book_value
    ),
    market_value: formatMoneyInput(
      property.market_value
    ),
    expected_monthly_rent: formatMoneyInput(
      property.expected_monthly_rent
    ),
    valuation_date: property.valuation_date ?? "",
    currency: property.currency || "TRY",
  });


  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const currencyLocked = [
    property.acquisition_cost,
    property.book_value,
    property.market_value,
    property.expected_monthly_rent,
  ].some((value) => value !== null);

    function parseValue(value: string): number | null {
    return parseMoney(value);
  }

  function formatMoney(value: number | null) {
    if (value === null) return "Belirlenmedi";

    return new Intl.NumberFormat("tr-TR", {
      style: "currency",
      currency: form.currency,
      maximumFractionDigits: 2,
    }).format(value);
  }

  const bookValue = parseValue(form.book_value);
  const marketValue = parseValue(form.market_value);
  const monthlyRent = parseValue(form.expected_monthly_rent);

  const valuationDifference =
    bookValue !== null && marketValue !== null
      ? marketValue - bookValue
      : null;

  const annualRent =
    monthlyRent !== null ? monthlyRent * 12 : null;

  const rentalYield =
    annualRent !== null &&
    marketValue !== null &&
    marketValue > 0
      ? (annualRent / marketValue) * 100
      : null;

  const paybackYears =
    annualRent !== null &&
    annualRent > 0 &&
    marketValue !== null &&
    marketValue > 0
      ? marketValue / annualRent
      : null;

  async function saveFinancials() {
    if (!canManage || saving) return;

    setError("");

    for (const field of fields) {
            const raw = form[field.key];
      const parsed = parseMoney(raw);

      if (
        raw.trim() !== "" &&
        (
          parsed === null ||
          parsed < 0 ||
          parsed > 9999999999999
        )
      ) {
        setError(
          `${field.label} için geçerli bir tutar giriniz.`
        );
        return;
      }
    }

    if (
      form.market_value.trim() !== "" &&
      !form.valuation_date
    ) {
      setError(
        "Piyasa değeri girildiğinde değerleme tarihi zorunludur."
      );
      return;
    }

    if (!["TRY", "USD", "EUR"].includes(form.currency)) {
      setError("Geçersiz para birimi.");
      return;
    }

    setSaving(true);

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "update_property_financials",
        {
          p_company_id: companyId,
          p_property_id: property.id,
          p_acquisition_cost: parseValue(
            form.acquisition_cost
          ),
          p_book_value: parseValue(form.book_value),
          p_market_value: parseValue(form.market_value),
          p_valuation_date: form.valuation_date || null,
          p_expected_monthly_rent: parseValue(
            form.expected_monthly_rent
          ),
          p_currency: form.currency,
        }
      );

      if (rpcError) throw rpcError;
      requireRentOperationReceipt(data);
      onSaved();

    } catch (err) {
      setError(
        typeof err === "object" &&
        err !== null &&
        "message" in err
          ? String(err.message)
          : "Mali bilgiler kaydedilemedi."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-700 bg-[#111E31] p-6 text-white">

      <div className="mb-6 flex items-center justify-between">

        <div className="flex items-center gap-4">

          <div className="rounded-xl bg-[#0B1424] p-3">
            <Calculator
              size={28}
              className="text-[#B99755]"
            />
          </div>

          <div>
            <h2 className="text-xl font-bold text-[#B99755]">
              Mali Bilgi Yönetimi
            </h2>

            <p className="mt-1 text-sm text-slate-400">
              {property.property_code} — {property.name}
            </p>
          </div>

        </div>

        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="rounded-lg p-2 text-slate-400 hover:bg-slate-800"
          aria-label="Kapat"
        >
          <X size={22} />
        </button>

      </div>

      {!canManage && (
        <div className="mb-5 flex items-center gap-3 rounded-lg border border-slate-700 bg-[#0B1424] p-4 text-slate-300">
          <LockKeyhole size={20} />
          Mali bilgileri yalnızca görüntüleyebilirsiniz.
        </div>
      )}

      {error && (
        <div className="mb-5 rounded-lg border border-red-800 bg-red-950/40 p-4 text-red-300">
          {error}
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">

        {fields.map((field) => (
          <div key={field.key}>

            <label
              htmlFor={`financial-${field.key}`}
              className="mb-2 block text-sm text-slate-400"
            >
              {field.label}
            </label>

                          <MoneyInput
                value={form[field.key]}
                disabled={!canManage || saving}
                placeholder="Belirlenmedi"
                onChange={(value) =>
                  setForm((previous) => ({
                    ...previous,
                    [field.key]: value,
                  }))
                }
                className={inputClass}
              />

          </div>
        ))}

        <div>
          <label
            htmlFor="financial-date"
            className="mb-2 block text-sm text-slate-400"
          >
            Değerleme Tarihi
          </label>

          <input
            id="financial-date"
            type="date"
            value={form.valuation_date}
            disabled={!canManage || saving}
            onChange={(e) =>
              setForm((previous) => ({
                ...previous,
                valuation_date: e.target.value,
              }))
            }
            className={inputClass}
          />
        </div>

        <div>
          <label
            htmlFor="financial-currency"
            className="mb-2 block text-sm text-slate-400"
          >
            Para Birimi
          </label>

          <select
            id="financial-currency"
            value={form.currency}
            disabled={
              !canManage || saving || currencyLocked
            }
            onChange={(e) =>
              setForm((previous) => ({
                ...previous,
                currency: e.target.value,
              }))
            }
            className={inputClass}
          >
            <option value="TRY">TRY — Türk Lirası</option>
            <option value="USD">USD — Amerikan Doları</option>
            <option value="EUR">EUR — Euro</option>
          </select>

          {currencyLocked && (
            <p className="mt-2 text-xs text-slate-500">
              Mevcut mali değerler nedeniyle para birimi kilitlidir.
            </p>
          )}
        </div>

      </div>

      <div className="mb-4 mt-8 flex items-center gap-2">
        <TrendingUp
          size={20}
          className="text-[#B99755]"
        />
        <h3 className="font-semibold">
          Mali Performans Göstergeleri
        </h3>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">

        <div className="rounded-xl bg-[#0B1424] p-4">
          <p className="text-sm text-slate-400">
            Değerleme Farkı
          </p>
          <p className="mt-2 text-xl font-bold text-[#B99755]">
            {formatMoney(valuationDifference)}
          </p>
        </div>

        <div className="rounded-xl bg-[#0B1424] p-4">
          <p className="text-sm text-slate-400">
            Potansiyel Yıllık Kira
          </p>
          <p className="mt-2 text-xl font-bold text-[#B99755]">
            {formatMoney(annualRent)}
          </p>
        </div>

        <div className="rounded-xl bg-[#0B1424] p-4">
          <p className="text-sm text-slate-400">
            Yıllık Brüt Kira Getirisi
          </p>
          <p className="mt-2 text-xl font-bold text-[#B99755]">
            {rentalYield !== null
              ? `%${rentalYield.toLocaleString("tr-TR", {
                  maximumFractionDigits: 2,
                })}`
              : "Belirlenmedi"}
          </p>
        </div>

        <div className="rounded-xl bg-[#0B1424] p-4">
          <p className="text-sm text-slate-400">
            Brüt Geri Dönüş Süresi
          </p>
          <p className="mt-2 text-xl font-bold text-[#B99755]">
            {paybackYears !== null
              ? `${paybackYears.toLocaleString("tr-TR", {
                  maximumFractionDigits: 1,
                })} Yıl`
              : "Belirlenmedi"}
          </p>
        </div>

      </div>

      <p className="mt-3 text-xs text-slate-500">
        Göstergeler girilen değerlere göre hesaplanır.
        Vergi, gider, boş kalma süresi ve finansman
        maliyetleri dahil değildir.
        Değerleme farkı gerçekleşmiş kâr değildir.
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-700 pt-5">

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck
            size={18}
            className="text-[#B99755]"
          />
          Değişiklikler işlem geçmişine kaydedilir.
        </div>

        {canManage && (
          <button
            type="button"
            onClick={saveFinancials}
            disabled={saving}
            className="flex items-center gap-2 rounded-lg bg-[#B99755] px-5 py-3 font-semibold text-[#111E31] hover:brightness-110 disabled:opacity-50"
          >
            <Save size={18} />
            {saving
              ? "Kaydediliyor..."
              : "Mali Bilgileri Kaydet"}
          </button>
        )}

      </div>

    </div>
  );
}
