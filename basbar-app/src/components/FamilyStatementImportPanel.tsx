"use client";
import { useRef, useState, type ChangeEvent } from "react";
import { createClient } from "../lib/supabase/client";
import {
  parseFamilyStatementCsv, familyStatementKind, type FamilyStatementLine,
} from "../lib/family-statement";
import { formatMoney, type FamilyCurrency } from "../lib/family-finance";

type Account={owner_person_id?:string|null;id:string;kind:"cash"|"bank"|"credit_card"|"loan"|"other";label:string;currency:FamilyCurrency;is_active:boolean};
type Staged={account:Account;name:string;lines:FamilyStatementLine[]};
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
const input="rounded-lg border border-slate-300 px-3 py-2 text-sm";
function abs(n:bigint){return n<0?(-n):n;}
function sql(n:bigint){
 const a=abs(n);
 return (a/BigInt(100)).toString()+"."+(a%BigInt(100)).toString().padStart(2,"0");
}
async function stableRef(accountId:string,transactionId:string){
 const bytes=new TextEncoder().encode("FAMILY:"+accountId+":"+transactionId);
 const digest=await crypto.subtle.digest("SHA-256",bytes);
 return "FAM-"+Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");
}
export default function FamilyStatementImportPanel({
 householdId,userId,accounts,canWrite,onRefresh,
}:{
 householdId:string;userId:string;accounts:Account[];canWrite:boolean;onRefresh:()=>void;
}){
 const [db]=useState(createClient);
 const [accountId,setAccountId]=useState("");
 const [staged,setStaged]=useState<Staged|null>(null);
 const [cardPayments,mark]=useState<string[]>([]);
 const [approved,setApproved]=useState(false);
 const [cycle,setCycle]=useState<1|3>(1);
 const [period,setPeriod]=useState("");
 const [pendingReceipt,setPendingReceipt]=useState<{
  accountId:string;periodStart:string;periodEnd:string;refs:string[];cycle:1|3;
 }|null>(null);
 function coverage(){
   if(!/^\d{4}-\d{2}$/.test(period))throw Error("Ekstrenin kapsadığı ilk ayı seçin.");
   const start=period+"-01";
   const [y,m]=period.split("-").map(Number);
   if(m<1||m>12||y<2000)throw Error("Geçersiz ekstre dönemi");
   const end=new Date(Date.UTC(y,m-1+cycle,0)).toISOString().slice(0,10);
   if(end>today())throw Error("Gelecekte biten ekstre dönemini kapatamazsınız.");
   return {start,end};
 }
 async function confirmReceipt(p:{accountId:string;periodStart:string;periodEnd:string;refs:string[];cycle:1|3}){
  const result=await db.rpc("confirm_family_statement_import",{
   p_household_id:householdId,p_account_id:p.accountId,
   p_period_start:p.periodStart,p_period_end:p.periodEnd,
   p_external_refs:p.refs,p_cycle_months:p.cycle,
  });
  if(result.error||!result.data)throw Error("Hareketler kaydedildi fakat ekstre dönemi takip kaydı tamamlanamadı. Aynı CSV'yi tekrar yüklemeyin; aşağıdaki 'Dönemi doğrula' düğmesini kullanın.");
 }

 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const selectionVersion=useRef(0);
 const writeLock=useRef(false);
 const uncertain=useRef(false);
 const [uncertainState,setUncertainState]=useState(false);
 const usable=accounts.filter(a=>!a.owner_person_id&&a.is_active&&(a.kind==="bank"||a.kind==="credit_card"));
 const selected=usable.find(a=>a.id===accountId);
 const safeStaged=staged?.account.id===selected?.id&&staged?.account.currency===selected?.currency?staged:null;
 async function selectCsv(e:ChangeEvent<HTMLInputElement>){
   const file=e.currentTarget.files?.[0];
   e.currentTarget.value="";
   const request=++selectionVersion.current;
   setStaged(null);setApproved(false);setMessage("");setError("");
   if(!file||!selected)return;
   if(uncertain.current){
     setError("Önceki aktarımın sonucu belirsiz. Yeni CSV göndermeden önce gelir-gider kayıtlarını kontrol edin.");
     return;
   }
   try{
     if(file.size>1_000_000||file.size===0||!file.name.toLowerCase().endsWith(".csv")){
       throw new Error("Boş olmayan, en fazla 1 MB .csv dosyası seçin.");
     }
     const text=await file.text();
     if(selectionVersion.current!==request)return;
     const lines=parseFamilyStatementCsv(text,selected.currency,today());
     const {start,end}=coverage();
     if(lines.some(line=>line.date<start||line.date>end))
       throw Error("CSV işlemlerinin tamamı seçilen 1 veya 3 aylık dönemde olmalı.");
     mark([]);setStaged({account:selected,name:file.name,lines});
     setMessage(lines.length+" işlem yerel olarak doğrulandı; henüz aile veritabanına gönderilmedi.");
   }catch(cause){
     if(selectionVersion.current!==request)return;
     setError(cause instanceof Error?cause.message:"CSV dosyası okunamadı.");
   }
 }
 async function save(){
   if(!safeStaged||!approved||!canWrite||!userId||busy||writeLock.current||uncertain.current)return;
   writeLock.current=true;setBusy(true);setError("");setMessage("");
   try{
     const payload=await Promise.all(safeStaged.lines.map(async line=>({
       household_id:householdId,
       account_id:safeStaged.account.id,
       occurred_on:line.date,
       kind:cardPayments.includes(line.id)?"transfer_out":familyStatementKind(line.amountCents,safeStaged.account.kind as "bank"|"credit_card"),
       category:cardPayments.includes(line.id)?"Kart borcu ödemesi":line.category,
       description:line.description,
       amount:sql(line.amountCents),
       currency:line.currency,
       external_ref:await stableRef(safeStaged.account.id,line.id),
       recorded_by:userId,
     })));
     const {start,end}=coverage();
     if(safeStaged.lines.some(line=>line.date<start||line.date>end))
       throw Error("Seçilen ekstre dönemi ile hareket tarihleri uyuşmuyor.");
     // One PostgREST array insertion is transactional. A duplicate reference
     // rejects the whole batch. Unknown network acknowledgement is not retried.
     const r=await db.from("family_transactions").insert(payload)
       .select("id,external_ref");
     if(r.error){
       if(["23505","42501","23503","23514"].includes(r.error.code)){
         setError(r.error.code==="23505"
           ?"Dosyadaki işlemler daha önce kaydedilmiş olabilir. Tekrar aktarım yapılmadı."
           :"Hesap/şirket-aile yetkisi veya işlem alanı geçersiz. Kayıt reddedildi.");
         return;
       }
       uncertain.current=true;setUncertainState(true);
       throw Error("Sunucu yanıtı kesin değil. Kayıtlar aktarılmış olabilir.");
     }
     const ids=new Set((r.data??[]).map(x=>x.external_ref));
     if((r.data?.length??0)!==payload.length||payload.some(x=>!ids.has(x.external_ref))){
       uncertain.current=true;
       throw Error("Aktarımın sonucu doğrulanamadı. Aynı dosyayı tekrar göndermeyin.");
     }
     const receipt={accountId:safeStaged.account.id,periodStart:start,periodEnd:end,
       refs:payload.map(x=>x.external_ref),cycle};
     setPendingReceipt(receipt);
     await confirmReceipt(receipt);
     setPendingReceipt(null);
     ++selectionVersion.current;
     setStaged(null);setApproved(false);
     setMessage(payload.length+" hareket ve "+cycle+" aylık ekstre dönemi kaydedildi. Banka teyidi değildir.");
     onRefresh();
   }catch(cause){
     uncertain.current=true;setUncertainState(true);
     setError((cause instanceof Error?cause.message:"Aktarım sonucu belirsiz.")+
       " Yeniden yüklemek yerine önce aile gelir-gider defterini inceleyin.");
   }finally{writeLock.current=false;setBusy(false);}
 }
 return <section className="space-y-3 rounded-xl border bg-white p-4">
   <h3 className="text-lg font-semibold">Ortak hesaplar · CSV aktarımı</h3>
   <p className="text-xs text-slate-600">Kişiye bağlı hesaplar için üye kartındaki üç aylık takibi kullanın. Dosya önce tarayıcıda incelenir. Onay verilirse hareketler seçili aileye kaydedilir.
     Tam kart numarası, CVV, şifre ve bankacılık oturum bilgisi yüklemeyin.
     CSV dosyasının kendisi sunucuya gönderilmez; sadece normalize edilmiş hareketler gönderilir.
     Banka için eksi tutar gider, artı tutar gelir; kart için artı tutar harcama,
     eksi tutar karta alacak/borç azaltma hareketidir.</p>
   <div className="flex flex-wrap items-end gap-3">
     <label className="grid gap-1 text-sm">Yükleme dönemi
       <select className={input} value={cycle} onChange={e=>{
        ++selectionVersion.current;setCycle(Number(e.target.value) as 1|3);
        setStaged(null);setApproved(false);
       }} disabled={busy}>
        <option value={1}>1 aylık</option><option value={3}>3 aylık</option>
       </select>
     </label>
     <label className="grid gap-1 text-sm">Dönemin ilk ayı
       <input className={input} type="month" max={today().slice(0,7)}
        value={period} onChange={e=>{
         ++selectionVersion.current;setPeriod(e.target.value);
         setStaged(null);setApproved(false);
        }} disabled={busy}/>
     </label>
     <label className="grid gap-1 text-sm">Aktarım hesabı
       <select className={input} value={accountId} onChange={e=>{
         ++selectionVersion.current;
         setAccountId(e.target.value);setStaged(null);setApproved(false);setError("");setMessage("");
       }} disabled={!canWrite||busy}>
         <option value="">Banka veya kart seçin</option>
         {usable.map(a=><option key={a.id} value={a.id}>{a.label} · {a.currency}</option>)}
       </select>
     </label>
     <label className="grid gap-1 text-sm">CSV dosyası
       <input type="file" className={input} accept=".csv,text/csv" disabled={!selected||!period||busy||!canWrite||uncertainState}
         onChange={e=>{void selectCsv(e);}}/>
     </label>
   </div>
   <p className="text-xs text-slate-500">CSV başlıkları: <code>tarih;islem_no;aciklama;tutar;para_birimi;kategori</code>. En fazla 1.000 işlem. İşlem numarası aynı aile hesabında benzersiz olmalıdır.</p>
   {safeStaged&&<>
     <p className="font-semibold">{safeStaged.name} · {safeStaged.lines.length} hareket</p>
     <div className="max-h-52 overflow-auto">
       {safeStaged.lines.map(x=><div className="flex justify-between gap-2 border-b py-1 text-xs" key={x.id}>
         <span>{x.date} · {x.description||x.id} · {x.category}</span>
         {safeStaged.account.kind==="bank"&&x.amountCents<BigInt(0)&&<label><input disabled={busy} type="checkbox" checked={cardPayments.includes(x.id)} onChange={e=>{setApproved(false);mark(e.target.checked?[...cardPayments,x.id]:cardPayments.filter(id=>id!==x.id))}}/> Kart borcu ödemesi</label>}
         <strong>{formatMoney(x.amountCents,x.currency)}</strong>
       </div>)}
     </div>
     <label className="flex gap-2 text-sm"><input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)}/>
       Bu verilerin gerçek banka tarafından doğrulanmadığını ve aile gelir-gider kayıtlarına ekleneceğini onaylıyorum.</label>
     <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
       type="button" disabled={!approved||busy||uncertainState} onClick={()=>{void save();}}>Kontrollü aktarım yap</button>
   </>}
   {error&&<p role="alert" className="text-sm text-red-800">{error}</p>}
   {message&&<p role="status" className="text-sm text-green-800">{message}</p>}
   {pendingReceipt&&<button className="rounded-lg border px-3 py-2 text-sm" type="button"
    onClick={()=>{void (async()=>{
      try{await confirmReceipt(pendingReceipt);setPendingReceipt(null);
       uncertain.current=false;setUncertainState(false);setError("");
       setMessage("Ekstre yükleme dönemi doğrulandı; hatırlatma durumu güncellendi.");
       onRefresh();
      }catch(e){setError(e instanceof Error?e.message:"Ekstre doğrulanamadı.");}
    })();}}>Yüklenen dönemi doğrula (yeniden hareket eklemez)</button>}
   {uncertainState&&<p className="text-sm text-amber-900">Aktarım sonucu belirsiz: güvenlik için otomatik tekrar devre dışı.</p>}
 </section>;
}
