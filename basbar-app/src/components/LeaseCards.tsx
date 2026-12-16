"use client";
import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";

type Lease = {
  id: string;
  company_id: string;
  property_id: string;
  contract_code: string;
  signature_date: string | null;
  start_date: string;
  end_date: string | null;
  next_increase_date: string | null;
  monthly_rent: string;
  currency: string;
  status: string;
  properties: { name: string } | null;
  tenants: { name: string } | null;
};
const labels: Record<string, string> = {
  draft: "Taslak",
  active: "Aktif",
  expired: "Sona ermiş",
  terminated: "Feshedilmiş",
  cancelled: "İptal",
};
const date = (v: string | null) => (v ? v.split("-").reverse().join(".") : "—");
export default function LeaseCards({
  companyId,
  propertyId,
}: {
  companyId: string;
  propertyId?: string;
}) {
  const [open, setOpen] = useState(!propertyId);
  return (
    <details
      open={open}
      className="rounded-lg border p-3 bg-white text-slate-900 text-sm"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="font-semibold cursor-pointer">
        Kira sözleşmeleri
      </summary>
      {open && (
        <Cards
          key={companyId + propertyId}
          companyId={companyId}
          propertyId={propertyId}
        />
      )}
    </details>
  );
}
function Cards({
  companyId,
  propertyId,
}: {
  companyId: string;
  propertyId?: string;
}) {
  const [db] = useState(createClient);
  const [rows, setRows] = useState<Lease[]>([]),
    [message, setMessage] = useState("Yükleniyor…"),
    [query, setQuery] = useState("");
  const [day] = useState(() =>
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(
      new Date(),
    ),
  );
  function soon(s: string | null) {
    return !!s && s >= day && Date.parse(s) - Date.parse(day) <= 30 * 86400000;
  }
  useEffect(() => {
    let active = true;
    async function load() {
      const ok = await db.rpc("can_read_leases", { p_company_id: companyId });
      if (!active) return;
      if (ok.error || ok.data !== true) {
        setMessage("Kira sözleşmelerini görüntüleme yetkisi doğrulanamadı.");
        return;
      }
      let q = db
        .from("lease_contracts")
        .select(
          "id,company_id,property_id,contract_code,signature_date,start_date,end_date,next_increase_date,monthly_rent::text,currency,status,properties(name),tenants(name)",
          { count: "exact" },
        )
        .eq("company_id", companyId)
        .order("end_date");
      if (propertyId) q = q.eq("property_id", propertyId);
      const r = await q;
      if (!active) return;
      if (
        r.error ||
        r.count !== r.data.length ||
        r.data.some(
          (l) =>
            l.company_id !== companyId ||
            (propertyId && l.property_id !== propertyId),
        )
      ) {
        setMessage("Sözleşme listesi tam yüklenemedi.");
        return;
      }
      setRows(r.data as unknown as Lease[]);
      setMessage(r.data.length ? "" : "Görüntülenecek kira sözleşmesi yok.");
    }
    void load();
    return () => {
      active = false;
    };
  }, [companyId, db, propertyId]);
  return (
    <div className="mt-3 space-y-2 min-w-60">
      {message && <p>{message}</p>}
      {!!rows.length && (
        <>
          <p>
            30 gün içinde ·{" "}
            {
              rows.filter((r) => r.status === "active" && soon(r.end_date))
                .length
            }{" "}
            bitiş ·{" "}
            {
              rows.filter(
                (r) => r.status === "active" && soon(r.next_increase_date),
              ).length
            }{" "}
            kira artışı
          </p>
          <input
            className="rounded border p-2"
            placeholder="Kiracı, taşınmaz veya kod"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </>
      )}
      {rows
        .filter((r) =>
          [r.contract_code, r.properties?.name, r.tenants?.name]
            .join(" ")
            .toLocaleLowerCase("tr")
            .includes(query.toLocaleLowerCase("tr").trim()),
        )
        .map((r) => (
          <details key={r.id} className="border-t py-2">
            <summary className="cursor-pointer">
              {r.contract_code} · {r.properties?.name ?? "—"} ·{" "}
              {r.tenants?.name ?? "—"} · {labels[r.status] ?? r.status}
              {r.status === "active" && soon(r.end_date) && (
                <b className="text-amber-800"> · Bitiş {date(r.end_date)}</b>
              )}
            </summary>
            <div className="bg-slate-50 p-3 mt-2">
              <p>İmza · {date(r.signature_date)}</p>
              <p>
                Dönem · {date(r.start_date)} – {date(r.end_date)}
              </p>
              <p>
                Aylık kira ·{" "}
                {Number(r.monthly_rent).toLocaleString("tr-TR", {
                  minimumFractionDigits: 2,
                })}{" "}
                {r.currency}
              </p>
              <p>Sonraki artış · {date(r.next_increase_date)}</p>
            </div>
          </details>
        ))}
    </div>
  );
}
