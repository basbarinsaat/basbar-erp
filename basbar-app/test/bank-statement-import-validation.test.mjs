import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  validateBankStatementImportAck,
  validateBankStatementImportRows,
  bankImportRequiresReconciliation,
} from "../src/lib/bank-statement-import-validation.ts";

const companyId = "company-A";
const account = "102.01";
const currency = "TRY";
const today = "2026-12-11";
const transaction = {
  id: "BANK-000001",
  companyId, bankAccountId: account,
  date: "2026-12-10", reference: "BANK-000001",
  description: "Ödeme", currency, signedAmount: "-100.01",
};

const rows = (data) => validateBankStatementImportRows(
  data, companyId, account, currency, today,
);
const ack = {
  import_id: "6b31f3a1-2e1e-487b-b54d-f85045c55554",
  inserted: 1, reused: 0, already_imported: false,
};

test("Bankaya ait olmayan dosyalar yazılmadan önce reddedilir", () => {
  assert.doesNotThrow(() => rows([transaction]));
  for (const bad of [
    { ...transaction, companyId: "company-B" },
    { ...transaction, bankAccountId: "102.02" },
    { ...transaction, currency: "USD" },
    { ...transaction, id: "TX-1" },
    { ...transaction, id: "BANK-000001 " },
    { ...transaction, date: "2026-12-12" },
    { ...transaction, date: "2004-12-31" },
    { ...transaction, date: "2026-02-30" },
    { ...transaction, description: "X".repeat(1001) },
    { ...transaction, signedAmount: "0" },
    { ...transaction, signedAmount: "99999999999999999.99" },
  ]) {
    assert.throws(() => rows([bad]));
  }
  assert.throws(() => rows([transaction, transaction]), /kimliği/);
  assert.throws(() => rows([]), /geçersiz/);
  assert.throws(() => rows(null), /geçersiz/);
  assert.throws(() => validateBankStatementImportRows(
    [transaction], companyId, "BAD-ACCOUNT", currency, today,
  ), /geçersiz/);
  assert.throws(() => rows(Array.from({ length: 1001 }, (_, i) => ({
    ...transaction, id: "BANK-" + String(i).padStart(6, "0"),
  }))), /geçersiz/);
});

test("Banka CSV 1000 satırına ve kuruş hassasiyetine kadar geçerli", () => {
  const input = Array.from({ length: 1000 }, (_, i) => ({
    ...transaction,
    id: "BANK-" + String(i).padStart(6, "0"),
    signedAmount: i % 2 ? "50,01" : "-25,99",
  }));
  assert.doesNotThrow(() => rows(input));
});

test("Sunucunun banka hareketi sayısı ve tekrar-kayıt durumu doğrulanır", () => {
  assert.deepEqual(validateBankStatementImportAck(ack, 1), ack);
  assert.deepEqual(validateBankStatementImportAck({
    ...ack, inserted: 0, reused: 1, already_imported: true,
  }, 1), { ...ack, inserted: 0, reused: 1, already_imported: true });
  assert.deepEqual(validateBankStatementImportAck({
    ...ack, inserted: 2, reused: 3,
  }, 5).inserted, 2);

  for (const bad of [
    { ...ack, inserted: 0 },
    { ...ack, inserted: 1, reused: 1 },
    { ...ack, inserted: -1, reused: 2 },
    { ...ack, inserted: 0.5, reused: 0.5 },
    { ...ack, import_id: "not-uuid" },
    { ...ack, already_imported: true },
    { ...ack, inserted: 0, reused: 1, already_imported: "true" },
  ]) assert.throws(() => validateBankStatementImportAck(bad, 1), /uyușmuyor|uyuşmuyor/);
  assert.throws(() => validateBankStatementImportAck(null, 1), /geçersiz/);
  assert.throws(() => validateBankStatementImportAck(ack, 0), /geçersiz/);
  assert.throws(() => validateBankStatementImportAck(ack, 1001), /geçersiz/);
});


test("Banka ekstre aktarımının belirsiz cevabı yeniden gönderimi bloke eder", () => {
  // SQL transaction aborts are definitive. Network errors and malformed
  // acknowledgements must require an independent archive check.
  for (const code of ["42501", "22023", "23505"]) {
    assert.equal(bankImportRequiresReconciliation({ code }, false), false, code);
  }
  for (const code of ["PGRST000", "57014", "08006", undefined]) {
    assert.equal(bankImportRequiresReconciliation({ code }, false), true, String(code));
  }
  assert.equal(bankImportRequiresReconciliation(null, false), true);
  assert.equal(bankImportRequiresReconciliation(null, true), false);
});

test("Banka arşiv ekranı belirsiz kayıtta çift gönderimi ve onaysız tekrarını engeller", () => {
  const source = readFileSync(
    new URL("../src/components/BankStatementImportPanel.tsx", import.meta.url), "utf8",
  );
  assert.match(source, /if \(writeLock\.current \|\| busy\) return/);
  assert.match(source, /if \(uncertainWrite\.current \|\| needsReview\)/);
  assert.match(source, /writeLock\.current = true/);
  assert.match(source, /writeLock\.current = false/);
  assert.match(source, /bankImportRequiresReconciliation\(response\.error/);
  assert.match(source, /\.eq\("source_sha256", file\.sha256\)/);
  assert.match(source, /\.eq\("bank_account_code", file\.bankAccountCode\)/);
  assert.match(source, /\.eq\("company_id", file\.companyId\)/);
  assert.match(source, /disabled=\{!approved \|\| busy \|\| needsReview/);
});
