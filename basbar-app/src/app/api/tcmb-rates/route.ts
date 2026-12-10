import {
  historicalXmlUrl,
  isValidIsoDate,
  parseTcmbXml,
  previousIsoDay,
  type TcmbRates,
} from "../../../lib/tcmb-fx";

export const runtime = "nodejs";

function istanbulToday(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (name: string) => parts.find((item) => item.type === name)?.value ?? "";
  return part("year") + "-" + part("month") + "-" + part("day");
}

const error = (message: string, status: number) =>
  Response.json({ error: message }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });

export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("date") ?? "";
  if (!isValidIsoDate(date) || date < "2005-01-01" || date > istanbulToday()) {
    return error("Tarih 2005-01-01 ile bugün arasında olmalıdır.", 400);
  }

  let day = date;
  for (let attempt = 0; attempt < 11; attempt += 1) {
    const sourceUrl = historicalXmlUrl(day);
    try {
      const response = await fetch(sourceUrl, {
        next: { revalidate: 86_400 },
        signal: AbortSignal.timeout(8_000),
      });
      if (response.status === 404) {
        day = previousIsoDay(day);
        continue;
      }
      if (!response.ok) {
        return error("TCMB veri kaynağına ulaşılamadı.", 502);
      }
      const xml = await response.text();
      const rates: TcmbRates = {
        requestedDate: date,
        rateDate: day,
        source: "TCMB",
        url: sourceUrl,
        currencies: parseTcmbXml(xml, day),
      };
      return Response.json(rates, {
        headers: { "Cache-Control": "public, max-age=3600" },
      });
    } catch {
      // Kaynak erişim veya bülten doğrulama hatasında yanlış kurla devam etme.
      return error("Tarihsel kur doğrulanamadı. Daha sonra yeniden deneyin.", 502);
    }
  }
  return error("Bu tarih için TCMB bülteni bulunamadı.", 404);
}
