import test from "node:test";
import assert from "node:assert/strict";
import {
  exportReceivedDraftBackup,
  importReceivedDraftBackup,
} from "../src/lib/received-instruments-backup.ts";

const company = "BAŞBAR-company-id";
const record = (id = "r1", change = {}) => ({
  id,
  companyId: company,
  kind: "received_cheque",
  reference: "ALINAN-1",
  counterparty: "Test müşteri",
  issueDate: "2026-12-01",
  dueDate: "2027-02-05",
  currency: "TRY",
  amount: "1.200,50",
  ...change,
});
const date = "2026-12-10";

test("Şirket bazlı JSON yedek, Türkçe ve kuruşlar korunarak geri yüklenir", () => {
  const original = [record()];
  const json = exportReceivedDraftBackup(company, original, date);
  const decoded = importReceivedDraftBackup(json, company);
  assert.deepEqual(decoded, { exportedAt: date, records: original });
  assert.match(json, /"version": 1/);
  assert.match(json, /Test müşteri/);
});

test("Başka şirkete ait yedek veya içeride gizlenmiş yabancı belge alınmaz", () => {
  const json = exportReceivedDraftBackup(company, [record()], date);
  assert.throws(() => importReceivedDraftBackup(json, "BAŞBAR-YILMAZ"), /şirket/);
  assert.throws(() => importReceivedDraftBackup(
    json.replace('"companyId": "BAŞBAR-company-id"', '"companyId": "BAŞBAR-YILMAZ"'),
    company,
  ), /şirket/);
  const foreignRow = JSON.stringify({
    schema: "basbar.received-instruments.draft", version: 1,
    companyId: company, exportedAt: date,
    records: [record("foreign", { companyId: "BAŞBAR-YILMAZ" })],
  });
  assert.throws(() => importReceivedDraftBackup(foreignRow, company), /başka şirkete/);
});

test("Sahte tahsilat durumu ve beklenmeyen alanlar yedekten içeri alınmaz", () => {
  const source = JSON.stringify({
    schema: "basbar.received-instruments.draft", version: 1,
    companyId: company, exportedAt: date,
    records: [record("r1", { settled: true, bankVerified: true, isCollected: true })],
  });
  const parsed = importReceivedDraftBackup(source, company);
  assert.deepEqual(Object.keys(parsed.records[0]).sort(),
    ["id", "companyId", "kind", "reference", "counterparty",
      "issueDate", "dueDate", "currency", "amount"].sort());
  assert.ok(!JSON.stringify(parsed).includes("bankVerified"));
});

test("Bozuk sürüm, negatif ve çok hassas tutar, tarih, mükerrer ve büyük yedek reddedilir", () => {
  const valid = [record()];
  assert.throws(() => importReceivedDraftBackup("not JSON", company));
  assert.throws(() => importReceivedDraftBackup("x".repeat(250_001), company));
  assert.throws(() => importReceivedDraftBackup(
    exportReceivedDraftBackup(company, valid, date).replace('"version": 1', '"version": 2'),
    company,
  ));
  for (const [field, value] of [
    ["amount", "-100.00"],
    ["amount", "10.1234"],
    ["dueDate", "2026-11-30"],
    ["issueDate", "2026-02-30"],
    ["currency", "BTC"],
    ["kind", "issued_cheque"],
    ["reference", ""],
  ]) {
    assert.throws(() => exportReceivedDraftBackup(
      company, [record("r1", { [field]: value })], date,
    ));
  }
  assert.throws(() => exportReceivedDraftBackup(
    company, [record(), record()], date,
  ), /tekrarlanıyor/);
  assert.throws(() => exportReceivedDraftBackup(
    company, Array.from({ length: 501 }, (_, i) =>
      record("item" + i, { reference: "ID-" + i })), date,
  ), /500/);
});

test("Aynı türde harf duyarsız mükerrer referans yedekte engellenir", () => {
  assert.throws(() => exportReceivedDraftBackup(company, [
    record("a", { reference: "ÇEK-İ" }),
    record("b", { reference: "çek-i" }),
  ], date), /tekrarlanıyor/);
  assert.equal(importReceivedDraftBackup(
    exportReceivedDraftBackup(company, [
      record("a", { reference: "AYNI" }),
      record("b", { reference: "AYNI", kind: "received_note" }),
    ], date), company,
  ).records.length, 2);
});
