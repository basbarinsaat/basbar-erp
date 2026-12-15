"use client";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
import { cents, currencies, formatMoney, sqlAmount, type FamilyCurrency } from "../lib/family-finance";

type FamilyTransaction = {
 id: string; occurred_on: string; kind: "income"|"expense"|"transfer_in"|"transfer_out";
 category: string; amount: string; currency: FamilyCurrency; description: string;
 reverses_transaction_id?: string | null;
};
type RecordList = {
 people: unknown[]; assets: unknown[]; accounts: unknown[];
 obligations: unknown[]; transactions: FamilyTransaction[];
};
type Budget = {
 id: string; budget_month: string; category: string; currency: FamilyCurrency; monthly_limit: string;
};
type Member = { user_id: string; role: "owner"|"editor"|"viewer" };
type Invitation = { id: string; invited_user_id: string; role: "editor"|"viewer"; status: string };
const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const button = "rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50";
const day = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
const formatUuid = (s:string) => s.slice(0,8)+"…"+s.slice(-4);
function exportFamilySnapshot(householdId:string,householdName:string,records:RecordList) {
  const content=JSON.stringify({
    format:"basbar-family-finance",version:1,householdId,householdName,
    exportedAt:new Date().toISOString(),records,
    disclaimer:"This backup is unencrypted and contains personal financial information.",
  },null,2);
  const url=URL.createObjectURL(new Blob([content],{type:"application/json;charset=utf-8"}));
  const a=document.createElement("a");
  a.href=url;a.download="aile-finans-yedek-"+day()+".json";
  document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
}
function escapeCell(s:string) {
  const safe=/^[=+@\t\r]/.test(s)?"'"+s:s;
  return '"'+safe.replaceAll('"','""')+'"';
}
function exportMonthCsv(month:string,records:FamilyTransaction[]) {
  const headers=["Tarih","Tür","Kategori","Açıklama","Tutar","Para birimi"];
  const rows=records.filter(x=>x.occurred_on.startsWith(month))
    .map(x=>[x.occurred_on,x.kind,x.category,x.description,String(x.amount),x.currency]);
  const content="\uFEFF"+[headers,...rows].map(r=>r.map(x=>escapeCell(x)).join(";")).join("\r\n");
  const url=URL.createObjectURL(new Blob([content],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");
  a.href=url;a.download="aile-gelir-gider-"+month+".csv";
  document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
}
export default function FamilyFinanceOperations({
 householdId, householdName, userId, ownerId, canWrite, month, records, onRefresh,
}: {
 householdId:string;householdName:string;userId:string;ownerId:string;
 canWrite:boolean;month:string;records:RecordList;onRefresh:()=>void;
}) {
  const [db]=useState(createClient);
  const [budgets,setBudgets]=useState<Budget[]>([]);
  const [members,setMembers]=useState<Member[]>([]);
  const [invites,setInvites]=useState<Invitation[]>([]);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [loading,setLoading]=useState(true);
  const [rev,setRev]=useState(0);
  const busy=useRef(false);
  const [shareApproved,setShareApproved]=useState(false);
  const [backupApproved,setBackupApproved]=useState(false);
  const isOwner=ownerId===userId;
  useEffect(()=>{
    let alive=true;
    async function load(){
      try {
        const results=await Promise.all([
          db.from("family_budgets")
            .select("id,budget_month,category,currency,monthly_limit::text")
            .eq("household_id",householdId).eq("budget_month",month+"-01")
            .order("category").limit(1000),
          db.from("family_access").select("user_id,role")
            .eq("household_id",householdId).limit(100),
          isOwner?db.from("family_invitations")
            .select("id,invited_user_id,role,status")
            .eq("household_id",householdId).eq("status","pending").limit(100)
            :Promise.resolve({data:[],error:null}),
        ]);
        if(!alive)return;
        if(results.some(r=>r.error)||results.some(r=>(r.data?.length??0)>=1000)){
          setError("Aile bütçesi veya erişim kayıtları güvenle yüklenemedi.");
          return;
        }
        setBudgets((results[0].data??[]) as Budget[]);
        setMembers((results[1].data??[]) as Member[]);
        setInvites((results[2].data??[]) as Invitation[]);
        setError("");
      }catch{if(alive)setError("Bütçe veya aile erişim bilgileri yüklenemedi.");}
      finally{if(alive)setLoading(false);}
    }
    void load();
    return ()=>{alive=false;};
  },[db,householdId,month,rev,isOwner]);

  const budgetRows=useMemo(()=>{
    return budgets.map(b=>{
      const spent=records.transactions.filter(t=>t.occurred_on.startsWith(month)&&
        t.kind==="expense"&&t.currency===b.currency&&
        t.category.trim().toLocaleLowerCase("tr-TR")===b.category.trim().toLocaleLowerCase("tr-TR"))
        .reduce((sum,t)=>sum+(t.reverses_transaction_id?-cents(String(t.amount)):cents(String(t.amount))),BigInt(0));
      const limit=cents(String(b.monthly_limit));
      const usage=Number(limit===BigInt(0)?BigInt(0):
        (spent*BigInt(100)>limit*BigInt(100)?BigInt(100):spent*BigInt(100)/limit));
      return {...b,spent,limit,usage};
    });
  },[budgets,records.transactions,month]);

  async function saveBudget(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(!canWrite||busy.current)return;
    busy.current=true;setError("");setMessage("");
    const f=new FormData(e.currentTarget);
    const category=String(f.get("category")??"").trim();
    const currency=String(f.get("currency")??"TRY") as FamilyCurrency;
    const value=String(f.get("limit")??"");
    try{
      if(category.length<2||category.length>100||!currencies.includes(currency)||
        cents(sqlAmount(value))<=BigInt(0))throw Error("Kategoriyi ve tutarı kontrol edin.");
      const current=budgets.find(b=>b.currency===currency&&
        b.category.trim().toLocaleLowerCase("tr-TR")===category.toLocaleLowerCase("tr-TR"));
      const result=current?await db.from("family_budgets")
        .update({monthly_limit:sqlAmount(value)}).eq("household_id",householdId).eq("id",current.id)
        :await db.from("family_budgets").insert({
          household_id:householdId,budget_month:month+"-01",
          category,currency,monthly_limit:sqlAmount(value),
        });
      if(result.error)throw result.error;
      setMessage(current?"Bütçe limiti güncellendi.":"Yeni kategori bütçesi oluşturuldu.");
      setRev(n=>n+1);
      e.currentTarget.reset();
    }catch{setError("Bütçe kaydedilemedi; tutarı veya kategori tekrarını kontrol edin.");}
    finally{busy.current=false;}
  }
  async function invite(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(!isOwner||busy.current||!shareApproved)return;
    const f=new FormData(e.currentTarget);
    const invitedId=String(f.get("userId")??"").trim();
    const role=String(f.get("role")??"viewer");
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(invitedId)){
      setError("Davet edilen kullanıcının tam UUID kimliği gerekli.");return;
    }
    busy.current=true;setError("");
    try{
      const r=await db.rpc("invite_family_member",{p_household_id:householdId,p_user_id:invitedId,p_role:role});
      if(r.error||!r.data)throw Error("Davet oluşturulamadı.");
      setMessage("Davet gönderildi. Karşı taraf kabul edene kadar aile verilerini göremez.");
      setShareApproved(false);setRev(n=>n+1);
      e.currentTarget.reset();
    }catch{setError("Davet gönderilemedi; mevcut üyelik, tekrar davet veya kullanıcı kimliğini kontrol edin.");}
    finally{busy.current=false;}
  }
  async function revoke(member:Member){
    if(!isOwner||busy.current||member.user_id===ownerId)return;
    if(!window.confirm("Bu kişinin aile finans erişimini kaldırmak istediğinizi onaylıyor musunuz?"))return;
    busy.current=true;setError("");
    try{
      const r=await db.rpc("revoke_family_member",{p_household_id:householdId,p_user_id:member.user_id});
      if(r.error||r.data!==true)throw Error("Erişim kaldırılamadı.");
      setMessage("Aile erişimi kaldırıldı. Eski denetim kayıtları korundu.");
      setRev(n=>n+1);onRefresh();
    }catch{setError("Üye erişimi kaldırılamadı.");}
    finally{busy.current=false;}
  }

  return <section className="space-y-5">
    <div className="rounded-xl border bg-white p-5">
      <h2 className="text-xl font-semibold">Aylık kategori bütçeleri · {month}</h2>
      <p className="mb-3 text-xs text-slate-600">Sadece gerçek kullanıcı kayıtlarında “Gider” seçilen kalemler sayılır. Transferler gider değildir.</p>
      {loading && <p role="status">Bütçeler yükleniyor…</p>}
      {budgetRows.map(b=><div key={b.id} className="border-b py-3 text-sm">
        <div className="flex flex-wrap justify-between gap-2"><strong>{b.category} · {b.currency}</strong>
          <span>{formatMoney(b.spent,b.currency)} / {formatMoney(b.limit,b.currency)}</span></div>
        <div className="mt-2 h-2 rounded-full bg-slate-100"><div className={"h-2 rounded-full "+(b.spent>b.limit?"bg-rose-600":"bg-slate-800")}
          style={{width:b.usage+"%"}}/></div>
        {b.spent>b.limit&&<p className="mt-1 text-red-800">Bütçe aşıldı: {formatMoney(b.spent-b.limit,b.currency)}</p>}
      </div>)}
      {canWrite&&<form onSubmit={(e)=>{void saveBudget(e);}} className="mt-4 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">Gider kategorisi<input name="category" className={field} required minLength={2} maxLength={100} placeholder="Market"/></label>
        <label className="grid gap-1 text-sm">Aylık limit<input name="limit" className={field} inputMode="decimal" required placeholder="15000.00"/></label>
        <label className="grid gap-1 text-sm">Para birimi<select name="currency" className={field}>{currencies.map(c=><option key={c}>{c}</option>)}</select></label>
        <button type="submit" className={button}>Bütçe ekle / güncelle</button>
      </form>}
    </div>
    <div className="rounded-xl border bg-white p-5">
      <h2 className="text-xl font-semibold">Aile gizliliği ve erişim yönetimi</h2>
      <p className="mt-1 text-sm">Hane bilgileri BAŞBAR ve BAŞBAR Yılmaz&apos;ın şirket kayıtlarından bağımsızdır.</p>
      <p className="mt-2 text-xs text-slate-600">Kendi davet kimliğiniz: <code>{userId}</code></p>
      {isOwner&&<>
        <h3 className="mt-4 font-semibold">Aile erişimi olan kullanıcılar</h3>
        {members.map(m=><div className="flex flex-wrap justify-between gap-3 border-b py-2 text-sm" key={m.user_id}>
          <span>{formatUuid(m.user_id)} · {m.role==="owner"?"Sahip":m.role==="editor"?"Düzenleyici":"Salt okunur"}</span>
          {m.user_id!==ownerId&&<button type="button" className="rounded border px-3 py-1"
            onClick={()=>{void revoke(m);}}>Erişimi kaldır</button>}
        </div>)}
        {invites.map(i=><p key={i.id} className="py-2 text-xs text-slate-600">
          Bekleyen davet: {formatUuid(i.invited_user_id)} · {i.role}</p>)}
        <form onSubmit={(e)=>{void invite(e);}} className="mt-4 space-y-2 rounded-lg border p-3">
          <h4 className="font-semibold">Aile üyesine özel erişim daveti</h4>
          <label className="grid gap-1 text-sm">Davet edilecek kullanıcının kimliği (UUID)
            <input name="userId" className={field+" w-full"} required placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"/></label>
          <label className="grid gap-1 text-sm">Rol
            <select name="role" className={field}><option value="viewer">Salt okunur</option><option value="editor">Kayıt düzenleyebilir</option></select></label>
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={shareApproved} onChange={e=>setShareApproved(e.target.checked)}/>
            Davet kabul edilirse aile finans verilerinin bu kişiye açılacağını onaylıyorum.</label>
          <button type="submit" className={button} disabled={!shareApproved}>Davet gönder</button>
        </form>
      </>}
      {!isOwner&&<p className="mt-2 text-sm">Aile erişim daveti gönderme ve iptal etme yetkisi yalnız aile sahibindedir.</p>}
    </div>
    <div className="rounded-xl border bg-white p-5">
      <h2 className="text-xl font-semibold">Rapor indirme ve kişisel yedek</h2>
      <p className="text-sm text-slate-600">Veriler yalnız bu tarayıcıda indirilecek. JSON dosyası şifrelenmez; güvenli bir yerde saklayın.</p>
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" className="rounded-lg border px-4 py-2 text-sm"
          onClick={()=>exportMonthCsv(month,records.transactions)}>Aylık gelir-gider CSV indir</button>
      </div>
      <label className="mt-3 flex gap-2 text-sm"><input type="checkbox" checked={backupApproved} onChange={e=>setBackupApproved(e.target.checked)}/>
        Şifrelenmemiş kişisel finans yedeğini kendi cihazıma indirmeyi onaylıyorum.</label>
      <button type="button" className={button+" mt-2"} disabled={!backupApproved}
        onClick={()=>{exportFamilySnapshot(householdId,householdName,records);setBackupApproved(false);}}>
        Hane verilerini JSON yedekle
      </button>
    </div>
    {error&&<p role="alert" className="rounded-lg border border-red-200 p-3 text-red-800">{error}</p>}
    {message&&<p role="status" className="rounded-lg border p-3 text-green-800">{message}</p>}
  </section>;
}
