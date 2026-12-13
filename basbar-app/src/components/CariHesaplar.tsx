"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import CounterpartyOpenInvoices from "./CounterpartyOpenInvoices";
import CounterpartyStatement from "./CounterpartyStatement";
import {
  validateFinanceCounterpartyReport,
  type FinanceCounterparty as Party,
  type FinanceCounterpartyAccount as Account,
  type FinanceCounterpartyReport as Report,
} from "../lib/finance-counterparty-validation";
import { requireFinanceAccountReceipt } from "../lib/financial-write-receipt";
import { formatDecimalCurrency } from "../lib/rent-receivable-horizons";
import { createClient } from "../lib/supabase/client";

const partyKinds = {
  customer: "Müşteri",
  supplier: "Tedarikçi",
} as const;

const dateFormat = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "short",
  timeZone: "Europe/Istanbul",
});

function amountLabel(amount: string, kind: Party["kind"], currency: string) {
  const absolute = amount.replace(/^-/, "");
  const value = formatDecimalCurrency(absolute, currency);
  if (value === "—" || /^0+(\.0+)?$/.test(absolute)) return value;
  const receivable = (kind === "customer") !== amount.startsWith("-");
  return value + (receivable ? " alacak" : " borç");
}

function PartyEditor({
  accounts,
  editing,
  saving,
  onSubmit,
  onCancel,
}: {
  accounts: Account[];
  editing: Party | null;
  saving: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  const [selectedCode, setSelectedCode] = useState(editing?.code ?? "");
  const selectedAccount = accounts.find(
    (account) => account.code === selectedCode,
  );
  const partyKind =
    editing?.kind ??
    (selectedAccount
      ? selectedAccount.kind === "asset"
        ? "customer"
        : "supplier"
      : null);

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold">
        {editing ? "Cari hesabı düzenle" : "Cari hesap tanımla"}
      </h3>
      <fieldset
        disabled={saving}
        className="grid items-end gap-3 md:grid-cols-3"
      >
        <label className="grid gap-1">
          Muhasebe hesabı
          <select
            name="account"
            required
            value={selectedCode}
            disabled={!!editing}
            onChange={(event) => setSelectedCode(event.target.value)}
            className="rounded-lg border p-2"
          >
            {editing ? (
              <option value={editing.code}>{editing.code}</option>
            ) : (
              <>
                <option value="">Hesap seçin</option>
                {accounts.map((account) => (
                  <option key={account.code} value={account.code}>
                    {account.code} · {account.name}
                  </option>
                ))}
              </>
            )}
          </select>
        </label>
        <label className="grid gap-1">
          Cari hesap adı
          <input
            name="name"
            required
            maxLength={120}
            defaultValue={editing?.name}
            className="rounded-lg border p-2"
          />
        </label>
        <p className="text-sm text-slate-600">
          {partyKind
            ? "Cari türü " + partyKinds[partyKind]
            : "Cari türü muhasebe hesabıyla belirlenir."}
        </p>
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
          disabled={!selectedCode}
          className="rounded-lg bg-slate-900 p-2 text-white disabled:opacity-60"
        >
          {saving ? "Kaydediliyor…" : "Cari hesabı kaydet"}
        </button>
        {editing && (
          <button
            type="button"
            className="rounded-lg border p-2"
            onClick={onCancel}
          >
            Vazgeç
          </button>
        )}
      </fieldset>
    </form>
  );
}

function CariReport({
  companyId,
  currency,
  saving,
  setSaving,
}: {
  companyId: string;
  currency: string;
  saving: boolean;
  setSaving: (value: boolean) => void;
}) {
  const [db] = useState(() => createClient());
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [editing, setEditing] = useState<Party | null>(null);
  const [revision, setRevision] = useState(0);
  const busy = useRef(false);

  useEffect(() => {
    let active = true;

    async function load() {
      setReport(null);
      setError("");
      try {
        const result = await db.rpc("get_finance_counterparties", {
          p_company_id: companyId,
          p_currency: currency,
        });
        if (!active) return;
        if (result.error || !result.data) {
          setError(
            result.error?.code === "42501"
              ? "Bu şirketin cari hesaplarını görüntüleme yetkiniz yok."
              : "Cari hesaplar yüklenemedi.",
          );
          return;
        }
        setReport(validateFinanceCounterpartyReport(result.data));
      } catch (cause) {
        if (active) {
          setReport(null);
          setError(
            cause instanceof Error ? cause.message : "Cari hesaplar doğrulanamadı.",
          );
        }
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [companyId, currency, db, revision]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!report?.can_edit || busy.current) return;
    const fields = new FormData(event.currentTarget);
    const accountCode = editing?.code ?? String(fields.get("account") ?? "");
    const name = String(fields.get("name") ?? "").trim();
    if (!accountCode || !name) {
      setFeedback("Muhasebe hesabını seçin ve cari hesap adını girin.");
      return;
    }

    busy.current = true;
    setSaving(true);
    setFeedback("");
    try {
      const result = await db.rpc("save_finance_counterparty", {
        p_company_id: companyId,
        p_account_code: accountCode,
        p_name: name,
        p_is_active: fields.get("active") === "on",
      });
      if (result.error) {
        const messages: Record<string, string> = {
          "42501": "Cari hesapları değiştirme yetkiniz yok.",
          "22023": "Muhasebe hesabını ve cari hesap adını kontrol edin.",
          "23505": "Bu hesap için zaten bir cari hesap tanımlanmış.",
        };
        setFeedback(
          messages[result.error?.code ?? ""] ?? "Cari hesap kaydedilemedi.",
        );
        return;
      }
      requireFinanceAccountReceipt(result.data, accountCode);
      setFeedback("Cari hesap kaydedildi.");
      setEditing(null);
      setReport(null);
      setRevision((current) => current + 1);
    } catch {
      setFeedback(
        "Cari hesap kaydı doğrulanamadı. Yeniden denemeden önce listeyi kontrol edin.",
      );
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  if (error) return <p role="alert">{error}</p>;
  if (!report) return <p>Cari hesaplar yükleniyor…</p>;

  const partiesByCode = new Map(
    report.parties.map((party) => [party.code, party]),
  );
  const availableAccounts = report.editable_accounts;

  return (
    <>
      {report.can_edit && (editing || availableAccounts.length > 0) && (
        <PartyEditor
          key={editing?.code ?? "new"}
          accounts={availableAccounts}
          editing={editing}
          saving={saving}
          onSubmit={save}
          onCancel={() => {
            setEditing(null);
            setFeedback("");
          }}
        />
      )}
      {report.can_edit && !editing && availableAccounts.length === 0 && (
        <p className="text-sm text-slate-600">
          Yeni bir cari hesap için hesap planında uygun bir varlık veya
          yükümlülük hesabı açın.
        </p>
      )}
      {feedback && <p role="status">{feedback}</p>}
      {report.parties.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead>
              <tr>
                {[
                  "Hesap kodu",
                  "Cari hesap",
                  "Tür",
                  "Durum",
                  "Bakiye",
                  ...(report.can_edit ? ["İşlem"] : []),
                ].map((label) => (
                  <th key={label} scope="col" className="p-2">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.parties.map((party) => (
                <tr key={party.code} className="border-t [&>td]:p-2">
                  <th scope="row" className="p-2 font-normal">
                    {party.code}
                  </th>
                  <td>{party.name}</td>
                  <td>{partyKinds[party.kind]}</td>
                  <td>{party.is_active ? "Aktif" : "Pasif"}</td>
                  <td>{amountLabel(party.balance, party.kind, currency)}</td>
                  {report.can_edit && (
                    <td>
                      <button
                        type="button"
                        disabled={saving}
                        aria-label={party.code + " carisini düzenle"}
                        className="rounded-lg border px-2 py-1"
                        onClick={() => {
                          setFeedback("");
                          setEditing(party);
                        }}
                      >
                        Düzenle
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>Bu şirket için tanımlı cari hesap bulunmuyor.</p>
      )}
      {report.parties.length > 0 && (
        <>
          <CounterpartyStatement
            key={companyId + ":" + currency}
            companyId={companyId}
            currency={currency}
            parties={report.parties}
          />
          <CounterpartyOpenInvoices
            companyId={companyId}
            currency={currency}
            parties={report.parties}
          />
        </>
      )}
      <div className="space-y-2 overflow-x-auto">
        <h3 className="font-semibold">Son cari hesap hareketleri</h3>
        {report.movements.length ? (
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead>
              <tr>
                {[
                  "Tarih",
                  "Cari hesap",
                  "Kaynak belge",
                  "Açıklama",
                  "Hareket",
                ].map((label) => (
                  <th key={label} scope="col" className="p-2">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.movements.map((movement) => {
                const party = partiesByCode.get(movement.code);
                return (
                  <tr
                    key={movement.id + ":" + movement.code}
                    className="border-t [&>td]:p-2"
                  >
                    <td>
                      {dateFormat.format(
                        new Date(movement.date + "T00:00:00Z"),
                      )}
                    </td>
                    <td>
                      {movement.code}
                      {party ? " · " + party.name : ""}
                    </td>
                    <td>{movement.source_reference}</td>
                    <td>{movement.description}</td>
                    <td>
                      {party
                        ? amountLabel(movement.amount, party.kind, currency)
                        : formatDecimalCurrency(movement.amount, currency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p>Bu para biriminde kesinleşmiş cari hesap hareketi bulunmuyor.</p>
        )}
      </div>
    </>
  );
}

export default function CariHesaplar({ companyId }: { companyId: string }) {
  const [currency, setCurrency] = useState("TRY");
  const [saving, setSaving] = useState(false);

  return (
    <section className="space-y-5 rounded-xl bg-white p-6 text-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Cari Hesaplar</h2>
        <select
          aria-label="Para birimi"
          value={currency}
          disabled={saving}
          onChange={(event) => setCurrency(event.target.value)}
          className="rounded-lg border p-2"
        >
          {["TRY", "USD", "EUR"].map((code) => (
            <option key={code}>{code}</option>
          ))}
        </select>
      </div>
      <p className="text-sm text-slate-600">
        Alacak ve borç yönleri şirket açısından gösterilir. Bakiyeler
        kesinleşmiş mali fişlerden hesaplanır.
      </p>
      <CariReport
        key={companyId + ":" + currency}
        companyId={companyId}
        currency={currency}
        saving={saving}
        setSaving={setSaving}
      />
    </section>
  );
}
