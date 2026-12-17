"use client";
import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";

type Currency = "TRY" | "USD" | "EUR";
type Project = { id:string; company_id:string; code:string; name:string; is_active:boolean };
import {analyze,buckets,type Book} from "../lib/project-analysis";
import {summarize, paymentState, cents, type Doc, type Payment} from "../lib/project-snapshot";
const PAGE=500,MAX=20000;
const currencies=["TRY","USD","EUR"] as const;
const todayIstanbul=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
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
export default function ProjectLedgerReadOnly({companyId}:{companyId:string}){
 const [db]=useState(()=>createClient());
 const [projects,setProjects]=useState<Project[]|null>(null);
 const [projectId,setProjectId]=useState("");
 const [currency,setCurrency]=useState<Currency>("TRY");
 const [today]=useState(todayIstanbul);
 const [asOf,setAsOf]=useState(today);
 const [book,setBook]=useState<Book|null>(null);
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
     setDocs(null);setPayments(null);setBook(null);setError("");
     try{
       const [d,p,finance]=await Promise.all([
         fetchAll<Doc>(db,"project_cost_documents",
           "id,company_id,project_id,kind,document_date,reference,description,currency,amount::text",companyId,projectId,currency),
         fetchAll<Payment>(db,"project_cost_payments",
           "id,company_id,project_id,document_id,kind,issue_date,due_date,cleared_date,reference,currency,amount::text",companyId,projectId,currency),
        db.rpc("money_desk",{c:companyId,op:"read",b:{}}),
       ]);
       if(finance.error&&finance.error.code!=="42501")throw Error("Birleşik proje raporu alınamadı.");
       summarize(d,p,companyId,projectId,currency,today);
       if(alive){setBook(finance.data);setDocs(d);setPayments(p);}
     }catch(e){if(alive)setError(e instanceof Error?e.message:"Proje defteri doğrulanamadı.");}
   }
   void load();return()=>{alive=false};
 },[db,companyId,projectId,currency,today,reload]);
 let totals:number[]=[];
 let summary:ReturnType<typeof summarize>|null=null,reportError="";
 if(docs&&payments&&projectId)try{summary=summarize(docs,payments,companyId,projectId,currency,asOf);if(book)totals=analyze(book,projectId,"",asOf,currency).totals;}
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
       {book?<div className="grid gap-3 sm:grid-cols-3">
         {[18,19,14,6,10,16,23,20,25,24].map(i=>
           <div className="rounded-lg border p-4" key={i}>
             <p className="text-sm text-gray-600">{buckets[i]}</p>
             <p className="text-lg font-bold">{(totals[i]/100).toLocaleString("tr-TR",{minimumFractionDigits:2})} {currency}</p>
           </div>)}
       </div>:<p>Birleşik proje toplamları için finans raporu yetkisi gerekir.</p>}
       <h3>Arşiv dökümü · Eski proje belgeleri ve ödemeleri</h3><p>Yukarıdaki toplamlar Proje Takibi ile aynı hesaplamayı kullanır. Aşağıdaki listeler arşiv kayıtlarını gösterir.</p>
       <p className="text-sm">{summary.documents} maliyet belgesi · {summary.payments} ödeme/çek kaydı · {summary.unlinkedPayments} belgeye bağlanmamış ödeme.</p>
       {summary.warnings.map(w=><p key={w} className="text-sm text-amber-800">{w}</p>)}
       <h3 className="font-semibold">Maliyet belgeleri</h3>
       <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-sm text-left">
         <thead><tr className="border-b">{["Tarih","Belge","Tür","Açıklama","Tutar"].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead>
         <tbody>{docs!.filter(d=>d.document_date<=asOf).slice(0,100).map(d=>
           <tr className="border-b" key={d.id}><td className="p-2">{d.document_date}</td>
             <td className="p-2">{d.reference}</td><td className="p-2">{{invoice:"Alış faturası",approved_work:"Hakediş",cash_expense:"Nakit gider"}[d.kind]}</td>
             <td className="p-2">{d.description}</td><td className="p-2">{fmt(cents(d.amount),currency)}</td></tr>)}</tbody>
       </table></div>
       <h3 className="font-semibold">Ödeme ve çek kayıtları</h3>
       <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-sm text-left">
         <thead><tr className="border-b">{["Tarih","Referans","Tür","Bağlı belge","Durum","Vade","Tutar"].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead>
         <tbody>{payments!.filter(p=>p.issue_date<=asOf).slice(0,100).map(p=>
           <tr className="border-b" key={p.id}><td className="p-2">{p.issue_date}</td>
             <td className="p-2">{p.reference}</td><td className="p-2">{{bank:"Banka",cash:"Kasa",cheque:"Verilen çek"}[p.kind]}</td>
             <td className="p-2">{docs!.find(d=>d.id===p.document_id && d.document_date<=asOf)?.reference??"—"}</td>
             <td className="p-2">{paymentState(p,asOf)}</td>
             <td className="p-2">{p.due_date??"—"}</td>
             <td className="p-2">{fmt(cents(p.amount),currency)}</td></tr>)}</tbody>
       </table></div>
       {(summary.documents>100||summary.payments>100)&&<p className="text-xs">Tablolarda ilk 100 kayıt gösterilir; toplamlar bütün kayıtlar üzerinden hesaplanır.</p>}
     </>}
   <p className="text-xs text-gray-500">Belge maliyeti ve nakit çıkışı ayrı göstergelerdir; toplanmaz. Verilen ama kapanmamış çekler fiilî nakit çıkışı sayılmaz. Kayıttaki çek kapanışı bankaca bağımsız teyit değildir. Salt-okunur ekran.</p>
 </section>;
}

