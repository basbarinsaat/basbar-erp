const rentHorizons = [30, 60, 90, 365] as const;

type OpenReceivable = {
  currency: string;
  due_date: string;
  remaining_amount: number;
};

function calendarDay(date: string) {
  const timestamp = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().slice(0, 10) === date
    ? timestamp / 86_400_000
    : NaN;
}

export function summarizeRentReceivables(
  receivables: OpenReceivable[],
  reportDate: string,
  currency: string,
) {
  const reportDay = calendarDay(reportDate);
  if (!Number.isFinite(reportDay) ||
      !["TRY", "USD", "EUR"].includes(currency)) {
    throw new Error("Kira alacak vade raporu tarihi veya para birimi geçersiz.");
  }
  const upcoming = rentHorizons.map((days) => ({ days, amount: BigInt(0) }));
  let overdue = BigInt(0);
  let excluded = 0;

  for (const receivable of receivables) {
    if (!["TRY", "USD", "EUR"].includes(receivable.currency)) {
      excluded += 1;
      continue;
    }
    if (receivable.currency !== currency) continue;

    const daysUntilDue = calendarDay(receivable.due_date) - reportDay;
    const amount = receivable.remaining_amount;
    const minorUnits =
      amount > 0 ? /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(amount)) : null;

    // The RPC returns JSON numbers. Reject large balances conservatively before summing cents.
    if (!Number.isFinite(daysUntilDue) || !minorUnits || amount >= 1e13) {
      excluded += 1;
      continue;
    }

    const balance =
      BigInt(minorUnits[1]) * BigInt(100) +
      BigInt((minorUnits[2] ?? "").padEnd(2, "0"));
    if (daysUntilDue < 0) {
      overdue += balance;
      continue;
    }

    for (const horizon of upcoming) {
      if (daysUntilDue <= horizon.days) horizon.amount += balance;
    }
  }

  return { overdue, upcoming, excluded };
}

export function formatRentReceivable(amount: bigint, currency: string) {
  const formatter = new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency,
  });
  const fraction = String(amount % BigInt(100)).padStart(2, "0");
  return formatter
    .formatToParts(amount / BigInt(100))
    .map((part) => (part.type === "fraction" ? fraction : part.value))
    .join("");
}

export function formatDecimalCurrency(value: string | null, currency: string) {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value ?? "");
  if (!match) return "—";
  const cents =
    BigInt(match[2]) * BigInt(100) + BigInt((match[3] ?? "").padEnd(2, "0"));
  return match[1] + formatRentReceivable(cents, currency);
}
