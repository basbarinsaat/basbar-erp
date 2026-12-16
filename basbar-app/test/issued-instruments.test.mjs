import assert from "node:assert/strict";
import test from "node:test";
import {
  isIssuedInstrumentDate,
  requireIssuedInstrumentCancellation,
  validateIssuedInstrumentRows,
} from "../src/lib/issued-instruments.ts";

const company = "aaaaaaaa-0000-4000-8000-000000000001";
const id = "aaaaaaaa-0000-4000-8000-000000000002";
const other = "bbbbbbbb-0000-4000-8000-000000000003";
const asOf = "2026-12-15";
const row = {
  id, company_id: company, direction: "issued", instrument_type: "cheque",
  reference: "EVRAK-001", counterparty: "Sentetik şirket", bank_name: null,
  issue_date: "2026-12-12", maturity_date: "2027-01-01",
  currency: "EUR", face_amount: "9999999999999999.99",
  status: "open", cancelled_at: null, cancel_reason: null,
};

test("Verilen evrak kapsamını ve numeric metin tutarının kuruşunu korur", () => {
  const [record] = validateIssuedInstrumentRows([row], company, asOf);
  assert.equal(record.amountCents, 999999999999999999n);
  assert.equal(record.currency, "EUR");
  for (const invalid of [
    { company_id: other }, { direction: "received" }, { currency: "GBP" },
    { face_amount: 9007199254740991.01 }, { face_amount: "10000000000000000.00" },
    { face_amount: "123.001" }, { face_amount: "0.00" }, { face_amount: "-1.00" },
  ]) {
    assert.throws(() => validateIssuedInstrumentRows([{ ...row, ...invalid }], company, asOf));
  }
});

test("İki evrak türü bağımsız kalır ve aynı türde tekrarlanan kayıt reddedilir", () => {
  assert.equal(validateIssuedInstrumentRows([row, { ...row, id: other, instrument_type: "promissory_note" }], company, asOf).length, 2);
  assert.throws(() => validateIssuedInstrumentRows([row, { ...row, id: other }], company, asOf), /mükerrer/);
  assert.throws(() => validateIssuedInstrumentRows([row, { ...row, reference: "EVRAK-002" }], company, asOf), /mükerrer/);
});

test("Düzenleme ve vade tarihleri veritabanı sınırları ile İstanbul rapor gününe uyar", () => {
  assert.equal(isIssuedInstrumentDate("2005-01-01"), true);
  assert.equal(isIssuedInstrumentDate("9999-12-31"), true);
  for (const value of ["2004-12-31", "10000-01-01", "infinity", "2026-02-30"]) {
    assert.equal(isIssuedInstrumentDate(value), false);
    assert.throws(() => validateIssuedInstrumentRows([{ ...row, maturity_date: value }], company, asOf));
  }
  assert.throws(() => validateIssuedInstrumentRows([{ ...row, issue_date: "2026-12-16" }], company, asOf));
  assert.throws(() => validateIssuedInstrumentRows([{ ...row, maturity_date: "2026-12-11" }], company, asOf));
});

test("İptal kaydı gerekçe ve tarih içerir ve işlem teyidi seçilen evraka ait olmalıdır", () => {
  const cancelled = { ...row, status: "cancelled", cancelled_at: "2026-12-15T11:34:00+00:00", cancel_reason: "Sentetik iptal gerekçesi" };
  assert.equal(validateIssuedInstrumentRows([cancelled], company, asOf)[0].status, "cancelled");
  for (const change of [{ cancel_reason: null }, { cancelled_at: "bozuk" }, { status: "paid" }]) {
    assert.throws(() => validateIssuedInstrumentRows([{ ...cancelled, ...change }], company, asOf), /iptal bilgileri/);
  }
  assert.throws(() => validateIssuedInstrumentRows([{ ...cancelled, status: "open" }], company, asOf));
  assert.equal(requireIssuedInstrumentCancellation(id.toUpperCase(), id), id);
  assert.throws(() => requireIssuedInstrumentCancellation(other, id), /uyuşmuyor/);
  assert.throws(() => requireIssuedInstrumentCancellation({ id }, id), /doğrulanamadı/);
});
