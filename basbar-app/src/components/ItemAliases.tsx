"use client";
import { useState, useEffect, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
import { propose } from "../lib/item-alias";
type Row = {
  supplier: string;
  original: string;
  kind: string;
  unit: string;
  item_id: string | null;
  service_name: string | null;
};
type Item = {
  id: string;
  name: string;
  unit: string;
  sku: string;
  is_active: boolean;
};
const css = "rounded-lg border bg-white p-2 min-w-0";
export default function ItemAliases({
  companyId,
  items,
  units,
}: {
  companyId: string;
  items: Item[];
  units: Record<string, string>;
}) {
  const [db] = useState(createClient);
  const [rows, setRows] = useState<Row[] | null>(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [kind, setKind] = useState("hizmet"),
    [unit, setUnit] = useState("kWh"),
    [supplier, setSupplier] = useState(""),
    [original, setOriginal] = useState("");
  const [target, choose] = useState("");
  useEffect(() => {
    let alive = true;
    db.from("item_aliases")
      .select("supplier,original,kind,unit,item_id,service_name", {
        count: "exact",
      })
      .eq("company_id", companyId)
      .then((r) => {
        if (!alive) return;
        if (r.error || r.count !== r.data.length)
          setMessage("Eşleştirmeler tam okunamadı. Yeni seçim kapatıldı.");
        else setRows(r.data);
      });
    return () => {
      alive = false;
    };
  }, [companyId, db]);
  const input = { supplier, original, kind, unit };
  const { current, suggestion, service } = propose(rows ?? [], input);
  const options = items.filter((i) => i.is_active && i.unit === unit);
  const name = (r: Row) =>
    r.service_name ??
    items.find((i) => i.id === r.item_id)?.name ??
    "Pasif kart";
  const related = suggestion?.item_id ?? suggestion?.service_name ?? service;
  function reset() {
    choose("");
    setMessage("");
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (
      !rows ||
      busy ||
      current ||
      !target.trim() ||
      !supplier.trim() ||
      !original.trim()
    )
      return;
    if (kind === "mal" && !options.some((i) => i.id === target)) return;
    const row = {
      ...input,
      item_id: kind === "mal" ? target : null,
      service_name: kind === "mal" ? null : target.trim(),
    };
    setBusy(true);
    const r = await db
      .from("item_aliases")
      .insert({ company_id: companyId, ...row });
    setBusy(false);
    if (r.error) {
      setMessage(
        r.error.code === "23505"
          ? "Eşleştirme zaten var. Sayfayı yenileyin."
          : "Eşleştirme kaydedilemedi.",
      );
      return;
    }
    setRows([...rows, row]);
    setMessage("Onay kaydedildi.");
  }
  return (
    <details className="border p-4 rounded-xl text-sm">
      <summary className="font-semibold cursor-pointer">
        Fatura satırı eşleştirme · {rows?.length ?? "—"} onay
      </summary>
      <p className="my-3">
        Orijinal satırı girin. Onay aynı şirket, tedarikçi, tür ve birim için
        hatırlanır. Stok miktarı ve finansal hareketler değişmez.
      </p>
      <form onSubmit={save} className="grid gap-3 md:grid-cols-2">
        <input
          className={css}
          required
          maxLength={150}
          placeholder="Tedarikçi kodu"
          value={supplier}
          onChange={(e) => {
            reset();
            setSupplier(e.target.value);
          }}
        />
        <input
          className={css}
          required
          maxLength={400}
          placeholder="Orijinal fatura açıklaması"
          value={original}
          onChange={(e) => {
            reset();
            setOriginal(e.target.value);
          }}
        />
        <select
          aria-label="Satır türü"
          className={css}
          value={kind}
          onChange={(e) => {
            reset();
            setKind(e.target.value);
            setUnit(e.target.value === "mal" ? "adet" : "kWh");
          }}
        >
          <option value="mal">Malzeme</option>
          <option value="hizmet">Hizmet</option>
          <option value="gider">Gider</option>
        </select>
        <select
          aria-label="Satır birimi"
          className={css}
          value={unit}
          onChange={(e) => {
            reset();
            setUnit(e.target.value);
          }}
        >
          {Object.entries(
            kind === "mal"
              ? units
              : { ...units, kWh: "kWh", ay: "Ay", saat: "Saat" },
          ).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        {current ? (
          <p className="text-green-800">Onaylı eşleşme · {name(current)}</p>
        ) : (
          <>
            {related && (
              <button
                type="button"
                className="underline text-left md:col-span-2"
                onClick={() => choose(related)}
              >
                Öneriyi kullan · {suggestion ? name(suggestion) : service}
              </button>
            )}
            {kind === "mal" ? (
              <select
                className={css}
                required
                value={target}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">Aynı birimde malzeme seçin</option>
                {options.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.sku} · {i.name}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <input
                  list="services"
                  className={css}
                  placeholder="Ana hizmet veya gider adı"
                  value={target}
                  required
                  minLength={2}
                  maxLength={160}
                  onChange={(e) => choose(e.target.value)}
                />
                <datalist id="services">
                  {Array.from(
                    new Set(
                      rows
                        ?.filter((r) => r.kind === kind && r.unit === unit)
                        .map(name),
                    ),
                  ).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </datalist>
              </>
            )}
            <button
              className="rounded bg-slate-900 p-2 text-white disabled:opacity-40"
              disabled={!rows || busy || !target.trim()}
            >
              Eşleştirmeyi onayla
            </button>
          </>
        )}
      </form>
      <p role="status">{message}</p>
    </details>
  );
}
