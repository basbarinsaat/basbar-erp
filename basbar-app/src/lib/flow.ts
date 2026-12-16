export type DocumentFlow = {
  id: string;
  kind: string;
  party: string;
  number: string;
  project: string | null;
  day: string;
  due: string;
  amount: string;
  withheld?: string;
  payments: { noncash?: boolean; day: string; amount: string; cash: string; reference: string }[];
  promises: {
    day: string;
    due: string;
    type: string;
    id: string;
    amount: string;
    ref: string;
  }[];
};
export function minor(value: string) {
  if (!/^\d{1,16}(\.\d{1,2})?$/.test(value)) throw Error("Geçersiz tutar");
  const [a, b = ""] = value.split(".");
  return BigInt(a) * BigInt(100) + BigInt(b.padEnd(2, "0"));
}
export const purchase = (d: DocumentFlow) =>
  ["purchase", "service_in"].includes(d.kind);
export function figures(d: DocumentFlow) {
  const paid = d.payments.reduce((a, p) => a + minor(p.amount), BigInt(0));
  const pledged = d.promises.reduce((a, p) => a + minor(p.amount), BigInt(0));
  const due = minor(d.amount) - paid;
  return { paid, pledged, due, available: due - pledged };
}
export function totals(docs: DocumentFlow[]) {
  const a = Array<bigint>(12).fill(BigInt(0));
  for (const d of docs) {
    const i = purchase(d) ? 0 : 1;
    a[i] += minor(d.amount) + minor(d.withheld || "0");
    const f = figures(d);
    a[2 + i] += d.payments.filter(p=>!p.noncash).reduce((sum,p)=>sum+minor(p.amount),BigInt(0));
    a[8 + i] += f.due;
    for (const p of d.promises)
      a[(p.type === "cheque" ? 4 : 6) + i] += minor(p.amount);
  }
  a[10] = a[3] - a[2];
  a[11] = a[1] - a[0];
  return a;
}
