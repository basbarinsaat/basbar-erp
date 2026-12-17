import {compareMovement} from "./financial-order.ts";
import type { Data, Fields, Entry } from "./trade";
type Card = {
  code: string;
  name: string;
  type: string;
  active: boolean;
  currency?: string;
  bank?: string;
  iban?: string;
  branch?: string;
  number?: string;
};
type Meta = {
  kind: string;
  project: string | null;
  party: string;
  category: string;
  base: number;
  vat: number;
  parent?: string;
  details: Fields;
  file: boolean;
};
type Legacy = {
  id: string;
  project_id: string;
  reference: string;
  kind: string;
  currency: string;
  amount: number;
  description: string;
};
export type Book = Data & {
  banks: string[];
  cards: Card[];
  meta: Record<string, Meta>;
  alloc: { invoice: string; payment: string; amount: number }[];
  docs: (Legacy & { document_date: string })[];
  payments: (Legacy & {
    document_id: string;
    issue_date: string;
    due_date: string;
    cleared_date: string;
  })[];
  shares: { id: string; project: string | null; amount: number }[];
  people: {
    id: string;
    name: string;
    day: string;
    kind: string;
    amount: number;
    ref: string;
    posted: string;
  }[];
};
export const labels: Fields = {
  deposit: "Nakit Yatan",
  withdraw: "Nakit Çekilen",
  wireIn: "Bize Gelen Havale",
  wireOut: "Gönderdiğimiz Havale",
  transfer: "Hesaplar Arası Virman",
  fee: "Banka Masrafı",
  otherIn: "Diğer Banka Hareketleri · Giriş",
  otherOut: "Diğer Banka Hareketleri · Çıkış",
  expense: "Gider",
  revenue: "Gelir",
  close: "Fiş kapama",
  salary_payment: "Maaş ödemesi",
  advance: "Personel avansı",
  bonus: "Prim",
  extra: "Ek ödeme",
  pay: "Nakit ödeme",
  collect: "Nakit tahsilat",
  purchase: "Mal alış",
  sale: "Mal satış",
  service_in: "Hizmet alış",
  service_out: "Hizmet satış",
  return_in: "Satış iade",
  return_out: "Alış iade",
  invoice: "Proje faturası",
  approved_work: "Hakediş",
  cash_expense: "Kesin gider",
};
export const buckets = [
  "Alış faturaları",
  "Satış faturaları",
  "Gerçekleşen ödemeler",
  "Gerçekleşen tahsilatlar",
  "Ödenmiş çekler",
  "Tahsil edilmiş çekler",
  "Ödenecek çekler",
  "Tahsil edilecek çekler",
  "Ödenmiş senetler",
  "Tahsil edilmiş senetler",
  "Ödenecek senetler",
  "Tahsil edilecek senetler",
  "Diğer giderler",
  "Diğer gelirler",
  "Açık hesap borcu",
  "Açık hesap alacağı",
  "Avans / eşleşmemiş ödeme",
  "Ciro edilen",
  "Toplam proje maliyeti",
  "Gerçekleşen ödeme maliyeti",
  "Kalan ödeme yükümlülüğü",
  "Toplam satış tutarı",
  "Toplam tahsilat",
  "Bekleyen tahsilatlar",
  "Proje kârı / zararı",
  "Net nakit durumu",
  "Ödenecek KDV tevkifatı",
];
export const cents = (x: number | string) => {
  const v = Math.round(Number(x) * 100);
  if (!Number.isSafeInteger(v))
    throw Error("Tutar güvenli hesaplama sınırını aşıyor");
  return v;
};
export const projectKey = (v: string | null) => v ?? "general";
export const unassignedProject="unassigned";
export function entryProject(data:Book,e:Entry){
 const m=data.meta[e.id];
 if(m)return projectKey(m.project);
 if(e.project)return e.project;
 if(e.kind||e.bill||e.taxSettlement||e.taxSource)return "general";
 return unassignedProject;
}
export const cols = [
  ["Tarih", "Belge", "Cari", "Tür", "Alış", "Satış", "Ödenen", "Kalan", "Ciro ile mahsup"],
  ["Tarih", "Belge", "Cari", "İşlem", "Yöntem", "Tahsilat", "Ödeme"],
  [
    "İşlem",
    "Belge",
    "Cari",
    "Tür",
    "Banka",
    "Vade",
    "Alınan",
    "Verilen",
    "Durum",
  ],
  ["Tarih", "Kod", "Tür", "Açıklama", "Gelir", "Gider", "Belge", "Cari"],
];
export type Detail = {
  id: string;
  day: string;
  section: number;
  cells: (number | string)[];
  values: number[];
};
export function analyze(
  data: Book,
  project: string,
  from: string,
  to: string,
  currency: string,
): {rows:Detail[];totals:number[]} {
  const rows: Detail[] = [];
  const matches = (id: string | null) => projectKey(id) === project;
  const within = (day: string) => day >= from && day <= to;
  const name = (code: string) =>
    data.accounts.find((a) => a.code === code)?.name ||
    data.cards.find((a) => a.code === code)?.name ||
    code ||
    "";
  const journal = data.journal.filter(
    (e) => e.currency === currency && e.day <= to,
  );
  const reversed = new Set(journal.map((e) => e.reverses).filter(Boolean));
  const entries = journal.filter((e) => !e.reverses && !reversed.has(e.id));
  const byId = new Map(entries.map((e) => [e.id, e]));
  const instruments = new Map<string, string>();
  function add(
    section: number,
    id: string,
    day: string,
    cells: (string | number)[],
    parts: [number, number][],
  ) {
    const v = buckets.map(() => 0);
    for (const [i, n] of parts) v[i] += n;
    v[18] = v[0] + v[12];
    v[19] = v[2];
    v[20] = v[14] + v[6] + v[10] + v[26];
    v[21] = v[1];
    v[22] = v[3];
    v[23] = v[15] + v[7] + v[11];
    v[24] = v[1] + v[13] - v[18];
    v[25] = v[3] - v[2];
    rows.push({ section, id, day, cells: [day, ...cells], values: v });
  }
  function instrument(
    id: string,
    day: string,
    ref: string,
    party: string,
    type: string,
    bank: string,
    due: string,
    out: boolean,
    value: number,
    status: string,
    paid?: Entry,
  ) {
    const label = type === "cheque" ? "Çek" : "Senet";
    const open = ["held", "bank", "pledge", "bounce"].includes(status);
    const state: Fields = {
      held: "Beklemede",
      bank: "Tahsilde",
      pledge: "Teminatta",
      bounce: "Karşılıksız",
      endorse: "Ciro edildi",
      returned: "İade",
      cancel: "İptal",
      paid: out ? "Ödendi" : "Tahsil edildi",
    };
    if (paid) instruments.set(paid.id, label);
    if (!open && !within(paid?.day || day)) return;
    add(
      2,
      id,
      paid?.day || day,
      [
        ref,
        name(party),
        label,
        bank || "",
        due,
        out ? 0 : value,
        out ? value : 0,
        (open && due < to ? "Vadesi geçti · " : "") + (state[status] || status),
      ],
      paid || open
        ? [
            [
              4 + (type === "note" ? 4 : 0) + (open ? 2 : 0) + (out ? 0 : 1),
              value,
            ],
          ]
        : status === "endorse"
          ? [[17, value]]
          : [],
    );
  }
  const taxPayments = new Map<string, number>();
  for (const e of entries) if (e.taxSettlement)
    taxPayments.set(e.taxSettlement, (taxPayments.get(e.taxSettlement) || 0) + cents(e.amount));
  const reserved = new Map<string, number>();
  const invoiceIds = new Set(entries.flatMap(e=>e.invoice ? [e.invoice] : []));
  const offsets = new Set(data.linked.filter(b => b.endorsement && b.payment).map(b => b.payment!));
  for (const b of data.linked) {
    if (
      b.currency !== currency ||

      b.issued > to ||
      !b.invoice || !invoiceIds.has(b.invoice)
    )
      continue;
    const pay = byId.get(b.payment || "");
    if (pay && b.endorsement) {
      if (matches(b.endorsement.project))
        instrument(b.id,pay.day,b.ref,b.endorsement.party,b.instrument,"",b.due,true,cents(b.amount),"endorse");
      else if (matches(b.project) && within(b.issued))
        add(2,b.id,b.issued,[b.ref,name(b.party),b.instrument==="cheque"?"Çek":"Senet","",b.due,cents(b.amount),0,"Başka projede ciro edildi"],[]);
      continue;
    }
    if (!matches(b.project)) continue;
    const custody = b.custody?.filter(h=>h.day<=to).at(-1);
    if (!pay && !["returned","cancel"].includes(custody?.status || "held"))
      reserved.set(
        b.invoice!,
        (reserved.get(b.invoice!) || 0) + cents(b.amount),
      );
    instrument(
      b.id,
      custody?.day || b.issued,
      b.ref,
      b.party,
      b.instrument,
      pay ? name(b.outgoing ? pay.cr : pay.dr) : custody?.account ? name(custody.account) : "",
      b.due,
      b.outgoing,
      cents(b.amount),
      pay ? "paid" : custody?.status || "held",
      pay,
    );
  }
  for (const b of data.bills) {
    const ev = b.events.filter((h) => h.day <= to).at(-1);
    if (!ev || b.currency !== currency) continue;
    if (!matches(ev.project)) {
      const original=b.events[0];
      if(original && matches(original.project) && within(original.day) && ev.status==="endorse")
        add(2,b.id,original.day,[b.ref,name(b.party),b.instrument==="cheque"?"Çek":"Senet",b.bank||"",b.due,b.outgoing?0:cents(b.amount),b.outgoing?cents(b.amount):0,"Başka projede ciro edildi"],[]);
      continue;
    }
    const pay = ev.status === "paid" ? byId.get(ev.entry || "") : undefined;
    instrument(
      b.id,
      ev.day,
      b.ref,
      ev.party,
      b.instrument,
      b.bank,
      b.due,
      b.outgoing,
      cents(b.amount),
      ev.status === "paid" && !pay ? "held" : ev.status,
      pay,
    );
  }
  const cash = new Map(
    data.cards
      .filter((a) => ["bank", "cash"].includes(a.type))
      .map((a) => [a.code, a.type]),
  );
  const alloc = data.alloc.filter((a) => byId.has(a.payment));
  const invoiceProjects = new Map(entries.filter(e => e.invoice).map(e => [e.invoice!, entryProject(data,e)]));
  const closed = new Set(
    entries.map((e) => data.meta[e.id]?.parent).filter(Boolean),
  );
  for (const e of entries) {
    if (offsets.has(e.id)) continue;
    const m = data.meta[e.id],
      kind = m?.kind || e.kind;
    const shares = data.shares.filter((s) => s.id === e.id);
    const part = shares.find((s) => matches(s.project));
    const allocations = alloc.filter(a => a.payment === e.id);
    let v = cents(e.amount);
    if (shares.length) {
      if (!part) continue;
      v = cents(part.amount);
    } else if (allocations.length) {
      const allocated = allocations.reduce((sum,a)=>sum+cents(a.amount),0);
      if (allocated > v) throw Error("Faturaya dağıtılan ödeme fiş tutarını aşıyor: "+e.ref);
      const residual = v - allocated;
      v = allocations.reduce((sum,a)=>sum+((invoiceProjects.get(a.invoice)??unassignedProject)===project?cents(a.amount):0),0);
      if ((m?projectKey(m.project):unassignedProject)===project) v += residual;
      if (!v) continue;
    } else if (entryProject(data,e)!==project) continue;
    const party = name(
      m?.party ||
        e.party ||
        data.parties.find((a) => [e.dr, e.cr].includes(a.code))?.code ||
        "",
    );
    const title = labels[kind] || "Hesap hareketi";
    if (e.invoice || ["return_out", "return_in"].includes(kind)) {
      const buy =
        ["purchase", "service_in", "return_out"].includes(kind) ||
        (!kind && e.cr === e.party);
      const ret = kind?.startsWith("return_");
      const paid = alloc
        .filter((a) => a.invoice === e.invoice)
        .reduce((s, a) => s + cents(a.amount), 0);
      const offset = alloc.filter(a => a.invoice === e.invoice && offsets.has(a.payment)).reduce((sum,a)=>sum+cents(a.amount),0);
      const rest = (ret ? -v : v) - paid;
      const withheld = cents(e.details?.withheld || 0);
      const taxOpen = buy ? (ret ? -withheld : withheld) - (taxPayments.get(e.id) || 0) : 0;
      const gross = v + withheld;
      if (within(e.day) || rest || taxOpen)
        add(
          0,
          e.id,
          e.day,
          [
            e.ref,
            party,
            title,
            buy ? (ret ? -gross : gross) : 0,
            buy ? 0 : ret ? -gross : gross,
            paid - offset,
            rest,
            offset,
          ],
          [
            [26,taxOpen],
            [buy ? 0 : 1, within(e.day) ? (ret ? -gross : gross) : 0],
            [buy ? 14 : 15, rest - (reserved.get(e.invoice || "") || 0)],
          ],
        );
      continue;
    }
    const incoming = cash.has(e.dr),
      outgoing = cash.has(e.cr);
    if (
      m &&
      [
        "expense",
        "revenue",
        "fee",
        "salary_payment",
        "extra",
        "bonus",
      ].includes(kind)
    ) {
      const income = kind === "revenue",
        open = !incoming && !outgoing && !closed.has(e.id);
      if (within(e.day) || open)
        add(
          3,
          e.id,
          e.day,
          [
            m.category,
            title,
            e.description,
            income ? v : 0,
            income ? 0 : v,
            e.ref,
            party,
          ],
          [
            [income ? 13 : 12, within(e.day) ? v : 0],
            [income ? 15 : 14, open ? v : 0],
          ],
        );
    }
    if (incoming === outgoing || !within(e.day)) continue;
    const account = incoming ? e.dr : e.cr;
    const unlinked =
      outgoing &&
      !m?.parent && !e.taxSettlement &&
      !instruments.has(e.id) &&
      !alloc.some((a) => a.payment === e.id) &&
      !["expense", "fee", "close", "salary_payment", "extra", "bonus"].includes(
        kind,
      );
    add(
      1,
      e.id,
      e.day,
      [
        e.ref,
        party,
        instruments.get(e.id) || title,
        (cash.get(account) === "bank" ? "Banka · " : "Kasa · ") + name(account),
        incoming ? v : 0,
        outgoing ? v : 0,
      ],
      [
        [incoming ? 3 : 2, v],
        [16, unlinked ? v : 0],
      ],
    );
  }
  const payments = data.payments.filter(
    (p) =>
      matches(p.project_id) && p.currency === currency && p.issue_date <= to,
  );
  for (const doc of data.docs) {
    if (
      doc.currency !== currency ||
      !matches(doc.project_id) ||
      doc.document_date > to
    )
      continue;
    const v = cents(doc.amount),
      ps = payments.filter((p) => p.document_id === doc.id);
    const open = v - ps.reduce((a, p) => a + cents(p.amount), 0);
    const paid =
      v -
      open -
      ps
        .filter(
          (p) =>
            p.kind === "cheque" && (!p.cleared_date || p.cleared_date > to),
        )
        .reduce((a, p) => a + cents(p.amount), 0);
    const bill = doc.kind === "invoice";
    if (within(doc.document_date) || paid !== v)
      add(
        bill ? 0 : 3,
        doc.id,
        doc.document_date,
        bill
          ? [doc.reference, "", labels.invoice, v, 0, paid, v - paid, 0]
          : ["", labels[doc.kind], doc.description, 0, v, doc.reference, ""],
        [
          [bill ? 0 : 12, within(doc.document_date) ? v : 0],
          [14, open],
        ],
      );
  }
  for (const p of payments) {
    const v = cents(p.amount),
      cheque = p.kind === "cheque",
      day = cheque ? p.cleared_date : p.issue_date;
    if (cheque && (!day || day > to)) {
      instrument(
        p.id,
        p.issue_date,
        p.reference,
        "",
        "cheque",
        "",
        p.due_date,
        true,
        v,
        "held",
      );
      continue;
    }
    if (!within(day)) continue;
    if (cheque)
      add(
        2,
        p.id,
        day,
        [p.reference, "", "Çek", "", p.due_date, 0, v, "Ödendi"],
        [[4, v]],
      );
    add(
      1,
      p.id,
      day,
      [
        p.reference,
        "",
        "Proje ödemesi",
        cheque ? "Çek" : p.kind === "bank" ? "Banka" : "Kasa",
        0,
        v,
      ],
      [
        [2, v],
        [16, p.document_id ? 0 : v],
      ],
    );
  }
  // Bakiye kalemleri bitiş gününe, dönem hareketleri ise iki kesim tarihi arasına aittir.
  const corrections = from ? journal.filter(e=>e.reverses && within(e.day) &&
    journal.some(original=>original.id===e.reverses && original.day<from)) : [];
  if(corrections.length){
    const priorDay = new Date(Date.parse(from+"T00:00:00Z")-86400000).toISOString().slice(0,10);
    const opening = analyze(data,project,"",priorDay,currency);
    for(const reversal of corrections){
      const linked = data.linked.find(b=>b.payment===reversal.reverses);
      const standalone = data.bills.find(b=>b.events.some(h=>h.entry===reversal.reverses && h.status==="paid"));
      for(const prior of opening.rows.filter(r=>r.id===reversal.reverses || (r.section===2 && (r.id===linked?.id || r.id===standalone?.id)))){
        const flowIndices=[0,1,2,3,4,5,8,9,12,13,16];
        const parts: [number,number][] = flowIndices.filter(i=>prior.values[i]).map(i=>[i,-prior.values[i]]);
        if(!parts.length)continue;
        const cells=prior.cells.slice(1).map(v=>typeof v==="number"?-v:v);
        if(prior.section===0){cells[5]=0;cells[6]=0;}
        cells[prior.section===3?2:prior.section===2?7:2]="Ters kayıt · "+reversal.ref;
        add(prior.section,reversal.id, reversal.day,cells,parts);
      }
    }
  }
  const totals = buckets.map((_, i) =>
    rows.reduce((s, r) => {
      const n = s + r.values[i];
      if (!Number.isSafeInteger(n)) throw Error("Toplam çok büyük");
      return n;
    }, 0),
  );
  const timestamps=new Map(journal.map(entry=>[entry.id,entry]));
  const order=(row:Detail)=>({day:row.day,id:row.id,clock:timestamps.get(row.id)?.clock,created:timestamps.get(row.id)?.created});
  return {rows:rows.sort((a,b)=>compareMovement(order(a),order(b))),totals};
}

