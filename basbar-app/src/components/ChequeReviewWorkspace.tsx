"use client";
import {useEffect,useState} from "react";
import {createClient} from "../lib/supabase/client";
import ChequeReviewQueue from "./ChequeReviewQueue";

type Currency="TRY"|"USD"|"EUR";
type Project={id:string;company_id:string;code:string;name:string;is_active:boolean};
type Payment={
 id:string;company_id:string;project_id:string;
 reference:string;kind:"bank"|"cash"|"cheque";issue_date:string;
 cleared_date:string|null;currency:Currency;amount:string;
};
const MAX=20000,PAGE=500;
async function complete<T extends {id:string;company_id:string}>(
 db:ReturnType<typeof createClient>,table:"construction_projects"|"project_cost_payments",
 companyId:string,fields:string,projectId?:string,currency?:Currency
):Promise<T[]>{
 const rows:T[]=[],seen=new Set<string>();let count:number|null=null;
 for(let offset=0;offset<=MAX;offset+=PAGE){
  let request=db.from(table).select(fields,{count:"exact"}).eq("company_id",companyId);
  if(projectId) request=request.eq("project_id",projectId);
  if(currency)request=request.eq("currency",currency);
  const response=await request.order("id").range(offset,offset+PAGE-1);
  if(response.error||!Array.isArray(response.data)||response.data.length>PAGE||
   typeof response.count!=="number"||!Number.isSafeInteger(response.count)||
   response.count<0||response.count>MAX)
   throw Error("Proje çekleri için tüm kaynak satırları doğrulanamadı.");
  if(count!==null&&count!==response.count)throw Error("Proje çek kayıt sayısı yükleme sırasında değişti.");
  count=response.count;
  for(const v of response.data as unknown as T[]){
   if(!v||!v.id||seen.has(v.id)||v.company_id!==companyId||
     (projectId&&"project_id" in v&&v.project_id!==projectId)||
     (currency&&"currency" in v&&v.currency!==currency))
    throw Error("Yetki dışı, başka projeye ait veya mükerrer kayıt.");
   seen.add(v.id);rows.push(v);
  }
  if(response.data.length<PAGE){
   if(rows.length!==count)throw Error("Çek veri sayfaları eksik.");
   return rows;
  }
 }
 throw Error("Kayıt sınırı aşıldı; kısmi çek listesi gösterilmez.");
}
function validIso(v:unknown):v is string{
 if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
 const d=new Date(v+"T00:00:00Z");return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===v;
}
function validAmount(v:unknown){
 return typeof v==="string"&&/^(0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(v)&&Number(v)>0;
}
export default function ChequeReviewWorkspace({companyId}:{companyId:string}){
 const [db]=useState(()=>createClient());
 const [projects,setProjects]=useState<Project[]|null>(null);
 const [projectId,setProjectId]=useState("");
 const [currency,setCurrency]=useState<Currency>("TRY");
 const [payments,setPayments]=useState<Payment[]|null>(null);
 const [error,setError]=useState("");
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  let active=true;
  async function load(){
   setProjects(null);setPayments(null);setError("");
   try{
    const [project,bank]=await Promise.all([
     db.rpc("can_access_project_cost",{p_company_id:companyId,p_write:false}),
     db.rpc("can_access_bank_statement",{p_company_id:companyId,p_write:false}),
    ]);
    if(!active)return;
    if(project.error||bank.error||project.data!==true||bank.data!==true){
     setError("Çek/banka inceleme kayıtlarını görebilmek için aynı şirkette hem proje hem banka okuma yetkisi gerekir.");
     return;
    }
    const rows=await complete<Project>(db,"construction_projects",companyId,"id,company_id,code,name,is_active");
    for(const row of rows)if(!row.code?.trim()||!row.name?.trim()||typeof row.is_active!=="boolean")
     throw Error("Proje kartları doğrulanamadı.");
    if(active)setProjects(rows);
   }catch(e){if(active)setError(e instanceof Error?e.message:"Proje listesine erişilemiyor.");}
  }
  void load();return()=>{active=false};
 },[db,companyId,revision]);
 useEffect(()=>{
  let active=true;
  async function load(){
   setPayments(null);
   if(!projectId){setPayments([]);return;}
   try{
    const rows=await complete<Payment>(db,"project_cost_payments",companyId,
     "id,company_id,project_id,reference,kind,issue_date,cleared_date,currency,amount::text",projectId,currency);
    if(!active)return;
    for(const row of rows){
     if(!["cheque","cash","bank"].includes(row.kind)||!row.reference?.trim()||
      !validIso(row.issue_date)||row.cleared_date!==null&&!validIso(row.cleared_date)||
      row.currency!==currency||!validAmount(row.amount))throw Error("Çek ödeme kaynak satırları geçersiz.");
    }
    setPayments(rows);
   }catch(e){if(active)setError(e instanceof Error?e.message:"Çek ödeme listesi doğrulanamadı.");}
  }
  if(projects)void load();
  return()=>{active=false};
 },[db,companyId,projectId,currency,projects]);
 return <section className="space-y-4 rounded-xl border bg-white p-6">
  <div><h2 className="text-lg font-bold">Çek ve Banka · İki Kişilik İnceleme</h2>
   <p className="mt-1 text-sm text-gray-600">
    Banka arşivi doğrulanmamış kaynaktır. Eşleştirme önerisi ve ikinci inceleme
    çek kapatmaz, tahsilat veya muhasebe fişi oluşturmaz.
   </p></div>
  <div className="flex flex-wrap gap-3 items-end">
   <label className="grid gap-1 text-sm">Proje
    <select value={projectId} className="rounded-lg border p-2"
     onChange={e=>{setProjectId(e.target.value);setPayments(null);setError("");}}>
     <option value="">Proje seçin</option>{projects?.map(p=><option key={p.id} value={p.id}>
      {p.code} · {p.name}</option>)}
    </select></label>
   <label className="grid gap-1 text-sm">Para birimi
    <select value={currency} className="rounded-lg border p-2"
     onChange={e=>{setCurrency(e.target.value as Currency);setPayments(null);}}>
     {(["TRY","USD","EUR"] as const).map(c=><option key={c} value={c}>{c}</option>)}
    </select></label>
   <button className="rounded-lg border px-3 py-2" onClick={()=>setRevision(v=>v+1)}>Yenile</button>
  </div>
  {error&&<p role="alert" className="text-red-700">{error}</p>}
  {!projects&&!error&&<p>Şirket yetki ve proje listesi yükleniyor…</p>}
  {projects&&!projectId&&<p className="text-sm">Çek/banka incelemesi için proje seçin.</p>}
  {projects&&projectId&&payments===null&&!error&&<p>Çek ve ödeme kayıtları doğrulanıyor…</p>}
  {projects&&projectId&&payments!==null&&!error&&
   <ChequeReviewQueue key={companyId+":"+projectId+":"+currency+":"+revision}
    companyId={companyId} projectId={projectId} currency={currency} payments={payments}/>}
  <p className="text-xs text-gray-500">
   Çeki ve banka satırını iki yetkili incelese bile kaynak bankaca doğrulanmış sayılmaz.
   Gerçek banka teyidi ve bağımsız mutabakat olmadan çek kapatma kapalıdır.
  </p>
 </section>;
}