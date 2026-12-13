import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { readPostgrestMoney } from "../src/lib/postgrest-money.ts";
import { parseTryCents } from "../src/lib/tcmb-fx.ts";

test("Proje, çek ve banka sorguları hassas tutarları metin olarak ister", async () => {
  const queries = {
    ProjectLedgerPanel: [["project_cost_documents", "amount"], ["project_cost_payments", "amount"]],
    ChequePortfolio: [["project_cost_payments", "amount"]],
    ReceivedInstrumentCustody: [["finance_received_instruments", "nominal_amount"]],
    ChequeReviewQueue: [["finance_bank_statement_rows", "signed_amount"]],
    BankReconciliationRiskDashboard: [["project_cost_payments", "amount"], ["finance_bank_statement_rows", "signed_amount"]],
  };

  for (const [component, fields] of Object.entries(queries)) {
    const source = await readFile(new URL(`../src/components/${component}.tsx`, import.meta.url), "utf8");
    for (const [table, field] of fields) {
      const select = new RegExp(`\\.from\\("${table}"\\)\\s*\\.select\\(\\s*"[^"]*\\b${field}::text\\b`);
      assert.ok(select.test(source), `${component} ${table}.${field} alanını metin olarak istemeli`);
    }
  }
});

test("Bir kuruş farkı olan büyük çek ve banka tutarları eşitlenmez", () => {
  const cheque = readPostgrestMoney("9999999999999999.99");
  const bank = readPostgrestMoney("-9999999999999999.98");
  assert.equal(parseTryCents(cheque), 999_999_999_999_999_999n);
  assert.equal(parseTryCents(bank), -999_999_999_999_999_998n);
});

test("Supabase istemcisi metin dönüşümünü REST isteğine koyar ve tutarı metin döndürür", async () => {
  const amount = "9999999999999999.99";
  const client = createClient("https://example.test", "synthetic-key", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (input) => {
        const url = new URL(input);
        assert.equal(url.pathname, "/rest/v1/project_cost_payments");
        assert.equal(url.searchParams.get("select"), "id,amount::text");
        return Response.json([{ id: "synthetic-row", amount }]);
      },
    },
  });

  const { data, error } = await client.from("project_cost_payments").select("id,amount::text");
  assert.equal(error, null);
  assert.equal(readPostgrestMoney(data[0].amount), amount);
});

test("Sayısal JSON ve geçersiz para metni kuruş hassasiyetiyle okunmuş kabul edilmez", () => {
  for (const invalid of [9999999999999999.99, 100, null, "", "1.234,56", "1e2", "100.123"]) {
    assert.throws(() => readPostgrestMoney(invalid), /kuruş hassasiyetiyle/);
  }
  assert.equal(readPostgrestMoney("100.00"), "100.00");
});
