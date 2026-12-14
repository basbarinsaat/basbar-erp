import { validateFinanceCashReport } from "./finance-cash-report-validation.ts";
import { validateFinanceCounterpartyReport } from "./finance-counterparty-validation.ts";
import { parseTryCents } from "./tcmb-fx.ts";

function exactCents(value: string) {
  const amount = parseTryCents(value);
  if (amount === null) throw new Error("Mali gösterge tutarı doğrulanamadı.");
  return amount;
}

export function dashboardCashPosition(raw: unknown) {
  const { accounts } = validateFinanceCashReport(raw);
  let bank: bigint | null = null;
  let cash: bigint | null = null;
  for (const account of accounts) {
    const cents = exactCents(account.balance);
    if (account.kind === "bank") bank = (bank ?? BigInt(0)) + cents;
    else cash = (cash ?? BigInt(0)) + cents;
  }
  return { bank, cash };
}

export function dashboardCounterpartyPosition(raw: unknown) {
  const { parties } = validateFinanceCounterpartyReport(raw);
  if (!parties.length) return null;
  let receivable = BigInt(0);
  let payable = BigInt(0);
  for (const party of parties) {
    const cents = exactCents(party.balance);
    const companyBalance = party.kind === "customer" ? cents : -cents;
    if (companyBalance < BigInt(0)) payable -= companyBalance;
    else receivable += companyBalance;
  }
  return { receivable, payable };
}
