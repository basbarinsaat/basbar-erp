import assert from "node:assert/strict";
import test from "node:test";
import { dashboardCashPosition, dashboardCounterpartyPosition } from "../src/lib/dashboard-financial-position.ts";

test("Yönetim paneli kesinleşmiş banka ve kasa bakiyelerini ayrı kuruşlarla toplar", () => {
  const accounts = [
    { code: "102.01", name: "Banka A", kind: "bank", is_active: true, balance: "9999999999999999.99" },
    { code: "102.02", name: "Banka B", kind: "bank", is_active: false, balance: "-0.01" },
  ];
  assert.deepEqual(dashboardCashPosition({ accounts, movements: [] }), {
    bank: 999999999999999998n,
    cash: null,
  });
  assert.deepEqual(dashboardCashPosition({ accounts: [], movements: [] }), { bank: null, cash: null });
  assert.throws(() => dashboardCashPosition({ accounts, movements: null }));
});

test("Yönetim paneli alıcı ve satıcıların ters bakiyelerini şirket yönüne göre gösterir", () => {
  const parties = [
    { code: "120.01", name: "Alıcı", kind: "customer", is_active: true, balance: "100.01" },
    { code: "120.02", name: "Avanslı alıcı", kind: "customer", is_active: false, balance: "-11.01" },
    { code: "320.01", name: "Satıcı", kind: "supplier", is_active: true, balance: "50.06" },
    { code: "320.02", name: "Avanslı satıcı", kind: "supplier", is_active: true, balance: "-1.09" },
  ];
  const source = { parties, movements: [], editable_accounts: [], can_edit: false };
  assert.deepEqual(dashboardCounterpartyPosition(source), { receivable: 10110n, payable: 6107n });
  assert.equal(dashboardCounterpartyPosition({ ...source, parties: [] }), null);
});
