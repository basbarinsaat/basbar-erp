import {compareMovement} from "./financial-order.ts";
import {calc,invoiceTypes,keyOf,linkedBill,minorAmount,moves,stages,type Data,type Entry} from "./trade.ts";
export type ReportKind="statement"|"detail"|"invoice"|"cheque"|"note"|"bank";
export type Criteria={groupByParty?:boolean;from:string;to:string;parties:string[];project:string;kind:string;stock:string;vat:string;payment:string;source:string;direction:string;status:string;bank:string;month:string;detail:boolean;serial:boolean;carry:boolean;activity:string;asOf:string;collection:string;settlement:string;portfolio:string;invoiceView:string};
export const defaults:Criteria={from:"",to:"",parties:[],project:"",kind:"",stock:"",vat:"",payment:"",source:"",direction:"",status:"",bank:"",month:"",detail:true,serial:true,carry:true,activity:"",asOf:"",collection:"",settlement:"",portfolio:"",invoiceView:"activity"};
export type ReportRow={cells:string[];key?:string;role?:"group"|"detail"|"total"};
export type Result={headers:string[];rows:ReportRow[];totals:[string,number][]};
export const money=(v:number)=>(v/100).toLocaleString("tr-TR",{minimumFractionDigits:2,maximumFractionDigits:2});
export const date=(s?:string|null)=>s?s.slice(0,10).split("-").reverse().join("."):"";
const cents=(v:number|string|undefined)=>Math.round(Number(v||0)*100);
export const titles:Record<ReportKind,string>={statement:"Cari Hesap Ekstresi",detail:"Ayrıntılı Cari Hareket Raporu",invoice:"Fatura Raporu",cheque:"Ay Bazlı Çek Raporu",note:"Ay Bazlı Senet Raporu",bank:"Banka Ekstresi"};
export function buildReport(data:Data,type:ReportKind,f:Criteria,currency:string,code=""):Result {
 const rows:ReportRow[]=[], totals:[string,number][]=[];
 const account=(c:string)=>data.accounts.find(a=>a.code===c)?.name || data.parties.find(a=>a.code===c)?.name || c;
 const cash=(c:string)=>data.accounts.find(a=>a.code===c)?.type;
 const party=(c:string)=>!f.parties.length||f.parties.includes(c);
 const project=(p:string|null)=>!f.project||keyOf(p)===f.project;
 const dateOK=(day:string)=>!f.to||day<=f.to;
 const inRange=(day:string)=>(!f.from||day>=f.from)&&dateOK(day);
 const journal=data.journal.filter(e=>e.currency===currency&&dateOK(e.day)).sort(compareMovement);
 const currentReversals=new Set(data.journal.map(e=>e.reverses).filter(Boolean));
 const reversed=new Set(journal.map(e=>e.reverses).filter(Boolean));
 const byId=new Map(data.journal.map(e=>[e.id,e]));
 const allocations=new Map<string,NonNullable<Data["reportAlloc"]>>();
 const paidByInvoice=new Map<string,number>();
 for(const a of data.reportAlloc||[]){
  const list=allocations.get(a.payment)||[];list.push(a);allocations.set(a.payment,list);
  const e=byId.get(a.payment);
  if(e&&e.currency===currency&&(type==="invoice"&&f.invoiceView==="status"?!currentReversals.has(e.id):dateOK(e.day)&&!reversed.has(e.id))){
   paidByInvoice.set(a.invoice,(paidByInvoice.get(a.invoice)||0)+cents(a.amount));
  }
 }
 const invoiceParties=new Map(data.journal.filter(e=>e.invoice).map(e=>[e.invoice,e.party]));
 function projectAmount(e:Entry,leg:string){
  if(!f.project)return minorAmount(e);
  const origin=(e.reverses&&byId.get(e.reverses))||e;
  const shares=data.projectShares?.filter(s=>s.entry===origin.id);
  if(shares?.length)return shares.filter(s=>s.project===f.project).reduce((n,s)=>n+cents(s.amount),0);
  const parts=(allocations.get(origin.id)||[]).filter(a=>!allCodes.has(leg)||!invoiceParties.has(a.invoice)||invoiceParties.get(a.invoice)===leg);
  const source=data.originProject?.[origin.id]??(origin.project||((origin.kind||origin.bill||origin.taxSource||origin.taxSettlement)?"general":"unassigned"));
  let value=0,remainder=minorAmount(e);
  for(const a of parts){const v=cents(a.amount);remainder-=v;if(a.project===f.project)value+=v}
  return value+(source===f.project?remainder:0);
 }
 const bills=[...data.bills,...data.linked.map(b=>linkedBill(b,data))].filter(b=>b.currency===currency);
 if(type==="cheque"||type==="note"){
  const headers=["Sıra","Unvan","Tarih","Vade","Banka",...(f.serial?[type==="cheque"?"Çek numarası":"Senet numarası"]:[]),"Açıklama","Durum","Tutar"];
  let grand=0;const groups=new Map<string,ReportRow[]>();
  const amounts=new Map<string,number>();
  for(const b of bills.filter(b=>b.instrument===type).sort((a,b)=>a.due.localeCompare(b.due)||a.ref.localeCompare(b.ref))){
   const ev=b.events.filter(h=>!f.asOf||h.day<=f.asOf).at(-1);if(!ev)continue;
   const history=b.events.filter(h=>!f.asOf||h.day<=f.asOf);
   const collection=history.filter(h=>h.status==="bank").at(-1)?.account||"";
   const settlement=ev.status==="paid"?ev.account:"";
   const portfolio=ev.status==="held"?(b.outgoing?"issued":"held"):["bank","pledge"].includes(ev.status)?"bank":"outside";
   if((f.collection&&f.collection!==collection)||(f.settlement&&f.settlement!==settlement)||(f.portfolio&&f.portfolio!==portfolio))continue;
   const bank=b.bank||"",open=["held","bank","pledge","bounce"].includes(ev.status);
   if(!inRange(b.due)||(f.month&&!b.due.startsWith(f.month))||(f.bank&&bank!==f.bank)||(!party(b.party)&&!party(ev.party))||!project(ev.project)||(f.direction&&f.direction!==(b.outgoing?"out":"in"))||(f.status&&(f.status==="open"?!open:ev.status!==f.status)))continue;
   const month=b.due.slice(0,7),group=groups.get(month)||[],v=cents(b.amount);grand+=v;amounts.set(month,(amounts.get(month)||0)+v);
   group.push({key:b.id,cells:[String(group.length+1),account(b.party),date(b.issued),date(b.due),bank,...(f.serial?[b.ref]:[]),b.memo||ev.description||"",ev.status==="paid"&&b.outgoing?"Ödendi":stages[ev.status]||ev.status,money(v)]});groups.set(month,group);
  }
  for(const [month,group] of groups){const label=new Date(month+"-01T12:00:00Z").toLocaleDateString("tr-TR",{month:"long",year:"numeric"});rows.push({role:"group",cells:[label+" · "+money(amounts.get(month)!)+" "+currency]},...group)}
  return {headers,rows,totals:[["Genel toplam",grand]]};
 }
 function label(e:Entry){
  if(e.reverses)return "Ters kayıt";
  const instrument=bills.find(b=>b.payment===e.id||b.events.some(h=>h.entry===e.id));
  if(instrument)return (instrument.outgoing?"Verilen ":"Alınan ")+(instrument.instrument==="cheque"?"çek":"senet");
  return invoiceTypes[e.kind]||moves[e.kind]||(e.invoice?(e.party===e.dr?"Satış faturası":"Alış faturası"):cash(e.dr)==="bank"?"Gelen havale":cash(e.cr)==="bank"?"Giden havale":cash(e.dr)==="cash"?"Nakit tahsilat":cash(e.cr)==="cash"?"Nakit ödeme":"Cari fiş");
 }
 if(type==="invoice"){
  let net=0,vat=0,gross=0,buy=0,sale=0,returns=0;
  for(const event of journal){
   const reverse=!!event.reverses, statusView=f.invoiceView==="status";
   if((statusView&&reverse)||!inRange(event.day))continue;
   const e=reverse?byId.get(event.reverses):event;
   if(!e||(!e.invoice&&!invoiceTypes[e.kind])||!party(e.party)||!project(e.project))continue;
   const k=e.kind||(e.dr===e.party?"sale":"purchase"),v=minorAmount(e),d=e.details;
   const paid=data.reportAlloc?(paidByInvoice.get(e.invoice||"")||0):cents(e.paid);
   const state=paid>=v?"Kapandı":paid>0?"Kısmi":"Açık";
   const origin=d?.source||e.source||"Kaynak belirtilmemiş";
   if((f.kind&&k!==f.kind)||(f.vat&&!d?.lines?.some(l=>Number(l.vat)===Number(f.vat)))||(f.payment&&state!==f.payment)||(f.source&&origin.toLocaleLowerCase("tr-TR")!==f.source.toLocaleLowerCase("tr-TR")))continue;
   const isReturn=k.startsWith("return_"),cancelled=currentReversals.has(e.id);
   const sign=(isReturn?-1:1)*(reverse?-1:1)*(statusView&&cancelled?0:1),amount=v+cents(d?.withheld),tax=cents(d?.vat);
   // Legacy entries can lack a VAT breakdown. Do not infer their tax base.
   if(d){net+=sign*(amount-tax);vat+=sign*tax}gross+=sign*amount;
   if(isReturn)returns-=sign*amount;else if(["purchase","service_in"].includes(k))buy+=sign*amount;else sale+=sign*amount;
   const action=reverse?(f.from&&e.day<f.from?"Önceki dönem düzeltmesi · Ters kayıt":"Ters kayıt"):statusView&&cancelled?"İptal edilen fatura":isReturn?"İade faturası":"Normal fatura";
   const faceSign=(isReturn?-1:1)*(reverse?-1:1);
   rows.push({key:e.id,cells:[String(rows.length+1),date(event.day),(invoiceTypes[k]||k)+" · "+action,e.ref,account(e.party),d?money(faceSign*(amount-tax)):"—",d?money(faceSign*tax):"—",money(faceSign*amount),money(gross),reverse?event.description:e.description]});
  }
  return {headers:["Sıra","Tarih","Tür","Belge no","Unvan","Ara tutar","KDV","Tutar","Kümülatif toplam","Fatura açıklaması"],rows,totals:[["KDV hariç (ayrıştırılmış)",net],["KDV (ayrıştırılmış)",vat],["KDV dahil net toplam",gross],["Alış",buy],["Satış",sale],["İadeler",returns]]};
 }
 const bank=type==="bank",single=bank||type==="statement";
 const headers=bank?["Hareket no","Fiş no","Tarih","Saat","Tip","Giren","Çıkan","Açıklama","Bakiye"]:single?["Tarih","Fiş no","Açıklama","Tipi","Vade","Giren","Çıkan","Bakiye"]:["Tarih","Unvan","Türü","Açıklama","Giren","Çıkan","Bakiye"];
 let balance=0,inc=0,out=0,opening=0;
 const allCodes=new Set([...data.parties.map(p=>p.code),...data.accounts.filter(a=>["customer","supplier"].includes(a.type)).map(a=>a.code)]);
 type Movement={code:string;day:string;id:string;ref:string;name:string;label:string;note:string;due:string;clock:string;created?:string;incoming:number;outgoing:number;entry?:Entry};
 const movesList:Movement[]=[];
 for(const e of journal){
  const codes=single?[code]:[...new Set([e.dr,e.cr])].filter(c=>allCodes.has(c)&&party(c));
  for(const c of codes){
   if(!c||![e.dr,e.cr].includes(c))continue;
   const amount=projectAmount(e,c);if(!amount)continue;
   const title=label(e);
   const incoming=(bank?e.dr===c:e.cr===c)?amount:0,outgoing=amount-incoming;
   if((f.kind&&f.kind!==e.kind&&f.kind!==title)||(f.stock&&!e.details?.lines?.some(l=>(l.sku+" "+l.name).toLocaleLowerCase("tr-TR").includes(f.stock.toLocaleLowerCase("tr-TR")))))continue;
   const paymentAccount=cash(e.dr),receiptAccount=cash(e.cr);
   if(f.activity==="invoice"&&!e.invoice&&!invoiceTypes[e.kind]||f.activity==="pay"&&!["bank","cash"].includes(receiptAccount||"")||f.activity==="collect"&&!["bank","cash"].includes(paymentAccount||""))continue;
   movesList.push({code:c,day:e.day,id:e.id,ref:e.ref,name:account(c),label:title,note:e.description,due:e.due||e.details?.due||"",clock:e.clock||"",created:e.created,incoming,outgoing,entry:e});
  }
 }
 if(!bank&&!f.activity&&!f.stock&&!f.kind)for(const b of bills)for(const h of b.events){
  if(h.entry||!dateOK(h.day)||!project(h.project)||(single?h.party!==code:!party(h.party)))continue;
  movesList.push({code:h.party,day:h.day,id:b.id,ref:b.ref,name:account(h.party),label:(b.outgoing?"Verilen ":"Alınan ")+(b.instrument==="note"?"senet":"çek"),note:(stages[h.status]||h.status)+" · "+money(cents(b.amount))+" "+currency,due:b.due,clock:"",incoming:0,outgoing:0});
 }
 const balances=new Map<string,number>(),openings=new Map<string,number>();
 const ordered=movesList.sort(compareMovement);
 const groups=new Map<string,ReportRow[]>();
 for(const m of ordered){
  balance+=m.incoming-m.outgoing;
  const current=(balances.get(m.code)||0)+m.incoming-m.outgoing;
  balances.set(m.code,current);
  if(f.from&&m.day<f.from){opening=balance;openings.set(m.code,current);continue}
  inc+=m.incoming;out+=m.outgoing;
  const tail=[money(m.incoming),money(m.outgoing),money(current)];
  const start=rows.length;
  rows.push({key:m.id,cells:bank?[m.id,m.ref,date(m.day),m.clock,m.label,tail[0],tail[1],m.note,tail[2]]:single?[date(m.day),m.ref,m.note,m.label,date(m.due),...tail]:[date(m.day),m.name,m.label,m.note,...tail]});
  if(type==="detail"&&f.detail&&m.entry?.details?.lines){
   const d=m.entry.details;for(const l of d.lines||[])rows.push({role:"detail",key:m.id,cells:[l.name,l.note,"Fiyat "+l.price,"Miktar "+l.qty+" "+l.unit,"Tutar "+money(calc(l)[3])]});
   rows.push({role:"detail",cells:[(d.lines||[]).length+" kalem · "+Array.from(new Set(d.lines?.map(l=>l.unit))).map(u=>((d.lines||[]).filter(l=>l.unit===u).reduce((a,l)=>a+Number(l.qty),0)).toLocaleString("tr-TR")+" "+u).join(", "),"İskonto "+money(cents(d.discount)),"KDV "+money(cents(d.vat)),"Fatura toplamı "+money(minorAmount(m.entry)+cents(d.withheld))]});
  }
  if(type==="detail"&&f.groupByParty){
   const group=groups.get(m.code)||[];
   group.push(...rows.splice(start));groups.set(m.code,group);
  }
 }
 if(type==="detail"){
  const carry=(c:string):ReportRow=>({role:"total",cells:["Devir",account(c),"","","","",money(openings.get(c)||0)]});
  if(f.groupByParty){
   for(const c of Array.from(balances.keys()).sort()){
    rows.push({role:"group",cells:[c+" · "+account(c)]});
    if(f.from&&f.carry&&openings.has(c))rows.push(carry(c));
    rows.push(...(groups.get(c)||[]));
   }
  }else if(f.from&&f.carry)rows.unshift(...Array.from(openings.keys()).sort().map(carry));
 }
 if(type!=="detail"&&f.from&&f.carry)rows.unshift({role:"total",cells:bank?["","Devir",date(new Date(Date.parse(f.from+"T12:00:00Z")-86400000).toISOString()),"","","","","",money(opening)]:Array.from({length:headers.length},(_,i)=>i===0?"Devir":i===headers.length-1?money(opening):"")});
 totals.push(["Devir",opening],[bank?"Yatan toplam":"Giren toplam",inc],[bank?"Çekilen toplam":"Çıkan toplam",out],[bank?"Bakiye":type==="detail"?"Genel net bakiye":balance<0?"Kalan bakiye · Borç":balance>0?"Kalan bakiye · Alacak":"Kalan bakiye",balance]);
 return {headers,rows,totals};
}

export function reportWorkbookRows(result:Result,companyName:string,title:string,now:string,period:string,footer:string){
  const amounts=["Giren","Çıkan","Borç","Alacak","Bakiye","Tutar","Ara tutar","KDV","Kümülatif toplam","Alış","Satış","Tahsilat","Ödeme","Ödenen","Açık","Ödenecek","Tahsil edilecek","Risk","Fark","Limit","Toplam risk","Aşım","Açık alacak","Açık borç","Ödenecek çek","Ödenecek senet","Verilen çek","Alınan çek","Verilen senet","Alınan senet","Çeke / senede bağlı","ERP bakiyesi","Bildirilen bakiye"];
  return [[companyName,title,now],[period],result.headers,...result.rows.map(r=>r.cells.map((s,i)=>r.role!=="detail"&&amounts.includes(result.headers[i])&&/^-?[\d.]+,\d{2}$/.test(s)?Number(s.replaceAll(".","").replace(",",".")):s)),...result.totals.map(([k,v])=>[k,v/100]),[footer]];
}
