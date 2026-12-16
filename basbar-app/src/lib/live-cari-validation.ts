function isValidIsoDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const actual = new Date(date + "T00:00:00.000Z");
  return Number.isFinite(actual.valueOf()) && actual.toISOString().slice(0, 10) === date;
}

export type FinanceCounterparty = {
  code: string;
  name: string;
  kind: "customer" | "supplier";
  is_active: boolean;
  balance: string;
};

type FinanceCounterpartyMovement = {
  id: string;
  code: string;
  date: string;
  source_reference: string;
  description: string;
  amount: string;
};

export type FinanceCounterpartyAccount = {
  code: string;
  name: string;
  kind: "asset" | "liability";
};

export type FinanceCounterpartyReport = {
  parties: FinanceCounterparty[];
  movements: FinanceCounterpartyMovement[];
  editable_accounts: FinanceCounterpartyAccount[];
  can_edit: boolean;
};

const codePattern = /^[0-9][0-9A-Z.-]{0,31}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const balancePattern = /^-?(?:0|[1-9]\d*)(?:\.\d{1,2})?$/;
const movementPattern = /^-?(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/;

function requiredText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && !!value.trim() &&
    Array.from(value).length <= maxLength;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function accountCode(value: unknown): value is string {
  return typeof value === "string" && codePattern.test(value);
}

export function validateFinanceCounterpartyReport(
  raw: unknown,
): FinanceCounterpartyReport {
  if (!record(raw) || typeof raw.can_edit !== "boolean" ||
      !Array.isArray(raw.parties) || !Array.isArray(raw.movements) ||
      !Array.isArray(raw.editable_accounts) || raw.movements.length > 50 ||
      (!raw.can_edit && raw.editable_accounts.length > 0)) {
    throw new Error("Cari rapor kaynağının alanları veya düzenleme yetkisi geçersiz.");
  }

  const partyCodes = new Set<string>();
  for (const party of raw.parties) {
    if (!record(party) || !accountCode(party.code) || partyCodes.has(party.code) ||
        !requiredText(party.name, 120) ||
        (party.kind !== "customer" && party.kind !== "supplier") ||
        typeof party.is_active !== "boolean" ||
        typeof party.balance !== "string" || !balancePattern.test(party.balance)) {
      throw new Error("Cari hesap kimliği, türü veya bakiyesi geçersiz.");
    }
    partyCodes.add(party.code);
  }

  const movementKeys = new Set<string>();
  for (const movement of raw.movements) {
    if (!record(movement) || typeof movement.id !== "string" ||
        !uuidPattern.test(movement.id) || typeof movement.code !== "string" ||
        !partyCodes.has(movement.code) || typeof movement.date !== "string" ||
        !isValidIsoDate(movement.date) || !requiredText(movement.source_reference, 120) ||
        !requiredText(movement.description, 500) || typeof movement.amount !== "string" ||
        !movementPattern.test(movement.amount) || !/[1-9]/.test(movement.amount)) {
      throw new Error("Cari hareketin hesabı, tarihi veya tutarı geçersiz.");
    }
    const key = movement.id.toLowerCase() + ":" + movement.code;
    if (movementKeys.has(key)) throw new Error("Cari hareket satırı mükerrer.");
    movementKeys.add(key);
  }

  const accountCodes = new Set<string>();
  for (const account of raw.editable_accounts) {
    if (!record(account) || !accountCode(account.code) || partyCodes.has(account.code) ||
        accountCodes.has(account.code) || !requiredText(account.name, 120) ||
        (account.kind !== "asset" && account.kind !== "liability")) {
      throw new Error("Cari hesaba bağlanacak muhasebe hesabı geçersiz.");
    }
    accountCodes.add(account.code);
  }

  return raw as FinanceCounterpartyReport;
}
