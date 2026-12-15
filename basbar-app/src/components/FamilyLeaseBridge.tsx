"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
import { cents, formatMoney, sqlAmount, type FamilyCurrency } from "../lib/family-finance";

type CompanyProperty={id:string;company_id:string;name:string;property_code:string};
type Tenant={id:string;company_id:string;name:string;tenant_code:string};
type Lease={id:string;company_id:string;property_id:string;tenant_id:string;
 contract_code:string;monthly_rent:string;currency:FamilyCurrency;
 start_date:string;status:string;payment_day:number|null};
const input="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
export default function FamilyLeaseBridge({
 householdId,assetId,linkedPropertyId,currency,onLinked,canWrite,
}:{
 householdId:string;assetId:string;linkedPropertyId:string|null;
 currency:FamilyCurrency;onLinked:()=>void;canWrite:boolean;
}){
 const [db]=useState(createClient);
 const [properties,setProperties]=useState<CompanyProperty[]>([]);
 const [tenants,setTenants]=useState<Tenant[]>([]);
 const [leases,setLeases]=useState<Lease[]>([]);
 const [mapping,setMapping]=useState("");
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [confirmed,setConfirmed]=useState(false);
 const [version,setVersion]=useState(0);
 const busy=useRef(false);
 useEffect(()=>{
  let active=true;
  async function load(){
   const [pr,tr,lr]=await Promise.all([
    db.from("properties").select("id,company_id,name,property_code").eq("is_active",true).order("name").limit(1001),
    db.from("tenants").select("id,company_id,name,tenant_code").eq("is_active",true).order("name").limit(1001),
    db.from("lease_contracts").select("id,company_id,property_id,tenant_id,contract_code,monthly_rent::text,currency,start_date,status,payment_day")
      .in("status",["active","draft"]).limit(1001),
   ]);
   if(!active)return;
   if(pr.error||tr.error||lr.error||[pr,tr,lr].some(x=>(x.data?.length??0)>1000)){
    setError("ERP kiraları eksiksiz yüklenemedi veya şirket yetkiniz bulunmuyor.");
    setProperties([]);setTenants([]);setLeases([]);
   }else{
    setProperties((pr.data??[]) as CompanyProperty[]);
    setTenants((tr.data??[]) as Tenant[]);
    setLeases((lr.data??[]) as Lease[]);
    setError("");
   }
   setLoading(false);
  }
  void load();
  return()=>{active=false;};
 },[db,version]);
 const matched=properties.find(p=>p.id===linkedPropertyId);
 const active=leases.filter(x=>x.property_id===linkedPropertyId);
 const activeLease=active.find(x=>x.status==="active")??active.find(x=>x.status==="draft");
 const eligibleTenants=tenants.filter(x=>x.company_id===matched?.company_id);
 async function link(){
  if(!canWrite||!mapping||busy.current||!properties.some(p=>p.id===mapping))return;
  if(!window.confirm("Seçtiğiniz aile gayrimenkulünü bu ERP taşınmaz kaydıyla eşleştirmek istiyor musunuz? Şirket kayıtları değiştirilmeyecek."))return;
  busy.current=true;setError("");setNotice("");
  try{
   const res=await db.from("family_assets").update({erp_property_id:mapping})
    .eq("household_id",householdId).eq("id",assetId).eq("category","property").select("id").single();
   if(res.error||!res.data)throw Error("Link failed");
   setNotice("Mevcut ERP taşınmazıyla eşleştirildi. Kira sözleşmesi otomatik okunacak.");
   onLinked();setVersion(v=>v+1);
  }catch{setError("Eşleştirme yapılamadı. Bu şirketin taşınmaz ve kira kayıtlarını okuma yetkisi gerekiyor.");}
  finally{busy.current=false;}
 }
 async function draft(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(!canWrite||!matched||activeLease||!confirmed||busy.current)return;
  const form=e.currentTarget;const data=new FormData(form);
  const value=(key:string)=>String(data.get(key)??"").trim();
  busy.current=true;setError("");setNotice("");
  try{
   const amount=sqlAmount(value("monthly_rent"));
   if(cents(amount)<=BigInt(0))throw Error("Invalid monthly rent");
   const res=await db.rpc("create_family_lease_draft",{
    p_household_id:householdId,p_asset_id:assetId,p_tenant_id:value("tenant"),
    p_monthly_rent:amount,p_currency:currency,
    p_start_date:value("start_date"),p_payment_day:Number(value("payment_day")),
   });
   if(res.error||!res.data)throw Error("Draft denied");
   setNotice("Tek girişle ERP Kira Sözleşmeleri modülünde TASLAK sözleşme oluştu. Şirket kira yönetiminde kontrol/aktivasyon gerekir.");
   setConfirmed(false);setVersion(v=>v+1);form.reset();
  }catch{setError("ERP&apos;de kira taslağı oluşturulamadı. Mevcut sözleşme, kiracı ve şirket kira yönetimi yetkisini kontrol edin.");}
  finally{busy.current=false;}
 }
 return <section className="space-y-3 rounded-xl border bg-white p-4">
  <h3 className="text-lg font-semibold">ERP Kira Yönetimi bağlantısı</h3>
  <p className="text-xs text-slate-600">
   Aile gayrimenkulüyle aynı olan şirket taşınmazını bir kez seçin.
   ERP&apos;de mevcut kira sözleşmesi varsa kiracı ve kira bedeli burada otomatik görünür.
   Kira tutarını aile ekranına ikinci kez yazmanız gerekmez.
   Yalnız yetkili olduğunuz şirket kayıtları listelenir.
  </p>
  {loading&&<p role="status">Yetkili ERP taşınmazları yükleniyor…</p>}
  {!matched&&!loading&&<div className="space-y-2">
   <label className="grid gap-1 text-sm">ERP&apos;deki karşılık gelen taşınmazı seç
    <select className={input} value={mapping} onChange={e=>setMapping(e.target.value)}>
     <option value="">Şirket taşınmazı seç</option>
     {properties.map(p=><option key={p.id} value={p.id}>{p.property_code} · {p.name}</option>)}
    </select>
   </label>
   {canWrite&&<button type="button" className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
     onClick={()=>{void link();}} disabled={!mapping}>Taşınmazı ERP ile eşleştir</button>}
   {!properties.length&&<p className="text-xs text-slate-600">
    Erişebildiğiniz ERP taşınmazı bulunmuyor. Kişisel gayrimenkul kaydınız şirket kayıtlarına otomatik kopyalanmaz.
   </p>}
  </div>}
  {!!matched&&<>
   <p className="rounded border p-3 text-sm"><strong>Bağlı ERP taşınmazı:</strong> {matched.property_code} · {matched.name}</p>
   {!!activeLease&&<div className="grid gap-2 rounded-lg border p-3 text-sm sm:grid-cols-2">
    <p>Kiracı: <strong>{tenants.find(t=>t.id===activeLease.tenant_id)?.name??"Yetki nedeniyle görüntülenemiyor"}</strong></p>
    <p>Aylık kira: <strong>{formatMoney(cents(String(activeLease.monthly_rent)),activeLease.currency)}</strong></p>
    <p>Sözleşme: {activeLease.contract_code}</p>
    <p>Durum: {activeLease.status==="active"?"Aktif":"Taslak"}</p>
    <p>Başlangıç: {activeLease.start_date}</p>
   </div>}
   {!activeLease&&canWrite&&<form onSubmit={e=>{void draft(e);}} className="grid gap-3 sm:grid-cols-2">
    <h4 className="font-semibold sm:col-span-2">Yeni ERP kira sözleşmesi taslağı</h4>
    <p className="text-xs text-slate-600 sm:col-span-2">
     ERP&apos;de bu taşınmaz için aktif/taslak kira bulunamadı. Kiracıyı seçip kira bedelini
     yalnız burada bir kez girerseniz şirketin mevcut Kira Sözleşmeleri modülüne taslak olarak işlenir.
     Taslak otomatik tahakkuk veya tahsilat oluşturmaz.
    </p>
    <label className="grid gap-1 text-sm">ERP kiracısı
     <select name="tenant" className={input} required defaultValue="">
      <option value="">Kiracı seçin</option>
      {eligibleTenants.map(t=><option value={t.id} key={t.id}>{t.tenant_code} · {t.name}</option>)}
     </select>
    </label>
    <label className="grid gap-1 text-sm">Aylık kira ({currency})
     <input className={input} name="monthly_rent" required inputMode="decimal" placeholder="Ör. 35.000,00"/>
    </label>
    <label className="grid gap-1 text-sm">Kira başlangıç tarihi
     <input className={input} name="start_date" type="date" defaultValue={today()} required/>
    </label>
    <label className="grid gap-1 text-sm">Aylık ödeme günü
     <input className={input} name="payment_day" type="number" min={1} max={31} defaultValue={5} required/>
    </label>
    <label className="flex gap-2 text-sm sm:col-span-2">
     <input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>
     Şirketin ERP Kira Sözleşmeleri bölümünde taslak oluşturmayı onaylıyorum.
    </label>
    <button type="submit" disabled={!confirmed||!eligibleTenants.length}
     className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50 sm:col-span-2">
     ERP Kira Sözleşmeleri&apos;ne taslak kaydet
    </button>
   </form>}
  </>}
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {notice&&<p role="status" className="text-sm text-green-800">{notice}</p>}
 </section>;
}
