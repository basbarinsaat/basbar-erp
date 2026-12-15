"use client";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
import { cents, formatMoney, sqlAmount, currencies, type FamilyCurrency } from "../lib/family-finance";

type Provider="turkcell"|"igdas"|"iski"|"enerjisa"|"turk_telekom"|"vodafone"|"other";
type Service="mobile"|"internet"|"electricity"|"water"|"natural_gas"|"other";
type Subscription={
 id:string;provider:Provider;service_type:Service;account_name:string;
 contact_number:string;subscriber_reference:string;description:string;
 monthly_amount:string|null;currency:FamilyCurrency;payment_day:number|null;
 commitment_end_date:string|null;next_due_date:string|null;is_active:boolean;
};
const providers:Record<Provider,string>={
 turkcell:"Turkcell",igdas:"İGDAŞ",iski:"İSKİ",enerjisa:"Enerjisa",
 turk_telekom:"Türk Telekom",vodafone:"Vodafone",other:"Diğer kurum",
};
const serviceTypes:Record<Service,string>={
 mobile:"Cep telefonu",internet:"İnternet",electricity:"Elektrik",water:"Su",
 natural_gas:"Doğalgaz",other:"Diğer",
};
const input="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const btn="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50";
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
function money(amount:string|null,currency:FamilyCurrency){
 if(amount===null)return "Belirtilmedi";
 try{return formatMoney(cents(String(amount)),currency);}catch{return "Geçersiz tutar";}
}
export default function FamilyInstitutions({
 householdId,canWrite,
}:{householdId:string;canWrite:boolean}){
 const [db]=useState(createClient);
 const [records,setRecords]=useState<Subscription[]>([]);
 const [provider,setProvider]=useState<Provider>("turkcell");
 const [editing,setEditing]=useState<string|null>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const [version,setVersion]=useState(0);
 const busy=useRef(false);
 useEffect(()=>{
  let active=true;
  async function load(){
   setLoading(true);
   const res=await db.from("family_service_accounts")
    .select("id,provider,service_type,account_name,contact_number,subscriber_reference,description,monthly_amount::text,currency,payment_day,commitment_end_date,next_due_date,is_active")
    .eq("household_id",householdId).order("account_name").limit(2001);
   if(!active)return;
   if(res.error||(res.data?.length??0)>2000){
    setRecords([]);setError("Kurum kayıtları güvenle yüklenemedi; eksik toplam gösterilmiyor.");
   }else{setRecords((res.data??[]) as Subscription[]);setError("");}
   setLoading(false);
  }
  void load();
  return ()=>{active=false;};
 },[db,householdId,version]);
 const recordsForProvider=useMemo(()=>records.filter(x=>x.provider===provider),[records,provider]);
 const current=recordsForProvider.find(x=>x.id===editing);
 const monthly=useMemo(()=>{
  const out={TRY:BigInt(0),USD:BigInt(0),EUR:BigInt(0)};
  for(const row of recordsForProvider){
   if(row.is_active&&row.monthly_amount!==null)out[row.currency]+=cents(String(row.monthly_amount));
  }
  return out;
 },[recordsForProvider]);
 const expiring=recordsForProvider.filter(x=>x.is_active&&x.commitment_end_date&&
  x.commitment_end_date>=today()&&
  (new Date(x.commitment_end_date+"T00:00:00Z").getTime()-new Date(today()+"T00:00:00Z").getTime())<=45*86400000);
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(!canWrite||busy.current)return;
  busy.current=true;setError("");setMessage("");
  const form=e.currentTarget, fd=new FormData(form);
  const get=(x:string)=>String(fd.get(x)??"").trim();
  try{
   const amount=get("monthly_amount"),accountName=get("account_name");
   if(accountName.length<2||accountName.length>160||
    get("contact_number").length>32||get("subscriber_reference").length>120||
    get("description").length>240)throw Error("Alan uzunluğu geçersiz");
   const payload={
    provider,service_type:get("service_type") as Service,account_name:accountName,
    contact_number:get("contact_number"),subscriber_reference:get("subscriber_reference"),
    description:get("description"),
    monthly_amount:amount?sqlAmount(amount):null,
    currency:(current?.currency??get("currency")) as FamilyCurrency,
    payment_day:get("payment_day")?Number(get("payment_day")):null,
    commitment_end_date:get("commitment_end_date")||null,
    next_due_date:get("next_due_date")||null,
    is_active:get("is_active")!=="false",
   };
   const res=current
    ?await db.from("family_service_accounts").update(payload).eq("household_id",householdId).eq("id",current.id).select("id").single()
    :await db.from("family_service_accounts").insert({...payload,household_id:householdId}).select("id").single();
   if(res.error||!res.data)throw Error("Kayıt başarısız");
   setEditing(null);setVersion(v=>v+1);setMessage(current?"Kurum kaydı güncellendi.":"Yeni hat / abonelik kaydedildi.");
   form.reset();
  }catch{
   setError("Kurum kaydı kaydedilemedi. Tutar, ödeme günü ve tarihleri kontrol edin.");
  }finally{busy.current=false;}
 }
 return <section className="space-y-5">
  <div>
   <h2 className="text-2xl font-semibold">Kurumlar ve abonelikler</h2>
   <p className="mt-1 text-sm text-slate-600">
    Kurumu seçin; hangi hat veya abonelik kimin adına, ne kadar ödüyor ve
    taahhüdü ne zaman bitiyor tek ekranda görün. Aile kişisi oluşturma şartı yok.
   </p>
  </div>
  <div className="flex flex-wrap gap-2">
   {(Object.entries(providers) as [Provider,string][]).map(([code,name])=>
    <button key={code} type="button" onClick={()=>{setProvider(code);setEditing(null);setMessage("");}}
     className={"rounded-lg border px-4 py-2 text-sm "+(provider===code?"bg-slate-900 text-white":"bg-white")}>{name}</button>
   )}
  </div>
  <div className="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-3">
   <div><p className="text-xs text-slate-500">{providers[provider]} kayıtları</p>
    <strong className="text-xl">{recordsForProvider.length}</strong></div>
   <div><p className="text-xs text-slate-500">Aktif aylık tutar</p>
    <strong className="text-sm">{currencies.filter(c=>monthly[c]!==BigInt(0)).map(c=>formatMoney(monthly[c],c)).join(" · ")||"—"}</strong></div>
   <div><p className="text-xs text-slate-500">45 gün içinde taahhüt bitişi</p>
    <strong className="text-xl">{expiring.length}</strong></div>
  </div>
  {canWrite&&<form key={current?.id??provider} onSubmit={e=>{void save(e);}}
   className="grid gap-3 rounded-xl border bg-white p-5 sm:grid-cols-2 lg:grid-cols-3">
   <h3 className="font-semibold sm:col-span-2 lg:col-span-3">{current?"Kaydı düzenle":"Yeni "+providers[provider]+" hattı / aboneliği ekle"}</h3>
   <label className="grid gap-1 text-sm">Kimin adına?
    <input name="account_name" required minLength={2} maxLength={160} className={input}
     defaultValue={current?.account_name??""} placeholder="Örn. Yusuf Akyüz"/>
   </label>
   <label className="grid gap-1 text-sm">Hangi hizmet?
    <select name="service_type" className={input} defaultValue={current?.service_type??(provider==="turkcell"?"mobile":provider==="igdas"?"natural_gas":provider==="iski"?"water":provider==="enerjisa"?"electricity":"other")}>
     {(Object.entries(serviceTypes) as [Service,string][]).map(([c,name])=><option key={c} value={c}>{name}</option>)}
    </select>
   </label>
   <label className="grid gap-1 text-sm">Telefon / hat numarası
    <input name="contact_number" className={input} maxLength={32}
     defaultValue={current?.contact_number??""} placeholder="05XX XXX XX XX"/>
   </label>
   <label className="grid gap-1 text-sm">Abonelik kısa referansı (varsa)
    <input name="subscriber_reference" className={input} maxLength={120}
     defaultValue={current?.subscriber_reference??""} placeholder="Tam kimlik veya şifre girmeyin"/>
   </label>
   <label className="grid gap-1 text-sm">Aylık ödeme tutarı
    <input name="monthly_amount" inputMode="decimal" className={input}
     defaultValue={current?.monthly_amount??""} placeholder="Örn. 850,00"/>
   </label>
   {!current&&<label className="grid gap-1 text-sm">Para birimi
    <select name="currency" className={input}>{currencies.map(c=><option key={c}>{c}</option>)}</select>
   </label>}
   <label className="grid gap-1 text-sm">Ödeme günü (ayın 1–31 arası)
    <input name="payment_day" type="number" min={1} max={31} className={input}
     defaultValue={current?.payment_day??""}/>
   </label>
   <label className="grid gap-1 text-sm">Sonraki ödeme tarihi
    <input name="next_due_date" type="date" className={input}
     defaultValue={current?.next_due_date??""}/>
   </label>
   <label className="grid gap-1 text-sm">Taahhüt bitiş tarihi
    <input name="commitment_end_date" type="date" className={input}
     defaultValue={current?.commitment_end_date??""}/>
   </label>
   <label className="grid gap-1 text-sm">Durum
    <select name="is_active" className={input} defaultValue={String(current?.is_active??true)}>
     <option value="true">Aktif</option><option value="false">Pasif</option>
    </select>
   </label>
   <label className="grid gap-1 text-sm sm:col-span-2">Not
    <input name="description" maxLength={240} className={input} defaultValue={current?.description??""}
     placeholder="Tarife, paket veya açıklama"/>
   </label>
   <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-3">
    <button type="submit" className={btn}>{current?"Değişiklikleri kaydet":"Kayıt ekle"}</button>
    {current&&<button type="button" className="rounded-lg border px-4 py-2 text-sm"
      onClick={()=>setEditing(null)}>Yeni kayda dön</button>}
   </div>
  </form>}
  {loading?<p role="status">Kurum abonelikleri yükleniyor…</p>:
   <div className="overflow-x-auto rounded-xl border bg-white">
    <table className="w-full min-w-[58rem] text-left text-sm">
     <thead className="bg-slate-50"><tr>
      {["Adına kayıtlı","Numara / hat","Hizmet","Aylık tutar","Ödeme günü","Taahhüt bitişi","Durum",""].map(x=>
       <th key={x} className="px-3 py-3 font-semibold">{x}</th>)}
     </tr></thead>
     <tbody>{recordsForProvider.map(x=><tr key={x.id} className="border-t">
      <td className="px-3 py-3 font-medium">{x.account_name}</td>
      <td className="px-3 py-3">{x.contact_number||x.subscriber_reference||"—"}</td>
      <td className="px-3 py-3">{serviceTypes[x.service_type]}</td>
      <td className="px-3 py-3">{money(x.monthly_amount,x.currency)}</td>
      <td className="px-3 py-3">{x.payment_day??"—"}</td>
      <td className="px-3 py-3">{x.commitment_end_date||"—"}</td>
      <td className="px-3 py-3">{x.is_active?"Aktif":"Pasif"}</td>
      <td className="px-3 py-3">{canWrite&&<button type="button" className="rounded border px-3 py-1"
       onClick={()=>setEditing(x.id)}>Düzenle</button>}</td>
     </tr>)}</tbody>
    </table>
    {!recordsForProvider.length&&<p className="p-4 text-sm text-slate-500">{providers[provider]} için henüz kayıt yok.</p>}
   </div>}
  <p className="text-xs text-slate-500">Bu liste manuel abonelik envanteridir; tutarlar kurumdan otomatik sorgulanmaz ve ödeme yapılmaz. Kurumların gerçek banka/borç bağlantı durumu ayrı Bağlantılar bölümündedir.</p>
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {message&&<p role="status" className="text-sm text-green-700">{message}</p>}
 </section>;
}
