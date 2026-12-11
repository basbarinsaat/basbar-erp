import test from "node:test";
import assert from "node:assert/strict";
import {
  requireReceivedInstrumentReceipt,
} from "../src/lib/received-instrument-receipt.ts";

test("Alınan çek/senet ve append-only olay defteri geçerli UUID kayıt fişi ister", () => {
  const uuid = "b7e288a2-b6ee-4d18-9652-1e3b24a16b5b";
  assert.equal(requireReceivedInstrumentReceipt(uuid), uuid);
  assert.equal(requireReceivedInstrumentReceipt(uuid.toUpperCase()), uuid.toUpperCase());
});

test("Boş, bozuk veya yanlış tipte sunucu yanıtı başarı sayılmaz", () => {
  for (const invalid of [
    null, undefined, "", 0, true, [],
    {}, { id: "b7e288a2-b6ee-4d18-9652-1e3b24a16b5b" },
    "not-a-uuid", "00000000-0000-0000-0000",
  ]) {
    assert.throws(
      () => requireReceivedInstrumentReceipt(invalid),
      /sunucu işlem kimliğiyle doğrulanamadı/,
    );
  }
});
