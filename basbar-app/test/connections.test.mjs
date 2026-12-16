import { settings, invoiceSummary } from "../src/lib/connections.ts";
import test from "node:test";
import assert from "node:assert/strict";
test("Şirket anahtarı başka şirkete taşınamaz", () => {
  const env = {
    BASBAR_PARASUT_COMPANY_ID: "1",
    BASBAR_PARASUT_ACCESS_TOKEN: "test",
  };
  assert.equal(settings("BASBAR", env).configured.PARASUT, true);
  assert.equal(settings("BASBAR_YILMAZ", env).configured.PARASUT, false);
  assert.equal(
    settings("BASBAR", { ...env, BASBAR_YILMAZ_PARASUT_COMPANY_ID: "1" })
      .configured.PARASUT,
    false,
  );
  assert.throws(() => settings("OTHER", env));
  assert.throws(() =>
    invoiceSummary(
      [{ id: "1", type: "purchase_bills", attributes: {} }],
      "sales_invoices",
    ),
  );
});
