"use client";
import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";
import { headers, csv, preview, format, difference } from "../lib/review";

type Source = {
  id: string;
  filename: string;
  kind: string;
  created_at: string;
  mapping: number[];
};
type Account = { account: string; closing: string };
const box = "border rounded-lg p-2 min-w-0 bg-white";
const btn = "bg-slate-900 text-white rounded-lg p-2 disabled:opacity-40";
const kinds = {
  mizan: "Mizan",
  pdf: "PDF mizan",
  banka: "Banka ekstresi",
  cari: "Cari döküm",
};
async function read(file: File) {
  if (file.name.toLowerCase().endsWith(".xlsx")) {
    const { readSheet } = await import("read-excel-file/browser");
    return (await readSheet(file, 1)).map((r) =>
      r.map((v) => String(v ?? "").trim()),
    );
  }
  if (!file.name.toLowerCase().endsWith(".csv"))
    throw Error("CSV veya XLSX seçin.");
  return csv(
    new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()),
  );
}
function encode(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(Error("Dosya okunamadı."));
    reader.readAsDataURL(file);
  });
}
export default function OfficialReview({
  companyId,
  name,
}: {
  companyId: string;
  name: string;
}) {
  const [end, setEnd] = useState(() =>
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(
      new Date(),
    ),
  );
  return (
    <section className="space-y-4 bg-white border rounded-xl p-5">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <h2 className="font-bold text-xl">Genel Muhasebe · {name}</h2>
        <label>
          Dönem sonu{" "}
          <input
            type="date"
            className={box}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
      </div>
      <p className="text-sm text-slate-600">
        TL · Bu arşiv finansal hareket oluşturmaz. Her onay yeni bir sürüm
        saklar. Aynı dosya aynı döneme ikinci kez eklenemez.
      </p>
      {end && <Period key={companyId + end} companyId={companyId} end={end} />}
    </section>
  );
}
function Period({ companyId, end }: { companyId: string; end: string }) {
  const [db] = useState(createClient);
  const [sources, setSources] = useState<Source[]>([]),
    [accounts, setAccounts] = useState<Account[]>([]);
  const [kind, setKind] = useState("mizan"),
    [file, setFile] = useState<File>(),
    [grid, setGrid] = useState<string[][]>([]);
  const [map, setMap] = useState<number[]>([]),
    [active, setActive] = useState("");
  const [code, setCode] = useState(""),
    [erp, setERP] = useState(""),
    [note, setNote] = useState("");
  const [history, setHistory] = useState<
    { official_code: string; erp_code: string; note: string }[]
  >([]);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [revision, refresh] = useState(0);
  const [loadError, setLoadError] = useState(""),
    [write, setWrite] = useState(false);
  useEffect(() => {
    let alive = true;
    Promise.all([
      db
        .from("review_sources")
        .select("id,filename,kind,created_at,mapping", { count: "exact" })
        .eq("company_id", companyId)
        .eq("period_end", end)
        .order("created_at", { ascending: false }),
      db.rpc("get_finance_trial_balance", {
        p_company_id: companyId,
        p_currency: "TRY",
        p_start_date: end,
        p_end_date: end,
      }),
      db.rpc("can_access_finance_journal", {
        p_company_id: companyId,
        p_post: true,
      }),
    ]).then(([s, a, w]) => {
      if (!alive) return;
      setWrite(w.data === true && !w.error);
      if (s.error || s.count !== s.data.length) {
        setLoadError("Dönem arşivi tam yüklenemedi.");
        setSources([]);
        return;
      }
      setSources(s.data);
      setAccounts(a.error ? [] : (a.data?.rows ?? []));
      setLoadError(
        a.error ? "ERP mizanı okunamadı. Karşılaştırma yapılamaz." : "",
      );
    });
    return () => {
      alive = false;
    };
  }, [db, companyId, end, revision]);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    db.from("review_notes")
      .select("official_code,erp_code,note")
      .eq("company_id", companyId)
      .eq("source_id", active)
      .order("created_at", { ascending: false })
      .then((r) => {
        if (alive) {
          setHistory(r.data ?? []);
          if (r.error) setMessage("Notlar okunamadı.");
        }
      });
    return () => {
      alive = false;
    };
  }, [db, companyId, active, revision]);
  function clear() {
    setActive("");
    setCode("");
    setERP("");
    setNote("");
    setHistory([]);
    setGrid([]);
    setFile(undefined);
    setMap([]);
    setMessage("");
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "İşlem tamamlanamadı.");
    } finally {
      setBusy(false);
    }
  }
  async function choose(f: File, k: string, source?: Source) {
    clear();
    if (!f.size || f.size > 2000000 || !/\.(pdf|csv|xlsx)$/i.test(f.name))
      throw Error("En fazla 2 MB PDF, XLSX veya CSV seçin.");
    if (k === "pdf" && !/\.pdf$/i.test(f.name)) throw Error("PDF seçin.");
    if (k === "mizan") {
      const g = await read(f);
      if (!g.length || g[0].length < 6)
        throw Error("İlk sayfada başlık ve en az altı sütun gerekli.");
      setGrid(g);
      setMap(
        source?.mapping ??
          headers.map((h, i) => {
            const index = g[0].findIndex(
              (v) => v.toLocaleLowerCase("tr") === h.toLocaleLowerCase("tr"),
            );
            return index < 0 ? i : index;
          }),
      );
    }
    setFile(f);
    setActive(source?.id ?? "");
  }
  async function open(s: Source, download: boolean) {
    const r = await db
      .from("review_sources")
      .select("content64")
      .eq("company_id", companyId)
      .eq("period_end", end)
      .eq("id", s.id)
      .single();
    if (r.error || !r.data) throw Error("Kaynak açılamadı.");
    const f = new File(
      [Uint8Array.from(atob(r.data.content64), (c) => c.charCodeAt(0))],
      s.filename,
    );
    if (download) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(f);
      a.download = f.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } else {
      setKind(s.kind);
      await choose(f, s.kind, s);
    }
  }
  let result: ReturnType<typeof preview> | undefined,
    warning = "";
  if (grid.length)
    try {
      result = preview(grid, map);
    } catch (e) {
      warning = e instanceof Error ? e.message : "Mizan okunamadı.";
    }
  const row = result?.rows.find((x) => x.code === code),
    account = accounts.find((x) => x.account === erp);
  let diff: bigint | undefined;
  if (row && account)
    try {
      diff = difference(row.balance, account.closing);
    } catch {
      warning = "ERP bakiyesi geçersiz.";
    }
  async function save() {
    if (!file || active || !write || (kind === "mizan" && !result?.balanced))
      return;
    const r = await db
      .from("review_sources")
      .insert({
        company_id: companyId,
        period_end: end,
        kind,
        filename: file.name,
        content64: await encode(file),
        mapping: kind === "mizan" ? map : null,
      })
      .select("id")
      .single();
    if (r.error)
      throw Error(
        r.error.code === "23505"
          ? "Dosya daha önce kaydedildi."
          : "Belge kaydedilemedi. Yetkiyi ve dosyayı kontrol edin.",
      );
    refresh((n) => n + 1);
    setActive(r.data.id);
    setMessage("Dönem dosyası arşivlendi.");
  }
  const versions = sources.filter((s) => s.kind === "mizan").reverse();
  return (
    <fieldset disabled={busy} className="space-y-4 min-w-0 text-sm">
      <h3 className="font-bold">Dönem dosyaları</h3>
      {loadError && <p role="alert">{loadError}</p>}
      {!sources.length && !loadError && (
        <p>Bu tarih için görüntülenecek belge yok.</p>
      )}
      {sources.map((s) => (
        <div
          key={s.id}
          className={
            "flex flex-wrap gap-3 items-center p-2 border-b " +
            (s.id === active ? "bg-amber-50" : "")
          }
        >
          <b>
            {kinds[s.kind as keyof typeof kinds]}{" "}
            {s.kind === "mizan" && "v" + (versions.indexOf(s) + 1)}
          </b>
          {s.filename} · {new Date(s.created_at).toLocaleString("tr-TR")}
          <button
            className="underline"
            onClick={() => run(() => open(s, true))}
          >
            İndir
          </button>
          {s.kind === "mizan" && (
            <button className={btn} onClick={() => run(() => open(s, false))}>
              {active === s.id ? "Karşılaştırmada" : "Mutabakatı aç"}
            </button>
          )}
        </div>
      ))}
      {write && (
        <>
          <h3 className="font-bold">Mizan yükle veya belge ekle</h3>
          <p>
            İlk sayfa, ilk satır başlık. Yalnız tek düzey hesapları kullanın.
            Ara toplam ve genel toplam satırlarını hariç tutun. En fazla 2 MB.
          </p>
          <div className="flex flex-wrap gap-3">
            <select
              className={box}
              aria-label="Belge türü"
              value={kind}
              onChange={(e) => {
                clear();
                setKind(e.target.value);
              }}
            >
              {Object.entries(kinds).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <input
              type="file"
              className={box}
              accept={
                kind === "mizan"
                  ? ".csv,.xlsx"
                  : kind === "pdf"
                    ? ".pdf"
                    : ".csv,.xlsx,.pdf"
              }
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) run(() => choose(f, kind));
              }}
            />
          </div>
        </>
      )}
      {busy && <p>İşleniyor…</p>}
      {message && (
        <p role="status" className="p-2 bg-amber-50">
          {message}
        </p>
      )}
      {file && <strong className="block">{file.name}</strong>}
      {grid.length > 0 && (
        <div className="grid sm:grid-cols-3 xl:grid-cols-6 gap-2">
          {headers.map((h, i) => (
            <label className="grid gap-1" key={h}>
              {h}
              <select
                className={box}
                disabled={!!active}
                value={map[i]}
                onChange={(e) =>
                  setMap(
                    map.map((m, j) => (i === j ? Number(e.target.value) : m)),
                  )
                }
              >
                {grid[0].map((v, j) => (
                  <option key={j} value={j}>
                    {j + 1} · {v}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
      {warning && (
        <p role="alert" className="text-red-700">
          {warning}
        </p>
      )}
      {result && (
        <div className="overflow-auto max-h-72">
          <table className="w-full whitespace-nowrap text-right">
            <thead className="sticky top-0 bg-slate-100">
              <tr>
                {headers.map((h) => (
                  <th className="p-2" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((r) => (
                <tr key={r.code} className="border-b">
                  <td>{r.code}</td>
                  <td>{r.name}</td>
                  {r.values.map((n, i) => (
                    <td key={i} className="p-2">
                      {format(n)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0 bg-slate-100 font-bold">
              <tr>
                <td colSpan={2}>
                  {result.balanced ? "Dengeli" : "Dengesiz"} ·{" "}
                  {result.rows.length} hesap
                </td>
                {result.totals.map((n, i) => (
                  <td key={i} className="p-2">
                    {format(n)}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {file && !active && write && (
        <button
          className={btn}
          disabled={kind === "mizan" && !result?.balanced}
          onClick={() => run(save)}
        >
          Kontrol ettim, arşivle
        </button>
      )}
      {active && result?.balanced && (
        <>
          <h3 className="font-bold">
            Mutabakat · {end} · v
            {versions.findIndex((s) => s.id === active) + 1}
          </h3>
          <p>
            Toplu banka hesabını tek bir hesapla karşılaştırmayın. Hareket
            incelemesi için dönem dosyalarındaki banka ekstresini kullanın.
          </p>
          <div className="flex flex-wrap gap-2">
            <select
              className={box}
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setNote("");
                setERP("");
              }}
            >
              <option value="">Mizan hesabı seçin</option>
              {result.rows.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.code} · {r.name}
                </option>
              ))}
            </select>
            <select
              className={box}
              value={erp}
              onChange={(e) => {
                setERP(e.target.value);
                setNote("");
              }}
            >
              <option value="">
                {accounts.length ? "ERP hesabı seçin" : "ERP kapanış kaydı yok"}
              </option>
              {accounts.map((a) => (
                <option key={a.account}>{a.account}</option>
              ))}
            </select>
          </div>
          {row && diff !== undefined && (
            <>
              <div className="grid md:grid-cols-3 gap-2">
                {[
                  ["Resmî bakiye", row.balance],
                  ["ERP bakiyesi", row.balance - diff],
                  ["Fark", diff],
                ].map(([k, v]) => (
                  <div key={String(k)} className="bg-slate-100 p-4 rounded-lg">
                    {String(k)}
                    <strong className="block text-lg">
                      {format(v as bigint)}
                    </strong>
                  </div>
                ))}
              </div>
              {write && (
                <div className="flex gap-2">
                  <input
                    className={box + " grow"}
                    value={note}
                    maxLength={1200}
                    placeholder="Farkın açıklaması veya inceleme notu"
                    onChange={(e) => setNote(e.target.value)}
                  />
                  <button
                    className={btn}
                    disabled={!note.trim()}
                    onClick={() =>
                      run(async () => {
                        const r = await db
                          .from("review_notes")
                          .insert({
                            company_id: companyId,
                            source_id: active,
                            official_code: code,
                            erp_code: erp,
                            note: note.trim(),
                          });
                        if (r.error) throw Error("Not kaydedilemedi.");
                        setNote("");
                        refresh((n) => n + 1);
                        setMessage("Eşleştirme ve not kaydedildi.");
                      })
                    }
                  >
                    Eşleştirmeyi ve notu kaydet
                  </button>
                </div>
              )}
            </>
          )}
          {history.map((n, i) => (
            <button
              key={i}
              className="block text-left underline"
              onClick={() => {
                setCode(n.official_code);
                setERP(n.erp_code);
                setNote("");
              }}
            >
              {n.official_code} → {n.erp_code} · {n.note}
            </button>
          ))}
        </>
      )}
    </fieldset>
  );
}
