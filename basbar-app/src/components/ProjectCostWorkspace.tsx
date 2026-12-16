"use client";

import {useEffect,useState,type FormEvent} from "react";
import {createClient} from "../lib/supabase/client";
import ProjectLedgerReadOnly from "./ProjectLedgerReadOnly";

type Currency="TRY"|"USD"|"EUR";
type Project={id:string;company_id:string;code:string;name:string;is_active:boolean};
type Document={id:string;company_id:string;project_id:string;reference:string;
 description:string;document_date:string;currency:Currency;amount:string};
const currencies=["TRY","USD","EUR"] as const;
const docKinds={invoice:"Alış faturası",approved_work:"Onaylı hakediş",cash_expense:"Belgeli nakit gider"} as const;
const payKinds={bank:"Banka ödemesi",cash:"Kasa ödemesi",cheque:"Verilen çek"} as const;
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
function validDay(v:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
 const date=new Date(v+"T00:00:00Z");
 return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===v;
}
function amount(value:unknown):string{
 if(typeof value!=="string")throw Error("Tutar metin biçiminde olmalıdır.");
 const s=value.trim().replace(",",".");
 if(!/^(0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(s))throw Error("Tutar: örneğin 125000.50 girin.");
 const [whole,part=""]=s.split(".");
 const cents=BigInt(whole)*BigInt(100)+BigInt(part.padEnd(2,"0"));
 if(cents<=BigInt(0))throw Error("Sıfır veya negatif tutar kabul edilmez.");
 return (cents/BigInt(100)).toString()+"."+(cents%BigInt(100)).toString().padStart(2,"0");
}
function read(form:HTMLFormElement,name:string){return String(new FormData(form).get(name)??"").trim();}
export default function ProjectCostWorkspace({companyId}:{companyId:string}){
 const [db]=useState(()=>createClient());
 const [revision,setRevision]=useState(0);
 const [projects,setProjects]=useState<Project[]|null>(null);
 const [documents,setDocuments]=useState<Document[]|null>(null);
 const [permission,setPermission]=useState(false);
 const [selected,setSelected]=useState("");
 const [currency,setCurrency]=useState<Currency>("TRY");
 const [kind,setKind]=useState<"bank"|"cash"|"cheque">("bank");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [day]=useState(today);
 const [documentId,setDocumentId]=useState("");

 useEffect(()=>{
  let active=true;
  async function load(){
   setProjects(null);setDocuments(null);setPermission(false);setError("");
   try{
    const perm=await db.rpc("can_access_project_cost",{p_company_id:companyId,p_write:true});
    if(!active)return;
    if(perm.error)throw Error("Proje kayıt yetkisi doğrulanamadı.");
    if(perm.data!==true){setPermission(false);setProjects([]);return;}
    const rows:Project[]=[],seen=new Set<string>();let count:number|null=null;
    for(let start=0;start<=20000;start+=500){
     const r=await db.from("construction_projects")
       .select("id,company_id,code,name,is_active",{count:"exact"})
       .eq("company_id",companyId).order("id").range(start,start+499);
     if(!active)return;
     if(r.error||!Array.isArray(r.data)||typeof r.count!=="number"||
       r.count<0||r.count>20000||r.data.length>500)throw Error("Proje listesi tamamlanamadı.");
     if(count!==null&&count!==r.count)throw Error("Proje listesi okuma sırasında değişti.");
     count=r.count;
     for(const p of r.data as Project[]){
      if(!p||p.company_id!==companyId||!p.id||seen.has(p.id)||
        !p.code?.trim()||!p.name?.trim()||typeof p.is_active!=="boolean")
        throw Error("Proje bilgileri geçersiz.");
      seen.add(p.id);rows.push(p);
     }
     if(r.data.length<500){
      if(rows.length!==count)throw Error("Proje kayıtları kısmi.");
      setPermission(true);setProjects(rows);
      return;
     }
    }
    throw Error("Proje sayısı sınır dışı.");
   }catch(e){if(active)setError(e instanceof Error?e.message:"Proje yetkisi ve kaynakları doğrulanamadı.");}
  }
  void load();return()=>{active=false};
 },[db,companyId,revision]);
 useEffect(()=>{
  let active=true;
  async function loadDocuments(){
   setDocuments(null);setDocumentId("");
   if(!selected){setDocuments([]);return;}
   try{
    const rows:Document[]=[],ids=new Set<string>();let count:number|null=null;
    for(let from=0;from<=20000;from+=500){
     const r=await db.from("project_cost_documents")
      .select("id,company_id,project_id,reference,description,document_date,currency,amount::text",{count:"exact"})
      .eq("company_id",companyId).eq("project_id",selected).eq("currency",currency)
      .order("id").range(from,from+499);
     if(!active)return;
     if(r.error||!Array.isArray(r.data)||typeof r.count!=="number"||
       r.count<0||r.count>20000||r.data.length>500)throw Error("Maliyet belgeleri tam yüklenemedi.");
     if(count!==null&&count!==r.count)throw Error("Maliyet belge sayısı değişti.");
     count=r.count;
     for(const d of r.data as unknown as Document[]){
      if(!d||!d.id||ids.has(d.id)||d.company_id!==companyId||
        d.project_id!==selected||d.currency!==currency||!d.reference?.trim()||
        !validDay(d.document_date)||typeof d.amount!=="string")
        throw Error("Maliyet belgelerinin kapsamı bozuk.");
      amount(d.amount);ids.add(d.id);rows.push(d);
     }
     if(r.data.length<500){
      if(rows.length!==count)throw Error("Maliyet listesi kısmi.");
      setDocuments(rows);return;
     }
    }
    throw Error("Maliyet belgesi satır sınırı aşıldı.");
   }catch(e){if(active)setError(e instanceof Error?e.message:"Maliyet bağlantıları doğrulanamadı.");}
  }
  if(permission){void loadDocuments();}
  return()=>{active=false};
 },[db,companyId,selected,currency,permission,revision]);

 async function createProject(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!permission||busy)return;
  const form=e.currentTarget,code=read(form,"code").toUpperCase(),name=read(form,"name");
  if(!/^[A-Z0-9_-]{2,64}$/.test(code)||name.length<2||name.length>200){
   setError("Proje kodu veya adı geçersiz.");return;
  }
  setBusy(true);setError("");setNotice("");
  try{
   const r=await db.rpc("create_construction_project",{
    p_company_id:companyId,p_code:code,p_name:name,
   });
   if(r.error||typeof r.data!=="string")throw Error(r.error?.code==="42501"?
     "Proje oluşturma yetkiniz yok.":"Proje kaydedilemedi; kodu ve adı kontrol edin.");
   setNotice("Proje kaydedildi.");form.reset();setRevision(v=>v+1);
  }catch(e){setError(e instanceof Error?e.message:"Proje kaydı doğrulanamadı.");}
  finally{setBusy(false);}
 }
 async function postDoc(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!permission||busy||!selected)return;
  const form=e.currentTarget,kind=read(form,"kind"),date=read(form,"date"),
    ref=read(form,"reference"),description=read(form,"description");
  try{
   const sum=amount(read(form,"amount"));
   if(!Object.prototype.hasOwnProperty.call(docKinds,kind)||
     !validDay(date)||date>day||ref.length<1||ref.length>100||
     description.length<1||description.length>500)
     throw Error("Maliyet belgesinin tarihi, türü veya referansı geçersiz.");
   setBusy(true);setError("");setNotice("");
   const r=await db.rpc("post_project_cost_document",{
    p_company_id:companyId,p_project_id:selected,p_kind:kind,p_date:date,
    p_currency:currency,p_amount:sum,p_reference:ref,p_description:description,
   });
   if(r.error||typeof r.data!=="string")throw Error(r.error?.code==="42501"?
     "Maliyet belgesi yazma yetkiniz yok.":
     "Maliyet belgesi kaydedilemedi; referansın mükerrer olmadığını doğrulayın.");
   setNotice("Maliyet belgesi kalıcı kayda alındı.");form.reset();setRevision(v=>v+1);
  }catch(e){setError(e instanceof Error?e.message:"Maliyet doğrulanamadı.");}
  finally{setBusy(false);}
 }
 async function postPayment(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!permission||busy||!selected||documents===null)return;
  const form=e.currentTarget,date=read(form,"date"),due=read(form,"due"),
   reference=read(form,"reference"),docId=read(form,"document")||null;
  try{
   const value=amount(read(form,"amount"));
   if(!validDay(date)||date>day||reference.length<1||reference.length>120||
     docId!==null&&!documents.some(d=>d.id===docId)||
     (kind==="cheque"&&(!validDay(due)||due<date))||
     (kind!=="cheque"&&due))
     throw Error("Ödeme/çek vadesi, tarih veya belge bağlantısı geçersiz.");
   setBusy(true);setError("");setNotice("");
   const r=await db.rpc("post_project_cost_payment",{
    p_company_id:companyId,p_project_id:selected,p_document_id:docId,
    p_kind:kind,p_date:date,p_due_date:kind==="cheque"?due:null,
    p_currency:currency,p_amount:value,p_reference:reference,
   });
   if(r.error||typeof r.data!=="string")throw Error(r.error?.code==="42501"?
     "Ödeme/çek yazma yetkiniz yok.":
     "Kayıt başarısız: ödeme belge tutarını aşabilir veya referans yinelenmiş olabilir.");
   setNotice(kind==="cheque"?"Verilen çek kaydedildi; banka teyidi olmadan kapanmış sayılmaz.":"Ödeme kaydı oluşturuldu.");
   form.reset();setRevision(v=>v+1);
  }catch(e){setError(e instanceof Error?e.message:"Ödeme/çek doğrulanamadı.");}
  finally{setBusy(false);}
 }
 return <div className="space-y-6">
  <ProjectLedgerReadOnly key={companyId+":"+revision} companyId={companyId}/>
  {error&&<p role="alert" className="rounded-xl border bg-white p-3 text-red-700">{error}</p>}
  {notice&&<p role="status" className="rounded-xl border bg-white p-3 text-green-800">{notice}</p>}
  {permission&&projects&&<section className="rounded-xl border bg-white p-6 space-y-5">
   <div><h2 className="text-xl font-bold">Yetkili Proje Kayıt İşlemleri</h2>
    <p className="mt-2 text-sm text-gray-600">
     İşlemler doğrudan şirketin kalıcı proje defterine yazılır ve denetlenir.
     Yalnızca doğrulanmış belge ve ödeme bilgilerini kaydedin.
     Çek için banka ödendi teyidi bu ekranda verilemez.
    </p></div>
   <form className="flex flex-wrap items-end gap-3 rounded-lg border p-4" onSubmit={e=>{void createProject(e);}}>
    <label className="grid gap-1 text-sm">Yeni proje kodu
     <input name="code" required maxLength={64} className="rounded-lg border p-2" placeholder="NUANS"/></label>
    <label className="grid gap-1 text-sm">Proje adı
     <input name="name" required maxLength={200} className="rounded-lg border p-2"/></label>
    <button disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50">Proje kartı oluştur</button>
   </form>
   <div className="flex flex-wrap gap-3">
    <label className="grid gap-1 text-sm">Kayıt yapılacak proje
     <select className="rounded-lg border p-2" value={selected}
      onChange={e=>{setSelected(e.target.value);setDocuments(null);setDocumentId("");}}>
      <option value="">Proje seçin</option>{projects.filter(p=>p.is_active).map(p=>
       <option value={p.id} key={p.id}>{p.code} · {p.name}</option>)}
     </select></label>
    <label className="grid gap-1 text-sm">Para birimi
     <select className="rounded-lg border p-2" value={currency}
      onChange={e=>{setCurrency(e.target.value as Currency);setDocuments(null);setDocumentId("");}}>
      {currencies.map(c=><option key={c}>{c}</option>)}
     </select></label>
   </div>
   {selected&&<div className="grid gap-4 xl:grid-cols-2">
    <form className="rounded-lg border p-4 space-y-3" onSubmit={e=>{void postDoc(e);}}>
     <h3 className="font-semibold">Kalıcı maliyet belgesi</h3>
     <label className="grid gap-1 text-sm">Belge türü
      <select name="kind" className="rounded-lg border p-2">
       {Object.entries(docKinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}
      </select></label>
     <label className="grid gap-1 text-sm">Belge tarihi
      <input name="date" type="date" required max={day} defaultValue={day} className="rounded-lg border p-2"/></label>
     <label className="grid gap-1 text-sm">Referans
      <input name="reference" required maxLength={100} className="rounded-lg border p-2"/></label>
     <label className="grid gap-1 text-sm">Tutar ({currency}, kuruş hassasiyeti)
      <input name="amount" required inputMode="decimal" placeholder="250000.00" className="rounded-lg border p-2"/></label>
     <label className="grid gap-1 text-sm">Açıklama
      <textarea name="description" required maxLength={500} className="rounded-lg border p-2"/></label>
     <button disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50">
      Belgeyi kalıcı kaydet</button>
    </form>
    <form className="rounded-lg border p-4 space-y-3" onSubmit={e=>{void postPayment(e);}}>
     <h3 className="font-semibold">Kalıcı ödeme / verilen çek</h3>
     <label className="grid gap-1 text-sm">Ödeme türü
      <select name="kind" className="rounded-lg border p-2" value={kind}
       onChange={e=>setKind(e.target.value as typeof kind)}>
       {Object.entries(payKinds).map(([k,v])=><option value={k} key={k}>{v}</option>)}
      </select></label>
     <label className="grid gap-1 text-sm">Bağlı maliyet
      <select name="document" className="rounded-lg border p-2" value={documentId}
       disabled={documents===null} onChange={e=>setDocumentId(e.target.value)}>
       <option value="">Belgeye bağlı olmayan avans</option>
       {documents?.map(d=><option value={d.id} key={d.id}>{d.reference} · {d.description}</option>)}
      </select></label>
     <label className="grid gap-1 text-sm">Ödeme/çek düzenleme tarihi
      <input type="date" name="date" required max={day} defaultValue={day} className="rounded-lg border p-2"/></label>
     {kind==="cheque"&&<label className="grid gap-1 text-sm">Çek vadesi
      <input type="date" name="due" required className="rounded-lg border p-2"/></label>}
     <label className="grid gap-1 text-sm">Referans
      <input name="reference" required maxLength={120} className="rounded-lg border p-2"/></label>
     <label className="grid gap-1 text-sm">Tutar ({currency})
      <input name="amount" required inputMode="decimal" placeholder="100000.00" className="rounded-lg border p-2"/></label>
     <button disabled={busy||documents===null} className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50">
      {kind==="cheque"?"Verilen çeki kalıcı kaydet":"Ödemeyi kalıcı kaydet"}</button>
    </form>
   </div>}
  </section>}
  <p className="text-xs text-gray-500">Her kayıt sunucudaki şirket/proje/rol doğrulamasına tabidir. Bu ekranda gerçek veri yazımı yalnızca yetkili kullanıcının açık kaydetme işlemiyle yapılır; otomatik ödeme onayı yoktur.</p>
 </div>;
}
