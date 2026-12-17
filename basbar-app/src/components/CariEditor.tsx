"use client";
import {useState,useEffect,useRef} from "react";
import {createClient} from "../lib/supabase/client";
import {Modal} from "./TradeDesk";
import {lower} from "./TradeGrid";
import type {Data,Fields} from "../lib/trade";

export const groups:Record<string,string[]>={
 "Müşteriler":["Konut müşterileri","Ticari alan müşterileri"],"Tedarikçiler":["Beton","Demir","Elektrik","Mekanik","İnşaat malzemeleri"],
 "Taşeronlar":["Kaba inşaat","İnce işler","Elektrik","Mekanik"],"Kiracılar":["Konut kiracıları","Ticari kiracılar"],
 "Arsa sahipleri":[],"Resmî kurumlar":[],"Hizmet sağlayıcıları":[],"Ortaklar":[],"Diğer cariler":[]
};
const kinds:Fields={customer:"Müşteri",supplier:"Tedarikçi",contractor:"Taşeron",tenant:"Kiracı",owner:"Arsa sahibi",other:"Diğer"};
const prefixes:Fields={customer:"MUS",supplier:"TED",contractor:"TAS",tenant:"KIR",owner:"ARS",other:"DIG"};
export type IndexData={admin:boolean;advances?:string[];cards:Record<string,Fields>;series:Fields;next?:Fields;groups?:{label:string;parent:string}[];inactive?:Fields[];reconciliations?:{code:string;id:string;info:Fields}[]};
type Geo={province:string;district:string;neighborhood:string};
const sections=["Genel bilgiler","Vergi ve resmî bilgiler","İletişim","Adres","Banka bilgileri","Finansal bilgiler"];
export default function CariEditor({data,company,code,index,done,close}:{data:Data;company:string;code:string;index:IndexData;done:(code:string)=>void;close:()=>void}){
 const [db]=useState(createClient),[tab,select]=useState(0),[f,set]=useState<Fields>({}),[priv,secret]=useState<Fields>({});
 const [contacts,people]=useState<Fields[]>([]),[banks,bank]=useState<Fields[]>([]),[geo,locations]=useState<Geo[]>([]);
 const [version,rev]=useState(-1),[busy,lock]=useState(false),[err,fail]=useState(""),[dupe,duplicate]=useState(""),[prefix,setPrefix]=useState("");
 const dirty=useRef(false),saving=useRef(false);
 useEffect(()=>{let live=true;const p=data.parties.find(p=>p.code===code);
 const base={name:p?.name||"",phone:p?.phone||"",city:p?.city||"",town:p?.town||"",kind:data.accounts.find(a=>a.code===code)?.type==="supplier"?"supplier":"customer",entity:"legal",currency:"TRY",country:"Türkiye",registered:new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"})};
 async function load(){const result=code?await db.rpc("cari_desk",{c:company,op:"card",b:{code}}):null;if(!live)return;if(result?.error){fail("Kart okunamadı.");return}
 const fields=result?.data?.fields||{},s=result?.data?.protected||{};set({...base,...fields});secret(s);bank(s.banks||[]);people(fields.contacts||[]);rev(result?.data?.version||0)}
 void load();void db.from("land_catalog").select("province,district,neighborhood").eq("company_id",company).then(r=>{if(live)locations(r.data||[])});return()=>{live=false}},[code,company,data,db]);
 function update(k:string,v:string,secure=false){dirty.current=true;(secure?secret:set)(prev=>({...prev,[k]:v,...(k==="city"?{town:"",neighborhood:""}:k==="town"?{neighborhood:""}:{})}))}
 function field(k:string,title:string,secure=false,type="text"){return <label key={k}>{title}<input value={(secure?priv:f)[k]||""} type={type} onChange={e=>update(k,e.target.value,secure)}/></label>}
 function choose(k:string,title:string,options:Fields){return <label>{title}<select value={f[k]||""} onChange={e=>update(k,e.target.value)}><option value="">Seçin</option>{Object.entries(options).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}
 function list(k:string,title:string,opts:string[]){return <label>{title}<input list={"cari-"+k} value={f[k]||""} onChange={e=>update(k,e.target.value)}/><datalist id={"cari-"+k}>{[...new Set(opts.filter(Boolean))].map(v=><option key={v}>{v}</option>)}</datalist></label>}
 function repeated(items:Fields[],assign:(x:Fields[])=>void,labels:Fields,isBank=false){
 const change=(i:number,k:string,v:string)=>{dirty.current=true;assign(items.map((x,n)=>n===i?{...x,[k]:v}:x))};
 return <fieldset><legend>{isBank?"Banka hesapları":"Yetkili kişiler"}</legend>{items.map((x,i)=><div key={i} className="trade-fields">{Object.entries(labels).map(([k,t])=><label key={k}>{t}{k==="bank"?<select value={x[k]||""} onChange={e=>change(i,k,e.target.value)}><option/>{data.bankNames?.map(n=><option key={n}>{n}</option>)}</select>:<input value={x[k]||""} onChange={e=>change(i,k,e.target.value)}/>}</label>)}{isBank&&<label>Varsayılan<input type="radio" name="defaultBank" checked={x.default==="yes"} onChange={()=>{dirty.current=true;assign(items.map((a,j)=>({...a,default:i===j?"yes":""})))}}/></label>}<button onClick={()=>{dirty.current=true;assign(items.filter((_,j)=>j!==i))}}>Satırı kaldır</button></div>)}<button onClick={()=>{dirty.current=true;assign([...items,{}])}}>Satır ekle</button></fieldset>}
 function exit(){if(!saving.current&&(!dirty.current||confirm("Kaydedilmemiş değişikliklerden vazgeçilsin mi?")))close()}
 async function save(){if(saving.current||version<0)return;const title=lower(f.name||"").trim();if(!title){fail("Resmî unvan veya kişi adı gerekli.");return}
 const similar=data.parties.find(p=>p.code!==code&&(title.length>3&&(lower(p.name).includes(title)||title.includes(lower(p.name)))||f.phone&&p.phone?.replace(/\D/g,"")===f.phone.replace(/\D/g,"")));
 if(similar&&!confirm(similar.name+" kartıyla benzer bilgiler bulundu. Kayda devam edilsin mi?"))return;
 saving.current=true;lock(true);fail("");try{const body={code:code||null,version,fields:{...f,contacts},...(index.admin?{protected:{...priv,banks}}:{})};let r=await db.rpc("cari_desk",{c:company,op:"save",b:body});if(r.data?.shared){if(!confirm("IBAN başka bir cari kartta kayıtlı. Ortak hesabı onaylıyor musunuz?"))return;r=await db.rpc("cari_desk",{c:company,op:"save",b:{...body,allowSharedIban:true}})}
 if(r.error)throw Error(r.error.message);if(r.data.duplicate){duplicate(r.data.duplicate);fail("Bu vergi veya kimlik numarası mevcut bir karta ait.");return}done(r.data.id)}catch(e){fail(e instanceof Error?e.message:"Kaydedilemedi.")}finally{saving.current=false;lock(false)}}
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.ctrlKey&&e.key.toLowerCase()==="s"){e.preventDefault();void save()}};window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key)});
 return <Modal title={code?"Cari kartı düzenle":"Yeni cari kart"} close={exit}><nav className="trade-tabs">{sections.map((s,i)=><button key={s} aria-pressed={tab===i} onClick={()=>select(i)}>{s}</button>)}</nav><div className="trade-fields">
 {tab===0&&<><label>Cari kodu {code?"":"(öneri)"}<output>{index.cards[code]?.display||code||(index.next?.[f.kind]||((index.series[f.kind]||prefixes[f.kind]||"MUS")+"-00001"))}</output></label>{field("short","Kısa ad")}{field("name","Resmî unvan / kişi adı")}{choose("entity","Kişi türü",{legal:"Tüzel kişi",person:"Gerçek kişi"})}{f.entity==="person"&&field("fullName","Adı soyadı")}{choose("kind","Cari türü",kinds)}{choose("role","Ticari rol",{customer:"Müşteri",supplier:"Tedarikçi",both:"Hem müşteri hem tedarikçi"})}{list("group","Cari grubu",[...Object.keys(groups),...(index.groups||[]).filter(g=>!g.parent).map(g=>g.label),...Object.values(index.cards).map(x=>x.group)])}{list("subgroup","Alt grup",[...(groups[f.group]||[]),...(index.groups||[]).filter(g=>g.parent===f.group).map(g=>g.label),...Object.values(index.cards).filter(x=>x.group===f.group).map(x=>x.subgroup)])}{field("registered","Kayıt tarihi",false,"date")}{field("description","Açıklama")}{index.admin&&!code&&<label>Kod ayarı<input value={prefix} placeholder={index.series[f.kind]||prefixes[f.kind]} onChange={e=>setPrefix(e.target.value.toUpperCase())}/><button onClick={async()=>{const r=await db.rpc("cari_desk",{c:company,op:"series",b:{kind:f.kind,prefix}});fail(r.error?.message||"Kod öneki kaydedildi.")}}>Öneki kaydet</button></label>}</>}
 {tab===1&&<>{index.admin?<>{field("office","Vergi dairesi",true)}{field("vkn","Vergi numarası",true)}{f.entity==="person"?field("tckn","T.C. kimlik numarası",true):<>{field("mersis","MERSİS",true)}{field("registry","Ticaret sicil numarası",true)}</>}{field("efatura","E-fatura durumu",true)}{field("archive","E-arşiv bilgileri",true)}{field("kep","KEP adresi",true)}</>:<p>Bu alan için yönetici yetkisi gerekir.</p>}</>}
 {tab===2&&<>{Object.entries({phone:"Sabit telefon",mobile:"Cep telefonu",phone2:"İkinci telefon",email:"E-posta",billingEmail:"Muhasebe e-postası",web:"İnternet sitesi"}).map(([k,v])=>field(k,v))}{repeated(contacts,people,{name:"Yetkili kişi",phone:"Telefon",role:"Görevi"})}</>}
 {tab===3&&<>{field("country","Ülke")}{list("city","İl",geo.map(x=>x.province))}{list("town","İlçe",geo.filter(x=>x.province===f.city).map(x=>x.district))}{list("neighborhood","Mahalle",geo.filter(x=>x.province===f.city&&x.district===f.town).map(x=>x.neighborhood))}{Object.entries({street:"Cadde ve sokak",building:"Bina numarası",unit:"Bağımsız bölüm",zip:"Posta kodu",address:"Açık adres",billing:"Fatura adresi",shipping:"Sevkiyat adresi"}).map(([k,v])=>field(k,v))}</>}
 {tab===4&&(index.admin?repeated(banks,bank,{bank:"Banka",branch:"Şube",branchCode:"Şube kodu",number:"Hesap numarası",iban:"IBAN",holder:"Hesap sahibi",currency:"Para birimi"},true):<p>Banka bilgileri için yönetici yetkisi gerekir.</p>)}
 {tab===5&&<>{choose("currency","Para birimi",{TRY:"TRY",EUR:"EUR",USD:"USD"})}{field("term","Ödeme vadesi (gün)",false,"number")}{field("method","Ödeme yöntemi")}{field("risk","Risk limiti",false,"number")}{field("discount","İskonto (%)",false,"number")}{choose("project","Varsayılan proje",Object.fromEntries([["general","MERKEZ"],...data.projects.map(p=>[p.id,p.name])]))}{field("agreement","Mutabakat tarihi",false,"date")}{field("financialNote","Finansal notlar")}</>}
 </div><footer className="trade-tools"><button disabled={busy||version<0} onClick={save}>Kaydet · Ctrl+S</button><button onClick={exit}>Vazgeç</button>{err&&<span role="alert">{err}</span>}{dupe&&<button onClick={()=>done(dupe)}>Mevcut kartı aç</button>}</footer></Modal>
}
