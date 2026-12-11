import test from "node:test";
import assert from "node:assert/strict";
import { assertProjectScope } from "../src/lib/project-ledger-scope.ts";

const project = { id: "project-1", company_id: "BAŞBAR" };
const document = {
  id: "document-1", company_id: "BAŞBAR",
  project_id: "project-1", currency: "TRY",
};
const payment = {
  id: "payment-1", company_id: "BAŞBAR",
  project_id: "project-1", currency: "TRY",
};

test("Şirket/proje/para birimi kapsamlı finans tabloları ayrı tutulur", () => {
  assert.doesNotThrow(() => assertProjectScope([project], { companyId: "BAŞBAR" }));
  assert.doesNotThrow(() => assertProjectScope([document,payment], {
    companyId: "BAŞBAR", projectId: "project-1", currency: "TRY",
  }));
  assert.doesNotThrow(() => assertProjectScope([], { companyId: "BAŞBAR" }));
});

test("Başka şirket projesi, çek ve ödeme kimliği raporu bloke eder", () => {
  for (const row of [project, document, payment]) {
    assert.throws(() => assertProjectScope([row], {
      companyId: "BAŞBAR YILMAZ",
    }), /Farklı şirket/);
  }
  assert.throws(() => assertProjectScope([
    { ...document, project_id: "project-2" },
  ], { companyId: "BAŞBAR", projectId: "project-1" }), /Farklı şirket/);
  assert.throws(() => assertProjectScope([
    { ...payment, currency: "USD" },
  ], { companyId: "BAŞBAR", projectId: "project-1", currency: "TRY" }), /Farklı şirket/);
  assert.throws(() => assertProjectScope([
    { ...payment, id: "" },
  ], { companyId: "BAŞBAR" }), /Farklı şirket/);
  assert.throws(() => assertProjectScope(null, { companyId: "BAŞBAR" }), /geçersiz/);
  assert.throws(() => assertProjectScope([payment], { companyId: "" }), /geçersiz/);
});
