"use client";
import { useRef, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
import { cents, currencies, formatMoney, sqlAmount, type FamilyCurrency } from "../lib/family-finance";
import {
 VEHICLE_BRANDS,VEHICLE_MODELS,VEHICLE_YEARS,validVehicleSelection,
 PROPERTY_KINDS,APARTMENT_TYPES,
} from "../lib/family-asset-catalog";
import FamilyGeographyFields from "./FamilyGeographyFields";
import FamilyAssetPolicies from "./FamilyAssetPolicies";
import FamilyLeaseBridge from "./FamilyLeaseBridge";

type Category="property"|"vehicle"|"other";
type PropertyKind=keyof typeof PROPERTY_KINDS;
type Asset={
 id:string;category:Category;label:string;detail:string;currency:FamilyCurrency;
 estimated_value:string|null;owner_name:string;used_by_name:string;
 location_or_plate:string;owner_person_id:string|null;used_by_person_id:string|null;
 vehicle_brand:string|null;vehicle_model:string|null;vehicle_year:number|null;
 property_province:string|null;property_district:string|null;property_neighborhood:string|null;
 property_block:string|null;property_parcel:string|null;property_unit:string|null;
 property_floor:string|null;property_kind:PropertyKind|null;apartment_type:string|null;
 erp_property_id:string|null;structured_at:string|null;
};
const input="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const btn="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50";
const trmoney=(value:string|null,currency:FamilyCurrency)=>{
 try{return value===null?"—":formatMoney(cents(String(value)),currency);}catch{return "—";}
};
function Field({title,children}:{title:string;children:React.ReactNode}){
 return <label className="grid gap-1 text-sm">{title}{children}</label>;
}
export default function FamilyAssetCatalog({
 householdId,category,assets,people,canWrite,onRefresh,
}:{
 householdId:string;category:Category;assets:Asset[];
 people:{id:string;display_name:string}[];canWrite:boolean;onRefresh:()=>void;
}){
 const [db]=useState(createClient);
 const [editing,setEditing]=useState<string|null>(null);
 const [brand,setBrand]=useState("");
 const [model,setModel]=useState("");
 const [year,setYear]=useState("");
 const [kind,setKind]=useState<PropertyKind>("apartment");
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const busy=useRef(false);
 const rows=assets.filter(x=>x.category===category);
 const legacy=new Map(people.map(p=>[p.id,p.display_name]));
 const owner=(a:Asset)=>a.owner_name||legacy.get(a.owner_person_id??"")||"";
 const user=(a:Asset)=>a.used_by_name||legacy.get(a.used_by_person_id??"")||"";
 const selected=rows.find(x=>x.id===editing);
 const isVehicle=category==="vehicle";
 const title=isVehicle?"Araçlar":"Gayrimenkuller";
 function edit(a:Asset){
  setEditing(a.id);
  setBrand(a.vehicle_brand??"");
  setModel(a.vehicle_model??"");
  setYear(a.vehicle_year?String(a.vehicle_year):"");
  setKind(a.property_kind??"apartment");
  setError("");setMessage("");
 }
 function reset(){
  setEditing(null);setBrand("");setModel("");setYear("");setKind("apartment");
  setError("");setMessage("");
 }
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(!canWrite||busy.current)return;
  busy.current=true;setError("");setMessage("");
  const form=e.currentTarget;const fd=new FormData(form);
  const get=(key:string)=>String(fd.get(key)??"").trim();
  try{
   const label=get("label"),ownerName=get("owner_name"),usedName=get("used_by_name");
   const amount=get("estimated_value"),plate=get("location_or_plate");
   if(label.length<2||label.length>160||ownerName.length>160||usedName.length>160||
    get("detail").length>500)throw Error("Kayıt alanları eksik.");
   const payload:Record<string,string|number|null>={
    label,owner_name:ownerName,used_by_name:usedName,
    detail:get("detail"),estimated_value:amount?sqlAmount(amount):null,
    structured_at:new Date().toISOString(),
   };
   if(isVehicle){
    if(!validVehicleSelection(brand,model,Number(year))||!year)throw Error("Marka, model, yıl seçin.");
    if(plate.length<4||plate.length>30)throw Error("Plaka geçersiz");
    payload.vehicle_brand=brand;payload.vehicle_model=model;payload.vehicle_year=Number(year);
    payload.location_or_plate=plate;
   }else{
    const province=get("property_province");
    const district=get("property_district");
    const neighborhood=get("property_neighborhood");
    const block=get("property_block");
    const parcel=get("property_parcel");
    const unit=get("property_unit");
    const roomType=get("apartment_type");
    if(!province||!district||!neighborhood||!block||!parcel||
      (kind==="apartment"&&(!unit||!APARTMENT_TYPES.includes(roomType as (typeof APARTMENT_TYPES)[number]))))
      throw Error("Adres ve tapu alanları eksik.");
    if([block,parcel,unit].some(x=>x.length>60))throw Error("Tapu alanı çok uzun");
    payload.property_province=province;payload.property_district=district;
    payload.property_neighborhood=neighborhood;payload.property_block=block;
    payload.property_parcel=parcel;payload.property_unit=unit||null;
    payload.property_floor=get("property_floor")||null;
    payload.property_kind=kind;
    payload.apartment_type=kind==="apartment"?roomType:null;
    payload.location_or_plate=province+" / "+district+" / "+neighborhood;
   }
   const response=selected
    ?await db.from("family_assets").update(payload).eq("household_id",householdId).eq("id",selected.id).select("id").single()
    :await db.from("family_assets").insert({...payload,category,household_id:householdId,
      currency:get("currency") as FamilyCurrency}).select("id").single();
   if(response.error||!response.data)throw response.error??Error("Kayıt başarısız");
   setMessage(selected?"Kayıt güncellendi.":"Kayıt oluşturuldu. Sigorta ve kira bilgilerini aşağıdan ekleyebilirsiniz.");
   setEditing(response.data.id);
   onRefresh();
  }catch{
   setError("Kayıt yapılamadı. Marka-model-yıl veya il-ilçe-mahalle ve tapu bilgilerini kontrol edin.");
  }finally{busy.current=false;}
 }
 return <section className="space-y-5">
  <div>
   <h2 className="text-2xl font-semibold">{title}</h2>
   <p className="text-sm text-slate-600">
    {isVehicle?"Marka → model → yıl listelerinden seçilmeden araç kaydı tamamlanmaz.":
     "İl → ilçe → mahalle listelerini ve ada, parsel, bağımsız bölüm bilgilerini girin."}
    {" "}Kişi kaydı açmak zorunda değilsiniz.
   </p>
  </div>
  {canWrite&&<form key={selected?.id??("new-"+category)}
    onSubmit={e=>{void save(e);}}
    className="grid gap-3 rounded-xl border bg-white p-5 sm:grid-cols-2 lg:grid-cols-3">
   <h3 className="font-semibold sm:col-span-2 lg:col-span-3">
    {selected?"Kaydı düzenle":"Yeni "+(isVehicle?"araç":"gayrimenkul")+" ekle"}
   </h3>
   <Field title="Kayıt adı">
    <input name="label" className={input} minLength={2} maxLength={160} required
      defaultValue={selected?.label??""}
      placeholder={isVehicle?"Aile otomobili":"Pendik dairesi"}/>
   </Field>
   <Field title="Adına kayıtlı (malik)">
    <input name="owner_name" className={input} maxLength={160} defaultValue={selected?owner(selected):""}/>
   </Field>
   <Field title={isVehicle?"Kullanan":"Oturan / kullanan"}>
    <input name="used_by_name" className={input} maxLength={160} defaultValue={selected?user(selected):""}/>
   </Field>
   {isVehicle?<>
    <Field title="Marka *">
     <select className={input} required value={brand} onChange={e=>{
      setBrand(e.target.value);setModel("");setYear("");
     }}>
      <option value="">Marka seçiniz</option>
      {VEHICLE_BRANDS.map(x=><option key={x} value={x}>{x}</option>)}
     </select>
    </Field>
    <Field title="Model *">
     <select className={input} required value={model} disabled={!brand}
      onChange={e=>{setModel(e.target.value);setYear("");}}>
      <option value="">Model seçiniz</option>
      {(VEHICLE_MODELS[brand]??[]).map(x=><option key={x} value={x}>{x}</option>)}
     </select>
    </Field>
    <Field title="Model yılı *">
     <select className={input} required value={year} disabled={!model}
      onChange={e=>setYear(e.target.value)}>
      <option value="">Yıl seçiniz</option>
      {VEHICLE_YEARS.map(x=><option key={x} value={x}>{x}</option>)}
     </select>
    </Field>
    <Field title="Plaka *">
     <input className={input} required minLength={4} maxLength={30}
      name="location_or_plate" defaultValue={selected?.location_or_plate??""}
      placeholder="34 ABC 123"/>
    </Field>
   </>:<>
    <Field title="Taşınmaz türü">
     <select className={input} value={kind} onChange={e=>setKind(e.target.value as PropertyKind)}>
      {Object.entries(PROPERTY_KINDS).map(([key,name])=>
       <option key={key} value={key}>{name}</option>)}
     </select>
    </Field>
    {kind==="apartment"&&<Field title="Daire tipi *">
     <select className={input} required name="apartment_type"
      defaultValue={selected?.apartment_type??""} key={selected?.id??"new"}>
      <option value="">Daire tipi seçiniz</option>
      {APARTMENT_TYPES.map(x=><option key={x} value={x}>{x}</option>)}
     </select>
    </Field>}
    <FamilyGeographyFields key={selected?.id??"new"}
      provinceName={selected?.property_province??""}
      districtName={selected?.property_district??""}
      neighborhoodName={selected?.property_neighborhood??""}/>
    <Field title="Ada *"><input name="property_block" required maxLength={60}
      className={input} defaultValue={selected?.property_block??""}/></Field>
    <Field title="Parsel *"><input name="property_parcel" required maxLength={60}
      className={input} defaultValue={selected?.property_parcel??""}/></Field>
    {kind==="apartment"&&<Field title="Bağımsız bölüm numarası *">
     <input name="property_unit" required maxLength={60} className={input}
      defaultValue={selected?.property_unit??""}/>
    </Field>}
    <Field title="Kat"><input name="property_floor" maxLength={40} className={input}
      defaultValue={selected?.property_floor??""}/></Field>
   </>}
   <Field title="Tahmini değer">
    <input name="estimated_value" className={input} inputMode="decimal"
      defaultValue={selected?.estimated_value??""} placeholder="2.500.000,00"/>
   </Field>
   {!selected&&<Field title="Para birimi">
    <select name="currency" className={input}>{currencies.map(x=><option key={x}>{x}</option>)}</select>
   </Field>}
   <Field title="Notlar">
    <input name="detail" className={input} maxLength={500} defaultValue={selected?.detail??""}
      placeholder={isVehicle?"Versiyon, yakıt, kilometre":"Sokak, bina ve diğer ayrıntılar"}/>
   </Field>
   <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
    <button type="submit" className={btn}>{selected?"Değişiklikleri kaydet":"Kaydet"}</button>
    {selected&&<button type="button" className="rounded-lg border px-4 py-2 text-sm"
      onClick={reset}>Yeni kayıt</button>}
   </div>
  </form>}
  <div className="overflow-x-auto rounded-xl border bg-white">
   <table className="w-full min-w-[48rem] text-left text-sm">
    <thead className="bg-slate-50"><tr>
     {(isVehicle?["Araç","Plaka","Yıl","Malik","Değer",""]:
      ["Gayrimenkul","Ada / Parsel / BB","Daire tipi","Malik","Değer",""]).map(x=>
      <th key={x} className="px-3 py-3 font-semibold">{x}</th>)}
    </tr></thead>
    <tbody>{rows.map(x=><tr key={x.id} className="border-t">
     <td className="px-3 py-3 font-medium">
      {x.label}<span className="block text-xs text-slate-500">
       {isVehicle?[x.vehicle_brand,x.vehicle_model].filter(Boolean).join(" · "):
        [x.property_province,x.property_district,x.property_neighborhood].filter(Boolean).join(" / ")}
      </span>
     </td>
     <td className="px-3 py-3">{isVehicle?x.location_or_plate:
      [x.property_block,x.property_parcel,x.property_unit].filter(Boolean).join(" / ")||"—"}</td>
     <td className="px-3 py-3">{isVehicle?x.vehicle_year??"—":x.apartment_type??"—"}</td>
     <td className="px-3 py-3">{owner(x)||"—"}</td>
     <td className="px-3 py-3">{trmoney(x.estimated_value,x.currency)}</td>
     <td className="px-3 py-3"><button className="rounded border px-3 py-1"
       type="button" onClick={()=>edit(x)}>Detay / Sigorta{!isVehicle?" / Kira":""}</button></td>
    </tr>)}</tbody>
   </table>
   {!rows.length&&<p className="p-4 text-sm text-slate-500">Henüz {isVehicle?"araç":"gayrimenkul"} kaydı bulunmuyor.</p>}
  </div>
  {!!selected&&<>
   <FamilyAssetPolicies key={selected.id} householdId={householdId}
    assetId={selected.id} category={isVehicle?"vehicle":"property"}
    assets={rows} canWrite={canWrite}/>
   {!isVehicle&&<FamilyLeaseBridge householdId={householdId} assetId={selected.id}
     linkedPropertyId={selected.erp_property_id} currency={selected.currency}
     onLinked={onRefresh} canWrite={canWrite}/>}
  </>}
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {message&&<p role="status" className="text-sm text-green-800">{message}</p>}
  <p className="text-xs text-slate-500">Eski envanter kayıtları korunur. Eksik eski kayıtları düzenleyerek yeni zorunlu alanları doldurabilirsiniz.</p>
 </section>;
}
