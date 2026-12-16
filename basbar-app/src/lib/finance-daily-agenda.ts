import { addOperationDays } from "./department-operations.ts";
import { validateFinanceInvoiceOverview } from "./finance-invoice-validation.ts";
import { isValidIsoDate, parseTryCents } from "./tcmb-fx.ts";

const windows = ["overdue", "today", "next7", "next30"] as const;
type Window = typeof windows[number];
type Amounts = { count: number; cents: bigint };

function newBuckets(): Record<Window, Amounts> {
  return {
    overdue: { count: 0, cents: BigInt(0) }, today: { count: 0, cents: BigInt(0) },
    next7: { count: 0, cents: BigInt(0) }, next30: { count: 0, cents: BigInt(0) },
  };
}

export function summarizeDailyInvoices(raw: unknown, today: string) {
  if (!isValidIsoDate(today)) throw new Error("Mali gündem tarihi geçersiz.");
  const invoices = validateFinanceInvoiceOverview(raw).invoices;
  const next7 = addOperationDays(today, 7);
  const next30 = addOperationDays(today, 30);
  const amounts = { customer: newBuckets(), supplier: newBuckets() };
  const rows = [];
  for (const invoice of invoices) {
    if ((invoice.status !== "open" && invoice.status !== "overdue") || invoice.due_date > next30) continue;
    const cents = parseTryCents(invoice.remaining);
    if (cents === null || cents <= BigInt(0)) throw new Error("Açık fatura tutarı doğrulanamadı.");
    const window: Window = invoice.due_date < today ? "overdue" :
      invoice.due_date === today ? "today" : invoice.due_date <= next7 ? "next7" : "next30";
    const amount = amounts[invoice.kind][window];
    amount.count += 1;
    amount.cents += cents;
    rows.push({ ...invoice, cents });
  }
  rows.sort((left, right) => left.due_date.localeCompare(right.due_date) || left.id.localeCompare(right.id));
  return { amounts, rows, windows };
}
