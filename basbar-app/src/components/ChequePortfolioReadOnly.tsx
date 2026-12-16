"use client";

import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";

type Cheque = {
  id: string; company_id: string; project_id: string; reference: string;
  issue_date: string; due_date: string | null; cleared_date: string | null;
  currency: "TRY" | "USD" | "EUR"; amount: string;
};
type ViewRow = Cheque & { cents: bigint; status: "overdue" | "due_30" | "due_31_60" | "due_61_90" | "later" | "recorded_closed" };
type Report = { rows: ViewRow[]; totals: Record<"TRY" | "USD" | "EUR", { open: bigint; overdue: bigint; closed: bigint }>; projects: Record<string,string> };
const LIMIT = 20000;
const PAGE = 500;
const currencies = ["TRY","USD","EUR"] as const;
function localDay() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(new Date());
}
function validDay(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0,10) === s;
}
function cents(value: unknown): bigint {
  if (typeof value !== "string" || !/^(0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(value)) throw new Error("Çek tutarı doğrulanamadı.");
  const [whole, part = ""] = value.split(".");
  const result = BigInt(whole) * BigInt(100) + BigInt(part.padEnd(2,"0"));
  if (result <= BigInt(0)) throw new Error("Çek tutarı sıfır olamaz.");
  return result;
}
function format(c: bigint, currency: string): string {
  const whole = (c / BigInt(100)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return whole + "," + (c % BigInt(100)).toString().padStart(2,"0") + " " + (currency === "TRY" ? "₺" : currency);
}
function days(a: string, b: string): number {
  return Math.round((Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) / 86400000);
}
function buildReport(companyId: string, items: Cheque[], projects: Record<string,string>, day: string): Report {
  if (!companyId || !validDay(day)) throw new Error("Çek rapor kapsamı geçersiz.");
  const seen = new Set<string>();
  const totals: Report["totals"] = {
    TRY: {open:BigInt(0),overdue:BigInt(0),closed:BigInt(0)},
    USD: {open:BigInt(0),overdue:BigInt(0),closed:BigInt(0)},
    EUR: {open:BigInt(0),overdue:BigInt(0),closed:BigInt(0)},
  };
  const rows: ViewRow[] = [];
  for (const item of items) {
    if (item.company_id !== companyId || !item.id || seen.has(item.id) ||
        !item.project_id || !Object.prototype.hasOwnProperty.call(projects,item.project_id) ||
        typeof item.reference !== "string" || !item.reference.trim() ||
        item.reference.length > 120 || !validDay(item.issue_date) ||
        !validDay(item.due_date) || item.due_date < item.issue_date ||
        (item.cleared_date !== null && (!validDay(item.cleared_date) || item.cleared_date < item.issue_date)) ||
        !currencies.includes(item.currency)) {
      throw new Error("Verilen çek kayıtlarında şirket, proje, vade veya kimlik tutarsız.");
    }
    seen.add(item.id);
    const value = cents(item.amount);
    if (item.issue_date > day) continue;
    const remainingDays = days(item.due_date,day);
    const closed = item.cleared_date !== null && item.cleared_date <= day;
    const status: ViewRow["status"] = closed ? "recorded_closed" :
      remainingDays < 0 ? "overdue" : remainingDays <= 30 ? "due_30" :
      remainingDays <= 60 ? "due_31_60" : remainingDays <= 90 ? "due_61_90" : "later";
    if (closed) totals[item.currency].closed += value;
    else {
      totals[item.currency].open += value;
      if (status === "overdue") totals[item.currency].overdue += value;
    }
    rows.push({...item,cents:value,status});
  }
  rows.sort((a,b) => a.due_date!.localeCompare(b.due_date!) || a.id.localeCompare(b.id));
  return {rows,totals,projects};
}
async function completeRows<T extends { id: string; company_id: string }>(
  db: ReturnType<typeof createClient>, table: "project_cost_payments" | "construction_projects",
  select: string, companyId: string, onlyCheques: boolean,
): Promise<T[]> {
  const found: T[] = [], seen = new Set<string>();
  let count: number | null = null;
  for (let from = 0; from <= LIMIT; from += PAGE) {
    let request = db.from(table).select(select, {count:"exact"})
      .eq("company_id",companyId).order("id").range(from,from + PAGE - 1);
    if (onlyCheques) request = request.eq("kind","cheque");
    const response = await request;
    if (response.error) throw new Error("Verilen çeklerin yetkili kaynağı açılamadı.");
    if (!Array.isArray(response.data) || response.data.length > PAGE ||
        typeof response.count !== "number" || !Number.isSafeInteger(response.count)) {
      throw new Error("Eksik veya geçersiz çek verisi; mali toplam gösterilmiyor.");
    }
    if (count !== null && count !== response.count) throw new Error("Çek sayısı yükleme sırasında değişti.");
    count = response.count;
    if (count > LIMIT) throw new Error("Veri satır sınırı aşıldı; kısmi rapor yok.");
    for (const row of response.data as unknown as T[]) {
      if (!row || typeof row.id !== "string" || !row.id || seen.has(row.id) || row.company_id !== companyId)
        throw new Error("Çek veya proje kimliği yineleniyor veya şirkete ait değil.");
      found.push(row); seen.add(row.id);
    }
    if (response.data.length < PAGE) {
      if (found.length !== count) throw new Error("Çek/proje kayıtlarının tamamı yüklenemedi.");
      return found;
    }
  }
  throw new Error("Çek/proje kayıtları tam olarak yüklenemedi.");
}
const statusLabels: Record<ViewRow["status"],string> = {
  overdue:"Vadesi geçmiş",due_30:"0–30 gün",due_31_60:"31–60 gün",
  due_61_90:"61–90 gün",later:"90+ gün",recorded_closed:"Kayıtta kapanmış · banka teyidi yok",
};

export default function ChequePortfolioReadOnly({companyId}:{companyId:string}) {
  const [db] = useState(() => createClient());
  const [today] = useState(localDay);
  const [day,setDay] = useState(today);
  const [data,setData] = useState<{cheques:Cheque[];projects:Record<string,string>} | null>(null);
  const [error,setError] = useState("");
  const [refresh,setRefresh] = useState(0);
  const [filter,setFilter] = useState<"open" | "overdue" | "all">("open");
  useEffect(()=>{
    let active=true;
    async function load(){
      setData(null);setError("");
      try {
        const permission = await db.rpc("can_access_project_cost",{p_company_id:companyId,p_write:false});
        if (!active) return;
        if (permission.error || permission.data !== true) throw Error("Verilen proje çeklerini görme yetkiniz veya veri kaynağı yok.");
        const [cheques, projects] = await Promise.all([
          completeRows<Cheque>(db,"project_cost_payments",
            "id,company_id,project_id,reference,issue_date,due_date,cleared_date,currency,amount::text",companyId,true),
          completeRows<{id:string;company_id:string;name:string}>(db,"construction_projects",
            "id,company_id,name",companyId,false),
        ]);
        if (!active) return;
        const projectMap:Record<string,string> = Object.create(null);
        for (const project of projects) {
          if (typeof project.name !== "string" || !project.name.trim()) throw Error("Proje adı eksik.");
          projectMap[project.id]=project.name;
        }
        buildReport(companyId,cheques,projectMap,today);
        setData({cheques,projects:projectMap});
      } catch(cause) {if(active)setError(cause instanceof Error?cause.message:"Çek kayıtları doğrulanamadı.");}
    }
    void load();
    return ()=>{active=false};
  },[companyId,db,refresh,today]);
  let report:Report|null=null;
  let reportError="";
  if(data){
    try{report=buildReport(companyId,data.cheques,data.projects,day);}
    catch(cause){reportError=cause instanceof Error?cause.message:"Çek raporu geçersiz.";}
  }
  const visible=report?.rows.filter(r=>filter==="all"||filter==="overdue"&&r.status==="overdue"||
    filter==="open"&&r.status!=="recorded_closed")??[];
  return <section className="rounded-xl border bg-white p-6 space-y-5">
    <div><h2 className="text-xl font-bold">Çek ve Senet · Verilen Proje Çekleri</h2>
      <p className="mt-2 text-sm text-gray-600">Salt-okunur çek portföyü; alınan çek ve senetleri içermez. Bankaca ödeme teyidi olmadan otomatik kapanış yapılmaz.</p></div>
    <div className="flex flex-wrap gap-3 items-end">
      <label className="grid gap-1 text-sm">Rapor tarihi
        <input className="rounded-lg border p-2" type="date" max={today} value={day}
          onChange={e=>{if(e.target.value)setDay(e.target.value);}}/></label>
      <label className="grid gap-1 text-sm">Filtre
        <select className="rounded-lg border p-2" value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}>
          <option value="open">Açık çekler</option><option value="overdue">Vadesi geçen</option><option value="all">Tümü</option>
        </select></label>
      <button className="rounded-lg border px-3 py-2" onClick={()=>setRefresh(v=>v+1)}>Yenile</button>
    </div>
    {error||reportError?<p role="alert" className="text-red-700">{error||reportError}</p>:
      !report?<p>Şirket yetkisi ve çek kayıtları kontrol ediliyor…</p>:
      <>
        <p className="text-sm">{day} itibarıyla <strong>{report.rows.length}</strong> verilen çek kaydı.</p>
        <div className="grid gap-3 sm:grid-cols-3">{currencies.map(currency=>
          <div key={currency} className="rounded-lg border p-3">
            <p className="font-semibold">{currency}</p>
            <p className="text-sm">Açık: {format(report!.totals[currency].open,currency)}</p>
            <p className="text-sm">Geciken: {format(report!.totals[currency].overdue,currency)}</p>
            <p className="text-sm">Kayıtta kapanmış: {format(report!.totals[currency].closed,currency)}</p>
          </div>)}</div>
        {visible.length===0?<p>Bu filtrede çek kaydı bulunmuyor.</p>:
          <div className="overflow-x-auto"><table className="w-full min-w-[740px] text-sm text-left">
            <thead><tr className="border-b">{["Proje","Referans","Düzenleme","Vade","Tutar","Durum"].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead>
            <tbody>{visible.slice(0,200).map(r=><tr className="border-b" key={r.id}>
              <td className="p-2">{report!.projects[r.project_id]}</td>
              <td className="p-2">{r.reference}</td><td className="p-2">{r.issue_date}</td>
              <td className="p-2">{r.due_date}</td>
              <td className="p-2 whitespace-nowrap">{format(r.cents,r.currency)}</td>
              <td className="p-2">{statusLabels[r.status]}</td></tr>)}</tbody>
          </table>{visible.length>200&&<p className="text-xs">İlk 200 kayıt gösteriliyor; özetler tam kayıt sayısından hesaplanır.</p>}</div>}
      </>}
    <p className="text-xs text-gray-500">Kapanmış işareti muhasebe defterindeki durumdur; bağımsız banka teyidi anlamına gelmez. Veriler eksikse toplam hesaplanmaz.</p>
  </section>;
}
