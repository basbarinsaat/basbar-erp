"use client";
import {useState} from "react";
import {numberedPages,pdfPages,renderPages} from "../lib/report-pages";
import {reportWorkbookRows,type Result} from "../lib/finance-reports";
import {workbook} from "../lib/workbook";
import {download} from "./TradeGrid";
export function CariTable({result,open}:{result:Result;open?:(id:string)=>void}){
 return <div style={{overflow:"auto",maxHeight:"57vh"}}><table><thead><tr>{result.headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{result.rows.map((r,i)=><tr key={i} tabIndex={r.key?0:undefined} onDoubleClick={()=>r.key&&open?.(r.key)} onKeyDown={e=>{if(e.key==="Enter"&&r.key)open?.(r.key)}}>{r.cells.map((v,n)=><td key={n}>{v}</td>)}</tr>)}</tbody></table>{result.totals.length>0&&<p>{result.totals.map(([k,v])=>k+" "+(v/100).toLocaleString("tr-TR",{minimumFractionDigits:2})).join(" · ")}</p>}{!result.rows.length&&<p>Bu seçimde kayıt bulunmuyor.</p>}</div>
}
export function CariOutput({result,title,company,period}:{result:Result;title:string;company:string;period:string}){
 const [err,error]=useState("");async function output(kind:string){try{const stamp=new Date().toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"});const footer=company+" · BAŞBAR DİJİTAL YAZILIM";
 if(kind==="Excel"){const rows=reportWorkbookRows(result,company,title,stamp,period,footer);download(title+".xlsx",new Blob([new Uint8Array(workbook(rows))]));return}
 const pages=await numberedPages(renderPages(result,title,company,period,stamp,footer,true),true);
 if(kind==="PDF")download(title+".pdf",pdfPages(pages,true));else {const frame=document.createElement("iframe");frame.style.cssText="position:fixed;width:0;height:0;border:0";document.body.appendChild(frame);
 const doc=frame.contentDocument!;doc.open();doc.write('<style>@page{size:A4 landscape;margin:0}body{margin:0}img{display:block;width:100%;break-after:page}</style>');doc.close();
 await Promise.all(pages.map(p=>new Promise<void>((resolve,reject)=>{const img=doc.createElement("img");img.onload=()=>resolve();img.onerror=reject;img.src=p.url;doc.body.appendChild(img)})));frame.contentWindow!.onafterprint=()=>frame.remove();frame.contentWindow!.print()}
 }catch{error("Çıktı hazırlanamadı.")}}
 return <span className="trade-tools">{["PDF","Excel","Yazdır"].map(k=><button key={k} onClick={()=>void output(k)}>{k}</button>)}{err}</span>
}
