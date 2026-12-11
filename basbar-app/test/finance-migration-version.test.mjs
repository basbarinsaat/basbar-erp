import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const root = new URL("../../supabase/migrations/", import.meta.url);
const files = readdirSync(root).filter((name) => name.endsWith(".sql"));
const requiredApplied = [
  "20261210151735_initialize_finance_cash_control_accounts_atomically.sql",
  "20261210151817_add_construction_project_cost_ledger.sql",
  "20261210151821_add_bank_statement_import_ledger.sql",
  "20261210151825_add_cheque_match_review_queue.sql",
  "20261211081838_add_received_instrument_custody_unverified.sql",
  "20261211082347_expand_existing_finance_invoice_overview.sql",
  "20261211082537_version_invoice_overview_source_limit.sql",
];

test("Finans migration sürümleri tek ve sıralanabilir 14 haneli sürümlerdir", () => {
  assert.ok(files.length >= requiredApplied.length);
  const seen = new Set();
  for (const name of files) {
    assert.match(name, /^\d{14}_[a-z][a-z0-9_]*\.sql$/);
    const version = name.slice(0, 14);
    assert.ok(!seen.has(version), "Duplicate Supabase version " + version);
    seen.add(version);
  }
});

test("İzole test projesinde onaylanan kaynak sürümleri birebir kontrol altında", () => {
  for (const expected of requiredApplied) {
    assert.ok(files.includes(expected), "Missing applied migration " + expected);
    assert.ok(readFileSync(new URL(expected, root), "utf8").trim().length > 100);
  }
});

test("Önceki geçici zaman damgalı migration kopyaları tekrar çalıştırılamaz", () => {
  for (const obsolete of [
    "20261210123000", "20261210143000", "20261210170000",
    "20261211190000", "20261211193000", "20261211194500",
  ]) {
    assert.ok(!files.some((file) => file.startsWith(obsolete)),
      "Obsolete duplicate migration " + obsolete);
  }
});

test("Çek ve senet test şeması ile fatura yükseltimi doğru sıradadır", () => {
  const sorted = requiredApplied.slice().sort();
  assert.deepEqual(requiredApplied, sorted);
  const custody = readFileSync(new URL(requiredApplied[4], root), "utf8");
  const invoice = readFileSync(new URL(requiredApplied[5], root), "utf8");
  const version = readFileSync(new URL(requiredApplied[6], root), "utf8");
  assert.match(custody, /ENABLE ROW LEVEL SECURITY/);
  assert.match(invoice, /LIMIT 20000/);
  assert.match(version, /'source_row_limit', 20000/);
});
