"use client";
import { useState, type FormEvent } from "react";
import CompanyPropertyGeographyFields from "./CompanyPropertyGeographyFields";
import { createClient } from "../lib/supabase/client";
export type Land = {
  company_id: string;
  province: string;
  district: string;
  neighborhood: string;
  block_number: string;
  parcel_number: string;
  building_block: string;
  independent_unit_number: string;
  verified_at: string;
};
const box = "border rounded-lg bg-slate-950 p-2 min-w-0";
export default function LandCatalog({
  company,
  refresh,
}: {
  company: string;
  refresh: () => void;
}) {
  const [address, set] = useState({
    province: "",
    district: "",
    neighborhood: "",
  });
  const [msg, message] = useState(""),
    [busy, wait] = useState(false);
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !address.neighborhood) return;
    const form = e.currentTarget;
    const d = Object.fromEntries(
      Array.from(new FormData(form)).map(([k, v]) => [k, String(v).trim()]),
    );
    if (
      !confirm(
        [
          address.province,
          address.district,
          address.neighborhood,
          d.block_number + " / " + d.parcel_number,
          d.building_block,
          d.independent_unit_number,
          d.source_reference,
          "Tapu belgesiyle doğruladığınız bu bilgileri kataloğa ekliyor musunuz?",
        ].join("\n"),
      )
    )
      return;
    wait(true);
    const r = await createClient()
      .from("land_catalog")
      .insert({ ...address, ...d, company_id: company });
    wait(false);
    if (r.error) {
      message(
        r.error.code === "23505"
          ? "Bu adres zaten katalogda."
          : "Belge referansını, alanları ve yetkiyi kontrol edin.",
      );
      return;
    }
    message("Katalog güncellendi. Taşınmaz kaydı oluşturulmadı.");
    form.reset();
    refresh();
  }
  return (
    <details className="text-sm text-white mb-4 rounded-lg border border-slate-600 p-4">
      <summary className="cursor-pointer font-semibold">
        Doğrulanmış ada ve parsel ekle
      </summary>
      <p className="my-3">
        Yalnız tapudan doğruladığınız bilgileri ekleyin. Bu liste şirkete
        özeldir. TKGM bağlantısı etkin değil.
      </p>
      <form className="grid gap-2 md:grid-cols-2" onSubmit={add}>
        <CompanyPropertyGeographyFields
          {...address}
          onChange={(key, value) => set((prev) => ({ ...prev, [key]: value }))}
        />
        {Object.entries({
          block_number: "Ada",
          parcel_number: "Parsel",
          building_block: "Blok",
          independent_unit_number: "Bağımsız bölüm",
          source_reference: "Kaynak belge referansı",
        }).map(([k, label]) => (
          <input
            className={box}
            key={k}
            name={k}
            placeholder={label}
            required={[
              "block_number",
              "parcel_number",
              "source_reference",
            ].includes(k)}
            pattern={
              ["block_number", "parcel_number"].includes(k)
                ? "[0-9]+"
                : undefined
            }
            maxLength={k === "source_reference" ? 180 : 20}
          />
        ))}
        <button
          disabled={busy || !address.neighborhood}
          className="rounded bg-amber-200 text-slate-900 p-2"
        >
          Kataloğa ekle
        </button>
      </form>
      <p role="status">{msg}</p>
    </details>
  );
}
