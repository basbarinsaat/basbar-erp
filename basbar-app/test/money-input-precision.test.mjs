import test from "node:test";
import assert from "node:assert/strict";
import {
  parseTurkishMoneyCents,
  formatTurkishMoneyCents,
  exactTurkishMoneyNumber,
} from "../src/lib/money-input-precision.ts";

test("Türkçe para girdisi büyük tutarlarda dahi tam kuruş olarak biçimlendirilir", () => {
  assert.equal(parseTurkishMoneyCents("1.234,56"), BigInt(123456));
  assert.equal(parseTurkishMoneyCents("0,01"), BigInt(1));
  assert.equal(parseTurkishMoneyCents("1,"), BigInt(100));
  assert.equal(formatTurkishMoneyCents(BigInt("999999999999999999")),
    "9.999.999.999.999.999,99");
  assert.equal(formatTurkishMoneyCents(BigInt(1)), "0,01");
  assert.equal(formatTurkishMoneyCents(BigInt(123456)), "1.234,56");
});

test("Kayan noktayla kuruş kaybeden işlemler legacy number API'de reddedilir", () => {
  assert.equal(exactTurkishMoneyNumber("1.234,56"), 1234.56);
  assert.equal(exactTurkishMoneyNumber("1.000,00"), 1000);
  assert.equal(exactTurkishMoneyNumber("0,01"), 0.01);
  assert.equal(exactTurkishMoneyNumber("90.071.992.547.409,91"), null);
  assert.equal(exactTurkishMoneyNumber("9.999.999.999.999.999,99"), null);
});

test("Yanlış ayraç, bilimsel gösterim ve negatif sayı kabul edilmez", () => {
  for(const input of ["1.23", "12.34,56", "-1,00", "1e10", "NaN",
    "1,234", "1,,00", "", "1.234.56", "1".repeat(81)]) {
    assert.equal(parseTurkishMoneyCents(input), null);
  }
  assert.throws(() => formatTurkishMoneyCents(BigInt(-1)), /negatif/);
});
