import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { invoiceSummary, settings } from "../../../lib/connections";
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function GET(request: NextRequest) {
  const db = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} } },
  );
  const params = request.nextUrl.searchParams;
  const company = params.get("company"),
    kind = params.get("kind");
  const auth = await db.auth.getUser();
  if (!auth.data.user || !company)
    return json({ error: "Oturum ve şirket gerekli." }, 401);
  const [org, access] = await Promise.all([
    db
      .from("companies")
      .select("code")
      .eq("id", company)
      .eq("is_active", true)
      .in("code", ["BASBAR", "BASBAR_YILMAZ"])
      .single(),
    db.rpc("can_access_finance_journal", {
      p_company_id: company,
      p_post: true,
    }),
  ]);
  if (org.error || access.error || access.data !== true)
    return json({ error: "Finans yöneticisi yetkisi gerekli." }, 403);
  const { configured, remote, token } = settings(org.data.code, process.env);
  if (!kind) return json({ configured });
  if (!["sales_invoices", "purchase_bills"].includes(kind))
    return json({ error: "Belge türü geçersiz." }, 400);
  if (!configured.PARASUT)
    return json(
      { error: "Paraşüt şirket eşlemesi ve erişim anahtarı gerekli." },
      409,
    );
  const page = params.get("page") ?? "1";
  if (!/^[1-9]\d{0,3}$/.test(page))
    return json({ error: "Sayfa geçersiz." }, 400);
  try {
    const url = new URL("https://api.parasut.com/v4/" + remote + "/" + kind);
    url.searchParams.set("page[number]", page);
    url.searchParams.set("page[size]", "25");
    const r = await fetch(url, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: { Authorization: "Bearer " + token, Accept: "application/json" },
    });
    if (!r.ok)
      return json(
        {
          error:
            r.status === 401
              ? "Paraşüt oturumu yenilenmeli."
              : "Paraşüt yanıt vermedi veya yetki eksik.",
        },
        502,
      );
    const body = await r.json();
    return json({ rows: invoiceSummary(body.data, kind) });
  } catch {
    return json({ error: "Paraşüt yanıtı okunamadı." }, 502);
  }
}
