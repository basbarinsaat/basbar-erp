import test from "node:test";
import assert from "node:assert/strict";
import {
  validatePropertyInvestmentRows,
} from "../src/lib/property-investment-validation.ts";

const today = "2026-12-11";
const source = {
  id: "bb19a9bd-69d4-4adf-88fa-e128452004aa",
  code: "NUANS-001", name: "Nüans 1",
  acquisition_cost: "80000.00",
  book_value: "81000.00",
  market_value: "100000.00",
  valuation_date: "2026-12-01",
  annual_rent: "12000.00",
  gross_yield: "12.00",
  gross_payback_years: "6.67",
  appreciation: "20000.00",
  monthly_vacancy_cost: null,
  portfolio_share: "100.00",
};

test("Taşınmaz yatırımı yıllık brüt getiri ve maliyet geri dönüşünü ayrı doğrular", () => {
  assert.deepEqual(validatePropertyInvestmentRows([source], today), [source]);
  assert.deepEqual(validatePropertyInvestmentRows([], today), []);
});

test("İki taşınmazın portföy payı ve yuvarlaması gerçek rakamlarla uyumlu olmalı", () => {
  const first = { ...source, portfolio_share: "25.00" };
  const second = {
    ...source, id: "bb19a9bd-69d4-4adf-88fa-e128452004ab",
    code: "NUANS-002", name: "Nüans 2",
    market_value: "300000.00", acquisition_cost: "300000.00",
    annual_rent: null, gross_yield: null, gross_payback_years: null,
    appreciation: "0.00", portfolio_share: "75.00",
  };
  assert.equal(validatePropertyInvestmentRows([first, second], today).length, 2);
  assert.throws(() => validatePropertyInvestmentRows([
    first, { ...second, portfolio_share: "70.00" },
  ], today), /oranı/);
});

test("Piyasa değeri bilinmeyen satırlarda portföy payı uydurulmaz", () => {
  const row = {
    ...source, market_value: null, appreciation: null,
    gross_yield: null, portfolio_share: null,
  };
  assert.doesNotThrow(() => validatePropertyInvestmentRows([row], today));
  assert.throws(() => validatePropertyInvestmentRows([
    { ...row, portfolio_share: "0.00" },
  ], today), /oranı/);
});

test("Çift taşınmaz ve yanlış değer artışı, ileri tarih, negatif miktar reddedilir", () => {
  const errors = [
    { ...source, market_value: "90000.00" },
    { ...source, appreciation: "20000.01" },
    { ...source, gross_yield: "13.00" },
    { ...source, gross_payback_years: "6.66" },
    { ...source, portfolio_share: "99.00" },
    { ...source, valuation_date: "2026-12-12" },
    { ...source, acquisition_cost: "-1.00" },
    { ...source, book_value: "NaN" },
    { ...source, id: "wrong" },
    { ...source, name: "" },
  ];
  for (const bad of errors) {
    assert.throws(() => validatePropertyInvestmentRows([bad], today));
  }
  assert.throws(() => validatePropertyInvestmentRows([source, source], today), /kimlik/);
  assert.throws(() => validatePropertyInvestmentRows(null, today), /kaynak/);
});
