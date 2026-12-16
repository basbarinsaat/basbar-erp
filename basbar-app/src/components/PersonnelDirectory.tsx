"use client";

import MoneyDesk from "./MoneyDesk";
import Payroll from "./Payroll";
import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";

type Employee = {
  id: string; company_id: string; employee_code: string; full_name: string;
  job_title: string; department_id: string | null; hired_on: string | null;
  employment_status: "active" | "on_leave" | "departed";
  created_at: string; updated_at: string;
};
type Department = { id: string; company_id: string; name: string; code: string; is_active: boolean };
const statusNames = { active: "Aktif", on_leave: "İzinli", departed: "Ayrılmış" } as const;
const MAX = 20000, PAGE = 500;
function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0,10) === value;
}
function day() {
  return new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Istanbul"}).format(new Date());
}
export default function PersonnelDirectory({companyId}:{companyId:string}) {
  const [db] = useState(()=>createClient());
  const [employees,setEmployees] = useState<Employee[]|null>(null);
  const [departments,setDepartments] = useState<Department[]>([]);
  const [canWrite,setCanWrite] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [reload,setReload] = useState(0);
  const [busy,setBusy] = useState(false);
  const [editId,setEditId] = useState("");
  const [filter,setFilter] = useState("all");
  const [search,setSearch] = useState("");
  const [today] = useState(day);

  useEffect(()=>{
    let active=true;
    async function load() {
      setEmployees(null); setDepartments([]); setError(""); setNotice(""); setCanWrite(false);setEditId("");
      try {
        const [read,write,deptResult] = await Promise.all([
          db.rpc("can_access_company_employees",{p_company_id:companyId,p_write:false}),
          db.rpc("can_access_company_employees",{p_company_id:companyId,p_write:true}),
          db.from("departments").select("id,company_id,name,code,is_active")
            .eq("company_id",companyId).order("name"),
        ]);
        if (!active) return;
        if (read.error || read.data !== true) {
          setError("Şirketin personel kayıtlarını görüntüleme yetkiniz veya personel altyapısı yok.");
          return;
        }
        if (write.error || deptResult.error || !Array.isArray(deptResult.data))
          throw new Error("Yetki veya departman bilgileri güvenli biçimde doğrulanamadı.");
        if(deptResult.data.length>MAX)throw Error("Departman sayısı rapor sınırını aşıyor.");
        const deptIds=new Set<string>();
        const depts=deptResult.data as Department[];
        for(const d of depts){
          if(!d||d.company_id!==companyId||!d.id||deptIds.has(d.id)||
             typeof d.name!=="string"||!d.name.trim()||typeof d.is_active!=="boolean")
            throw Error("Departman verisi geçersiz.");
          deptIds.add(d.id);
        }
        const items:Employee[]=[], ids=new Set<string>(), codes=new Set<string>();
        let expected:number|null=null;
        for(let from=0;from<=MAX;from+=PAGE){
          const result=await db.from("company_employees")
            .select("id,company_id,employee_code,full_name,job_title,department_id,hired_on,employment_status,created_at,updated_at",{count:"exact"})
            .eq("company_id",companyId).order("id").range(from,from+PAGE-1);
          if(!active)return;
          if(result.error||!Array.isArray(result.data)||
             typeof result.count!=="number"||!Number.isSafeInteger(result.count)||result.count<0||
             result.count>MAX||result.data.length>PAGE)
            throw Error("Personel kayıtları eksik veya doğrulanamıyor.");
          if(expected!==null&&expected!==result.count)
            throw Error("Personel kaydı sayısı okuma sırasında değişti.");
          expected=result.count;
          for(const e of result.data as unknown as Employee[]){
            if(!e||!e.id||e.company_id!==companyId||ids.has(e.id)||codes.has(e.employee_code)||
              typeof e.employee_code!=="string"||typeof e.full_name!=="string"||
              !e.full_name.trim()||typeof e.job_title!=="string"||!e.job_title.trim()||
              !Object.prototype.hasOwnProperty.call(statusNames,e.employment_status)||
              (e.department_id!==null&&!deptIds.has(e.department_id))||
              (e.hired_on!==null&&!isDate(e.hired_on)))
              throw Error("Personel kartı geçersiz veya başka şirkete ait.");
            ids.add(e.id);codes.add(e.employee_code);items.push(e);
          }
          if(result.data.length<PAGE){
            if(items.length!==expected)throw Error("Personel listesi kısmi yüklenmiş.");
            setDepartments(depts);setCanWrite(write.data===true);setEmployees(items);
            return;
          }
        }
        throw Error("Personel kayıtları tam yüklenemedi.");
      } catch(cause) {
        if(active)setError(cause instanceof Error?cause.message:"Personel bilgileri alınamadı.");
      }
    }
    void load();return ()=>{active=false};
  },[db,companyId,reload]);

  async function save(event:FormEvent<HTMLFormElement>, employee?:Employee) {
    event.preventDefault();
    if(!canWrite||busy||!employees)return;
    const form=event.currentTarget;
    const values=new FormData(form);
    const code=String(values.get("code")??"").trim().toUpperCase();
    const name=String(values.get("name")??"").trim();
    const title=String(values.get("title")??"").trim();
    const dep=String(values.get("department")??"")||null;
    const hired=String(values.get("hired")??"")||null;
    const status=String(values.get("status")??"active");
    if(!/^[A-Z0-9_-]{2,32}$/.test(code)&&!employee ||
       name.length<2||name.length>160||title.length<2||title.length>160||
       (dep!==null&&!departments.some(d=>d.id===dep&&d.is_active))||
       (hired!==null&&(!isDate(hired)||hired>today))||
       !Object.prototype.hasOwnProperty.call(statusNames,status)){
      setError("Personel kartında geçersiz kod, ad, görev, departman, durum veya tarih var.");
      return;
    }
    setBusy(true);setError("");setNotice("");
    try{
      const result=employee?
        await db.rpc("update_company_employee",{
          p_company_id:companyId,p_employee_id:employee.id,p_full_name:name,
          p_job_title:title,p_department_id:dep,p_hired_on:hired,p_employment_status:status,
        }):
        await db.rpc("create_company_employee",{
          p_company_id:companyId,p_employee_code:code,p_full_name:name,
          p_job_title:title,p_department_id:dep,p_hired_on:hired,
        });
      if(result.error)throw Error(result.error.code==="42501"?
        "Personel kaydetme yetkiniz yok.":"Personel kaydedilemedi; bilgileri ve tekrar eden kodları kontrol edin.");
      if(typeof result.data!=="string"||!result.data)throw Error("Kayıt teyidi alınamadı.");
      setNotice(employee?"Personel güncellendi.":"Personel kartı oluşturuldu.");
      setEditId("");form.reset();setReload(n=>n+1);
    }catch(cause){
      setError(cause instanceof Error?cause.message:"Kayıt teyit edilemedi.");
    }finally{setBusy(false);}
  }
  const visible=(employees??[]).filter(e=>
    (filter==="all"||e.employment_status===filter) &&
    [e.employee_code,e.full_name,e.job_title].join(" ").toLocaleLowerCase("tr-TR")
      .includes(search.toLocaleLowerCase("tr-TR").trim()));
  const editing=employees?.find(e=>e.id===editId);
  const [pane,show]=useState(0);
  return <section className="space-y-5 rounded-xl border bg-white p-6">
    <nav className="flex gap-2 flex-wrap">{["Personel Kartları","Personel Hareketleri","İzin Hareketleri","Puantaj","Maaş ve Bordro","Personel Raporları","Proje dağılımı"].map((s,i)=><button key={s} className={pane===i?"bg-slate-900 text-white p-2":"border p-2"} onClick={()=>show(i)}>{s}</button>)}</nav>
    {canWrite&&pane===6&&<div style={{height:"65vh",display:"flex"}}><MoneyDesk company={companyId} name="Personel" area={3} exit={()=>show(0)}/></div>}
    <div><h2 className="text-xl font-bold">Personel Yönetimi · Personel Kartları</h2>
      <p className="mt-2 text-sm text-gray-600">
        Şirket bazlı personel sicili. ERP giriş kullanıcılarından ayrıdır;
        ücret ve izin hareketleri yetkili ön bordro alanında izlenir.
        Silme işlemi yoktur; ayrılan personel durumuyla izlenir.
      </p></div>
    {error&&<p role="alert" className="text-red-700">{error}</p>}
    {notice&&<p role="status" className="text-green-800">{notice}</p>}
    {!employees&&!error?<p>Yetkili personel kartları yükleniyor…</p>:
     employees&&<>
      {canWrite&&<Payroll key={pane} pane={pane} company={companyId} people={employees} today={today}/>}
      <div className="flex flex-wrap gap-3 items-end">
        <label className="grid gap-1 text-sm">Ara
          <input className="rounded-lg border p-2" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Ad, sicil, görev"/></label>
        <label className="grid gap-1 text-sm">Durum
          <select className="rounded-lg border p-2" value={filter} onChange={e=>setFilter(e.target.value)}>
            <option value="all">Tümü</option>{Object.entries(statusNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}
          </select></label>
        <button className="rounded-lg border px-3 py-2" onClick={()=>setReload(n=>n+1)}>Yenile</button>
      </div>
      <p className="text-sm">Kayıtlı personel: <strong>{employees.length}</strong> · Aktif: <strong>{employees.filter(e=>e.employment_status==="active").length}</strong></p>
      <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm">
        <thead><tr className="border-b">{["Sicil","Ad Soyad","Görev","Departman","İşe giriş","Durum","İşlem"].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead>
        <tbody>{visible.slice(0,250).map(e=><tr className="border-b" key={e.id}>
          <td className="p-2">{e.employee_code}</td><td className="p-2 font-medium">{e.full_name}</td>
          <td className="p-2">{e.job_title}</td>
          <td className="p-2">{departments.find(d=>d.id===e.department_id)?.name??"—"}</td>
          <td className="p-2">{e.hired_on??"—"}</td><td className="p-2">{statusNames[e.employment_status]}</td>
          <td className="p-2">{canWrite&&<button className="underline" onClick={()=>setEditId(e.id)}>Düzenle</button>}</td>
        </tr>)}</tbody>
      </table></div>
      {visible.length>250&&<p className="text-xs">İlk 250 sonuç görüntüleniyor; arama tüm kayıtları kapsar.</p>}
      {canWrite&&<form key={editing?.id??"new"} className="space-y-3 rounded-lg border p-4" onSubmit={e=>{void save(e,editing);}}>
        <div className="flex justify-between gap-2"><h3 className="font-semibold">{editing?"Personel kartını güncelle":"Yeni personel kartı"}</h3>
          {editing&&<button type="button" onClick={()=>setEditId("")} className="underline text-sm">Vazgeç</button>}</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">Sicil kodu
            <input className="rounded-lg border p-2" name="code" required maxLength={32}
              disabled={!!editing} defaultValue={editing?.employee_code??""} placeholder="PRS-001"/></label>
          <label className="grid gap-1 text-sm">Ad Soyad
            <input className="rounded-lg border p-2" name="name" required maxLength={160}
              defaultValue={editing?.full_name??""}/></label>
          <label className="grid gap-1 text-sm">Görev
            <input className="rounded-lg border p-2" name="title" required maxLength={160}
              defaultValue={editing?.job_title??""}/></label>
          <label className="grid gap-1 text-sm">Departman
            <select className="rounded-lg border p-2" name="department"
              defaultValue={editing?.department_id??""}><option value="">Seçilmedi</option>
              {departments.filter(d=>d.is_active).map(d=><option key={d.id} value={d.id}>{d.code} · {d.name}</option>)}
            </select></label>
          <label className="grid gap-1 text-sm">İşe giriş tarihi
            <input className="rounded-lg border p-2" name="hired" type="date" max={today}
              defaultValue={editing?.hired_on??""}/></label>
          {editing&&<label className="grid gap-1 text-sm">Çalışma durumu
            <select className="rounded-lg border p-2" name="status" defaultValue={editing.employment_status}>
              {Object.entries(statusNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}
            </select></label>}
        </div>
        <button disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50">
          {busy?"Kaydediliyor…":editing?"Güncellemeyi kaydet":"Personel kartını oluştur"}
        </button>
      </form>}
    </>}
    <p className="text-xs text-gray-500">Personel kayıtlarına erişim IK departmanı veya şirket yönetimi yetkisine bağlıdır. Kayıt oluşturma/güncelleme işlemleri denetim günlüğüne yazılır.</p>
  </section>;
}
