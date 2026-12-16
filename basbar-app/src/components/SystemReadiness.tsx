"use client";

import { useState } from "react";
import { createClient } from "../lib/supabase/client";

type Status = "ready" | "missing" | "denied" | "error";
type Check = { label: string; status: Status; detail: string };
type DiagnosticError = { code?: string; message?: string } | null;

function describe(error: DiagnosticError): Pick<Check,"status"|"detail"> {
  if (!error) return {status:"ready",detail:"Kaynağa erişildi (veri doğruluğu ayrıca test edilmeli)."};
  const code=error.code ?? "";
  if (code==="42501" || code==="PGRST301" || code==="401" || code==="403")
    return {status:"denied",detail:"Bu işlem için şirket yetkisi bulunmuyor."};
  if (code==="PGRST202" || code==="42P01" || code==="42883" || code==="PGRST205")
    return {status:"missing",detail:"Gerekli veritabanı fonksiyonu veya tablosu kurulu değil."};
  return {status:"error",detail:"Kaynak şu anda doğrulanamıyor. Kayıtların durumu değişmedi."};
}
const labels: Record<Status,string> = {
  ready:"Erişilebilir",missing:"Altyapı eksik",denied:"Yetki yok",error:"Doğrulanamadı",
};
const colors: Record<Status,string> = {
  ready:"text-green-800",missing:"text-amber-800",denied:"text-slate-700",error:"text-red-800",
};

export default function SystemReadiness({companyId}:{companyId:string}){
  const [db]=useState(()=>createClient());
  const [busy,setBusy]=useState(false);
  const [results,setResults]=useState<Check[]|null>(null);
  const [testedAt,setTestedAt]=useState("");
  async function verify(){
    if(busy)return;
    setBusy(true);setResults(null);setTestedAt("");
    const tests: Array<{label:string;run:()=>Promise<{error:DiagnosticError}>}> = [
      {label:"Mali fişler",run:async()=>db.rpc("get_finance_journal",{p_company_id:companyId,p_currency:"TRY"})},
      {label:"Dönem mizanı",run:async()=>{
        const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
        return db.rpc("get_finance_trial_balance",{
          p_company_id:companyId,p_currency:"TRY",p_start_date:today,p_end_date:today,
        });
      }},
      {label:"Cari hesaplar",run:async()=>db.rpc("get_finance_counterparties",{p_company_id:companyId,p_currency:"TRY"})},
      {label:"Fatura ve tahsilat",run:async()=>db.rpc("get_finance_invoice_overview",{p_company_id:companyId,p_currency:"TRY"})},
      {label:"Banka ve kasa",run:async()=>db.rpc("get_finance_cash_accounts",{p_company_id:companyId,p_currency:"TRY"})},
      {label:"Proje maliyet yetkisi",run:async()=>{
        const result=await db.rpc("can_access_project_cost",{p_company_id:companyId,p_write:false});
        if (!result.error && result.data !== true) {
          return {error:{code:"42501"}};
        }
        return result;
      }},
      {label:"Proje kartları tablosu",run:async()=>db.from("construction_projects").select("id",{head:true,count:"exact"}).eq("company_id",companyId).limit(0)},
      {label:"Maliyet belgeleri tablosu",run:async()=>db.from("project_cost_documents").select("id",{head:true,count:"exact"}).eq("company_id",companyId).limit(0)},
      {label:"Proje ödemeleri / verilen çekler",run:async()=>db.from("project_cost_payments").select("id",{head:true,count:"exact"}).eq("company_id",companyId).limit(0)},
      {label:"Banka ekstre erişim yetkisi",run:async()=>{
        const result=await db.rpc("can_access_bank_statement",{p_company_id:companyId,p_write:false});
        return !result.error && result.data!==true?{error:{code:"42501"}}:result;
      }},
      {label:"Doğrulanmamış banka ekstre arşivi",run:async()=>db.from("finance_bank_statement_imports").select("id",{head:true,count:"exact"}).eq("company_id",companyId).limit(0)},
      {label:"Banka hareketleri arşivi",run:async()=>db.from("finance_bank_statement_rows").select("id",{head:true,count:"exact"}).eq("company_id",companyId).limit(0)},
      {label:"Verilen çek inceleme kuyruğu",run:async()=>db.from("project_cheque_match_reviews").select("id",{head:true,count:"exact"}).eq("company_id",companyId).limit(0)},
      {label:"Alınan çek ve senet emaneti",run:async()=>db.from("finance_received_instruments").select("id",{head:true,count:"exact"}).eq("company_id",companyId).limit(0)},
      {label:"Alınan belge işlem günlüğü",run:async()=>db.from("finance_received_instrument_events").select("id",{head:true,count:"exact"}).eq("company_id",companyId).limit(0)},
      {label:"Personel okuma yetkisi",run:async()=>{
        const result=await db.rpc("can_access_company_employees",{p_company_id:companyId,p_write:false});
        return !result.error&&result.data!==true?{error:{code:"42501"}}:result;
      }},
      {label:"Personel sicili tablosu",run:async()=>db.from("company_employees").select("id",{head:true,count:"exact"}).eq("company_id",companyId).limit(0)},
      {label:"Stok okuma yetkisi",run:async()=>{
        const result=await db.rpc("can_access_company_stock",{p_company_id:companyId,p_write:false});
        return !result.error&&result.data!==true?{error:{code:"42501"}}:result;
      }},
      {label:"Stok kartları tablosu",run:async()=>db.from("company_stock_items").select("id",{head:true,count:"exact"}).eq("company_id",companyId).limit(0)},
      {label:"Stok hareketleri tablosu",run:async()=>db.from("company_stock_movements").select("id",{head:true,count:"exact"}).eq("company_id",companyId).limit(0)},
      {label:"Hukuk sözleşme sicili yetkisi",run:async()=>{
        const result=await db.rpc("can_access_company_contracts",{p_company_id:companyId,p_write:false});
        return !result.error&&result.data!==true?{error:{code:"42501"}}:result;
      }},
      {label:"Genel sözleşme sicili tablosu",run:async()=>db.from("company_contracts").select("id",{head:true,count:"exact"}).eq("company_id",companyId).limit(0)},
    ];
    const checks=await Promise.all(tests.map(async task=>{
      try{
        const {error}=await task.run();
        return {label:task.label,...describe(error)};
      }catch{
        return {label:task.label,status:"error" as Status,detail:"Bağlantı hatası: kontrol tamamlanamadı."};
      }
    }));
    setResults(checks);setTestedAt(new Date().toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"}));setBusy(false);
  }
  return <section className="rounded-xl border bg-white p-6 space-y-4">
    <div><h2 className="text-xl font-bold">Sistem Ayarları · Canlı Altyapı Kontrolü</h2>
      <p className="mt-2 text-sm text-gray-600">
        Seçili şirket ve mevcut oturumun erişebildiği finans, proje, banka arşivi, çek/senet, personel, stok ve genel sözleşme kaynaklarını
        salt-okunur kontrol eder. Testler finansal kayıt oluşturmaz, güncellemez ve silmez.
      </p></div>
    <button className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50"
      type="button" disabled={busy} onClick={()=>{void verify();}}>
      {busy?"Bağlantılar kontrol ediliyor…":"Şimdi kontrol et"}
    </button>
    {results&&<>
      <p className="text-xs text-gray-500">Kontrol: {testedAt} (İstanbul) · {results.filter(r=>r.status==="ready").length}/{results.length} kaynak erişilebilir.</p>
      <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm">
        <thead><tr className="border-b"><th className="p-2">Kaynak</th><th className="p-2">Durum</th><th className="p-2">Açıklama</th></tr></thead>
        <tbody>{results.map(r=><tr className="border-b" key={r.label}>
          <th scope="row" className="p-2 font-medium">{r.label}</th>
          <td className={"p-2 font-semibold "+colors[r.status]}>{labels[r.status]}</td>
          <td className="p-2">{r.detail}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
    <p className="text-xs text-gray-500">
      Erişilebilir sonucu sadece fonksiyon veya tabloya ulaşılabildiğini gösterir;
      doğru veri, ödeme mutabakatı, banka teyidi veya uçtan uca kullanıcı kabulü değildir.
      Yetki reddi altyapı eksikliği anlamına gelmez.
    </p>
  </section>;
}
