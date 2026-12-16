"use client";

import {useEffect,useState} from "react";
import {createClient} from "../lib/supabase/client";

type Result = {
  title:string;
  source:string;
  permission:"loading"|"allowed"|"denied"|"unavailable";
  count:number|null;
  message:string;
};
const tasks=[
  {id:"site",title:"Açık site iş emirleri",source:"Site Yönetimi"},
  {id:"cheque",title:"İkinci onay bekleyen çek/banka eşleşmeleri",source:"Çek ve Senet"},
  {id:"receivable",title:"Vadesi geçmiş, bankaca doğrulanmamış alınan çek/senet",source:"Çek ve Senet"},
] as const;
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
function initial():Result[]{
  return tasks.map(t=>({...t,permission:"loading",count:null,message:"Yetki ve kayıt sayısı doğrulanıyor."}));
}
function validateCount(value:unknown):number{
  if(typeof value!=="number"||!Number.isSafeInteger(value)||value<0)
    throw Error("Kaynak toplamı eksik veya geçersiz.");
  return value;
}
export default function AbidinOperations({companyId}:{companyId:string}){
  const [db]=useState(()=>createClient());
  const [items,setItems]=useState<Result[]>(initial);
  const [loading,setLoading]=useState(true);
  const [refresh,setRefresh]=useState(0);
  const [checkedAt,setCheckedAt]=useState("");
  useEffect(()=>{
    let active=true;
    async function perform(){
      const date=today();
      const all=await Promise.all(tasks.map(async t:typeof tasks[number]):Promise<Result>=>{
        const result:Result={...t,permission:"unavailable",count:null,message:"Kaynak doğrulanamadı."};
        try{
          let allowed=false;
          if(t.id==="site"){
            const p=await db.rpc("can_access_site_operations",{p_company_id:companyId,p_write:false});
            if(p.error)throw Error("Site yetki kaynağı erişilemiyor.");
            allowed=p.data===true;
          }else if(t.id==="cheque"){
            const [a,b]=await Promise.all([
              db.rpc("can_access_project_cost",{p_company_id:companyId,p_write:false}),
              db.rpc("can_access_bank_statement",{p_company_id:companyId,p_write:false}),
            ]);
            if(a.error||b.error)throw Error("Proje/banka yetkisi doğrulanamadı.");
            allowed=a.data===true&&b.data===true;
          }else{
            const p=await db.rpc("can_access_bank_statement",{p_company_id:companyId,p_write:false});
            if(p.error)throw Error("Banka yetki kaynağı erişilemiyor.");
            allowed=p.data===true;
          }
          if(!allowed)return {...result,permission:"denied",message:"Bu şirketin ilgili kayıtlarını okuma yetkiniz yok."};
          let count:unknown=null;let sourceError:unknown=null;
          if(t.id==="site"){
            const r=await db.from("site_service_tickets")
              .select("id",{count:"exact",head:true})
              .eq("company_id",companyId).eq("status","open");
            count=r.count;sourceError=r.error;
          }else if(t.id==="cheque"){
            const r=await db.from("project_cheque_match_reviews")
              .select("id",{count:"exact",head:true})
              .eq("company_id",companyId).eq("status","pending");
            count=r.count;sourceError=r.error;
          }else{
            const r=await db.from("finance_received_instruments")
              .select("id",{count:"exact",head:true})
              .eq("company_id",companyId).eq("custody_status","unverified")
              .lt("due_date",date);
            count=r.count;sourceError=r.error;
          }
          if(sourceError)throw Error("Listeleme kaynağı erişilemiyor.");
          return {...result,permission:"allowed",count:validateCount(count),
            message:"Yetkili şirket kaynağından salt-okunur hesaplandı."};
        }catch{
          return result;
        }
      }));
      if(!active)return;
      setItems(all);setCheckedAt(new Date().toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"}));
      setLoading(false);
    }
    void perform();
    return()=>{active=false};
  },[companyId,db,refresh]);
  return <section className="space-y-5">
    <div className="rounded-xl bg-slate-900 p-6 text-white">
      <p className="text-xs font-medium tracking-widest text-amber-300">BAŞBAR DİJİTAL GENEL MÜDÜRLÜĞÜ</p>
      <h2 className="mt-2 text-xl font-bold">ABİDİN · Operasyonel İş Listesi</h2>
      <p className="mt-2 text-sm text-slate-200">
        Seçili şirketin acil takip alanlarını mevcut yetkilerle tek ekranda gösterir.
        Bu sürüm otomatik karar veren veya mesaj gönderen bir yapay zekâ ajanı değil;
        canlı kaynaktan okuyan yönetim kontrol ekranıdır.
      </p>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs text-gray-600">Kontrol: {loading?"Kaynaklar okunuyor…":checkedAt+" (İstanbul)"}</p>
      <button className="rounded-lg border px-3 py-2" onClick={()=>{
        setItems(initial());setLoading(true);setRefresh(v=>v+1);
      }}>Yenile</button>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      {items.map(item=><div className="rounded-xl border bg-white p-4" key={item.title}>
        <p className="text-sm font-semibold">{item.title}</p>
        <p className="mt-2 text-2xl font-bold">
          {item.permission==="allowed"&&item.count!==null?item.count:"—"}
        </p>
        <p className="mt-2 text-xs text-gray-600">{item.message}</p>
        <p className="mt-3 text-xs font-medium">{item.source}</p>
      </div>)}
    </div>
    <p className="text-xs text-gray-600">
      Açık iş emri sadece <strong>open</strong> durumunu kapsar; işlemdeki emirler sayılmaz.
      Çek eşleşmeleri yalnızca ikinci inceleme bekleyen taslak önerilerdir.
      Vadesi geçen alınan belgeler banka tahsilatına dönüşmüş sayılmaz.
      ABİDİN bu ekrandan finansal kayıt veya şirketler arası veri aktarımı yapmaz.
    </p>
  </section>;
}