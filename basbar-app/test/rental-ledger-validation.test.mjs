import test from "node:test";
import assert from "node:assert/strict";
import {
  validateRentalAccrualRows,
  validateRentIncreaseRows,
} from "../src/lib/rental-ledger-validation.ts";

const accrual = {
  id: "acc-1", accrual_code:"2026-12-NUANS",
  period_start:"2026-12-01", period_end:"2026-12-31",
  accrual_date:"2026-12-01", due_date:"2026-12-10",
  currency:"TRY", net_amount:100.01, vat_amount:20.01,
  gross_amount:120.02, status:"posted",
};
const increase = {
  id:"inc-1", increase_code:"2027-NUANS",
  effective_date:"2027-01-01",
  previous_rent:1000.01, new_rent:1300.02,
  currency:"TRY", status:"approved", next_increase_date:"2028-01-01",
};

test("Tahakkuk net+KDV toplamı tam kuruş bazında brüte eşittir", () => {
  assert.deepEqual(validateRentalAccrualRows([accrual]),[accrual]);
  assert.deepEqual(validateRentalAccrualRows([]),[]);
  assert.deepEqual(validateRentIncreaseRows([increase]),[increase]);
});

test("Eksik, sahte ve çifte tahakkuk brüt tutarı rapora alınmaz", () => {
  const wrong=[
    {...accrual,gross_amount:120.01},
    {...accrual,vat_amount:20.001},
    {...accrual,net_amount:NaN},
    {...accrual,net_amount:-100},
    {...accrual,status:"unknown"},
    {...accrual,period_end:"2026-11-30"},
    {...accrual,currency:"BTC"},
  ];
  for(const row of wrong) assert.throws(() => validateRentalAccrualRows([row]));
  assert.throws(() => validateRentalAccrualRows([accrual,accrual]), /kimlik/);
});

test("Artışlarda geri tarih/ay ortası, hatalı para, geri düşüş ve mükerrer ID reddedilir", () => {
  const wrong=[
    {...increase,new_rent:900},
    {...increase,previous_rent:0},
    {...increase,new_rent:1300.001},
    {...increase,effective_date:"2027-01-02"},
    {...increase,next_increase_date:"2027-01-01"},
    {...increase,status:"unknown"},
    {...increase,currency:"BTC"},
  ];
  for(const row of wrong) assert.throws(() => validateRentIncreaseRows([row]));
  assert.throws(() => validateRentIncreaseRows([increase,increase]), /kimlik/);
});
