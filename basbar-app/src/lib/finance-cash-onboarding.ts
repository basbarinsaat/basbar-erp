/**
 * Creates only empty general-ledger chart-of-account definitions.
 * 100 and 102 are Turkish uniform chart CONTROL accounts, NOT real
 * bank accounts, IBANs, cash holdings or verified balances.
 */
export type CashOnboardingExisting = {
  code: string;
  kind: string;
  is_active: boolean;
  cash_kind: string | null;
};

export type CashOnboardingStep = {
  code: "100" | "102";
  name: string;
  cashKind: "cash" | "bank";
  create: boolean;
};

const STANDARD_ACCOUNTS = [
  { code: "100", name: "Kasa", cashKind: "cash" },
  { code: "102", name: "Bankalar", cashKind: "bank" },
] as const;

/**
 * Never changes a previously defined account's name, asset class or active
 * status. Existing category mismatch requires accounting review, not
 * automatic migration. Safe to re-run after a partial network failure.
 */
export function planStandardCashAccounts(
  existing: CashOnboardingExisting[],
): CashOnboardingStep[] {
  const byCode = new Map<string, CashOnboardingExisting>();
  for (const row of existing) {
    if (byCode.has(row.code)) {
      throw new Error("Hesap planında tekrarlanan hesap kodu var.");
    }
    byCode.set(row.code, row);
  }

  const steps: CashOnboardingStep[] = [];
  for (const expected of STANDARD_ACCOUNTS) {
    const current = byCode.get(expected.code);
    if (!current) {
      steps.push({ ...expected, create: true });
      continue;
    }

    if (current.kind !== "asset" || !current.is_active) {
      throw new Error(
        expected.code +
        " hesabı mevcut ancak aktif varlık hesabı değil. Muhasebe sorumlusu incelemeli.",
      );
    }
    if (current.cash_kind &&
        current.cash_kind !== expected.cashKind) {
      throw new Error(
        expected.code +
        " hesabı başka bir kasa/banka sınıfında. Otomatik değiştirilmez.",
      );
    }
    if (!current.cash_kind) {
      steps.push({ ...expected, create: false });
    }
  }
  return steps;
}
