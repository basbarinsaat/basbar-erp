import test from "node:test";
import assert from "node:assert/strict";
import { analyze } from "../src/lib/project-analysis.ts";
const day = "2026-01-01",
  later = "2026-04-01";
const entry = (id, amount, dr, cr, extra = {}) => ({
  id,
  day,
  project: "a",
  currency: "TRY",
  amount,
  dr,
  cr,
  ref: id,
  ...extra,
});
function sample() {
  return {
    accounts: [],
    parties: [],
    cards: [
      { code: "b", type: "bank" },
      { code: "c", type: "cash" },
    ],
    payments: [],
    docs: [],
    meta: {},
    shares: [],
    journal: [
      entry("f", 300000, "cost", "supplier", {
        invoice: "i",
        kind: "purchase",
      }),
      entry("p", 100000, "supplier", "b"),
      entry("s", 150000, "supplier", "b", { day: later }),
    ],
    alloc: [
      { payment: "p", invoice: "i", amount: 100000 },
      { payment: "s", invoice: "i", amount: 150000 },
    ],
    linked: [
      {
        id: "x",
        invoice: "i",
        instrument: "cheque",
        issued: day,
        due: later,
        project: "a",
        outgoing: true,
        amount: 150000,
        currency: "TRY",
        payment: "s",
      },
    ],
    bills: [],
  };
}
const amounts = (d, to = day, project = "a", from = "") =>
  analyze(d, project, from, to, "TRY").totals.map((v) => v / 100);
test("çek kapama geçmiş raporu değiştirmez", () => {
  const d = sample();
  for (const [to, paid, cheque, rest] of [
    [later, 250000, 0, 50000],
    [day, 100000, 150000, 200000],
  ]) {
    const a = amounts(d, to);
    assert.deepEqual(
      [a[18], a[19], a[6], a[14], a[20], a[25]],
      [300000, paid, cheque, 50000, rest, -paid],
    );
  }
  assert.deepEqual(
    amounts(d, later, "a", later).slice(18, 21),
    [0, 150000, 50000],
  );
  assert.equal(amounts(d, day, "general")[18], 0);
});
test("12.000 + 1 TL ile virman, avans ve ters kayıt", () => {
  const d = sample();
  for (const [id, v] of [
    ["e", 12000],
    ["f2", 1],
  ]) {
    d.journal.push(
      entry(id, v, "cost", "b", { description: "Yapay zekâ ödemesi" }),
    );
    d.meta[id] = { kind: "expense", project: "a" };
  }
  d.journal.push(
    entry("v", 900, "b", "c"),
    entry("advance", 800, "supplier", "c"),
    entry("foreign", 99, "supplier", "b", { currency: "USD" }),
  );
  const a = amounts(d);
  assert.deepEqual([a[12], a[16], a[18], a[19]], [12001, 800, 312001, 112801]);
  d.journal.push(entry("undo", 1, "b", "cost", { reverses: "f2", day: later }));
  assert.equal(amounts(d, later)[12], 12000);
  assert.equal(amounts(d)[12], 12001);
});
test("açık fiş kapama ve iki projeli maaş", () => {
  const d = sample();
  d.journal.push(
    entry("ex", 12, "cost", "supplier"),
    entry("close", 12, "supplier", "b", { day: later }),
    entry("w", 100, "cost", "b"),
  );
  d.meta = {
    ex: { kind: "expense", project: "a" },
    close: { kind: "close", project: "a", parent: "ex" },
    w: { kind: "salary_payment", project: null },
  };
  d.shares = [
    { id: "w", amount: 80, project: "a" },
    { id: "w", amount: 20, project: "b" },
  ];
  assert.deepEqual(amounts(d).slice(18, 21), [300092, 100080, 200012]);
  assert.deepEqual(amounts(d, later).slice(18, 21), [300092, 250092, 50000]);
  assert.deepEqual(amounts(d, day, "b").slice(18, 21), [20, 20, 0]);
});
test("gelen senet tahsilatı nakit ve satış ayrımı", () => {
  const d = sample();
  d.journal = [
    entry("f", 300000, "customer", "sales", { invoice: "i", kind: "sale" }),
    entry("p", 100000, "b", "customer"),
    entry("s", 150000, "b", "customer", { day: later }),
  ];
  Object.assign(d.linked[0], { instrument: "note", outgoing: false });
  const pre = amounts(d),
    post = amounts(d, later);
  assert.deepEqual(
    [pre[11], pre[21], pre[22], pre[23]],
    [150000, 300000, 100000, 200000],
  );
  assert.deepEqual(
    [post[9], post[11], post[22], post[23], post[24], post[25]],
    [150000, 0, 250000, 50000, 300000, 250000],
  );
});
test("eşleştirilen havale ayrı avans sayılmaz", () => {
  const d = sample();
  d.journal.push(
    entry("ex", 200, "cost", "supplier"),
    entry("wire", 200, "supplier", "b"),
  );
  d.meta = {
    ex: { kind: "expense", project: "a" },
    wire: { kind: "wireOut", project: "a", parent: "ex" },
  };
  const a = amounts(d);
  assert.deepEqual(
    [a[12], a[16], a[18], a[19], a[20]],
    [200, 0, 300200, 100200, 200000],
  );
});

test("İki projeye dağıtılmış havalede yalnızca ilgili fatura payı görünür",()=>{
 const d=sample();d.journal.push(entry("f2",50000,"cost","supplier",{invoice:"i2",kind:"purchase",project:"b"}));
 d.alloc[0].amount=60000;d.alloc.push({invoice:"i2",payment:"p",amount:40000});
 assert.equal(amounts(d)[19],60000);assert.equal(amounts(d,day,"b")[19],40000);
});
test("Önceki dönemin gideri bu dönem ters kaydedilirse açılışa göre fark eksi görünür",()=>{
 const d=sample();d.journal.push(entry("g",12,"cost","b"));d.meta.g={kind:"expense",project:"a"};
 d.journal.push(entry("r",12,"b","cost",{day:later,reverses:"g"}));
 assert.equal(amounts(d,later,"a",later)[12],-12);assert.equal(amounts(d,day)[12],12);
});
test("Ciro kaynak projedeki çek girişini korur ve hedefe nakit yazmaz",()=>{
 const d=sample();d.bills.push({id:"ch",currency:"TRY",instrument:"cheque",ref:"C123",party:"cust",outgoing:false,amount:123,issued:day,due:later,events:[{day,status:"held",project:"a",party:"cust"},{day:later,status:"endorse",project:"b",party:"vendor"}]});
 assert.equal(amounts(d,day)[7],123);assert.equal(amounts(d,later)[7],0);
 assert.equal(amounts(d,later,"b")[17],123);assert.equal(amounts(d,later,"b")[2],0);
 assert.ok(analyze(d,"a","",later,"TRY").rows.some(r=>r.id==="ch"&&r.cells.includes("Başka projede ciro edildi")));
});
test("Projesi bilinmeyen eski fiş MERKEZ bakiyesine girmez",()=>{
 const d=sample();d.journal.push(entry("old",200,"supplier","b",{project:null}));
 assert.equal(amounts(d,day,"general")[19],0);assert.equal(amounts(d,day,"unassigned")[19],200);
});
test("1 milyon alış, 500 bin havale, 400 bin çek ve 100 bin açık hesap",()=>{
 const d=sample();
 d.journal[0].amount=1000000;d.journal[1].amount=500000;d.journal[2].amount=400000;
 d.alloc[0].amount=500000;d.alloc[1].amount=400000;d.linked[0].amount=400000;
 for(const [asOf,expected] of [[day,[1000000,500000,100000,400000,0,0,0,500000,-500000,-1000000]],[later,[1000000,900000,100000,0,0,0,0,100000,-900000,-1000000]]]){
  const totals=amounts(d,asOf);assert.deepEqual([18,19,14,6,10,16,23,20,25,24].map(i=>totals[i]),expected);
 }
});
