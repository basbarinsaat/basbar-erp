/**
 * Defensive company/project/currency scope validation for finance tables.
 * Supabase RLS and the server-side filter remain the authorization boundary;
 * this rejects unexpectedly mixed results before any monetary total or
 * project/cheque reference is exposed to the client.
 */
export function assertProjectScope<T extends {
  id: string;
  company_id: string;
  project_id?: string;
  currency?: string;
}>(
  rows: readonly T[],
  expected: { companyId: string; projectId?: string; currency?: string },
): void {
  if (!Array.isArray(rows) || typeof expected.companyId !== "string" ||
      !expected.companyId.trim() ||
      (expected.projectId !== undefined && !expected.projectId.trim()) ||
      (expected.currency !== undefined &&
        !["TRY", "USD", "EUR"].includes(expected.currency))) {
    throw new Error("Proje finans kapsamı geçersiz.");
  }
  for (const row of rows) {
    if (!row || typeof row.id !== "string" || !row.id.trim() ||
        row.company_id !== expected.companyId ||
        (expected.projectId !== undefined &&
          row.project_id !== expected.projectId) ||
        (expected.currency !== undefined &&
          row.currency !== expected.currency)) {
      throw new Error("Farklı şirket, proje veya para biriminden finans kaydı geldi.");
    }
  }
}
