"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "../lib/supabase/client";
import { buildFamilyBillCalendar, summarizeBillAlerts, type Settlement } from "../lib/family-bills";
import { exportFamilyBillIcs } from "../lib/family-ical";
import { cents, formatMoney, type FamilyCurrency, type FamilyObligation } from "../lib/family-finance";

type Obligation=FamilyObligation & {category:string;provider:string};
type Expense={id:string;obligation_id:string|null;kind:string;currency:FamilyCurrency;
  amount:string;occurred_on:string;reverses_transaction_id?:string|null};
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
const field="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const statusLabels={overdue:"Gecikmiş",upcoming:"Yaklaşıyor",later:"Sonraki vade",paid:"Ödendi"} as const;
export default function FamilyBillCenter({
 householdId,userId,obligations,transactions,canWrite,
}:{
 householdId:string;userId:string;obligations:Obligation[];
 transactions:Expense[];canWrite:boolean;
}){
 const [db]=useState(createClient);
 const [settlements,setSettlements]=useState<Settlement[]>([]);
 const [daysBefore,setDaysBefore]=useState(7);
 const [enabled,setEnabled]=useState(true);
 const [ready,setReady]=useState(false);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const [selected,setSelected]=useState("");
 const [transaction,setTransaction]=useState("");
 const [confirmed,setConfirmed]=useState(false);
 const [version,setVersion]=useState(0);
 const busy=useRef(false);
 useEffect(()=>{
   let active=true;
   async function load(){
     try{
       const [s,p]=await Promise.all([
         db.from("family_bill_settlements")
           .select("id,household_id,obligation_id,due_date,transaction_id")
           .eq("household_id",householdId).is("voided_at",null).order("due_date",{ascending:false}).limit(5001),
         db.from("family_reminder_preferences").select("days_before,enabled")
           .eq("household_id",householdId).eq("user_id",userId).maybeSingle(),
       ]);
       if(!active)return;
       if(s.error||p.error||(s.data?.length??0)>5000)throw Error("Ödeme kanıtları yüklenemedi veya güvenli sınır aşıldı.");
       setSettlements((s.data??[]) as Settlement[]);
       if(p.data){setDaysBefore(p.data.days_before);setEnabled(p.data.enabled);}
       setReady(true);setError("");
     }catch{if(active){setReady(false);setError("Ödeme işaretleri yüklenemedi. Eksik rapor gösterilmiyor.");}}
   }
   void load();return()=>{active=false;};
 },[db,householdId,userId,version]);
 const calendar=useMemo(()=>{
   if(!ready)return null;
   try{return buildFamilyBillCalendar(obligations,settlements,householdId,today(),enabled?daysBefore:0,60);}
   catch{return null;}
 },[ready,obligations,settlements,householdId,enabled,daysBefore]);
 const alerts=calendar?summarizeBillAlerts(calendar):null;
 const shown=calendar ? [
   ...calendar.filter(x=>x.status==="overdue")
     .sort((a,b)=>b.due_date.localeCompare(a.due_date)).slice(0,20),
   ...calendar.filter(x=>x.status==="upcoming").slice(0,20),
 ] : [];
 const selectedItem=calendar?.find(x=>x.obligation_id+":"+x.due_date===selected);
 const reversals=new Set(transactions.filter(t=>t.reverses_transaction_id).map(t=>t.reverses_transaction_id));
 const expenses=transactions.filter(t=>selectedItem&&t.kind==="expense"&&
   t.obligation_id===selectedItem.obligation_id&&t.currency===selectedItem.currency&&
   !t.reverses_transaction_id&&!reversals.has(t.id)&&
   !settlements.some(x=>x.transaction_id===t.id));
 function downloadCalendar() {
   if(!ready)return;
   try {
     const rows=buildFamilyBillCalendar(obligations,settlements,householdId,today(),daysBefore,366)
       .filter(x=>x.due_date>=today());
     const text=exportFamilyBillIcs(rows,new Date(),Math.min(daysBefore,60));
     const url=URL.createObjectURL(new Blob([text],{type:"text/calendar;charset=utf-8"}));
     const a=document.createElement("a");
     a.href=url;a.download="aile-odeme-takvimi.ics";
     document.body.appendChild(a);a.click();a.remove();
     URL.revokeObjectURL(url);
     setMessage("12 aylık ödeme takvimi indirildi. Telefon veya takvim uygulamanıza içe aktararak hatırlatma alabilirsiniz.");
   }catch{setError("Takvim dosyası oluşturulamadı; vade kayıtlarını kontrol edin.");}
 }
 async function savePreference(){
   if(busy.current)return;
   busy.current=true;setError("");
   try{
     const r=await db.from("family_reminder_preferences").upsert({
       household_id:householdId,user_id:userId,days_before:daysBefore,
       enabled,updated_at:new Date().toISOString(),
     },{onConflict:"household_id,user_id"});
     if(r.error)throw r.error;
     setMessage("Hatırlatma tercihi kaydedildi. Uyarılar ERP içinde görüntülenir.");
   }catch{setError("Hatırlatma ayarı kaydedilemedi.");}
   finally{busy.current=false;}
 }
 async function register(){
   if(busy.current||!selectedItem||!transaction||!confirmed||!canWrite)return;
   busy.current=true;setError("");setMessage("");
   try{
     const r=await db.rpc("register_family_bill_settlement",{
       p_household_id:householdId,p_obligation_id:selectedItem.obligation_id,
       p_due_date:selectedItem.due_date,p_transaction_id:transaction,
     });
     if(r.error||!r.data)throw Error("Ödeme kaydı kabul edilmedi.");
     setMessage("Bu dönemin ödemesi mevcut gider kaydıyla ilişkilendirildi. Banka teyidi değildir.");
     setSelected("");setTransaction("");setConfirmed(false);setVersion(n=>n+1);
   }catch{setError("Ödeme eşleştirilemedi. Aynı fatura dönemi veya işlem daha önce kullanılmış olabilir.");}
   finally{busy.current=false;}
 }
 return <section className="space-y-4 rounded-xl border bg-white p-5">
   <h2 className="text-lg font-semibold">Ödeme ve Hatırlatma Merkezi</h2>
   <p className="text-xs text-slate-600">
     Geciken ve yaklaşan elektrik, su, doğalgaz, internet, aidat, MTV,
     kasko, sigorta ve kredi vadeleri burada görünür.
     Bildirimler yalnız ERP ekranında görüntülenir; SMS, e-posta,
     banka talimatı ve kurum borcu sorgulaması otomatik değildir.
   </p>
   {!ready&&<p role="status">Vadeler ve ödeme kayıtları yükleniyor…</p>}
   {ready&&calendar&&<>
     <div className="flex flex-wrap gap-3 text-sm">
       <div className="rounded-lg border px-4 py-3"><strong className="text-lg text-red-800">{alerts?.overdue??0}</strong><p>Gecikmiş dönem</p></div>
       <div className="rounded-lg border px-4 py-3"><strong className="text-lg">{enabled?(alerts?.upcoming??0):"—"}</strong><p>Yaklaşan dönem</p></div>
     </div>
     <div className="flex flex-wrap items-end gap-3">
       <label className="grid gap-1 text-sm">Önceden uyarı süresi (gün)
         <input className={field} type="number" min={0} max={60} value={daysBefore}
           onChange={e=>setDaysBefore(Number(e.target.value))}/>
       </label>
       <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled}
         onChange={e=>setEnabled(e.target.checked)}/> ERP içi yaklaşan ödeme uyarısı</label>
       <button type="button" className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white"
         onClick={()=>{void savePreference();}}>Tercihi kaydet</button>
       <button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={downloadCalendar}>
         12 aylık takvimi indir (.ics)
       </button>
     </div>
     <div className="max-h-72 overflow-auto">
       {shown.map(x=><div key={x.obligation_id+":"+x.due_date}
         className="flex flex-wrap items-center justify-between gap-2 border-b py-3 text-sm">
         <span><strong>{x.label}</strong><span className="ml-2 text-xs text-slate-500">
           {x.due_date} · {statusLabels[x.status]}</span></span>
         <span>{x.expected_amount?formatMoney(cents(String(x.expected_amount)),x.currency):"Tutar girilmedi"}</span>
         {canWrite&&<button type="button" className="rounded border px-2 py-1 text-xs"
           onClick={()=>{setSelected(x.obligation_id+":"+x.due_date);setTransaction("");setConfirmed(false);}}>
           Giderle eşleştir
         </button>}
       </div>)}
       {!shown.length&&<p className="text-sm text-slate-500">Gecikmiş veya yakın vadeli açık ödeme bulunmuyor.</p>}
     </div>
     {selectedItem&&<div className="space-y-3 rounded-lg border p-3">
       <h3 className="font-semibold">{selectedItem.label} · {selectedItem.due_date}</h3>
       <p className="text-xs text-slate-600">Ödenmiş olarak işaretlemek için önce Gelir-gider bölümünde bu kurum ödemesine
         bağlanmış gerçek bir gider girilmiş olmalı. Kayıt değiştirilmez ve tekrar kullanılamaz.</p>
       <label className="grid gap-1 text-sm">İlgili gider
         <select className={field} value={transaction} onChange={e=>setTransaction(e.target.value)}>
           <option value="">Gider kaydı seçin</option>
           {expenses.map(t=><option key={t.id} value={t.id}>{t.occurred_on} · {formatMoney(cents(String(t.amount)),t.currency)}</option>)}
         </select>
       </label>
       <label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmed}
         onChange={e=>setConfirmed(e.target.checked)}/>
         Seçili giderin bu vade dönemi için ödendiğini kayıtlarıma göre onaylıyorum.
       </label>
       <button type="button" disabled={!transaction||!confirmed}
         className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
         onClick={()=>{void register();}}>Ödeme dönemini eşleştir</button>
       <button type="button" className="ml-2 rounded border px-3 py-2 text-sm"
         onClick={()=>setSelected("")}>Vazgeç</button>
     </div>}
   </>}
   {ready&&!calendar&&<p role="alert">Vade kayıtlarının bütünlüğü doğrulanamadı.</p>}
   {error&&<p role="alert" className="text-sm text-red-800">{error}</p>}
   {message&&<p role="status" className="text-sm text-green-800">{message}</p>}
 </section>;
}
