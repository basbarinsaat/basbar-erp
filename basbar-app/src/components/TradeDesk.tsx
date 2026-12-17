"use client";
import { useEffect, useState, useRef, type ReactNode } from "react";
import { createClient } from "../lib/supabase/client";
import {
  invoiceTypes,
  moves,
  stages,
  blank,
  calc,
  withholding,
  minorAmount,
  keyOf,
  linkedBill,
  type Fields,
  type Line,
  type Data,
  type Bill,
  type Entry,
  type EventRow,
} from "../lib/trade";
import {compareMovement} from "../lib/financial-order";
import FinanceReport from "./FinanceReport";
import type {ReportKind} from "../lib/finance-reports";
import CariEditor,{groups,type IndexData} from "./CariEditor";
import CariDetail from "./CariDetail";
import {CariTable,CariOutput} from "./CariReport";
import {partyBook,distribution,partyReport,reportNames} from "../lib/cari-analysis";
import ChequeFields from "./ChequeFields";
import Grid, { money, dateTR, lower, download, type Row } from "./TradeGrid";
const tabs = [
  [
    "Cari Kart",
    "Cari Hareket",
    "Cari Ağacı",
    "Virman",
    "Cari Kart Raporları",
    "Cari Hareket Raporları",
  ],
  ["Faturalar", "Fatura Raporları"],
  [
    "Çek Girişleri",
    "Senet Girişleri",
    "Çek Hareketleri",
    "Senet Hareketleri",
    "Çek Raporları",
    "Senet Raporları",
  ],
];
const empty: Data = {
  write: false,
  parties: [],
  accounts: [],
  journal: [],
  stock: [],
  projects: [],
  bills: [],
  linked: [],
};
const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(
    new Date(),
  );
const plus = (s: string, n: number) => {
  const d = new Date(s);
  return isNaN(d.getTime() + n * 86400000)
    ? ""
    : new Date(+d + n * 86400000).toISOString().slice(0, 10);
};
const options = (o: Fields) =>
  Object.entries(o).map(([k, v]) => (
    <option key={k} value={k}>
      {v}
    </option>
  ));
function statusName(k: string, out: boolean) {
  return out && k === "paid"
    ? "Ödendi"
    : out && k === "held"
      ? "Ödeme bekliyor"
      : stages[k];
}
export function Modal({
  title,
  close,
  children,
  small = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  small?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={"trade-dialog " + (small ? "small" : "")}
      onCancel={(e) => {
        e.stopPropagation();
        e.preventDefault();
        close();
      }}
    >
      <div className="trade-caption">
        {title}
        <button onClick={close}>Çıkış ×</button>
      </div>
      {children}
    </dialog>
  );
}
export default function TradeDesk({
  company,
  name,
  module,
  exit,
  children,
}: {
  company: string;
  name: string;
  module: number;
  exit: () => void;
  children: ReactNode;
}) {
  const [db] = useState(createClient),
    [data, set] = useState<Data>(empty),
    [loading, load] = useState(true),
    [version, reload] = useState(0);
  const [index,setIndex]=useState<IndexData>({admin:false,cards:{},series:{}}),[editor,editCard]=useState<string|null>(null),[detailCode,detailCard]=useState(""),[reportId,setReportId]=useState(0),[reportQuery,setReportQuery]=useState(""),[reportDay,setReportDay]=useState(today());
  useEffect(()=>{if(module!==0)return;let live=true;db.rpc("cari_desk",{c:company,op:"index",b:{}}).then(r=>{if(live){if(r.error)error("Cari ek bilgileri yüklenemedi.");else {setIndex(r.data)}}});return()=>{live=false}},[db,company,module,version]);
  const [parentGroup,setParentGroup]=useState(""),[groupName,setGroupName]=useState("");
  const [tab, go] = useState(0),
    [id, select] = useState(""),
    [focus, scroll] = useState(""),
    [currency, unit] = useState("TRY"),
    [err, error] = useState(""),
    [busy, lock] = useState(false);
  const [op, mode] = useState(""),
    [f, form] = useState<Fields>({}),
    [lines, rows] = useState<Line[]>([]),
    [files, attach] = useState<File[]>([]);
  const [report,showReport]=useState<ReportKind|null>(null);
  const [statement, ledger] = useState(""),
    [source, view] = useState(""),
    [legacy, more] = useState(false),
    [picker, pick] = useState(false),
    [search, query] = useState(""),
    [filterCode, filterBy] = useState(""),
    [lineId, mark] = useState(0),
    [other, switchTab] = useState(false),
    [choice, choose] = useState(""),
    [until, due] = useState("");
  const [selectedEntry, highlight] = useState("");
  const saving = useRef(false);
  const initialForm=useRef("");
  const changed=!!op&&(files.length>0||JSON.stringify([f,lines])!==initialForm.current);
  useEffect(()=>{if(!changed)return;const guard=(e:BeforeUnloadEvent)=>e.preventDefault();window.addEventListener("beforeunload",guard);return()=>window.removeEventListener("beforeunload",guard)},[changed]);
  useEffect(() => {
    let live = true;
    db.rpc("trade_desk", { c: company, op: "read", b: {} }).then(
      ({ data, error: e }) => {
        if (!live) return;
        load(false);
        if (e)
          error(
            e.code === "42501"
              ? "Finans ve proje erişimi gerekli."
              : "Kayıtlar alınamadı. Yenileyin.",
          );
        else set(data);
      },
    );
    return () => {
      live = false;
    };
  }, [db, company, version]);
  const cari = module === 0,
    inv = module === 1,
    checks = module === 2,
    card = cari && [0, 2, 4].includes(tab),
    history = checks && [2, 3].includes(tab);
  const instrument = detailCode&&op==="bill" ? (f.instrument||"cheque") : tab % 2 ? "note" : "cheque",
    label = tab % 2 ? "Senet" : "Çek";
  const kinds: Fields = inv
    ? invoiceTypes
    : checks
      ? {
          in: "Alınan " + label + "ler",
          out: "Verilen " + label + "ler",
          old_in: "Alınan Devir " + label + "leri",
          old_out: "Verilen Devir " + label + "leri",
        }
      : tab === 3
        ? { transfer: "Virman" }
        : moves;
  const kind = choice || Object.keys(kinds)[0];
  const project = (v: string | null) =>
    data.projects.find((a) => a.id === v)?.name || (!v ? "MERKEZ" : "—");
  const party = (code: string) => data.parties.find((a) => a.code === code);
  const account = (code: string) =>
    party(code)?.name ||
    data.accounts.find((a) => a.code === code)?.name ||
    code ||
    "";
  const acctType = (code: string) =>
    data.accounts.find((a) => a.code === code)?.type;
  const bills = [...data.bills, ...data.linked.map((b) => linkedBill(b, data))];
  const entries = data.journal.filter((e) => e.currency === currency).sort(compareMovement);
  const doc = (v: string) => entries.find((e) => e.id === v);
  const bill = (v: string) => bills.find((b) => b.id === v.split(":")[0]);
  const current = bill(f.id || "") || bill(id);
  const last = current?.events.at(-1);
  const fmt = (e: Entry) => {
    if (invoiceTypes[e.kind] || moves[e.kind])
      return invoiceTypes[e.kind] || moves[e.kind];
    if (e.invoice) return e.party === e.dr ? "Satış faturası" : "Alış faturası";
    if (e.reverses) return "Ters kayıt";
    const b = e.bill ? bill(e.bill) : bills.find((b) => b.payment === e.id);
    if (b)
      return b.events.at(-1)?.status === "endorse"
        ? (b.instrument === "note" ? "Ciro edilen senet" : "Ciro edilen çek")
        : (b.outgoing ? "Verilen " : "Alınan ") +
            (b.instrument === "note" ? "senet" : "çek");
    return acctType(e.dr) === "bank"
      ? "Gelen havale"
      : acctType(e.cr) === "bank"
        ? "Giden havale"
        : acctType(e.dr) === "cash"
          ? "Nakit tahsilat"
          : acctType(e.cr) === "cash"
            ? "Nakit ödeme"
            : "Cari fiş";
  };
  const journal = (code: string) => {
    let balance = 0;
    const result: Row[] = entries
      .filter((e) =>
        code ? [e.dr, e.cr].includes(code) : !!(party(e.dr) || party(e.cr)),
      )
      .filter((e) => code || tab !== 3 || e.kind === "transfer")
      .map((e) => {
        const p = code || e.party || (party(e.dr) ? e.dr : e.cr),
          v = minorAmount(e),
          dr = e.dr === p ? v : 0,
          cr = v - dr;
        balance += cr - dr;
        return {
          id: e.id,
          day: e.day,
          group: code ? undefined : fmt(e),
          project: code ? undefined : project(e.project),
          cells: [
            dateTR(e.day),
            e.ref || e.id,
            e.description,
            fmt(e),
            dr,
            cr,
            ...(code
              ? [balance]
              : [
                  account(p),
                  account(p === e.dr ? e.cr : e.dr),
                  project(e.project),
                ]),
          ],
        };
      });
    // Non-cash custody updates are shown without posting the principal again.
    if (code) {
      for (const b of bills.filter((b) => b.currency === currency)) {
        for (const h of b.events) {
          if (h.entry || h.party !== code) continue;
          const title =
            (b.outgoing ? "Verilen " : "Alınan ") +
            (b.instrument === "note" ? "senet" : "çek");
          result.push({
            id: b.id + ":" + h.seq,
            day: h.day,
            tone: h.status,
            cells: [
              dateTR(h.day),
              b.ref,
              statusName(h.status, b.outgoing) +
                " · " +
                money(Math.round(b.amount * 100)) +
                " · " +
                project(h.project),
              title,
              0,
              0,
              0,
            ],
          });
        }
      }
      const source=new Map(entries.map(e=>[e.id,e]));
      const order=(row:Row)=>source.get(row.id)??{id:row.id,day:row.day||""};
      result.sort((a,b)=>compareMovement(order(a),order(b)));
      let running = 0;
      for (const row of result) {
        running += Number(row.cells[5]) - Number(row.cells[4]);
        row.cells[6] = running;
      }
    }
    return result;
  };
  const cols = card
    ? [
        "Cari Kodu",
        "Cari Unvanı",
        "Borç",
        "Alacak",
        "Bakiye",
        "B/A",
        "Telefon",
        "İl",
        "İlçe",
      ]
    : cari
      ? [
          "Tarih",
          "Fiş No",
          "Açıklama",
          "İşlem Tipi",
          "Borç",
          "Alacak",
          "Cari Hesap",
          "Karşı Hesap",
          "Proje",
        ]
      : inv
        ? [
            "Tarih",
            "Fatura No",
            "Cari Kodu",
            "Cari Unvanı",
            "Fatura Türü",
            "Açıklama",
            "Ara Toplam",
            "İskonto",
            "KDV",
            "Genel Toplam",
            "Proje",
            "Vade",
            "Ödeme Durumu",
          ]
        : history
          ? [
              "Tarih",
              "Belge No",
              "Önceki Durum",
              "Durum",
              "Cari Hesap",
              "Banka / Kasa",
              "Proje",
              "Açıklama",
              "Kullanıcı",
            ]
          : [
              "Kayıt",
              "Vade",
              label + " No",
              "Alındığı Cari",
              "Verildiği Cari",
              "Asıl Sahibi",
              "Banka",
              "Şube",
              "Tutar",
              "Döviz",
              "Proje",
              "Durum",
              "Açıklama",
              "Yön",
            ];
  const eventRow = (b: Bill, h: EventRow): Row => ({
    id: b.id + ":" + h.seq,
    day: h.day,
    project: project(h.project),
    group: statusName(h.status, b.outgoing),
    tone: h.status,
    cells: [
      dateTR(h.day),
      b.ref,
      statusName(h.prior, b.outgoing) || "—",
      statusName(h.status, b.outgoing),
      account(h.party),
      account(h.account),
      project(h.project),
      h.description,
      h.actor,
    ],
  });
  const list: Row[] = [];
  if (card) {
    for (const p of data.parties) {
      let dr = 0,
        cr = 0;
      for (const e of entries) {
        if (e.dr === p.code) dr += minorAmount(e);
        if (e.cr === p.code) cr += minorAmount(e);
      }
      const side = dr > cr ? "B" : cr > dr ? "A" : "—";
      list.push({
        id: p.code,
        searchText:[index.cards[p.code]?.short,index.cards[p.code]?.vkn,p.code].join(" "),
        group:
          tab === 2
            ? [index.cards[p.code]?.group||"Grupsuz",index.cards[p.code]?.subgroup].filter(Boolean).join(" / ")
            : side === "B"
              ? "Borçlu"
              : side === "A"
                ? "Alacaklı"
                : "Sıfır",
        cells: [
          index.cards[p.code]?.display||p.code,
          p.name,
          dr,
          cr,
          cr - dr,
          side,
          p.phone,
          p.city,
          p.town,
        ],
      });
    }
  } else if (cari)
    list.push(
      ...journal("")
        .filter(
          (r) =>
            tab !== 1 ||
            !filterCode ||
            [doc(r.id)?.dr, doc(r.id)?.cr].includes(filterCode),
        )
        .reverse(),
    );
  else if (inv) {
    for (const e of entries
      .slice()
      .reverse()
      .filter((e) => e.invoice || invoiceTypes[e.kind])) {
      const d = e.details,
        k = e.kind || (e.party === e.dr ? "sale" : "purchase"),
        v = minorAmount(e);
      list.push({
        id: e.id,
        day: e.day,
        tone: k,
        group: fmt(e),
        project: project(e.project),
        cells: [
          dateTR(e.day),
          e.ref,
          e.party,
          account(e.party),
          fmt(e),
          e.description,
          d ? Math.round(d.subtotal * 100) : v,
          d ? Math.round(d.discount * 100) : "—",
          d ? Math.round(d.vat * 100) : "—",
          v + Math.round((d?.withheld || 0)*100),
          project(e.project),
          dateTR(e.due || d?.due),
          entries.some((x) => x.reverses === e.id)
            ? "Ters kayıt"
            : k.startsWith("return")
              ? "İade"
              : !e.paid
                ? "Açık"
                : Math.round(e.paid * 100) >= v
                  ? "Kapandı"
                  : "Kısmi",
        ],
      });
    }
  } else
    for (const b of bills.filter(
      (b) =>
        b.instrument === instrument &&
        b.currency === currency &&
        (!until || b.due <= until),
    )) {
      if (history) {
        list.push(...b.events.map((h) => eventRow(b, h)));
        continue;
      }
      const h = b.events.at(-1)!,
        state = statusName(h.status, b.outgoing);
      list.push({
        id: b.id,
        day: b.issued,
        tone: h.status,
        group: state,
        project: project(h.project),
        cells: [
          dateTR(b.issued),
          dateTR(b.due),
          b.ref,
          b.outgoing ? "" : account(b.party),
          b.outgoing
            ? account(b.party)
            : h.status === "endorse"
              ? account(h.party)
              : "",
          b.holder,
          b.bank,
          b.branch,
          Math.round(b.amount * 100),
          currency,
          project(h.project),
          state +
            (["held", "bank", "pledge", "bounce"].includes(h.status) &&
            b.due < today()
              ? " · Vadesi geçti"
              : ""),
          b.memo,
          (b.outgoing ? "Verilen" : "Alınan") + (b.carry ? " · Devir" : ""),
        ],
      });
    }
  const update = (k: string, v: string) => form((s) => {
    if (op === "status" && current?.invoice && ["kind","other","project"].includes(k)) {
      const next = {...s,[k]:v,destination:""};
      if (k === "kind") return {...next,other:"",description:current.ref+" · "+statusName(v,current.outgoing),project:v==="endorse"?s.project:keyOf(current.project)};
      return next;
    }
    return {...s,[k]:v};
  });
  const refresh = () => {
    load(true);
    error("");
    reload((n) => n + 1);
  };
  function close() {
    if (!saving.current && (!changed || confirm("Kaydedilmemiş değişikliklerden vazgeçilsin mi?"))) {
      mode("");
      error("");
      form({});
      attach([]);
    }
  }
  function start(action: string, key = id, preset:Fields={}) {
    if (!data.write || saving.current) return;
    if(action==="edit"||action==="create"){editCard(action==="create"?"":key);return}
    const b = bill(key),
      h = b?.events.at(-1);
    const date = today();
    const base: Fields = {
      request: crypto.randomUUID(),
      day: date,
      due: date,
      days: "0",
      time: new Date().toLocaleTimeString("tr-TR", {
        timeZone: "Europe/Istanbul",
        hour: "2-digit",
        minute: "2-digit",
      }),
      currency,
      kind,
      priceType: "KDV hariç",
      instrument,
    };
    if (action === "edit" || action === "archive")
      Object.assign(base, party(key), { ref: key });
    if (action === "move" && tab === 1 && filterCode) base.party = filterCode;
    if (action === "taxpay") {
      const invoice = doc(key);
      const paid = entries.filter(e=>e.taxSettlement===key && !entries.some(r=>r.reverses===e.id)).reduce((s,e)=>s+minorAmount(e),0);
      Object.assign(base,{id:key,amount:((Math.round((invoice?.details?.withheld || 0)*100)-paid)/100).toFixed(2)});
    }
    if (action === "create") base.kind = "customer";
    if (action === "invoice") {
      const candidates = data.accounts.filter(
        (a) =>
          a.type ===
          (["purchase", "service_in", "return_out"].includes(kind)
            ? "expense"
            : "revenue"),
      );
      if (candidates.length === 1) base.other = candidates[0].code;
    }
    if (action === "status" || action === "revise" || action === "identity") {
      if (!b || !h) return;
      Object.assign(base, {
        id: b.id,
        seq: String(h.seq),
        project: keyOf(h.project),
        ref: b.ref,
        kind: b.invoice ? h.status==="bounce" ? "held" : "paid" : "",
        other: h.account || "",
        bank: b.bank,
        bankAccount:b.bankAccount||"",
        branch: b.branch,
        holder: b.holder,
        account_no: b.account_no,
        due: b.due,
        description:
          action === "revise"
            ? b.memo
            : b.ref + " · " + (b.invoice ? statusName("paid", b.outgoing) : ""),
      });
    }
    Object.assign(base,preset);
    const initialLines=[blank()];
    initialForm.current=JSON.stringify([base,initialLines]);
    form(base);
    mode(action);
    error("");
    rows(initialLines);
    mark(0);
    switchTab(false);
  }
  function create() {
    start(card ? "create" : cari ? "move" : inv ? "invoice" : "bill");
  }
  function inspect(key: string) {
    if (card) detailCard(key);
    else view(key);
  }
  function transactions(code: string) {
    go(1);
    select("");
    choose("");
    filterBy(code);
  }
  const isPartyPayment=op==="move"&&["pay","collect"].includes(f.kind);
  const eligible=isPartyPayment&&f.party?partyBook(data,f.party,currency,f.day||today()).invoices.filter(i=>i.open>0&&i.owed===(f.kind==="pay")):[];
  const [splits,setSplits]=useState<Record<string,number>>({});
  useEffect(()=>setSplits({}),[op,f.request,f.party,f.kind,f.day,currency]);
  const service = f.kind?.startsWith("service");
  const used = lines.filter((l) => l.name || l.price || l.sku || l.note);
  const sums = used.reduce(
    (s, l) => calc(l).map((v, i) => v + s[i]),
    [0, 0, 0, 0],
  );
  const withheld = used.reduce((sum,l)=>sum+withholding(l),0);
  const excise = sums[3] - sums[0] + sums[1] - sums[2];
  async function save() {
    if (!op || saving.current || !data.write || picker) return;
    if (["invoice", "move", "bill", "status"].includes(op) && !f.project) {
      switchTab(true);
      error("Proje veya MERKEZ seçin.");
      return;
    }
    saving.current = true;
    lock(true);
    error("");
    try {
      if (op === "status" && !f.kind) throw Error("Yeni durum seçin.");
      if (op === "invoice" && !f.other) {
        switchTab(true);
        throw Error("Gelir veya gider hesabını seçin.");
      }
      const b: Record<string, unknown> = {
        ...f,
        amount: f.amount?.replace(",", "."),
      };
      if (op === "invoice") {
        if (
          !used.length ||
          used.some((l) => !l.vat || !l.price || (!service && !l.id))
        )
          throw Error("Kalem, fiyat ve KDV alanlarını tamamlayın.");
        if (used.some(l=>!/^\d{1,12}([.,]\d{1,2})?$/.test(l.excise || "0") || !/^(10|[0-9])$/.test(l.tenths || "0"))) throw Error("Satır ÖTV tutarını ve tevkifat payını (0–10) kontrol edin.");
        if(withheld && !f.taxAccount) throw Error("Tevkifat hesabı seçin.");
        b.amount = ((sums[3] - withheld) / 100).toFixed(2);
        b.lines = used.map((l) => ({
          ...l,
          qty: l.qty.replace(",", "."),
          price: l.price.replace(",", "."),
          vat: l.vat.replace(",", "."),
          excise: (l.excise || "0").replace(",", "."),
          discount: l.discount.replace(",", "."),
        }));
        if (files.reduce((s, x) => s + x.size, 0) > 3000000)
          throw Error("Eklerin toplamı en fazla 3 MB olabilir.");
        b.files = await Promise.all(
          files.map(
            (file) =>
              new Promise((resolve, reject) => {
                const r = new FileReader();
                r.onerror = () => reject(Error("Dosya okunamadı"));
                r.onload = () =>
                  resolve({
                    name: file.name,
                    body: String(r.result).split(",")[1],
                  });
                r.readAsDataURL(file);
              }),
          ),
        );
      }
      if((op==="bill" && instrument==="cheque")||op==="identity"){b.photos=Object.fromEntries(["front","back"].filter(k=>f[k]).map(k=>[k,f[k]]));delete b.front;delete b.back;}
      const linked = op === "status" && current?.invoice;
      const r = linked
        ? await db.rpc("finance_flow", {
            c: company,
            op: f.kind === "endorse" ? "endorse" : f.kind === "paid" ? "settle" : "custody",
            body: {
              ...f,
              ref: f.request,
              promise: current?.id,
              invoice: current?.invoice,
              destination: f.kind === "endorse" ? f.destination || null : null,
            },
          })
        : isPartyPayment?await db.rpc("cari_payment",{c:company,b,parts:Object.entries(splits).filter(([,v])=>v>0).map(([invoice,amount])=>({invoice,amount:(amount/100).toFixed(2),request:crypto.randomUUID()}))}):await db.rpc("trade_desk", { c: company, op, b });
      if (r.error)
        throw Error(
          r.error.code === "23505"
            ? "Bu işlem veya belge numarası zaten kayıtlı."
            : r.error.code === "42501"
              ? "Bu işlem için yetkiniz yok."
              : r.error.code === "P0001" || r.error.code === "22023"
                ? r.error.message
                : "Bilgileri ve bağlantıyı kontrol edin. Kaydı yenileyerek doğrulayın.",
        );
      const next = linked ? current!.id : r.data.id;
      select(next);
      if (!["edit", "archive", "revise", "status"].includes(op)) scroll(next);
      mode("");
      form({});
      attach([]);
      refresh();
    } catch (e) {
      error(e instanceof Error ? e.message : "Kayıt tamamlanamadı.");
    } finally {
      saving.current = false;
      lock(false);
    }
  }
  function showPicker() {
    query("");
    pick(true);
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if(detailCode&&!op&&!source&&editor===null&&!statement&&!report&&e.ctrlKey&&e.key.toLowerCase()==="e"){e.preventDefault();ledger(detailCode);return}
      if(cari&&!op&&!source&&editor===null&&!statement&&!report&&!picker&&detailCode&&e.key==="F10"){e.preventDefault();showPicker();return}
      if (legacy || picker || source || editor!==null || detailCode&&!op || report) return;
      const key = e.key.toLowerCase(),
        mod = e.ctrlKey || e.altKey;
      if(cari && mod && key==="f" && !op && !statement && !report){
        const input=document.querySelector<HTMLInputElement>('.trade input[placeholder="Listede ara…"]');
        if(input){e.preventDefault();input.focus();input.select()}
      } else if (key === "f10" || (e.altKey && key === "k")) {
        e.preventDefault();
        if (["invoice", "move", "bill"].includes(op)) showPicker();
        else if (card && !op && !statement) showPicker();
      } else if (
        mod &&
        key === "e" &&
        card &&
        id &&
        !op &&
        document.querySelector(".trade-grid tr[aria-selected=true]")
      ) {
        e.preventDefault();
        ledger(id);
      } else if (mod && key === "n" && !op && !statement) {
        e.preventDefault();
        create();
      } else if (mod && key === "s" && op) {
        e.preventDefault();
        void save();
      } else if (mod && key === "p") {
        e.preventDefault();
        window.print();
      } else if (
        key === "enter" &&
        op &&
        e.target instanceof HTMLElement &&
        e.target.matches("input,select")
      ) {
        e.preventDefault();
        const fields = Array.from(
          document.querySelectorAll<HTMLElement>(
            "dialog[open] input:not([readonly]),dialog[open] select:not(:disabled)",
          ),
        );
        fields[fields.indexOf(e.target) + 1]?.focus();
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });

  const input = (key: string, title: string, type = "text", ro = false) => (
    <label>
      {title}
      <input
        aria-label={title}
        type={type}
        readOnly={ro}
        value={f[key] ?? ""}
        onChange={(e) => {
          const v = e.target.value;
          if (key === "day" && op === "invoice")
            form({ ...f, day: v, due: plus(v, +f.days) });
          else if (key === "days")
            form({ ...f, days: v, due: plus(f.day, +v) });
          else if (key === "due" && op === "invoice")
            form({
              ...f,
              due: v,
              days: String((Date.parse(v) - Date.parse(f.day)) / 86400000 || 0),
            });
          else update(key, v);
        }}
      />
    </label>
  );
  const dropdown = (
    key: string,
    title: string,
    opts: ReactNode,
    disabled = false,
  ) => (
    <label>
      {title}
      <select
        aria-label={title}
        value={f[key] || ""}
        disabled={disabled}
        onChange={(e) => update(key, e.target.value)}
      >
        <option value="">Seçin…</option>
        {opts}
      </select>
    </label>
  );
  const projects = dropdown(
    "project",
    "Proje *",
    <>
      <option value="general">MERKEZ</option>
      {data.projects
        .filter((x) => x.active)
        .map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
    </>,
    !!current?.invoice && op === "status" && f.kind !== "endorse",
  );
  const accounts = (...types: string[]) =>
    data.accounts
      .filter((a) => types.includes(a.type))
      .map((a) => (
        <option key={a.code} value={a.code}>
          {a.code} · {account(a.code)}
        </option>
      ));
  const parties = data.parties.map((p) => (
    <option key={p.code} value={p.code}>
      {index.cards[p.code]?.display||p.code} · {p.name}
    </option>
  ));
  const lookup = (
    <>
      {dropdown("party", "Cari kodu", parties)}
      <label>
        Cari unvanı
        <input readOnly value={account(f.party)} />
      </label>
      <button onClick={showPicker}>Cari seç · F10 / Alt+K</button>
    </>
  );
  const header = (
    <>
      {input("ref", op === "bill" && instrument === "cheque" ? "Çek numarası" : "Belge numarası")}
      {input("day", "Tarih", "date")}
    </>
  );
  const banks = (
    <>
      {input("bank", "Banka")}
      {input("branch", "Şube")}
      {input("account_no", "Hesap numarası")}
      {input("holder", "Asıl sahibi")}
    </>
  );
  const desc = input("description", "Açıklama");
  function changeLine(i: number, key: keyof Line, v: string) {
    const all = [...lines],
      l = { ...lines[i], [key]: v };
    if (!service && (key === "sku" || key === "name")) {
      const stock = data.stock.find((x) => x[key] === v);
      l.id = stock?.id || "";
      if (stock) {
        const prior = entries
          .slice()
          .reverse()
          .filter((e) => e.kind === f.kind)
          .flatMap((e) => e.details?.lines || [])
          .find((x) => x.id === stock.id);
        Object.assign(l, {
          sku: stock.sku,
          name: stock.name,
          unit: stock.unit,
          price: prior?.price || "",
          vat: prior?.vat || "",
        });
      } else {
        l[key === "sku" ? "name" : "sku"] = "";
        l.price = "";
        l.vat = "";
      }
    }
    all[i] = l;
    if (i === lines.length - 1 && (l.name || l.sku || l.price))
      all.push(blank());
    rows(all);
  }
  const product = data.stock.find((a) => a.id === lines[lineId]?.id);
  const statusOptions =
    current && last
      ? Object.keys(stages).filter((k) =>
          current.invoice
            ? (!current.payment && (current.outgoing ? last.status==="held" && ["paid","cancel","returned"].includes(k) : ({
                held:["paid","endorse","bank","pledge","bounce","returned","cancel"],
                bank:["paid","held","bounce"], pledge:["paid","held","bounce"], bounce:["held","returned","cancel"],
              } as Record<string,string[]>)[last.status]?.includes(k)))
            : k !== last.status &&
              (current.outgoing
                ? ["paid", "returned", "cancel", "bounce"].includes(k)
                : last.status === "held" ||
                  !["bank", "pledge", "endorse"].includes(k)),
        )
      : [];
  const activeBill =
      bill(source) ||
      bills.find((b) => b.events.some((h) => h.entry === source)),
    entry = doc(source);
  async function filesFor(id: string) {
    const result = await db.rpc("trade_desk", {
      c: company,
      op: "files",
      b: { id },
    });
    if (result.error) {
      alert("Ekler alınamadı.");
      return;
    }
    for (const item of result.data)
      download(
        item.name,
        new Blob([Uint8Array.from(atob(item.body), (v) => v.charCodeAt(0))], {
          type: "application/octet-stream",
        }),
      );
  }
  const hit = data.parties.filter((p) =>
    lower([p.code,p.name,p.phone,index.cards[p.code]?.short,index.cards[p.code]?.vkn,index.cards[p.code]?.display].join(" ")).includes(lower(search)),
  );
  function picked(code: string) {
    if (op) update("party", code);
    else if(detailCode)detailCard(code);
    else {
      select(code);
      scroll(code);
    }
    pick(false);
  }
  const derivedReport=cari&&tab===4?reportId===12?{headers:["Cari","Tarih","Durum","ERP bakiyesi","Bildirilen bakiye","Fark"],rows:(index.reconciliations||[]).filter(i=>i.info.day<=reportDay&&i.info.currency===currency&&lower(account(i.code)).includes(lower(reportQuery))).map(i=>({key:i.code,cells:[account(i.code),dateTR(i.info.day),i.info.status,...[i.info.erp,i.info.official,i.info.difference].map(v=>money(Math.round(Number(v)*100)))]})),totals:[]}:partyReport({...data,advances:index.advances},index.cards,reportId,currency,reportDay,reportQuery):null;
  const write = data.write && !busy && !loading;
  return (
    <section className="trade">
      <div className="trade-tabs">
        {tabs[module].map((s, i) => (
          <button
            key={s}
            aria-pressed={tab === i}
            onClick={() => {
              select("");
              choose("");
              go(i);
              if(module===0&&i===5)showReport("detail");
              if(module===1&&i===1)showReport("invoice");
              if(module===2&&i>=4)showReport(i===4?"cheque":"note");
              filterBy("");
              due("");
            }}
          >
            {s}
          </button>
        ))}
        <button style={{ marginLeft: "auto" }} onClick={() => more(true)}>
          Bağlı işlemler ve arşiv
        </button>
      </div>
      {cari&&tab===2&&index.admin&&<div className="trade-tools"><label>Üst grup<select value={parentGroup} onChange={e=>setParentGroup(e.target.value)}><option value="">Ana grup oluştur</option>{[...new Set([...Object.keys(groups),...(index.groups||[]).filter(g=>!g.parent).map(g=>g.label),...Object.values(index.cards).map(c=>c.group).filter(Boolean)])].map(g=><option key={g}>{g}</option>)}</select></label><input placeholder="Yeni grup adı" value={groupName} onChange={e=>setGroupName(e.target.value)}/><button disabled={!groupName.trim()} onClick={async()=>{const r=await db.rpc("cari_desk",{c:company,op:"group",b:{label:groupName,parent:parentGroup}});if(r.error)error(r.error.message);else{setGroupName("");refresh()}}}>Grup ekle</button></div>}
      {card&&index.admin&&!!index.inactive?.length&&<details><summary>Pasif cari kartlar</summary>{index.inactive.map(p=><p key={p.code}>{index.cards[p.code]?.display||p.code} · {p.name} <button onClick={async()=>{const r=await db.rpc("cari_desk",{c:company,op:"activate",b:{code:p.code}});if(r.error)error(r.error.message);else refresh()}}>Aktif yap</button></p>)}</details>}
      {cari && tab === 1 && filterCode && (
        <button onClick={() => filterBy("")}>
          {account(filterCode)} · Tüm carileri göster ×
        </button>
      )}
      {((cari&&tab===5)||(inv&&tab===1)||(checks&&tab>=4))&&<button onClick={()=>showReport(cari?"detail":inv?"invoice":tab===4?"cheque":"note")}>Raporu ön izle</button>}
      {err && !op && <div role="alert">{err}</div>}
      {derivedReport&&<section className="trade-detail"><div className="trade-tools"><select aria-label="Cari raporu" value={reportId} onChange={e=>setReportId(Number(e.target.value))}>{reportNames.map((s,i)=><option key={s} value={i}>{s}</option>)}</select><input placeholder="Cari veya grup ara" value={reportQuery} onChange={e=>setReportQuery(e.target.value)}/><input type="date" value={reportDay} onChange={e=>{if(e.target.value)setReportDay(e.target.value)}}/><select value={currency} onChange={e=>unit(e.target.value)}>{["TRY","USD","EUR"].map(k=><option key={k}>{k}</option>)}</select></div><CariTable result={derivedReport} open={k=>party(k)?detailCard(k):view(k)}/><CariOutput result={derivedReport} title={reportNames[reportId]} company={data.org?.name||name} period={reportDay+" · "+currency}/></section>}
      {!derivedReport&&<Grid
        key={tab + currency}
        cols={cols}
        rows={list}
        id={id}
        select={select}
        focusId={focus}
        clearFocus={() => scroll("")}
        dates={!card}
        title={
          name +
          "  /  " +
          tabs[module][tab] +
          "  ·  " +
          currency +
          (loading ? " · Yükleniyor…" : "")
        }
        totals={
          card
            ? [2, 3]
            : cari
              ? [4, 5]
              : inv
                ? [6, 7, 8, 9]
                : history
                  ? []
                  : [8]
        }
        open={inspect}
        actions={(key) => {
          const selected = bill(key),
            state = selected?.events.at(-1);
          return (
            <>
              {!card && (
                <select
                  aria-label="İşlem türü"
                  value={kind}
                  onChange={(e) => choose(e.target.value)}
                >
                  {options(kinds)}
                </select>
              )}
              <button
                className="primary"
                disabled={!write}
                onClick={create}
                title="Ctrl+N veya Alt+N"
              >
                Yeni
              </button>
              {card && (
                <>
                  <button
                    disabled={!key || !write}
                    onClick={() => start("edit", key)}
                  >
                    Düzelt
                  </button>
                  <button
                    disabled={!key || !write}
                    onClick={() => start("archive", key)}
                  >
                    Sil
                  </button>
                  <button disabled={!key} onClick={() => detailCard(key)}>
                    İncele
                  </button>
                  <button disabled={!key} onClick={() => ledger(key)}>
                    Ekstre · Ctrl+E
                  </button>
                  <button disabled={!key} onClick={() => transactions(key)}>
                    Hareketler
                  </button>
                  <button onClick={showPicker}>F10</button>
                </>
              )}
              {!card && (
                <button disabled={!key} onClick={() => view(key)}>
                  {checks ? label + " Bilgileri" : "İncele"}
                </button>
              )}
              {checks && (
                <>
                  <button
                    disabled={
                      !write ||
                      !state ||
                      !["held", "bank", "pledge", "bounce"].includes(
                        state.status,
                      )
                    }
                    onClick={() => start("status", key)}
                  >
                    {label} Durumu
                  </button>
                  <button disabled={!key} onClick={() => view(key)}>
                    Hareket Geçmişi
                  </button>
                  <button
                    disabled={
                      !write ||
                      !selected ||
                      ((!!selected.invoice || state?.seq !== 1) && !(selected.instrument==="cheque" && selected.hasPhotos===undefined))
                    }
                    onClick={() => start(selected?.instrument==="cheque"&&selected.hasPhotos===undefined?"identity":"revise", key)}
                  >
                    Düzenle
                  </button>
                </>
              )}
              <button onClick={exit}>Çıkış</button>
            </>
          );
        }}
      >
        {checks && (
          <label>
            Son vade{" "}
            <input
              type="date"
              value={until}
              onChange={(e) => due(e.target.value)}
            />
          </label>
        )}
        <select
          aria-label="Para birimi"
          value={currency}
          onChange={(e) => {
            unit(e.target.value);
            select("");
          }}
        >
          {["TRY", "USD", "EUR"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <button onClick={refresh}>Yenile</button>
      </Grid>}
      {detailCode&&party(detailCode)&&<CariDetail key={detailCode} company={company} unit={currency} code={detailCode} data={data} index={index} close={()=>detailCard("")} open={view} edit={()=>editCard(detailCode)} refresh={refresh} start={(action,kind)=>start(action==="note"?"bill":action,detailCode,{kind,party:detailCode,instrument:action==="note"?"note":"cheque"})}/>}
      {editor!==null&&<CariEditor data={data} company={company} code={editor} index={index} close={()=>editCard(null)} done={code=>{editCard(null);select(code);detailCard(code);refresh()}}/>}
      {legacy && (
        <Modal
          title="Bağlı fatura, ödeme, hesap tanımları ve arşiv"
          close={() => {
            more(false);
            refresh();
          }}
        >
          <div className="overflow-auto p-4">{children}</div>
        </Modal>
      )}
      {(statement||report)&&<FinanceReport type={statement?"statement":report!} data={data} company={name} unit={currency} code={statement} close={()=>{ledger("");showReport(null)}} open={view}/>}
      {source && (
        <Modal
          title={
            name +
            " · " +
            (activeBill
              ? "Belge ve hareket geçmişi"
              : entry
                ? fmt(entry)
                : "Cari kart")
          }
          close={() => view("")}
        >
          <div className="trade-detail">
            {activeBill ? (
              <>
                <h2>
                  {activeBill.ref} · {account(activeBill.party)} ·{" "}
                  {money(Math.round(activeBill.amount * 100))} {currency}
                </h2>
                <p>
                  {activeBill.bank} {activeBill.branch} {activeBill.account_no}{" "}
                  {activeBill.branchName} {activeBill.iban} · Asıl sahibi {activeBill.holder || "—"} · Vade{" "}
                  {dateTR(activeBill.due)} · {activeBill.memo}
                </p>
                {write&&activeBill.instrument==="cheque"&&activeBill.hasPhotos===undefined&&<button onClick={()=>{view("");select(activeBill.id);start("identity",activeBill.id)}}>Eksik çek kimliğini tamamla</button>}
                {activeBill.hasPhotos && <button onClick={async()=>{const r=await db.rpc("trade_desk",{c:company,op:"cheque_photos",b:{id:activeBill.id}});if(r.error){alert("Görsel alınamadı");return}for(const [side,v] of Object.entries(r.data as Fields)){const bytes=Uint8Array.from(atob(v),s=>s.charCodeAt(0));download((side==="front"?"Çek-ön":"Çek-arka")+(bytes[0]===255?".jpg":".png"),new Blob([bytes],{type:bytes[0]===255?"image/jpeg":"image/png"}))}}}>Çek görsellerini indir</button>}
                <table>
                  <thead>
                    <tr>
                      {[
                        "Tarih",
                        "Belge",
                        "Önceki",
                        "Durum",
                        "Cari",
                        "Banka / Kasa",
                        "Proje",
                        "Açıklama",
                        "Kullanıcı",
                      ].map((c) => (
                        <th key={c}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {activeBill.events.map((h) => (
                      <tr key={h.seq} data-tone={h.status}>
                        {eventRow(activeBill, h).cells.map((v, i) => (
                          <td key={i}>{v}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : entry ? (
              <>
                <h2>
                  {entry.ref} · {dateTR(entry.day)} ·{" "}
                  {money(minorAmount(entry))} {currency}
                </h2>
                <p>
                  {account(entry.dr)} (B) / {account(entry.cr)} (A) ·{" "}
                  {project(entry.project)} · {entry.description}
                </p>
                {entry.details?.lines && (
                  <>
                    <table>
                      <thead>
                        <tr>
                          {[
                            "Kod",
                            "Ad",
                            "Açıklama",
                            "Miktar",
                            "Birim",
                            "Fiyat",
                            "İskonto %",
                            "ÖTV",
                            "KDV %",
                            "Tevkifat",
                            "Toplam",
                          ].map((s) => (
                            <th key={s}>{s}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {entry.details.lines.map((l, i) => (
                          <tr key={i}>
                            {[
                              l.sku,
                              l.name,
                              l.note,
                              l.qty,
                              l.unit,
                              l.price,
                              l.discount,
                              l.excise || "0",
                              l.vat,
                              money(withholding(l)),
                              money(calc(l)[3]),
                            ].map((v, j) => (
                              <td key={j}>{v}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p>
                      İskonto {money(Math.round(entry.details.discount * 100))}{" "}
                      · KDV {money(Math.round(entry.details.vat * 100))}
                    </p>
                    {!!(entry.details.excise || entry.details.withheld) && <p>ÖTV {money(Math.round((entry.details.excise||0)*100))} · Tevkifat {money(Math.round((entry.details.withheld || 0)*100))} · Cari tutarı {money(minorAmount(entry))}</p>}
                    {data.write && ["purchase","service_in"].includes(entry.kind) && !!entry.details.withheld && !entries.some(e=>e.reverses===entry.id) && <button onClick={()=>{view("");start("taxpay",entry.id);}}>Tevkifat ödemesi gir</button>}
                    {entry.details.attachments > 0 && (
                      <button onClick={() => filesFor(source)}>
                        Ekleri indir ({entry.details.attachments})
                      </button>
                    )}
                  </>
                )}
              </>
            ) : (
              <>
                <h2>
                  {source} · {account(source)}
                </h2>
                <p>
                  {party(source)?.phone} {party(source)?.town}{" "}
                  {party(source)?.city}
                </p>
              </>
            )}
            <button onClick={() => window.print()}>Yazdır / PDF</button>
          </div>
        </Modal>
      )}
      {op && (
        <Modal
          title={
            (
              {
                create: "Yeni cari kart",
                edit: "Cari düzelt",
                archive: "Cari kartı pasife al",
                move: moves[kind],
                invoice: invoiceTypes[kind],
                bill: kinds[kind],
                status: label + " Durumu",
                identity:"Çek kimliğini tamamla",
                revise: "Belge düzelt",
                taxpay: "KDV tevkifatı ödemesi",
              } as Fields
            )[op] +
            "  ·  " +
            currency
          }
          close={close}
          small={op !== "invoice"}
        >
          {op === "invoice" && (
            <div className="trade-tabs">
              <button aria-pressed={!other} onClick={() => switchTab(false)}>
                Fatura
              </button>
              <button aria-pressed={other} onClick={() => switchTab(true)}>
                Diğer · {f.project ? project(f.project) : "Proje gerekli"}
              </button>
            </div>
          )}
          <div className="trade-fields">
            {op === "taxpay" && <>{header}{input("amount","Ödeme tutarı")}{dropdown("other","Ödemenin çıktığı hesap",accounts("bank","cash"))}</>}
            {op === "archive" && (
              <p>
                {f.name} kartı hareket yoksa pasife alınacak. Onaylamak için
                Kaydet’e basın.
              </p>
            )}
            {["create", "edit"].includes(op) && (
              <>
                {input("ref", "Cari kodu", "text", op === "edit")}
                {input("name", "Cari unvanı")}
                {op === "create" &&
                  dropdown(
                    "kind",
                    "Cari türü",
                    options({ customer: "Müşteri", supplier: "Tedarikçi" }),
                  )}
                {input("phone", "Telefon")}
                {input("city", "İl")}
                {input("town", "İlçe")}
              </>
            )}
            {op === "invoice" &&
              (other ? (
                <>
                  {projects}
                  {dropdown(
                    "other",
                    "Gelir / gider hesabı *",
                    accounts(
                      ["purchase", "service_in", "return_out"].includes(f.kind)
                        ? "expense"
                        : "revenue",
                    ),
                  )}
                  {input("category", "Kategori")}
                  {input("center", "Masraf merkezi")}
                  {input("property", "Gayrimenkul kodu")}
                  {input("vehicle", "Araç plakası")}
                  {input("person", "Personel kodu")}
                  {input("extra", "Ek açıklama")}
                  <label>
                    Ekler · 3 MB
                    <input
                      type="file"
                      multiple
                      onChange={(e) => attach(Array.from(e.target.files || []))}
                    />
                    {files.map((x) => x.name).join(", ")}
                  </label>
                  <small>
                    Hesap eksikse listeden Bağlı işlemler ve arşiv → Hesap /
                    cari kartı bölümünü kullanın.
                  </small>
                </>
              ) : (
                <>
                  {header}
                  {input("time", "Saat", "time")}
                  {input("due", "Vade", "date")}
                  {input("days", "Vade günü", "number")}
                  {lookup}
                  {input("priceType", "Fiyat türü", "text", true)}
                  {desc}
                  {input("special", "Özel kod")}
                  {withheld > 0 && dropdown("taxAccount","Tevkifat hesabı",accounts(["purchase","service_in","return_out"].includes(f.kind)?"liability":"asset"))}
                </>
              ))}
            {op === "move" && (
              <>
                {header}
                {lookup}
                {dropdown(
                  "other",
                  "Karşı hesap",
                  f.kind === "transfer"
                    ? parties
                    : ["collect", "pay"].includes(f.kind)
                      ? accounts("cash")
                      : accounts(
                          "expense",
                          "revenue",
                          "equity",
                          "asset",
                          "liability",
                        ),
                )}
                {input("amount", "Tutar")}
                {projects}
                {desc}
              </>
            )}
            {isPartyPayment&&f.party&&<fieldset><legend>Açık faturalara mahsup</legend><label><input type="checkbox" checked={f.asAdvance==="yes"} onChange={e=>update("asAdvance",e.target.checked?"yes":"")}/>Mahsup edilmeyen tutarı avans olarak izle</label><button onClick={()=>setSplits(distribution(eligible,Math.round(Number((f.amount||"0").replace(",","."))*100)))}>En eski vadeden dağıt</button>{eligible.map(i=><label key={i.id}>{i.e.ref} · {money(i.open)}<input type="number" min="0" max={i.open/100} step="0.01" value={splits[i.id]?splits[i.id]/100:""} onChange={e=>setSplits({...splits,[i.id]:Math.round(Number(e.target.value)*100)})}/></label>)}</fieldset>}
            {op === "bill" && (
              <>
                {header}
                {lookup}
                {input("amount", "Tutar")}
                {input("due", "Vade", "date")}
                {instrument==="cheque"?<ChequeFields data={data} out={["out","old_out"].includes(f.kind)} values={f} currency={currency} change={update}/>:banks}
                {["in","out"].includes(f.kind) && <label>İlgili fatura<select value={f.invoice||""} onChange={e=>{const inv=entries.find(x=>x.invoice===e.target.value);form({...f,invoice:e.target.value,project:inv?keyOf(inv.project):f.project})}}><option value="">Bağlantısız</option>{entries.filter(x=>x.invoice && x.party===f.party && (f.kind==="out"?["purchase","service_in"]:["sale","service_out"]).includes(x.kind) && !entries.some(r=>r.reverses===x.id)).map(x=><option key={x.id} value={x.invoice}>{x.ref} · {money(minorAmount(x))}</option>)}</select></label>}
                {projects}
                {desc}
              </>
            )}
            {op==="identity"&&current&&<><p>{current.ref} · {account(current.party)}</p><ChequeFields data={data} out={current.outgoing} values={f} currency={current.currency} change={update}/></>}
            {op === "revise" && (
              <>
                {current?.bankAccount||current?.hasPhotos!==undefined ? <p>{current.bank} · {current.branch} · {current.account_no} · {current.holder}</p> : banks}
                {input("due", "Vade", "date")}
                {desc}
              </>
            )}
            {op === "status" && current && last && (
              <>
                <div className="trade-state">
                  <strong>
                    {current.ref} · {statusName(last.status, current.outgoing)}
                    <br />
                    {account(current.party)} ·{" "}
                    {money(Math.round(current.amount * 100))}
                  </strong>
                  <label>
                    Yeni durum
                    <select
                      aria-label="Yeni durum"
                      value={f.kind}
                      onChange={(e) => {
                        const k = e.target.value;
                        form({
                          ...f,
                          kind: k,
                          other: k==="paid" && ["bank","pledge"].includes(last.status) ? last.account : "",
                          destination: "",
                          project: current.invoice && k !== "endorse" ? keyOf(current.project) : f.project,
                          description:
                            current.ref +
                            " · " +
                            statusName(k, current.outgoing),
                        });
                      }}
                    >
                      <option value="">Seçin…</option>
                      {statusOptions.map((k) => (
                        <option key={k} value={k}>
                          {statusName(k, current.outgoing)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {f.kind && (
                  <>
                    {input("day", "İşlem tarihi", "date")}
                    {projects}
                    {f.kind === "endorse" &&
                      dropdown("other", "Ciro edilen cari", current.invoice ? accounts("supplier") : parties)}
                    {current.invoice && f.kind === "endorse" && dropdown("destination", "Kapatılacak alış faturası (varsa)", data.journal.filter(e => e.invoice && e.party === f.other && keyOf(e.project) === f.project && e.currency === current.currency && ["purchase","service_in"].includes(e.kind) && !data.journal.some(r=>r.reverses===e.id)).map(e=><option key={e.id} value={e.invoice}>{e.ref} · {e.day}</option>))}
                    {["bank", "paid", "pledge"].includes(f.kind) &&
                      dropdown(
                        "other",
                        "Banka / hesap",
                        f.kind === "paid" &&
                          !(current.invoice && current.instrument === "cheque")
                          ? accounts("bank", "cash")
                          : accounts("bank"),
                      )}
                    {desc}
                  </>
                )}
              </>
            )}
          </div>
          {op === "invoice" && !other && (
            <>
              {["sku", "name"].map((k) => (
                <datalist key={k} id={k}>
                  {data.stock.map((x) => (
                    <option key={x.id} value={k === "sku" ? x.sku : x.name}>
                      {k === "sku" ? x.name : x.sku}
                    </option>
                  ))}
                </datalist>
              ))}
              <div className="trade-scroll lines">
                <table>
                  <thead>
                    <tr>
                      {[
                        "Kod",
                        service ? "Hizmet" : "Stok adı",
                        "Açıklama",
                        "Miktar",
                        "Birim",
                        "Fiyat",
                        "Ara tutar",
                        "İsk. %",
                        "İskonto",
                        "Satır ÖTV tutarı",
                        "KDV %",
                        "KDV tutarı",
                        "Tevkifat (…/10)",
                        "Tutar",
                        "",
                      ].map((s) => (
                        <th key={s}>{s}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l, i) => {
                      const values = calc(l);
                      const cell = (k: keyof Line) => (
                        <td>
                          <input
                            aria-label={k + " " + (i + 1)}
                            readOnly={k === "unit" && !service}
                            list={
                              !service && ["sku", "name"].includes(k)
                                ? k
                                : undefined
                            }
                            value={l[k] ?? ""}
                            onFocus={() => mark(i)}
                            onChange={(e) => changeLine(i, k, e.target.value)}
                          />
                        </td>
                      );
                      return (
                        <tr key={i}>
                          {cell("sku")}
                          {cell("name")}
                          {cell("note")}
                          {cell("qty")}
                          {cell("unit")}
                          {cell("price")}
                          <td>{money(values[0])}</td>
                          {cell("discount")}
                          <td>{money(values[1])}</td>
                          {cell("excise")}
                          {cell("vat")}
                          <td>{money(values[2])}</td>
                          {cell("tenths")}
                          <td>{money(values[3])}</td>
                          <td>
                            <button
                              aria-label="Satır sil"
                              onClick={() => {
                                rows(
                                  lines.length === 1
                                    ? [blank()]
                                    : lines.filter((_, j) => j !== i),
                                );
                                mark(0);
                              }}
                            >
                              ×
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="trade-totals">
                <div>
                  {product?.name} · Mevcut {product?.qty ?? "—"} {product?.unit}
                  <br />
                  Toplam miktar{" "}
                  {Array.from(new Set(used.map((l) => l.unit)))
                    .map(
                      (u) =>
                        used
                          .filter((l) => l.unit === u)
                          .reduce(
                            (n, l) => n + Number(l.qty.replace(",", ".")),
                            0,
                          )
                          .toLocaleString("tr-TR") +
                        " " +
                        u,
                    )
                    .join(" · ")}
                </div>
                <div>
                  Ara toplam {money(sums[0])} · İskonto {money(sums[1])}
                  <br />
                  ÖTV {money(excise)} · KDV tevkifatı {money(withheld)}<br />
                  KDV matrahı {money(sums[0] - sums[1] + excise)} · KDV {money(sums[2])}
                  <br />
                  <strong>
                    Genel toplam {money(sums[3])} {currency}<br/>Cari tutarı {money(sums[3]-withheld)} {currency}
                  </strong>
                </div>
              </div>
            </>
          )}
          {err && <div role="alert">{err}</div>}
          <div className="trade-tools">
            <button disabled={!write} className="primary" onClick={save}>
              Kaydet · Ctrl+S
            </button>
            <button onClick={close}>Vazgeç</button>
            <button onClick={close}>Çıkış</button>
          </div>
        </Modal>
      )}
      {picker && (
        <Modal small title="Cari kart seçimi" close={() => pick(false)}>
          <input
            autoFocus
            placeholder="Kod veya unvan ara"
            value={search}
            onKeyDown={(e) => {
              if (e.key === "Enter" && hit[0]) picked(hit[0].code);
            }}
            onChange={(e) => query(e.target.value)}
          />
          <div className="trade-scroll">
            {hit.map((p) => (
              <button
                className="block w-full text-left"
                key={p.code}
                onClick={() => picked(p.code)}
              >
                {index.cards[p.code]?.display||p.code} · {p.name}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </section>
  );
}

