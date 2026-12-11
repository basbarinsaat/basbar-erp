"use client";

import { useEffect, useState } from "react";
import { formatRentReceivable } from "../lib/rent-receivable-horizons";
import {
  validateRentCashFlowProjection,
  type RentProjectionSnapshot,
} from "../lib/rent-cash-flow-validation";
import { createClient } from "../lib/supabase/client";

 function formatAmount(amount: string, currency: string) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(amount);
  if (!match) return "Belirlenemedi";
  return formatRentReceivable(
    BigInt(match[1]) * BigInt(100) + BigInt((match[2] ?? "").padEnd(2, "0")),
    currency,
  );
}

function RentCashFlowProjectionInner({
  db,
  companyId,
  currency,
}: {
  db: ReturnType<typeof createClient>;
  companyId: string;
  currency: string;
}) {
  const [projection, setProjection] = useState<RentProjectionSnapshot | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const result = await db.rpc("get_rent_cash_flow_projection", {
          p_company_id: companyId,
          p_currency: currency,
        });
        if (!active) return;
        if (result.error || !result.data) {
          setError(
            result.error?.code === "42501"
              ? "Bu şirketin nakit akışı tahminini görüntüleme yetkiniz yok."
              : "Nakit akışı tahmini yüklenemedi.",
          );
          return;
        }
        setProjection(validateRentCashFlowProjection(result.data, currency));
      } catch {
        if (active) {
          setProjection(null);
          setError("Nakit akışı tahmini doğrulanamadı veya yüklenemedi.");
        }
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [db, companyId, currency]);

  return (
    <section className="rounded-xl bg-[#0B1424] p-4">
      <h3 className="mb-2 font-bold">Tahmini kira nakit akışı</h3>
      {error ? (
        <p role="alert">{error}</p>
      ) : projection ? (
        <>
          <p className="mb-3 text-sm text-gray-400">
            Tahakkuk edilmemiş kira dönemleri için birikimli tahmin. Kesinleşmiş
            alacaklar yukarıda gösterilir.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th scope="col">Vade</th>
                  <th scope="col">KDV hariç</th>
                  <th scope="col">KDV</th>
                  <th scope="col">KDV dahil</th>
                  <th scope="col">Belirsiz dönem</th>
                </tr>
              </thead>
              <tbody>
                {projection.horizons.map((row) => (
                  <tr key={row.days} className="border-t border-gray-700">
                    <th scope="row" className="py-2">
                      {row.days} gün içinde
                    </th>
                    <td>{formatAmount(row.net, currency)}</td>
                    <td>{formatAmount(row.vat, currency)}</td>
                    <td>{formatAmount(row.gross, currency)}</td>
                    <td>{row.uncertain_periods}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {projection.incomplete_leases > 0 && (
            <p className="mt-2 text-sm text-amber-200">
              {projection.incomplete_leases} sözleşmede eksik ödeme bilgisi veya
              kısmi başlangıç dönemi var. Hesaplanamayan dönemler toplamlara
              dahil edilmedi.
            </p>
          )}
        </>
      ) : (
        <p>Tahmin yükleniyor…</p>
      )}
    </section>
  );
}

/** Prevent previous-company or previous-currency RPC results from being shown. */
export default function RentCashFlowProjection(props: {
  db: ReturnType<typeof createClient>;
  companyId: string;
  currency: string;
}) {
  return <RentCashFlowProjectionInner
    key={props.companyId + "|" + props.currency} {...props}
  />;
}
