import test from "node:test";
import assert from "node:assert/strict";
import { csv, preview, difference, money } from "../src/lib/review.ts";
test("Mizan satırları, eşleme ve kuruş farkı", () => {
  const rows = csv(
    'Ad;No;B;A;BB;AB\n"Banka; TL";102;500.000,00;;500000;\nSermaye;500;;500000;;500000',
  );
  const map = [1, 0, 2, 3, 4, 5];
  const r = preview(rows, map);
  assert.equal(r.balanced, true);
  assert.equal(difference(r.rows[0].balance, "480000.00"), 2000000n);
  assert.equal(difference(r.rows[1].balance, "-500000.01"), 1n);
  assert.throws(() => preview(rows, [0, 1, 1, 2, 3, 4]));
  assert.throws(() => preview([...rows, rows[1]], map));
  assert.throws(() => money("1,234"));
  assert.equal(preview(rows.slice(0, 2), map).balanced, false);
});
