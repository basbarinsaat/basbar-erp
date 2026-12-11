import test from "node:test";
import assert from "node:assert/strict";
import {
  collectHistoricalProjectEvents,
  historicalProjectFxSignature,
  summarizeHistoricalProjectFx,
} from "../src/lib/project-historical-fx.ts";

const source = (requestedDate, rateDate, usd, eur) => {
  const [year, month, day] = rateDate.split("-");
  return {
    source: "TCMB",
    requestedDate,
    rateDate,
    url: "https://www.tcmb.gov.tr/kurlar/" + year + month +
      "/" + day + month + year + ".xml",
    currencies: {
      USD: { unit: 1, buying: usd, selling: usd },
      EUR: { unit: 1, buying: eur, selling: eur },
    },
  };
};

const doc = {
  id: "invoice-1",
  date: "2026-01-02",
  reference: "F-1",
  amount: "1000000.00",
};
const bank = {
  id: "bank-1",
  date: "2026-01-05",
  kind: "bank",
  amount: "400000.00",
  reference: "H-1",
};
const cheque = {
  id: "cheque-1",
  date: "2026-01-06",
  kind: "cheque",
  amount: "600000.00",
  reference: "C-1",
  clearedDate: "2026-03-02",
};

test("Uncleared issued cheque is not a cash event", () => {
  const events = collectHistoricalProjectEvents([doc], [bank, { ...cheque, clearedDate: null }], "2026-03-05");
  assert.deepEqual(events.map((e) => [e.type, e.date]), [
    ["cost", "2026-01-02"],
    ["cash", "2026-01-05"],
  ]);
});

test("Cheque's historical rate is its actual bank clearing date, not issue date", () => {
  const dates = collectHistoricalProjectEvents([doc], [bank, cheque], "2026-03-01");
  assert.equal(dates.length, 2);
  const settled = collectHistoricalProjectEvents([doc], [bank, cheque], "2026-03-02");
  assert.deepEqual(settled.map((item) => item.date), ["2026-01-02", "2026-01-05", "2026-03-02"]);
});

test("Historical cost and cash have different totals and do not use one spot rate", () => {
  const events = collectHistoricalProjectEvents([doc], [bank, cheque], "2026-03-02");
  const rates = {
    "2026-01-02": source("2026-01-02", "2026-01-02", "40", "50"),
    "2026-01-05": source("2026-01-05", "2026-01-05", "50", "60"),
    "2026-03-02": source("2026-03-02", "2026-03-02", "60", "70"),
  };
  const result = summarizeHistoricalProjectFx(events, rates, "selling");
  assert.equal(result.costTryCents, 100_000_000n);
  assert.equal(result.costUsdCents, 2_500_000n);
  assert.equal(result.costEurCents, 2_000_000n);
  assert.equal(result.cashTryCents, 100_000_000n);
  assert.equal(result.cashUsdCents, 1_800_000n); // 8k + 10k
  assert.equal(result.cashEurCents, 1_523_810n); // 6666.67 + 8571.43
  assert.equal(result.rows.length, 3);
});

test("Advances are cash out, not incurred cost", () => {
  const advance = { ...bank, id: "advance-1", amount: "100000.00" };
  const events = collectHistoricalProjectEvents([], [advance], "2026-12-31");
  const report = summarizeHistoricalProjectFx(events, {
    "2026-01-05": source("2026-01-05", "2026-01-05", "50", "60"),
  }, "buying");
  assert.equal(report.costTryCents, 0n);
  assert.equal(report.cashTryCents, 10_000_000n);
});

test("Holiday fallback keeps requested transaction and published dates separate", () => {
  const event = collectHistoricalProjectEvents([{ ...doc, date: "2026-01-04" }], [], "2026-01-04");
  const report = summarizeHistoricalProjectFx(event, {
    "2026-01-04": source("2026-01-04", "2026-01-02", "40", "50"),
  }, "selling");
  assert.deepEqual(report.fallbackDays, ["2026-01-04"]);
  assert.equal(report.rows[0].rateDate, "2026-01-02");
  assert.equal(report.rows[0].date, "2026-01-04");
});

test("Rejects rate responses from mismatched dates or unverified origins", () => {
  const events = collectHistoricalProjectEvents([doc], [], "2026-01-07");
  const correct = source("2026-01-02", "2026-01-02", "40", "50");
  assert.throws(() => summarizeHistoricalProjectFx(events, {}, "selling"));
  assert.throws(() => summarizeHistoricalProjectFx(events, {
    "2026-01-02": { ...correct, requestedDate: "2026-01-03" },
  }, "selling"));
  assert.throws(() => summarizeHistoricalProjectFx(events, {
    "2026-01-02": { ...correct, rateDate: "2026-01-05" },
  }, "selling"));
  assert.throws(() => summarizeHistoricalProjectFx(events, {
    "2026-01-02": { ...correct, url: "https://not-tcmb.invalid/" },
  }, "selling"));
});

test("Duplicate IDs and invalid amounts cannot silently inflate totals", () => {
  assert.throws(() => collectHistoricalProjectEvents([doc, doc], [], "2026-01-10"));
  assert.throws(() => collectHistoricalProjectEvents([], [bank, bank], "2026-01-10"));
  assert.throws(() => collectHistoricalProjectEvents([{ ...doc, amount: "1.234,567" }], [], "2026-01-10"));
});

test("Gelecekteki maliyet veya ödemenin bozuk verisi geçmiş FX raporunu bozmaz", () => {
  const futureDoc = { ...doc, id: "future-doc", date: "2027-01-01" };
  const futurePayment = { ...bank, id: "future-bank", date: "2027-01-02" };
  assert.throws(() => collectHistoricalProjectEvents([
    { ...futureDoc, amount: "-5.00" },
  ], [], "2026-12-10"), /tutar/);
  assert.throws(() => collectHistoricalProjectEvents([], [
    { ...futurePayment, kind: "wrong" },
  ], "2026-12-10"), /tür/);
  assert.throws(() => collectHistoricalProjectEvents([], [
    { ...futurePayment, amount: "0" },
  ], "2026-12-10"), /tutar/);
  assert.throws(() => collectHistoricalProjectEvents([], [
    { ...cheque, clearedDate: "2026-01-01" },
  ], "2026-12-10"), /kapanış/);
  assert.throws(() => collectHistoricalProjectEvents([
    { ...futureDoc, id: "" },
  ], [], "2026-12-10"));
  assert.deepEqual(collectHistoricalProjectEvents([futureDoc], [futurePayment], "2026-12-10"), []);
});

test("Ödenmemiş çeklerin tutar ve tarih doğrulaması FX nakit raporunu korur", () => {
  assert.throws(() => collectHistoricalProjectEvents([], [
    { ...cheque, clearedDate: null, amount: "-500.00" },
  ], "2026-03-05"));
  assert.throws(() => collectHistoricalProjectEvents([], [
    { ...cheque, clearedDate: "2026-02-30" },
  ], "2026-03-05"));
  const normal = collectHistoricalProjectEvents([], [
    { ...cheque, clearedDate: null },
  ], "2026-03-05");
  assert.equal(normal.length, 0);
});

test("TCMB arşiv URL'sinin günü ve arşiv geri dönüş sınırı doğrulanır", () => {
  const events = collectHistoricalProjectEvents([doc], [], "2026-01-02");
  const correct = source("2026-01-02", "2026-01-02", "40", "50");
  assert.throws(() => summarizeHistoricalProjectFx(events, {
    "2026-01-02": { ...correct,
      url: "https://www.tcmb.gov.tr/kurlar/202601/01012026.xml" },
  }, "buying"), /bülteni/);
  assert.throws(() => summarizeHistoricalProjectFx(events, {
    "2026-01-02": source("2026-01-02", "2025-12-20", "40", "50"),
  }, "buying"), /bülteni/);
});

test("Tarihsel kur hesaplamasında bozuk veya mükerrer olaylar reddedilir", () => {
  const events = collectHistoricalProjectEvents([doc], [], "2026-01-02");
  const rates = { "2026-01-02": source("2026-01-02", "2026-01-02", "40", "50") };
  assert.throws(() => summarizeHistoricalProjectFx([...events, ...events], rates, "buying"), /Mükerrer/);
  assert.throws(() => summarizeHistoricalProjectFx([{ ...events[0], amountCents: -1n }], rates, "buying"));
  assert.throws(() => summarizeHistoricalProjectFx([{ ...events[0], type: "unknown" }], rates, "buying"));
  assert.throws(() => summarizeHistoricalProjectFx(events, rates, "middle"));
  assert.equal(summarizeHistoricalProjectFx(events, rates, "buying").rows.length, 1);
});


test("Aynı tutarda referans değişikliği eski tarihsel raporu geçersiz kılar", () => {
  const events = collectHistoricalProjectEvents([doc], [bank], "2026-01-06");
  const original = historicalProjectFxSignature(events, "selling");
  assert.notEqual(
    historicalProjectFxSignature(events.map((row) =>
      row.type === "cost" ? { ...row, reference: "F-2" } : row), "selling"),
    original,
  );
  assert.notEqual(historicalProjectFxSignature(events, "buying"), original);
  assert.notEqual(historicalProjectFxSignature(events.slice(0, 1), "selling"), original);
  assert.throws(() => historicalProjectFxSignature(events, "invalid"), /kur yönü/);
});


test("Tarihsel proje hesaplayıcısı tarayıcı dışında da sahte kur yanıtını reddeder", () => {
  const events = collectHistoricalProjectEvents([doc], [], "2026-01-02");
  const valid = source("2026-01-02", "2026-01-02", "40", "50");
  assert.throws(() => summarizeHistoricalProjectFx(events, {
    "2026-01-02": {
      ...valid,
      currencies: { ...valid.currencies,
        USD: { buying: "45", selling: "40", unit: 1 } },
    },
  }, "selling"), /bülteni/);
  assert.throws(() => summarizeHistoricalProjectFx(events, {
    "2026-01-02": {
      ...valid,
      currencies: { ...valid.currencies,
        EUR: { buying: "50", selling: "50", unit: "1" } },
    },
  }, "buying"), /bülteni/);
});
