import { isValidIsoDate, parseTryCents } from "./tcmb-fx.ts";

export type MoneyCurrency = "TRY" | "USD" | "EUR";

export type StatementRow = {
  id: string;
  companyId: string;
  bankAccountId: string;
  date: string;
  reference: string;
  description: string;
  currency: MoneyCurrency;
  signedAmount: string;
};

export type ReconcilePayment = {
  id: string;
  companyId: string;
  kind: "bank" | "cash" | "cheque";
  issueDate: string;
  dueDate?: string | null;
  clearedDate?: string | null;
  reference: string;
  currency: MoneyCurrency;
  amount: string;
  bankAccountId?: string | null;
};

export type ReconcileStatus =
  | "reference_match"
  | "needs_review"
  | "ambiguous"
  | "not_found"
  | "already_cleared"
  | "cash_not_applicable";

export type ReconcileSuggestion = {
  paymentId: string;
  paymentReference: string;
  amount: string;
  status: ReconcileStatus;
  bankRowIds: string[];
  reasons: string[];
};

export type ReconcileReport = {
  suggestions: ReconcileSuggestion[];
  unmatchedBankRowIds: string[];
  incomingBankRowIds: string[];
  ignoredFutureRowIds: string[];
};

function parseAmount(value: string): bigint {
  const cents = parseTryCents(value);
  if (cents === null || cents === BigInt(0)) {
    throw new Error("Sıfır veya geçersiz banka/ödeme tutarı.");
  }
  return cents;
}

function isoDayDifference(a: string, b: string): number {
  if (!isValidIsoDate(a) || !isValidIsoDate(b)) {
    throw new Error("Geçersiz banka/ödeme tarihi.");
  }
  return Math.round(
    (Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) /
      86_400_000,
  );
}

function normalizedReference(s: string) {
  return s.normalize("NFKD").toUpperCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]/g, "");
}

function referenceFound(payment: ReconcilePayment, bank: StatementRow) {
  const candidate = normalizedReference(payment.reference);
  if (candidate.length < 6) return false;
  // Do not equate a reference to a *substring* of another identifier:
  // CEK-000001 must not be treated as CEK-0000012. Each space-delimited
  // reference token is compared after punctuation/diacritic normalization.
  // Unrecognized spacing is deliberately downgraded to human review.
  const tokens = (bank.reference + " " + bank.description)
    .split(/\\s+/u)
    .map(normalizedReference)
    .filter(Boolean);
  return tokens.includes(candidate);
}

/**
 * Statement rows are EXTERNAL DATA and must NOT create payments, change a
 * cheque's clearance state or alter project costs. Even a unique match is a
 * suggestion requiring bank-source verification + authorized human approval.
 *
 * Exact same company/currency/amount, outgoing direction and plausible dates
 * are mandatory. Unknown bank-account ownership lowers confidence. Ambiguous
 * 1:n / n:1 associations are never resolved by choosing the first candidate.
 */
export function suggestBankReconciliation(
  payments: ReconcilePayment[],
  statement: StatementRow[],
  companyId: string,
  asOf: string,
): ReconcileReport {
  if (!companyId.trim() || !isValidIsoDate(asOf)) {
    throw new Error("Şirket veya rapor tarihi geçersiz.");
  }

  const seenPaymentIds = new Set<string>();
  const seenStatementIds = new Set<string>();
  const candidateMap = new Map<string, string[]>();
  const bankKey = (row: StatementRow) => row.bankAccountId + "|" + row.id;
  const reverseMap = new Map<string, string[]>();
  const incomingBankRowIds: string[] = [];
  const ignoredFutureRowIds: string[] = [];
  const eligibleRows: Array<StatementRow & { cents: bigint }> = [];

  for (const bank of statement) {
    // Treat this as a company-specific projection. Unrelated tenant rows
    // must not alter, invalidate or block the selected company's result.
    if (bank.companyId !== companyId) continue;
    if (!bank.id.trim() || !bank.bankAccountId.trim() ||
        !bank.reference.trim() || !isValidIsoDate(bank.date) ||
        bank.currency !== "TRY" && bank.currency !== "USD" && bank.currency !== "EUR") {
      throw new Error("Ekstre satırında gerekli alan eksik veya geçersiz.");
    }
    const unique = bank.companyId + "|" + bank.bankAccountId + "|" + bank.id;
    if (seenStatementIds.has(unique)) {
      throw new Error("Aynı banka hareketi iki kez içe aktarılamaz.");
    }
    seenStatementIds.add(unique);
    const cents = parseAmount(bank.signedAmount);
    if (bank.companyId !== companyId) continue;
    if (bank.date > asOf) {
      ignoredFutureRowIds.push(bankKey(bank));
      continue;
    }
    if (cents > BigInt(0)) {
      incomingBankRowIds.push(bankKey(bank));
      continue;
    }
    eligibleRows.push({ ...bank, cents });
  }

  for (const payment of payments) {
    if (payment.companyId !== companyId) continue;
    if (!payment.id.trim() || !payment.reference.trim() ||
        !isValidIsoDate(payment.issueDate) ||
        !["bank", "cash", "cheque"].includes(payment.kind) ||
        !["TRY", "USD", "EUR"].includes(payment.currency)) {
      throw new Error("Ödeme satırında gerekli alan eksik veya geçersiz.");
    }
    if ((payment.dueDate &&
          (!isValidIsoDate(payment.dueDate) ||
            payment.dueDate < payment.issueDate)) ||
        (payment.clearedDate &&
          (!isValidIsoDate(payment.clearedDate) ||
            payment.clearedDate < payment.issueDate))) {
      throw new Error("Ödeme vade veya kapanış tarihi geçersiz.");
    }
    const unique = payment.companyId + "|" + payment.id;
    if (seenPaymentIds.has(unique)) {
      throw new Error("Aynı ödeme kimliği birden fazla kullanılıyor.");
    }
    seenPaymentIds.add(unique);

    // Other-company IDs can legitimately coincide with local IDs.
    // Do not let their empty candidate set overwrite the local result.
    if (payment.companyId !== companyId) continue;
    if (payment.kind === "cash" || payment.issueDate > asOf ||
        (payment.kind === "cheque" && payment.clearedDate &&
          payment.clearedDate <= asOf)) {
      candidateMap.set(payment.id, []);
      continue;
    }

    const wanted = parseAmount(payment.amount);
    if (wanted < BigInt(0)) {
      throw new Error("Proje ödeme tutarı negatif olamaz.");
    }

    const found = eligibleRows.filter((bank) => {
      if (bank.companyId !== payment.companyId ||
          bank.currency !== payment.currency ||
          -bank.cents !== wanted ||
          (payment.bankAccountId &&
            payment.bankAccountId !== bank.bankAccountId)) {
        return false;
      }
      const difference = isoDayDifference(bank.date, payment.issueDate);
      if (payment.kind === "cheque") return difference >= 0;
      return difference >= -2 && difference <= 7;
    }).map(bankKey);

    candidateMap.set(payment.id, found);
    for (const id of found) {
      reverseMap.set(id, [...(reverseMap.get(id) ?? []), payment.id]);
    }
  }

  const suggestions: ReconcileSuggestion[] = payments
    .filter((payment) => payment.companyId === companyId)
    .map((payment) => {
      const ids = candidateMap.get(payment.id) ?? [];
      const base = {
        paymentId: payment.id,
        paymentReference: payment.reference,
        amount: payment.amount,
        bankRowIds: ids,
      };

      if (payment.kind === "cash") {
        return { ...base, status: "cash_not_applicable" as const,
          reasons: ["Kasa harcaması banka ekstresiyle otomatik eşleştirilmez."] };
      }
      if (payment.kind === "cheque" && payment.clearedDate &&
          payment.clearedDate <= asOf) {
        return { ...base, status: "already_cleared" as const,
          reasons: ["Çek zaten ödenmiş işaretli; tekrar ödeme oluşturulmaz."] };
      }
      if (!ids.length) {
        return { ...base, status: "not_found" as const,
          reasons: ["Tutar, şirket, para birimi ve tarih koşullarında eşleşme yok."] };
      }
      if (ids.length > 1 || ids.some((id) => (reverseMap.get(id)?.length ?? 0) > 1)) {
        return { ...base, status: "ambiguous" as const,
          reasons: ["Birden fazla olası bağlantı var; otomatik seçim yapılamaz."] };
      }

      const bank = eligibleRows.find((row) => bankKey(row) === ids[0])!;
      const ref = referenceFound(payment, bank);
      const acct = !!payment.bankAccountId;
      return {
        ...base,
        status: ref && acct ? "reference_match" as const : "needs_review" as const,
        reasons: [
          ref ? "İşlem açıklamasında ödeme/çek referansı bulunuyor."
              : "Referans doğrulanmadı; yalnızca tutar/tarih uyuşuyor.",
          acct ? "Banka hesabı kimliği uyuşuyor."
               : "Ödemedeki banka hesabı bilinmiyor.",
          "Bu yalnızca eşleştirme önerisidir; banka teyidi ve yetkili onayı gerekir.",
        ],
      };
    });

  const used = new Set<string>();
  for (const ids of candidateMap.values()) for (const id of ids) used.add(id);
  return {
    suggestions,
    unmatchedBankRowIds: eligibleRows
      .filter((bank) => !used.has(bankKey(bank)))
      .map(bankKey),
    incomingBankRowIds,
    ignoredFutureRowIds,
  };
}

function parseSemicolonCsv(text: string): string[][] {
  if (text.length > 1_000_000) {
    throw new Error("Ekstre ön izlemesi için dosya 1 MB sınırını aşıyor.");
  }
  const result: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"') {
      if (inQuotes && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (!inQuotes && cell === "" || inQuotes) {
        inQuotes = !inQuotes;
      } else {
        throw new Error("CSV tırnak biçimi geçersiz.");
      }
    } else if (char === ";" && !inQuotes) {
      row.push(cell.trim());
      cell = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && source[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((value) => value !== "")) result.push(row);
      cell = "";
      row = [];
    } else {
      cell += char;
    }
  }
  if (inQuotes) throw new Error("CSV içinde kapanmamış tırnak var.");
  row.push(cell.trim());
  if (row.some((value) => value !== "")) result.push(row);
  return result;
}

/** Demo/import adapter: bank statement data is parsed *only in the browser*. */
export function parseStatementCsv(
  csv: string,
  companyId: string,
): StatementRow[] {
  if (!companyId.trim()) throw new Error("Şirket seçimi gerekli.");
  const lines = parseSemicolonCsv(csv);
  if (!lines.length) throw new Error("Ekstre boş.");
  const required = ["tarih", "hesap", "islem_no", "aciklama", "tutar", "para_birimi"];
  const header = lines[0].map((field) => field.toLowerCase());
  if (header.length !== required.length ||
      header.some((col, i) => col !== required[i])) {
    throw new Error("CSV sütunları şu sırada olmalı: " + required.join(";"));
  }
  if (lines.length > 1001) {
    throw new Error("Tek seferde en fazla 1.000 banka satırı incelenir.");
  }
  if (lines.length === 1) {
    throw new Error("Ekstrede en az bir banka hareketi bulunmalı.");
  }
  const seen = new Set<string>();
  return lines.slice(1).map((line, index) => {
    if (line.length !== required.length) {
      throw new Error((index + 2) + ". satırın sütun sayısı yanlış.");
    }
    const [rawDate, bankAccountId, id, description, amount, rawCurrency] = line;
    const date = /^\d{2}\.\d{2}\.\d{4}$/.test(rawDate)
      ? rawDate.slice(6) + "-" + rawDate.slice(3, 5) + "-" + rawDate.slice(0, 2)
      : rawDate;
    const currency = rawCurrency.toUpperCase();
    if (!isValidIsoDate(date) ||
        !bankAccountId || bankAccountId.length > 100 ||
        !id || id.length > 120 ||
        description.length > 1000 ||
        !["TRY", "USD", "EUR"].includes(currency) ||
        parseTryCents(amount) === null ||
        parseTryCents(amount) === BigInt(0)) {
      throw new Error((index + 2) + ". banka ekstre satırı geçersiz.");
    }
    const unique = bankAccountId + "|" + id;
    if (seen.has(unique)) {
      throw new Error("Ekstrede tekrar eden banka hareket numarası: " + id);
    }
    seen.add(unique);
    return {
      id, companyId, bankAccountId, date, reference: id, description,
      currency: currency as MoneyCurrency, signedAmount: amount,
    };
  });
}
