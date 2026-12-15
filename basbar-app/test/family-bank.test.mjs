import test from "node:test";import assert from "node:assert/strict";
import {normalizeTurkishIban,cardLastFour,maskedCard,maskedIban,guessLegacyBank} from "../src/lib/family-bank.ts";
test("Turkish IBAN checksum and grouping",()=>{
 assert.equal(normalizeTurkishIban("TR33 0006 1005 1978 6457 8413 26"),"TR330006100519786457841326");
 assert.throws(()=>normalizeTurkishIban("TR340006100519786457841326"));
});
test("16-digit card validation stores only last four digits",()=>{
 assert.equal(cardLastFour("4111 1111 1111 1111"),"1111");
 assert.throws(()=>cardLastFour("4111111111111110"));
 assert.throws(()=>cardLastFour("411111111111111"));
 assert.equal(maskedCard("1234"),"•••• •••• •••• 1234");
 assert.equal(maskedIban("TR330006100519786457841326"),"TR•• •••• •••• •••• •••• 1326");
});

test("legacy account bank names remain visible under correct grouping",()=>{
 assert.equal(guessLegacyBank("Garanti BBVA"),"garanti");
 assert.equal(guessLegacyBank("Yapı Kredi"),"yapi_kredi");
 assert.equal(guessLegacyBank("Bilinmeyen Banka"),"other");
});
