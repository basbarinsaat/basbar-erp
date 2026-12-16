"use client";

import {useEffect,useState,type FormEvent} from "react";
import {createClient} from "../lib/supabase/client";

type Site={id:string;company_id:string;code:string;name:string;address_note:string;is_active:boolean};
type Ticket={id:string;company_id:string;site_id:string;category:"maintenance"|"cleaning"|"security"|"other";
 subject:string;description:string;priority:"low"|"normal"|"high";
 status:"open"|"in_progress"|"resolved";opened_on:string};
const categories={maintenance:"Bakım / Onarım",cleaning:"Temizlik",security:"Güvenlik",other:"Diğer"} as const;
const priorityNames={low:"Düşük",normal:"Normal",high:"Yüksek"} as const;
const statusNames={open:"Açık",in_progress:"İşlemde",resolved:"Tamamlandı (kayıt)"} as const;
const PAGE=500,MAX=20000;
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
function validDay(v:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
 const d=new Date(v+"T00:00:00Z");return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===v;
}
async function fullRows<T extends {id:string;company_id:string}>(
 db:ReturnType<typeof createClient>,table:"company_sites"|"site_service_tickets",companyId:string,
 fields:string
):Promise<T[]>{
 const out:T[]=[],seen=new Set<string>();let total:number|null=null;
 for(let from=0;from<=MAX;from+=PAGE){
  const res=await db.from(table).select(fields,{count:"exact"})
   .eq("company_id",companyId).order("id").range(from,from+PAGE-1);
  if(res.error||!Array.isArray(res.data)||res.data.length>PAGE||
   typeof res.count!=="number"||!Number.isSafeInteger(res.count)||
   res.count<0||res.count>MAX)throw Error("Site kayıtları kısmi veya okunamıyor.");
  if(total!==null&&total!==res.count)throw Error("Site kayıt sayısı okuma sırasında değişti.");
  total=res.count;
  for(const row of res.data as unknown as T[]){
   if(!row||!row.id||row.company_id!==companyId||seen.has(row.id))
    throw Error("Yabancı şirkete ait veya mükerrer site kaydı.");
   seen.add(row.id);out.push(row);
  }
  if(res.data.length<PAGE){
   if(out.length!==total)throw Error("Site kayıtları eksik yüklendi.");
   return out;
  }
 }
 throw Error("Site kayıt sınırı aşıldı.");
}
export default function SiteOperations({companyId}:{companyId:string}){
 const [db]=useState(()=>createClient());
 const [sites,setSites]=useState<Site[]|null>(null);
 const [tickets,setTickets]=useState<Ticket[]>([]);
 const [canWrite,setCanWrite]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const [reload,setReload]=useState(0);
 const [filter,setFilter]=useState("all");
 const [selected,setSelected]=useState("all");
 const [day]=useState(today);
 useEffect(()=>{
  let active=true;
  async function load(){
   setSites(null);setTickets([]);setCanWrite(false);setError("");
   try{
    const [read,write]=await Promise.all([
     db.rpc("can_access_site_operations",{p_company_id:companyId,p_write:false}),
     db.rpc("can_access_site_operations",{p_company_id:companyId,p_write:true}),
    ]);
    if(!active)return;
    if(read.error||read.data!==true){
     setError("Bu şirket için site yönetimi görüntüleme yetkiniz veya veri kaynağı yok.");return;
    }
    if(write.error)throw Error("Site yönetim yetkisi doğrulanamadı.");
    const [siteRows,ticketRows]=await Promise.all([
     fullRows<Site>(db,"company_sites",companyId,"id,company_id,code,name,address_note,is_active"),
     fullRows<Ticket>(db,"site_service_tickets",companyId,
      "id,company_id,site_id,category,subject,description,priority,status,opened_on"),
    ]);
    if(!active)return;
    const ids=new Set(siteRows.map(s=>s.id)),codes=new Set<string>();
    for(const site of siteRows){
     if(typeof site.code!=="string"||codes.has(site.code)||
       !site.name?.trim()||typeof site.is_active!=="boolean")
      throw Error("Site kartı geçersiz.");
     codes.add(site.code);
    }
    for(const t of ticketRows){
     if(!ids.has(t.site_id)||!Object.prototype.hasOwnProperty.call(categories,t.category)||
       !Object.prototype.hasOwnProperty.call(priorityNames,t.priority)||
       !Object.prototype.hasOwnProperty.call(statusNames,t.status)||
       !t.subject?.trim()||!validDay(t.opened_on))
      throw Error("İş emrinin site bağlantısı veya durum alanı geçersiz.");
    }
    setCanWrite(write.data===true);setSites(siteRows);setTickets(ticketRows);
   }catch(cause){if(active)setError(cause instanceof Error?cause.message:"Site kayıtları doğrulanamadı.");}
  }
  void load();return()=>{active=false};
 },[db,companyId,reload]);

 async function createSite(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy||!canWrite||!sites)return;
  const form=e.currentTarget,d=new FormData(form),
   code=String(d.get("code")??"").trim().toUpperCase(),
   name=String(d.get("name")??"").trim(),
   address=String(d.get("address")??"").trim();
  if(!/^[A-Z0-9_-]{2,32}$/.test(code)||name.length<2||name.length>160||address.length>500){
   setError("Site kodunu, adını ve açıklamasını kontrol edin.");return;
  }
  setBusy(true);setError("");setNotice("");
  try{
   const res=await db.rpc("create_company_site",{
    p_company_id:companyId,p_code:code,p_name:name,p_address_note:address,
   });
   if(res.error||typeof res.data!=="string")throw Error(res.error?.code==="42501"?
    "Site kartı yazma yetkisi yok.":"Site kartı oluşturulamadı; tekrar eden kodu kontrol edin.");
   setNotice("Site kaydedildi.");form.reset();setReload(n=>n+1);
  }catch(cause){setError(cause instanceof Error?cause.message:"Site kaydedilemedi.");}
  finally{setBusy(false);}
 }
 async function createTicket(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy||!canWrite||!sites)return;
  const form=e.currentTarget,d=new FormData(form),
   site=String(d.get("site")??""),category=String(d.get("category")??"other"),
   subject=String(d.get("subject")??"").trim(),
   description=String(d.get("description")??"").trim(),
   priority=String(d.get("priority")??"normal"),opened=String(d.get("opened")??"");
  if(!sites.some(s=>s.id===site&&s.is_active)||
   !Object.prototype.hasOwnProperty.call(categories,category)||
   !Object.prototype.hasOwnProperty.call(priorityNames,priority)||
   subject.length<3||subject.length>200||description.length>1000||
   !validDay(opened)||opened>day){
   setError("İş emrinin site, konu, öncelik ve tarihini kontrol edin.");return;
  }
  setBusy(true);setError("");setNotice("");
  try{
   const res=await db.rpc("create_site_service_ticket",{
    p_company_id:companyId,p_site_id:site,p_category:category,
    p_subject:subject,p_description:description,p_priority:priority,p_opened_on:opened,
   });
   if(res.error||typeof res.data!=="string")throw Error(res.error?.code==="42501"?
    "İş emri açma yetkiniz yok.":"İş emri oluşturulamadı.");
   setNotice("Site iş emri oluşturuldu.");form.reset();setReload(n=>n+1);
  }catch(cause){setError(cause instanceof Error?cause.message:"İş emri kaydedilemedi.");}
  finally{setBusy(false);}
 }
 async function changeStatus(ticket:Ticket,status:Ticket["status"]){
  if(busy||!canWrite)return;
  setBusy(true);setError("");setNotice("");
  try{
   const res=await db.rpc("set_site_service_ticket_status",{
    p_company_id:companyId,p_ticket_id:ticket.id,p_status:status,
   });
   if(res.error||typeof res.data!=="string")throw Error(
    res.error?.code==="42501"?"İş emri değiştirme yetkiniz yok.":"İş emri durumu güncellenemedi.");
   setNotice("İş emri durumu güncellendi.");setReload(n=>n+1);
  }catch(cause){setError(cause instanceof Error?cause.message:"İş emri durumu doğrulanamadı.");}
  finally{setBusy(false);}
 }
 const visible=tickets.filter(t=>(filter==="all"||t.status===filter)&&
   (selected==="all"||t.site_id===selected))
  .sort((a,b)=>b.opened_on.localeCompare(a.opened_on)||a.id.localeCompare(b.id));
 return <section className="space-y-5 rounded-xl border bg-white p-6">
  <div><h2 className="text-xl font-bold">Site Yönetimi · Operasyon ve İş Emirleri</h2>
   <p className="mt-2 text-sm text-gray-600">
    Şirketin siteleri, bakım/temizlik/güvenlik iş emirleri ve işlem durumları.
    Aidat, kira, bağımsız bölüm veya mülk bilgileriyle bu ilk sürümde bağlantı kurulmaz.
   </p></div>
  {error&&<p role="alert" className="text-red-700">{error}</p>}
  {notice&&<p role="status" className="text-green-800">{notice}</p>}
  {!sites&&!error?<p>Yetkili site kayıtları yükleniyor…</p>:sites&&<>
   <div className="grid gap-3 sm:grid-cols-4">
    {[["Site",sites.length],["Açık iş",tickets.filter(t=>t.status==="open").length],
      ["İşlemde",tickets.filter(t=>t.status==="in_progress").length],
      ["Tamamlandı",tickets.filter(t=>t.status==="resolved").length]].map(([label,value])=>
     <div key={String(label)} className="rounded-lg border p-3">
      <p className="text-sm">{label}</p><strong>{value}</strong></div>)}
   </div>
   <div className="overflow-x-auto space-y-2"><h3 className="font-semibold">Site kartları</h3>
    <table className="w-full min-w-[580px] text-sm text-left">
     <thead><tr className="border-b">{["Kod","Site","Konum notu","Durum"].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead>
     <tbody>{sites.map(s=><tr className="border-b" key={s.id}>
      <td className="p-2">{s.code}</td><td className="p-2 font-medium">{s.name}</td>
      <td className="p-2">{s.address_note||"—"}</td>
      <td className="p-2">{s.is_active?"Aktif":"Pasif"}</td>
     </tr>)}</tbody>
    </table></div>
   <div className="flex flex-wrap gap-3 items-end">
    <label className="grid gap-1 text-sm">Site
     <select className="rounded-lg border p-2" value={selected} onChange={e=>setSelected(e.target.value)}>
      <option value="all">Tüm siteler</option>{sites.map(s=><option value={s.id} key={s.id}>{s.code} · {s.name}</option>)}
     </select></label>
    <label className="grid gap-1 text-sm">Durum
     <select className="rounded-lg border p-2" value={filter} onChange={e=>setFilter(e.target.value)}>
      <option value="all">Tüm durumlar</option>{Object.entries(statusNames).map(([k,v])=><option value={k} key={k}>{v}</option>)}
     </select></label>
    <button className="rounded-lg border px-3 py-2" onClick={()=>setReload(n=>n+1)}>Yenile</button>
   </div>
   <div className="overflow-x-auto space-y-2"><h3 className="font-semibold">İş emirleri</h3>
    <table className="w-full min-w-[810px] text-sm text-left">
     <thead><tr className="border-b">{["Site","Açılış","Konu","Kategori","Öncelik","Durum","İşlem"].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead>
     <tbody>{visible.slice(0,250).map(t=><tr className="border-b" key={t.id}>
      <td className="p-2">{sites.find(s=>s.id===t.site_id)?.code??"—"}</td>
      <td className="p-2">{t.opened_on}</td>
      <td className="p-2"><span className="font-medium">{t.subject}</span>
       {t.description&&<span className="block text-xs text-gray-600">{t.description}</span>}</td>
      <td className="p-2">{categories[t.category]}</td><td className="p-2">{priorityNames[t.priority]}</td>
      <td className="p-2">{statusNames[t.status]}</td>
      <td className="p-2">{canWrite&&<select aria-label="İş emri durumunu değiştir"
        disabled={busy} value={t.status}
        onChange={e=>{void changeStatus(t,e.target.value as Ticket["status"]);}}
        className="rounded border p-1">{Object.entries(statusNames).map(([k,v])=>
          <option key={k} value={k}>{v}</option>)}</select>}</td>
     </tr>)}</tbody>
    </table>
    {visible.length>250&&<p className="text-xs">İlk 250 iş emri gösteriliyor, durum sayıları bütün kayıtlardan hesaplanır.</p>}
   </div>
   {canWrite&&<div className="grid gap-4 xl:grid-cols-2">
    <form className="rounded-lg border p-4 space-y-3" onSubmit={e=>{void createSite(e);}}>
     <h3 className="font-semibold">Yeni site kartı</h3>
     <label className="grid gap-1 text-sm">Site kodu
      <input name="code" required maxLength={32} placeholder="NUANS" className="rounded-lg border p-2"/></label>
     <label className="grid gap-1 text-sm">Site adı
      <input name="name" required maxLength={160} className="rounded-lg border p-2"/></label>
     <label className="grid gap-1 text-sm">Konum / açıklama notu
      <textarea name="address" maxLength={500} className="rounded-lg border p-2"/></label>
     <button disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50">Site kaydet</button>
    </form>
    <form className="rounded-lg border p-4 space-y-3" onSubmit={e=>{void createTicket(e);}}>
     <h3 className="font-semibold">Yeni site iş emri</h3>
     <label className="grid gap-1 text-sm">Site
      <select name="site" required className="rounded-lg border p-2">
       <option value="">Seçin</option>{sites.filter(s=>s.is_active).map(s=>
        <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
      </select></label>
     <label className="grid gap-1 text-sm">Kategori
      <select name="category" className="rounded-lg border p-2">
       {Object.entries(categories).map(([k,v])=><option value={k} key={k}>{v}</option>)}
      </select></label>
     <label className="grid gap-1 text-sm">Konu
      <input name="subject" maxLength={200} required className="rounded-lg border p-2"/></label>
     <label className="grid gap-1 text-sm">Açıklama
      <textarea name="description" maxLength={1000} className="rounded-lg border p-2"/></label>
     <label className="grid gap-1 text-sm">Öncelik
      <select name="priority" className="rounded-lg border p-2">
       {Object.entries(priorityNames).map(([k,v])=><option value={k} key={k}>{v}</option>)}
      </select></label>
     <label className="grid gap-1 text-sm">Açılış
      <input name="opened" type="date" required max={day} defaultValue={day} className="rounded-lg border p-2"/></label>
     <button disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50">İş emri oluştur</button>
    </form>
   </div>}
  </>}
  <p className="text-xs text-gray-500">Bu ekran operasyonel iş takibidir, iş tamamlandığına dair bağımsız saha kanıtı içermez. Aidat, kasa, kira veya mülk kayıtlarına otomatik kayıt oluşturulmaz.</p>
 </section>;
}
