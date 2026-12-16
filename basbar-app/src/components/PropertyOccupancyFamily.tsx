"use client";
import {useEffect,useState,type FormEvent} from "react";
import {createClient} from "../lib/supabase/client";
import {cents,formatMoney,type FamilyCurrency} from "../lib/family-finance";

type Property={id:string;name:string;property_code:string};
type Tenant={id:string;name:string;tenant_code:string};
type Occupancy={company_id:string;property_id:string;occupancy_type:"tenant"|"owner"|"family"|"other"|"vacant";tenant_id:string|null;occupant_name:string};
type Lease={id:string;property_id:string;tenant_id:string;monthly_rent:string;currency:FamilyCurrency;status:string;contract_code:string};
type Family={id:string;name:string};
type Member={id:string;household_id:string;display_name:string};
type Attribution={property_id:string;household_id:string;person_id:string};
const field="rounded-lg border border-slate-700 bg-[#0B1424] px-3 py-2 text-sm text-white";
export default function PropertyOccupancyFamily({companyId,showFamily=false}:{companyId:string;showFamily?:boolean}){
 const [db]=useState(createClient);
 const [properties,setProperties]=useState<Property[]>([]);
 const [tenants,setTenants]=useState<Tenant[]>([]);
 const [leases,setLeases]=useState<Lease[]>([]);
 const [occupancies,setOccupancies]=useState<Occupancy[]>([]);
 const [families,setFamilies]=useState<Family[]>([]);
 const [members,setMembers]=useState<Member[]>([]);
 const [allocations,setAllocations]=useState<Attribution[]>([]);
 const [propertyId,setPropertyId]=useState("");
 const [occupancyType,setOccupancyType]=useState<Occupancy["occupancy_type"]>("vacant");
 const [tenantId,setTenantId]=useState("");
 const [occupant,setOccupant]=useState("");
 const [householdId,setHouseholdId]=useState("");
 const [beneficiary,setBeneficiary]=useState("");
 const [newMemberName,setNewMemberName]=useState("");
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  let active=true;
  async function load(){
   setLoading(true);setError("");
   const [ps,ts,ls,os,hs,ms,as]=await Promise.all([
    db.from("properties").select("id,name,property_code").eq("company_id",companyId).eq("is_active",true).order("property_code").limit(1001),
    db.from("tenants").select("id,name,tenant_code").eq("company_id",companyId).eq("is_active",true).order("name").limit(1001),
    db.from("lease_contracts").select("id,property_id,tenant_id,monthly_rent::text,currency,status,contract_code")
      .eq("company_id",companyId).in("status",["active","draft"]).limit(1001),
    db.from("property_occupancies").select("company_id,property_id,occupancy_type,tenant_id,occupant_name")
      .eq("company_id",companyId).limit(1001),
    showFamily?db.from("family_households").select("id,name").limit(1001):{data:[],error:null},
    showFamily?db.from("family_people").select("id,household_id,display_name").limit(1001):{data:[],error:null},
    showFamily?db.from("family_rent_entitlements").select("property_id,household_id,person_id")
      .eq("company_id",companyId).limit(1001):{data:[],error:null},
   ]);
   if(!active)return;
   const required=[ps,ts,ls,os];
   if(required.some(x=>x.error||(x.data?.length??0)>1000)){
    setError("ERP envanteri, kiracılar veya kullanım kayıtları eksiksiz yüklenemedi.");
    setLoading(false);return;
   }
   setProperties(ps.data as Property[]);setTenants(ts.data as Tenant[]);
   setLeases(ls.data as Lease[]);setOccupancies(os.data as Occupancy[]);
   if(!hs.error&&!ms.error&&!as.error){
    setFamilies((hs.data??[]) as Family[]);
    setMembers((ms.data??[]) as Member[]);
    setAllocations((as.data??[]) as Attribution[]);
   }
   setLoading(false);
  }
  void load();return()=>{active=false;};
 },[db,companyId,revision,showFamily]);
 const selected=properties.find(x=>x.id===propertyId);
 const lease=leases.find(x=>x.property_id===propertyId&&x.status==="active")
   ??leases.find(x=>x.property_id===propertyId&&x.status==="draft");

 const allocation=allocations.find(x=>x.property_id===propertyId);
 const companyLeaseTenant=lease?tenants.find(x=>x.id===lease.tenant_id):null;
 const memberChoices=members.filter(x=>x.household_id===householdId);
 function selectProperty(id:string){
  setPropertyId(id);setError("");setMessage("");
  const saved=occupancies.find(x=>x.property_id===id);
  const rent=leases.find(x=>x.property_id===id&&x.status==="active")
    ??leases.find(x=>x.property_id===id&&x.status==="draft");
  setOccupancyType(saved?.occupancy_type??(rent?"tenant":"vacant"));
  setTenantId(saved?.tenant_id??rent?.tenant_id??"");
  setOccupant(saved?.occupant_name??"");
  const attr=allocations.find(x=>x.property_id===id);
  setHouseholdId(attr?.household_id??"");setBeneficiary(attr?.person_id??"");
 }
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!selected||saving)return;
  setSaving(true);setError("");setMessage("");
  try{
   if(occupancyType==="tenant"&&(!tenantId||(lease&&lease.tenant_id!==tenantId)))
    throw Error("Aktif ERP sözleşmesindeki kiracı dışında farklı kiracı seçilemez.");
   if(!["tenant","vacant"].includes(occupancyType)&&occupant.trim().length<2)
    throw Error("Kullanan kişinin adı gerekli.");
   const res=await db.from("property_occupancies").upsert({
    company_id:companyId,property_id:selected.id,occupancy_type:occupancyType,
    tenant_id:occupancyType==="tenant"?tenantId:null,
    occupant_name:occupancyType==="tenant"?"":occupant.trim(),updated_at:new Date().toISOString(),
   },{onConflict:"company_id,property_id"}).select("property_id").single();
   if(res.error||!res.data)throw Error("Taşınmaz kullanım kaydı kaydedilemedi.");
   setMessage(occupancyType==="tenant"?
    "Kiracı kaydedildi; kira tutarı mevcut ERP sözleşmesinden gösterilir.":
    "Taşınmazı kullanan kişi kaydedildi.");
   setRevision(n=>n+1);
  }catch(e){setError(e instanceof Error?e.message:"İşlem başarısız.");}
  finally{setSaving(false);}
 }
 async function assign(){
  if(!selected||!householdId||!beneficiary||saving||!lease)return;
  setSaving(true);setError("");setMessage("");
  try{
   const res=await db.from("family_rent_entitlements").upsert({
    property_id:selected.id,company_id:companyId,
    household_id:householdId,person_id:beneficiary,
   },{onConflict:"property_id"}).select("property_id").single();
   if(res.error||!res.data)throw Error("Gelir sahipliği kaydedilemedi. Şirket ve aile yetkilerini kontrol edin.");
   setMessage("Kira geliri seçilen aile üyesine bağlandı. Gerçek tahsilatlar Aile Finans'ta otomatik görünür.");
   setRevision(n=>n+1);
  }catch(e){setError(e instanceof Error?e.message:"Yetkilendirme başarısız.");}
  finally{setSaving(false);}
 }
 async function createMember(){
  if(!householdId||newMemberName.trim().length<2||saving)return;
  setSaving(true);setError("");setMessage("");
  const res=await db.from("family_people").insert({
   household_id:householdId,display_name:newMemberName.trim(),relationship:"other",
  }).select("id").single();
  setSaving(false);
  if(res.error||!res.data){setError("Aile üyesi oluşturulamadı; ailede yazma yetkiniz olmayabilir.");return;}
  setBeneficiary(res.data.id);setNewMemberName("");setRevision(n=>n+1);
  setMessage("Aile üyesi listeye eklendi; gelir sahipliği için ayrıca Kaydet'e basın.");
 }
 return <section className="space-y-4 rounded-xl border border-[#34435b] bg-[#111E31] p-5 text-white">
  <div>
   <h3 className="text-lg font-semibold text-[#B99755]">Taşınmazı kim kullanıyor? Kira geliri kime ait?</h3>
   <p className="text-sm text-slate-300">
    Taşınmazı bir kez kaydedin; kiracıyı ERP kiracılarından seçin veya oturanın adını yazın.
    Kira bedeli burada tekrar girilmez. {showFamily&&"Gelirin ailedeki sahibini ayrı seçin."}
   </p>
  </div>
  <button type="button" className="rounded border px-3 py-2 text-xs"
   onClick={()=>setRevision(n=>n+1)}>Yeni eklenen taşınmazları yenile</button>
  {loading&&<p>Taşınmazlar yükleniyor…</p>}
  <label className="grid gap-1 text-sm">ERP taşınmazı
   <select className={field} value={propertyId} onChange={e=>selectProperty(e.target.value)}>
    <option value="">Taşınmaz seçin</option>
    {properties.map(p=><option key={p.id} value={p.id}>{p.property_code} · {p.name}</option>)}
   </select>
  </label>
  {selected&&<form onSubmit={e=>{void save(e);}} className="grid gap-3 md:grid-cols-2">
   <label className="grid gap-1 text-sm">Kullanım şekli
    <select className={field} value={occupancyType} onChange={e=>setOccupancyType(e.target.value as Occupancy["occupancy_type"])}>
     <option value="vacant">Boş</option><option value="tenant">Kiracı</option>
     <option value="owner">Malik oturuyor</option><option value="family">Aileden biri kullanıyor</option>
     <option value="other">Diğer kişi kullanıyor</option>
    </select>
   </label>
   {occupancyType==="tenant"?<label className="grid gap-1 text-sm">Kiracı (ERP kaydı)
    <select className={field} value={tenantId} onChange={e=>setTenantId(e.target.value)} required>
     <option value="">Kiracı seçin</option>
     {tenants.map(t=><option key={t.id} value={t.id}>{t.tenant_code} · {t.name}</option>)}
    </select>
   </label>:occupancyType!=="vacant"?<label className="grid gap-1 text-sm">Oturan / kullanan kişi
    <input className={field} value={occupant} onChange={e=>setOccupant(e.target.value)} maxLength={160} required/>
   </label>:null}
   <div className="md:col-span-2">
    <button className="rounded bg-[#B99755] px-4 py-2 text-sm font-semibold text-[#0B1424]" disabled={saving}>Kullanım bilgisini kaydet</button>
   </div>
   {occupancyType==="tenant"&&<div className="md:col-span-2 rounded border p-3 text-sm">
    {lease?<><strong>{companyLeaseTenant?.name??"ERP kiracısı"}</strong>
      <span className="ml-2">Aylık kira: {formatMoney(cents(String(lease.monthly_rent)),lease.currency)}</span>
      <span className="ml-2">· {lease.status==="active"?"Aktif":"Taslak"}</span>
     </>:<p>Bu taşınmaza ait aktif kira sözleşmesi yok. Sözleşmeyi ERP Kira Sözleşmeleri bölümünde oluşturun; tutar buraya otomatik gelecektir.</p>}
   </div>}
  </form>}
  {showFamily&&selected&&lease&&<div className="space-y-2 rounded-lg border border-[#B99755]/40 p-4">
   <h4 className="font-semibold text-[#B99755]">Kira gelirinin ailedeki sahibi</h4>
   <p className="text-xs text-slate-300">
    Tahsil edilmiş kira mevcut ERP Tahsilat kayıtlarından okunur. Bu alan şirket kayıtlarını değiştirmez.
   </p>
   <label className="grid gap-1 text-sm">Aile
    <select className={field} value={householdId} onChange={e=>{setHouseholdId(e.target.value);setBeneficiary("");}}>
     <option value="">Aile seçin</option>
     {families.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}
    </select>
   </label>
   <label className="grid gap-1 text-sm">Gelir sahibi
    <select className={field} value={beneficiary} onChange={e=>setBeneficiary(e.target.value)}>
     <option value="">Aile üyesi seçin</option>
     {memberChoices.map(p=><option key={p.id} value={p.id}>{p.display_name}</option>)}
    </select>
   </label>
   {householdId&&!memberChoices.length&&<div className="flex flex-wrap gap-2">
    <input className={field} placeholder="Aile üyesi adı" value={newMemberName}
      onChange={e=>setNewMemberName(e.target.value)} maxLength={120}/>
    <button className="rounded border px-3 py-2 text-sm" type="button" disabled={saving}
      onClick={()=>{void createMember();}}>Aile üyesi ekle</button>
   </div>}
   {allocation&&<p className="text-xs">Mevcut eşleştirme: {members.find(x=>x.id===allocation.person_id)?.display_name??"Yetkili aile üyesi"}</p>}
   <button className="rounded bg-[#B99755] px-4 py-2 text-sm font-semibold text-[#0B1424] disabled:opacity-50"
     type="button" disabled={!householdId||!beneficiary||saving} onClick={()=>{void assign();}}>
    Gelir sahibini kaydet
   </button>
  </div>}
  {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
  {message&&<p role="status" className="text-sm text-emerald-300">{message}</p>}
 </section>;
}
