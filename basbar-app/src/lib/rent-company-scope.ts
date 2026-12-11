/**
 * A second client-side tenant-boundary check. RLS and server-side company_id
 * filters remain mandatory authorization; a foreign row or a balance with
 * no matching authorized record must never enter financial aggregation.
 */
export function assertRentCompanyRecords<T extends {
  id: string; company_id: string;
}>(rows: readonly T[], companyId: string): void {
  if (!Array.isArray(rows) || !companyId) {
    throw new Error("Kira şirket verisi eksik veya geçersiz.");
  }
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row.id !== "string" || !row.id.trim() ||
        ids.has(row.id) || row.company_id !== companyId) {
      throw new Error("Kira verisinde farklı şirket veya mükerrer kayıt bulundu.");
    }
    ids.add(row.id);
  }
}

export function assertRentBalanceBindings(
  leases: readonly { id: string }[],
  collections: readonly { id: string; lease_id: string; status: string }[],
  accrualBalances: readonly { accrual_id: string; lease_id: string }[],
  collectionBalances: readonly { collection_id: string }[],
): void {
  const leaseIds = new Set(leases.map((row) => row.id));
  const collectionMap = new Map(collections.map((row) => [row.id, row]));
  const accrualIds = new Set<string>();
  for (const collection of collections) {
    if (!leaseIds.has(collection.lease_id)) {
      throw new Error("Tahsilatın sözleşme bağlantısı doğrulanamadı.");
    }
  }
  for (const row of accrualBalances) {
    if (!row.accrual_id?.trim() || accrualIds.has(row.accrual_id) ||
        !leaseIds.has(row.lease_id)) {
      throw new Error("Kira tahakkukunun şirket/sözleşme bağlantısı doğrulanamadı.");
    }
    accrualIds.add(row.accrual_id);
  }
  const seenBalances = new Set<string>();
  for (const row of collectionBalances) {
    const collection = collectionMap.get(row.collection_id);
    if (!row.collection_id?.trim() || seenBalances.has(row.collection_id) ||
        collection?.status !== "posted") {
      throw new Error("Tahsilat bakiyesi seçili şirkette onaylı kayda bağlı değil.");
    }
    seenBalances.add(row.collection_id);
  }
}

/** All visible leases must resolve to a property and tenant in THIS company. */
export function assertRentLeaseRelations(
  leases: readonly { id: string; property_id: string; tenant_id: string }[],
  properties: readonly { id: string }[],
  tenants: readonly { id: string }[],
): void {
  const propertyIds = new Set(properties.map((row) => row.id));
  const tenantIds = new Set(tenants.map((row) => row.id));
  for (const lease of leases) {
    if (!propertyIds.has(lease.property_id) || !tenantIds.has(lease.tenant_id)) {
      throw new Error("Kira sözleşmesinin taşınmazı veya kiracısı seçili şirkette doğrulanamadı.");
    }
  }
}
