import test from "node:test";
import assert from "node:assert/strict";
import { planStandardCashAccounts } from "../src/lib/finance-cash-onboarding.ts";

test("Boş şirketin 100 Kasa, 102 Bankalar hesap planı taslağı oluşturulur", () => {
  const steps = planStandardCashAccounts([]);
  assert.deepEqual(steps, [
    { code: "100", name: "Kasa", cashKind: "cash", create: true },
    { code: "102", name: "Bankalar", cashKind: "bank", create: true },
  ]);
});

test("Mevcut uygun kontrol hesaplarını yeniden oluşturmaz", () => {
  const steps = planStandardCashAccounts([
    { code: "100", kind: "asset", is_active: true, cash_kind: "cash" },
    { code: "102", kind: "asset", is_active: true, cash_kind: "bank" },
  ]);
  assert.deepEqual(steps, []);
});

test("Mevcut aktif varlık hesabı yalnız kasa/banka sınıfına atanabilir", () => {
  assert.deepEqual(planStandardCashAccounts([
    { code: "100", kind: "asset", is_active: true, cash_kind: null },
    { code: "102", kind: "asset", is_active: true, cash_kind: "bank" },
  ]), [
    { code: "100", name: "Kasa", cashKind: "cash", create: false },
  ]);
});

test("Var olan hesabın türü, aktifliği veya sınıfı sessizce değiştirilmez", () => {
  assert.throws(() => planStandardCashAccounts([
    { code: "100", kind: "liability", is_active: true, cash_kind: null },
  ]));
  assert.throws(() => planStandardCashAccounts([
    { code: "100", kind: "asset", is_active: false, cash_kind: null },
  ]));
  assert.throws(() => planStandardCashAccounts([
    { code: "102", kind: "asset", is_active: true, cash_kind: "cash" },
  ]));
});

test("Aynı hesap kodunun tekrarı gizlenmez", () => {
  assert.throws(() => planStandardCashAccounts([
    { code: "100", kind: "asset", is_active: true, cash_kind: "cash" },
    { code: "100", kind: "asset", is_active: true, cash_kind: "cash" },
  ]));
});

test("Birinci hesap tamamlanmışsa kısmi ağ hatası sonrası yalnız ikincisi oluşturulur", () => {
  const steps = planStandardCashAccounts([
    { code: "100", kind: "asset", is_active: true, cash_kind: "cash" },
  ]);
  assert.deepEqual(steps, [
    { code: "102", name: "Bankalar", cashKind: "bank", create: true },
  ]);
});
