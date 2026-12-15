"use client";
import {useEffect,useState} from "react";
import {createClient} from "../lib/supabase/client";
import FamilyAssetCatalog from "./FamilyAssetCatalog";

type Household={id:string;name:string};
type Person={id:string;display_name:string};
type Asset={
 id:string;category:"property"|"vehicle"|"other";label:string;detail:string;
 currency:"TRY"|"USD"|"EUR";estimated_value:string|null;
 owner_name:string;used_by_name:string;location_or_plate:string;
 owner_person_id:string|null;used_by_person_id:string|null;
 vehicle_brand:string|null;vehicle_model:string|null;vehicle_year:number|null;
 property_province:string|null;property_district:string|null;property_neighborhood:string|null;
 property_block:string|null;property_parcel:string|null;property_unit:string|null;
 property_floor:string|null;property_kind:"apartment"|"shop"|"land"|"office"|"other"|null;
 apartment_type:string|null;erp_property_id:string|null;structured_at:string|null;
};
const selectClass="rounded border border-slate-600 bg-[#0B1424] p-2 text-sm text-white";
export default function ERPHouseholdProperties(){
 const [db]=useState(createClient);
 const [households,setHouseholds]=useState<Household[]>([]);
 const [household,setHousehold]=useState("");
 const [assets,setAssets]=useState<Asset[]>([]);
 const [people,setPeople]=useState<Person[]>([]);
 const [canWrite,setCanWrite]=useState(false);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  let active=true;
  async function load(){
   const r=await db.from("family_households").select("id,name").order("name").limit(100);
   if(!active)return;
   if(r.error){setError("Aile envanteri yetkisi doğrulanamadı.");setLoading(false);return;}
   setHouseholds((r.data??[]) as Household[]);
   setHousehold(x=>x||r.data?.[0]?.id||"");
   setLoading(false);
  }
  void load();return()=>{active=false;};
 },[db]);
 useEffect(()=>{
  if(!household)return;
  let active=true;
  async function load(){
   setLoading(true);setError("");setAssets([]);setPeople([]);
   const [a,p,w]=await Promise.all([
    db.from("family_assets")
      .select("id,category,label,detail,currency,estimated_value::text,owner_name,used_by_name,location_or_plate,owner_person_id,used_by_person_id,vehicle_brand,vehicle_model,vehicle_year,property_province,property_district,property_neighborhood,property_block,property_parcel,property_unit,property_floor,property_kind,apartment_type,erp_property_id,structured_at")
      .eq("household_id",household).eq("category","property").order("label").limit(1001),
    db.from("family_people").select("id,display_name").eq("household_id",household).limit(501),
    db.rpc("family_can_access",{p_household_id:household,p_write:true}),
   ]);
   if(!active)return;
   if(a.error||p.error||(a.data?.length??0)>1000||(p.data?.length??0)>500){
    setError("Aile taşınmazları eksiksiz yüklenemedi.");setLoading(false);return;
   }
   setAssets((a.data??[]) as Asset[]);
   setPeople((p.data??[]) as Person[]);
   setCanWrite(!w.error&&w.data===true);setLoading(false);
  }
  void load();return()=>{active=false;};
 },[db,household,revision]);
 return <section className="space-y-4 rounded-xl border border-[#34435b] bg-[#111E31] p-5 text-white">
  <h3 className="text-lg font-semibold text-[#B99755]">Aile Adına Gayrimenkuller</h3>
  <p className="text-sm text-slate-300">
   Şirket adına kayıtlı taşınmazlar üstteki ERP taşınmaz envanterinde;
   şahıslara/aileye ait taşınmazlar burada görünür. Her ikisi de ana
   ERP Gayrimenkul ve Kira bölümünde takip edilir. Şahsi taşınmazlar şirket bilançosuna
   veya şirketin kira tahakkuklarına otomatik eklenmez.
  </p>
  <label className="grid gap-1 text-sm">Yetkili aile envanteri
   <select className={selectClass} value={household} onChange={e=>setHousehold(e.target.value)}>
    <option value="">Aile seçin</option>
    {households.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}
   </select>
  </label>
  {!households.length&&!loading&&<p className="text-sm">Erişebildiğiniz bir aile envanteri yok.</p>}
  {loading&&<p role="status" className="text-sm">Aile taşınmazları yükleniyor…</p>}
  {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
  {!!household&&!loading&&!error&&<div className="rounded-xl bg-white text-slate-900 p-3">
   <FamilyAssetCatalog householdId={household} category="property"
     assets={assets} people={people} canWrite={canWrite} onRefresh={()=>setRevision(x=>x+1)}/>
  </div>}
 </section>;
}
