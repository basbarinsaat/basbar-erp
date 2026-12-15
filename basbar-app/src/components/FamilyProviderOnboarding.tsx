"use client";
import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";

type ProviderCode =
  | "garanti" | "yapi_kredi" | "ziraat" | "enpara"
  | "igdas" | "iski" | "enerjisa" | "turkcell";
type Provider = {
 code:ProviderCode; label:string; type:"bank"|"utility"; url:string;
 description:string;
};
const PROVIDERS:Provider[]=[
 {code:"garanti",label:"Garanti BBVA",type:"bank",
  url:"https://www.garantibbva.com.tr/dijital-bankacilik/acik-bankacilik",
  description:"Banka uygulamasında açık bankacılık rızası yönetilebilir. ERP henüz bu bankadan otomatik veri okumuyor."},
 {code:"yapi_kredi",label:"Yapı Kredi",type:"bank",
  url:"https://www.ykb.com.tr/kendim-icin/sinirsiz-bankacilik/acik-bankacilik",
  description:"Yapı Kredi Mobil Bankam+ izin ayarları bulunuyor. ERP bağlantısı için ayrı yetkili sağlayıcı gerekli."},
 {code:"ziraat",label:"Ziraat Bankası",type:"bank",
  url:"https://www.ziraatbank.com.tr/tr/dijital-bankacilik/acik-bankacilik",
  description:"Ziraat Mobil açık bankacılık hesap/kart rıza ekranları bulunuyor."},
 {code:"enpara",label:"Enpara",type:"bank",
  url:"https://www.enpara.com/hizmet-kanallarimiz/acik-bankacilik",
  description:"Enpara hesapları açık bankacılık kapsamına alınabilir; ERP için ayrı hizmet sağlayıcı erişimi gerekir."},
 {code:"igdas",label:"İGDAŞ",type:"utility",
  url:"https://www.igdas.com.tr/",
  description:"Resmî doğal gaz fatura ve abonelik kanalı. Halka açık ERP borç-sorgulama API'si doğrulanmadı."},
 {code:"iski",label:"İSKİ",type:"utility",
  url:"https://www.iski.istanbul/",
  description:"İSKİ e-Şube veya mobil kanaldan su faturası sorgulanabilir; ERP erişim API'si doğrulanmadı."},
 {code:"enerjisa",label:"Enerjisa",type:"utility",
  url:"https://online.enerjisa.com.tr/",
  description:"Resmî Online Hizmetler Merkezi üzerinden fatura/borç görülebilir. ERP API erişimi henüz yok."},
 {code:"turkcell",label:"Turkcell",type:"utility",
  url:"https://www.turkcell.com.tr/servisler/uygulamalar/turkcell-uygulamasi",
  description:"Turkcell uygulamasında fatura işlemleri var; ERP için otomatik fatura sorgulama henüz yok."},
];
type Request={provider_code:ProviderCode;status:string;requested_at:string};
export default function FamilyProviderOnboarding({
 householdId,userId
}:{householdId:string;userId:string}){
 const [db]=useState(createClient);
 const [requests,setRequests]=useState<Request[]>([]);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState<ProviderCode|null>(null);
 const [approved,setApproved]=useState(false);
 const [error,setError]=useState("");
 const [success,setSuccess]=useState("");
 const [version,setVersion]=useState(0);
 useEffect(()=>{
  let active=true;
  async function load(){
   const result=await db.from("family_provider_requests")
    .select("provider_code,status,requested_at")
    .eq("household_id",householdId)
    .eq("requested_by",userId)
    .order("requested_at",{ascending:false}).limit(20);
   if(!active)return;
   if(result.error){
    setError("Entegrasyon istekleri yüklenemedi; yetkilendirme tablosu kurulu olmayabilir.");
    setLoading(false);return;
   }
   setRequests((result.data??[]) as Request[]);
   setLoading(false);
  }
  void load();
  return ()=>{active=false;};
 },[db,householdId,userId,version]);
 async function request(provider:ProviderCode){
  if(!approved||busy||requests.some(r=>r.provider_code===provider))return;
  setBusy(provider);setError("");setSuccess("");
  try{
   const result=await db.from("family_provider_requests").insert({
    household_id:householdId,requested_by:userId,provider_code:provider,
    permission_scope:"read_only",status:"awaiting_licensed_integration",
   });
   if(result.error)throw result.error;
   setSuccess("Bağlantı hazırlık talebi kaydedildi. Bu bir banka/kurum erişim izni değildir.");
   setVersion(x=>x+1);
  }catch{
   setError("Hazırlık talebi kaydedilemedi. Aynı kurum için daha önce kayıt oluşturulmuş olabilir.");
  }finally{setBusy(null);}
 }
 const banks=PROVIDERS.filter(p=>p.type==="bank");
 const utilities=PROVIDERS.filter(p=>p.type==="utility");
 return <section className="space-y-5 rounded-xl border bg-white p-5">
  <h2 className="text-xl font-semibold">Banka ve kurum bağlantıları</h2>
  <p className="text-sm text-slate-700">
   Aile Finans için belirlediğiniz sekiz kurumun resmî başvuru kanalları.
   <strong> Henüz hiçbir banka veya fatura kurumuna ERP üzerinden bağlantı kurulmadı.</strong>
   Bağlantının aktif gösterilebilmesi için yetkili hizmet sağlayıcının doğrulanmış
   API bağlantısı, her hesap sahibinin ayrı izni ve erişim durumunun güvenle denetlenmesi gerekir.
  </p>
  <p className="rounded-lg border p-3 text-sm text-slate-700">
   Yalnız hesap bakiyesi, hesap/kart hareketleri ve fatura borcu gibi
   <strong> okuma amaçlı</strong> yetkilendirmeler planlanıyor.
   Para transferi, otomatik ödeme ve tahsilat izni istenmiyor.
   Şifre, SMS kodu, CVV ve tam kart/abone numarası bu alana girilmez.
  </p>
  <label className="flex items-start gap-2 text-sm">
   <input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)}/>
   Bu kurum için yalnız bağlantı hazırlık talebi oluşturduğumu,
   banka/kurum izninin ayrıca verileceğini anladım.
  </label>
  {loading&&<p role="status">Kurum hazırlık durumları yükleniyor…</p>}
  {([{title:"Bankalar ve kredi kartları",items:banks},{title:"Kurum faturaları",items:utilities}]).map(group=>
   <div key={group.title} className="space-y-3">
    <h3 className="font-semibold">{group.title}</h3>
    {group.items.map(p=>{
     const existing=requests.find(x=>x.provider_code===p.code);
     return <div key={p.code} className="rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
       <strong>{p.label}</strong>
       <span className="text-xs text-amber-800">
        {existing?"Hazırlık talebi kayıtlı · Bağlı değil":"Bağlı değil"}
       </span>
      </div>
      <p className="my-2 text-xs text-slate-600">{p.description}</p>
      <div className="flex flex-wrap gap-2">
       <a href={p.url} target="_blank" rel="noopener noreferrer"
        className="rounded border px-3 py-2 text-xs underline">Resmî bilgi / işlemler</a>
       <button type="button"
        className="rounded bg-slate-900 px-3 py-2 text-xs text-white disabled:opacity-50"
        disabled={loading||!approved||!!existing||!!busy}
        onClick={()=>{void request(p.code);}}>
        {existing?"Talep kayıtlı":busy===p.code?"Kaydediliyor…":"Hazırlık talebi oluştur"}
       </button>
      </div>
     </div>;
    })}
   </div>)}
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {success&&<p role="status" className="text-sm text-green-700">{success}</p>}
  <p className="text-xs text-slate-500">
   Aile üyelerinin banka hesapları için her hesap sahibi kendi oturumundan
   ayrı rıza vermelidir. Bu sayfa resmî bankacılık giriş ekranlarını
   taklit etmez ve gizli erişim bilgisi toplamaz.
  </p>
 </section>;
}
