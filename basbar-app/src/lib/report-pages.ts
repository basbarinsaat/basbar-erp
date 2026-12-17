import {money,type Result} from "./finance-reports";
export type PageImage={url:string;hits:{id:string;y:number;height:number}[]};
type CellLine={text:string[];width:number};
export function renderPages(result:Result,title:string,company:string,period:string,stamp:string,footer:string,landscape:boolean):PageImage[]{
 const width=landscape?1123:794,height=landscape?794:1123,margin=32,inner=width-2*margin;
 const c=document.createElement("canvas");c.width=width*1.6;c.height=height*1.6;
 const ctx=c.getContext("2d")!;ctx.scale(c.width/width,c.height/height);ctx.font="12px Arial";
 const measure=(s:string)=>ctx.measureText(s).width;
 const numeric=(s:string)=>/^-?[\d.]+,\d{2}$/.test(s);
 const weights=result.headers.map((h,i)=>Math.min(210,Math.max(45,measure(h)+12,...result.rows.slice(0,120).filter(r=>r.cells.length===result.headers.length).map(r=>Math.min(190,measure(r.cells[i]||"")+12)))));
 const totalWeight=weights.reduce((a,b)=>a+b,0),widths=weights.map(w=>inner*w/totalWeight);
 const pages:PageImage[]=[];let y=0,hits:PageImage["hits"]=[];
 function wrap(text:string,w:number){
  if(numeric(text)||/^\d{2}\.\d{2}\.\d{4}$/.test(text))return [text];
  const lines:string[]=[];let line="";
  for(const word of text.split(/\s+/)){
   if(line&&measure(line+" "+word)>w){lines.push(line);line=""}
   if(measure(word)>w){for(const ch of word){if(line&&measure(line+ch)>w){lines.push(line);line=""}line+=ch}}
   else line+=(line?" ":"")+word;
  }
  return [...lines,line];
 }
 function row(cells:CellLine[],shade:string,bold:boolean,key?:string){
  const h=6+14*Math.max(1,...cells.map(c=>c.text.length));
  if(y+h>height-62&&y>125){finish();begin()}
  ctx.fillStyle=shade;ctx.fillRect(margin,y,inner,h);let x=margin;
  ctx.fillStyle="#182c3c";ctx.font=(bold?"bold ":"")+"12px Arial";
  for(const cell of cells){cell.text.forEach((s,i)=>{const right=numeric(s);ctx.textAlign=right?"right":"left";ctx.fillText(s,right?x+cell.width-4:x+4,y+14+i*14,cell.width-8)});x+=cell.width}
  ctx.textAlign="left";ctx.strokeStyle="#d8dee2";ctx.beginPath();ctx.moveTo(margin,y+h);ctx.lineTo(width-margin,y+h);ctx.stroke();
  if(key)hits.push({id:key,y:y/height*100,height:h/height*100});y+=h;
 }
 function begin(){hits=[];ctx.fillStyle="white";ctx.fillRect(0,0,width,height);ctx.fillStyle="#192e40";ctx.textAlign="left";ctx.font="bold 13px Arial";ctx.fillText(company,margin,31,inner*.62);ctx.textAlign="right";ctx.font="11px Arial";ctx.fillText(stamp,width-margin,31);
 ctx.textAlign="center";ctx.font="bold 20px Arial";ctx.fillText(title,width/2,63,inner);ctx.textAlign="left";ctx.font="12px Arial";ctx.fillText(period,margin,88,inner);y=99;row(result.headers.map((s,i)=>({text:wrap(s,widths[i]-8),width:widths[i]})),"#e5e9ed",true)}
 function finish(){ctx.fillStyle="#314555";ctx.font="10px Arial";ctx.fillText(footer,margin,height-23,inner*.85);pages.push({url:c.toDataURL("image/jpeg",.94),hits})}
 begin();
 for(const r of result.rows){
  if(r.role==="group"||r.role==="detail"){const w=inner/r.cells.length;row(r.cells.map(s=>({text:wrap(s,w-8),width:w})),r.role==="group"?"#e0e7ed":"#f5f7f9",r.role==="group",r.key)}
  else row(r.cells.map((s,i)=>({text:wrap(s,widths[i]-8),width:widths[i]})),"white",r.role==="total",r.key);
 }
 for(const [label,value] of result.totals)row([{text:[label],width:inner*.72},{text:[money(value)],width:inner*.28}],"#edf1f4",true);
 finish();return pages;
}
// PDF image pages use the same rendered rows and physical layout as the preview.
export async function numberedPages(pages:PageImage[],landscape:boolean){
 const result:PageImage[]=[];
 for(const [i,page] of pages.entries()){const im=new Image();im.src=page.url;await im.decode();
 const c=document.createElement("canvas");c.width=im.width;c.height=im.height;const ctx=c.getContext("2d")!;ctx.drawImage(im,0,0);ctx.textAlign="right";ctx.font="17px Arial";ctx.fillStyle="#314555";ctx.fillText((i+1)+" / "+pages.length,c.width-50,c.height-37);result.push({...page,url:c.toDataURL("image/jpeg",.94)})}
 return result;
}
export function pdfPages(pages:PageImage[],landscape:boolean){
 const bytes:Uint8Array<ArrayBuffer>[]=[];let size=0;const offsets=[0],enc=new TextEncoder();
 const add=(b:Uint8Array<ArrayBuffer>)=>{bytes.push(b);size+=b.length};const write=(s:string)=>add(enc.encode(s));const obj=(n:number)=>{offsets[n]=size;write(n+" 0 obj\n")};const end=()=>write("\nendobj\n");
 write("%PDF-1.4\n");obj(1);write("<< /Type /Catalog /Pages 2 0 R >>");end();obj(2);write("<< /Type /Pages /Count "+pages.length+" /Kids ["+pages.map((_,i)=>(3+i*3)+" 0 R").join(" ")+"] >>");end();
 pages.forEach((p,i)=>{const id=3+i*3,w=landscape?842:595,h=landscape?595:842;
 obj(id);write("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+w+" "+h+"] /Resources << /XObject << /Im "+(id+1)+" 0 R >> >> /Contents "+(id+2)+" 0 R >>");end();
 const img=Uint8Array.from(atob(p.url.split(",")[1]),ch=>ch.charCodeAt(0));obj(id+1);write("<< /Type /XObject /Subtype /Image /Width "+Math.floor((landscape?1123:794)*1.6)+" /Height "+Math.floor((landscape?794:1123)*1.6)+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+img.length+" >>\nstream\n");add(img);write("\nendstream");end();
 const command="q "+w+" 0 0 "+h+" 0 0 cm /Im Do Q\n";obj(id+2);write("<< /Length "+command.length+" >>\nstream\n"+command+"endstream");end()});
 const start=size;write("xref\n0 "+offsets.length+"\n0000000000 65535 f \n");for(const pos of offsets.slice(1))write(String(pos).padStart(10,"0")+" 00000 n \n");write("trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+start+"\n%%EOF");return new Blob(bytes,{type:"application/pdf"});
}
