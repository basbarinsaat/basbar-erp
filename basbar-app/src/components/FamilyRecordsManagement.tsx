"use client";
import { useRef, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
import { sqlAmount } from "../lib/family-finance";

type Person={id:string;display_name:string};
type Asset={id:string;label:string};
type Account={id:string;label:string;institution:string;credit_limit:string|null;statement_day:number|null;due_day:number|null;is_active:boolean;currency:string};
type Obligation={id:string;label:string;provider:string;reference_hint?:string;expected_amount:string|null;frequency:string;next_due_date:string;is_active:boolean;asset_id:string|null;account_id:string|null;currency:string};
type Records={people:Person[];assets:Asset[];accounts:Account[];obligations:Obligation[]};
type Table="family_accounts"|"family_obligations";
const classes="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
const frequencyNames={once:"Tek sefer",monthly:"Aylık",quarterly:"3 ayda bir",yearly:"Yıllık"};
export default function FamilyRecordsManagement({
 householdId,records,canWrite,onRefresh,
}:{householdId:string;records:Records;canWrite:boolean;onRefresh:()=>void}){
 const [db]=useState(createClient);
 const [table,setTable]=useState<Table>("family_accounts");
 const [selected,setSelected]=useState("");
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const busy=useRef(false);
 const rows=table==="family_accounts"?records.accounts:records.obligations;
 const item=rows.find(x=>x.id===selected);
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!canWrite||busy.current||!item)return;
  busy.current=true;setError("");setMessage("");
  const form=event.currentTarget,fd=new FormData(form);
  const get=(key:string)=>String(fd.get(key)??"").trim();
  const payload:Record<string,string|number|boolean|null>={label:get("label")};
  try{
   if(payload.label.length<2||payload.label.length>180)throw Error("Label invalid");
   if(table==="family_accounts"){
    payload.institution=get("institution");
    payload.credit_limit=get("credit_limit")?sqlAmount(get("credit_limit")):null;
    payload.statement_day=get("statement_day")?Number(get("statement_day")):null;
    payload.due_day=get("due_day")?Number(get("due_day")):null;
    payload.is_active=get("is_active")==="true";
   }else{
    payload.provider=get("provider");
    payload.reference_hint=get("reference_hint");
    payload.expected_amount=get("expected_amount")?sqlAmount(get("expected_amount")):null;
    payload.frequency=get("frequency");
    payload.next_due_date=get("next_due_date");
    payload.is_active=get("is_active")==="true";
    payload.asset_id=get("asset_id")||null;
    payload.account_id=get("account_id")||null;
   }
   const res=await db.from(table).update(payload)
    .eq("household_id",householdId).eq("id",selected).select("id").single();
   if(res.error||!res.data)throw Error("Update failed");
   setMessage("Kayıt güncellendi ve değişiklik geçmişe işlendi.");
   onRefresh();
  }catch{setError("Güncelleme başarısız. Ödeme hesabı, tutar veya tarihleri kontrol edin.");}
  finally{busy.current=false;}
 }
 return <section className="rounded-xl border bg-white p-5">
  <h2 className="text-xl font-semibold">Banka ve ödeme kayıtlarını düzenle</h2>
  <p className="mt-2 text-sm text-slate-600">
   Gayrimenkuller ve araçlar kendi bölümlerinde düzenlenir. Burada hesap ve ödeme kayıtları
   ayrı düzenlenir; aile bireyi seçmek gerekmez. İşlem geçmişi silinmez.
  </p>
  {!canWrite?<p className="mt-4 text-sm">Bu aile için düzenleme yetkiniz yok.</p>:<>
   <div className="mt-4 grid gap-3 sm:grid-cols-2">
    <label className="grid gap-1 text-sm">Kayıt türü
     <select className={classes} value={table} onChange={e=>{setTable(e.target.value as Table);setSelected("");}}>
      <option value="family_accounts">Banka ve kartlar</option>
      <option value="family_obligations">Ödeme takvimi</option>
     </select>
    </label>
    <label className="grid gap-1 text-sm">Düzenlenecek kayıt
     <select className={classes} value={selected} onChange={e=>setSelected(e.target.value)}>
      <option value="">Seçiniz</option>
      {rows.map(r=><option key={r.id} value={r.id}>{r.label}</option>)}
     </select>
    </label>
   </div>
   {item&&<form key={table+selected} onSubmit={e=>{void save(e);}}
    className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
    <label className="grid gap-1 text-sm">Adı
     <input name="label" required minLength={2} maxLength={180} className={classes} defaultValue={item.label}/>
    </label>
    {table==="family_accounts"?(()=>{
     const account=item as Account;
     return <>
      <label className="grid gap-1 text-sm">Banka / kurum
       <input name="institution" className={classes} defaultValue={account.institution} maxLength={160}/></label>
      <label className="grid gap-1 text-sm">Kart limiti ({account.currency})
       <input name="credit_limit" className={classes} inputMode="decimal" defaultValue={account.credit_limit??""}/></label>
      <label className="grid gap-1 text-sm">Ekstre günü
       <input type="number" name="statement_day" className={classes} min={1} max={28} defaultValue={account.statement_day??""}/></label>
      <label className="grid gap-1 text-sm">Son ödeme günü
       <input type="number" name="due_day" className={classes} min={1} max={28} defaultValue={account.due_day??""}/></label>
     </>;
    })():(()=>{
     const bill=item as Obligation;
     return <>
      <label className="grid gap-1 text-sm">Kurum
       <input name="provider" maxLength={160} className={classes} defaultValue={bill.provider}/></label>
      <label className="grid gap-1 text-sm">Kısa abonelik referansı
       <input name="reference_hint" maxLength={120} className={classes} defaultValue={bill.reference_hint??""}/></label>
      <label className="grid gap-1 text-sm">Beklenen tutar ({bill.currency})
       <input name="expected_amount" inputMode="decimal" className={classes} defaultValue={bill.expected_amount??""}/></label>
      <label className="grid gap-1 text-sm">Sıklık
       <select name="frequency" className={classes} defaultValue={bill.frequency}>
        {Object.entries(frequencyNames).map(([key,value])=><option key={key} value={key}>{value}</option>)}
       </select>
      </label>
      <label className="grid gap-1 text-sm">Sonraki ödeme tarihi
       <input name="next_due_date" type="date" required className={classes} defaultValue={bill.next_due_date}/></label>
      <label className="grid gap-1 text-sm">İlgili gayrimenkul/araç (isteğe bağlı)
       <select name="asset_id" className={classes} defaultValue={bill.asset_id??""}>
        <option value="">Yok</option>
        {records.assets.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}
       </select>
      </label>
      <label className="grid gap-1 text-sm">Ödeme hesabı (isteğe bağlı)
       <select name="account_id" className={classes} defaultValue={bill.account_id??""}>
        <option value="">Belirtilmedi</option>
        {records.accounts.filter(x=>x.currency===bill.currency).map(x=><option key={x.id} value={x.id}>{x.label}</option>)}
       </select>
      </label>
     </>;
    })()}
    <label className="grid gap-1 text-sm">Durum
     <select name="is_active" className={classes} defaultValue={String(item.is_active)}>
      <option value="true">Aktif</option><option value="false">Pasif</option>
     </select>
    </label>
    <div className="sm:col-span-2 lg:col-span-3">
     <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Kaydet</button>
    </div>
   </form>}
  </>}
  {error&&<p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
  {message&&<p role="status" className="mt-3 text-sm text-green-700">{message}</p>}
 </section>;
}
