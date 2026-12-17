"use client";
import {useEffect,useMemo,useState} from "react";
import {reportWorkbookRows,buildReport,date,defaults,titles,type ReportKind,type Criteria} from "../lib/finance-reports";
import {renderPages,numberedPages,pdfPages,type PageImage} from "../lib/report-pages";
import {invoiceTypes,stages,moves,type Data} from "../lib/trade";
import {workbook} from "../lib/workbook";
import {download} from "./TradeGrid";
import {Modal} from "./TradeDesk";
export default function FinanceReport({type,data,company,unit,code="",close,open}:{type:ReportKind;data:Data;company:string;unit:string;code?:string;close:()=>void;open:(id:string)=>void}){
 const [f,set]=useState<Criteria>(defaults),[land,orient]=useState(type==="invoice"),[zoom,scale]=useState(100),[page,jump]=useState(0),[pages,setPages]=useState<PageImage[]>([]),[error,fail]=useState("");
 const [now]=useState(()=>new Date().toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"}));
 const change=<K extends keyof Criteria>(k:K,v:Criteria[K])=>set(prev=>({...prev,[k]:v}));
 const bank=type==="bank",instrument=type==="cheque"||type==="note",inv=type==="invoice",detail=type==="detail";
 const [bankTable,setBankTable]=useState(type==="bank");
 const bankCard=data.bankProfiles?.find(p=>p.code===code);
 const companyName=data.org?.name||company;
 const title=titles[type],period=[code,bank?bankCard?.name:data.parties.find(p=>p.code===code)?.name,bank?bankCard?.number:"",date(f.from)||"Başlangıç",date(f.to)||"Son tarih",instrument&&f.asOf?"Durum "+date(f.asOf):"",unit].filter(Boolean).join(" · ");
 const footer=[companyName,data.org?.phone,data.org?.email,data.org?.website,"BAŞBAR DİJİTAL YAZILIM"].filter(Boolean).join(" · ");
 const result=useMemo(()=>buildReport(data,type,f,unit,code),[data,type,f,unit,code]);
 useEffect(()=>{let live=true;setPages([]);jump(0);fail("");
 if(f.from&&f.to&&f.from>f.to){fail("Başlangıç tarihi bitiş tarihinden sonra olamaz.");return}
 try{const printResult=bank?{...result,headers:["Tarih","Fiş no","Açıklama","Tipi","Giren","Çıkan","Bakiye"],rows:result.rows.map(r=>({...r,cells:[2,1,7,4,5,6,8].map(i=>r.cells[i])}))}:result;const images=renderPages(printResult,title,companyName,period,now,footer,land);numberedPages(images,land).then(img=>{if(live)setPages(img)}).catch(()=>{if(live)fail("Rapor sayfası hazırlanamadı.")})}catch{fail("Rapor hazırlanamadı.")}
 return ()=>{live=false}},[result,bank,title,companyName,period,now,footer,land,f.from,f.to]);
 function field(k:"from"|"to"|"asOf"|"stock"|"month"|"vat",label:string,input="text"){return <label>{label}<input type={input} value={f[k]} onChange={e=>change(k,e.target.value)}/></label>}
 function list(k:"project"|"kind"|"payment"|"source"|"direction"|"status"|"bank"|"activity"|"collection"|"settlement"|"portfolio"|"invoiceView",label:string,opts:Record<string,string>){return <label>{label}<select value={f[k]} onChange={e=>change(k,e.target.value)}><option value="">Tümü</option>{Object.entries(opts).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>}
 function excel(){
  const table=reportWorkbookRows(result,companyName,title,now,period,footer);
  download(title+".xlsx",new Blob([new Uint8Array(workbook(table))],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
 }
 return <Modal title={title} close={close}><div className="report-controls trade-fields">
 {field("from",instrument?"İlk vade":"Başlangıç","date")}{field("to",instrument?"Son vade":"Bitiş","date")}
 {list("project","Proje",Object.fromEntries([["general","MERKEZ"],...data.projects.map(p=>[p.id,p.name])]))}
 {(detail||instrument||inv)&&<label>Cari hesaplar<select multiple value={f.parties} onChange={e=>change("parties",Array.from(e.target.selectedOptions,v=>v.value))}>{data.parties.map(p=><option key={p.code} value={p.code}>{p.name}</option>)}</select><button onClick={()=>change("parties",[])}>Tüm cariler</button></label>}
 {detail&&<><label><input type="checkbox" checked={!!f.groupByParty} onChange={e=>change("groupByParty",e.target.checked)}/>Cari bazında grupla</label>{field("stock","Stok / hizmet")}{list("kind","İşlem türü",{...invoiceTypes,...moves,"Gelen havale":"Gelen havale","Giden havale":"Giden havale"})}{list("activity","Hareket grubu",{invoice:"Faturalar",pay:"Ödemeler",collect:"Tahsilatlar"})}<label><input type="checkbox" checked={f.detail} onChange={e=>change("detail",e.target.checked)}/>Fatura ayrıntıları</label></>}
 {inv&&<>{list("invoiceView","Rapor görünümü",{activity:"Dönem hareketleri",status:"Güncel belge durumu"})}{list("kind","Fatura türü",invoiceTypes)}{list("payment","Ödeme durumu",{"Açık":"Açık","Kısmi":"Kısmi","Kapandı":"Kapandı"})}{list("source","Kaynak",{"Paraşüt":"Paraşüt","Manuel":"Manuel","Kaynak belirtilmemiş":"Kaynak belirtilmemiş"})}{field("vat","KDV oranı","number")}</>}
 {instrument&&<>{field("asOf","Durum tarihi","date")}{field("month","Vade ayı","month")}{list("direction","Yön",{in:"Alınan",out:"Verilen"})}{list("status","Durum",{open:"Açık / vadesi beklenen",...stages,paid:"Ödendi / tahsil edildi"})}{list("bank","Düzenleyen banka",Object.fromEntries([...data.bills,...data.linked].filter(b=>b.bank).map(b=>[b.bank,b.bank])))}
 {list("collection","Tahsile verilen hesap",Object.fromEntries(data.accounts.filter(a=>a.type==="bank").map(a=>[a.code,a.code+" · "+a.name])))}
 {list("settlement","Ödeme / tahsil hesabı",Object.fromEntries(data.accounts.filter(a=>["cash","bank"].includes(a.type)).map(a=>[a.code,a.code+" · "+a.name])))}
 {list("portfolio","Bulunduğu portföy",{held:"Eldeki portföy",issued:"Verilen belgeler",bank:"Banka portföyü",outside:"Portföy dışında"})}<label><input type="checkbox" checked={f.serial} onChange={e=>change("serial",e.target.checked)}/>{type==="cheque"?"Çek numarası":"Senet numarası"}</label></>}
 {(bank||detail||type==="statement")&&<label><input type="checkbox" checked={f.carry} onChange={e=>change("carry",e.target.checked)}/>Devir göster</label>}
 </div><div className="trade-tools report-controls"><button disabled={!pages.length} onClick={()=>download(title+".pdf",pdfPages(pages,land))}>PDF indir</button><button disabled={!pages.length} onClick={excel}>Excel aktar</button><button disabled={!pages.length} onClick={()=>window.print()}>Yazdır</button>
 <select aria-label="Sayfa yönü" value={land?"yatay":"dikey"} onChange={e=>orient(e.target.value==="yatay")}><option>dikey</option><option>yatay</option></select><button onClick={()=>scale(Math.max(50,zoom-10))}>−</button>{zoom}%<button onClick={()=>scale(Math.min(180,zoom+10))}>+</button><button disabled={!page} onClick={()=>jump(page-1)}>Önceki</button>{pages.length?page+1:0} / {pages.length}<button disabled={page+1>=pages.length} onClick={()=>jump(page+1)}>Sonraki</button><button onClick={close}>Çıkış</button></div>
 {bank&&<section className="report-controls"><p>{period}</p><button onClick={()=>setBankTable(!bankTable)}>{bankTable?"Rapor ön izleme":"Hareketlere dön"}</button>{bankTable&&<div style={{overflow:"auto",maxHeight:"55vh"}}><table><thead><tr>{result.headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{result.rows.map((r,i)=><tr key={i} onDoubleClick={()=>r.key&&open(r.key)}>{r.cells.map((s,j)=><td key={j}>{s}</td>)}</tr>)}</tbody></table><p>{result.totals.map(([k,v])=>k+" "+(v/100).toLocaleString("tr-TR",{minimumFractionDigits:2})+" "+unit).join(" · ")}</p></div>}</section>}{error&&<p role="alert">{error}</p>}<div className="financial-pages" style={bankTable?{display:"none"}:undefined}>{pages.map((p,i)=><div className={"financial-sheet "+(i===page?"current":"")} key={i} style={{width:zoom+"%"}}><img src={p.url} alt={title+" · "+(i+1)}/>{i===page&&p.hits.map((h,n)=><button key={n} aria-label={"Kaynak hareket "+(n+1)} style={{top:h.y+"%",height:h.height+"%"}} onDoubleClick={()=>open(h.id)} onKeyDown={e=>{if(e.key==="Enter")open(h.id)}}/>)}</div>)}</div>
 <style>{`@media print{@page finance-output{size:A4 ${land?"landscape":"portrait"};margin:0}body:has(.financial-pages){page:finance-output}.trade:has(.financial-pages)>:not(dialog[open]){display:none!important}.trade-dialog:has(.financial-pages)>header,.report-controls{display:none!important}.financial-pages{display:block!important;height:auto!important;overflow:visible!important;padding:0!important}.financial-sheet{display:block!important;width:100%!important;margin:0!important;break-after:page}.financial-sheet:last-child{break-after:auto}.financial-sheet button{display:none!important}}`}</style></Modal>;
}
