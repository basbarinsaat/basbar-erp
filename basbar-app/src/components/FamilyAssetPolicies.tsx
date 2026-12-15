"use client";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
import { cents, currencies, formatMoney, sqlAmount, type FamilyCurrency } from "../lib/family-finance";
type Kind="traffic"|"casco"|"dask";
type Policy={id:string;household_id:string;asset_id:string;policy_kind:Kind;
 insurer_name:string;policy_number:string;start_date:string;end_date:string;
 premium:string|null;currency:FamilyCurrency};
const names:Record<Kind,string>={traffic:"Trafik sigortası",casco:"Kasko",dask:"DASK"};
const input="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const day=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
function daysUntil(end:string,now:string){return Math.floor((Date.parse(end+"T00:00:00Z")-Date.parse(now+"T00:00:00Z"))/86400000);}
function newestPolicies(records:Policy[]){
 const map=new Map<string,Policy>();
 for(const p of records){
  const key=p.asset_id+":"+p.policy_kind;
  const existing=map.get(key);
  if(!existing||p.end_date>existing.end_date)map.set(key,p);
 }
 return [...map.values()];
}
function money(p:Policy){
 try{return p.premium===null?"—":formatMoney(cents(String(p.premium)),p.currency);}
 catch{return "—";}
}
function calendarDownload(policies:Policy[]){
 const now=new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/,"Z");
 const clean=(s:string)=>s.replace(/\\/g,"\\\\").replace(/\r?\n/g,"\\n").replace(/,/g,"\\,").replace(/;/g,"\\;");
 const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//BASBAR ERP//Family Insurance//TR"];
 for(const p of policies){
  lines.push("BEGIN:VEVENT","UID:"+p.id+"@family.basbar.local",
   "DTSTAMP:"+now,"DTSTART;VALUE=DATE:"+p.end_date.replaceAll("-",""),
   "SUMMARY:"+clean(names[p.policy_kind]+" bitişi: "+p.insurer_name),
   "BEGIN:VALARM","ACTION:DISPLAY","TRIGGER:-P30D",
   "DESCRIPTION:Sigorta yenileme zamanı","END:VALARM","END:VEVENT");
 }
 lines.push("END:VCALENDAR");
 const url=URL.createObjectURL(new Blob([lines.join("\r\n")+"\r\n"],{type:"text/calendar;charset=utf-8"}));
 const anchor=document.createElement("a");anchor.href=url;anchor.download="aile-sigorta-bitisleri.ics";
 document.body.appendChild(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);
}
export default function FamilyAssetPolicies({
 householdId,assetId,category,canWrite,assets,
}:{
 householdId:string;assetId?:string;category?:"vehicle"|"property";canWrite:boolean;
 assets:{id:string;label:string}[];
}){
 const [db]=useState(createClient);
 const [policies,setPolicies]=useState<Policy[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const [revision,setRevision]=useState(0);
 const [editing,setEditing]=useState("");
 const busy=useRef(false);
 useEffect(()=>{
  let active=true;
  async function load(){
   setLoading(true);
   let q=db.from("family_asset_policies")
    .select("id,household_id,asset_id,policy_kind,insurer_name,policy_number,start_date,end_date,premium::text,currency")
    .eq("household_id",householdId).order("end_date",{ascending:false}).limit(3000);
   if(assetId)q=q.eq("asset_id",assetId);
   const res=await q;
   if(!active)return;
   if(res.error||(res.data?.length??0)>=3000){
    setError("Sigorta poliçeleri eksiksiz yüklenemedi.");setPolicies([]);
   }else{setPolicies((res.data??[]) as Policy[]);setError("");}
   setLoading(false);
  }
  void load();return()=>{active=false;};
 },[db,householdId,assetId,revision]);
 const latest=useMemo(()=>newestPolicies(policies),[policies]);
 const warnings=latest.filter(p=>daysUntil(p.end_date,day())<=30)
  .sort((a,b)=>a.end_date.localeCompare(b.end_date));
 const selected=policies.find(p=>p.id===editing);
 const nameById=new Map(assets.map(a=>[a.id,a.label]));
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(busy.current||!assetId||!category||!canWrite)return;
  busy.current=true;setError("");setMessage("");
  const form=e.currentTarget,fd=new FormData(form);
  const get=(name:string)=>String(fd.get(name)??"").trim();
  try{
   const kind=get("policy_kind") as Kind;
   if(!((category==="vehicle"&&["traffic","casco"].includes(kind))||
         (category==="property"&&kind==="dask")))
     throw Error("Insurance category mismatch");
   if(get("insurer_name").length<2||get("policy_number").length<2||
      !get("start_date")||!get("end_date")||get("end_date")<get("start_date"))
      throw Error("Invalid policy dates");
   const amount=get("premium");
   const payload={
    insurer_name:get("insurer_name"),policy_number:get("policy_number"),
    start_date:get("start_date"),end_date:get("end_date"),
    premium:amount?sqlAmount(amount):null,
    currency:(selected?.currency??get("currency")) as FamilyCurrency,
   };
   const result=selected
    ?await db.from("family_asset_policies").update(payload)
      .eq("household_id",householdId).eq("id",selected.id).select("id").single()
    :await db.from("family_asset_policies").insert({...payload,household_id:householdId,
      asset_id:assetId,policy_kind:kind}).select("id").single();
   if(result.error||!result.data)throw Error("Policy write failed");
   setEditing("");setMessage("Poliçe kaydedildi; bitiş uyarısı ERP'de görüntülenecek.");
   setRevision(n=>n+1);form.reset();
  }catch{setError("Poliçe kaydı yapılamadı. Şirket, poliçe no ve tarihleri kontrol edin.");}
  finally{busy.current=false;}
 }
 return <section className="space-y-3 rounded-xl border bg-white p-4">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <h3 className="text-lg font-semibold">{assetId?"Sigorta poliçeleri":"Sigorta bitiş uyarıları"}</h3>
   {!!latest.length&&<button type="button" className="rounded border px-3 py-2 text-xs"
      onClick={()=>calendarDownload(latest)}>Poliçe bitişlerini takvime indir</button>}
  </div>
  {loading&&<p role="status" className="text-sm">Sigortalar yükleniyor…</p>}
  {!!warnings.length&&<div className="space-y-2">
   {warnings.map(p=>{
     const diff=daysUntil(p.end_date,day());
     return <p key={p.id} role="status" className={"rounded-lg border p-3 text-sm "+(diff<0?"border-red-200 text-red-800":"border-amber-200 text-amber-900")}>
      <strong>{names[p.policy_kind]}</strong> · {nameById.get(p.asset_id)??"Varlık"} ·
      {p.insurer_name} · {p.end_date} · {diff<0?"Süresi doldu":diff===0?"Bugün sona eriyor":diff+" gün kaldı"}
     </p>;
   })}
  </div>}
  {!assetId&& !loading && !warnings.length&&<p className="text-sm text-slate-500">30 gün içinde sona erecek veya süresi dolmuş kayıtlı poliçe yok.</p>}
  {!!assetId&&<>
   {canWrite&&<form key={selected?.id??"new"} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
     onSubmit={e=>{void save(e);}}>
    <label className="grid gap-1 text-sm">Sigorta türü
     <select name="policy_kind" className={input} disabled={!!selected}
      defaultValue={selected?.policy_kind??(category==="vehicle"?"traffic":"dask")}>
      {category==="vehicle"?<><option value="traffic">Zorunlu trafik sigortası</option><option value="casco">Kasko</option></>:
        <option value="dask">DASK / Zorunlu deprem sigortası</option>}
     </select>
    </label>
    <label className="grid gap-1 text-sm">Sigorta şirketi
     <input name="insurer_name" className={input} minLength={2} maxLength={150}
      defaultValue={selected?.insurer_name??""} placeholder="Sigorta şirketi" required/>
    </label>
    <label className="grid gap-1 text-sm">Poliçe numarası
     <input name="policy_number" className={input} minLength={2} maxLength={100}
      defaultValue={selected?.policy_number??""} required/>
    </label>
    <label className="grid gap-1 text-sm">Başlangıç tarihi
     <input name="start_date" type="date" className={input}
      defaultValue={selected?.start_date??""} required/>
    </label>
    <label className="grid gap-1 text-sm">Bitiş tarihi
     <input name="end_date" type="date" className={input}
      defaultValue={selected?.end_date??""} required/>
    </label>
    <label className="grid gap-1 text-sm">Prim tutarı (isteğe bağlı)
     <input name="premium" inputMode="decimal" className={input}
      defaultValue={selected?.premium??""}/>
    </label>
    {!selected&&<label className="grid gap-1 text-sm">Para birimi
     <select name="currency" className={input}>{currencies.map(c=><option key={c}>{c}</option>)}</select>
    </label>}
    <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-3">
     <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">
      {selected?"Poliçeyi güncelle":"Poliçe ekle"}
     </button>
     {selected&&<button type="button" className="rounded border px-3 py-2 text-sm"
       onClick={()=>setEditing("")}>Yeni poliçe</button>}
    </div>
   </form>}
   <div className="overflow-x-auto"><table className="w-full min-w-[36rem] text-left text-sm">
    <thead><tr>{["Tür","Şirket / poliçe","Başlangıç","Bitiş","Prim",""].map(x=><th className="p-2" key={x}>{x}</th>)}</tr></thead>
    <tbody>{policies.map(p=><tr key={p.id} className="border-t">
     <td className="p-2">{names[p.policy_kind]}</td>
     <td className="p-2">{p.insurer_name}<span className="block text-xs text-slate-500">{p.policy_number}</span></td>
     <td className="p-2">{p.start_date}</td><td className="p-2">{p.end_date}</td>
     <td className="p-2">{money(p)}</td>
     <td className="p-2">{canWrite&&<button className="rounded border px-2 py-1"
       onClick={()=>setEditing(p.id)} type="button">Düzenle</button>}</td>
    </tr>)}</tbody>
   </table></div>
   {!policies.length&&!loading&&<p className="text-sm text-slate-500">Henüz sigorta poliçesi eklenmedi.</p>}
  </>}
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {message&&<p role="status" className="text-sm text-green-700">{message}</p>}
  <p className="text-xs text-slate-500">Uyarılar ERP içinde görünür. Takvim dosyasını telefonuna ekleyebilirsin; otomatik SMS/e-posta gönderimi henüz yoktur.</p>
 </section>;
}
