import assert from "node:assert/strict";
import test from "node:test";
import {
  addOperationDays,
  DEPARTMENTS,
  isOperationsDepartment,
  nextOperationStatuses,
  operationDeadline,
  parseDepartmentOperations,
  parseOperationAgendaItems,
  todayIstanbul,
} from "../src/lib/department-operations.ts";

const companyId = "07e8802c-4aac-4820-84e5-3dd825b754a0";
const row = {
  id: "f8ab538f-2b2e-4bf4-9ace-13ba54d78f95",
  company_id: companyId,
  department_code: "STE",
  kind: "maintenance",
  title: "Su tesisatı kontrolü",
  reference: "ST-23",
  details: "",
  due_date: "2026-12-30",
  status: "open",
  version: 1,
  created_at: "2026-12-20T12:42:05.112+00:00",
  updated_at: "2026-12-20T12:42:05.112+00:00",
  created_by: null,
};

test("Operasyon kayıt türleri şirket ve departman kapsamına uyar", () => {
  assert.deepEqual(Object.keys(DEPARTMENTS), ["STE", "IK", "HUK", "BT"]);
  assert.equal(isOperationsDepartment("constructor"), false);
  for (const [department_code, { kinds }] of Object.entries(DEPARTMENTS)) {
    for (const kind of Object.keys(kinds)) {
      const scoped = { ...row, department_code, kind };
      assert.deepEqual(parseDepartmentOperations([scoped], companyId, department_code), [scoped]);
    }
  }
  assert.equal(parseDepartmentOperations([row], companyId, "IK"), null);
  assert.equal(parseDepartmentOperations([{ ...row, kind: "litigation" }], companyId), null);
  assert.equal(parseDepartmentOperations([{ ...row, company_id: row.id }], companyId), null);
  assert.equal(parseDepartmentOperations([row, row], companyId), null);
});

test("Boş metin ve desteklenmeyen günler tüm operasyon sayfasını reddeder", () => {
  for (const field of ["title", "reference"]) {
    assert.equal(parseDepartmentOperations([{ ...row, [field]: "\t\u00a0\n" }], companyId), null);
  }
  for (const due_date of ["0000-12-31", "10000-01-01", "2026-02-30"]) {
    assert.equal(parseDepartmentOperations([{ ...row, due_date }], companyId), null);
  }
  for (const due_date of [null, "0001-01-01", "9999-12-31"]) {
    const checked = { ...row, due_date };
    assert.deepEqual(parseDepartmentOperations([checked], companyId), [checked]);
  }
});

test("Gündem yanıtı yalnız kaynak ve tarih alanlarını taşır", () => {
  const [parsed] = parseOperationAgendaItems([row], companyId);
  assert.equal(parsed.reference, row.reference);
  assert.equal(Object.hasOwn(parsed, "details"), false);
  assert.equal(Object.hasOwn(parsed, "created_by"), false);
});

test("İstanbul gün sınırı, hafta ve ay tahmini ile terminal durumlar korunur", () => {
  const today = todayIstanbul(new Date("2026-12-31T21:00:00Z"));
  assert.equal(today, "2027-01-01");
  assert.equal(addOperationDays(today, 7), "2027-01-08");
  assert.equal(operationDeadline(row, today), "overdue");
  assert.equal(operationDeadline({ ...row, due_date: today }, today, 0), "today");
  assert.equal(operationDeadline({ ...row, due_date: "2027-01-08" }, today, 7), "upcoming");
  assert.equal(operationDeadline({ ...row, due_date: "2027-01-09" }, today, 7), null);
  assert.equal(operationDeadline({ ...row, status: "closed" }, today), null);
  assert.deepEqual(nextOperationStatuses("open"), ["in_progress", "closed", "cancelled"]);
  assert.deepEqual(nextOperationStatuses("in_progress"), ["closed", "cancelled"]);
  assert.deepEqual(nextOperationStatuses("closed"), []);
  assert.deepEqual(nextOperationStatuses("cancelled"), []);
});
