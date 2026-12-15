"use client";
import {useEffect,useState} from "react";
import {createClient} from "../lib/supabase/client";
import {cents,formatMoney,type FamilyCurrency} from "../lib/family-finance";
type RentRow={property_id:string;property_name:string;beneficiary_name:string;tenant_name:string|null;monthly_rent:string;currency:FamilyCurrency;posted_collections:string;contract_status:string};
type VehicleRow={vehicle_id:string;plate:string;beneficiary_name:string;expense_date:string;expense_type:string;amount:string;currency:FamilyCurrency;source:string};
function display(value:string,currency:FamilyCurrency){
 try{return formatMoney(cents(String(value)),currency);}catch{return "—";}
}
export default function FamilyERPAllocationOverview({
 householdId,month,
}:{householdId:string;month:string}){
 const [db]=useState(createClient);
 const [rents,setRents]=useState<RentRow[]>([]);
 const [vehicles,setVehicles]=useState<VehicleRow[]>([]);
 const [ready,setReady]=useState(false);
 const [error,setError]=useState("");
 useEffect(()=>{
  let active=true;
  async function load(){
   setReady(false);setError("");
   const from=month+"-01";
   const to=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).toISOString().slice(0,10);
   const [r,v]=await Promise.all([
    db.rpc("get_family_erp_rent_income",{p_household:householdId,p_month:from}),
    db.rpc("get_family_erp_vehicle_costs",{p_household:householdId,p_start:from,p_end:to}),
   ]);
   if(!active)return;
   if(r.error||v.error){setError("ERP kaynaklı kira gelirleri veya araç maliyetleri doğrulanamadı. Eksik toplam gösterilmiyor.");return;}
   if((r.data?.length??0)>1000||(v.data?.length??0)>5000){setError("Rapor kayıt sınırı aşıldı; eksik toplam gösterilmiyor.");return;}
   setRents((r.data??[]) as RentRow[]);setVehicles((v.data??[]) as VehicleRow[]);setReady(true);
  }
  void load();return()=>{active=false;};
 },[db,householdId,month]);
 const categories={petrol:"Benzin",diesel:"Dizel",charging:"Şarj",lpg:"LPG",mtv:"MTV",
  maintenance:"Bakım",casco:"Kasko",traffic_insurance:"Trafik sigortası",other:"Diğer"};
 return <section className="space-y-4 rounded-xl border bg-white p-5">
  <div>
   <h3 className="text-lg font-semibold">ERP kira gelirleri ve araç maliyetleri</h3>
   <p className="text-xs text-slate-600">Şirket ERP kayıtlarından salt-okunur yansıtılır. Aile hareketlerine ikinci bir gelir veya gider yazılmaz. Kira tahsilatı ve gider kaynakları ayrı gösterilir.</p>
  </div>
  {!ready&&<p role={error?"alert":"status"} className="text-sm text-slate-600">{error||"Kira gelirleri ve araç maliyetleri yükleniyor…"}</p>}
  {ready&&<>
   <div className="overflow-x-auto">
    <h4 className="font-semibold">Kira gelirleri</h4>
    <table className="w-full min-w-[36rem] text-left text-sm">
     <thead><tr>{["Gayrimenkul / kiracı","Gelir sahibi","Sözleşme kirası","Bu ay tahsil edilen"].map(x=><th className="p-2" key={x}>{x}</th>)}</tr></thead>
     <tbody>{rents.map(r=><tr key={r.property_id} className="border-t">
      <td className="p-2">{r.property_name}<span className="block text-xs text-slate-500">{r.tenant_name||"Kiracı yok"}</span></td>
      <td className="p-2">{r.beneficiary_name}</td>
      <td className="p-2">{display(r.monthly_rent,r.currency)}</td>
      <td className="p-2 font-medium">{r.contract_status==="draft"?"Taslak":display(r.posted_collections,r.currency)}</td>
     </tr>)}</tbody>
    </table>
    {!rents.length&&<p className="text-sm text-slate-500">Aileye atanmış kira geliri bulunmuyor.</p>}
   </div>
   <div className="overflow-x-auto">
    <h4 className="font-semibold">Araçların kullanıcıya ait maliyetleri</h4>
    <table className="w-full min-w-[36rem] text-left text-sm">
     <thead><tr>{["Plaka","Maliyet sahibi","Tür / tarih","Tutar"].map(x=><th className="p-2" key={x}>{x}</th>)}</tr></thead>
     <tbody>{vehicles.map((v,i)=><tr key={v.vehicle_id+":"+v.expense_date+":"+i} className="border-t">
      <td className="p-2">{v.plate}</td><td className="p-2">{v.beneficiary_name}</td>
      <td className="p-2">{categories[v.expense_type as keyof typeof categories]??v.expense_type} · {v.expense_date}</td>
      <td className="p-2">{display(v.amount,v.currency)}</td>
     </tr>)}</tbody>
    </table>
    {!vehicles.length&&<p className="text-sm text-slate-500">Aileye atanmış araç maliyeti bulunmuyor.</p>}
   </div>
  </>}
 </section>;
}
