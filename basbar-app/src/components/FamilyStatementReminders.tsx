"use client";
import {useEffect,useState} from "react";
import {createClient} from "../lib/supabase/client";
import {statementDueStatus,type StatementReceipt} from "../lib/family-statement-reminders";

type Account={id:string;label:string;kind:string;is_active:boolean;owner_person_id:string|null;statement_cycle_months:number};
type Person={id:string;display_name:string};
const date=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
export default function FamilyStatementReminders({
 householdId,accounts,people,refresh,
}:{
 householdId:string;accounts:Account[];people:Person[];refresh:number;
}){
 const [db]=useState(createClient);
 const [receipts,setReceipts]=useState<StatementReceipt[]>([]);
 const [ready,setReady]=useState(false);
 const [error,setError]=useState("");
 useEffect(()=>{
  let active=true;
  async function load(){
   setReady(false);setError("");
   const r=await db.from("family_statement_submissions")
    .select("account_id,period_start,period_end,submitted_at")
    .eq("household_id",householdId).order("period_end",{ascending:false}).limit(5001);
   if(!active)return;
   if(r.error||(r.data?.length??0)>5000){
    setError("Ekstre yükleme durumları eksiksiz okunamadı. Yanlış 'tamamlandı' bilgisi gösterilmiyor.");
   }else {setReceipts((r.data??[]) as StatementReceipt[]);setReady(true);}
  }
  void load();return()=>{active=false;};
 },[db,householdId,refresh]);
 const now=date();
 const rows=accounts.filter(a=>a.is_active&&(a.kind==="bank"||a.kind==="credit_card"))
   .map(a=>({account:a,
    status:statementDueStatus({...a,kind:a.kind as "bank"|"credit_card",
      statement_cycle_months:a.statement_cycle_months===3?3:1},receipts,now),
    owner:people.find(p=>p.id===a.owner_person_id)?.display_name??"Sahibi belirtilmedi"}));
 const alerts=rows.filter(x=>x.status.status!=="scheduled");
 return <section className="space-y-3 rounded-xl border bg-white p-4">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <h3 className="text-lg font-semibold">Banka hareketi ve kredi kartı ekstresi hatırlatmaları</h3>
   {ready&&<strong className={alerts.length?"text-amber-800":"text-green-700"}>{alerts.length} uyarı</strong>}
  </div>
  <p className="text-xs text-slate-600">
   İlgili kişiye ait hesap/kart için 1 veya 3 aylık CSV ekstreleri elle yüklenir.
   Geciken ve henüz hiç yüklenmemiş ekstreler burada işaretlenir. Hatırlatmalar
   ERP ekranındadır; banka hesabına bağlanılmaz ve mesaj otomatik gönderilmez.
  </p>
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {!ready&&!error&&<p role="status" className="text-sm">Ekstre takibi yükleniyor…</p>}
  {ready&&<div className="overflow-x-auto">
   <table className="w-full min-w-[43rem] text-left text-sm">
    <thead><tr>{["İlgili kişi","Banka / kart","Yükleme sıklığı","Son kapsanan dönem","Sonraki kontrol","Durum"].map(x=><th key={x} className="p-2">{x}</th>)}</tr></thead>
    <tbody>{rows.map(({account,owner,status})=><tr key={account.id} className="border-t">
     <td className="p-2">{owner}</td>
     <td className="p-2">{account.label}</td>
     <td className="p-2">{account.statement_cycle_months===3?"3 ay":"1 ay"}</td>
     <td className="p-2">{status.last_period_end??"Henüz yüklenmedi"}</td>
     <td className="p-2">{status.next_due_date}</td>
     <td className={"p-2 font-semibold "+(status.status==="scheduled"?"text-green-700":"text-amber-800")}>
      {status.status==="missing"?"İlk ekstreyi yükle":status.status==="overdue"?"Ekstre gecikti":"Takipte"}
     </td>
    </tr>)}</tbody>
   </table>
   {!rows.length&&<p className="p-3 text-sm text-slate-500">Kayıtlı banka veya kredi kartı hesabı bulunmuyor.</p>}
  </div>}
 </section>;
}
