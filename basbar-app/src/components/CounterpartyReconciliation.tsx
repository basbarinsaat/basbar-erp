"use client";

import { useState, type FormEvent } from "react";
import {
  exportCounterpartyReconciliationCsv,
  reconcileCounterpartyBalance,
  type CounterpartyStatement,
  type CounterpartyStatementScope,
  type ExternalCounterpartyBalance,
} from "../lib/finance-counterparty-statement";
import { formatDecimalCurrency } from "../lib/rent-receivable-horizons";

const inputStyle = "rounded-lg border p-2";

export default function CounterpartyReconciliation({ statement, scope }: {
  statement: CounterpartyStatement;
  scope: CounterpartyStatementScope;
}) {
  const [comparison, setComparison] = useState<{
    result: ReturnType<typeof reconcileCounterpartyBalance>;
    external: ExternalCounterpartyBalance;
  } | null>(null);
  const [error, setError] = useState("");

  function compare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setComparison(null);
    setError("");
    const form = new FormData(event.currentTarget);
    const direction = form.get("direction");
    if (direction !== "receivable" && direction !== "payable") {
      setError("Bakiye yönünü seçin.");
      return;
    }
    const external = {
      date: String(form.get("date") ?? ""),
      reference: String(form.get("reference") ?? ""),
      amount: String(form.get("amount") ?? ""),
      direction,
    } satisfies ExternalCounterpartyBalance;
    try {
      setComparison({ result: reconcileCounterpartyBalance(statement, scope, external), external });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Cari bakiye karşılaştırılamadı.");
    }
  }

  function download() {
    if (!comparison) return;
    try {
      const csv = exportCounterpartyReconciliationCsv(statement, scope, comparison.external);
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `cari-mutabakat-${scope.accountCode}-${scope.currency}-${scope.end}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setError("");
    } catch {
      setError("Cari mutabakat CSV olarak oluşturulamadı.");
    }
  }

  return (
    <section className="space-y-3 rounded-lg border p-3 text-sm">
      <h4 className="font-semibold">Cari mutabakat</h4>
      <p>Karşı tarafın {scope.end} tarihli {scope.currency} ekstresini ERP kapanışıyla karşılaştırın. Bildirilen bakiye yalnız bu karşılaştırmada kullanılır.</p>
      <form onSubmit={compare} onChange={() => { setComparison(null); setError(""); }}
        className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1">
          Karşı taraf ekstresi tarihi
          <input name="date" type="date" required max={scope.end} className={inputStyle} />
        </label>
        <label className="grid gap-1">
          Belge numarası
          <input name="reference" required maxLength={120} className={inputStyle} />
        </label>
        <label className="grid gap-1">
          Bildirilen bakiye ({scope.currency})
          <input name="amount" required inputMode="decimal" maxLength={27} placeholder="1500,00" className={inputStyle} />
        </label>
        <label className="grid gap-1">
          Bakiye yönü
          <select name="direction" required className={inputStyle} defaultValue="">
            <option value="">Yön seçin</option>
            <option value="receivable">Şirketimizin alacağı</option>
            <option value="payable">Şirketimizin borcu</option>
          </select>
        </label>
        <button type="submit" className="rounded-lg bg-slate-900 px-3 py-2 text-white">Karşılaştır</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {comparison && (
        <div className="space-y-3" role="status">
          <dl className="flex flex-wrap gap-6">
            {[
              ["ERP kapanış bakiyesi", comparison.result.closing],
              ["Elle bildirilen bakiye", comparison.result.external],
              ["Fark (ERP eksi bildirilen)", comparison.result.difference],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className="font-semibold">{formatDecimalCurrency(value, scope.currency)}</dd>
              </div>
            ))}
          </dl>
          <p>Belge {comparison.result.reference}. Pozitif bakiye şirket alacağını, negatif bakiye şirket borcunu gösterir.</p>
          <button type="button" className="rounded-lg border px-3 py-2" onClick={download}>
            Mutabakat CSV indir
          </button>
        </div>
      )}
    </section>
  );
}
