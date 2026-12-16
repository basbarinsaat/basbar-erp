import test from "node:test";
import assert from "node:assert/strict";
import {
  FINANCE_PAGE_SIZE,
  loadCompleteFinanceRows,
} from "../src/lib/finance-pagination.ts";

const page = (from, count) => Array.from({ length: count },
  (_, i) => ({ id: "collection-" + (from + i), amount: "1.00" }));

test("Finansal liste 1000 kayıt üstünde bütün sayfaları eksiksiz okur", async () => {
  const calls = [];
  const result = await loadCompleteFinanceRows(async (from, to) => {
    calls.push([from, to]);
    const count = Math.min(FINANCE_PAGE_SIZE, Math.max(0, 1201 - from));
    return { data: page(from, count), count: 1201, error: null };
  });
  assert.equal(result.length, 1201);
  assert.deepEqual(calls, [
    [0, 499], [500, 999], [1000, 1499],
  ]);
  assert.equal(result[1200].id, "collection-1200");
});

test("Tam sayfa alındığında sonraki boş sayfa kontrol edilir", async () => {
  const calls = [];
  const rows = await loadCompleteFinanceRows(async (from, to) => {
    calls.push([from, to]);
    return { data: from === 0 ? page(0, 500) : [], count: 500, error: null };
  });
  assert.equal(rows.length, 500);
  assert.deepEqual(calls, [[0, 499], [500, 999]]);
});

test("Eksik sayfa, HTTP hata veya mükerrer mali kayıt tahsilatı bloke eder", async () => {
  await assert.rejects(() =>
    loadCompleteFinanceRows(async () => ({ data: null, count: 0, error: null })),
    /beklenen biçimde/,
  );
  await assert.rejects(() =>
    loadCompleteFinanceRows(async () => ({
      data: null, error: { message: "403 not authorized" },
    })), /403/);
  await assert.rejects(() =>
    loadCompleteFinanceRows(async (from) => ({
      data: from === 0 ? page(0, 500) : [{ id: "collection-0" }],
      count: 501, error: null,
    })), /yinelenen/);
  await assert.rejects(() =>
    loadCompleteFinanceRows(async () => ({
      data: [{ id: "" }], count: 1, error: null,
    })), /bozuk/);
});

test("Güvenli limitin üzerindeki veri kısmi rapor üretmez", async () => {
  await assert.rejects(() =>
    loadCompleteFinanceRows(async (from) => ({
      data: page(from, 500), count: 1500, error: null,
    }), 1000), /sınırını aşıyor/);
  await assert.rejects(() =>
    loadCompleteFinanceRows(async () => ({
      data: [], error: null,
    }), 1), /limiti geçersiz/);
});

test("Sunucu sayfa limitine uymayıp fazla kayıt yollarsa durdurur", async () => {
  await assert.rejects(() =>
    loadCompleteFinanceRows(async () => ({
      data: page(0, 501), count: 501, error: null,
    })), /beklenen biçimde/);
});

test("Eksik ama başarılı görünen sayfa, exact count ile kısmi rapor üretmez", async () => {
  await assert.rejects(() =>
    loadCompleteFinanceRows(async () => ({
      data: page(0, 100),
      count: 1200,
      error: null,
    })), /bazı satırları/);
});

test("Sayfalama sırasında değişen tablo toplamı finansal raporu durdurur", async () => {
  await assert.rejects(() =>
    loadCompleteFinanceRows(async (from) => ({
      data: page(from, from === 0 ? 500 : 1),
      count: from === 0 ? 501 : 502,
      error: null,
    })), /kaynak sayısı değişti/);
});

test("Exact sayfa toplamı tam eşitse güvenli veri döner", async () => {
  const rows = await loadCompleteFinanceRows(async (from) => ({
    data: page(from, Math.min(500, Math.max(0, 1001 - from))),
    count: 1001,
    error: null,
  }));
  assert.equal(rows.length, 1001);
});

test("RPC bakiyeleri accrual_id veya collection_id ile tekil okunabilir", async () => {
  const rows = await loadCompleteFinanceRows(async () => ({
    data: [{ accrual_id: "a" }, { accrual_id: "b" }],
    count: 2,
    error: null,
  }), 20000, (r) => r.accrual_id);
  assert.equal(rows.length, 2);
  await assert.rejects(() => loadCompleteFinanceRows(async () => ({
    data: [{ accrual_id: "a" }, { accrual_id: "a" }],
    count: 2, error: null,
  }), 20000, (r) => r.accrual_id), /yinelenen/);
});

test("Eksik exact count ile 100 kayıtlık eksik liste güvenilir sayılmaz", async () => {
  await assert.rejects(() =>
    loadCompleteFinanceRows(async () => ({
      data: page(0, 100), count: null, error: null,
    })), /kesin sayfa toplamı/);
});

test("Güvenli sınır aşılıyorsa yalnız ilk sayfa istenir, kısmi rapor çizilmez", async () => {
  let requests = 0;
  await assert.rejects(() => loadCompleteFinanceRows(async () => {
    requests++;
    return { data: page(0, 500), count: 21000, error: null };
  }), /sınırını aşıyor/);
  assert.equal(requests, 1);
});

test("Kiracı riski şirket/para birimi kırılımında tam ve mükerrersiz yüklenir", async () => {
  const risk = [
    { tenant_id: "same-tenant", currency: "TRY", overdue_receivable: 100 },
    { tenant_id: "same-tenant", currency: "USD", overdue_receivable: 30 },
    { tenant_id: "another-tenant", currency: "TRY", overdue_receivable: 50 },
  ];
  const result = await loadCompleteFinanceRows(async () => ({
    data: risk, count: 3, error: null,
  }), 20000, (row) => row.tenant_id + "|" + row.currency);
  assert.equal(result.length, 3);
  await assert.rejects(() => loadCompleteFinanceRows(async () => ({
    data: [risk[0], risk[0]], count: 2, error: null,
  }), 20000, (row) => row.tenant_id + "|" + row.currency), /yinelenen/);
});
