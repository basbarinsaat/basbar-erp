import test from "node:test";
import assert from "node:assert/strict";
import { exportRentCollectionRegisterCsv } from "../src/lib/rent-collection-export.ts";

const asOf = "2026-12-11";
const row = (id, extra = {}) => ({
  id, collection_code: id, collection_date: "2026-12-10",
  lease_label: "Sözleşme · Kişi", payment_method: "bank_transfer",
  amount: "1200.25", currency: "TRY", status: "posted",
  ...extra,
});
const allocation = (collection_id, allocated_amount, available_amount) =>
  ({ collection_id, allocated_amount, available_amount });

test("Post edilmiş ve taslak/iptal kira tahsilatlarını bankaca teyitsiz olarak ayırır", () => {
  const rows = [
    row("posted"),
    row("draft", { amount: 250, status: "draft" }),
    row("cancelled", { amount: 300, status: "cancelled" }),
  ];
  const csv = exportRentCollectionRegisterCsv(rows, [], [
    allocation("posted", "500.25", 700),
  ], true, asOf);
  assert.equal(csv.split("\r\n").filter(Boolean).length, 4);
  assert.match(csv, /MUHASEBE ONAYLI/);
  assert.match(csv, /TASLAK/);
  assert.match(csv, /İPTAL/);
  assert.match(csv, /"1200\.25";"500\.25";"700\.00"/);
  assert.match(csv, /BANKA KAYNAĞINDAN DOĞRULANMADI/);
});

test("Şüpheli CSV formülü escape edilir ve kimlikler tekrarlanamaz", () => {
  const q = row("posted", {
    collection_code: '=HYPERLINK("https://example.invalid","x")',
    lease_label: " +SUM(A1)",
  });
  const csv = exportRentCollectionRegisterCsv([q], [], [
    allocation("posted", 0, "1200.25"),
  ], true, asOf);
  assert.match(csv, /"'=HYPERLINK\(""https:\/\/example\.invalid"",""x""\)"/);
  assert.match(csv, /"' \+SUM\(A1\)"/);
  assert.throws(() => exportRentCollectionRegisterCsv(
    [q, q], [], [allocation("posted", 0, "1200.25")], true, asOf,
  ), /kimliği|mükerrer/i);
});

test("İzin yoksa mahsup bakiyesi dışa aktarılmaz ama onaylı tahsilat görünür", () => {
  const csv = exportRentCollectionRegisterCsv([row("posted")], [], [],
    false, asOf);
  assert.match(csv, /YETKİ YOK/);
  assert.ok(!csv.includes('"700.00"'));
});

test("Hatalı mahsubun, bozuk tutarın ve kayıp referansın CSV üretmesi engellenir", () => {
  const rows = [row("posted")];
  assert.throws(() => exportRentCollectionRegisterCsv(rows, [], [
    allocation("posted", "500.25", "699.99"),
  ], true, asOf), /uyuşmuyor/);
  assert.throws(() => exportRentCollectionRegisterCsv(rows, [], [],
    true, asOf), /eksik/);
  assert.throws(() => exportRentCollectionRegisterCsv([
    row("posted", { collection_code: "" }),
  ], [], [allocation("posted", 0, "1200.25")], true, asOf));
  assert.throws(() => exportRentCollectionRegisterCsv([
    row("posted", { amount: 1.005 }),
  ], [], [], false, asOf));
  assert.throws(() => exportRentCollectionRegisterCsv(rows, [], [],
    false, "2026-02-30"));
});

test("Gelecekteki veya geçersiz tahsilat tarihi geçmiş CSV'de normal işlem gibi görünmez", () => {
  for (const date of ["2026-12-12", "2026-02-30", "not-date"]) {
    assert.throws(() => exportRentCollectionRegisterCsv([
      row("future", { collection_date: date }),
    ], [], [allocation("future", 0, "1200.25")], true, asOf));
  }
});

test("Nesne prototipindeki özellikler ödeme yöntemi kabul edilmez", () => {
  assert.throws(() => exportRentCollectionRegisterCsv([
    row("unsafe", { payment_method: "__proto__" }),
  ], [], [allocation("unsafe", 0, "1200.25")], true, asOf), /açıklaması/);
});
