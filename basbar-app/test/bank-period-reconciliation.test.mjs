import test from "node:test";
import assert from "node:assert/strict";
import { compareBankPeriodMovements, parseBankReconciliationAccounts } from "../src/lib/bank-period-reconciliation.ts";

const scope = {
  companyId: "92000000-0000-4000-8000-000000000001",
  accountCode: "102.01",
  currency: "USD",
  start: "2026-12-01",
  end: "2026-12-15",
};
const id = (index) => `92000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
const archiveRow = (index, overrides = {}) => ({
  id: id(index), company_id: scope.companyId, bank_account_code: scope.accountCode,
  bank_transaction_id: `BANK-${String(index).padStart(4, "0")}`,
  transaction_date: scope.start, currency: scope.currency, signed_amount: "1.25",
  ...overrides,
});
const ledgerRow = (index, overrides = {}) => ({
  id: id(index), company_id: scope.companyId, currency: scope.currency,
  entry_date: scope.end, debit_account: scope.accountCode, credit_account: "120.01",
  amount: "1.25", source_reference: `FIS-${String(index).padStart(4, "0")}`,
  ...overrides,
});

test("Dönem hareketinin giriş, çıkış ve neti aynı para biriminde kesin kuruşla hesaplanır", () => {
  const archive = [archiveRow(10, { signed_amount: "9007199254740993.01" }),
    archiveRow(11, { signed_amount: "-0.26", transaction_date: scope.end })];
  const ledger = [ledgerRow(20, { amount: "9007199254740993.00", entry_date: scope.start }),
    ledgerRow(21, { amount: "0.24", debit_account: "320.01", credit_account: scope.accountCode })];
  assert.deepEqual(compareBankPeriodMovements(scope, archive, ledger), {
    archive: { count: 2, inflow: 900719925474099301n, outflow: 26n, net: 900719925474099275n },
    posted: { count: 2, inflow: 900719925474099300n, outflow: 24n, net: 900719925474099276n },
    difference: -1n,
  });
});

test("Eksik kaynak fark üretmez, hareketlerle kapanan sıfır net korunur", () => {
  const archive = [archiveRow(10), archiveRow(11, { signed_amount: "-1.25" })];
  const ledger = [ledgerRow(20), ledgerRow(21, {
    debit_account: "320.01", credit_account: scope.accountCode,
  })];
  assert.deepEqual(compareBankPeriodMovements(scope, [], []), {
    archive: null, posted: null, difference: null,
  });
  assert.equal(compareBankPeriodMovements(scope, archive, []).difference, null);
  assert.equal(compareBankPeriodMovements(scope, [], ledger).difference, null);
  assert.equal(compareBankPeriodMovements(scope, archive, ledger).difference, 0n);
});

test("Başka şirket, hesap, para birimi ve dönem satırları ile bozuk tutarlar durdurulur", () => {
  for (const overrides of [
    { company_id: id(2) }, { bank_account_code: "102.02" }, { currency: "EUR" },
    { transaction_date: "2026-12-16" }, { signed_amount: 1.25 },
    { signed_amount: "-0.00" }, { signed_amount: "1.001" },
  ]) {
    assert.throws(() => compareBankPeriodMovements(scope, [archiveRow(10, overrides)], []));
  }
  for (const overrides of [
    { company_id: id(2) }, { currency: "TRY" }, { entry_date: "2026-11-30" },
    { debit_account: "120.02" }, { credit_account: scope.accountCode }, { amount: "-1.25" },
    { amount: "10000000000000000.00" },
  ]) {
    assert.throws(() => compareBankPeriodMovements(scope, [], [ledgerRow(20, overrides)]));
  }
  assert.throws(() => compareBankPeriodMovements({ ...scope, start: "2026-12-31" }, [], []));
  assert.throws(() => compareBankPeriodMovements(scope, null, []));
});

test("Mükerrer arşiv hareketi ve fiş kaynağı toplamı durdurur", () => {
  const bankEntry = archiveRow(10);
  const journalEntry = ledgerRow(20);
  assert.throws(() => compareBankPeriodMovements(scope, [bankEntry, bankEntry], []));
  assert.throws(() => compareBankPeriodMovements(scope, [bankEntry, archiveRow(11, {
    bank_transaction_id: bankEntry.bank_transaction_id,
  })], []));
  assert.throws(() => compareBankPeriodMovements(scope, [], [journalEntry, ledgerRow(21, {
    source_reference: journalEntry.source_reference,
  })]));
});

test("Dönem karşılaştırması 1.000 satırdan sonraki hareketleri toplar", () => {
  const archive = Array.from({ length: 1001 }, (_, index) => archiveRow(index + 100));
  const ledger = Array.from({ length: 1001 }, (_, index) => ledgerRow(index + 2000));
  const report = compareBankPeriodMovements(scope, archive, ledger);
  assert.equal(report.archive?.count, 1001);
  assert.equal(report.posted?.count, 1001);
  assert.equal(report.archive?.net, 125125n);
  assert.equal(report.difference, 0n);
});

test("Hesap seçimi yalnızca şirketin banka varlık hesaplarını kabul eder", () => {
  const bankAccount = {
    company_id: scope.companyId, code: scope.accountCode, name: "Sentetik banka hesabı",
    kind: "asset", cash_kind: "bank", is_active: false,
  };
  assert.deepEqual(parseBankReconciliationAccounts([bankAccount], scope.companyId), [{
    code: bankAccount.code, name: bankAccount.name, is_active: false,
  }]);
  for (const overrides of [
    { company_id: id(2) }, { cash_kind: "cash" }, { kind: "expense" }, { is_active: "false" },
  ]) {
    assert.throws(() => parseBankReconciliationAccounts([{ ...bankAccount, ...overrides }], scope.companyId));
  }
  assert.throws(() => parseBankReconciliationAccounts([bankAccount, bankAccount], scope.companyId));
});
