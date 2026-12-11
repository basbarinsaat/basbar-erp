import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../../supabase/migrations/20261211081838_add_received_instrument_custody_unverified.sql", import.meta.url),
  "utf8",
);

test("Alınan çek/senet tablo ve olayları ayrı şirket anahtarıyla bağlıdır", () => {
  assert.match(source, /CREATE TABLE public\.finance_received_instruments/);
  assert.match(source, /CREATE TABLE public\.finance_received_instrument_events/);
  assert.match(source, /FOREIGN KEY \(company_id,instrument_id\)/);
  assert.match(source, /UNIQUE \(company_id,kind,reference\)/);
  assert.match(source, /finance_received_instruments_ref_normalized_uq/);
});

test("Alınan belge ve olay defterleri RLS korumalı ve doğrudan yazmaya kapalıdır", () => {
  assert.match(source, /finance_received_instruments ENABLE ROW LEVEL SECURITY/);
  assert.match(source, /finance_received_instrument_events ENABLE ROW LEVEL SECURITY/);
  assert.match(source, /can_access_bank_statement\(company_id,false\)/);
  assert.match(source, /REVOKE ALL ON TABLE public\.finance_received_instruments/);
  assert.match(source, /GRANT SELECT ON TABLE public\.finance_received_instruments/);
  assert.doesNotMatch(source, /GRANT (?:UPDATE|INSERT|DELETE) ON TABLE public\.finance_received_instruments/);
});

test("Kayıt RPC'si rol ve aynı şirket yetkisi kontrolü ile denetim kaydı oluşturur", () => {
  assert.match(source, /CREATE FUNCTION public\.register_received_instrument/);
  assert.match(source, /can_access_bank_statement\(p_company_id,true\)/);
  assert.match(source, /CREATE FUNCTION public\.note_received_instrument/);
  assert.match(source, /INSERT INTO public\.audit_logs/);
  assert.match(source, /GRANT EXECUTE ON FUNCTION public\.register_received_instrument/);
  assert.match(source, /TO authenticated/);
});

test("Banka kanıtı olmadan tahsil, kasa fişi veya çek kapatma API'si yoktur", () => {
  assert.match(source, /custody_status text NOT NULL DEFAULT 'unverified'/);
  assert.match(source, /CHECK \(custody_status = 'unverified'\)/);
  assert.match(source, /event_kind IN \('registered','custody_note','dispute_noted'\)/);
  assert.doesNotMatch(source, /CREATE FUNCTION public\.(?:settle|clear|collect|post)_/);
  assert.doesNotMatch(source, /UPDATE public\.project_cost_payments/);
  assert.doesNotMatch(source, /INSERT INTO public\.finance_journal/);
});
