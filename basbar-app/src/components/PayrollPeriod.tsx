"use client";
import {useState,useEffect,useRef,type FormEvent} from "react";
import {createClient} from "../lib/supabase/client";
import {periodWage} from "../lib/period-wage";
import {excel} from "./TradeGrid";
import {movementNames,type Movement} from "../lib/period-totals";
type Term={id:string;monthly_gross:number;reference:string;effective_month:string;pension_support:boolean;exemption:boolean};
type Calculation=ReturnType<typeof periodWage>;
type Review={id:string;reference:string;calculation:Calculation & {movements?:Movement[];termReference?:string};official_net:number|null;filename:string|null;recorded_at:string};
const money=(value:number)=>(value/100).toLocaleString("tr-TR",{style:"currency",currency:"TRY"});
const input="border rounded p-2 w-full", button="border rounded px-3 py-2";
function decimal(value:string){return /^\d{1,10}([.,]\d{1,2})?$/.test(value)?Math.round(Number(value.replace(",","."))*100):NaN;}
async function pdfContent(file:File){
 if(file.size>2097152||file.size<5||await file.slice(0,5).text()!=="%PDF-")throw Error("En fazla 2 MB büyüklüğünde PDF seçin.");
 return new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(Error("Belge okunamadı."));reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.readAsDataURL(file)});
}
export default function PayrollPeriod({company,employee,month,rows,fullName}:{company:string;employee:string;month:string;rows:Movement[];fullName:string}){
 const [db]=useState(createClient),[term,setTerm]=useState<Term|null>(null),[history,setHistory]=useState<Review[]>([]),[selected,select]=useState<Review|null>(null),[loaded,ready]=useState(false),[version,refresh]=useState(0),[message,notify]=useState(""),[busy,wait]=useState(false),lock=useRef(false);
 const [payDays,setPay]=useState(""),[days,setDays]=useState(""),[extras,extra]=useState("0"),[previous,prior]=useState(""),[exemption,carry]=useState("");
 const sum=(k:string,field:"amount"|"quantity")=>rows.filter(r=>r.kind===k).reduce((a,r)=>a+Math.round(Number(r[field])*100),0);
 const unpaid=sum("unpaid_leave","quantity")/100,absence=sum("absence","quantity")/100;
 const [priorReview,setPriorReview]=useState<Review|null>(null);
 const referenceDate=month+"-01";
 useEffect(()=>{let live=true;ready(false);
 async function read(){
 const priorDate=new Date(referenceDate+"T12:00:00Z");priorDate.setUTCMonth(priorDate.getUTCMonth()-1);
 const [terms,reviews,lastPeriod]=await Promise.all([
 db.from("employee_wage_terms").select("id,monthly_gross,reference,effective_month,pension_support,exemption").eq("company_id",company).eq("employee_id",employee).lte("effective_month",referenceDate).order("effective_month",{ascending:false}).order("recorded_at",{ascending:false}).limit(1),
 db.from("employee_payroll_reviews").select("id,reference,calculation,official_net,filename,recorded_at").eq("company_id",company).eq("employee_id",employee).eq("period",referenceDate).order("recorded_at",{ascending:false}),
 db.from("employee_payroll_reviews").select("id,reference,calculation,official_net,filename,recorded_at").eq("company_id",company).eq("employee_id",employee).eq("period",priorDate.toISOString().slice(0,10)).order("recorded_at",{ascending:false}).limit(1)]);
 if(!live)return;if(terms.error||reviews.error){notify("Dönem kayıtları okunamadı.");return}
 setPriorReview(lastPeriod.data?.[0] as Review||null);setTerm(terms.data[0]||null);setHistory(reviews.data as Review[]);ready(true)}
 read();return()=>{live=false}},[db,company,employee,referenceDate,version]);
 async function perform(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;wait(true);notify("");try{await fn()}catch(e){notify(e instanceof Error?e.message:"İşlem tamamlanamadı.")}finally{wait(false);lock.current=false}}
 async function saveTerm(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget,fields=new FormData(form);
 await perform(async()=>{const amount=decimal(String(fields.get("gross")));if(!(amount>0))throw Error("Aylık brüt ücreti girin.");
 const {error}=await db.from("employee_wage_terms").insert({id:crypto.randomUUID(),company_id:company,employee_id:employee,effective_month:referenceDate,monthly_gross:amount/100,pension_support:fields.get("support")==="on",exemption:fields.get("eligible")==="on",reference:String(fields.get("ref")).trim()});if(error)throw Error(error.message);refresh(v=>v+1);form.reset();notify("Sözleşme koşulları kaydedildi.")})}
 let calculation:Calculation|undefined,problem="";
 if(term&&payDays!==""&&days!==""){try{calculation=periodWage(Math.round(Number(term.monthly_gross)*100),Number(payDays.replace(",",".")),Number(days),decimal(extras),decimal(previous),decimal(exemption),term.exemption,term.pension_support,sum("advance","amount"),sum("deduction","amount"),sum("salary_payment","amount"))}catch(e){problem=String(e)}}
 async function saveReview(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget,f=new FormData(form);if(!term||!calculation)return;
 const snapshot={...calculation,termReference:term.reference,movements:rows.map(({reference,occurred_on,kind,amount,quantity})=>({reference,occurred_on,kind,amount,quantity}))};await perform(async()=>{const file=f.get("pdf") as File,hasFile=file.size>0,net=String(f.get("official")||"");
 if(hasFile!==!!net||(hasFile&&!Number.isFinite(decimal(net))))throw Error("Resmî net ücret ve PDF birlikte girilmeli.");
 const {error}=await db.from("employee_payroll_reviews").insert({id:crypto.randomUUID(),company_id:company,employee_id:employee,period:referenceDate,term_id:term.id,calculation:snapshot,reference:String(f.get("ref")).trim(),official_net:hasFile?decimal(net)/100:null,filename:hasFile?file.name:null,document:hasFile?await pdfContent(file):null});
 if(error)throw Error(error.code==="23505"?"Bu dönem referansı kullanılmış.":error.message);form.reset();refresh(v=>v+1);notify("Dönem hesabı arşivlendi.")})}
 async function download(row:Review){await perform(async()=>{const {data,error}=await db.from("employee_payroll_reviews").select("document").eq("company_id",company).eq("employee_id",employee).eq("id",row.id).single();if(error||!data?.document)throw Error("Belge okunamadı.");const blob=new Blob([Uint8Array.from(atob(data.document),c=>c.charCodeAt(0))],{type:"application/pdf"});const url=URL.createObjectURL(blob),a=document.createElement("a");a.download=row.filename||"Bordro.pdf";a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)})}
 function amountField(label:string,value:string,update:(v:string)=>void){return <label>{label}<input className={input} inputMode="decimal" value={value} onChange={e=>update(e.target.value)}/></label>}
 function lines(c:Calculation){return Object.entries({"Hak edilen temel brüt":c.earned,"Ek brüt kazanç":c.extras,"Toplam brüt":c.gross,"Çalışan primi":c.pension,"İşsizlik primi":c.unemployment,"Gelir vergisi matrahı":c.base,"Kesilecek gelir vergisi":c.tax-c.exempt,"Damga vergisi":c.stamp,"Net ücret":c.net,"Avans":c.advances,"Diğer net kesintiler":c.deductions,"Ödenmiş maaş":c.paid,"Kalan ödeme":c.remaining})}
 function statement(c:Calculation){return <table className="w-full text-sm"><tbody>{lines(c).map(([label,v])=><tr key={label}><th className="text-left">{label}</th><td className="text-right">{money(v)}</td></tr>)}</tbody></table>}
 return <section className="border rounded p-3 space-y-3"><h3 className="font-bold">Sözleşmeden dönem hesabı · {fullName} · {month}</h3>
 {message&&<p role="status">{message}</p>}
 {loaded&&<><details><summary>{term?"Sözleşme koşullarını incele veya yeni sürüm ekle":"Sözleşme koşullarını tanımla"}</summary>
 {term&&<p>{term.reference} · {term.effective_month} · Aylık brüt {money(Math.round(term.monthly_gross*100))} · {term.pension_support?"SGDP":"Normal 4/a"}</p>}
 <form onSubmit={saveTerm} className="grid sm:grid-cols-2 gap-2"><label>Sözleşme / değişiklik referansı<input required name="ref" maxLength={120} className={input}/></label><label>Aylık brüt ücret<input required name="gross" inputMode="decimal" className={input}/></label>
 <label><input type="checkbox" name="support" defaultChecked={term?.pension_support}/> SGDP</label><label><input type="checkbox" name="eligible" defaultChecked={term?.exemption??true}/> Asgari ücret istisnası bu işverende</label>
 <button className={button} disabled={busy}>Bu aydan geçerli kaydet</button></form></details>
 {term&&month.startsWith("2026-")&&<><p>Puantajda {unpaid} gün ücretsiz izin, {absence} gün devamsızlık ve {sum("worked","quantity")/100} gün çalışma var. Aylık brüt ücret 30 gün üzerinden oranlanır. Ücrete esas günü ve SGK prim gününü dönem için doğrulayın.</p>
 <button className={button} onClick={()=>setPay(String(Math.max(0,30-unpaid-absence)))}>30 günden ücretsiz izin ve devamsızlığı düş</button>
 {priorReview&&!month.endsWith("-01")&&<button className={button} onClick={()=>prior(String((priorReview.calculation.previous+priorReview.calculation.base)/100))}>Önceki ayın ücret matrahını getir · {priorReview.reference}</button>}
 <div className="grid gap-2 sm:grid-cols-3">{amountField("Ücrete esas gün",payDays,setPay)}{amountField("Onaylı SGK prim günü",days,setDays)}{amountField("Onaylı ek brüt kazanç (TL)",extras,extra)}{amountField("Önceki ücret vergi matrahı (TL)",previous,prior)}{amountField("Önceki istisna matrahı (TL)",exemption,carry)}</div>
 <p>Prim ve fazla mesainin onaylı brüt karşılığını ek kazanca girin. Avans, net kesinti ve maaş ödemeleri personel hareketlerinden gelir.</p>{problem&&<p>{problem}</p>}
 {calculation&&<>{statement(calculation)}<form className="grid gap-2 sm:grid-cols-2" onSubmit={saveReview}><label>Dönem kayıt referansı<input required name="ref" maxLength={120} className={input}/></label>
 <label>Mali müşavir bordrosu (PDF)<input name="pdf" type="file" accept="application/pdf"/></label><label>Belgedeki net ücret (TL)<input name="official" className={input} inputMode="decimal"/></label><button disabled={busy} className={button}>Dönem hesabını arşivle</button></form></>}</>}
 <h4 className="font-semibold">Dönem geçmişi</h4>{history.length===0&&<p>Bu ay için arşivlenmiş hesap yok.</p>}{history.map(r=><div className="border-b flex flex-wrap gap-3 p-1" key={r.id}><button onClick={()=>select(r)}>{r.reference} · {new Date(r.recorded_at).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"})}</button><span>Net {money(r.calculation.net)}</span>{r.official_net!==null&&<span>Resmî net {money(Math.round(r.official_net*100))} · Resmî − ERP {money(Math.round(r.official_net*100)-r.calculation.net)}</span>}{r.filename&&<button disabled={busy} onClick={()=>download(r)}>PDF indir</button>}</div>)}
 {selected&&<div><h4>{selected.reference} · {selected.calculation.payDays} ücret günü · {selected.calculation.insuredDays} prim günü</h4>{statement(selected.calculation)}<p>Sözleşme {selected.calculation.termReference||"—"} · Önceki ücret matrahı {money(selected.calculation.previous)} · Önceki istisna matrahı {money(selected.calculation.exemptionBase)}</p>
 {selected.calculation.movements?.map(r=><p key={r.reference}>{r.occurred_on} · {r.reference} · {movementNames[r.kind]} · {r.quantity} · {money(Math.round(Number(r.amount)*100))}</p>)}
 <button className={button} onClick={()=>excel([...lines(selected.calculation).map(([label,v])=>({id:label,cells:[label,v]})),...(selected.calculation.movements||[]).map(r=>({id:r.reference,cells:[movementNames[r.kind],Math.round(Number(r.amount)*100),r.occurred_on,r.reference,String(r.quantity)]}))],["Kalem","Tutar (TL)","Tarih","Referans","Miktar"],fullName+" · "+month+" · "+selected.reference,"Sözleşme "+(selected.calculation.termReference||"—"))}>Dönem hesabını Excel indir</button>
 <button className={button} onClick={()=>select(null)}>Kapat</button></div>}</>}</section>
}