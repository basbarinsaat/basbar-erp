"use client";
import {useEffect,useState,type FormEvent} from "react";
import {createClient} from "../lib/supabase/client";
import {sqlAmount,cents,formatMoney,type FamilyCurrency} from "../lib/family-finance";
type MatchStatus="matched"|"unmatched"|"ambiguous"|"unclassified";
type InvoiceLine={id:string;invoice_external_id:string;line_external_id:string;
 invoice_date:string;item_name:string;invoice_plate_raw:string;resolved_plate:string|null;
 amount:string;currency:FamilyCurrency;status:MatchStatus;vehicle_id:string|null};
type Vehicle={id:string;plate:string;brand:string;model:string};
type Rule={product_code:string;cost_kind:string};
const input="w-full rounded-lg border border-slate-700 bg-[#0B1424] p-2.5 text-sm text-white";
const button="rounded bg-[#B99755] px-4 py-2 text-sm font-semibold text-[#0B1424] disabled:opacity-50";
const statuses:Record<MatchStatus,string>={
 matched:"Araç maliyetine işlendi",unmatched:"Plaka eşleşmedi",
 ambiguous:"Birden fazla / çelişkili plaka",unclassified:"Ürün sınıflandırılmamış",
};
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
export default function CompanyVehicleInvoiceMatching({
 companyId,vehicles,canWrite,onChanged,
}:{companyId:string;vehicles:Vehicle[];canWrite:boolean;onChanged:()=>void}){
 const [db]=useState(createClient);
 const [lines,setLines]=useState<InvoiceLine[]>([]);
 const [rules,setRules]=useState<Rule[]>([]);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [ready,setReady]=useState(false);
 const [saving,setSaving]=useState(false);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  let active=true;
  async function load(){
   setReady(false);setError("");
   const [a,b]=await Promise.all([
    db.from("company_vehicle_invoice_lines").select("id,invoice_external_id,line_external_id,invoice_date,item_name,invoice_plate_raw,resolved_plate,amount::text,currency,status,vehicle_id")
      .eq("company_id",companyId).order("invoice_date",{ascending:false}).limit(1001),
    db.from("company_vehicle_item_mappings").select("product_code,cost_kind")
      .eq("company_id",companyId).limit(501),
   ]);
   if(!active)return;
   if(a.error||b.error||(a.data?.length??0)>1000||(b.data?.length??0)>500){
    setError("Fatura eşleştirme kayıtları tam yüklenemedi.");return;
   }
   setLines((a.data??[]) as InvoiceLine[]);
   setRules((b.data??[]) as Rule[]);
   setReady(true);
  }
  void load();return()=>{active=false;};
 },[db,companyId,revision]);
 async function addRule(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!canWrite||saving)return;setSaving(true);setError("");setNotice("");
  const fd=new FormData(e.currentTarget);
  const code=String(fd.get("product_code")??"").trim();
  const kind=String(fd.get("cost_kind")??"");
  try{
   if(!code||code.length>100)throw Error("Stok/hizmet kodu gerekli.");
   const r=await db.from("company_vehicle_item_mappings").upsert({
    company_id:companyId,product_code:code,cost_kind:kind,
   },{onConflict:"company_id,product_code"}).select("product_code").single();
   if(r.error||!r.data)throw Error("Eşleştirme kuralı kaydedilemedi.");
   setNotice("Stok kodu araç maliyet türüne bağlandı. Önceki faturalar otomatik değiştirilmedi.");
   setRevision(v=>v+1);
  }catch(e){setError(e instanceof Error?e.message:"İşlem başarısız.");}
  finally{setSaving(false);}
 }
 async function importLine(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!canWrite||saving)return;
  setSaving(true);setError("");setNotice("");
  const form=e.currentTarget,fd=new FormData(form),get=(key:string)=>String(fd.get(key)??"").trim();
  try{
   const amount=sqlAmount(get("amount"));
   if(cents(amount)<=BigInt(0))throw Error("Fatura satır tutarı sıfırdan büyük olmalı.");
   const r=await db.rpc("register_vehicle_invoice_line",{
    p_company_id:companyId,p_invoice_id:get("invoice_id"),p_line_id:get("line_id"),
    p_invoice_date:get("invoice_date"),p_supplier:get("supplier"),
    p_item_code:get("item_code"),p_item_name:get("item_name"),
    p_description:get("description"),p_invoice_plate:get("plate"),
    p_amount:amount,p_currency:get("currency"),
    p_quantity:get("quantity")?Number(get("quantity")):null,
   });
   if(r.error||!Array.isArray(r.data)||!r.data[0])throw Error("Fatura satırı kaydedilemedi.");
   const response=r.data[0] as {result_status:MatchStatus};
   const summary=statuses[response.result_status]??"İnceleme gerekiyor";
   setNotice(summary+(response.result_status==="matched"
    ?" — Tek araç maliyet kaydı oluşturuldu; ikinci kez girilmez."
    :" — Yanlış araca gider yazılmadı, inceleme listesinde bekliyor."));
   setRevision(v=>v+1);onChanged();form.reset();
  }catch(e){setError(e instanceof Error?e.message:"Fatura aktarımı başarısız.");}
  finally{setSaving(false);}
 }
 return <section className="space-y-4 rounded-xl bg-[#111E31] p-5">
  <h3 className="text-lg font-semibold text-[#B99755]">Paraşüt Faturası → Araç Maliyeti</h3>
  <p className="text-sm text-slate-300">
   Araç Şarj stok/hizmet kalemini tanımlayın. Gelen faturanın plakasını,
   aynı şirketin araçları arasında tam eşleştiren sistem şarj bedelini ilgili araca
   <strong> bir defa</strong> işler. Tekrar aktarılan fatura ikinci maliyet üretmez.
  </p>
  <p className="rounded border border-amber-700 p-3 text-xs text-amber-200">
   Paraşüt API bağlantısı henüz aktif değil. Bu form, fatura satırlarını kontrollü aktarmak
   içindir; otomatik banka ödemesi veya resmî fatura doğrulaması değildir.
   API bağlantısı açıldığında aynı eşleştirme kuralları kullanılacak.
  </p>
  {canWrite&&<form onSubmit={e=>{void addRule(e);}} className="flex flex-wrap items-end gap-2">
   <label className="grid gap-1 text-sm">Paraşüt ürün/hizmet kodu
    <input className={input} name="product_code" placeholder="Örn. ARAC_SARJ" required maxLength={100}/>
   </label>
   <label className="grid gap-1 text-sm">Araç maliyet türü
    <select className={input} name="cost_kind" defaultValue="charging">
     <option value="charging">Elektrikli araç şarjı</option>
     <option value="petrol">Benzin</option><option value="diesel">Dizel</option>
     <option value="lpg">LPG</option>
    </select>
   </label>
   <button className={button} type="submit" disabled={saving}>Stok/hizmet kodunu eşleştir</button>
  </form>}
  <div className="text-xs text-slate-300">{rules.length
   ?rules.map(x=>x.product_code+" → "+x.cost_kind).join(" · ")
   :"Henüz özel stok kodu tanımlanmadı. “Araç Şarj” adı yerleşik olarak tanınır."}</div>
  {canWrite&&<form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={e=>{void importLine(e);}}>
   <h4 className="font-semibold text-[#B99755] sm:col-span-2 lg:col-span-3">Gelen fatura satırı ekle / dene</h4>
   <label className="grid gap-1 text-sm">Fatura benzersiz ID/numarası
    <input className={input} name="invoice_id" required maxLength={120}/>
   </label>
   <label className="grid gap-1 text-sm">Fatura satır kimliği
    <input className={input} name="line_id" required maxLength={120} placeholder="Örn. 1"/>
   </label>
   <label className="grid gap-1 text-sm">Fatura tarihi
    <input className={input} name="invoice_date" type="date" required defaultValue={today()}/>
   </label>
   <label className="grid gap-1 text-sm">Tedarikçi
    <input className={input} name="supplier" maxLength={160} defaultValue="Trugo"/>
   </label>
   <label className="grid gap-1 text-sm">Stok/hizmet kodu
    <input className={input} name="item_code" maxLength={100} placeholder="ARAC_SARJ"/>
   </label>
   <label className="grid gap-1 text-sm">Stok/hizmet kalemi
    <input className={input} name="item_name" required maxLength={180} defaultValue="Araç Şarj"/>
   </label>
   <label className="grid gap-1 text-sm">Faturada yazan plaka
    <input className={input} name="plate" maxLength={32} placeholder="34 ABC 123"/>
   </label>
   <label className="grid gap-1 text-sm">Satır tutarı (vergiler dahil gerçek maliyet)
    <input className={input} name="amount" required inputMode="decimal"/>
   </label>
   <label className="grid gap-1 text-sm">Para birimi
    <select className={input} name="currency"><option value="TRY">TRY</option><option value="EUR">EUR</option><option value="USD">USD</option></select>
   </label>
   <label className="grid gap-1 text-sm">Elektrik tüketimi kWh (varsa)
    <input className={input} name="quantity" type="number" min={0.001} step={0.001}/>
   </label>
   <label className="grid gap-1 text-sm sm:col-span-2">Satır / fatura açıklaması
    <input className={input} name="description" maxLength={800} placeholder="Plaka: 34 ABC 123"/>
   </label>
   <div className="sm:col-span-2 lg:col-span-3">
    <button className={button} type="submit" disabled={saving}>Satırı plakaya göre eşleştir</button>
   </div>
  </form>}
  {!ready?<p className="text-sm">{error||"Fatura eşleştirmeleri yükleniyor…"}</p>:<>
   <h4 className="font-semibold">Fatura eşleştirme durumu</h4>
   <div className="max-h-80 overflow-auto">
    {lines.slice(0,60).map(l=><div key={l.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-700 py-3 text-sm">
     <div><strong>{l.invoice_external_id}</strong> / {l.line_external_id} · {l.item_name}
      <span className="block text-xs text-slate-300">{l.invoice_date} · {l.invoice_plate_raw||l.resolved_plate||"Plaka yok"}</span>
     </div>
     <span>{valueMoney(l.amount,l.currency)}</span>
     <span className={l.status==="matched"?"text-emerald-300":"text-amber-300"}>
      {statuses[l.status]}{l.vehicle_id?" · "+(vehicles.find(v=>v.id===l.vehicle_id)?.plate??""):""}
     </span>
    </div>)}
    {!lines.length&&<p className="py-3 text-sm text-slate-400">Henüz araç maliyetine eşleştirilmiş fatura yok.</p>}
   </div>
  </>}
  {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
  {notice&&<p role="status" className="text-sm text-emerald-300">{notice}</p>}
 </section>;
}
function valueMoney(s:string,c:FamilyCurrency){
 try{return formatMoney(cents(String(s)),c);}catch{return "—";}
}
