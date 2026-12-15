"use client";
import { useEffect, useState } from "react";
type Item={id:number;name:string};
const cls="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
type Props={provinceName?:string;districtName?:string;neighborhoodName?:string};
async function getItems(path:string):Promise<Item[]>{
 const response=await fetch("/api/family/geography?"+path,{credentials:"same-origin"});
 if(!response.ok)throw Error("Address data unavailable");
 const data=await response.json() as {options?:Item[]};
 if(!Array.isArray(data.options)||!data.options.length)throw Error("Address data unavailable");
 return data.options;
}
export default function FamilyGeographyFields({
 provinceName="",districtName="",neighborhoodName="",
}:Props){
 const [provinces,setProvinces]=useState<Item[]>([]);
 const [districts,setDistricts]=useState<Item[]>([]);
 const [neighborhoods,setNeighborhoods]=useState<Item[]>([]);
 const [province,setProvince]=useState("");
 const [district,setDistrict]=useState("");
 const [neighborhood,setNeighborhood]=useState("");
 const [error,setError]=useState("");
 const [loading,setLoading]=useState(true);
 useEffect(()=>{
  let active=true;
  getItems("level=provinces").then(items=>{
   if(!active)return;
   setProvinces(items);
   setProvince(provinceName?String(items.find(x=>x.name===provinceName)?.id??""):"");
   setError("");
  }).catch(()=>{if(active)setError("İl listesi yüklenemedi. İnternet bağlantısını kontrol edin.");})
   .finally(()=>{if(active)setLoading(false);});
  return ()=>{active=false;};
 },[provinceName]);
 useEffect(()=>{
  if(!province){return;}
  let active=true;
  getItems("level=districts&province="+province).then(items=>{
   if(!active)return;
   setDistricts(items);
   if(districtName&&provinces.find(x=>String(x.id)===province)?.name===provinceName)
    setDistrict(String(items.find(x=>x.name===districtName)?.id??""));
   setError("");
  }).catch(()=>{if(active)setError("İlçe listesi yüklenemedi.");});
  return ()=>{active=false;};
 },[province,districtName,provinces,provinceName]);
 useEffect(()=>{
  if(!district){return;}
  let active=true;
  getItems("level=neighborhoods&district="+district).then(items=>{
   if(!active)return;
   setNeighborhoods(items);
   if(neighborhoodName&&districts.find(x=>String(x.id)===district)?.name===districtName)
    setNeighborhood(items.find(x=>x.name===neighborhoodName)?.name??"");
   setError("");
  }).catch(()=>{if(active)setError("Mahalle listesi yüklenemedi.");});
  return ()=>{active=false;};
 },[district,neighborhoodName,districts,districtName]);
 const provinceValue=provinces.find(x=>String(x.id)===province)?.name??"";
 const districtValue=districts.find(x=>String(x.id)===district)?.name??"";
 return <div className="grid gap-3 sm:col-span-2 sm:grid-cols-3 lg:col-span-3">
  <label className="grid gap-1 text-sm">İl (listeden seçiniz)
   <select className={cls} value={province} onChange={e=>{
    setProvince(e.target.value);setDistrict("");setNeighborhood("");setDistricts([]);setNeighborhoods([]);
   }} required disabled={loading||!provinces.length}>
    <option value="">İl seçin</option>
    {provinces.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
   </select>
   <input type="hidden" name="property_province" value={provinceValue}/>
  </label>
  <label className="grid gap-1 text-sm">İlçe (listeden seçiniz)
   <select className={cls} value={district} required disabled={!province||!districts.length}
     onChange={e=>{setDistrict(e.target.value);setNeighborhood("");setNeighborhoods([]);}}>
    <option value="">İlçe seçin</option>
    {districts.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
   </select>
   <input type="hidden" name="property_district" value={districtValue}/>
  </label>
  <label className="grid gap-1 text-sm">Mahalle (listeden seçiniz)
   <select className={cls} value={neighborhood} required disabled={!district||!neighborhoods.length}
     onChange={e=>setNeighborhood(e.target.value)}>
    <option value="">Mahalle seçin</option>
    {neighborhoods.map(x=><option key={x.id} value={x.name}>{x.name}</option>)}
   </select>
   <input type="hidden" name="property_neighborhood" value={neighborhood}/>
  </label>
  {error&&<p role="alert" className="text-xs text-red-800 sm:col-span-3">{error} Liste olmadan kayıt tamamlanamaz.</p>}
  <p className="text-xs text-slate-500 sm:col-span-3">
   İl, ilçe ve mahalle bilgileri TürkiyeAPI açık adres kataloğundan alınır;
   resmî tapu/adres doğrulaması yerine geçmez.
  </p>
 </div>;
}
