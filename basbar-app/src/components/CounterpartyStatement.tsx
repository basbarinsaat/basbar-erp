"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  exportCounterpartyStatementCsv,
  validateCounterpartyStatement,
} from "../lib/finance-counterparty-statement";
import { formatDecimalCurrency } from "../lib/rent-receivable-horizons";
import { createClient } from "../lib/supabase/client";
import CounterpartyReconciliation from "./CounterpartyReconciliation";

type Party = { code: string; name: string };
type Report = ReturnType<typeof validateCounterpartyStatement>;
type Filters = { accountCode: string; start: string; end: string };

const pageSize = 50;
const inputStyle = "rounded-lg border p-2";
const dateFormat = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "short",
  timeZone: "Europe/Istanbul",
});
const istanbulDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Istanbul",
});

function balanceLabel(amount: string, currency: string) {
  const value = formatDecimalCurrency(amount.replace(/^-/, ""), currency);
  if (value === "—" || /^-?0+(\.0+)?$/.test(amount)) return value;
  return value + (amount.startsWith("-") ? " borç" : " alacak");
}

export default function CounterpartyStatement({
  companyId,
  currency,
  parties,
}: {
  companyId: string;
  currency: string;
  parties: readonly Party[];
}) {
  const [db] = useState(() => createClient());
  const [today] = useState(() => istanbulDate.format(new Date()));
  const [filters, setFilters] = useState<Filters>(() => ({
    accountCode: "",
    start: today.slice(0, 7) + "-01",
    end: today,
  }));
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [visible, setVisible] = useState(pageSize);
  const pending = useRef<AbortController | null>(null);
  const party = parties.find(({ code }) => code === filters.accountCode);

  useEffect(() => () => pending.current?.abort(), []);

  function changeFilter(key: keyof Filters, value: string) {
    setFilters((current) => ({ ...current, [key]: value }));
    setReport(null);
    setError("");
  }

  async function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    setError("");
    setReport(null);
    setVisible(pageSize);

    if (
      !party ||
      !filters.start ||
      !filters.end ||
      filters.start > filters.end ||
      filters.end > today
    ) {
      setError("Cari hesabı ve dönem tarihlerini kontrol edin.");
      return;
    }

    const scope = { ...filters, companyId, currency };
    const request = new AbortController();
    pending.current = request;
    setLoading(true);

    try {
      const result = await db
        .rpc("get_finance_counterparty_statement", {
          p_company_id: scope.companyId,
          p_account_code: scope.accountCode,
          p_currency: scope.currency,
          p_start_date: scope.start,
          p_end_date: scope.end,
        })
        .abortSignal(request.signal);
      if (request.signal.aborted) return;
      if (result.error) {
        const messages: Record<string, string> = {
          "42501": "Bu cari hesabın ekstresini görüntüleme yetkiniz yok.",
          "22023": "Cari hesabı ve dönem tarihlerini kontrol edin.",
          "54000":
            "Dönemde 500 satırdan fazla hareket var. Daha kısa bir dönem seçin.",
          "42883":
            "Cari dönem ekstresi bu veritabanında kullanıma hazır değil.",
          PGRST202:
            "Cari dönem ekstresi bu veritabanında kullanıma hazır değil.",
        };
        setError(
          messages[result.error.code] ?? "Cari dönem ekstresi yüklenemedi.",
        );
        return;
      }
      setReport(validateCounterpartyStatement(result.data, scope));
    } catch {
      if (!request.signal.aborted) {
        setError("Cari dönem ekstresi alınamadı veya doğrulanamadı.");
      }
    } finally {
      if (!request.signal.aborted) {
        pending.current = null;
        setLoading(false);
      }
    }
  }

  function download() {
    if (!report) return;
    try {
      const csv = exportCounterpartyStatementCsv(report);
      const url = URL.createObjectURL(
        new Blob([csv], { type: "text/csv;charset=utf-8" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `cari-ekstre-${report.account_code}-${report.currency}-${report.start_date}-${report.end_date}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setError("");
    } catch {
      setError("Cari dönem ekstresi CSV olarak oluşturulamadı.");
    }
  }

  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-semibold">Cari dönem ekstresi</h3>
      <form onSubmit={load}>
        <fieldset
          disabled={loading}
          className="flex flex-wrap items-end gap-3 text-sm"
        >
          <label className="grid gap-1">
            Ekstre için cari hesap
            <select
              required
              value={party?.code ?? ""}
              className={inputStyle}
              onChange={(event) =>
                changeFilter("accountCode", event.target.value)
              }
            >
              <option value="">Cari hesap seçin</option>
              {parties.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.code} · {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            Ekstre başlangıç tarihi
            <input
              type="date"
              required
              value={filters.start}
              max={today}
              className={inputStyle}
              onChange={(event) => changeFilter("start", event.target.value)}
            />
          </label>
          <label className="grid gap-1">
            Ekstre bitiş tarihi
            <input
              type="date"
              required
              value={filters.end}
              min={filters.start}
              max={today}
              className={inputStyle}
              onChange={(event) => changeFilter("end", event.target.value)}
            />
          </label>
          <button
            type="submit"
            disabled={!party}
            className="rounded-lg bg-slate-900 px-3 py-2 text-white disabled:opacity-60"
          >
            {loading ? "Ekstre yükleniyor…" : "Ekstreyi getir"}
          </button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      {report && (
        <div className="space-y-3">
          <dl className="flex flex-wrap gap-6 text-sm">
            {[
              ["Açılış bakiyesi", balanceLabel(report.opening, currency)],
              [
                "Dönem borç toplamı",
                formatDecimalCurrency(report.debit, currency),
              ],
              [
                "Dönem alacak toplamı",
                formatDecimalCurrency(report.credit, currency),
              ],
              ["Kapanış bakiyesi", balanceLabel(report.closing, currency)],
            ].map(([label, amount]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className="font-semibold">{amount}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-slate-600">
            Bakiyelerin alacak ve borç yönleri şirket açısından gösterilir.
          </p>
          <CounterpartyReconciliation
            statement={report}
            scope={{ ...filters, companyId, currency }}
          />
          {report.movements.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] text-left text-sm">
                <thead>
                  <tr>
                    {[
                      "Tarih",
                      "Kaynak belge",
                      "Açıklama",
                      "Fiş yönü",
                      "Tutar",
                      "Yürüyen bakiye",
                    ].map((label) => (
                      <th key={label} scope="col" className="p-2">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.movements.slice(0, visible).map((movement) => (
                    <tr key={movement.id} className="border-t [&>td]:p-2">
                      <td>
                        {dateFormat.format(
                          new Date(movement.date + "T00:00:00Z"),
                        )}
                      </td>
                      <td>{movement.source_reference}</td>
                      <td>{movement.description}</td>
                      <td>{movement.side === "debit" ? "Borç" : "Alacak"}</td>
                      <td>
                        {formatDecimalCurrency(movement.amount, currency)}
                      </td>
                      <td>{balanceLabel(movement.running, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>Seçilen dönemde kesinleşmiş cari hesap hareketi bulunmuyor.</p>
          )}
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {report.movement_count > 0 && (
              <p>
                {Math.min(visible, report.movement_count)} /{" "}
                {report.movement_count} hareket gösteriliyor.
              </p>
            )}
            {visible < report.movement_count && (
              <button
                type="button"
                className="rounded-lg border px-3 py-2"
                onClick={() => setVisible((current) => current + pageSize)}
              >
                Daha fazla hareket göster
              </button>
            )}
            <button
              type="button"
              className="rounded-lg border px-3 py-2"
              onClick={download}
            >
              Dönem ekstresi CSV indir
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
