"use client";

import LeaseCards from "./LeaseCards";
import {useEffect,useState,type FormEvent} from "react";
import {createClient} from "../lib/supabase/client";

type Contract={
 id:string;company_id:string;contract_no:string;title:string;
 counterparty_name:string;category:"construction"|"service"|"supply"|"other";
 signed_on:string|null;starts_on:string|null;ends_on:string|null;
 status:"draft"|"active"|"terminated"|"completed";created_at:string;
};
const categories={construction:"İnşaat",service:"Hizmet",supply:"Tedarik",other:"Diğer"} as const;
const statuses={draft:"Taslak",active:"Yürürlükte (kayıt)",terminated:"Feshedildi (kayıt)",completed:"Tamamlandı (kayıt)"} as const;
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
function validDate(v:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
 const d=new Date(v+"T00:00:00Z");return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===v;
}
function inThirty(end:string|null,day:string){
 if(!end)return false;const delta=Date.parse(end+"T00:00:00Z")-Date.parse(day+"T00:00:00Z");
 return delta>=0&&delta<=30*86400000;
}
const MAX=10000,PAGE=500;
export default function ContractRegistry({companyId}:{companyId:string}){
 const [db]=useState(()=>createClient());
 const [records,setRecords]=useState<Contract[]|null>(null);
 const [canWrite,setCanWrite]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const [reload,setReload]=useState(0);
 const [search,setSearch]=useState("");
 const [filter,setFilter]=useState("all");
 const [category,setCategory]=useState("all");
 const [editId,setEditId]=useState("");
 const [day]=useState(today);
 useEffect(()=>{
  let alive=true;
  async function load(){
   setRecords(null);setCanWrite(false);setError("");setEditId("");
   try{
    const [read,write]=await Promise.all([
     db.rpc("can_access_company_contracts",{p_company_id:companyId,p_write:false}),
     db.rpc("can_access_company_contracts",{p_company_id:companyId,p_write:true}),
    ]);
    if(!alive)return;
    if(read.error||read.data!==true){setError("Bu şirketin sözleşme kayıtlarını görme yetkiniz veya altyapı erişiminiz yok.");return;}
    if(write.error)throw Error("Sözleşme yazma yetkisi doğrulanamadı.");
    const rows:Contract[]=[],ids=new Set<string>(),nos=new Set<string>();let total:number|null=null;
    for(let from=0;from<=MAX;from+=PAGE){
     const res=await db.from("company_contracts")
      .select("id,company_id,contract_no,title,counterparty_name,category,signed_on,starts_on,ends_on,status,created_at",{count:"exact"})
      .eq("company_id",companyId).order("id").range(from,from+PAGE-1);
     if(!alive)return;
     if(res.error||!Array.isArray(res.data)||res.data.length>PAGE||
       typeof res.count!=="number"||!Number.isSafeInteger(res.count)||
       res.count<0||res.count>MAX)throw Error("Sözleşmeler güvenilir biçimde alınamadı.");
     if(total!==null&&total!==res.count)throw Error("Sözleşme sayısı yükleme sırasında değişti.");
     total=res.count;
     for(const c of res.data as Contract[]){
      if(!c||c.company_id!==companyId||!c.id||ids.has(c.id)||
        !/^[A-Z0-9_-]{2,48}$/.test(c.contract_no)||nos.has(c.contract_no)||
        !c.title?.trim()||!c.counterparty_name?.trim()||
        !Object.prototype.hasOwnProperty.call(categories,c.category)||
        !Object.prototype.hasOwnProperty.call(statuses,c.status)||
        (c.signed_on!==null&&!validDate(c.signed_on))||
        (c.starts_on!==null&&!validDate(c.starts_on))||
        (c.ends_on!==null&&!validDate(c.ends_on))||
        (c.starts_on!==null&&c.ends_on!==null&&c.ends_on<c.starts_on)||
        (c.status==="active"&&c.signed_on===null))
        throw Error("Sözleşme kaydı başka şirkete ait veya bozuk.");
      ids.add(c.id);nos.add(c.contract_no);rows.push(c);
     }
     if(res.data.length<PAGE){
      if(rows.length!==total)throw Error("Kısmi sözleşme listesi gösterilmiyor.");
      setRecords(rows);setCanWrite(write.data===true);return;
     }
     if(from+PAGE>=MAX)throw Error("Sözleşme kayıt sınırı aşıldı.");
    }
   }catch(cause){if(alive)setError(cause instanceof Error?cause.message:"Sözleşmeler doğrulanamadı.");}
  }
  void load();return()=>{alive=false};
 },[db,companyId,reload]);

 async function save(e:FormEvent<HTMLFormElement>,contract?:Contract){
  e.preventDefault();if(busy||!canWrite||!records)return;
  const form=e.currentTarget,d=new FormData(form);
  const contractNo=String(d.get("no")??"").trim().toUpperCase(),
   title=String(d.get("title")??"").trim(),party=String(d.get("party")??"").trim(),
   category=String(d.get("category")??"other"),
   signed=String(d.get("signed")??"")||null,
   starts=String(d.get("starts")??"")||null,
   ends=String(d.get("ends")??"")||null,
   status=String(d.get("status")??"draft");
  if((!contract&&!/^[A-Z0-9_-]{2,48}$/.test(contractNo))||
    title.length<2||title.length>200||party.length<2||party.length>200||
    !Object.prototype.hasOwnProperty.call(categories,category)||
    !Object.prototype.hasOwnProperty.call(statuses,status)||
    (signed!==null&&(!validDate(signed)||signed>day))||
    (starts!==null&&!validDate(starts))||(ends!==null&&!validDate(ends))||
    (starts!==null&&ends!==null&&ends<starts)||
    (contract&&status==="active"&&signed===null)){
    setError("Sözleşmenin kodunu, tarafını, tarihlerini ve durumunu kontrol edin.");return;
  }
  setBusy(true);setError("");setNotice("");
  try{
   const res=contract?
    await db.rpc("update_company_contract",{
      p_company_id:companyId,p_contract_id:contract.id,p_title:title,p_counterparty_name:party,
      p_signed_on:signed,p_starts_on:starts,p_ends_on:ends,p_status:status,
    }):
    await db.rpc("create_company_contract",{
      p_company_id:companyId,p_contract_no:contractNo,p_title:title,
      p_counterparty_name:party,p_category:category,p_starts_on:starts,p_ends_on:ends,
    });
   if(res.error||typeof res.data!=="string")throw Error(res.error?.code==="42501"?
     "Sözleşme düzenleme yetkiniz yok.":"Sözleşme kaydedilemedi; kod ve tarihleri kontrol edin.");
   setNotice(contract?"Sözleşme kartı güncellendi.":"Taslak sözleşme kartı oluşturuldu.");
   setEditId("");form.reset();setReload(n=>n+1);
  }catch(cause){setError(cause instanceof Error?cause.message:"Sözleşme kaydı doğrulanamadı.");}
  finally{setBusy(false);}
 }
 const shown=(records??[]).filter(c=>(category==="all"||category===c.category)&&(filter==="all"||c.status===filter)&&
  [c.contract_no,c.title,c.counterparty_name].join(" ").toLocaleLowerCase("tr-TR")
   .includes(search.toLocaleLowerCase("tr-TR").trim()));
 const editing=records?.find(c=>c.id===editId);
 const expiring=(records??[]).filter(c=>c.status==="active"&&inThirty(c.ends_on,day)).length;
 return <section className="space-y-5 rounded-xl border bg-white p-6">
  <div><h2 className="text-xl font-bold">Hukuk ve Sözleşmeler · Sözleşme Sicili</h2>
   <p className="mt-2 text-sm text-gray-600">
    Genel inşaat, hizmet ve tedarik sözleşmelerinin şirket bazlı metadata takibi.
    Kira kartları yetkiniz kapsamında doğrudan taşınmaz kayıtlarından okunur.
    Kayıtlı durum hukuki geçerliliğin bağımsız teyidi değildir.
   </p></div>
  <LeaseCards companyId={companyId}/>
  {error&&<p role="alert" className="text-red-700">{error}</p>}
  {notice&&<p role="status" className="text-green-800">{notice}</p>}
  {!records&&!error?<p>Yetkili sözleşme sicili yükleniyor…</p>:records&&<>
   <div className="grid gap-3 sm:grid-cols-3">
    <div className="rounded-lg border p-3"><p className="text-sm">Toplam kart</p><strong>{records.length}</strong></div>
    <div className="rounded-lg border p-3"><p className="text-sm">Yürürlükte (kayıtta)</p><strong>{records.filter(c=>c.status==="active").length}</strong></div>
    <div className="rounded-lg border p-3"><p className="text-sm">30 günde süresi dolacak</p><strong>{expiring}</strong></div>
   </div>
   <div className="flex flex-wrap gap-3 items-end">
    <label className="grid gap-1 text-sm">Ara
     <input className="rounded-lg border p-2" value={search} onChange={e=>setSearch(e.target.value)}
      placeholder="Kod, taraf veya başlık"/></label>
    <label className="grid gap-1 text-sm">Durum
     <select className="rounded-lg border p-2" value={filter} onChange={e=>setFilter(e.target.value)}>
      <option value="all">Tümü</option>{Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}
     </select></label>
    <label className="grid gap-1 text-sm">Tür<select className="rounded-lg border p-2" value={category} onChange={e=>setCategory(e.target.value)}><option value="all">Tümü</option>{Object.entries(categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <button className="rounded-lg border px-3 py-2" onClick={()=>setReload(v=>v+1)}>Yenile</button>
   </div>
   <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm text-left">
    <thead><tr className="border-b">{["Kod","Sözleşme","Karşı taraf","Tür","İmza","Bitiş","Durum","İşlem"].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead>
    <tbody>{shown.slice(0,250).map(c=><tr className="border-b" key={c.id}>
     <td className="p-2 font-medium">{c.contract_no}</td>
     <td className="p-2">{c.title}</td><td className="p-2">{c.counterparty_name}</td>
     <td className="p-2">{categories[c.category]}</td>
     <td className="p-2">{c.signed_on??"—"}</td><td className="p-2">{c.ends_on??"—"}</td>
     <td className="p-2">{statuses[c.status]}</td>
     <td className="p-2">{canWrite&&<button className="underline" onClick={()=>setEditId(c.id)}>Düzenle</button>}</td>
    </tr>)}</tbody>
   </table></div>
   {shown.length>250&&<p className="text-xs">İlk 250 sonuç gösteriliyor; arama tüm kartlarda yapılır.</p>}
   {canWrite&&<form className="space-y-3 rounded-lg border p-4" key={editing?.id??"new"}
     onSubmit={e=>{void save(e,editing);}}>
    <div className="flex justify-between gap-2">
     <h3 className="font-semibold">{editing?"Sözleşme kartını güncelle":"Yeni taslak sözleşme"}</h3>
     {editing&&<button type="button" className="underline" onClick={()=>setEditId("")}>Vazgeç</button>}
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
     <label className="grid gap-1 text-sm">Sözleşme kodu
      <input name="no" disabled={!!editing} required maxLength={48} defaultValue={editing?.contract_no??""}
       className="rounded-lg border p-2" placeholder="SOZ-2026-001"/></label>
     <label className="grid gap-1 text-sm">Başlık
      <input name="title" required maxLength={200} defaultValue={editing?.title??""} className="rounded-lg border p-2"/></label>
     <label className="grid gap-1 text-sm">Karşı taraf
      <input name="party" required maxLength={200} defaultValue={editing?.counterparty_name??""} className="rounded-lg border p-2"/></label>
     <label className="grid gap-1 text-sm">Kategori
      <select name="category" disabled={!!editing} defaultValue={editing?.category??"other"} className="rounded-lg border p-2">
       {Object.entries(categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}
      </select></label>
     <label className="grid gap-1 text-sm">Başlangıç
      <input type="date" name="starts" defaultValue={editing?.starts_on??""} className="rounded-lg border p-2"/></label>
     <label className="grid gap-1 text-sm">Bitiş
      <input type="date" name="ends" defaultValue={editing?.ends_on??""} className="rounded-lg border p-2"/></label>
     {editing&&<>
      <label className="grid gap-1 text-sm">İmza tarihi (doğrulanmış kayıt)
       <input type="date" name="signed" max={day} defaultValue={editing.signed_on??""} className="rounded-lg border p-2"/></label>
      <label className="grid gap-1 text-sm">Kayıt durumu
       <select name="status" defaultValue={editing.status} className="rounded-lg border p-2">
        {Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}
       </select></label>
     </>}
    </div>
    <button disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50">
     {busy?"Kaydediliyor…":editing?"Sözleşmeyi güncelle":"Taslak sözleşme kartı oluştur"}
    </button>
   </form>}
  </>}
  <p className="text-xs text-gray-500">
   Yalnızca şirketin hukuk yetkili kullanıcıları erişebilir. Kayıt oluşturma ve güncelleme denetlenir, silme yoktur.
   İmzalı belge dosyası ve hukuki doğrulama bu metadata sicilinin kapsamında değildir.
  </p>
 </section>;
}
