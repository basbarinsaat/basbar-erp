"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  DEPARTMENTS,
  nextOperationStatuses,
  operationDeadline,
  parseDepartmentOperations,
  STATUS_LABELS,
  type DepartmentCode,
  type DepartmentOperation,
  type OperationStatus,
} from "../lib/department-operations";
import { requireFinanceWriteReceipt } from "../lib/financial-write-receipt";
import { createClient } from "../lib/supabase/client";

type Scope = { companyId: string; departmentCode: DepartmentCode };
type Page = {
  items: DepartmentOperation[];
  canWrite: boolean;
  hasNext: boolean;
};
type Notice = { message: string; error?: boolean };
type WriteResponse = { data: unknown; error: { code: string } | null };

const pageSize = 25;
const input = "rounded-lg border border-slate-300 px-3 py-2";
const primary =
  "rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50";
const dateFormat = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "short",
  timeZone: "Europe/Istanbul",
});
const istanbulDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Istanbul",
});
const deadlineLabels = {
  overdue: "Son tarih geçti",
  today: "Son gün bugün",
  upcoming: "Son tarih yaklaşıyor",
} as const;

function schemaUnavailable(code: string) {
  return [
    "42P01",
    "42703",
    "42883",
    "PGRST202",
    "PGRST204",
    "PGRST205",
  ].includes(code);
}

function TransitionForm({
  item,
  saving,
  onCancel,
  onSubmit,
}: {
  item: DepartmentOperation;
  saving: boolean;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [target, setTarget] = useState("");
  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold">Durumu güncelle · {item.reference}</h3>
      <fieldset
        disabled={saving}
        className="grid items-end gap-3 sm:grid-cols-2"
      >
        <label className="grid gap-1">
          Yeni durum
          <select
            name="status"
            required
            value={target}
            className={input}
            onChange={(event) => setTarget(event.target.value)}
          >
            <option value="">Durum seçin</option>
            {nextOperationStatuses(item.status).map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          Gerekçe
          <input
            name="reason"
            maxLength={500}
            required
            className={input}
          />
        </label>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button type="submit" className={primary} disabled={!target}>
            Durumu kaydet
          </button>
          <button type="button" className={input} onClick={onCancel}>
            Vazgeç
          </button>
        </div>
      </fieldset>
    </form>
  );
}

function OperationsPanel({ companyId, departmentCode }: Scope) {
  const [db] = useState(() => createClient());
  const [pageIndex, setPageIndex] = useState(0);
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState<Page | null>(null);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState("");
  const busy = useRef(false);

  const department = DEPARTMENTS[departmentCode];
  const today = istanbulDay.format(new Date());
  const editingItem = page?.items.find((item) => item.id === editingId);

  useEffect(() => {
    const request = new AbortController();
    const scope = {
      p_company_id: companyId,
      p_department_code: departmentCode,
    };
    const unavailable =
      "Bu departmanın kayıt altyapısı bu ortamda kullanıma hazır değil.";

    async function load() {
      try {
        const access = await db
          .rpc("can_access_operations_work_items", {
            ...scope,
            p_write: false,
          })
          .abortSignal(request.signal);
        if (request.signal.aborted) return;
        if (access.error) {
          setLoadError(
            schemaUnavailable(access.error.code)
              ? unavailable
              : "Departman kayıtlarını görüntüleme yetkisi doğrulanamadı.",
          );
          return;
        }
        if (access.data !== true) {
          setLoadError("Bu departmanın kayıtlarını görüntüleme yetkiniz yok.");
          return;
        }

        const offset = pageIndex * pageSize;
        const [write, rows] = await Promise.all([
          db
            .rpc("can_access_operations_work_items", {
              ...scope,
              p_write: true,
            })
            .abortSignal(request.signal),
          db
            .from("operations_work_items")
            .select(
              "id,company_id,department_code,kind,title,reference,details,due_date,status,version,created_at,updated_at,created_by",
            )
            .eq("company_id", companyId)
            .eq("department_code", departmentCode)
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .range(offset, offset + pageSize)
            .abortSignal(request.signal),
        ]);
        if (request.signal.aborted) return;
        if (rows.error) {
          setLoadError(
            schemaUnavailable(rows.error.code)
              ? unavailable
              : rows.error.code === "42501"
                ? "Bu departmanın kayıtlarını görüntüleme yetkiniz yok."
                : "Departman kayıtları yüklenemedi.",
          );
          return;
        }
        const items = parseDepartmentOperations(
          rows.data,
          companyId,
          departmentCode,
        );
        if (!items || items.length > pageSize + 1) {
          setLoadError("Departman kayıtları doğrulanamadı.");
          return;
        }

        setPage({
          items: items.slice(0, pageSize),
          hasNext: items.length > pageSize,
          canWrite: !write.error && write.data === true,
        });
      } catch {
        if (!request.signal.aborted)
          setLoadError("Departman kayıtları yüklenemedi.");
      }
    }

    void load();
    return () => request.abort();
  }, [companyId, db, departmentCode, pageIndex, revision]);

  function reload(targetPage: number) {
    setPage(null);
    setLoadError("");
    setEditingId("");
    setPageIndex(targetPage);
    setRevision((current) => current + 1);
  }

  async function write(
    request: () => PromiseLike<WriteResponse>,
    success: string,
    targetPage: number,
    expectedId?: string,
  ) {
    if (!page?.canWrite || busy.current) return;
    setNotice(null);
    busy.current = true;
    setSaving(true);
    try {
      const result = await request();
      if (result.error) {
        const code = result.error.code;
        const messages: Record<string, string> = {
          "42501": "Bu departmanda kayıt değiştirme yetkiniz yok.",
          "22023": "Kayıt bilgilerini veya seçilen durumu kontrol edin.",
          "23505": "Bu belge numarası farklı bilgilerle kayıtlı.",
          "40001": "Kayıt değişmiş. Güncel durum gösteriliyor.",
          P0002: "Kayıt artık bu listede bulunmuyor.",
        };
        setNotice({
          message: schemaUnavailable(code)
            ? "Bu departmanın kayıt altyapısı bu ortamda kullanıma hazır değil."
            : (messages[code] ??
              "İşlem doğrulanamadı. Tekrar denemeden önce listeyi kontrol edin."),
          error: true,
        });
        if (["40001", "P0002"].includes(code)) reload(targetPage);
        return;
      }
      const receipt = requireFinanceWriteReceipt(result.data);
      if (expectedId && receipt.toLowerCase() !== expectedId.toLowerCase()) {
        throw new Error("Kayıt kimliği uyuşmuyor.");
      }
      setNotice({ message: success });
      reload(targetPage);
    } catch {
      setNotice({
        message:
          "İşlem doğrulanamadı. Tekrar denemeden önce listeyi kontrol edin.",
        error: true,
      });
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const kind = String(fields.get("kind") ?? "");
    const title = String(fields.get("title") ?? "").trim();
    const reference = String(fields.get("reference") ?? "").trim();
    const details = String(fields.get("details") ?? "").trim();
    const dueDate = String(fields.get("dueDate") ?? "") || null;

    if (!Object.hasOwn(department.kinds, kind) || !title || !reference) {
      setNotice({
        message: "Kayıt türü, başlık ve belge numarasını kontrol edin.",
        error: true,
      });
      return;
    }

    void write(
      () =>
        db.rpc("create_operations_work_item", {
          p_company_id: companyId,
          p_department_code: departmentCode,
          p_kind: kind,
          p_title: title,
          p_reference: reference,
          p_details: details,
          p_due_date: dueDate,
        }),
      "Departman kaydı oluşturuldu.",
      0,
    );
  }

  function transition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingItem) return;
    const fields = new FormData(event.currentTarget);
    const status = fields.get("status") as OperationStatus;
    const reason = String(fields.get("reason") ?? "").trim();
    if (
      !nextOperationStatuses(editingItem.status).includes(status) ||
      !reason
    ) {
      setNotice({
        message: "Yeni durumu ve gerekçeyi kontrol edin.",
        error: true,
      });
      return;
    }

    void write(
      () =>
        db.rpc("transition_operations_work_item", {
          p_company_id: companyId,
          p_department_code: departmentCode,
          p_work_item_id: editingItem.id,
          p_expected_version: editingItem.version,
          p_status: status,
          p_reason: reason,
        }),
      "Kayıt durumu güncellendi.",
      pageIndex,
      editingItem.id,
    );
  }

  return (
    <section className="space-y-5 rounded-xl bg-white p-6 text-slate-900">
      <h2 className="text-xl font-semibold">{department.label}</h2>
      {loadError && <p role="alert">{loadError}</p>}
      {!page && !loadError && (
        <p role="status">Departman kayıtları yükleniyor…</p>
      )}
      {notice && (
        <p role={notice.error ? "alert" : "status"}>{notice.message}</p>
      )}
      {page && (
        <>
          {page.canWrite ? (
            <form onSubmit={create} className="space-y-3 rounded-lg border p-4">
              <h3 className="font-semibold">Yeni departman kaydı</h3>
              <fieldset
                disabled={saving}
                className="grid items-end gap-3 md:grid-cols-2"
              >
                <label className="grid gap-1">
                  Kayıt türü
                  <select
                    name="kind"
                    required
                    defaultValue=""
                    className={input}
                  >
                    <option value="">Tür seçin</option>
                    {Object.entries(department.kinds).map(([kind, label]) => (
                      <option key={kind} value={kind}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1">
                  Başlık
                  <input
                    name="title"
                    required
                    maxLength={160}
                    className={input}
                  />
                </label>
                <label className="grid gap-1">
                  Kaynak veya dosya numarası
                  <input
                    name="reference"
                    required
                    maxLength={120}
                    className={input}
                  />
                </label>
                <label className="grid gap-1">
                  Son tarih
                  <input name="dueDate" type="date" className={input} />
                </label>
                <label className="grid gap-1 md:col-span-2">
                  Açıklama
                  <textarea
                    name="details"
                    maxLength={1200}
                    rows={2}
                    className={input}
                  />
                </label>
                <button type="submit" className={primary}>
                  {saving ? "Kaydediliyor…" : "Kayıt oluştur"}
                </button>
              </fieldset>
            </form>
          ) : (
            <p className="text-sm text-slate-600">Salt okunur erişim.</p>
          )}
          {page.canWrite && editingItem && (
            <TransitionForm
              key={editingItem.id}
              item={editingItem}
              saving={saving}
              onSubmit={transition}
              onCancel={() => setEditingId("")}
            />
          )}
          {page.items.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[43rem] text-left text-sm">
                <thead>
                  <tr>
                    {[
                      "Kayıt ve kaynak",
                      "Tür",
                      "Açıklama",
                      "Son tarih",
                      "Durum",
                      ...(page.canWrite ? ["İşlem"] : []),
                    ].map((label) => (
                      <th key={label} scope="col" className="p-2">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((item) => {
                    const deadline = operationDeadline(item, today);
                    return (
                      <tr key={item.id} className="border-t [&>td]:p-2">
                        <th scope="row" className="p-2 font-normal">
                          {item.title}
                          <span className="block text-slate-600">
                            {item.reference}
                          </span>
                        </th>
                        <td>{department.kinds[item.kind]}</td>
                        <td className="max-w-xs whitespace-pre-wrap break-words">
                          {item.details || "—"}
                        </td>
                        <td>
                          {item.due_date
                            ? dateFormat.format(
                                new Date(item.due_date + "T00:00:00Z"),
                              )
                            : "—"}
                          {deadline && (
                            <span className="block text-amber-800">
                              {deadlineLabels[deadline]}
                            </span>
                          )}
                        </td>
                        <td>{STATUS_LABELS[item.status]}</td>
                        {page.canWrite && (
                          <td>
                            {nextOperationStatuses(item.status).length > 0 && (
                              <button
                                type="button"
                                disabled={saving}
                                className="rounded-lg border px-2 py-1"
                                aria-label={
                                  item.reference + " için durumu değiştir"
                                }
                                onClick={() => {
                                  setNotice(null);
                                  setEditingId(item.id);
                                }}
                              >
                                Durumu değiştir
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p>
              {pageIndex === 0
                ? "Bu departmanda kayıt bulunmuyor."
                : "Bu sayfada kayıt bulunmuyor."}
            </p>
          )}
          {(pageIndex > 0 || page.hasNext) && (
            <nav
              className="flex items-center gap-3 text-sm"
              aria-label="Departman kayıtları sayfaları"
            >
              <button
                type="button"
                disabled={saving || pageIndex === 0}
                className={input}
                onClick={() => reload(pageIndex - 1)}
              >
                Önceki
              </button>
              <span>Sayfa {pageIndex + 1}</span>
              <button
                type="button"
                disabled={saving || !page.hasNext}
                className={input}
                onClick={() => reload(pageIndex + 1)}
              >
                Sonraki
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}

export default function DepartmentOperations(scope: Scope) {
  return (
    <OperationsPanel
      key={scope.companyId + ":" + scope.departmentCode}
      {...scope}
    />
  );
}
