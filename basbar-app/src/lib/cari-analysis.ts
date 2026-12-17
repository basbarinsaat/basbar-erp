import {linkedBill,minorAmount,type Data,type Entry} from "./trade.ts";
import {buildReport,defaults,money,date,type Result} from "./finance-reports.ts";
export const agingLabels=["Vadesi gelmemiş","Bugün vadeli","1–30 gün gecikmiş","31–60 gün gecikmiş","61–90 gün gecikmiş","91–180 gün gecikmiş","180 gün üzeri","Vade belirtilmemiş"];
export function ageBucket(day:string,due:string){
 if(!due)return 7;
 const days=(Date.parse(day)-Date.parse(due))/86400000;
 return days<0?0:days===0?1:days<=30?2:days<=60?3:days<=90?4:days<=180?5:6;
}
export function distribution(items:{id:string;due:string;open:number}[],amount:number){
 const parts:Record<string,number>={};
 for(const item of [...items].sort((a,b)=>(a.due||"9999").localeCompare(b.due||"9999")||a.id.localeCompare(b.id))){
  const used=Math.min(amount,item.open);if(used>0){parts[item.id]=used;amount-=used}
 }
 return parts;
}
export function partyBook(data:Data,code:string,currency:string,day:string){
 const entries=data.journal.filter(e=>e.currency===currency&&e.day<=day);
 const byId=new Map(entries.map(e=>[e.id,e])),reversed=new Set(entries.map(e=>e.reverses));
 const ours=entries.filter(e=>e.dr===code||e.cr===code);
 const bills=[...data.bills,...data.linked.map(b=>linkedBill(b,data))].filter(b=>b.currency===currency).map(b=>({...b,event:b.events.filter(e=>e.day<=day).at(-1)})).filter(b=>b.event&&(b.party===code||b.event.party===code));
 const openBills=bills.filter(b=>["held","pledge","bank","bounce"].includes(b.event!.status));
 const active=(e:Entry)=>!e.reverses&&!reversed.has(e.id);
 const amounts=data.reportAlloc?.filter(a=>byId.has(a.payment)&&!reversed.has(a.payment))||[];
 const invoices=ours.filter(e=>e.invoice&&e.party===code&&active(e)).map(e=>{
 const paid=amounts.filter(a=>a.invoice===e.invoice).reduce((n,a)=>n+Math.round(Number(a.amount)*100),0);
 const pledged=openBills.filter(b=>b.invoice===e.invoice).reduce((n,b)=>n+Math.round(Number(b.amount)*100),0);
 const amount=minorAmount(e),due=e.due||e.details?.due||"";
 return {e,id:e.invoice!,due,paid,pledged,amount,open:Math.max(0,amount-paid-pledged),owed:e.cr===code,bucket:ageBucket(day,due)};
 });
 const cash=new Set(data.accounts.filter(a=>["bank","cash"].includes(a.type)).map(a=>a.code));
 const payments=ours.filter(e=>active(e)&&(cash.has(e.dr)||cash.has(e.cr))).map(e=>({e,paid:e.dr===code,advance:!!data.advances?.includes(e.id),available:Math.max(0,minorAmount(e)-amounts.filter(a=>a.payment===e.id).reduce((n,a)=>n+Math.round(Number(a.amount)*100),0))}));
 const sum=(incoming:boolean)=>ours.reduce((n,e)=>n+((incoming?e.cr:e.dr)===code?minorAmount(e):0),0);
 return {entries:ours,bills,openBills,invoices,payments,debit:sum(false),credit:sum(true),balance:sum(true)-sum(false)};
}
export const reportNames=["Cari kart listesi","Cari bakiye listesi","Borçlu cariler","Alacaklı cariler","Bakiyesi sıfır olan cariler","Hareket görmeyen cariler","Cari grup raporu","Cari risk raporu","Cari vade raporu","Cari yaşlandırma raporu","Açık faturalar raporu","Cari bazlı proje raporu","Cari mutabakat raporu"];
export type PartyBook=ReturnType<typeof partyBook>;
export function partyReport(data:Data,cards:Record<string,Record<string,string>>,kind:number,unit:string,day:string,search:string):Result{
 const rows:Result["rows"]=[],totals:Result["totals"]=[];let debit=0,credit=0;
 let headers=["Kod","Unvan","Grup","Borç","Alacak","Bakiye"];
 const normalize=(x:string)=>x.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/\p{M}/gu,"").replaceAll("ı","i");
 if(kind===7)headers=["Cari","Açık borç","Açık alacak","Verilen çek","Alınan çek","Verilen senet","Alınan senet","Karşılıksız (dahil)","Verilen avans","Alınan avans","Toplam risk","Limit","Aşım"];
 if(kind===8||kind===10)headers=["Cari","Fatura","Tarih","Vade","Tutar","Ödenen","Çeke / senede bağlı","Açık"];
 if(kind===9)headers=["Cari","Vade durumu","Ödenecek","Tahsil edilecek"];
 if(kind===11)headers=["Cari","Proje","Alış","Satış","Ödeme","Tahsilat","Ödenecek çek","Ödenecek senet","Açık borç","Açık alacak"];
 const groupTotals=new Map<string,number[]>(),parentTotals=new Map<string,number[]>();
 for(const p of data.parties){
  const c=cards[p.code]||{};if(!normalize([p.name,p.code,c.display,c.short,p.phone,c.group,c.subgroup,c.vkn].join(" ")).includes(normalize(search)))continue;
  const book=partyBook(data,p.code,unit,day);
  if(kind===2&&book.balance>=0||kind===3&&book.balance<=0||kind===4&&book.balance!==0||kind===5&&book.entries.length)continue;
  if(kind===6){const group=[c.group||"Grupsuz",c.subgroup].filter(Boolean).join(" / ");const t=groupTotals.get(group)||[0,0];t[0]+=book.debit;t[1]+=book.credit;groupTotals.set(group,t);const parent=c.group||"Grupsuz";const pt=parentTotals.get(parent)||[0,0];pt[0]+=book.debit;pt[1]+=book.credit;parentTotals.set(parent,pt)}
  else if(kind===7){
   const receivable=book.invoices.filter(i=>!i.owed).reduce((s,i)=>s+i.open,0),instruments=book.openBills.filter(b=>!b.outgoing).reduce((s,b)=>s+Math.round(Number(b.amount)*100),0);
   const advance=book.payments.filter(t=>t.paid&&t.advance).reduce((s,t)=>s+t.available,0);
   const risk=receivable+instruments+advance,limit=c.currency===unit&&c.limit?Math.round(Number(c.limit)*100):null;
   const debt=book.invoices.filter(i=>i.owed).reduce((s,i)=>s+i.open,0);
   const outstanding=(kind:string,out:boolean)=>book.openBills.filter(b=>b.instrument===kind&&b.outgoing===out).reduce((n,b)=>n+Math.round(Number(b.amount)*100),0);
   const bounced=book.openBills.filter(b=>b.instrument==="cheque"&&b.event?.status==="bounce").reduce((n,b)=>n+Math.round(Number(b.amount)*100),0);
   const received=book.payments.filter(t=>!t.paid&&t.advance).reduce((s,t)=>s+t.available,0);
   rows.push({key:p.code,cells:[p.name,...[debt,receivable,outstanding("cheque",true),outstanding("cheque",false),outstanding("note",true),outstanding("note",false),bounced,advance,received,risk].map(money),limit===null?"—":money(limit),limit===null?"—":money(Math.max(0,risk-limit))]});
  }else if(kind===8||kind===10){
   for(const i of book.invoices.filter(i=>i.open>0).sort((a,b)=>a.due.localeCompare(b.due)))rows.push({key:i.e.id,cells:[p.name,i.e.ref,date(i.e.day),date(i.due),...[i.amount,i.paid,i.pledged,i.open].map(money)]});
  }else if(kind===9){
   for(let k=0;k<agingLabels.length;k++){const inv=book.invoices.filter(i=>i.bucket===k&&i.open);if(inv.length)rows.push({key:p.code,cells:[p.name,agingLabels[k],...([true,false].map(owed=>money(inv.filter(i=>i.owed===owed).reduce((n,i)=>n+i.open,0))))]})}
  }else if(kind===11){
   for(const project of [{id:"general",name:"MERKEZ"},{id:"unassigned",name:"Projesi belirtilmemiş"},...data.projects]){
    const inv=book.invoices.filter(i=>(i.e.project||"general")===project.id);
    const cash=(activity:string)=>buildReport(data,"statement",{...defaults,to:day,project:project.id,activity},unit,p.code).totals[activity==="pay"?2:1][1];
    const payment=cash("pay"),collection=cash("collect");
    const pending=book.openBills.filter(b=>b.outgoing&&(b.event?.project||"general")===project.id);
    const returns=book.entries.filter(e=>["return_in","return_out"].includes(e.kind)&&!book.entries.some(r=>r.reverses===e.id)&&(e.project||"general")===project.id);
    if(!inv.length&&!payment&&!collection&&!pending.length&&!returns.length)continue;
    const outstanding=(kind:string)=>pending.filter(b=>b.instrument===kind).reduce((n,b)=>n+Math.round(Number(b.amount)*100),0);
    const sum=(owed:boolean,open:boolean)=>inv.filter(i=>i.owed===owed).reduce((n,i)=>n+(open?i.open:i.amount+Math.round(Number(i.e.details?.withheld||0)*100)),0)-(open?0:returns.filter(e=>e.kind===(owed?"return_out":"return_in")).reduce((n,e)=>n+minorAmount(e)+Math.round(Number(e.details?.withheld||0)*100),0));
    rows.push({key:p.code,cells:[p.name,project.name,...[sum(true,false),sum(false,false),payment,collection,outstanding("cheque"),outstanding("note"),sum(true,true),sum(false,true)].map(money)]});
   }
  }else rows.push({key:p.code,cells:[c.display||p.code,p.name,c.group||"—",money(book.debit),money(book.credit),money(book.balance)]});
  debit+=book.debit;credit+=book.credit;
 }
 if(kind===6){headers=["Grup","Borç","Alacak","Bakiye"];for(const [parent,[d,c]] of parentTotals){rows.push({role:"total",cells:[parent,money(d),money(c),money(c-d)]});for(const [g,[debit,credit]] of groupTotals)if(g.startsWith(parent+" / "))rows.push({cells:[g,money(debit),money(credit),money(credit-debit)]})}}
 if(kind<=6)totals.push(["Borç",debit],["Alacak",credit],["Genel net bakiye",credit-debit]);
 return {headers,rows,totals};
}
