"use client";
import { useState } from "react";
type Doc = {
  key: string;
  number: string;
  day: string;
  amount: string;
  currency: string;
  state: string;
};
const labels: Record<string, string> = {
  PARASUT: "Paraşüt",
  BANK: "Banka API",
  TKGM: "TKGM",
  N8N: "n8n",
  ABIDIN: "ABİDİN",
  EMAIL: "E-posta",
};
const btn = "rounded-lg border p-2 bg-white";
export default function Connections({ company }: { company: string }) {
  const [config, set] = useState<Record<string, boolean>>(),
    [msg, message] = useState(""),
    [rows, load] = useState<Doc[]>(),
    [busy, wait] = useState(false);
  const [kind, choose] = useState("sales_invoices"),
    [page, turn] = useState(1);
  async function read(report: boolean, n = 1) {
    wait(true);
    message("");
    load(undefined);
    try {
      const params = new URLSearchParams({ company });
      if (report) {
        params.set("kind", kind);
        params.set("page", String(n));
      }
      const r = await fetch("/api/integrations?" + params, {
        cache: "no-store",
      });
      const body = await r.json();
      if (!r.ok) {
        message(body.error);
        return;
      }
      if (report) {
        load(body.rows);
        turn(n);
      } else set(body.configured);
    } catch {
      message("Bağlantı kontrolü tamamlanamadı.");
    } finally {
      wait(false);
    }
  }
  return (
    <fieldset
      disabled={busy}
      className="p-4 border rounded-xl bg-white mb-4 space-y-3 text-sm"
    >
      <h2 className="font-semibold text-lg">
        Dış servisler · Paraşüt fatura önizlemesi
      </h2>
      <button className={btn} onClick={() => read(false)}>
        Şirket bağlantı ayarlarını kontrol et
      </button>
      {config && (
        <>
          <div className="flex flex-wrap gap-3">
            {Object.entries(labels).map(([k, v]) => (
              <span key={k}>
                {v} ·{" "}
                {config[k]
                  ? "Ayarlar var, bağlantı doğrulanmadı"
                  : "Yapılandırılmadı"}
              </span>
            ))}
          </div>
          {config.PARASUT && (
            <>
              <p>Yalnızca okuma. Bu liste fiş, fatura veya ödeme oluşturmaz.</p>
              <select
                className={btn}
                value={kind}
                onChange={(e) => {
                  choose(e.target.value);
                  turn(1);
                  load(undefined);
                }}
              >
                <option value="sales_invoices">Satış</option>
                <option value="purchase_bills">Alış</option>
              </select>
              <button className={btn} onClick={() => read(true)}>
                Paraşüt’ten getir
              </button>
            </>
          )}
        </>
      )}
      {msg && <p role="alert">{msg}</p>}
      {rows && (
        <>
          <p>
            Sayfa {page} · {rows.length} belge
          </p>
          {rows.map((d) => (
            <p className="border-b p-2" key={d.key}>
              {d.day} · {d.number || d.key} · {d.amount} {d.currency} ·{" "}
              {d.state}
            </p>
          ))}
          <button
            className={btn}
            disabled={page === 1}
            onClick={() => read(true, page - 1)}
          >
            Önceki
          </button>
          <button
            className={btn}
            disabled={rows.length < 25}
            onClick={() => read(true, page + 1)}
          >
            Sonraki
          </button>
        </>
      )}
    </fieldset>
  );
}
