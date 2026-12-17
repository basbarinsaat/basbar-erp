export const invoiceTypes: Record<string, string> = {
  sale: "Satılan Mal Faturası",
  purchase: "Alınan Mal Faturası",
  service_out: "Verilen Hizmet Faturası",
  service_in: "Alınan Hizmet Faturası",
  return_in: "Satılan Mal İade Faturası",
  return_out: "Alınan Mal İade Faturası",
};
export const moves: Record<string, string> = {
  collect: "Nakit tahsilat",
  pay: "Nakit ödeme",
  debit: "Borç dekontu",
  credit: "Alacak dekontu",
  transfer: "Virman",
  opening: "Açılış fişi · Borç",
  opening_cr: "Açılış fişi · Alacak",
};
export const stages: Record<string, string> = {
  held: "Beklemede (Portföyde)",
  endorse: "Ciro Edildi",
  paid: "Tahsil Edildi",
  bank: "Bankaya Tahsile Verildi",
  pledge: "Bankaya Teminata Verildi",
  returned: "İade Edildi",
  bounce: "Karşılıksız",
  cancel: "İptal Edildi",
};
export type Fields = Record<string, string>;
export type Line = {
  id: string;
  sku: string;
  name: string;
  unit: string;
  note: string;
  qty: string;
  price: string;
  vat: string;
  discount: string;
  excise?: string;
  tenths?: string;
};
export function blank(): Line {
  return {
    id: "",
    sku: "",
    name: "",
    unit: "adet",
    note: "",
    qty: "1",
    price: "",
    discount: "0",
    vat: "",
  };
}
function scaled(raw: string, n: number) {
  const [a, b = ""] = raw.replace(",", ".").split(".");
  return BigInt((a || "0") + b.padEnd(n, "0").slice(0, n));
}
function round(x: bigint) {
  return (x + BigInt(5000)) / BigInt(10000);
}
export function calc(l: Line) {
  if (
    ![l.qty, l.price, l.discount, l.vat].every((s) => /^\d*([.,]\d*)?$/.test(s))
  )
    return [0, 0, 0, 0];
  const base =
    (scaled(l.qty, 3) * scaled(l.price, 4) + BigInt(50000)) / BigInt(100000);
  const discount = round(base * scaled(l.discount, 2)),
    excise = /^\d*([.,]\d{0,2})?$/.test(l.excise || "") ? scaled(l.excise || "", 2) : BigInt(0),
    vat = round((base - discount + excise) * scaled(l.vat, 2));
  return [base, discount, vat, base - discount + excise + vat].map(Number);
}
export function withholding(l: Line) {
  const fraction = Number(l.tenths || 0);
  return Number.isInteger(fraction) && fraction >= 0 && fraction <= 10
    ? Number((BigInt(calc(l)[2]) * BigInt(fraction) + BigInt(5)) / BigInt(10))
    : 0;
}
export type Entry = {
  id: string;
  day: string;
  ref: string;
  kind: string;
  currency: string;
  clock?: string;
  created?: string;
  description: string;
  amount: string;
  dr: string;
  cr: string;
  party: string;
  project: string | null;
  invoice?: string;
  bill?: string;
  paid: number;
  due: string;
  reverses: string;
  source?: string;
  taxSource?: string;
  taxSettlement?: string;
  details?: {
    source?:string;
    excise?: number;
    withheld?: number;
    lines?: Line[];
    subtotal: number;
    discount: number;
    vat: number;
    attachments: number;
    due: string;
  };
};
export type EventRow = {
  seq: number;
  day: string;
  prior: string;
  status: string;
  project: string | null;
  account: string;
  party: string;
  actor: string;
  description: string;
  entry?: string;
};
export type Bill = {
  id: string;
  party: string;
  ref: string;
  instrument: string;
  issued: string;
  due: string;
  outgoing: boolean;
  carry: boolean;
  bank: string;
  branch: string;
  account_no: string;
  holder: string;
  memo: string;
  amount: number;
  currency: string;
  events: EventRow[];
  invoice?: string;
  payment?: string;
  project: string | null;
  actor: string;
  custody?: EventRow[];
  settled: string;hasPhotos?:boolean;bankAccount?:string;branchName?:string;iban?:string;legalOwner?:string;
  endorsement?: { project: string | null; party: string; invoice: string | null };
};
export type Data = {
  advances?:string[];
  projectShares?:{entry:string;project:string;amount:number}[];
  reportAlloc?: {payment:string;invoice:string;amount:string;project:string|null}[];
  originProject?:Record<string,string>;
  org?: Fields;bankNames?: string[];bankProfiles?: Fields[];
  write: boolean;
  accounts: { code: string; type: string; name: string }[];
  parties: Fields[];
  projects: { id: string; name: string; active: boolean }[];
  stock: { sku: string; name: string; qty: number; unit: string; id: string }[];
  journal: Entry[];
  bills: Bill[];
  linked: Bill[];
};
export const keyOf = (project: string | null) => project ?? "general";
export const minorAmount = (e: Entry) => Number(scaled(e.amount, 2));
export function extraFlows(
  data: Data,
  day: string,
  currency: string,
  project: string,
  party: string,
) {
  const amounts = Array(9).fill(0) as number[];
  const matches = (p: string | null) => !project || project === keyOf(p);
  const entries = data.journal.filter(
    (e) => e.day <= day && e.currency === currency,
  );
  const reversed = new Set(entries.map((e) => e.reverses));
  for (const e of entries) {
    if (
      reversed.has(e.id) ||
      !matches(e.project) ||
      (party && ![e.dr, e.cr].includes(party))
    )
      continue;
    const v = minorAmount(e);
    if (e.kind === "return_out") amounts[0] -= v + Math.round((e.details?.withheld || 0)*100);
    if (e.kind === "return_in") amounts[1] -= v + Math.round((e.details?.withheld || 0)*100);
    if (e.kind === "pay" || e.taxSettlement) amounts[2] += v;
    if (e.kind === "collect") amounts[3] += v;
  }
  for (const b of data.bills) {
    if (b.currency !== currency) continue;
    const ev = b.events.filter((h) => h.day <= day).at(-1);
    if (!ev || !matches(ev.project) || (party && party !== ev.party)) continue;
    const i = b.outgoing ? 0 : 1;
    const v = Math.round(b.amount * 100);
    if (ev.status === "paid" && !reversed.has(ev.entry || ""))
      amounts[2 + i] += v;
    else if (ev.status === "endorse") amounts[8] += v;
    else if (["held", "bank", "pledge", "bounce"].includes(ev.status))
      amounts[(b.instrument === "cheque" ? 4 : 6) + i] += v;
  }
  for (const b of data.linked ?? []) {
    if (!b.endorsement || b.currency !== currency || !matches(b.endorsement.project) || (party && party !== b.endorsement.party)) continue;
    if (entries.some(e => e.id === b.payment && !reversed.has(e.id))) amounts[8] += Math.round(b.amount * 100);
  }
  return amounts.map((v) => BigInt(v));
}

export function linkedBill(b: Bill, data: Data) {
  const pay = data.journal.find((e) => e.id === b.payment);
  const reversal=pay&&data.journal.find(e=>e.reverses===pay.id);
  const events: EventRow[] = [
    {
      day: b.issued,
      seq: 1,
      actor: b.actor,
      description: b.ref,
      party: b.party,
      project: b.project,
      account: "",
      status: "held",
      prior: "",
    },
  ];
  events.push(...(b.custody || []));
  const previous = events[events.length - 1];
  if (pay)
    events.push({
      ...events[0],
      actor: b.settled,
      day: pay.day,
      status: b.endorsement ? "endorse" : "paid",
      party: b.endorsement?.party ?? b.party,
      project: b.endorsement ? b.endorsement.project : b.project,
      prior: previous.status,
      seq: previous.seq + 1,
      entry: pay.id,
      account: b.endorsement ? "" : b.outgoing ? pay.cr : pay.dr,
      description: pay.description,
    });
  if(reversal)events.push({...events[0],day:reversal.day,seq:previous.seq+2,status:previous.status,account:previous.account,prior:b.endorsement?"endorse":"paid",entry:reversal.id,actor:"",description:"Ödeme ters kaydı · "+reversal.ref});
  return { ...b, events };
}

