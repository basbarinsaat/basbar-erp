import test from "node:test";
import assert from "node:assert/strict";
import {
  journalPostingKey,
  resolveJournalRequest,
  journalReceiptIsReused,
} from "../src/lib/finance-journal-request.ts";

const original = {
  companyId: "BAŞBAR", currency: "TRY",
  date: "2026-12-11", debit: "102.01", credit: "120.01",
  amount: "100.01", description: "Havale", source: "BNK-000001",
};

test("Bağlantı kesilince değişmemiş mali fiş aynı request ID ile tekrar denenir", () => {
  const key = journalPostingKey(original);
  let attempts = 0;
  const create = () => { attempts += 1; return "request-" + attempts; };
  const first = resolveJournalRequest(null, key, create);
  const retry = resolveJournalRequest(first, key, create);
  assert.strictEqual(retry, first);
  assert.equal(attempts, 1);
});

test("Şirket, tutar, tarih, hesap ve kaynak değişirse yeni istek kimliği gerekir", () => {
  let counter = 0;
  const create = () => "req-" + ++counter;
  const originalRequest = resolveJournalRequest(
    null, journalPostingKey(original), create,
  );
  const changes = [
    { companyId: "BAŞBAR Yılmaz" },
    { currency: "EUR" },
    { date: "2026-12-12" },
    { debit: "100.01" },
    { credit: "320.01" },
    { amount: "100.02" },
    { description: "Nakit" },
    { source: "BNK-000002" },
  ];
  for (const change of changes) {
    const modified = journalPostingKey({ ...original, ...change });
    assert.notEqual(modified, originalRequest.key);
    const updated = resolveJournalRequest(originalRequest, modified, create);
    assert.notEqual(updated.id, originalRequest.id);
  }
  assert.equal(counter, changes.length + 1);
});

test("Mali fiş imzasında ayraç ile sahte aynı kayıt üretilemez", () => {
  const a = journalPostingKey({ ...original, debit: "12|34", credit: "56" });
  const b = journalPostingKey({ ...original, debit: "12", credit: "34|56" });
  assert.notEqual(a, b);
  assert.throws(() => resolveJournalRequest(null, "", () => "abc"), /geçersiz/);
  assert.throws(() => resolveJournalRequest(null, "[]", () => ""), /geçersiz/);
  assert.throws(() => resolveJournalRequest(null, "{broken}", () => "id"), /geçersiz/);
  assert.throws(() => resolveJournalRequest(null, JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8]), () => "id"), /geçersiz/);
  assert.throws(() => resolveJournalRequest(null, journalPostingKey(original), () => ""), /üretil/);
});

test("Tekrar kullanılan aynı muhasebe kaydı yeni fiş gibi bildirilmez", () => {
  const request = "9c2f4d52-df37-4dcb-8c54-0139c9f15d6a";
  const existing = "8b12eecd-2a55-422e-b102-a03e1f234345";
  assert.equal(journalReceiptIsReused(request, request), false);
  assert.equal(journalReceiptIsReused(request, request.toUpperCase()), false);
  assert.equal(journalReceiptIsReused(request, existing), true);
  assert.throws(() => journalReceiptIsReused(request, "invalid"), /kimliği/);
  assert.throws(() => journalReceiptIsReused("invalid", existing), /kimliği/);
});
