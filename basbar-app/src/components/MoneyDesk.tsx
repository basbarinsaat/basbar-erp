"use client";
import { useEffect, useState, useRef, type ReactNode } from "react";
import { createClient } from "../lib/supabase/client";
import Grid, { type Row, money, dateTR, excel, download } from "./TradeGrid";
import { Modal } from "./TradeDesk";
import {
  type Book,
  analyze,
  cols,
  buckets,
  cents,
  labels,
  projectKey,
  entryProject, unassignedProject,
} from "../lib/project-analysis";
import { linkedBill, stages, type Fields, type Entry } from "../lib/trade";

const menus = [
  ["Banka Hesapları", "Banka Hareketleri", "Banka Raporları"],
  [
    "Proje Kartları",
    "Proje Hareketleri",
    "Proje Takibi",
    "Proje Maliyet Analizi",
    "Proje Raporları",
  ],
  [
    "Gider Kodları",
    "Gider Hareketleri",
    "Gelir Kodları",
    "Gelir Hareketleri",
    "Gelir ve Gider Raporları",
  ],
  ["Personel Ödemeleri"],
];
const units = ["TRY", "EUR", "USD"];
const center = "Genel Merkez / Genel Giderler";
const sections = [
  "Faturalar",
  "Tahsilatlar ve ödemeler",
  "Çekler ve senetler",
  "Gelir ve giderler",
];
const tr = (s: string | number) =>
  typeof s === "number"
    ? money(s)
    : /^\d{4}-\d\d-\d\d$/.test(s)
      ? dateTR(s)
      : s;
function Report({
  data,
  project,
  unit,
  title,
  today,
  close,
}: {
  data: Book;
  project: string;
  unit: string;
  title: string;
  today: string;
  close: () => void;
}) {
  const [from, start] = useState(""),
    [detail,inspect]=useState<ReturnType<typeof analyze>["rows"][number]|null>(null),
    [to, end] = useState(today),
    [result, calculate] = useState<ReturnType<typeof analyze>>(),
    [full, show] = useState(false),
    [filter, set] = useState(-1);
  const heading =
    "BAŞBAR DİJİTAL YAZILIM · " +
    title +
    " · " +
    (dateTR(from) || "Başlangıç") +
    " – " +
    dateTR(to) +
    " · " +
    unit;
  const rows = result?.rows.filter((r) => filter < 0 || r.values[filter]) || [];
  const reset = () => {
    calculate(undefined);
    show(false);
    set(-1);
  };
  function sectionTotals(section: number, group: NonNullable<typeof result>["rows"]) {
    const numeric = [[4,5,6,7,8],[5,6],[6,7],[4,5]][section];
    return cols[section].map((_,column)=>column === 0 ? "Listelenen satırlar" : numeric.includes(column)
      ? group.reduce((total,row)=>total+Number(row.cells[column] || 0),0) : "");
  }
  function output() {
    const lines: Row[] = [];
    function line(cells: Row["cells"]) {
      lines.push({ id: String(lines.length), cells });
    }
    sections.forEach((s, i) => {
      line([s]);
      const group = rows.filter(r=>r.section===i);
      line(filter >= 0 ? [...cols[i],"Katkı"] : cols[i]);
      group.forEach(r=>line(filter >= 0 ? [...r.cells,r.values[filter]] : r.cells));
      if(group.length) line(filter>=0 ? [...sectionTotals(i,group),group.reduce((total,row)=>total+row.values[filter],0)] : sectionTotals(i,group));
    });
    buckets.forEach((b, i) => line([b, result!.totals[i]]));
    excel(
      lines,
      ["Proje analizi"],
      heading,
      "Nakit ve maliyet ayrı gösterilir.",
    );
  }
  return (
    <Modal title="Proje analizi" close={close}>
      <div className="trade-tools">
        <label>
          Başlangıç{" "}
          <input
            type="date"
            value={from}
            max={to}
            onChange={(e) => {
              start(e.target.value);
              reset();
            }}
          />
        </label>
        <label>
          Bitiş{" "}
          <input
            type="date"
            value={to}
            max={today}
            onChange={(e) => {
              end(e.target.value);
              reset();
            }}
          />
        </label>
        <button
          onClick={() => {
            start("");
            end(today);
            reset();
          }}
        >
          Başlangıçtan bugüne
        </button>
        <button
          className="primary"
          disabled={!to || to > today || from > to}
          onClick={() => {
            reset();
            try {
              calculate(analyze(data, project, from, to, unit));
            } catch (e) {
              alert(String(e));
            }
          }}
        >
          Hesapla
        </button>
        <button
          disabled={!result}
          onClick={() => {
            show(true);
            set(-1);
          }}
        >
          Raporla
        </button>
        {full && (
          <>
            <button onClick={() => window.print()}>Yazdır / PDF</button>
            <button onClick={output}>Excel</button>
          </>
        )}
      </div>
      <div className={"analysis "+(full?"paper-preview":"analysis-calculator")}>
        <h2>{heading}</h2>
        <p>
          Dönem hareketleri ve bitiş tarihindeki açık bakiyeler. Önceki dönemden
          devreden belgeler dönem maliyetine eklenmez. Tutarlar kayıtlı brüt
          değerlerdir.
        </p>
        {result && (
          <>
            {full && (
              <div id="analysis-details" className="report-page"><header className="report-letterhead"><span>{title} · {unit}</span><small>Rapor tarihi {dateTR(today)}</small><b>Proje Analizi</b><small className="report-period">{dateTR(from)||"Başlangıç"} – {dateTR(to)} · Hareket dökümü</small></header>
                {filter >= 0 && (
                  <div className="trade-tools">
                    {buckets[filter]}{" "}
                    <button onClick={() => set(-1)}>Tüm hareketler</button>
                  </div>
                )}
                {sections.map((s, i) => {
                  const group = rows.filter((r) => r.section === i);
                  return (
                    <div key={s}>
                      <h3>
                        {s} · {group.length}
                      </h3>
                      <table>
                        <thead>
                          <tr>
                            {cols[i].map((c) => (
                              <th key={c}>{c}</th>
                            ))}
                            {filter >= 0 && <th>Katkı</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {group.map((r) => (
                            <tr key={r.id} tabIndex={0} onDoubleClick={()=>inspect(r)} onKeyDown={e=>{if(e.key==="Enter")inspect(r)}}>
                              {r.cells.map((v, j) => (
                                <td key={j}>{tr(v)}</td>
                              ))}
                              {filter >= 0 && (
                                <td>{money(r.values[filter])}</td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                        {!!group.length && <tfoot><tr>{sectionTotals(i,group).map((v,j)=><th key={j}>{tr(v)}</th>)}{filter>=0&&<th>{money(group.reduce((sum,r)=>sum+r.values[filter],0))}</th>}</tr></tfoot>}
                      </table>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="project-results report-page">
              <header className="report-letterhead"><span>{title} · {unit}</span><small>Rapor tarihi {dateTR(today)}</small><b>Proje Analizi</b><small className="report-period">Genel proje özeti · {dateTR(to)}</small></header>
              <p>
                Çek ve senet ödemeleri nakit toplamına dahildir. Avanslar ve
                eşleşmemiş ödemeler kesin maliyete girmez. Tutarı açmak için
                satırı seçin.
              </p>
              <div className="grid md:grid-cols-2 gap-x-6">
                {[1,0,3,2,5,4,7,6,9,8,11,10,13,12,15,14,17,16,26,21,18,22,19,23,20,24,25].map(i=>({s:buckets[i],i})).map(({s,i}) => (
                  <div
                    key={s}
                    className={i >= 18 ? "result-line strong" : "result-line"}
                    onClick={() => {
                      set(i);
                      show(true);
                      setTimeout(
                        () =>
                          document
                            .querySelector("#analysis-details")
                            ?.scrollIntoView(),
                        50,
                      );
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.click();
                    }}
                  >
                    <span>{s}</span>
                    <b>{money(result.totals[i])}</b>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
      {detail&&<Modal small title="Kaynak hareket" close={()=>inspect(null)}><div className="trade-fields">{cols[detail.section].map((label,i)=><label key={label}>{label}<input readOnly value={tr(detail.cells[i])}/></label>)}<label>Kayıt numarası<input readOnly value={detail.id}/></label>{data.journal.filter(e=>e.id===detail.id).map(e=><p key={e.id}>{e.description} · Borç {e.dr} / Alacak {e.cr}</p>)}{(data.bills.find(b=>b.id===detail.id)?.events ?? data.linked.filter(b=>b.id===detail.id).flatMap(b=>linkedBill(b,data).events)).filter(e=>e.day<=to).map(e=><p key={e.seq}>{dateTR(e.day)} · {stages[e.status] || e.status} · {e.project ? data.projects.find(p=>p.id===e.project)?.name : center} · {e.account} {e.description}</p>)}</div></Modal>}
    </Modal>
  );
}

export default function MoneyDesk({
  company,
  name,
  area,
  children,
  exit,
}: {
  company: string;
  name: string;
  area: number;
  children?: ReactNode;
  exit: () => void;
}) {
  const [db] = useState(createClient),
    [data, load] = useState<Book>(),
    [tab, change] = useState(0),
    [unit, currency] = useState("TRY"),
    [id, select] = useState(""),
    [mode, screen] = useState(""),
    [type, choose] = useState("wireIn"),
    [form, update] = useState<Fields>({}),
    [version, refresh] = useState(0),
    [msg, message] = useState(""),
    [busy, wait] = useState(false),
    [dirty, touch] = useState(false),
    [minimum, min] = useState(""),
    [maximum, max] = useState(""),
    [party, restrict] = useState(""),
    [shares, split] = useState<Fields[]>([]),
    [file, attach] = useState<File>();
  const [ledgerRow,selectLedger]=useState(""),[ledgerDetail,showLedger]=useState("");
  const root = useRef<HTMLElement>(null);
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Istanbul",
  }).format(new Date());
  const bank = area === 0,
    project = area === 1,
    fin = area === 2,
    staff = area === 3,
    card = (bank && tab === 0) || (fin && [0, 2].includes(tab)),
    projects = project && tab !== 1;
  const title = name + " · " + menus[area][tab] + " · " + unit;
  useEffect(() => {
    let live = true;
    db.rpc("money_desk", { c: company, op: "read", b: {} }).then(
      ({ data, error }) => {
        if (!live) return;
        if (error) {
          message("Finans ve proje erişimini kontrol edin. " + error.message);
          load(undefined);
        } else load(data as Book);
      },
    );
    return () => {
      live = false;
    };
  }, [db, company, version]);
  function close() {
    if (
      busy ||
      (dirty && !confirm("Kaydedilmemiş değişikliklerden vazgeçilsin mi?"))
    )
      return;
    if (mode === "archive") refresh((v) => v + 1);
    touch(false);
    screen("");
    message("");
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || mode === "archive") return;
      const el = e.target as HTMLElement;
      if (e.key === "Escape" && !mode) {
        exit();
        return;
      }
      if (e.ctrlKey || e.altKey) {
        const action = (
          { n: "new", s: "save", e: "ledger", p: "print" } as Fields
        )[e.key.toLowerCase()];
        if (!action) return;
        e.preventDefault();
        if (action === "print") window.print();
        else
          root.current
            ?.querySelector<HTMLButtonElement>(
              (mode ? "dialog " : "") + "button[data-do=" + action + "]",
            )
            ?.click();
      }
      if (mode === "edit" && e.key === "F10") {
        e.preventDefault();
        const s = root.current?.querySelector<HTMLSelectElement>(
          "select[name=party],select[name=account]",
        );
        s?.focus();
        try {
          s?.showPicker();
        } catch {}
      }
      if (mode === "edit" && e.key === "Enter" && el.tagName !== "BUTTON") {
        e.preventDefault();
        const fields = Array.from(
          root.current!.querySelectorAll<HTMLElement>(
            "dialog input:not([readonly]),dialog select:not([disabled]),dialog button[data-do=save]",
          ),
        );
        fields[fields.indexOf(el) + 1]?.focus();
      }
    }
    function leave(e: BeforeUnloadEvent) {
      if (dirty) e.preventDefault();
    }
    window.addEventListener("keydown", key);
    window.addEventListener("beforeunload", leave);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("beforeunload", leave);
    };
  });
  const legacy = children && (
    <button onClick={() => screen("archive")}>
      {staff ? "Personel kartları" : "Bağlı işlemler ve arşiv"}
    </button>
  );
  const archive = mode === "archive" && (
    <Modal close={close} title={name}>
      <div className="overflow-auto p-3">{children}</div>
    </Modal>
  );
  if (!data)
    return (
      <section className="trade">
        <div className="trade-tools">
          {msg || "Kayıtlar alınıyor…"}
          {legacy}
        </div>
        {archive}
      </section>
    );
  const book = data;
  const ps = [{ id: "general", name: center, active: true }, ...data.projects];
  const pname = (k: string | null) =>
    k===unassignedProject?"Projesi belirtilmemiş":ps.find((a) => a.id === projectKey(k))?.name || "";
  const account = (k: string) =>
    data.accounts.find((a) => a.code === k)?.name ||
    data.cards.find((a) => a.code === k)?.name ||
    k ||
    "";
  const cards = data.cards.filter((a) => !a.currency || a.currency === unit);
  const banks = cards.filter((a) => a.type === "bank");
  const journal = data.journal.filter((e) => e.currency === unit);
  const reversed = new Set(journal.map((e) => e.reverses));
  const alive = journal.filter((e) => !e.reverses && !reversed.has(e.id));
  const category = bank ? "bank" : tab < 2 ? "expense" : "revenue";
  const who = (e: Entry) =>
    data.meta[e.id]?.party ||
    e.party ||
    data.parties.find((a) => a.code === e.dr || a.code === e.cr)?.code ||
    "";
  const proj = (e: Entry) =>
    data.alloc.some(a=>a.payment===e.id)?Array.from(new Set(data.alloc.filter(a=>a.payment===e.id).map(a=>{const invoice=journal.find(j=>j.invoice===a.invoice);return pname(invoice?entryProject(data,invoice):unassignedProject)}))).join(", "):pname(entryProject(data,e));
  const kind = (e: Entry) => data.meta[e.id]?.kind || e.kind;
  const label = (e: Entry) =>
    e.reverses
      ? "Ters kayıt"
      : labels[kind(e)] ||
        (e.bill
          ? "Çek / senet"
          : data.alloc.some((a) => a.payment === e.id)
            ? "Fatura ödemesi"
            : "Mali fiş");
  const paid = (e: Entry) =>
    cards.some(
      (a) => ["bank", "cash"].includes(a.type) && [e.dr, e.cr].includes(a.code),
    ) || alive.some((a) => data.meta[a.id]?.parent === e.id);
  let headers: string[],
    rows: Row[],
    totals: number[] = [];
  if (card) {
    headers = [
      "Kod",
      "Hesap adı",
      ...(bank ? ["Banka", "Şube", "Hesap no", "IBAN", "Bakiye"] : []),
      "Durum",
    ];
    if (bank) totals = [6];
    rows = cards
      .filter((a) => a.type === category)
      .map((a) => ({
        id: a.code,
        cells: [
          a.code,
          a.name,
          ...(bank
            ? [
                a.bank || "",
                a.branch || "",
                a.number || "",
                a.iban || "",
                journal.reduce(
                  (s, e) =>
                    s +
                    cents(e.amount) *
                      (e.dr === a.code ? 1 : e.cr === a.code ? -1 : 0),
                  0,
                ),
              ]
            : []),
          a.active ? "Aktif" : "Pasif",
        ],
      }));
  } else if (projects) {
    headers = ["Proje", "Durum"];
    rows = ps.map((a) => ({
      id: a.id,
      cells: [a.name, a.active ? "Aktif" : "Pasif"],
    }));
    if(journal.some(e=>entryProject(data,e)===unassignedProject))rows.push({id:unassignedProject,cells:["Projesi belirtilmemiş","Kontrol"]});
  } else if (staff) {
    headers = [
      "Tarih",
      "Belge",
      "Personel",
      "İşlem",
      "Tutar (TRY)",
      "Finans kaydı",
      "Dağılım",
    ];
    totals = [4];
    rows = data.people.map((a) => ({
      id: a.id,
      day: a.day,
      group: labels[a.kind],
      cells: [
        dateTR(a.day),
        a.ref,
        a.name,
        labels[a.kind],
        cents(a.amount),
        a.posted ? "İşlendi" : "Bekliyor",
        data.shares
          .filter((s) => s.id === a.posted)
          .map((s) => pname(s.project) + " " + money(cents(s.amount)))
          .join(", "),
      ],
    }));
  } else {
    headers = [
      "Tarih",
      "Belge",
      "İşlem",
      "Cari",
      "Proje",
      "Borç hesabı",
      "Alacak hesabı",
      "Açıklama",
      "Tutar",
      "Durum",
      ...(fin ? ["Kod", "KDV", "Belge durumu", "Kaynak", "Muhasebe"] : []),
    ];
    totals = [8];
    rows = journal
      .filter((e) =>
        bank
          ? banks.some((a) => [e.dr, e.cr].includes(a.code))
          : fin
            ? ["expense", "fee", "revenue"].includes(kind(e)) &&
              (tab === 4 ||
                (tab === 1 ? kind(e) !== "revenue" : kind(e) === "revenue"))
            : true,
      )
      .filter(
        (e) =>
          (!party || who(e) === party) &&
          (!minimum || Number(e.amount) >= Number(minimum)) &&
          (!maximum || Number(e.amount) <= Number(maximum)),
      )
      .map((e) => {
        const m = data.meta[e.id],
          group = label(e),
          project =
            data.shares
              .filter((a) => a.id === e.id)
              .map((a) => pname(a.project))
              .join(", ") || proj(e);
        return {
          id: e.id,
          day: e.day,
          group,
          project,
          excluded: reversed.has(e.id) || !!e.reverses,
          cells: [
            dateTR(e.day),
            e.ref,
            group,
            account(who(e)),
            project,
            account(e.dr),
            account(e.cr),
            e.description,
            cents(e.amount),
            reversed.has(e.id)
              ? "İptal"
              : e.reverses
                ? "Ters kayıt"
                : paid(e)
                  ? "İşlendi"
                  : "Açık",
            ...(fin
              ? [
                  m.category,
                  cents(e.amount) - cents(m.base),
                  m.details.status || "",
                  m.details.source,
                  m.details.accounting || "",
                ]
              : []),
          ],
        };
      })
      .reverse();
  }

  const entry = journal.find((e) => e.id === id),
    meta = data.meta[id],
    current = rows.find((r) => r.id === id);
  function begin(action: string, key = "", override = "") {
    const e = journal.find((a) => a.id === key),
      m = data!.meta[key],
      a = cards.find((a) => a.code === key),
      person = data!.people.find((a) => a.id === key);
    const k =
      override ||
      (person
        ? person.kind
        : action === "card"
          ? category
          : action === "close"
            ? "close"
            : m
              ? m.kind
              : bank
                ? type
                : category);
    const f: Fields = {
      kind: k,
      op: action === "close" ? "post" : action,
      day: today,
      currency: unit,
      request: crypto.randomUUID(),
      description: labels[k] || "",
      vat: "0",
      active: "yes",
      method: "paid",
      status: "Yönetim",
      source: "Manuel",
      accounting: "Bekliyor",
    };
    if (action === "card" && a) {
      Object.assign(f, a, {
        ref: a.code,
        edit: "yes",
        currency: unit,
        active: a.active ? "yes" : "no",
      });
    }
    if (person) {
      Object.assign(f, {
        id: key,
        day: person.day,
        amount: String(person.amount),
        ref: person.ref,
        project: "general",
      });
      split([{ project: "", amount: String(person.amount) }]);
    }
    if (e && m) {
      Object.assign(f, {
        id: key,
        project: projectKey(m.project),
        party: m.party || "",
        amount: e.amount,
      });
      if (action === "correct") {
        const inc = ["deposit", "wireIn", "otherIn", "revenue"].includes(k);
        Object.assign(f, {
          ...m.details,
          amount: String(m.base),
          vat: String(m.vat),
          category: m.category || "",
          day: today,
          description: e.description,
          account: paid(e) ? (inc ? e.dr : e.cr) : "",
          other: inc ? e.cr : e.dr,
          method: paid(e) ? "paid" : "open",
        });
      }
    }
    update(f);
    attach(undefined);
    touch(false);
    message("");
    screen("edit");
  }
  function open(key: string) {
    select(key);
    screen(projects ? "report" : bank && card ? "ledger" : "inspect");
  }
  const k = form.kind,
    code = form.op === "card",
    isProject = form.op === "project",
    isCost = ["expense", "revenue", "fee"].includes(k),
    wire = ["wireIn", "wireOut", "otherIn", "otherOut"].includes(k),
    internal = ["transfer", "withdraw", "deposit"].includes(k),
    locked = k === "close" || staff;
  function set(key: string, v: string) {
    touch(true);
    const f = { ...form, [key]: v };
    if (key === "party") {
      f.invoice = "";
      if (
        !form.description ||
        form.description === labels[k] ||
        form.description === labels[k] + " · " + account(form.party)
      )
        f.description = labels[k] + " · " + account(v);
    }
    if (key === "invoice") {
      const invoice = journal.find((a) => a.invoice === v);
      if (invoice) f.project = projectKey(invoice.project);
    }
    if (key === "method") f.account = "";
    update(f);
  }
  function input(
    key: string,
    text: string,
    required = false,
    type = "text",
    ro = false,
  ) {
    return (
      <label>
        {text}
        <input
          name={key}
          value={form[key] ?? ""}
          required={required}
          type={type}
          max={type === "date" ? today : undefined}
          readOnly={ro}
          onChange={(e) => set(key, e.target.value)}
        />
      </label>
    );
  }
  type Option = string | [string, string];
  function options(list: Option[]) {
    return list.map((o) => {
      const [v, t] = typeof o === "string" ? [o, o] : o;
      return (
        <option key={v} value={v}>
          {t}
        </option>
      );
    });
  }
  function pick(
    key: string,
    text: string,
    list: Option[],
    required = true,
    disabled = false,
  ) {
    return (
      <label>
        {text}
        <select
          name={key}
          value={form[key] || ""}
          disabled={disabled}
          required={required}
          onChange={(e) => set(key, e.target.value)}
        >
          <option value="">Seçin</option>
          {options(list)}
        </select>
      </label>
    );
  }
  const parties: Option[] = data.parties.map((a) => [
    a.code,
    a.code + " · " + a.name,
  ]);
  const active: Option[] = ps
    .filter((a) => a.active)
    .map((a) => [a.id, a.name]);
  function accounts(types: string[]): Option[] {
    return book.accounts
      .filter(
        (a) =>
          types.includes(a.type) &&
          (a.type !== "bank" || banks.some((b) => b.code === a.code)),
      )
      .map((a) => [a.code, a.code + " · " + a.name]);
  }
  async function save() {
    if (busy) return;
    const b = { ...form };
    if (k === "close" && b.existing) {
      b.op = "match";
      b.parent = b.id;
      b.id = b.existing;
    }
    if (b.amount != null) b.amount = b.amount.replace(",", ".");
    if (b.vat) b.vat = b.vat.replace(",", ".");
    if (!code && !isProject && !(Number(b.amount) > 0))
      return message("Tutar girmelisiniz.");
    if (code && k === "bank" && !book.banks.includes(b.bank))
      return message("Listeden banka seçin.");
    if (b.op === "correct" && !b.reason?.trim())
      return message("Düzeltme gerekçesi gerekli.");
    wait(true);
    try {
      if (file) {
        if (file.size > 2097152) throw Error("En fazla 2 MB dosya seçin.");
        b.file = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = () => reject(Error("Dosya okunamadı"));
          r.readAsDataURL(file);
        });
      }
      const { error, data: result } = await db.rpc("money_desk", {
        c: company,
        op: b.op,
        b: staff
          ? {
              ...b,
              shares: shares.map((a) => ({
                ...a,
                amount: a.amount.replace(",", "."),
              })),
            }
          : b,
      });
      if (error)
        throw Error(
          error.code === "23505"
            ? "Kod, IBAN veya belge numarası daha önce kaydedilmiş."
            : error.message,
        );
      select(staff ? b.id : typeof result === "string" ? result : b.request);
      touch(false);
      screen("");
      refresh((n) => n + 1);
      message("Kaydedildi.");
    } catch (e) {
      message(String(e));
    } finally {
      wait(false);
    }
  }
  async function cancel(key: string) {
    const reason = prompt("Ters kayıt oluşturulacak. İptal gerekçesini yazın.");
    if (!reason?.trim()) return;
    wait(true);
    const { error } = await db.rpc("money_desk", {
      c: company,
      op: "cancel",
      b: { id: key, reason },
    });
    wait(false);
    message(error ? error.message : "Ters kayıt oluşturuldu.");
    refresh((x) => x + 1);
  }
  async function receipt() {
    const { data, error } = await db.rpc("money_desk", {
      c: company,
      op: "file",
      b: { id },
    });
    if (error || !data) return alert("Belgeye ulaşılamadı");
    const blob = await (await fetch(data)).blob();
    download("Belge." + blob.type.split("/")[1], blob);
  }
  let balance = 0;
  const ledger = journal
    .filter((e) => e.dr === id || e.cr === id)
    .map((e) => {
      const v = cents(e.amount),
        inc = e.dr === id;
      balance += inc ? v : -v;
      return {
        id: e.id,
        day: e.day,
        group: label(e),
        project: proj(e),
        cells: [
          dateTR(e.day),
          e.ref,
          e.description,
          label(e),
          inc ? v : 0,
          inc ? 0 : v,
          balance,
          account(who(e)),
          proj(e),
        ],
      };
    });
  const value = Number(form.amount?.replace(",", ".")) || 0,
    rate = Number(form.vat?.replace(",", ".")) || 0;
  const tax = Math.round(value * rate);
  return (
    <section className="trade" ref={root}>
      <div className="trade-tabs">
        {menus[area].map((s, i) => (
          <button
            key={s}
            aria-pressed={tab === i}
            onClick={() => {
              change(i);
              select("");
              message("");
              restrict("");
              min("");
              max("");
            }}
          >
            {s}
          </button>
        ))}
        {legacy}
        <button onClick={() => refresh((x) => x + 1)}>Yenile</button>
        <button onClick={exit}>Çıkış</button>
      </div>
      {msg && !mode && (
        <div role="status" className="trade-tools">
          {msg}
        </div>
      )}
      <Grid
        key={tab + unit}
        title={title}
        cols={headers}
        rows={rows}
        totals={totals}
        id={id}
        select={select}
        dates={!card && !projects}
        open={open}
        actions={(key) => {
          const row = journal.find((e) => e.id === key),
            m = data.meta[key],
            person = data.people.find((p) => p.id === key);
          const mutable =
            row &&
            m &&
            !reversed.has(key) &&
            !alive.some((a) => data.meta[a.id]?.parent === key) &&
            !data.shares.some((a) => a.id === key);
          return (
            <>
              {bank && !card && (
                <select
                  aria-label="İşlem türü"
                  value={type}
                  onChange={(e) => choose(e.target.value)}
                >
                  {options(Object.entries(labels).slice(0, 8))}
                </select>
              )}
              {!staff && tab !== (fin ? 4 : -1) && (
                <button
                  data-do="new"
                  className="primary"
                  disabled={!data.write}
                  onClick={() =>
                    begin(card ? "card" : project ? "project" : "post")
                  }
                >
                  {project ? "Yeni proje" : "Yeni"}
                </button>
              )}
              {staff && (
                <button
                  disabled={!person || !!person.posted || !data.write}
                  className="primary"
                  onClick={() => begin("post", key)}
                >
                  Öde ve projelere dağıt
                </button>
              )}
              {bank && card && (
                <button
                  disabled={!data.write}
                  onClick={() => begin("card", "", "cash")}
                >
                  Yeni kasa
                </button>
              )}
              {projects ? (
                <button
                  className="primary"
                  disabled={!key}
                  onClick={() => open(key)}
                >
                  Analiz Et
                </button>
              ) : (
                <button
                  disabled={!key}
                  onClick={() => {
                    select(key);
                    screen("inspect");
                  }}
                >
                  İncele
                </button>
              )}
              {card && (
                <button
                  disabled={!key || !data.write}
                  onClick={() => begin("card", key)}
                >
                  Düzenle / Pasif yap
                </button>
              )}
              {bank && card && (
                <button
                  data-do="ledger"
                  disabled={!key}
                  onClick={() => open(key)}
                >
                  Ekstre · Ctrl E
                </button>
              )}
              {mutable && data.write && (
                <>
                  {!m.parent && (
                    <button onClick={() => begin("correct", key)}>
                      Düzelt
                    </button>
                  )}
                  {!paid(row) && (
                    <button onClick={() => begin("close", key)}>
                      Öde / Tahsil et
                    </button>
                  )}
                  <button disabled={busy} onClick={() => cancel(key)}>
                    İptal · Ters kayıt
                  </button>
                </>
              )}
            </>
          );
        }}
      >
        {!staff && (
          <select
            aria-label="Para birimi"
            value={unit}
            onChange={(e) => {
              currency(e.target.value);
              select("");
            }}
          >
            {options(units)}
          </select>
        )}
        {!card && !projects && !staff && (
          <>
            <select
              aria-label="Cari filtre"
              value={party}
              onChange={(e) => restrict(e.target.value)}
            >
              <option value="">Tüm cariler</option>
              {options(parties)}
            </select>
            <input
              className="w-24"
              type="number"
              placeholder="En az"
              value={minimum}
              onChange={(e) => min(e.target.value)}
            />
            <input
              className="w-24"
              type="number"
              placeholder="En çok"
              value={maximum}
              onChange={(e) => max(e.target.value)}
            />
          </>
        )}
      </Grid>
      {archive}
      {mode === "report" && (
        <Report
          data={data}
          project={id}
          title={name + " · " + pname(id)}
          unit={unit}
          today={today}
          close={close}
        />
      )}
      {mode === "ledger" && (
        <Modal title="Banka hesap ekstresi" close={close}>
          <Grid
            title={name + " · " + account(id) + " · " + unit}
            totals={[4, 5]}
            rows={ledger}
            cols={[
              "Tarih",
              "Belge",
              "Açıklama",
              "Tür",
              "Giriş",
              "Çıkış",
              "Bakiye",
              "Cari",
              "Proje",
            ]}
            ledger
            id={ledgerRow}
            select={selectLedger}
            dates
            open={showLedger}
            actions={key=><button disabled={!key} onClick={()=>showLedger(key)}>Hareketi aç</button>}

          />
        </Modal>
      )}
      {mode==="ledger"&&ledgerDetail&&<Modal small title="Banka hareket fişi" close={()=>showLedger("")}><div className="trade-fields">{ledger.filter(r=>r.id===ledgerDetail).map(r=>r.cells.map((v,i)=><label key={i}>{["Tarih","Belge","Açıklama","Tür","Giriş","Çıkış","Bakiye","Cari","Proje"][i]}<input readOnly value={tr(v)}/></label>))}</div></Modal>}
      {mode === "inspect" && current && (
        <Modal small title={title} close={close}>
          <div className="trade-fields">
            {headers.map((s, i) => (
              <label key={s}>
                {s}
                <input readOnly value={tr(current.cells[i])} />
              </label>
            ))}
          </div>
          {meta?.file && <button onClick={receipt}>Belgeyi indir</button>}
          {entry && <p className="p-3">Kayıt {entry.id}</p>}
        </Modal>
      )}

      {mode === "edit" && (
        <Modal
          title={
            (code ? "Hesap kartı" : isProject ? "Proje kartı" : labels[k]) +
            " · " +
            name +
            " · " +
            unit
          }
          close={close}
          small
        >
          <form
            className="overflow-auto"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <div className="trade-fields">
              {input(
                "ref",
                code
                  ? k === "bank"
                    ? "Banka kodu"
                    : "Hesap kodu"
                  : isProject
                    ? "Proje kodu"
                    : "Belge numarası",
                !form.existing,
                "text",
                !!form.edit,
              )}
              {code || isProject ? (
                <>
                  {input("name", isProject ? "Proje adı" : "Hesap adı", true)}
                  {code &&
                    pick("active", "Durum", [
                      ["yes", "Aktif"],
                      ["no", "Pasif"],
                    ])}
                  {code && k === "bank" && (
                    <>
                      <label>
                        Banka adı
                        <input
                          list="bank-catalog"
                          required
                          value={form.bank || ""}
                          onChange={(e) => set("bank", e.target.value)}
                          placeholder="Banka ara…"
                        />
                      </label>
                      <datalist id="bank-catalog">
                        {options(data.banks)}
                      </datalist>
                      {input("branch", "Şube adı")}
                      {input("branchCode", "Şube kodu")}
                      {input("number", "Hesap numarası")}
                      {input("iban", "IBAN")}
                      {pick("accountType", "Hesap türü", [
                        "Vadesiz",
                        "Vadeli",
                        "Katılım",
                        "Kredi",
                        "Diğer",
                      ])}
                      {pick("currency", "Para birimi", units)}
                      {input("address", "Adres")}
                      {input("description", "Açıklama")}
                    </>
                  )}
                </>
              ) : (
                <>
                  {input("day", "İşlem tarihi", true, "date", staff)}
                  {(wire || isCost) &&
                    pick(
                      "party",
                      "Cari hesap",
                      parties,
                      wire || form.method === "open",
                    )}
                  {wire &&
                    pick(
                      "invoice",
                      "Fatura · isteğe bağlı",
                      alive
                        .filter(
                          (e) =>
                            e.invoice &&
                            e.party === form.party &&
                            ["sale", "service_out"].includes(e.kind) ===
                              k.endsWith("In") &&
                            Number(e.amount) > Number(e.paid),
                        )
                        .map((e) => [
                          e.invoice!,
                          e.ref + " · " + pname(e.project),
                        ]),
                      false,
                    )}
                  {(isCost || staff) &&
                    pick(
                      "category",
                      k === "revenue"
                        ? "Gelir kodu"
                        : k === "advance"
                          ? "Avans hesabı"
                          : "Gider kodu",
                      accounts([
                        k === "revenue"
                          ? "revenue"
                          : k === "advance"
                            ? "asset"
                            : "expense",
                      ]),
                    )}
                  {isCost &&
                    k !== "fee" &&
                    pick("method", "Ödeme durumu", [
                      ["paid", k === "revenue" ? "Tahsil edildi" : "Ödendi"],
                      ["open", "Açık hesap"],
                    ])}
                  {k === "close" &&
                    pick(
                      "existing",
                      "Mevcut havale ile eşleştir",
                      alive
                        .filter((a) => {
                          const m = book.meta[a.id],
                            original = book.meta[form.id];
                          return (
                            m &&
                            !m.parent &&
                            m.project === original.project &&
                            m.party === original.party &&
                            a.day >= (entry?.day || "") &&
                            cents(a.amount) === cents(form.amount) &&
                            (original.kind === "expense"
                              ? ["wireOut", "otherOut"]
                              : ["wireIn", "otherIn"]
                            ).includes(m.kind)
                          );
                        })
                        .map((a) => [
                          a.id,
                          a.ref +
                            " · " +
                            dateTR(a.day) +
                            " · " +
                            money(cents(a.amount)),
                        ]),
                      false,
                    )}
                  {form.method !== "open" &&
                    !form.existing &&
                    pick(
                      "account",
                      bank && k !== "close"
                        ? "Banka hesabı"
                        : "Banka veya kasa",
                      accounts(
                        bank && k !== "close" ? ["bank"] : ["bank", "cash"],
                      ),
                    )}
                  {internal &&
                    pick(
                      "other",
                      k === "transfer" ? "Hedef banka" : "Kasa",
                      accounts([k === "transfer" ? "bank" : "cash"]),
                    )}
                  {input("amount", "Tutar", false, "text", locked)}
                  {isCost && (
                    <>
                      {input("vat", "KDV %")}
                      {pick("status", "Belge durumu", [
                        "Yönetim",
                        "Resmî",
                        "Belge bekleniyor",
                      ])}
                      {pick("source", "Kayıt kaynağı", [
                        "Manuel",
                        "Banka",
                        "Fiş",
                        "Mali müşavir",
                      ])}
                      {pick("accounting", "Muhasebeleştirme", [
                        "Bekliyor",
                        "İletildi",
                        "Muhasebeleştirildi",
                        "Kapsam dışı",
                      ])}
                      <label>
                        Belge veya fiş
                        <input
                          type="file"
                          accept="application/pdf,image/png,image/jpeg"
                          onChange={(e) => {
                            touch(true);
                            attach(e.target.files?.[0]);
                          }}
                        />
                      </label>
                      <p>
                        KDV {money(tax)} · Genel toplam{" "}
                        {money(Math.round(value * 100) + tax)} {unit}
                      </p>
                    </>
                  )}
                  {!staff ? (
                    pick(
                      "project",
                      "Proje",
                      active,
                      true,
                      !!form.invoice || k === "close",
                    )
                  ) : (
                    <>
                      {shares.map((s, i) => (
                        <div key={i}>
                          <label>
                            Proje
                            <select
                              required
                              value={s.project}
                              onChange={(e) => {
                                touch(true);
                                split(
                                  shares.map((a, j) =>
                                    i === j
                                      ? { ...a, project: e.target.value }
                                      : a,
                                  ),
                                );
                              }}
                            >
                              <option value="">Seçin</option>
                              {options(active)}
                            </select>
                          </label>
                          <label>
                            Pay
                            <input
                              required
                              value={s.amount}
                              onChange={(e) => {
                                touch(true);
                                split(
                                  shares.map((a, j) =>
                                    i === j
                                      ? { ...a, amount: e.target.value }
                                      : a,
                                  ),
                                );
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              split(shares.filter((_, j) => i !== j))
                            }
                          >
                            Kaldır
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          split([...shares, { project: "", amount: "" }])
                        }
                      >
                        Proje ekle
                      </button>
                    </>
                  )}
                  {input("description", "Açıklama", true)}
                  {form.existing && (
                    <p>Seçili havale bağlanır. Yeni fiş oluşturulmaz.</p>
                  )}
                  {wire && !form.invoice && (
                    <p>
                      Faturasız havale nakit hareketi olarak izlenir. Mevcut
                      açık fişi ödemek için fiş listesinden Öde / Tahsil et
                      seçin.
                    </p>
                  )}
                  {form.op === "correct" && (
                    <>
                      {input("reason", "Düzeltme gerekçesi", true)}
                      <p>
                        Önceki fiş ters kayıtla kapanır. Yeni belge numarası
                        kullanın.
                      </p>
                    </>
                  )}
                </>
              )}
            </div>
            {msg && (
              <p role="alert" className="p-2 text-red-800">
                {msg}
              </p>
            )}
            <div className="trade-tools">
              <button data-do="save" className="primary" disabled={busy}>
                Kaydet · Ctrl S
              </button>
              <button type="button" onClick={close}>
                Vazgeç
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
