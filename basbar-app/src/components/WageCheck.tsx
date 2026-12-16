import {useState} from "react";
import {wage2026} from "../lib/wage-2026";
export default function WageCheck({month}:{month:string}) {
 const [values,setValues]=useState(["","",""]),[eligible,setEligible]=useState(true);
 const [days,changeDays]=useState("30");
 const [support,chooseSupport]=useState(false);
 const count=Number(days), daysValid=Number.isInteger(count)&&count>=1&&count<=30;
 if(!month.startsWith("2026-")) return <p>Ücret kontrolü için tanımlı tarife yılı 2026.</p>;
 const valid=values.every(v=>/^\d{1,10}([.,]\d{1,2})?$/.test(v));
 const [gross,previous,minimumBase]=values.map(v=>Math.round(Number(v.replace(",","."))*100));
 const result=valid&&daysValid&&gross>=110100*count&&Math.max(gross,previous,minimumBase)<=100000000000?wage2026(gross,previous,minimumBase,eligible,count,support):null;
 return <details className="rounded border p-3"><summary>Brütten nete bordro kontrolü · 2026</summary>
 <p className="my-2">Eksik gün veya ücretsiz izin varsa onaylı prim gününü ve o dönemde hak edilen brüt ücreti girin. Önceki matrahları son bordrodan girin. İlk ay için sıfır girin.</p>
 <div className="grid gap-2 sm:grid-cols-2"><label>SGK prim günü<input className="w-full border p-2" type="number" min="1" max="30" value={days} onChange={e=>changeDays(e.target.value)}/></label>
 <label>Sigortalılık türü<select className="w-full border p-2" value={support?"support":"normal"} onChange={e=>chooseSupport(e.target.value==="support")}><option value="normal">Normal 4/a</option><option value="support">SGDP kapsamında çalışan emekli</option></select></label></div>
 <div className="grid gap-2 sm:grid-cols-3">{["Dönemde hak edilen brüt ücret (TL)","Önceki kümülatif ücret matrahı (TL)","Önceki asgari ücret istisnası matrahı (TL)"].map((label,i)=><label key={label}>{label}<input className="w-full border p-2" inputMode="decimal" value={values[i]} onChange={e=>setValues(values.map((v,j)=>j===i?e.target.value:v))}/></label>)}</div>
 <label><input type="checkbox" checked={eligible} onChange={e=>setEligible(e.target.checked)}/> Asgari ücret istisnası bu işverende uygulanıyor</label>
 {result?<dl>{Object.entries(result).map(([k,v],i)=><div className="flex justify-between border-b p-1" key={k}><dt>{["Prime esas kazanç",support?"SGDP çalışan payı":"SGK işçi primi","İşsizlik işçi primi","Gelir vergisi matrahı","Hesaplanan gelir vergisi","Gelir vergisi istisnası","Kesilecek damga vergisi","Net ücret"][i]}</dt><dd>{(v/100).toLocaleString("tr-TR",{style:"currency",currency:"TRY"})}</dd></div>)}</dl>:<p>Hesaplamak için üç tutarı girin. {daysValid?"Bu gün sayısında brüt alt sınır "+(count*1101).toLocaleString("tr-TR")+" TL.":"Prim gününü 1–30 arasında girin."}</p>}</details>
}