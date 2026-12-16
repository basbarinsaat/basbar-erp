import { cents } from "./family-finance.ts";
export const movementNames = {
  worked: "Çalışılan gün",
  base: "Aylık net ücret",
  paid_leave: "Ücretli izin",
  unpaid_leave: "Ücretsiz izin",
  annual_leave: "Yıllık izin",
  sick: "Rapor",
  absence: "Devamsızlık",
  overtime: "Fazla mesai",
  advance: "Avans",
  bonus: "Prim",
  extra: "Ek ödeme",
  deduction: "Kesinti",
  salary_payment: "Maaş ödemesi",
};
export type Movement = {
  reference: string;
  occurred_on: string;
  kind: keyof typeof movementNames;
  amount: string;
  quantity: number;
};
export function payroll(rows: Movement[]) {
  let base: bigint | null = null,
    add = BigInt(0),
    cut = BigInt(0),
    paid = BigInt(0);
  for (const r of rows) {
    const v = cents(r.amount);
    if (v < 0 || !(r.kind in movementNames)) throw Error("Geçersiz hareket");
    if (r.kind === "base") {
      if (base !== null) throw Error("Birden fazla ücret");
      base = v;
    } else if (["bonus", "extra", "overtime"].includes(r.kind)) add += v;
    else if (["advance", "salary_payment"].includes(r.kind)) paid += v;
    else cut += v;
  }
  return {
    base,
    add,
    cut,
    paid,
    remaining: base === null ? null : base + add - cut - paid,
  };
}
export function statements(
  rows: { account: string; debit: string; credit: string; closing: string }[],
  accounts: { code: string; kind: string }[],
) {
  const codes = new Map(accounts.map((a) => [a.code, a.kind]));
  let assets = BigInt(0),
    liabilities = BigInt(0),
    equity = BigInt(0),
    carry = BigInt(0),
    income = BigInt(0),
    expense = BigInt(0);
  const missing: string[] = [];
  for (const r of rows) {
    const k = codes.get(r.account);
    const close = cents(r.closing);
    if (k === "asset") assets += close;
    else if (k === "liability") liabilities -= close;
    else if (k === "equity") equity -= close;
    else if (k === "revenue") {
      carry -= close;
      income += cents(r.credit) - cents(r.debit);
    } else if (k === "expense") {
      carry -= close;
      expense += cents(r.debit) - cents(r.credit);
    } else missing.push(r.account);
  }
  if (!missing.length && assets !== liabilities + equity + carry)
    throw Error("Bilanço eşitliği sağlanamadı");
  return {
    missing,
    assets,
    liabilities,
    equity,
    carry,
    income,
    expense,
    result: income - expense,
  };
}
