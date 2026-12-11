import test from "node:test";
import assert from "node:assert/strict";
import {
  summarizePropertyInventoryMoney,
} from "../src/lib/property-inventory-summary.ts";

const rows = [
  { id:"1", currency:"TRY", book_value:"100000.20", market_value:"140000.10" },
  { id:"2", currency:"TRY", book_value:200000.31, market_value:300000.01 },
  { id:"3", currency:"USD", book_value:"1000.01", market_value:null },
  { id:"4", currency:"EUR", book_value:null, market_value:"800.90" },
];

test("BAŞBAR envanteri TL, USD, EUR tutarlarını BigInt kuruşla ayrı toplar", () => {
  const book = summarizePropertyInventoryMoney(rows,"book_value");
  const market = summarizePropertyInventoryMoney(rows,"market_value");
  assert.equal(book.known,3);
  assert.equal(book.total,4);
  assert.equal(book.totals.TRY,BigInt("30000051"));
  assert.equal(book.totals.USD,BigInt("100001"));
  assert.equal(book.totals.EUR,undefined);
  assert.equal(market.known,3);
  assert.equal(market.totals.TRY,BigInt("44000011"));
  assert.equal(market.totals.EUR,BigInt("80090"));
});

test("Eksik değer sıfır olmadığı gibi yanlış kaynak sessiz toplanmaz", () => {
  assert.deepEqual(summarizePropertyInventoryMoney([
    { id:"p",currency:"TRY",book_value:null,market_value:null },
  ],"market_value").totals,{});
  assert.throws(() => summarizePropertyInventoryMoney([
    rows[0], rows[0],
  ],"book_value"), /mali özeti/);
  assert.throws(() => summarizePropertyInventoryMoney([
    { ...rows[0], currency:"BTC" },
  ],"market_value"), /para birimi/);
  assert.throws(() => summarizePropertyInventoryMoney([
    { ...rows[0], market_value:-1 },
  ],"market_value"), /geçersiz/);
  assert.throws(() => summarizePropertyInventoryMoney([
    { ...rows[0], market_value:Number.MAX_SAFE_INTEGER },
  ],"market_value"), /hassasiyeti/);
});
