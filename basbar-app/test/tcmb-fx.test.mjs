import test from "node:test";
import assert from "node:assert/strict";
import {
  historicalXmlUrl,
  isValidIsoDate,
  parseTcmbXml,
  parseTryCents,
  previousIsoDay,
  toForeignCents,
  formatCents,
  validateTcmbRates,
} from "../src/lib/tcmb-fx.ts";

const sampleXml = '<Tarih_Date Date="12/09/2026" Tarih="09.12.2026">' +
  '<Currency Kod="USD" CurrencyCode="USD">' +
  '<Unit>1</Unit><ForexBuying>49.9000</ForexBuying><ForexSelling>50.0000</ForexSelling></Currency>' +
  '<Currency Kod="EUR" CurrencyCode="EUR">' +
  '<Unit>1</Unit><ForexBuying>59.9000</ForexBuying><ForexSelling>60.0000</ForexSelling></Currency>' +
  '</Tarih_Date>';

test("TCMB bülten tarihi, alış ve satış kurlarını doğrular", () => {
  const rates = parseTcmbXml(sampleXml, "2026-12-09");
  assert.equal(rates.USD.buying, "49.9000");
  assert.equal(rates.USD.selling, "50.0000");
  assert.equal(rates.EUR.selling, "60.0000");
  assert.throws(() => parseTcmbXml(sampleXml, "2026-12-10"));
  assert.throws(() => parseTcmbXml(sampleXml.replace("<ForexSelling>60.0000</ForexSelling>", "<ForexSelling></ForexSelling>"), "2026-12-09"));
});

test("Tarih ve arşiv URL denetimi, ay ve yıl sınırları", () => {
  assert.ok(isValidIsoDate("2026-12-09"));
  assert.equal(isValidIsoDate("2026-02-29"), false);
  assert.equal(previousIsoDay("2027-01-01"), "2026-12-31");
  assert.equal(previousIsoDay("2024-03-01"), "2024-02-29");
  assert.equal(historicalXmlUrl("2026-12-09"), "https://www.tcmb.gov.tr/kurlar/202612/09122026.xml");
});

test("Bir yılın TRY ödemeleri her günün USD kuruyla toplanır", () => {
  const amounts = [
    ["100.000,00", "40"],
    ["200000", "50"],
    ["300.000", "60"],
  ];
  const usdCents = amounts.reduce((sum, [amount, rate]) => {
    const tryCents = parseTryCents(amount);
    assert.notEqual(tryCents, null);
    return sum + toForeignCents(tryCents, rate);
  }, 0n);
  assert.equal(usdCents, 1_150_000n); // 11.500 USD
  assert.match(formatCents(usdCents, "USD"), /11\.500,00/);
  assert.notEqual(usdCents, toForeignCents(parseTryCents("600.000") ?? 0n, "60"));
});

test("Ondalık kuruş korunur, negatif iade ve para birimi birimi işlenir", () => {
  assert.equal(parseTryCents("1.234,56"), 123456n);
  assert.equal(parseTryCents("1.234,567"), null);
  assert.equal(parseTryCents("0,01"), 1n);
  assert.equal(toForeignCents(123456n, "50.0000"), 2469n);
  assert.equal(toForeignCents(-10000n, "40.00"), -250n);
  assert.equal(toForeignCents(10000n, "200", 100), 5000n);
  assert.throws(() => toForeignCents(100n, "0"));
});


test("TCMB alış kuru satıştan yüksek olamaz; hatalı bülten finansal rapora alınmaz", () => {
  const reversed = sampleXml.replace(
    "<ForexBuying>49.9000</ForexBuying>",
    "<ForexBuying>50.1000</ForexBuying>",
  );
  assert.throws(() => parseTcmbXml(reversed, "2026-12-09"), /USD kur bilgisi geçersiz/);
  const equal = sampleXml.replace(
    "<ForexBuying>49.9000</ForexBuying>",
    "<ForexBuying>50.0000</ForexBuying>",
  );
  assert.equal(parseTcmbXml(equal, "2026-12-09").USD.buying, "50.0000");
});


test("TCMB API JSON doğrulaması kaynak, geçmiş tarih ve rakamsal kur tutarlılığını zorunlu kılar", () => {
  const valid = {
    requestedDate: "2026-12-09",
    rateDate: "2026-12-09",
    source: "TCMB",
    url: historicalXmlUrl("2026-12-09"),
    currencies: parseTcmbXml(sampleXml, "2026-12-09"),
  };
  assert.deepEqual(validateTcmbRates(valid, "2026-12-09"), valid);
  const invalid = (patch) => ({ ...valid, ...patch });
  assert.throws(() => validateTcmbRates(invalid({ source: "OTHER" }), "2026-12-09"), /kaynağı/);
  assert.throws(() => validateTcmbRates(invalid({ url: "https://example.com" }), "2026-12-09"), /kaynağı/);
  assert.throws(() => validateTcmbRates(invalid({ rateDate: "2026-12-10" }), "2026-12-09"), /kaynağı/);
  assert.throws(() => validateTcmbRates(invalid({ requestedDate: "2026-12-10" }), "2026-12-09"), /kaynağı/);
  assert.throws(() => validateTcmbRates(invalid({ currencies: { ...valid.currencies,
    USD: { ...valid.currencies.USD, buying: "999" } } }), "2026-12-09"), /USD TCMB/);
  assert.throws(() => validateTcmbRates(invalid({ currencies: { ...valid.currencies,
    EUR: { ...valid.currencies.EUR, unit: "1" } } }), "2026-12-09"), /EUR TCMB/);
  assert.throws(() => validateTcmbRates(null, "2026-12-09"), /kaynağı/);
  const weekend = { ...valid, requestedDate: "2026-12-13",
    rateDate: "2026-12-11", url: historicalXmlUrl("2026-12-11") };
  assert.equal(validateTcmbRates(weekend, "2026-12-13").rateDate, "2026-12-11");
});
