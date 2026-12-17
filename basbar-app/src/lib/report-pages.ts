import {money,type Result} from "./finance-reports";
type TextRun={value:string;x:number;y:number;width:number;fontSize:number};
export type PageImage={url:string;text:TextRun[];hits:{id:string;y:number;height:number}[]};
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
 let pageText:TextRun[]=[];
 function drawText(value:string,x:number,y:number,maxWidth?:number){
  ctx.fillText(value,x,y,maxWidth);
  if(!value)return;
  const width=Math.min(measure(value),maxWidth??Infinity);
  const left=ctx.textAlign==="right"?x-width:ctx.textAlign==="center"?x-width/2:x;
  pageText.push({value,x:left,y,width,fontSize:Number(ctx.font.match(/([0-9.]+)px/)?.[1]||12)});
 }
 function wrap(text:string,w:number){
  text=String(text??"");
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
  const maxLines=Math.floor((height-210)/14);
  if(cells.some(cell=>cell.text.length>maxLines)){
   for(let line=0;line<Math.max(...cells.map(cell=>cell.text.length));line+=maxLines){
    row(cells.map(cell=>({...cell,text:cell.text.slice(line,line+maxLines)})),shade,bold,key);
   }
   return;
  }
  const h=6+14*Math.max(1,...cells.map(c=>c.text.length));
  if(y+h>height-62&&y>125){finish();begin()}
  ctx.fillStyle=shade;ctx.fillRect(margin,y,inner,h);let x=margin;
  ctx.fillStyle="#182c3c";ctx.font=(bold?"bold ":"")+"12px Arial";
  for(const cell of cells){cell.text.forEach((s,i)=>{const right=numeric(s);ctx.textAlign=right?"right":"left";drawText(s,right?x+cell.width-4:x+4,y+14+i*14,cell.width-8)});x+=cell.width}
  ctx.textAlign="left";ctx.strokeStyle="#d8dee2";ctx.beginPath();ctx.moveTo(margin,y+h);ctx.lineTo(width-margin,y+h);ctx.stroke();
  if(key)hits.push({id:key,y:y/height*100,height:h/height*100});y+=h;
 }
 function begin(){pageText=[];hits=[];ctx.fillStyle="white";ctx.fillRect(0,0,width,height);ctx.fillStyle="#192e40";ctx.textAlign="left";ctx.font="bold 13px Arial";drawText(company,margin,31,inner*.62);ctx.textAlign="right";ctx.font="11px Arial";drawText(stamp,width-margin,31);
 ctx.textAlign="center";ctx.font="bold 20px Arial";drawText(title,width/2,63,inner);ctx.textAlign="left";ctx.font="12px Arial";drawText(period,margin,88,inner);y=99;row(result.headers.map((s,i)=>({text:wrap(s,widths[i]-8),width:widths[i]})),"#e5e9ed",true)}
 function finish(){ctx.fillStyle="#314555";ctx.font="10px Arial";drawText(footer,margin,height-23,inner*.85);pages.push({url:c.toDataURL("image/jpeg",.94),hits,text:pageText})}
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
 // The invisible Unicode layer uses single-byte Type 3 fonts, each with at most
 // 250 codes. The JPEG retains the exact same glyph positions as the preview.
 const glyphs=[...new Set(pages.flatMap(p=>p.text.flatMap(run=>Array.from(run.value))))];
 const glyphIndex=new Map(glyphs.map((ch,i)=>[ch,i]));
 const firstFont=3+3*pages.length, fontCount=Math.ceil(glyphs.length/250), blank=firstFont+2*fontCount;
 const fonts=Array.from({length:fontCount},(_,i)=>"/F"+i+" "+(firstFont+2*i)+" 0 R").join(" ");
 const hex=(n:number)=>n.toString(16).padStart(2,"0");
 for(let group=0;group<fontCount;group++){
  const chars=glyphs.slice(250*group,250*group+250), id=firstFont+2*group;
  const encoding=chars.map((_,i)=>"/g"+(i+1));
  obj(id);write("<< /Type /Font /Subtype /Type3 /FontBBox [0 0 1000 1000] /FontMatrix [.001 0 0 .001 0 0] /FirstChar 1 /LastChar "+chars.length+" /Widths ["+chars.map(()=>1000).join(" ")+"] /CharProcs << "+encoding.map(n=>n+" "+blank+" 0 R").join(" ")+" >> /Encoding << /Type /Encoding /Differences [1 "+encoding.join(" ")+"] >> /Resources << >> /ToUnicode "+(id+1)+" 0 R >>");end();
  let cmap="/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /ReportUnicode def /CMapType 2 def 1 begincodespacerange <01> <FA> endcodespacerange\n";
  for(let start=0;start<chars.length;start+=100){
   const block=chars.slice(start,start+100);
   cmap+=block.length+" beginbfchar\n"+block.map((ch,j)=>"<"+hex(start+j+1)+"> <"+ch.split("").map(c=>c.charCodeAt(0).toString(16).padStart(4,"0")).join("")+">").join("\n")+"\nendbfchar\n";
  }
  cmap+="endcmap CMapName currentdict /CMap defineresource pop end end\n";
  obj(id+1);write("<< /Length "+cmap.length+" >>\nstream\n"+cmap+"endstream");end();
 }
 obj(blank);write("<< /Length 9 >>\nstream\n1000 0 d0\nendstream");end();
 pages.forEach((p,i)=>{const id=3+i*3,w=landscape?842:595,h=landscape?595:842;
 obj(id);write("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+w+" "+h+"] /Resources << /Font << "+fonts+" >> /XObject << /Im "+(id+1)+" 0 R >> >> /Contents "+(id+2)+" 0 R >>");end();
 const img=Uint8Array.from(atob(p.url.split(",")[1]),ch=>ch.charCodeAt(0));obj(id+1);write("<< /Type /XObject /Subtype /Image /Width "+Math.floor((landscape?1123:794)*1.6)+" /Height "+Math.floor((landscape?794:1123)*1.6)+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+img.length+" >>\nstream\n");add(img);write("\nendstream");end();
 let command="q "+w+" 0 0 "+h+" 0 0 cm /Im Do Q\n";
 const sx=w/(landscape?1123:794),sy=h/(landscape?794:1123);
 for(const run of p.text){
  const chars=Array.from(run.value),advance=run.width*sx/chars.length;
  let start=0;
  while(start<chars.length){
   const group=Math.floor(glyphIndex.get(chars[start])!/250);let stop=start,encoded="";
   while(stop<chars.length&&Math.floor(glyphIndex.get(chars[stop])!/250)===group){encoded+=hex(glyphIndex.get(chars[stop++])!%250+1)}
   command+="BT 3 Tr /F"+group+" 1 Tf "+advance.toFixed(4)+" 0 0 "+(run.fontSize*sy).toFixed(4)+" "+(run.x*sx+start*advance).toFixed(3)+" "+(h-run.y*sy).toFixed(3)+" Tm <"+encoded+"> Tj ET\n";
   start=stop;
  }
 }
 obj(id+2);write("<< /Length "+command.length+" >>\nstream\n"+command+"endstream");end()});
 const start=size;write("xref\n0 "+offsets.length+"\n0000000000 65535 f \n");for(const pos of offsets.slice(1))write(String(pos).padStart(10,"0")+" 00000 n \n");write("trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+start+"\n%%EOF");return new Blob(bytes,{type:"application/pdf"});
}
