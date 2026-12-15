"use client";
import {useEffect,useState,type FormEvent} from "react";
import {createClient} from "../lib/supabase/client";
import {cents,formatMoney,sqlAmount,type FamilyCurrency} from "../lib/family-finance";
type Property={id:string;property_code:string;name:string};
type Policy={id:string;property_id:string;insurer_name:string;policy_number:string;start_date:string;end_date:string;premium:string|null;currency:FamilyCurrency};
const field="rounded-lg border border-slate-700 bg-[#0B1424] px-3 py-2 text-sm text-white";
const date=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
export default function CompanyPropertyDask({companyId}:{companyId:string}){
 const [db]=useState(createClient);
 const [properties,setProperties]=useState<Property[]>([]);
 const [policies,setPolicies]=useState<Policy[]>([]);
 const [selected,setSelected]=useState("");
 const [editing,setEditing]=useState("");
 const [canWrite,setCanWrite]=useState(false);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [asOf,setAsOf]=useState("");
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  let active=true;
  async function load(){
   const [p,ins,permission]=await Promise.all([
    db.from("properties").select("id,property_code,name").eq("company_id",companyId).eq("is_active",true).order("property_code").limit(1001),
    db.from("company_property_dask_policies")
     .select("id,property_id,insurer_name,policy_number,start_date,end_date,premium::text,currency")
     .eq("company_id",companyId).order("end_date",{ascending:false}).limit(2001),
    db.rpc("can_manage_properties",{p_company_id:companyId}),
   ]);
   if(!active)return;
   if(p.error||ins.error||(p.data?.length??0)>1000||(ins.data?.length??0)>2000){
    setError("DASK poliçeleri eksiksiz yüklenemedi.");setLoading(false);return;
   }
   setProperties((p.data??[]) as Property[]);
   setPolicies((ins.data??[]) as Policy[]);
   setCanWrite(permission.data===true&&!permission.error);
   setAsOf(date());setLoading(false);setError("");
  }
  void load();return()=>{active=false;};
 },[db,companyId,revision]);
 const activePolicies=properties.map(property=>{
  const latest=policies.filter(x=>x.property_id===property.id)
   .sort((a,b)=>b.end_date.localeCompare(a.end_date))[0];
  return latest?{...latest,property}:null;
 }).filter((x):x is Policy&{property:Property}=>x!==null);
 const inThirty=asOf?new Date(Date.parse(asOf+"T00:00:00Z")+30*86400000).toISOString().slice(0,10):"";
 const warnings=activePolicies.filter(p=>p.end_date<=inThirty).sort((a,b)=>a.end_date.localeCompare(b.end_date));
 const current=policies.find(p=>p.id===editing);
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(saving||!selected||!canWrite)return;
  setSaving(true);setError("");setMessage("");
  const form=e.currentTarget,fd=new FormData(form);
  const get=(k:string)=>String(fd.get(k)??"").trim();
  try{
   const amount=get("premium"),insurer=get("insurer_name"),number=get("policy_number");
   if(insurer.length<2||number.length<2||get("end_date")<get("start_date"))throw Error("Poliçe bilgileri geçersiz");
   const data={
    insurer_name:insurer,policy_number:number,start_date:get("start_date"),
    end_date:get("end_date"),premium:amount?sqlAmount(amount):null,
    currency:(current?.currency??get("currency")) as FamilyCurrency,
    updated_at:new Date().toISOString()
   };
   const r=current?
    await db.from("company_property_dask_policies").update(data)
      .eq("company_id",companyId).eq("id",current.id).select("id").single():
    await db.from("company_property_dask_policies").insert({
     ...data,company_id:companyId,property_id:selected,
     recorded_by:(await db.auth.getUser()).data.user?.id,
    }).select("id").single();
   if(r.error||!r.data)throw Error("DASK poliçesi kaydedilemedi");
   setEditing("");setRevision(n=>n+1);
   setMessage("DASK poliçesi kaydedildi; 30 gün kala ve süresi dolduğunda ERP uyarısı çıkacak.");
   form.reset();
  }catch{setError("DASK kaydı başarısız. Şirket, poliçe no ve tarihleri kontrol edin.");}
  finally{setSaving(false);}
 }
 function downloadCalendar(){
  const now=new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/,"Z");
  const safe=(v:string)=>v.replace(/\\/g,"\\\\").replace(/\r?\n/g,"\\n").replace(/,/g,"\\,").replace(/;/g,"\\;");
  const l=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//BASBAR ERP//DASK//TR"];
  for(const p of activePolicies)l.push("BEGIN:VEVENT","UID:"+p.id+"@basbar.local",
   "DTSTAMP:"+now,"DTSTART;VALUE=DATE:"+p.end_date.replaceAll("-",""),
   "SUMMARY:"+safe("DASK bitiş: "+p.property.name),"BEGIN:VALARM","ACTION:DISPLAY",
   "TRIGGER:-P30D","DESCRIPTION:DASK yenileme zamanı","END:VALARM","END:VEVENT");
  l.push("END:VCALENDAR");
  const url=URL.createObjectURL(new Blob([l.join("\r\n")+"\r\n"],{type:"text/calendar"}));
  const a=document.createElement("a");a.href=url;a.download="basbar-dask-bitisleri.ics";
  document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
 }
 return <section className="space-y-4 rounded-xl border border-[#34435b] bg-[#111E31] p-5 text-white">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <h3 className="text-lg font-semibold text-[#B99755]">DASK Poliçeleri ve Bitiş Uyarıları</h3>
   {!!activePolicies.length&&<button type="button" className="rounded border px-3 py-2 text-xs"
     onClick={downloadCalendar}>Sigorta takvimini indir (.ics)</button>}
  </div>
  <p className="text-xs text-slate-300">Şirket taşınmazlarının DASK sigortaları burada takip edilir.
   Süresi geçen ve 30 gün içinde sona erecek poliçeler listelenir.
   Telefon hatırlatması için takvim dosyasını içe aktarabilirsin; SMS veya e-posta otomatik gönderilmez.</p>
  {loading&&<p role="status">Sigorta kayıtları yükleniyor…</p>}
  {warnings.map(x=><p key={x.id} className="rounded border border-amber-600 px-3 py-2 text-sm text-amber-200">
   {x.property.name} · DASK · {x.end_date} · {x.end_date<asOf?"Süresi dolmuş":"30 gün içinde bitiyor"}
  </p>)}
  <label className="grid gap-1 text-sm">Gayrimenkul seç
   <select className={field} value={selected} onChange={e=>{setSelected(e.target.value);setEditing("");}}>
    <option value="">Taşınmaz seçin</option>
    {properties.map(p=><option value={p.id} key={p.id}>{p.property_code} · {p.name}</option>)}
   </select>
  </label>
  {selected&&canWrite&&<form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" key={editing||selected}
   onSubmit={e=>{void save(e);}}>
   <label className="grid gap-1 text-sm">Sigorta şirketi
    <input name="insurer_name" className={field} minLength={2} maxLength={150} defaultValue={current?.insurer_name??""} required/>
   </label>
   <label className="grid gap-1 text-sm">Poliçe numarası
    <input name="policy_number" className={field} minLength={2} maxLength={120} defaultValue={current?.policy_number??""} required/>
   </label>
   <label className="grid gap-1 text-sm">Başlangıç tarihi
    <input name="start_date" className={field} type="date" defaultValue={current?.start_date??""} required/>
   </label>
   <label className="grid gap-1 text-sm">Bitiş tarihi
    <input name="end_date" className={field} type="date" defaultValue={current?.end_date??""} required/>
   </label>
   <label className="grid gap-1 text-sm">Prim tutarı
    <input name="premium" className={field} inputMode="decimal" defaultValue={current?.premium??""}/>
   </label>
   {!current&&<label className="grid gap-1 text-sm">Para birimi
    <select name="currency" className={field}><option>TRY</option><option>USD</option><option>EUR</option></select>
   </label>}
   <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
    <button type="submit" disabled={saving} className="rounded bg-[#B99755] px-4 py-2 text-sm font-semibold text-[#0B1424] disabled:opacity-50">
     {current?"Poliçeyi güncelle":"DASK poliçesi ekle"}
    </button>
    {current&&<button type="button" className="rounded border px-3 py-2 text-sm" onClick={()=>setEditing("")}>Yeni poliçe</button>}
   </div>
  </form>}
  {selected&&<div className="overflow-x-auto">
   <table className="w-full min-w-[30rem] text-left text-sm">
    <thead><tr>{["Şirket / Poliçe","Başlangıç","Bitiş","Prim",""].map(x=><th key={x} className="p-2">{x}</th>)}</tr></thead>
    <tbody>{policies.filter(p=>p.property_id===selected).map(p=><tr key={p.id} className="border-t border-slate-700">
     <td className="p-2">{p.insurer_name}<span className="block text-xs text-slate-400">{p.policy_number}</span></td>
     <td className="p-2">{p.start_date}</td><td className="p-2">{p.end_date}</td>
     <td className="p-2">{p.premium?formatMoney(cents(p.premium),p.currency):"—"}</td>
     <td className="p-2">{canWrite&&<button type="button" className="rounded border px-3 py-1" onClick={()=>setEditing(p.id)}>Düzenle</button>}</td>
    </tr>)}</tbody>
   </table>
  </div>}
  {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
  {message&&<p role="status" className="text-sm text-green-300">{message}</p>}
 </section>;
}
