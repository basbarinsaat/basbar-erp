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
];
export const cents = (x: number | string) => {
  const v = Math.round(Number(x) * 100);
  if (!Number.isSafeInteger(v))
    throw Error("Tutar güvenli hesaplama sınırını aşıyor");
  return v;
};
export const projectKey = (v: string | null) => v ?? "general";
export const cols = [
  ["Tarih", "Belge", "Cari", "Tür", "Alış", "Satış", "Ödenen", "Kalan"],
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
) {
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
    v[20] = v[14] + v[6] + v[10];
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
  const reserved = new Map<string, number>();
  for (const b of data.linked) {
    if (
      b.currency !== currency ||
      !matches(b.project) ||
      b.issued > to ||
      !entries.some((e) => e.invoice === b.invoice)
    )
      continue;
    const pay = byId.get(b.payment || "");
    if (!pay)
      reserved.set(
        b.invoice!,
        (reserved.get(b.invoice!) || 0) + cents(b.amount),
      );
    instrument(
      b.id,
      b.issued,
      b.ref,
      b.party,
      b.instrument,
      pay ? name(b.outgoing ? pay.cr : pay.dr) : "",
      b.due,
      b.outgoing,
      cents(b.amount),
      pay ? "paid" : "held",
      pay,
    );
  }
  for (const b of data.bills) {
    const ev = b.events.filter((h) => h.day <= to).at(-1);
    if (!ev || b.currency !== currency || !matches(ev.project)) continue;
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
  const closed = new Set(
    entries.map((e) => data.meta[e.id]?.parent).filter(Boolean),
  );
  for (const e of entries) {
    const m = data.meta[e.id],
      kind = m?.kind || e.kind;
    const shares = data.shares.filter((s) => s.id === e.id);
    const part = shares.find((s) => matches(s.project));
    if (shares.length ? !part : !matches(m ? m.project : e.project)) continue;
    const v = cents(part?.amount ?? e.amount);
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
      const rest = (ret ? -v : v) - paid;
      if (within(e.day) || rest)
        add(
          0,
          e.id,
          e.day,
          [
            e.ref,
            party,
            title,
            buy ? (ret ? -v : v) : 0,
            buy ? 0 : ret ? -v : v,
            paid,
            rest,
          ],
          [
            [buy ? 0 : 1, within(e.day) ? (ret ? -v : v) : 0],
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
      !m?.parent &&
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
          ? [doc.reference, "", labels.invoice, v, 0, paid, v - paid]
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
  const totals = buckets.map((_, i) =>
    rows.reduce((s, r) => {
      const n = s + r.values[i];
      if (!Number.isSafeInteger(n)) throw Error("Toplam çok büyük");
      return n;
    }, 0),
  );
  return { rows: rows.sort((a, b) => a.day.localeCompare(b.day)), totals };
}
