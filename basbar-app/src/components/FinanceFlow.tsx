"use client";
import { useEffect, useState, type FormEvent } from "react";
import ChequeFields from "./ChequeFields";
import { extraFlows,type Data } from "../lib/trade";
import { createClient } from "../lib/supabase/client";
import {
  figures,
  totals,
  purchase,
  minor,
  type DocumentFlow,
} from "../lib/flow";
type Report = {
  write: boolean;
  projects: { name: string; id: string; active: boolean }[];
  accounts: { code: string; name: string; type: string }[];
  invoices: DocumentFlow[];
};
const categories: Record<string, string> = {
  purchase: "Mal alış",
  sale: "Mal satış",
  service_in: "Hizmet alış",
  service_out: "Hizmet satış",
};
const types = {
  customer: "Müşteri",
  supplier: "Tedarikçi",
  bank: "Banka",
  cash: "Kasa",
  expense: "Gider",
  revenue: "Gelir",
  asset: "Varlık",
  liability: "Yükümlülük",
  equity: "Özkaynak",
};
const names = [
  "Alış maliyeti",
  "Satış",
  "Ödeme",
  "Tahsilat",
  "Verilen açık çek",
  "Alınan açık çek",
  "Verilen açık senet",
  "Alınan açık senet",
  "Fatura borcu",
  "Fatura alacağı",
  "Net nakit",
  "Satış − alış",
  "Ciro (nakit dışı)",
];
const action: Record<string, string> = {
  invoice: "Fatura kaydı",
  pay: "Ödeme / tahsilat",
  promise: "Çek / senet",
  settle: "Belge kapatma",
  account: "Yeni hesap",
};
const btn =
  "border rounded-md px-3 py-2 hover:bg-amber-100 disabled:opacity-40";
const box = "border rounded-md px-3 py-2 bg-white min-w-0 max-w-full";
export default function FinanceFlow({
  company,
  section,
  changed,
}: {
  company: string;
  section: string;
  changed: () => void;
}) {
  const [today] = useState(() =>
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(
      new Date(),
    ),
  );
  const [day, date] = useState(today),
    [currency, unit] = useState("TRY"),
    [project, choose] = useState(""),
    [party, filter] = useState("");
  const [data, show] = useState<Report>(),
    [version, refresh] = useState(0),
    [notice, message] = useState(""),
    [busy, wait] = useState(false);
  const [op, mode] = useState(""),
    [kind, type] = useState("purchase"),
    [invoice, pick] = useState(""),
    [promise, select] = useState("");
  const [direction, side] = useState(""),
    [instrument, sort] = useState(""),
    [due, maturity] = useState(""),
    [late, overdue] = useState(false);
  const [db] = useState(createClient);
  const [cheque,setCheque]=useState<Record<string,string>>({});
  const [trade,desk]=useState<Data>();
  const instruments = section === "Çek ve Senet";
  useEffect(() => {
    let live = true;
    if (day && day <= today)
      db.rpc("finance_flow", {
        c: company,
        op: "read",
        body: { day, currency },
      }).then((r) => {
        if (!live) return;
        if (r.error) {
          message(
            r.error.code === "42501"
              ? "Bu bölüm için finans ve proje yetkileri gerekir."
              : "Bağlı hareketler okunamadı.",
          );
          return;
        }
        {
          db.rpc("trade_desk",{c:company,op:"read",b:{}}).then(result=>{
            if(!live)return;
            if(result.error){show(undefined);message("Proje hareketleri alınamadı.");return}
            desk(result.data);show(r.data)
          })
        }
      });
    return () => {
      live = false;
    };
  }, [db, company, day, today, currency, version,section]);
  function reset() {
    show(undefined);
    message("");
    mode("");
    refresh((n) => n + 1);
  }
  function start(v: string, i = "", s = "") {
    mode(v);
    pick(i);
    select(s);
    message("");
    type(
      v === "promise" ? "cheque" : v === "account" ? "customer" : "purchase",
    );
  }
  const selected = data?.invoices.find((r) => r.id === invoice);
  const buying = kind === "purchase" || kind === "service_in";
  const docs =
    data?.invoices.filter(
      (d) =>
        (!project || (d.project ?? "general") === project) &&
        (!party || party === d.party) &&
        (!instruments || !direction || purchase(d) === (direction === "out")),
    ) ?? [];
  const amounts = totals(docs);
  if(trade){
    const extras=extraFlows(trade,day,currency,project,party)
    for(let i=0;i<8;i++)amounts[i]+=extras[i]
    amounts[10]=amounts[3]-amounts[2]
    amounts[11]=amounts[1]-amounts[0]
    amounts.push(extras[8])
  }
  const fmt = (n: bigint) => {
    const v = n < 0 ? -n : n;
    return (
      (n < 0 ? "−" : "") +
      (v / BigInt(100)).toLocaleString("tr-TR") +
      "," +
      (v % BigInt(100)).toString().padStart(2, "0") +
      " " +
      currency
    );
  };
  const accounts = (...k: string[]) =>
    data?.accounts
      .filter((a) => k.includes(a.type))
      .map((a) => (
        <option key={a.code} value={a.code}>
          {a.code} · {a.name}
        </option>
      ));
  const projects = (onlyActive = false) => (
    <>
      <option value="general">Genel gider / merkez</option>
      {data?.projects
        .filter((p) => !onlyActive || p.active)
        .map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
    </>
  );
  const title = (d: DocumentFlow) =>
    d.number +
    " · " +
    (data?.accounts.find((a) => a.code === d.party)?.name ?? d.party) +
    " · " +
    (d.project
      ? (data?.projects.find((p) => p.id === d.project)?.name ?? "—")
      : "Genel gider / merkez");
  const write = data?.write && day === today;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !write) return;
    const form = e.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    if (body.amount) body.amount = String(body.amount).replace(",", ".");
    if (
      !window.confirm(
        [
          action[op],
          selected ? title(selected) : "",
          ...Array.from(form.querySelectorAll<HTMLInputElement|HTMLSelectElement>("input,select")).map((x) =>
            x instanceof HTMLSelectElement
              ? x.selectedOptions[0]?.text
              : x.value,
          ),
          currency,
          op === "promise"
            ? "Taahhüt kaydedilecek."
            : "Kalıcı kayıt oluşturulacak. Onaylıyor musunuz?",
        ]
          .filter(Boolean)
          .join("\n"),
      )
    )
      return;
    wait(true);
    try {
      const res = await db.rpc("finance_flow", {
        c: company,
        op,
        body: {
          ...body,
          ...(op==="promise"&&kind==="cheque"?{bank:cheque.bank,branch:cheque.branch,account_no:cheque.account_no,holder:cheque.holder,bankAccount:cheque.bankAccount,photos:Object.fromEntries(["front","back"].filter(k=>cheque[k]).map(k=>[k,cheque[k]]))}:{}),
          invoice: invoice || null,
          promise: promise || null,
          request: crypto.randomUUID(),
          currency,
          kind,
        },
      });
      if (res.error) {
        message(
          res.error.code === "23505"
            ? "Bu hesap veya belge daha önce kaydedildi."
            : "Kayıt tamamlanamadı. Hesap, tarih, referans ve kullanılabilir tutarı kontrol edin.",
        );
        return;
      }
      reset();setCheque({});
      changed();
      message("Kaydedildi. İlgili liste yenilendi.");
    } finally {
      wait(false);
    }
  }
  return (
    <fieldset
      disabled={busy}
      className="rounded-xl border p-4 bg-white mb-5 space-y-3 min-w-0 text-sm"
    >
      <h2 className="text-lg font-bold">
        Proje bağlantılı faturalar ve ödemeler
      </h2>
      <p>
        Yalnız bu akışla bağlanan belgeler. Kalan borç ve alacak açık çek ve
        senetleri içerir. Aynı faturayı ayrıca proje maliyet belgesi olarak
        girmeyin.
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          className={box}
          aria-label="Rapor tarihi"
          type="date"
          value={day}
          max={today}
          onChange={(e) => {
            reset();
            date(e.target.value);
          }}
        />
        <select
          className={box}
          aria-label="Rapor para birimi"
          value={currency}
          onChange={(e) => {
            reset();
            unit(e.target.value);
          }}
        >
          {["TRY", "USD", "EUR"].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <select
          className={box}
          aria-label="Proje filtresi"
          value={project}
          onChange={(e) => {
            choose(e.target.value);
            mode("");
          }}
        >
          <option value="">Tüm projeler</option>
          {projects()}
        </select>
        <select
          className={box}
          aria-label="Cari filtresi"
          value={party}
          onChange={(e) => {
            filter(e.target.value);
            mode("");
          }}
        >
          <option value="">Tüm cariler</option>
          {accounts("customer", "supplier")}
        </select>
        <button className={btn} onClick={reset}>
          Yenile
        </button>
      </div>
      {notice && (
        <p className="bg-amber-50 rounded p-2" role="status">
          {notice}
        </p>
      )}
      {data && (
        <>
          {section === "Proje Yönetimi" && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {amounts.map((n, i) => (
                <div key={i} className="bg-slate-50 rounded p-3">
                  {names[i]}
                  <strong className="block">{fmt(n)}</strong>
                </div>
              ))}
            </div>
          )}
          {instruments && (
            <div className="flex flex-wrap gap-2 items-center">
              <select
                className={box}
                value={direction}
                onChange={(e) => side(e.target.value)}
              >
                <option value="">Tüm açık belgeler</option>
                <option value="out">Verilenler</option>
                <option value="in">Alınanlar</option>
              </select>
              <select
                className={box}
                value={instrument}
                onChange={(e) => sort(e.target.value)}
              >
                <option value="">Çek ve senet</option>
                <option value="cheque">Çek</option>
                <option value="note">Senet</option>
              </select>
              <label>
                Son vade{" "}
                <input
                  className={box}
                  type="date"
                  value={due}
                  onChange={(e) => maturity(e.target.value)}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={late}
                  onChange={(e) => overdue(e.target.checked)}
                />{" "}
                Vadesi geçti
              </label>
            </div>
          )}
          {write && (
            <div className="flex gap-2 flex-wrap">
              <button className={btn} onClick={() => start("account")}>
                + Hesap / cari kartı
              </button>
              <button className={btn} onClick={() => start("invoice")}>
                + Fatura bağla
              </button>
            </div>
          )}
          {write && op && (
            <form
              key={op + invoice + promise}
              onSubmit={submit}
              className="p-4 bg-amber-50 rounded-lg space-y-3"
            >
              <strong>
                {action[op]} · {selected ? title(selected) : currency}
              </strong>
              {op === "invoice" && (
                <p>
                  Tek gelir veya gider hesabına kaydedilecek tutar içindir. Ayrı
                  KDV, iade veya stok fişi gerektiren belgeyi bu ekrandan
                  işlemeyin.
                </p>
              )}
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {["account", "invoice", "promise"].includes(op) && (
                  <select
                    className={box}
                    value={kind}
                    onChange={(e) => type(e.target.value)}
                  >
                    {Object.entries(
                      op === "account"
                        ? types
                        : op === "promise"
                          ? { cheque: "Çek", note: "Senet" }
                          : categories,
                    ).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                )}
                {op === "invoice" && (
                  <>
                    <select
                      key={"party" + kind}
                      name="party"
                      className={box}
                      required
                      defaultValue={party}
                    >
                      <option value="">Cari seçin</option>
                      {accounts(buying ? "supplier" : "customer")}
                    </select>
                    <select
                      name="project"
                      className={box}
                      required
                      defaultValue={project}
                    >
                      <option value="">Proje seçin</option>
                      {projects(true)}
                    </select>
                    <select
                      key={"other" + kind}
                      name="other"
                      className={box}
                      required
                    >
                      <option value="">
                        {buying ? "Gider" : "Gelir"} hesabı seçin
                      </option>
                      {accounts(buying ? "expense" : "revenue")}
                    </select>
                  </>
                )}
                {["settle", "pay"].includes(op) && (
                  <select name="other" required className={box}>
                    <option value="">Banka / kasa seçin</option>
                    {selected?.promises.find((p) => p.id === promise)?.type ===
                    "cheque"
                      ? accounts("bank")
                      : accounts("bank", "cash")}
                  </select>
                )}
                {op==="promise"&&kind==="cheque"&&trade&&selected&&<ChequeFields data={trade} currency={currency} out={purchase(selected)} values={cheque} change={(k,v)=>setCheque(s=>({...s,[k]:v}))}/>}
                <input
                  className={box}
                  name="ref"
                  maxLength={op === "account" ? 32 : 110}
                  required
                  placeholder={
                    op === "account"
                      ? "Hesap kodu"
                      : op==="promise"&&kind==="cheque"?"Çek numarası":"Benzersiz belge / dekont no"
                  }
                />
                {op === "account" ? (
                  <input
                    name="name"
                    maxLength={120}
                    className={box}
                    placeholder="Hesap adı"
                    required
                  />
                ) : (
                  <>
                    <label>
                      İşlem tarihi{" "}
                      <input
                        className={box}
                        name="day"
                        type="date"
                        defaultValue={today}
                        max={today}
                        min={selected?.day}
                        required
                      />
                    </label>
                    {["invoice", "promise"].includes(op) && (
                      <label>
                        Vade{" "}
                        <input
                          name="due"
                          className={box}
                          type="date"
                          required
                        />
                      </label>
                    )}
                    {op !== "settle" ? (
                      <input
                        name="amount"
                        required
                        className={box}
                        inputMode="decimal"
                        placeholder={"Tutar · " + currency}
                      />
                    ) : (
                      <b>
                        {fmt(
                          minor(
                            selected!.promises.find((p) => p.id === promise)!
                              .amount,
                          ),
                        )}
                      </b>
                    )}
                    {op !== "promise" && (
                      <input
                        name="description"
                        required
                        className={box}
                        placeholder="Açıklama"
                        maxLength={500}
                      />
                    )}
                  </>
                )}
              </div>
              <button className={btn} type="submit">
                Kontrol et ve onayla
              </button>{" "}
              <button type="button" className={btn} onClick={() => mode("")}>
                Vazgeç
              </button>
            </form>
          )}
          {!docs.length && <p>Bu kapsamda bağlı fatura yok.</p>}
          <div className="max-h-[520px] overflow-auto">
            {docs.map((d) => {
              const f = figures(d);
              const checks = d.promises.filter(
                (p) =>
                  !instruments ||
                  ((!instrument || instrument === p.type) &&
                    (!due || p.due <= due) &&
                    (!late || p.due < day)),
              );
              if (
                instruments &&
                (direction || instrument || due || late) &&
                !checks.length
              )
                return null;
              return (
                <div key={d.id} className="border-t py-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <b>{title(d)}</b>
                    <span>
                      {categories[d.kind]} · {d.day} · Vade {d.due}
                    </span>
                    <strong>{fmt(minor(d.amount))}</strong> Kalan {fmt(f.due)} ·
                    Taahhütsüz {fmt(f.available)}
                    {write && f.available > 0 && (
                      <>
                        <button
                          className={btn}
                          onClick={() => start("pay", d.id)}
                        >
                          {purchase(d) ? "Ödeme" : "Tahsilat"}
                        </button>
                        <button
                          className={btn}
                          onClick={() => start("promise", d.id)}
                        >
                          {purchase(d) ? "Çek / senet ver" : "Çek / senet al"}
                        </button>
                      </>
                    )}
                  </div>
                  {checks.map((p) => (
                    <p className="rounded p-2 bg-amber-50" key={p.id}>
                      {purchase(d) ? "Verilen" : "Alınan"}{" "}
                      {p.type === "cheque" ? "çek" : "senet"} · {p.ref} ·{" "}
                      {p.day} → {p.due} ·{" "}
                      {p.due < day ? "Vadesi geçti" : "Açık"} ·{" "}
                      {fmt(minor(p.amount))}{" "}
                      {write && (
                        <button
                          className={btn}
                          onClick={() => start("settle", d.id, p.id)}
                        >
                          {purchase(d) ? "Ödemeyi kaydet" : "Tahsilatı kaydet"}
                        </button>
                      )}
                    </p>
                  ))}
                  {d.payments.map((p, i) => (
                    <p key={i} className="text-emerald-800">
                      {p.day} · {p.noncash ? "Ciro ile mahsup" : p.cash} · {p.reference} ·{" "}
                      {purchase(d) ? "Ödendi" : "Tahsil edildi"} ·{" "}
                      {fmt(minor(p.amount))}
                    </p>
                  ))}
                </div>
              );
            })}
          </div>
        </>
      )}
    </fieldset>
  );
}

