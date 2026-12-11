"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
import { loadCompleteFinanceRows } from "../lib/finance-pagination";
import { requireFinanceAccountReceipt } from "../lib/financial-write-receipt";

const accountKinds = {
  asset: "Varlık",
  liability: "Yükümlülük",
  equity: "Özkaynak",
  revenue: "Gelir",
  expense: "Gider",
} as const;

const cashKinds = {
  bank: "Banka",
  cash: "Kasa",
} as const;

type Account = {
  company_id: string;
  code: string;
  name: string;
  kind: keyof typeof accountKinds;
  is_active: boolean;
  cash_kind: keyof typeof cashKinds | null;
};

export default function FinanceAccountPlan({
  companyId,
}: {
  companyId: string;
}) {
  const [db] = useState(() => createClient());
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [loadingError, setLoadingError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [editing, setEditing] = useState<Account | null>(null);
  const [cashEditing, setCashEditing] = useState<Account | null>(null);
  const [cashFeedback, setCashFeedback] = useState("");
  const [saving, setSaving] = useState(false);
  const pendingWrite = useRef(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [permission, editPermission] = await Promise.all([
          db.rpc("can_access_finance_journal", {
            p_company_id: companyId,
            p_post: false,
          }),
          db.rpc("can_access_finance_journal", {
            p_company_id: companyId,
            p_post: true,
          }),
        ]);
        if (!active) return;
        if (permission.error || editPermission.error) throw new Error();
        if (permission.data !== true) {
          setLoadingError(
            "Bu şirketin hesap planını görüntüleme yetkiniz yok.",
          );
          return;
        }

        const rows = await loadCompleteFinanceRows<Account>(
          (from, to) => db
            .from("finance_accounts")
            .select("company_id,code,name,kind,is_active,cash_kind", { count: "exact" })
            .eq("company_id", companyId)
            .order("code")
            .range(from, to),
          20000,
          (row) => row.code,
        );
        if (!active) return;
        if (rows.some((row) => row.company_id !== companyId)) {
          throw new Error("Başka şirket hesap planı verisi geldi.");
        }
        setLoadingError("");
        setCanEdit(editPermission.data === true);
        setAccounts(rows);
      } catch {
        if (active) setLoadingError("Hesap planı yüklenemedi.");
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [companyId, db, revision]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingWrite.current || !canEdit || saving) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const expectedCode = String(editing?.code ?? fields.get("code") ?? "");
    pendingWrite.current = true;
    setSaving(true);
    setFeedback("");
    try {
      const result = await db.rpc("save_finance_account", {
        p_company_id: companyId,
        p_code: expectedCode,
        p_name: fields.get("name"),
        p_kind: editing?.kind ?? fields.get("kind"),
        p_is_active: fields.get("active") === "on",
      });
      if (result.error) {
        const messages: Record<string, string> = {
          "42501": "Hesap planını değiştirme yetkiniz yok.",
          "22023": "Hesap kodunu, adını ve mevcut sınıfını kontrol edin.",
        };
        setFeedback(messages[result.error.code] ?? "Hesap kaydedilemedi.");
        return;
      }
      requireFinanceAccountReceipt(result.data, expectedCode);
      setFeedback("Hesap kaydedildi.");
      setEditing(null);
      form.reset();
      setRevision((current) => current + 1);
    } catch {
      setFeedback("Hesap kaydedilemedi. Tekrar deneyin.");
    } finally {
      pendingWrite.current = false;
      setSaving(false);
    }
  }

  async function saveCashKind(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingWrite.current || !canEdit || saving || !cashEditing) return;

    const value = new FormData(event.currentTarget).get("cash_kind");
    const cashKind = value === "bank" || value === "cash" ? value : null;
    if (cashKind === cashEditing.cash_kind) {
      setCashEditing(null);
      return;
    }

    pendingWrite.current = true;
    setSaving(true);
    setCashFeedback("");
    try {
      const result = await db.rpc("set_finance_cash_account", {
        p_company_id: companyId,
        p_code: cashEditing.code,
        p_cash_kind: cashKind,
      });
      if (result.error) {
        const messages: Record<string, string> = {
          "42501": "Banka ve kasa türünü değiştirme yetkiniz yok.",
          "22023": "Banka veya kasa için bir varlık hesabı seçin.",
        };
        setCashFeedback(
          messages[result.error.code] ?? "Banka ve kasa türü kaydedilemedi.",
        );
        return;
      }
      requireFinanceAccountReceipt(result.data, cashEditing.code);
      setCashFeedback("Banka ve kasa türü kaydedildi.");
      setCashEditing(null);
      setRevision((current) => current + 1);
    } catch {
      setCashFeedback("Banka ve kasa türü kaydedilemedi. Tekrar deneyin.");
    } finally {
      pendingWrite.current = false;
      setSaving(false);
    }
  }

  if (loadingError) return <p role="alert">{loadingError}</p>;
  if (!accounts) return <p>Hesap planı yükleniyor…</p>;

  return (
    <section className="space-y-4">
      <h3 className="font-semibold">Hesap planı</h3>
      {canEdit && (
        <form
          key={editing?.code ?? "new"}
          onSubmit={save}
          className="space-y-3 rounded-lg border p-4"
        >
          <h4 className="font-semibold">
            {editing ? "Hesabı düzenle" : "Hesap tanımla"}
          </h4>
          <fieldset
            disabled={saving}
            className="grid items-end gap-3 md:grid-cols-3"
          >
            <label className="grid gap-1">
              Hesap kodu
              <input
                name="code"
                required
                maxLength={32}
                defaultValue={editing?.code}
                readOnly={!!editing}
                className="rounded-lg border p-2"
              />
            </label>
            <label className="grid gap-1">
              Hesap adı
              <input
                name="name"
                required
                maxLength={120}
                defaultValue={editing?.name}
                className="rounded-lg border p-2"
              />
            </label>
            <label className="grid gap-1">
              Hesap sınıfı
              <select
                name="kind"
                defaultValue={editing?.kind ?? ""}
                required
                disabled={!!editing}
                className="rounded-lg border p-2"
              >
                <option value="">Sınıf seçin</option>
                {Object.entries(accountKinds).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2">
              <input
                name="active"
                type="checkbox"
                defaultChecked={editing?.is_active ?? true}
              />{" "}
              Aktif
            </label>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 p-2 text-white"
            >
              {saving ? "Kaydediliyor…" : "Hesabı kaydet"}
            </button>
            {editing && (
              <button
                type="button"
                className="rounded-lg border p-2"
                onClick={() => setEditing(null)}
              >
                Vazgeç
              </button>
            )}
          </fieldset>
          {feedback && <p role="status">{feedback}</p>}
        </form>
      )}
      {canEdit && cashEditing && (
        <form
          key={"cash-" + cashEditing.code}
          onSubmit={saveCashKind}
          className="space-y-3 rounded-lg border p-4"
        >
          <h4 className="font-semibold">
            Banka ve kasa türü · {cashEditing.code} {cashEditing.name}
          </h4>
          <fieldset
            disabled={saving}
            className="flex flex-wrap items-end gap-3"
          >
            <label className="grid gap-1">
              Banka ve kasa türü
              <select
                name="cash_kind"
                defaultValue={cashEditing.cash_kind ?? ""}
                className="rounded-lg border p-2"
              >
                <option value="">Sınıflandırılmamış</option>
                {Object.entries(cashKinds).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 p-2 text-white"
            >
              Türü kaydet
            </button>
            <button
              type="button"
              className="rounded-lg border p-2"
              onClick={() => {
                setCashEditing(null);
                setCashFeedback("");
              }}
            >
              Vazgeç
            </button>
          </fieldset>
        </form>
      )}
      {cashFeedback && <p role="status">{cashFeedback}</p>}
      {accounts.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                {[
                  "Kod",
                  "Hesap",
                  "Sınıf",
                  "Banka ve kasa türü",
                  "Durum",
                  ...(canEdit ? ["İşlem"] : []),
                ].map((label) => (
                  <th key={label} scope="col" className="p-2">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {accounts.map((account) => (
                <tr key={account.code} className="border-t [&>td]:p-2">
                  <th scope="row" className="p-2 font-normal">
                    {account.code}
                  </th>
                  <td>{account.name}</td>
                  <td>{accountKinds[account.kind]}</td>
                  <td>
                    {account.cash_kind ? cashKinds[account.cash_kind] : "—"}
                  </td>
                  <td>{account.is_active ? "Aktif" : "Pasif"}</td>
                  {canEdit && (
                    <td>
                      <button
                        type="button"
                        disabled={saving}
                        aria-label={account.code + " hesabını düzenle"}
                        className="rounded-lg border px-2 py-1"
                        onClick={() => {
                          setFeedback("");
                          setEditing(account);
                        }}
                      >
                        Düzenle
                      </button>
                      {account.kind === "asset" && (
                        <button
                          type="button"
                          disabled={saving}
                          aria-label={
                            account.code + " banka ve kasa türünü düzenle"
                          }
                          className="ml-2 rounded-lg border px-2 py-1"
                          onClick={() => {
                            setCashFeedback("");
                            setCashEditing(account);
                          }}
                        >
                          Banka ve kasa türü
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>Bu şirket için tanımlı hesap bulunmuyor.</p>
      )}
    </section>
  );
}
