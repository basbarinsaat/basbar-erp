// All values remain in their original currency; never total TRY/USD/EUR together.
export type FamilyCurrency = "TRY" | "USD" | "EUR";
export type FamilyTransaction = {
  id: string; household_id: string; account_id: string | null;
  reverses_transaction_id?: string | null;
  kind: "income" | "expense" | "transfer_in" | "transfer_out";
  currency: FamilyCurrency; amount: string; occurred_on: string;
};
export type FamilyAccount = {
  id: string; kind: "cash" | "bank" | "credit_card" | "loan" | "other";
  currency: FamilyCurrency; opening_balance: string; label: string;
};
export type FamilyObligation = {
  id: string; label: string; currency: FamilyCurrency;
  expected_amount: string | null; frequency: "once" | "monthly" | "quarterly" | "yearly";
  next_due_date: string; is_active: boolean;
};
export type FamilyTotals = Record<FamilyCurrency, bigint>;
export const currencies: FamilyCurrency[] = ["TRY", "USD", "EUR"];
export const zeroFamilyTotals = (): FamilyTotals => ({ TRY: BigInt(0), USD: BigInt(0), EUR: BigInt(0) });
export function cents(value: string): bigint {
  if (!/^-?(?:0|[1-9][0-9]{0,15})(?:\.[0-9]{1,2})?$/.test(value)) {
    throw new Error("Geçersiz tutar");
  }
  const negative = value.startsWith("-");
  const [whole, fraction = ""] = (negative ? value.slice(1) : value).split(".");
  const amount = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0") || "0");
  return negative ? -amount : amount;
}
// Accept Turkish grouped money entered by a person; persisted values are canonical.
export function parseFamilyInputCents(raw: string): bigint {
  const value = raw.trim().replace(/\s/g, "");
  if (/^-?(?:[1-9]\d{0,2})(?:\.\d{3})+,(?:\d{1,2})$/.test(value)) {
    return cents(value.replaceAll(".", "").replace(",", "."));
  }
  if (/^-?(?:0|[1-9]\d*),(?:\d{1,2})$/.test(value)) {
    return cents(value.replace(",", "."));
  }
  if (/^-?(?:[1-9]\d{0,2})(?:\.\d{3})+$/.test(value)) {
    return cents(value.replaceAll(".", ""));
  }
  return cents(value);
}
export function sqlAmount(value: string): string {
  const n = parseFamilyInputCents(value);
  if (n < BigInt(0)) throw new Error("Negatif tutar girilemez.");
  return (n / BigInt(100)).toString() + "." + (n % BigInt(100)).toString().padStart(2, "0");
}
export function formatMoney(n: bigint, currency: FamilyCurrency): string {
  const a = n < BigInt(0) ? -n : n;
  return (n < BigInt(0) ? "-" : "") +
    (a / BigInt(100)).toLocaleString("tr-TR") + "," +
    (a % BigInt(100)).toString().padStart(2, "0") + " " + currency;
}
export function summarizeFamily(
  transactions: FamilyTransaction[],
  accounts: FamilyAccount[],
  householdId: string,
  from: string, through: string,
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(through) || from > through) {
    throw new Error("Rapor tarihi geçersiz.");
  }
  const income = zeroFamilyTotals();
  const expenses = zeroFamilyTotals();
  const balances = new Map<string, bigint>();
  for (const account of accounts) {
    if (balances.has(account.id)) throw new Error("Mükerrer hesap.");
    if (!currencies.includes(account.currency)) throw new Error("Hesap para birimi geçersiz.");
    balances.set(account.id, cents(account.opening_balance));
  }
  const seen = new Set<string>();
  const originals = new Map(transactions.map(row=>[row.id,row]));
  const reversals = new Set<string>();
  for (const row of transactions) {
    if (seen.has(row.id)) throw new Error("Mükerrer hareket.");
    seen.add(row.id);
    if (row.household_id !== householdId || !currencies.includes(row.currency) ||
        !["income","expense","transfer_in","transfer_out"].includes(row.kind) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(row.occurred_on)) throw new Error("Şirket/aile hareketi ayrımı ihlali.");
    const amount = cents(row.amount);
    if (amount <= BigInt(0)) throw new Error("Hareket tutarı pozitif olmalı.");
    const isReversal = !!row.reverses_transaction_id;
    if (row.reverses_transaction_id) {
      const original = originals.get(row.reverses_transaction_id);
      if (!original || original.reverses_transaction_id || reversals.has(row.reverses_transaction_id) ||
        original.household_id !== householdId || original.kind !== row.kind ||
        original.currency !== row.currency || original.account_id !== row.account_id ||
        cents(original.amount) !== amount || original.occurred_on > row.occurred_on) {
        throw new Error("Düzeltme işlemi asıl kaydıyla uyuşmuyor.");
      }
      reversals.add(row.reverses_transaction_id);
    }
    if (row.account_id) {
      const account = accounts.find((a) => a.id === row.account_id);
      if (!account || account.currency !== row.currency) {
        throw new Error("Hareket hesabı veya para birimi uyuşmuyor.");
      }
      const debt = account.kind === "credit_card" || account.kind === "loan";
      const increase = row.kind === "income" || row.kind === "transfer_in";
      const delta = (increase !== debt ? amount : -amount);
      if (row.occurred_on <= through) balances.set(account.id, (balances.get(account.id) ?? BigInt(0)) + (isReversal ? -delta : delta));
    }
    if (row.occurred_on < from || row.occurred_on > through) continue;
    if (row.kind === "income") income[row.currency] += isReversal ? -amount : amount;
    if (row.kind === "expense") expenses[row.currency] += isReversal ? -amount : amount;
    // Transfers are never counted twice as income or expense.
  }
  return { income, expenses, balances };
}
function addMonths(iso: string, months: number): string {
  const [year,month,day] = iso.split("-").map(Number);
  const first = new Date(Date.UTC(year,month - 1 + months,1));
  const max = new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  return [first.getUTCFullYear(),String(first.getUTCMonth()+1).padStart(2,"0"),
    String(Math.min(day,max)).padStart(2,"0")].join("-");
}
export function nextFamilyDue(entry: FamilyObligation, today: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today) || !/^\d{4}-\d{2}-\d{2}$/.test(entry.next_due_date)) {
    throw new Error("Ödeme tarihi geçersiz.");
  }
  let date = entry.next_due_date;
  if (entry.frequency === "once") return date;
  const step = entry.frequency === "monthly" ? 1 : entry.frequency === "quarterly" ? 3 : 12;
  let cycles = 0;
  while (date < today && cycles < 2400) { date = addMonths(entry.next_due_date,++cycles*step); }
  if (cycles >= 2400) throw new Error("Ödeme takvimi tarih aralığı aşıldı.");
  return date;
}
