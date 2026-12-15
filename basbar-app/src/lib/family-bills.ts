import type { FamilyObligation, FamilyCurrency } from "./family-finance";

export type Settlement = {
  id: string; household_id: string; obligation_id: string;
  due_date: string; transaction_id: string;
};
export type BillStatus = "paid" | "overdue" | "upcoming" | "later";
export type BillOccurrence = {
  obligation_id: string; label: string; due_date: string; status: BillStatus;
  expected_amount: string | null; currency: FamilyCurrency;
  settlement_id: string | null;
};
function validIso(date:string):boolean {
 if(!/^\d{4}-\d\d-\d\d$/.test(date))return false;
 const dt=new Date(date+"T00:00:00.000Z");
 return Number.isFinite(dt.getTime())&&dt.toISOString().slice(0,10)===date;
}
function nextDate(origin:string,months:number):string {
 const [y,m,d]=origin.split("-").map(Number);
 const first=new Date(Date.UTC(y,m-1+months,1));
 const last=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
 return [first.getUTCFullYear(),String(first.getUTCMonth()+1).padStart(2,"0"),
  String(Math.min(last,d)).padStart(2,"0")].join("-");
}
function addDays(date:string,days:number):string {
 const d=new Date(date+"T00:00:00.000Z");
 d.setUTCDate(d.getUTCDate()+days);
 return d.toISOString().slice(0,10);
}
export function buildFamilyBillCalendar(
 obligations: FamilyObligation[],settlements:Settlement[],householdId:string,
 today:string,daysBefore=7,daysAfter=90,
):BillOccurrence[]{
 if(!validIso(today)||!Number.isInteger(daysBefore)||daysBefore<0||daysBefore>60||
    !Number.isInteger(daysAfter)||daysAfter<0||daysAfter>366)
  throw new Error("Geçersiz hatırlatma dönemi");
 const found=new Set<string>();
 const paid=new Map<string,string>();
 for(const x of settlements) {
  if(x.household_id!==householdId||!validIso(x.due_date)||
      paid.has(x.obligation_id+":"+x.due_date))throw new Error("Ödeme kayıtlarının bütünlüğü bozuk");
  paid.set(x.obligation_id+":"+x.due_date,x.id);
 }
 const horizon=addDays(today,daysAfter);
 const occurrences:BillOccurrence[]=[];
 for(const o of obligations) {
   if(!o.is_active)continue;
   if(found.has(o.id)||!validIso(o.next_due_date))throw new Error("Mükerrer / geçersiz vade");
   found.add(o.id);
   const step=o.frequency==="once"?0:o.frequency==="monthly"?1:
     o.frequency==="quarterly"?3:o.frequency==="yearly"?12:-1;
   if(step<0)throw new Error("Desteklenmeyen ödeme dönemi");
   // Include past unpaid obligations even when they are months old.
   for(let i=0;i<2400;i++) {
     const due=step===0?o.next_due_date:nextDate(o.next_due_date,i*step);
     if(due>horizon)break;
     const settlement=paid.get(o.id+":"+due)??null;
     const status:BillStatus=settlement?"paid":due<today?"overdue":
       due<=addDays(today,daysBefore)?"upcoming":"later";
     if(status!=="paid")occurrences.push({
       obligation_id:o.id,label:o.label,due_date:due,status,
       expected_amount:o.expected_amount,currency:o.currency,settlement_id:null,
     });
     if(step===0)break;
     // Prevent unbounded history expansion while still showing early overdue bills.
     if(occurrences.length>20000)throw new Error("Ödeme takvimi rapor sınırı aşıldı");
   }
 }
 return occurrences.sort((a,b)=>a.due_date.localeCompare(b.due_date)||a.label.localeCompare(b.label,"tr-TR"));
}
export function summarizeBillAlerts(rows:BillOccurrence[]){
 return {overdue:rows.filter(x=>x.status==="overdue").length,
   upcoming:rows.filter(x=>x.status==="upcoming").length};
}
