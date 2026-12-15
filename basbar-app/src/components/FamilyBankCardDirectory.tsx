"use client";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {createClient} from "../lib/supabase/client";
import {BANKS,cardLastFour,normalizeTurkishIban,maskedCard,maskedIban,type BankCode} from "../lib/family-bank";
import {cents,formatMoney,sqlAmount,type FamilyCurrency} from "../lib/family-finance";
type Person={id:string;display_name:string};
type Account={id:string;label:string;kind:string;institution:string;owner_person_id:string|null;currency:FamilyCurrency;is_active:boolean;opening_balance:string};
type Details={account_id:string;bank_code:BankCode;branch_name:string;iban:string|null;card_first4:string|null;card_last4:string|null;parent_bank_account_id:string|null};
const input="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const btn="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50";
export default function FamilyBankCardDirectory({
 householdId,accounts,people,canWrite,onRefresh,
}:{householdId:string;accounts:Account[];people:Person[];canWrite:boolean;onRefresh:()=>void}){
 const [db]=useState(createClient);
 const [details,setDetails]=useState<Details[]>([]);
 const [ready,setReady]=useState(false);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const [kind,setKind]=useState<"bank"|"credit_card">("bank");
 const [bank,setBank]=useState<BankCode>("garanti");
 const [cardNumber,setCardNumber]=useState("");
 const [parent,setParent]=useState("");
 const [branch,setBranch]=useState("");
 const [iban,setIban]=useState("");
 const [cycle,setCycle]=useState<1|3>(1);
 const busy=useRef(false);
 const [submitting,setSubmitting]=useState(false);
 const bankAccounts=accounts.filter(a=>a.kind==="bank"||a.kind==="credit_card");
 useEffect(()=>{
  let active=true;
  async function load(){
   setReady(false);
   const r=await db.from("family_account_bank_details")
    .select("account_id,bank_code,branch_name,iban,card_first4,card_last4,parent_bank_account_id")
    .eq("household_id",householdId).limit(1001);
   if(!active)return;
   if(r.error||(r.data?.length??0)>1000){setError("Banka detayları yüklenemedi. Gizli bilgi gösterilmiyor.");return;}
   setDetails((r.data??[]) as Details[]);setReady(true);
  }
  void load();return()=>{active=false;};
 },[db,householdId,accounts.length]);
 const compatible=bankAccounts.filter(a=>a.kind==="bank"&&details.some(d=>d.account_id===a.id&&d.bank_code===bank));
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(busy.current||!canWrite)return;
  busy.current=true;setSubmitting(true);setError("");setMessage("");
  const form=e.currentTarget;const fd=new FormData(form);
  const get=(k:string)=>String(fd.get(k)??"").trim();
  try{
   let normalized:string|null=null;
   let last4:string|null=null;
   let first4:string|null=null;
   if(kind==="bank"){normalized=normalizeTurkishIban(iban);}
   else{
    last4=cardLastFour(cardNumber);
    first4=cardNumber.replace(/[ -]/g,"").slice(0,4);
   }
   const balance=sqlAmount(get("opening_balance")||"0");
   const credit=get("credit_limit")?sqlAmount(get("credit_limit")):null;
   const r=await db.rpc("create_family_bank_card",{
    p_household:householdId,p_owner:get("owner")||null,p_kind:kind,
    p_label:get("label"),p_bank_code:bank,p_bank_name:BANKS[bank],
    p_branch:kind==="bank"?branch:"",
    p_iban:normalized,p_card_last4:last4,p_card_first4:first4,
    p_parent_bank_account:kind==="credit_card"&&parent?parent:null,
    p_currency:get("currency"),p_opening_balance:balance,p_credit_limit:credit,
    p_statement_day:get("statement_day")?Number(get("statement_day")):null,
    p_due_day:get("due_day")?Number(get("due_day")):null,
    p_statement_cycle:cycle,
   });
   if(r.error||!r.data)throw Error("Banka/kart kaydı oluşturulamadı. IBAN, kart biçimi veya banka eşlemesini kontrol edin.");
   setCardNumber("");setIban("");setBranch("");setParent("");
   setMessage("Kayıt tamamlandı. Kredi kartının yalnız ilk 4 ve son 4 hanesi saklandı.");
   form.reset();onRefresh();
  }catch(e){setError(e instanceof Error?e.message:"Hesap veya kart kaydedilemedi.");}
  finally{busy.current=false;setSubmitting(false);}
 }
 return <section className="space-y-4">
  <div>
   <h2 className="text-lg font-semibold">Banka hesapları ve kredi kartları</h2>
   <p className="text-sm text-slate-600">Bankaları seçerek hesap ve kartlarını aynı bankanın altında takip et. Canlı banka bağlantısı kullanılmıyor; ekstreleri ayrıca yükleyebilirsin.</p>
  </div>
  {canWrite&&<form onSubmit={e=>{void save(e);}}
   className="grid gap-3 rounded-xl border bg-slate-50 p-4 md:grid-cols-2 lg:grid-cols-3">
   <label className="grid gap-1 text-sm">Kayıt türü
    <select value={kind} className={input} onChange={e=>{setKind(e.target.value as "bank"|"credit_card");setCardNumber("");setIban("");setParent("");}}>
     <option value="bank">Banka hesabı</option><option value="credit_card">Kredi kartı</option>
    </select>
   </label>
   <label className="grid gap-1 text-sm">Banka *
    <select className={input} value={bank} onChange={e=>{setBank(e.target.value as BankCode);setParent("");}}>
     {Object.entries(BANKS).map(([code,label])=><option key={code} value={code}>{label}</option>)}
    </select>
   </label>
   <label className="grid gap-1 text-sm">Hesap / kart adı *
    <input name="label" className={input} placeholder="Ör. Maaş hesabı / Gold kart" minLength={2} maxLength={160} required/>
   </label>
   <label className="grid gap-1 text-sm">Hesap sahibi
    <select name="owner" className={input} defaultValue="">
     <option value="">Seçili değil</option>{people.map(p=><option key={p.id} value={p.id}>{p.display_name}</option>)}
    </select>
   </label>
   {kind==="bank"?<>
    <label className="grid gap-1 text-sm">Şube adı
     <input value={branch} onChange={e=>setBranch(e.target.value)} maxLength={160} className={input}
      placeholder="Ör. Pendik Şubesi"/>
    </label>
    <label className="grid gap-1 text-sm">IBAN *
     <input value={iban} onChange={e=>setIban(e.target.value)} className={input} required
      autoComplete="off" spellCheck={false} placeholder="TRXX XXXX XXXX XXXX XXXX XXXX XX"/>
    </label>
   </>:<>
    <label className="grid gap-1 text-sm">16 haneli kart numarası *
     <input value={cardNumber} onChange={e=>setCardNumber(e.target.value)}
      className={input} inputMode="numeric" autoComplete="off" spellCheck={false} required
      placeholder="•••• •••• •••• ••••"/>
     <span className="text-xs text-slate-500">Numara girişte doğrulanır; yalnız ilk ve son 4 hanesi saklanır. CVV/son kullanma tarihi istenmez.</span>
    </label>
    <label className="grid gap-1 text-sm">Bağlı banka hesabı (aynı banka, isteğe bağlı)
     <select className={input} value={parent} onChange={e=>setParent(e.target.value)}>
      <option value="">Doğrudan {BANKS[bank]} altında göster</option>
      {compatible.map(a=><option key={a.id} value={a.id}>{a.label}</option>)}
     </select>
    </label>
   </>}
   <label className="grid gap-1 text-sm">Para birimi
    <select name="currency" className={input} defaultValue="TRY">
     <option value="TRY">TRY</option><option value="USD">USD</option><option value="EUR">EUR</option>
    </select>
   </label>
   <label className="grid gap-1 text-sm">Açılış bakiyesi / kart borcu
    <input name="opening_balance" defaultValue="0" className={input} inputMode="decimal" required/>
   </label>
   {kind==="credit_card"&&<label className="grid gap-1 text-sm">Kart limiti
    <input name="credit_limit" className={input} inputMode="decimal"/>
   </label>}
   {kind==="credit_card"&&<>
    <label className="grid gap-1 text-sm">Ekstre kesim günü
     <input name="statement_day" type="number" min={1} max={28} className={input}/>
    </label>
    <label className="grid gap-1 text-sm">Son ödeme günü
     <input name="due_day" type="number" min={1} max={28} className={input}/>
    </label>
   </>}
   <label className="grid gap-1 text-sm">Ekstre yükleme sıklığı
    <select className={input} value={cycle} onChange={e=>setCycle(Number(e.target.value) as 1|3)}>
     <option value={1}>Her ay</option><option value={3}>Her 3 ayda bir</option>
    </select>
   </label>
   <div className="md:col-span-2 lg:col-span-3">
    <button className={btn} disabled={submitting} type="submit">{submitting?"Kaydediliyor…":"Banka / kart kaydet"}</button>
   </div>
  </form>}
  {!ready&&<p className="text-sm text-slate-600">{error||"Banka detayları yükleniyor…"}</p>}
  {ready&&Object.entries(BANKS).map(([code,name])=>{
   const accountsAtBank=bankAccounts.filter(a=>{
    const d=details.find(x=>x.account_id===a.id);
    return d?d.bank_code===code:a.institution.toLocaleLowerCase("tr").includes(name.toLocaleLowerCase("tr"));
   });
   if(!accountsAtBank.length)return null;
   return <div key={code} className="overflow-x-auto rounded-xl border bg-white">
    <h3 className="bg-slate-100 px-4 py-3 font-semibold">{name} <span className="text-xs text-slate-500">({accountsAtBank.length} kayıt)</span></h3>
    <table className="w-full min-w-[43rem] text-left text-sm">
     <thead><tr>{["Tür / hesap","Kart / IBAN","Şube","Hesap sahibi","Para birimi"].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead>
     <tbody>{accountsAtBank.map(a=>{
      const d=details.find(x=>x.account_id===a.id);
      return <tr key={a.id} className="border-t">
       <td className="p-3">{a.label}<span className="block text-xs text-slate-500">{a.kind==="credit_card"?"Kredi kartı":"Banka hesabı"}</span></td>
       <td className="p-3 font-mono">{a.kind==="credit_card"?
        d?.card_last4?d.card_first4+" •••• •••• "+d.card_last4: "•••• •••• •••• ????":
        maskedIban(d?.iban??null)}</td>
       <td className="p-3">{d?.branch_name||"—"}</td>
       <td className="p-3">{people.find(p=>p.id===a.owner_person_id)?.display_name||"Belirtilmedi"}</td>
       <td className="p-3">{a.currency}</td>
      </tr>;
     })}</tbody>
    </table>
   </div>;
  })}
  {ready&&!bankAccounts.length&&<p className="text-sm text-slate-500">Henüz banka veya kredi kartı kaydı bulunmuyor.</p>}
  {error&&ready&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {message&&<p role="status" className="text-sm text-green-700">{message}</p>}
 </section>;
}
