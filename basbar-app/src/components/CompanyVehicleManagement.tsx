"use client";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {createClient} from "../lib/supabase/client";
import {VEHICLE_BRANDS,VEHICLE_MODELS,VEHICLE_YEARS,validVehicleSelection} from "../lib/family-asset-catalog";
import CompanyVehicleInvoiceMatching from "./CompanyVehicleInvoiceMatching";
import {cents,formatMoney,sqlAmount} from "../lib/family-finance";
type Fuel="petrol"|"diesel"|"lpg"|"hybrid"|"electric"|"other";
type Vehicle={vehicle_category:string|null;model_series:string|null;trim_package:string|null;transmission:string|null;body_style:string|null;paint_color:string|null;odometer_km:number|null;
 id:string;plate:string;brand:string;model:string;model_year:number;
 license_holder:string;used_by_name:string;fuel_type:Fuel;engine_cc:number|null;
 electric_kw:string|null;first_registration:string|null;tax_base_value:string|null;
 insurance_company:string|null;traffic_policy_number:string|null;
 traffic_policy_start:string|null;traffic_policy_end:string|null;
 casco_company:string|null;casco_policy_number:string|null;casco_policy_start:string|null;
 casco_policy_end:string|null;notes:string;};
type Cost={other_detail:string|null;id:string;vehicle_id:string;expense_date:string;expense_type:string;amount:string;currency:string;quantity:string|null;description:string};
type MTV={id:string;vehicle_id:string;tax_year:number;installment:number;due_date:string;amount:string;status:"planned"|"paid";paid_on:string|null};
type Family={id:string;name:string};
type Person={id:string;household_id:string;display_name:string};
type Attribution={vehicle_id:string;household_id:string;person_id:string};
const input="w-full rounded-lg border border-slate-700 bg-[#0B1424] px-3 py-2.5 text-sm text-white";
const button="rounded-lg bg-[#B99755] px-4 py-2.5 text-sm font-semibold text-[#0B1424] disabled:opacity-50";
const fuelLabels:Record<Fuel,string>={petrol:"Benzin",diesel:"Dizel",lpg:"LPG",hybrid:"Hibrit",electric:"Elektrik",other:"Diğer"};
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
const valueMoney=(s:string,c="TRY")=>{
 try{return formatMoney(cents(s),c as "TRY"|"USD"|"EUR");}catch{return s;}
};
function Field({label,children}:{label:string;children:React.ReactNode}){
 return <label className="grid gap-1 text-sm text-slate-200">{label}{children}</label>;
}
export default function CompanyVehicleManagement({companyId,showFamily=false}:{companyId:string;showFamily?:boolean}){
 const [db]=useState(createClient);
 const [vehicles,setVehicles]=useState<Vehicle[]>([]);
 const [costs,setCosts]=useState<Cost[]>([]);
 const [taxes,setTaxes]=useState<MTV[]>([]);
 const [families,setFamilies]=useState<Family[]>([]);
 const [people,setPeople]=useState<Person[]>([]);
 const [assignments,setAssignments]=useState<Attribution[]>([]);
 const [canWrite,setCanWrite]=useState(false);
 const [ready,setReady]=useState(false);
 const [referenceDate,setReferenceDate]=useState("");
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [revision,setRevision]=useState(0);
 const [selectedId,setSelectedId]=useState("");
 const [brand,setBrand]=useState("");
 const [model,setModel]=useState("");
 const [series,setSeries]=useState("");
 const [year,setYear]=useState("");
 const [fuel,setFuel]=useState<Fuel>("petrol");
 const [household,setHousehold]=useState("");
 const [person,setPerson]=useState("");
 const [memberName,setMemberName]=useState("");
 const [annualTax,setAnnualTax]=useState("");
 const [taxYear,setTaxYear]=useState(String(new Date().getFullYear()));
 const busy=useRef(false);
 useEffect(()=>{
  let active=true;
  async function load(){
   setReady(false);setError("");
   const [v,c,t,f,p,a,permission]=await Promise.all([
    db.from("company_vehicles").select("vehicle_category,model_series,trim_package,transmission,body_style,paint_color,odometer_km,id,plate,brand,model,model_year,license_holder,used_by_name,fuel_type,engine_cc,electric_kw::text,first_registration,tax_base_value::text,insurance_company,traffic_policy_number,traffic_policy_start,traffic_policy_end,casco_company,casco_policy_number,casco_policy_start,casco_policy_end,notes")
     .eq("company_id",companyId).order("plate").limit(1001),
    db.from("company_vehicle_expenses").select("id,vehicle_id,expense_date,expense_type,other_detail,amount::text,currency,quantity::text,description")
     .eq("company_id",companyId).order("expense_date",{ascending:false}).limit(3001),
    db.from("company_vehicle_mtv").select("id,vehicle_id,tax_year,installment,due_date,amount::text,status,paid_on")
     .eq("company_id",companyId).order("due_date",{ascending:false}).limit(3001),
    showFamily?db.from("family_households").select("id,name").limit(1001):{data:[],error:null},
    showFamily?db.from("family_people").select("id,household_id,display_name").limit(1001):{data:[],error:null},
    showFamily?db.from("family_vehicle_beneficiaries").select("vehicle_id,household_id,person_id").eq("company_id",companyId).limit(1001):{data:[],error:null},
    db.rpc("can_manage_properties",{p_company_id:companyId}),
   ]);
   if(!active)return;
   if([v,c,t].some(x=>x.error) || (v.data?.length??0)>1000||
      (c.data?.length??0)>3000||(t.data?.length??0)>3000){
    setError("Araç ve vergi kayıtları eksiksiz yüklenemedi; özet gösterilmiyor.");
    setReady(false);return;
   }
   setReferenceDate(today());
   setVehicles((v.data??[]) as Vehicle[]);setCosts((c.data??[]) as Cost[]);
   setTaxes((t.data??[]) as MTV[]);
   setCanWrite(!permission.error&&permission.data===true);
   if(!f.error&&!p.error&&!a.error){
    setFamilies((f.data??[]) as Family[]);setPeople((p.data??[]) as Person[]);
    setAssignments((a.data??[]) as Attribution[]);
   }
   setReady(true);
  }
  void load();return()=>{active=false;};
 },[db,companyId,revision,showFamily]);
 const selected=vehicles.find(v=>v.id===selectedId);
 const assignment=assignments.find(a=>a.vehicle_id===selectedId);
 const members=people.filter(p=>p.household_id===household);
 const vehicleCosts=costs.filter(c=>c.vehicle_id===selectedId);
 const installments=taxes.filter(t=>t.vehicle_id===selectedId)
   .sort((a,b)=>b.tax_year-a.tax_year||a.installment-b.installment);
 const expiring=vehicles.flatMap(v=>([
  {v,type:"Trafik",date:v.traffic_policy_end},
  {v,type:"Kasko",date:v.casco_policy_end},
 ])).filter(x=>x.date&&x.date<=referenceDate ? new Date(Date.parse(referenceDate+"T00:00:00Z")+30*86400000).toISOString().slice(0,10) : "");
 const fuelOptions=selected?.fuel_type==="electric"?["charging"]:
   selected?.fuel_type==="diesel"?["diesel"]:
   selected?.fuel_type==="lpg"?["lpg","petrol"]:
   selected?.fuel_type==="hybrid"?["petrol","charging"]:["petrol"];
 function chooseVehicle(id:string){
  setSelectedId(id);setNotice("");setError("");
  const attr=assignments.find(a=>a.vehicle_id===id);
  setHousehold(attr?.household_id??"");setPerson(attr?.person_id??"");
 }
 const catalog=vehicles.filter(v=>v.brand===brand&&v.model===model&&String(v.model_year)===year);
 const seriesList=Array.from(new Set(catalog.map(v=>v.model_series).filter(Boolean)));
 const trims=Array.from(new Set(catalog.filter(v=>v.model_series===series).map(v=>v.trim_package).filter(Boolean)));
 async function saveVehicle(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy.current||!canWrite)return;
  busy.current=true;setSaving(true);setError("");setNotice("");
  const fd=new FormData(e.currentTarget);
  const get=(key:string)=>String(fd.get(key)??"").trim();
  try{
   if(!validVehicleSelection(brand,model,Number(year))||!year)throw Error("Marka, model ve yıl listeden seçilmeli.");
   if(get("plate").length<4||get("license_holder").length<2)throw Error("Plaka ve ruhsat sahibi zorunlu.");
   const engine=get("engine_cc"),kw=get("electric_kw"),taxValue=get("tax_base_value");
   const payload={
    company_id:companyId,plate:get("plate").toUpperCase(),brand,model,
    vehicle_category:get("vehicle_category")||null,model_series:series.trim()||null,
    trim_package:get("trim_package")||null,transmission:get("transmission")||null,
    body_style:get("body_style")||null,paint_color:get("paint_color")||null,
    odometer_km:get("odometer_km")?Number(get("odometer_km")):null,
    model_year:Number(year),license_holder:get("license_holder"),used_by_name:get("used_by_name"),
    fuel_type:fuel,engine_cc:engine?Number(engine):null,electric_kw:kw?Number(kw):null,
    first_registration:get("first_registration")||null,
    tax_base_value:taxValue?sqlAmount(taxValue):null,
    insurance_company:get("insurance_company")||null,
    traffic_policy_number:get("traffic_policy_number")||null,
    traffic_policy_start:get("traffic_policy_start")||null,
    traffic_policy_end:get("traffic_policy_end")||null,
    casco_company:get("casco_company")||null,
    casco_policy_number:get("casco_policy_number")||null,
    casco_policy_start:get("casco_policy_start")||null,
    casco_policy_end:get("casco_policy_end")||null,
    notes:get("notes"),
   };
   const res=await db.from("company_vehicles").insert(payload).select("id").single();
   if(res.error||!res.data)throw Error("Araç kaydı yapılamadı veya bu plaka kayıtlı.");
   chooseVehicle(res.data.id);setRevision(x=>x+1);
   setNotice("Araç kaydı oluşturuldu. MTV tutarını GİB’den doğruladıktan sonra taksitleri açın.");
  }catch(e){setError(e instanceof Error?e.message:"Kayıt oluşturulamadı.");}
  finally{busy.current=false;setSaving(false);}
 }
 async function addMember(){
  if(!household||memberName.trim().length<2||busy.current)return;
  busy.current=true;
  const result=await db.from("family_people").insert({
   household_id:household,display_name:memberName.trim(),relationship:"other",
  }).select("id").single();
  busy.current=false;setSaving(false);
  if(result.error||!result.data){setError("Aile üyesi ekleme yetkisi bulunmuyor.");return;}
  setPerson(result.data.id);setMemberName("");setRevision(x=>x+1);
 }
 async function assign(){
  if(!selectedId||!household||!person||busy.current)return;
  busy.current=true;setError("");setNotice("");
  const res=await db.from("family_vehicle_beneficiaries").upsert({
   company_id:companyId,vehicle_id:selectedId,household_id:household,person_id:person,
  },{onConflict:"vehicle_id"}).select("vehicle_id").single();
  busy.current=false;setSaving(false);
  if(res.error||!res.data){setError("Maliyet sahibi eşleştirilemedi; şirket ve aile yetkilerini kontrol edin.");return;}
  setNotice("MTV ve yakıt/şarj giderleri seçilen aile üyesinin maliyet raporunda görünecek.");
  setRevision(x=>x+1);
 }
 async function createMTV(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!selectedId||busy.current)return;
  if(!window.confirm("Bu tutarı GİB’den kontrol ettiğinizi ve iki taksit planını açmayı onaylıyor musunuz?"))return;
  busy.current=true;setError("");setNotice("");
  try{
   const amount=sqlAmount(annualTax);
   const r=await db.rpc("register_vehicle_mtv",{
    p_company_id:companyId,p_vehicle_id:selectedId,p_tax_year:Number(taxYear),
    p_annual_amount:amount,
   });
   if(r.error)throw Error("MTV planı açılamadı. Bu yılın taksitleri önceden kayıtlı olabilir.");
   setNotice("Resmî kaynaktan doğruladığınız yıllık tutar iki taksit olarak planlandı.");
   setRevision(x=>x+1);
  }catch(e){setError(e instanceof Error?e.message:"MTV tutarı geçersiz.");}
  finally{busy.current=false;setSaving(false);}
 }
 async function markPaid(m:MTV){
  if(busy.current||m.status==="paid"||!window.confirm(m.tax_year+" MTV "+m.installment+". taksitinin ödendiğini kaydetmek istiyor musunuz?"))return;
  busy.current=true;setError("");setNotice("");
  const res=await db.from("company_vehicle_mtv").update({status:"paid",paid_on:today()})
    .eq("company_id",companyId).eq("id",m.id).eq("status","planned").select("id").single();
  busy.current=false;setSaving(false);
  if(res.error||!res.data){setError("MTV taksiti güncellenemedi.");return;}
  setNotice("MTV "+m.installment+". taksit ödendi olarak kaydedildi; aile maliyet görünümüne yansıyacak.");
  setRevision(x=>x+1);
 }
 async function addCost(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy.current||!selected)return;
  const fd=new FormData(e.currentTarget),get=(x:string)=>String(fd.get(x)??"").trim();
  busy.current=true;setError("");setNotice("");
  try{
   const amount=sqlAmount(get("amount"));
   if(cents(amount)<=BigInt(0))throw Error("Tutar sıfırdan büyük olmalı.");
   const user=await db.auth.getUser();
   if(!user.data.user)throw Error("Oturum sona erdi.");
   const detail=["HGS","Muayene","Trafik cezası"].includes(get("expense_type"))?get("expense_type"):null;
   const r=await db.from("company_vehicle_expenses").insert({
    company_id:companyId,vehicle_id:selectedId,expense_date:get("expense_date"),
    expense_type:detail?"other":get("expense_type"),other_detail:detail,amount,currency:"TRY",
    quantity:get("quantity")?Number(get("quantity")):null,
    description:get("description"),recorded_by:user.data.user.id,
   }).select("id").single();
   if(r.error||!r.data)throw Error("Masraf kaydedilemedi.");
   setNotice("Araç gideri kaydedildi. Aile maliyet sahibi tanımlıysa aile raporuna otomatik yansıyacak.");
   setRevision(x=>x+1);e.currentTarget.reset();
  }catch(e){setError(e instanceof Error?e.message:"Gider kaydı başarısız.");}
  finally{busy.current=false;setSaving(false);}
 }
 return <div className="space-y-5 text-white">
  <div className="rounded-xl bg-[#111E31] p-5">
   <h2 className="text-xl font-bold text-[#B99755]">ERP Araç Yönetimi</h2>
   <p className="mt-2 text-sm text-slate-300">Ruhsat sahibi, kullanıcı, yakıt türü, sigorta, kasko, MTV ve yakıt/şarj masrafları tek araç kartında. Şirket verileri aile muhasebesine kopyalanmaz.</p>
  </div>
  {!!expiring.length&&<div className="rounded-xl border border-amber-600 bg-[#111E31] p-4">
   <h3 className="font-semibold text-amber-300">30 gün içinde biten veya bitmiş poliçeler</h3>
   {expiring.map((x,i)=><p key={i} className="mt-1 text-sm">{x.v.plate} · {x.type} · {x.date}</p>)}
  </div>}
  {!ready&&<p className="rounded-xl bg-[#111E31] p-4 text-sm">{error||"Araç bilgileri yükleniyor…"}</p>}
  {ready&&<>
   <div className="rounded-xl bg-[#111E31] p-5">
    <Field label="Kayıtlı araç">{<select className={input} value={selectedId} onChange={e=>chooseVehicle(e.target.value)}>
     <option value="">Araç seçin</option>
     {vehicles.map(v=><option key={v.id} value={v.id}>{v.plate} · {v.brand} {v.model} ({v.model_year})</option>)}
    </select>}</Field>
    {!!selected&&<div className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
     <p>{[selected.vehicle_category,selected.model_series,selected.trim_package,selected.transmission,selected.body_style,selected.paint_color].filter(Boolean).join(" · ")}</p>
     {selected.odometer_km!=null&&<p>Kayıt kilometresi · {selected.odometer_km.toLocaleString("tr-TR")} km</p>}
     <p>Ruhsat sahibi: <strong>{selected.license_holder}</strong></p>
     <p>Kullanan: <strong>{selected.used_by_name||"—"}</strong></p>
     <p>Yakıt: <strong>{fuelLabels[selected.fuel_type]}</strong></p>
     <p>Trafik sigortası bitişi: {selected.traffic_policy_end||"—"}</p>
     <p>Kasko bitişi: {selected.casco_policy_end||"—"}</p>
    </div>}
   </div>
   {canWrite&&<form className="grid gap-3 rounded-xl bg-[#111E31] p-5 md:grid-cols-2 xl:grid-cols-3"
     onSubmit={e=>{void saveVehicle(e);}}>
    <h3 className="text-lg font-semibold text-[#B99755] md:col-span-2 xl:col-span-3">Yeni araç ekle</h3>
    <Field label="Araç kategorisi"><select className={input} name="vehicle_category"><option value="">Seçin</option>
     {["Otomobil","Arazi / SUV","Hafif ticari","Ağır ticari","Motosiklet","İş makinesi","Diğer"].map(v=><option key={v}>{v}</option>)}</select></Field>
    <Field label="Marka *"><select className={input} value={brand} onChange={e=>{setBrand(e.target.value);setModel("");setYear("");setSeries("");}} required>
     <option value="">Marka seçin</option>{VEHICLE_BRANDS.map(x=><option key={x}>{x}</option>)}</select></Field>
    <Field label="Model *"><select className={input} value={model} onChange={e=>{setModel(e.target.value);setYear("");setSeries("");}} disabled={!brand} required>
     <option value="">Model seçin</option>{(VEHICLE_MODELS[brand]??[]).map(x=><option key={x}>{x}</option>)}</select></Field>
    <Field label="Model yılı *"><select className={input} value={year} onChange={e=>{setYear(e.target.value);setSeries("")}} disabled={!model} required>
     <option value="">Yıl seçin</option>{VEHICLE_YEARS.map(x=><option key={x} value={x}>{x}</option>)}</select></Field>
    <Field label="Seri · şirket kataloğu"><input className={input} disabled={!year} value={series} onChange={e=>setSeries(e.target.value)} maxLength={80} list="series"/>
     <datalist id="series">{seriesList.map(v=><option key={v} value={v??""}/>)}</datalist></Field>
    <Field label="Donanım paketi"><input key={brand+model+year+series} className={input} disabled={!series.trim()} name="trim_package" maxLength={100} list="trims"/>
     <datalist id="trims">{trims.map(v=><option key={v} value={v??""}/>)}</datalist></Field>
    <Field label="Vites"><select className={input} name="transmission"><option value="">Seçin</option><option>Manuel</option><option>Otomatik</option><option>Yarı otomatik</option></select></Field>
    <Field label="Kasa tipi"><select className={input} name="body_style"><option value="">Seçin</option>
     {["Sedan","Hatchback","SUV","Station wagon","Coupe","Cabrio","Pick-up","Panelvan","Minibüs","Kamyon","Diğer"].map(v=><option key={v}>{v}</option>)}</select></Field>
    <Field label="Renk"><input name="paint_color" className={input} maxLength={50}/></Field>
    <Field label="Kilometre"><input type="number" min={0} max={9999999} name="odometer_km" className={input}/></Field>
    <Field label="Plaka *"><input className={input} name="plate" minLength={4} maxLength={24} required placeholder="34 ABC 123"/></Field>
    <Field label="Ruhsat sahibi *"><input className={input} name="license_holder" minLength={2} maxLength={160} required/></Field>
    <Field label="Kullanan kişi"><input className={input} name="used_by_name" maxLength={160}/></Field>
    <Field label="Yakıt türü *"><select className={input} value={fuel} onChange={e=>setFuel(e.target.value as Fuel)}>
     {Object.entries(fuelLabels).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></Field>
    <Field label="Motor hacmi (cm³)"><input className={input} name="engine_cc" type="number" min={1} max={20000}/></Field>
    <Field label="Elektrik motor gücü (kW)"><input className={input} name="electric_kw" type="number" min={1} step="0.01"/></Field>
    <Field label="İlk tescil tarihi"><input className={input} name="first_registration" type="date"/></Field>
    <Field label="MTV vergi matrahına esas taşıt değeri (varsa)"><input className={input} name="tax_base_value" inputMode="decimal"/></Field>
    <Field label="Trafik sigorta şirketi"><input className={input} name="insurance_company" maxLength={160}/></Field>
    <Field label="Trafik poliçe no"><input className={input} name="traffic_policy_number" maxLength={120}/></Field>
    <Field label="Trafik sigorta başlangıcı"><input className={input} name="traffic_policy_start" type="date"/></Field>
    <Field label="Trafik sigorta bitişi"><input className={input} name="traffic_policy_end" type="date"/></Field>
    <Field label="Kasko şirketi"><input className={input} name="casco_company" maxLength={160}/></Field>
    <Field label="Kasko poliçe no"><input className={input} name="casco_policy_number" maxLength={120}/></Field>
    <Field label="Kasko başlangıcı"><input className={input} name="casco_policy_start" type="date"/></Field>
    <Field label="Kasko bitişi"><input className={input} name="casco_policy_end" type="date"/></Field>
    <Field label="Not"><input className={input} name="notes" maxLength={600}/></Field>
    <div className="md:col-span-2 xl:col-span-3"><button className={button} disabled={saving}>Araç kaydını oluştur</button></div>
   </form>}
   {!!selected&&<div className="grid gap-4 lg:grid-cols-2">
    <section className="space-y-3 rounded-xl bg-[#111E31] p-5">
     <h3 className="font-semibold text-[#B99755]">MTV · Ocak / Temmuz</h3>
     <p className="text-xs text-slate-300">MTV tutarı yalnız model yılıyla kesinleşmez. GİB&apos;deki tutarı doğrulayıp yıllık toplamı bir kez girin. Bu alan GİB&apos;e bağlı değildir.</p>
     <a className="inline-block rounded border px-3 py-2 text-xs underline" href="https://dijital.gib.gov.tr/" target="_blank" rel="noopener noreferrer">GİB Dijital Vergi Dairesinde kontrol et</a>
     {canWrite&&<form className="flex flex-wrap items-end gap-2" onSubmit={e=>{void createMTV(e);}}>
      <Field label="Vergi yılı"><input className={input} type="number" min={2020} max={2100} value={taxYear} onChange={e=>setTaxYear(e.target.value)} required/></Field>
      <Field label="GİB’den doğrulanan yıllık MTV (TL)"><input className={input} inputMode="decimal" value={annualTax} onChange={e=>setAnnualTax(e.target.value)} required/></Field>
      <button className={button}>İki taksiti oluştur</button>
     </form>}
     {installments.map(m=><div key={m.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-3 text-sm">
      <div>{m.tax_year} · {m.installment}. taksit · {m.due_date}<br/>
       <strong>{valueMoney(String(m.amount))}</strong><span className="ml-2">{m.status==="paid"?"Ödendi":"Ödenmedi"}</span>
      </div>
      {m.status==="planned"&&canWrite&&<button className="rounded border px-3 py-1 text-xs"
       onClick={()=>{void markPaid(m);}}>Ödendi olarak işaretle</button>}
     </div>)}
    </section>
    <section className="space-y-3 rounded-xl bg-[#111E31] p-5">
     <h3 className="font-semibold text-[#B99755]">Yakıt / şarj ve bakım giderleri</h3>
     {canWrite&&<form className="grid gap-2" onSubmit={e=>{void addCost(e);}}>
      <Field label="Gider türü"><select className={input} name="expense_type">
       {fuelOptions.map(x=><option key={x} value={x}>{x==="charging"?"Elektrikli şarj":fuelLabels[x as Fuel]}</option>)}
       <option value="maintenance">Bakım / onarım</option>
       <option value="traffic_insurance">Trafik sigortası primi</option>
       <option value="casco">Kasko primi</option>
       <option>HGS</option><option>Muayene</option><option>Trafik cezası</option>
       <option value="other">Diğer gider</option>
      </select></Field>
      <Field label="Tarih"><input className={input} type="date" name="expense_date" defaultValue={today()} required/></Field>
      <Field label="Tutar (TL)"><input className={input} name="amount" inputMode="decimal" required/></Field>
      <Field label="Litre / kWh (isteğe bağlı)"><input className={input} name="quantity" type="number" min={0.001} step="0.001"/></Field>
      <Field label="Açıklama"><input className={input} name="description" maxLength={400}/></Field>
      <button className={button}>Gider kaydet</button>
     </form>}
     {vehicleCosts.slice(0,15).map(c=><p className="border-t py-2 text-sm" key={c.id}>{c.expense_date} · {c.other_detail??c.expense_type} · {valueMoney(String(c.amount),c.currency)}</p>)}
     {!vehicleCosts.length&&<p className="text-sm text-slate-400">Gider kaydı yok.</p>}
    </section>
   </div>}
   <CompanyVehicleInvoiceMatching companyId={companyId} vehicles={vehicles} canWrite={canWrite} onChanged={()=>setRevision(x=>x+1)}/>
   {showFamily&&!!selected&&<section className="space-y-3 rounded-xl bg-[#111E31] p-5">
    <h3 className="font-semibold text-[#B99755]">Araç giderleri ailede kime ait?</h3>
    <p className="text-xs text-slate-300">Bu bağlantı aile üyesinin maliyet raporunda gösterim içindir; şirket muhasebesinde ikinci gider oluşturmaz.</p>
    <div className="grid gap-3 sm:grid-cols-2">
     <Field label="Aile"><select className={input} value={household} onChange={e=>{setHousehold(e.target.value);setPerson("");}}>
      <option value="">Aile seçin</option>{families.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}
     </select></Field>
     <Field label="Giderin ait olduğu kişi"><select className={input} value={person} onChange={e=>setPerson(e.target.value)}>
      <option value="">Kişi seçin</option>{members.map(p=><option key={p.id} value={p.id}>{p.display_name}</option>)}
     </select></Field>
    </div>
    {household&&!members.length&&<div className="flex flex-wrap gap-2">
     <input className={input} value={memberName} onChange={e=>setMemberName(e.target.value)} placeholder="Yeni aile üyesi adı"/>
     <button type="button" className={button} onClick={()=>{void addMember();}}>Üyeyi ekle</button>
    </div>}
    {assignment&&<p className="text-xs">Mevcut kişi: {people.find(p=>p.id===assignment.person_id)?.display_name??"Kayıtlı aile üyesi"}</p>}
    {canWrite&&<button type="button" className={button} disabled={!person||!household} onClick={()=>{void assign();}}>Maliyet sahibini kaydet</button>}
   </section>}
  </>}
  {!!error&&<p role="alert" className="rounded border border-red-500 p-3 text-red-300">{error}</p>}
  {!!notice&&<p role="status" className="rounded border border-green-500 p-3 text-green-300">{notice}</p>}
 </div>;
}
