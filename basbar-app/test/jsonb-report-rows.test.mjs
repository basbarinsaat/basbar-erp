import test from "node:test";
import assert from "node:assert/strict";
import { validateCompleteJsonbReportRows } from "../src/lib/jsonb-report-rows.ts";

const rows = (count) => Array.from({ length: count },
  (_, i) => ({ accrual_id: "id-" + i, currency: i % 2 ? "USD" : "TRY" }));

test("JSONB RPC bütün 1.201 kiracı/alacak kaydını tek yanıt olarak güvenle okur", () => {
  const complete = validateCompleteJsonbReportRows(
    rows(1201), (row) => row.accrual_id,
  );
  assert.equal(complete.length, 1201);
  assert.equal(complete[1200].accrual_id, "id-1200");
  assert.deepEqual(validateCompleteJsonbReportRows([], (row) => row.id), []);
});

test("JSONB güvenli 20.000 üst sınırı kısmi finansal rapor yerine hata üretir", () => {
  assert.equal(validateCompleteJsonbReportRows(rows(20000), (row) => row.accrual_id).length, 20000);
  assert.throws(() => validateCompleteJsonbReportRows(rows(20001), (row) => row.accrual_id), /sınır/);
  assert.throws(() => validateCompleteJsonbReportRows(rows(1), (row) => row.accrual_id, 0), /sınır/);
});

test("JSONB RPC null, bozuk satır ve mükerrer kimliği reddeder", () => {
  assert.throws(() => validateCompleteJsonbReportRows(null, (row) => row.id), /eksik/);
  assert.throws(() => validateCompleteJsonbReportRows({}, (row) => row.id), /eksik/);
  assert.throws(() => validateCompleteJsonbReportRows([null], (row) => row.id), /bozuk/);
  assert.throws(() => validateCompleteJsonbReportRows([{ id: "" }], (row) => row.id), /mükerrer/);
  assert.throws(() => validateCompleteJsonbReportRows([{ id: "x" }, { id: "x" }], (row) => row.id), /mükerrer/);
  const risk = [
    { tenant_id: "same", currency: "TRY" },
    { tenant_id: "same", currency: "USD" },
  ];
  const identify = (row) => row.tenant_id + "|" + row.currency;
  assert.equal(validateCompleteJsonbReportRows(risk, identify).length, 2);
  assert.throws(() => validateCompleteJsonbReportRows([...risk, risk[0]], identify), /mükerrer/);
});
