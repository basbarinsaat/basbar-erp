"use client";
import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";

type Currency = "TRY" | "USD" | "EUR";
type Project = { id:string; company_id:string; code:string; name:string; is_active:boolean };
type Doc = { id:string; company_id:string; project_id:string; kind:"invoice"|"approved_work"|"cash_expense";
  document_date:string; reference:string; description:string; currency:Currency; amount:string };
type Payment = { id:string; company_id:string; project_id:string; document_id:string|null;
  kind:"bank"|"cash"|"cheque"; issue_date:string; due_date:string|null; cleared_date:string|null;
  reference:string; currency:Currency; amount:string };
const PAGE=500,MAX=20000;
const currencies=["TRY","USD","EUR"] as const;
const todayIstanbul=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
const validDay=(s:unknown):s is string=>{
  if(typeof s!=="string"|| !/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
  const d=new Date(s+"T00:00:00Z");
  return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===s;
};
function cents(value:unknown):bigint{
  if(typeof value!=="string"|| !/^(0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(value))throw Error("Maliyet tutarı doğrulanamadı.");
  const [integer,fraction=""]=value.split(".");
  const result=BigInt(integer)*BigInt(100)+BigInt(fraction.padEnd(2,"0"));
  if(result<=BigInt(0))throw Error("Sıfır veya negatif proje tutarı kabul edilemez.");
  return result;
}
function fmt(value:bigint,c:Currency){
  return (value/BigInt(100)).toString().replace(/\B(?=(\d{3})+(?!\d))/g,".")+
    ","+(value%BigInt(100)).toString().padStart(2,"0")+" "+(c==="TRY"?"₺":c);
}
async function fetchAll<T extends {id:string;company_id:string}>(
 db:ReturnType<typeof createClient>,table:"construction_projects"|"project_cost_documents"|"project_cost_payments",
 select:string,company:string,project?:string,currency?:Currency
):Promise<T[]>{
 const rows:T[]=[],seen=new Set<string>();let total:number|null=null;
 for(let offset=0;offset<=MAX;offset+=PAGE){
   let req=db.from(table).select(select,{count:"exact"}).eq("company_id",company);
   if(project)req=req.eq("project_id",project);
   if(currency)req=req.eq("currency",currency);
   const response=await req.order("id").range(offset,offset+PAGE-1);
   if(response.error)throw Error("Proje finans verileri güvenli biçimde alınamadı.");
   if(!Array.isArray(response.data)||response.data.length>PAGE||
      typeof response.count!=="number"||!Number.isSafeInteger(response.count)||response.count<0)
      throw Error("Proje finans sayfa toplamı doğrulanamadı.");
   if(total!==null&&total!==response.count)throw Error("Proje kaynak kayıt sayısı yükleme sırasında değişti.");
   total=response.count;
   if(total>MAX)throw Error("Proje raporu güvenli satır sınırını aşıyor.");
   for(const item of response.data as unknown as T[]){
     if(!item||typeof item.id!=="string"||!item.id||seen.has(item.id)||
       item.company_id!==company)throw Error("Mükerrer veya yabancı şirkete ait proje satırı.");
     if(project&&("project_id" in item)&&item.project_id!==project)throw Error("Başka projeye ait kayıt.");
     if(currency&&("currency" in item)&&item.currency!==currency)throw Error("Başka para birimine ait kayıt.");
     seen.add(item.id);rows.push(item);
   }
   if(response.data.length<PAGE){
     if(rows.length!==total)throw Error("Proje kayıtları eksik; toplam hesaplanamaz.");
     return rows;
   }
 }
 throw Error("Proje kayıtları tamamen yüklenemedi.");
}
type Summary={documents:number;payments:number;committed:bigint;cashOut:bigint;pendingCheque:bigint;unlinkedPayments:number;warnings:string[]};
function summarize(documents:Doc[],payments:Payment[],company:string,project:string,currency:Currency,asOf:string):Summary{
 if(!validDay(asOf))throw Error("Geçersiz rapor tarihi.");
 const refs=new Set<string>(),paymentRefs=new Set<string>(),docIds=new Set<string>();
 let committed=BigInt(0),cashOut=BigInt(0),pendingCheque=BigInt(0),docCount=0,paymentCount=0,unlinkedPayments=0;
 const warnings:string[]=[];
 for(const d of documents){
   if(d.company_id!==company||d.project_id!==project||d.currency!==currency||
     !["invoice","approved_work","cash_expense"].includes(d.kind)||
     !validDay(d.document_date)||typeof d.reference!=="string"||!d.reference.trim()||
     refs.has(d.reference.trim())||docIds.has(d.id)||!d.description?.trim())
     throw Error("Maliyet belgesi referansı, türü veya kapsamı tutarsız.");
   refs.add(d.reference.trim());docIds.add(d.id);
   const value=cents(d.amount);
   if(d.document_date<=asOf){committed+=value;docCount++;}
 }
 for(const p of payments){
   if(p.company_id!==company||p.project_id!==project||p.currency!==currency||
     !["bank","cash","cheque"].includes(p.kind)||!validDay(p.issue_date)||
     typeof p.reference!=="string"||!p.reference.trim()||paymentRefs.has(p.reference.trim())||
     (p.document_id!==null&&!docIds.has(p.document_id))||
     (p.kind==="cheque"&&(!validDay(p.due_date)||p.due_date<p.issue_date))||
     (p.cleared_date!==null&&(!validDay(p.cleared_date)||p.cleared_date<p.issue_date)))
     throw Error("Ödeme/çek referansı, belge bağlantısı veya tarihi geçersiz.");
   paymentRefs.add(p.reference.trim());
   const value=cents(p.amount);
   if(p.issue_date>asOf)continue;
   paymentCount++;
   if(p.document_id===null)unlinkedPayments++;
   if(p.kind==="cheque"&&(p.cleared_date===null||p.cleared_date>asOf)){
     pendingCheque+=value;
   }else{
     cashOut+=value;
   }
 }
 if(unlinkedPayments)warnings.push("Belgeye bağlı olmayan avans/ödemeler mevcut.");
 return {documents:docCount,payments:paymentCount,committed,cashOut,pendingCheque,unlinkedPayments,warnings};
}
export default function ProjectLedgerReadOnly({companyId}:{companyId:string}){
 const [db]=useState(()=>createClient());
 const [projects,setProjects]=useState<Project[]|null>(null);
 const [projectId,setProjectId]=useState("");
 const [currency,setCurrency]=useState<Currency>("TRY");
 const [today]=useState(todayIstanbul);
 const [asOf,setAsOf]=useState(today);
 const [docs,setDocs]=useState<Doc[]|null>(null);
 const [payments,setPayments]=useState<Payment[]|null>(null);
 const [error,setError]=useState("");
 const [reload,setReload]=useState(0);
 useEffect(()=>{
   let alive=true;
   async function load(){
     setProjects(null);setProjectId("");setDocs(null);setPayments(null);setError("");
     try{
       const access=await db.rpc("can_access_project_cost",{p_company_id:companyId,p_write:false});
       if(access.error||access.data!==true)throw Error("Proje finans raporlarını görüntüleme yetkiniz bulunmuyor.");
       const list=await fetchAll<Project>(db,"construction_projects","id,company_id,code,name,is_active",companyId);
       for(const p of list)if(typeof p.code!=="string"||!p.code.trim()||
         typeof p.name!=="string"||!p.name.trim()||typeof p.is_active!=="boolean")
         throw Error("Proje kartları doğrulanamadı.");
       if(alive)setProjects(list);
     }catch(e){if(alive)setError(e instanceof Error?e.message:"Proje listesi yüklenemedi.");}
   }
   void load();return()=>{alive=false};
 },[db,companyId,reload]);
 useEffect(()=>{
   let alive=true;
   if(!projectId)return;
   async function load(){
     setDocs(null);setPayments(null);setError("");
     try{
       const [d,p]=await Promise.all([
         fetchAll<Doc>(db,"project_cost_documents",
           "id,company_id,project_id,kind,document_date,reference,description,currency,amount::text",companyId,projectId,currency),
         fetchAll<Payment>(db,"project_cost_payments",
           "id,company_id,project_id,document_id,kind,issue_date,due_date,cleared_date,reference,currency,amount::text",companyId,projectId,currency),
       ]);
       summarize(d,p,companyId,projectId,currency,today);
       if(alive){setDocs(d);setPayments(p);}
     }catch(e){if(alive)setError(e instanceof Error?e.message:"Proje defteri doğrulanamadı.");}
   }
   void load();return()=>{alive=false};
 },[db,companyId,projectId,currency,today,reload]);
 let summary:Summary|null=null,reportError="";
 if(docs&&payments&&projectId)try{summary=summarize(docs,payments,companyId,projectId,currency,asOf);}
 catch(e){reportError=e instanceof Error?e.message:"Rapor kapsamı geçersiz.";}
 return <section className="rounded-xl border bg-white p-6 space-y-5">
   <div><h2 className="text-xl font-bold">Proje ve İnşaat · Maliyet Kontrolü</h2>
     <p className="mt-1 text-sm text-gray-600">Kesinleşmiş belge maliyetleri, fiilî nakit çıkışı ve henüz ödenmemiş çekler ayrı izlenir.</p></div>
   <div className="flex flex-wrap items-end gap-3">
     <label className="grid gap-1 text-sm">Proje
       <select className="rounded-lg border p-2" value={projectId}
         onChange={e=>{setProjectId(e.target.value);setDocs(null);setPayments(null);}}>
         <option value="">Proje seçin</option>{projects?.map(p=>
           <option value={p.id} key={p.id}>{p.code} · {p.name}{p.is_active?"":" (Pasif)"}</option>)}
       </select></label>
     <label className="grid gap-1 text-sm">Para birimi
       <select className="rounded-lg border p-2" value={currency} onChange={e=>setCurrency(e.target.value as Currency)}>
         {currencies.map(c=><option key={c}>{c}</option>)}
       </select></label>
     <label className="grid gap-1 text-sm">Rapor tarihi
       <input type="date" value={asOf} max={today} className="rounded-lg border p-2"
         onChange={e=>{if(e.target.value)setAsOf(e.target.value);}}/></label>
     <button type="button" onClick={()=>setReload(n=>n+1)}
       className="rounded-lg border px-3 py-2">Yenile</button>
   </div>
   {error||reportError?<p role="alert" className="text-red-700">{error||reportError}</p>:
     !projects?<p>Yetkili projeler yükleniyor…</p>:
     projects.length===0?<p>Bu şirkette kayıtlı proje bulunamadı.</p>:
     !projectId?<p>Proje seçerek maliyet ve ödeme dökümünü görüntüleyin.</p>:
     !summary?<p>Proje maliyetleri ve ödeme kayıtları doğrulanıyor…</p>:
     <>
       <div className="grid gap-3 sm:grid-cols-3">
         {[
           ["Belgelenmiş maliyet",summary.committed],
           ["Fiilî nakit çıkışı",summary.cashOut],
           ["Ödenmemiş çek yükümlülüğü",summary.pendingCheque],
         ].map(([label,val])=>
           <div className="rounded-lg border p-4" key={String(label)}>
             <p className="text-sm text-gray-600">{String(label)}</p>
             <p className="text-lg font-bold">{fmt(val as bigint,currency)}</p>
           </div>)}
       </div>
       <p className="text-sm">{summary.documents} maliyet belgesi · {summary.payments} ödeme/çek kaydı · {summary.unlinkedPayments} belgeye bağlanmamış ödeme.</p>
       {summary.warnings.map(w=><p key={w} className="text-sm text-amber-800">{w}</p>)}
       <h3 className="font-semibold">Maliyet belgeleri</h3>
       <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-sm text-left">
         <thead><tr className="border-b">{["Tarih","Belge","Tür","Açıklama","Tutar"].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead>
         <tbody>{docs!.filter(d=>d.document_date<=asOf).slice(0,100).map(d=>
           <tr className="border-b" key={d.id}><td className="p-2">{d.document_date}</td>
             <td className="p-2">{d.reference}</td><td className="p-2">{d.kind}</td>
             <td className="p-2">{d.description}</td><td className="p-2">{fmt(cents(d.amount),currency)}</td></tr>)}</tbody>
       </table></div>
       <h3 className="font-semibold">Ödeme ve çek kayıtları</h3>
       <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-sm text-left">
         <thead><tr className="border-b">{["Tarih","Referans","Tür","Vade","Tutar"].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead>
         <tbody>{payments!.filter(p=>p.issue_date<=asOf).slice(0,100).map(p=>
           <tr className="border-b" key={p.id}><td className="p-2">{p.issue_date}</td>
             <td className="p-2">{p.reference}</td><td className="p-2">{p.kind}</td>
             <td className="p-2">{p.due_date??"—"}</td>
             <td className="p-2">{fmt(cents(p.amount),currency)}</td></tr>)}</tbody>
       </table></div>
       {(summary.documents>100||summary.payments>100)&&<p className="text-xs">Tablolarda ilk 100 kayıt gösterilir; toplamlar bütün kayıtlar üzerinden hesaplanır.</p>}
     </>}
   <p className="text-xs text-gray-500">Belge maliyeti ve nakit çıkışı ayrı göstergelerdir; toplanmaz. Verilen ama kapanmamış çekler fiilî nakit çıkışı sayılmaz. Kayıttaki çek kapanışı bankaca bağımsız teyit değildir. Salt-okunur ekran.</p>
 </section>;
}
