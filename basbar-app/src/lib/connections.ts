export const providers = {
  PARASUT: ["COMPANY_ID", "ACCESS_TOKEN"],
  BANK: ["API_URL", "TOKEN"],
  N8N: ["WEBHOOK_URL", "TOKEN"],
  TKGM: ["API_URL", "TOKEN"],
  EMAIL: ["PROVIDER", "TOKEN"],
  ABIDIN: ["MODEL", "API_KEY"],
} as const;
export function settings(
  code: string,
  env: Record<string, string | undefined>,
) {
  if (!["BASBAR", "BASBAR_YILMAZ"].includes(code))
    throw Error("Şirket kapsamı geçersiz");
  const get = (key: string) => env[code + "_" + key]?.trim();
  const configured = Object.fromEntries(
    Object.entries(providers).map(([key, fields]) => [
      key,
      fields.every((f) => !!get(key + "_" + f)),
    ]),
  );
  const remote = get("PARASUT_COMPANY_ID");
  const peer =
    env[
      (code === "BASBAR" ? "BASBAR_YILMAZ" : "BASBAR") + "_PARASUT_COMPANY_ID"
    ]?.trim();
  configured.PARASUT =
    !!configured.PARASUT &&
    !!remote &&
    /^[1-9]\d{0,18}$/.test(remote) &&
    remote !== peer;
  return { configured, remote, token: get("PARASUT_ACCESS_TOKEN") };
}
export function invoiceSummary(rows: unknown, kind: string) {
  if (!Array.isArray(rows) || rows.length > 100)
    throw Error("Yanıt doğrulanamadı");
  return rows.map((r) => {
    const a = r?.attributes;
    if (!a || r.type !== kind || !/^\d+$/.test(String(r.id)))
      throw Error("Fatura kaynağı geçersiz");
    const val = (k: string) =>
      typeof a[k] === "string" || typeof a[k] === "number"
        ? String(a[k]).slice(0, 120)
        : "";
    return {
      key: String(r.id),
      number: val("invoice_no"),
      day: val("issue_date"),
      amount: val("net_total"),
      currency: val("currency"),
      state: val("payment_status"),
    };
  });
}
