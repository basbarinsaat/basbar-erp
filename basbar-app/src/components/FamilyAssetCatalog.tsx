"use client";
import { useRef, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
import { cents, currencies, formatMoney, sqlAmount, type FamilyCurrency } from "../lib/family-finance";

type Category="property"|"vehicle"|"other";
type Asset={
 id:string;category:Category;label:string;detail:string;currency:FamilyCurrency;
 estimated_value:string|null;owner_name:string;used_by_name:string;
 location_or_plate:string;owner_person_id:string|null;used_by_person_id:string|null;
};
const input="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const btn="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50";
function money(amount:string|null,currency:FamilyCurrency){
 if(amount==null)return "Belirtilmedi";
 try{return formatMoney(cents(String(amount)),currency);}catch{return "Geçersiz tutar";}
}
export default function FamilyAssetCatalog({
 householdId,category,assets,people,canWrite,onRefresh,
}:{
 householdId:string;category:Category;assets:Asset[];people:{id:string;display_name:string}[];canWrite:boolean;onRefresh:()=>void;
}){
 const [db]=useState(createClient);
 const [editing,setEditing]=useState<string|null>(null);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const busy=useRef(false);
 const rows=assets.filter(x=>x.category===category);
 const legacyName=new Map(people.map(person=>[person.id,person.display_name]));
 const ownerLabel=(asset:Asset)=>asset.owner_name||legacyName.get(asset.owner_person_id??"")||"";
 const userLabel=(asset:Asset)=>asset.used_by_name||legacyName.get(asset.used_by_person_id??"")||"";
 const selected=rows.find(x=>x.id===editing);
 const isVehicle=category==="vehicle";
 const title=isVehicle?"Araçlar":category==="property"?"Gayrimenkuller":"Diğer varlıklar";
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(!canWrite||busy.current)return;
  busy.current=true;setError("");setMessage("");
  const form=e.currentTarget;const data=new FormData(form);
  const get=(key:string)=>String(data.get(key)??"").trim();
  try{
   const label=get("label"),owner=get("owner_name"),used=get("used_by_name"),location=get("location_or_plate");
   const amount=get("estimated_value");
   if(label.length<2||label.length>160||owner.length>160||used.length>160||
     location.length>250||get("detail").length>500)throw Error("Alan uzunluğu geçersiz");
   const payload={
    label,detail:get("detail"),owner_name:owner,used_by_name:used,
    location_or_plate:location,estimated_value:amount?sqlAmount(amount):null,
   };
   const result=selected
    ?await db.from("family_assets").update(payload).eq("household_id",householdId).eq("id",selected.id).select("id").single()
    :await db.from("family_assets").insert({...payload,household_id:householdId,
      category,currency:get("currency") as FamilyCurrency}).select("id").single();
   if(result.error||!result.data)throw Error("Kayıt başarısız");
   setMessage(selected?"Kayıt güncellendi.":"Yeni varlık kaydedildi.");
   setEditing(null);onRefresh();form.reset();
  }catch{setError("Kayıt kaydedilemedi. Alanları ve tutarı kontrol edin.");}
  finally{busy.current=false;}
 }
 return <section className="space-y-5">
  <div>
   <h2 className="text-2xl font-semibold">{title}</h2>
   <p className="mt-1 text-sm text-slate-600">
    {isVehicle?"Araçları plaka, malik, kullanan kişi ve değer bilgileriyle ayrı takip edin.":
      "Taşınmazları adres, tapu sahibi, kullanan kişi ve değer bilgileriyle ayrı takip edin."}
    {" "}Kişi kartı oluşturmak veya başka bir aile bireyi seçmek zorunda değilsiniz.
   </p>
  </div>
  {canWrite&&<form key={selected?.id??"new"} onSubmit={e=>{void save(e);}}
    className="grid gap-3 rounded-xl border bg-white p-5 sm:grid-cols-2 lg:grid-cols-3">
   <h3 className="font-semibold sm:col-span-2 lg:col-span-3">
    {selected?"Kaydı düzenle":"Yeni "+(isVehicle?"araç":"gayrimenkul")+" ekle"}
   </h3>
   <label className="grid gap-1 text-sm">Kayıt adı
    <input className={input} name="label" required minLength={2} maxLength={160}
      defaultValue={selected?.label??""} placeholder={isVehicle?"Örn. Aile otomobili":"Örn. Pendik'teki daire"}/>
   </label>
   <label className="grid gap-1 text-sm">{isVehicle?"Plaka":"Adres / konum"}
    <input className={input} name="location_or_plate" maxLength={250}
      defaultValue={selected?.location_or_plate??""} placeholder={isVehicle?"34 ABC 123":"Mahalle ve açık adres"}/>
   </label>
   <label className="grid gap-1 text-sm">Malik / adına kayıtlı kişi
    <input className={input} name="owner_name" maxLength={160}
      defaultValue={selected?ownerLabel(selected):""} placeholder="Ad soyad"/>
   </label>
   <label className="grid gap-1 text-sm">{isVehicle?"Kullanan kişi":"Oturan / kullanan kişi"}
    <input className={input} name="used_by_name" maxLength={160}
      defaultValue={selected?userLabel(selected):""} placeholder="Ad soyad"/>
   </label>
   <label className="grid gap-1 text-sm">Tahmini değer
    <input className={input} name="estimated_value" inputMode="decimal"
      defaultValue={selected?.estimated_value??""} placeholder="Örn. 2.750.000,00"/>
   </label>
   {!selected&&<label className="grid gap-1 text-sm">Para birimi
    <select className={input} name="currency">{currencies.map(x=><option key={x}>{x}</option>)}</select>
   </label>}
   <label className="grid gap-1 text-sm sm:col-span-2 lg:col-span-3">Notlar
    <input className={input} name="detail" maxLength={500}
      defaultValue={selected?.detail??""} placeholder={isVehicle?"Marka, model, yıl":"Ada/parsel veya açıklama"}/>
   </label>
   <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
    <button type="submit" className={btn}>{selected?"Değişiklikleri kaydet":"Kaydet"}</button>
    {selected&&<button type="button" className="rounded-lg border px-4 py-2 text-sm"
      onClick={()=>setEditing(null)}>Yeni kayda dön</button>}
   </div>
  </form>}
  <div className="overflow-x-auto rounded-xl border bg-white">
   <table className="w-full min-w-[44rem] text-left text-sm">
    <thead className="bg-slate-50"><tr>
     {["Adı",isVehicle?"Plaka":"Konum","Adına kayıtlı","Kullanan","Değer",""].map(x=>
       <th key={x} className="px-3 py-3 font-semibold">{x}</th>)}
    </tr></thead>
    <tbody>{rows.map(x=><tr key={x.id} className="border-t">
     <td className="px-3 py-3 font-medium">{x.label}</td>
     <td className="px-3 py-3">{x.location_or_plate||"—"}</td>
     <td className="px-3 py-3">{ownerLabel(x)||"—"}</td>
     <td className="px-3 py-3">{userLabel(x)||"—"}</td>
     <td className="px-3 py-3">{money(x.estimated_value,x.currency)}</td>
     <td className="px-3 py-3">{canWrite&&<button type="button"
      className="rounded border px-3 py-1" onClick={()=>setEditing(x.id)}>Düzenle</button>}</td>
    </tr>)}</tbody>
   </table>
   {!rows.length&&<p className="p-5 text-sm text-slate-500">Henüz {isVehicle?"araç":"gayrimenkul"} kaydı yok.</p>}
  </div>
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {message&&<p role="status" className="text-sm text-green-700">{message}</p>}
 </section>;
}
