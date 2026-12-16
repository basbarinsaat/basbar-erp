"use client";

import { useEffect, useState } from "react";
import FinanceDailyAgenda from "./FinanceDailyAgenda";
import {
  addOperationDays,
  DEPARTMENTS,
  operationDeadline,
  parseOperationAgendaItems,
  STATUS_LABELS,
  todayIstanbul,
  type DepartmentCode,
  type OperationAgendaItem,
} from "../lib/department-operations";
import { loadCompleteFinanceRows } from "../lib/finance-pagination";
import { createClient } from "../lib/supabase/client";

type AgendaState =
  | { status: "loading" | "denied" | "schema" | "error" }
  | { status: "ready"; today: string; rows: OperationAgendaItem[] };

const departmentCodes = Object.keys(DEPARTMENTS) as DepartmentCode[];
const dueWithinDays = 30;
const listPageSize = 20;
const dateFormat = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "medium",
  timeZone: "Europe/Istanbul",
});

function formatDate(day: string) {
  return dateFormat.format(new Date(day + "T00:00:00Z"));
}

function agendaFailure(error: unknown): AgendaState {
  const code =
    error && typeof error === "object" && "code" in error ? error.code : "";
  if (
    code === "42P01" ||
    code === "42703" ||
    code === "42883" ||
    code === "PGRST202" ||
    code === "PGRST204" ||
    code === "PGRST205"
  ) {
    return { status: "schema" };
  }
  if (
    code === "42501" ||
    code === "PGRST301" ||
    code === "PGRST302" ||
    code === "PGRST303"
  ) {
    return { status: "denied" };
  }
  return { status: "error" };
}

function AgendaList({
  label,
  rows,
}: {
  label: string;
  rows: OperationAgendaItem[];
}) {
  const [visibleCount, setVisibleCount] = useState(listPageSize);

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 p-4">
      <h3 className="font-semibold">{label} ({rows.length})</h3>
      {rows.length ? (
        <>
          <ul className="divide-y divide-slate-200">
            {rows.slice(0, visibleCount).map((row) => (
              <li key={row.id} className="grid gap-2 py-3 sm:grid-cols-[1fr_auto]">
                <div>
                  <p className="break-words font-medium">{row.title}</p>
                  <p className="text-sm text-slate-600">
                    {DEPARTMENTS[row.department_code].label}
                    {" · "}
                    {DEPARTMENTS[row.department_code].kinds[row.kind]}
                    {" · "}
                    {STATUS_LABELS[row.status]}
                  </p>
                  {row.reference && (
                    <p className="break-words text-sm text-slate-600">
                      Kaynak numarası {row.reference}
                    </p>
                  )}
                </div>
                {row.due_date && (
                  <p className="whitespace-nowrap text-sm text-slate-700">
                    Son tarih{" "}
                    <time dateTime={row.due_date}>{formatDate(row.due_date)}</time>
                  </p>
                )}
              </li>
            ))}
          </ul>
          {visibleCount < rows.length && (
            <button
              type="button"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              aria-label={label + " bölümünde daha fazla kayıt göster"}
              onClick={() => setVisibleCount((count) => count + listPageSize)}
            >
              Daha fazla kayıt göster
            </button>
          )}
        </>
      ) : (
        <p className="text-sm text-slate-600">Kayıt bulunmuyor.</p>
      )}
    </section>
  );
}

export default function AbidinAgenda({ companyId }: { companyId: string }) {
  const [db] = useState(() => createClient());
  const [agenda, setAgenda] = useState<AgendaState>({ status: "loading" });
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const checks = await Promise.all(
          departmentCodes.map((departmentCode) =>
            db
              .rpc("can_access_operations_work_items", {
                p_company_id: companyId,
                p_department_code: departmentCode,
                p_write: false,
              })
              .abortSignal(controller.signal),
          ),
        );
        if (controller.signal.aborted) return;

        const departments = departmentCodes.filter((_, index) => {
          const check = checks[index];
          if (check.error) throw check.error;
          if (typeof check.data !== "boolean") throw new Error();
          return check.data;
        });

        if (!departments.length) {
          setAgenda({ status: "denied" });
          return;
        }

        const today = todayIstanbul();
        const lastDay = addOperationDays(today, dueWithinDays);
        const rows = await loadCompleteFinanceRows<OperationAgendaItem>(
          async (from, to) => {
            const result = await db
              .from("operations_work_items")
              .select("id,company_id,department_code,kind,title,reference,due_date,status", {
                count: "exact",
              })
              .eq("company_id", companyId)
              .in("department_code", departments)
              .in("status", ["open", "in_progress"])
              .lte("due_date", lastDay)
              .order("due_date")
              .order("id")
              .range(from, to)
              .abortSignal(controller.signal);

            if (result.error) throw result.error;

            const page = parseOperationAgendaItems(result.data, companyId);
            if (
              !page ||
              page.some((row) => !departments.includes(row.department_code) ||
                operationDeadline(row, today, dueWithinDays) === null)
            ) {
              throw new Error();
            }

            return { data: page, error: null, count: result.count };
          },
        );

        if (!controller.signal.aborted) setAgenda({ status: "ready", today, rows });
      } catch (error) {
        if (!controller.signal.aborted) setAgenda(agendaFailure(error));
      }
    }

    void load();
    return () => controller.abort();
  }, [companyId, db, revision]);

  const groups = [
    { label: "Gecikmiş", rows: [] as OperationAgendaItem[] },
    { label: "Bugün ve önümüzdeki 7 gün", rows: [] as OperationAgendaItem[] },
    { label: "Önümüzdeki 8–30 gün", rows: [] as OperationAgendaItem[] },
  ];
  if (agenda.status === "ready") {
    for (const row of agenda.rows) {
      const deadline = operationDeadline(row, agenda.today, 7);
      if (deadline === "overdue") {
        groups[0].rows.push(row);
      } else if (deadline) {
        groups[1].rows.push(row);
      } else {
        groups[2].rows.push(row);
      }
    }
  }

  return (
    <section className="space-y-4 rounded-xl bg-white p-6 text-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">ABİDİN operasyon gündemi</h2>
          <p className="text-sm text-slate-600">
            Okuma yetkiniz olan departmanlardaki açık işlerin son tarihleri.
          </p>
        </div>
        <button
          type="button"
          disabled={agenda.status === "loading"}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-60"
          onClick={() => {
            setAgenda({ status: "loading" });
            setRevision((value) => value + 1);
          }}
        >
          Gündemi yenile
        </button>
      </div>

      {agenda.status === "loading" && <p role="status">Gündem yükleniyor…</p>}
      {agenda.status === "denied" && (
        <p role="alert">Bu şirketin operasyon gündemini görüntüleme yetkiniz yok.</p>
      )}
      {agenda.status === "schema" && (
        <p role="alert">Bu ortamda operasyon gündemi veri şeması henüz hazır değil.</p>
      )}
      {agenda.status === "error" && (
        <p role="alert">Gündem eksiksiz yüklenemedi. Yeniden deneyin.</p>
      )}
      {agenda.status === "ready" && (
        <>
          <p className="text-sm text-slate-600">
            İstanbul tarihi{" "}
            <time dateTime={agenda.today}>{formatDate(agenda.today)}</time>
          </p>
          {groups.map((group) => (
            <AgendaList key={group.label} label={group.label} rows={group.rows} />
          ))}
        </>
      )}
      <FinanceDailyAgenda companyId={companyId} />
    </section>
  );
}
