"use client";
import { useRef, useState, type ChangeEvent } from "react";
import { createClient } from "../lib/supabase/client";
import {
  parseFamilyStatementCsv, familyStatementKind, type FamilyStatementLine,
} from "../lib/family-statement";
import { formatMoney, type FamilyCurrency } from "../lib/family-finance";

type Account={id:string;kind:"cash"|"bank"|"credit_card"|"loan"|"other";label:string;currency:FamilyCurrency;is_active:boolean};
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
 const [approved,setApproved]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const selectionVersion=useRef(0);
 const writeLock=useRef(false);
 const uncertain=useRef(false);
 const [uncertainState,setUncertainState]=useState(false);
 const usable=accounts.filter(a=>a.is_active&&(a.kind==="bank"||a.kind==="credit_card"));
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
     setStaged({account:selected,name:file.name,lines});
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
       kind:familyStatementKind(line.amountCents,safeStaged.account.kind as "bank"|"credit_card"),
       category:line.category,
       description:line.description,
       amount:sql(line.amountCents),
       currency:line.currency,
       external_ref:await stableRef(safeStaged.account.id,line.id),
       recorded_by:userId,
     })));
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
     ++selectionVersion.current;
     setStaged(null);setApproved(false);
     setMessage(payload.length+" hareket kaydedildi. Kart veya banka hareketleri manuel veridir; banka teyidi değildir.");
     onRefresh();
   }catch(cause){
     uncertain.current=true;setUncertainState(true);
     setError((cause instanceof Error?cause.message:"Aktarım sonucu belirsiz.")+
       " Yeniden yüklemek yerine önce aile gelir-gider defterini inceleyin.");
   }finally{writeLock.current=false;setBusy(false);}
 }
 return <section className="space-y-3 rounded-xl border bg-white p-4">
   <h3 className="text-lg font-semibold">Banka / kredi kartı CSV hareket aktarımı</h3>
   <p className="text-xs text-slate-600">Dosya önce tarayıcıda incelenir. Onay verilirse hareketler seçili aileye kaydedilir.
     Tam kart numarası, CVV, şifre ve bankacılık oturum bilgisi yüklemeyin.
     CSV dosyasının kendisi sunucuya gönderilmez; sadece normalize edilmiş hareketler gönderilir.
     Banka için eksi tutar gider, artı tutar gelir; kart için artı tutar harcama,
     eksi tutar karta alacak/borç azaltma hareketidir.</p>
   <div className="flex flex-wrap items-end gap-3">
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
       <input type="file" className={input} accept=".csv,text/csv" disabled={!selected||busy||!canWrite||uncertainState}
         onChange={e=>{void selectCsv(e);}}/>
     </label>
   </div>
   <p className="text-xs text-slate-500">CSV başlıkları: <code>tarih;islem_no;aciklama;tutar;para_birimi;kategori</code>. En fazla 1.000 işlem. İşlem numarası aynı aile hesabında benzersiz olmalıdır.</p>
   {safeStaged&&<>
     <p className="font-semibold">{safeStaged.name} · {safeStaged.lines.length} hareket</p>
     <div className="max-h-52 overflow-auto">
       {safeStaged.lines.slice(0,20).map(x=><div className="flex justify-between gap-2 border-b py-1 text-xs" key={x.id}>
         <span>{x.date} · {x.description||x.id} · {x.category}</span>
         <strong>{formatMoney(x.amountCents,x.currency)}</strong>
       </div>)}
       {safeStaged.lines.length>20&&<p className="text-xs text-slate-600">İlk 20 satır gösteriliyor; tamamı aktarımda doğrulanır.</p>}
     </div>
     <label className="flex gap-2 text-sm"><input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)}/>
       Bu verilerin gerçek banka tarafından doğrulanmadığını ve aile gelir-gider kayıtlarına ekleneceğini onaylıyorum.</label>
     <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
       type="button" disabled={!approved||busy||uncertainState} onClick={()=>{void save();}}>Kontrollü aktarım yap</button>
   </>}
   {error&&<p role="alert" className="text-sm text-red-800">{error}</p>}
   {message&&<p role="status" className="text-sm text-green-800">{message}</p>}
   {uncertainState&&<p className="text-sm text-amber-900">Aktarım sonucu belirsiz: güvenlik için otomatik tekrar devre dışı.</p>}
 </section>;
}
