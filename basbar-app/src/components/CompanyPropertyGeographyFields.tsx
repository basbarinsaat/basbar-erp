"use client";
import {useEffect,useState} from "react";
type Option={id:number;name:string};
async function list(query:string):Promise<Option[]>{
 const r=await fetch("/api/family/geography?"+query,{credentials:"same-origin"});
 if(!r.ok)throw Error("Coğrafi liste yüklenemedi");
 const data=(await r.json()) as {options?:Option[]};
 if(!Array.isArray(data.options))throw Error("Geçersiz liste");
 return data.options;
}
const cls="w-full rounded-lg border border-slate-700 bg-[#0B1424] px-3 py-2 text-sm text-white";
export default function CompanyPropertyGeographyFields({
 province,district,neighborhood,onChange,
}:{province:string;district:string;neighborhood:string;
 onChange:(field:"province"|"district"|"neighborhood",value:string)=>void;
}){
 const [search,filter]=useState("");
 const match=(v:string)=>v.toLocaleLowerCase("tr-TR").includes(search.toLocaleLowerCase("tr-TR").trim());
 const [provinces,setProvinces]=useState<Option[]>([]);
 const [districts,setDistricts]=useState<Option[]>([]);
 const [neighborhoods,setNeighborhoods]=useState<Option[]>([]);
 const [error,setError]=useState("");
 useEffect(()=>{
  let active=true;
  list("level=provinces").then(x=>{if(active)setProvinces(x);})
   .catch(()=>{if(active)setError("İl listesi yüklenemedi");});
  return()=>{active=false;};
 },[]);
 const provinceId=provinces.find(x=>x.name===province)?.id;
 const districtId=districts.find(x=>x.name===district)?.id;
 useEffect(()=>{
  if(!provinceId)return;
  let active=true;
  list("level=districts&province="+provinceId)
   .then(x=>{if(active)setDistricts(x);})
   .catch(()=>{if(active)setError("İlçe listesi yüklenemedi");});
  return()=>{active=false;};
 },[provinceId]);
 useEffect(()=>{
  if(!districtId)return;
  let active=true;
  list("level=neighborhoods&district="+districtId)
   .then(x=>{if(active)setNeighborhoods(x);})
   .catch(()=>{if(active)setError("Mahalle listesi yüklenemedi");});
  return()=>{active=false;};
 },[districtId]);
 return <div className="grid gap-3 md:col-span-2 md:grid-cols-3">
  <input className={cls+" md:col-span-3"} type="search" value={search} placeholder="İl, ilçe veya mahalle listelerinde ara" onChange={e=>filter(e.target.value)}/>
  <label className="grid gap-1 text-sm">İl *
   <select className={cls} required value={province} onChange={e=>{
    filter("");onChange("province",e.target.value);onChange("district","");onChange("neighborhood","");
    setDistricts([]);setNeighborhoods([]);
   }}>
    <option value="">İl seçin</option>
    {province&&!provinces.some(x=>x.name===province)&&<option value={province}>{province}</option>}
    {provinces.filter(x=>x.name===province||match(x.name)).map(x=><option key={x.id} value={x.name}>{x.name}</option>)}
   </select>
  </label>
  <label className="grid gap-1 text-sm">İlçe *
   <select className={cls} required value={district} disabled={!provinceId} onChange={e=>{
    filter("");onChange("district",e.target.value);onChange("neighborhood","");setNeighborhoods([]);
   }}>
    <option value="">İlçe seçin</option>
    {district&&!districts.some(x=>x.name===district)&&<option value={district}>{district}</option>}
    {districts.filter(x=>x.name===district||match(x.name)).map(x=><option key={x.id} value={x.name}>{x.name}</option>)}
   </select>
  </label>
  <label className="grid gap-1 text-sm">Mahalle *
   <select className={cls} required value={neighborhood} disabled={!districtId}
    onChange={e=>{filter("");onChange("neighborhood",e.target.value)}}>
    <option value="">Mahalle seçin</option>
    {neighborhood&&!neighborhoods.some(x=>x.name===neighborhood)&&<option value={neighborhood}>{neighborhood}</option>}
    {neighborhoods.filter(x=>x.name===neighborhood||match(x.name)).map(x=><option key={x.id} value={x.name}>{x.name}</option>)}
   </select>
  </label>
  {error&&<p className="text-xs text-amber-300 md:col-span-3">{error}. Liste yüklenmeden yeni taşınmaz kaydı tamamlanamaz.</p>}
 </div>;
}
