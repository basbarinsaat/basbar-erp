import type { BillOccurrence } from "./family-bills";
export function exportFamilyBillIcs(
 rows:BillOccurrence[], generatedAt:Date, alarmDays=3,
):string {
 if(!Number.isInteger(alarmDays)||alarmDays<0||alarmDays>60||!Number.isFinite(generatedAt.getTime()))
   throw new Error("Takvim hatırlatma parametresi geçersiz");
 const clean=(s:string)=>s.replace(/\\/g,"\\\\").replace(/\r?\n/g,"\\n")
   .replace(/,/g,"\\,").replace(/;/g,"\\;");
 const now=generatedAt.toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/,"Z");
 const output=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//BASBAR ERP//Family Bills//TR",
   "CALSCALE:GREGORIAN","METHOD:PUBLISH"];
 const unique=new Set<string>();
 for(const row of rows) {
  if(row.status==="paid")continue;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(row.due_date)||row.label.length>180||
      !/^[0-9a-f-]{36}$/i.test(row.obligation_id))throw new Error("Takvim kaydı geçersiz");
  const key=row.obligation_id+":"+row.due_date;
  if(unique.has(key))throw new Error("Mükerrer takvim kaydı");
  unique.add(key);
  const date=row.due_date.replaceAll("-","");
  output.push("BEGIN:VEVENT",
    "UID:"+key.replace(":","-")+"@family.basbar.local",
    "DTSTAMP:"+now,"DTSTART;VALUE=DATE:"+date,
    "SUMMARY:"+clean("Ödeme: "+row.label),
    "DESCRIPTION:"+clean("Kurum ödeme planı. Ödendi bilgisi banka tarafından doğrulanmaz."),
    "TRANSP:TRANSPARENT",
    "BEGIN:VALARM","ACTION:DISPLAY",
    "DESCRIPTION:"+clean(row.label+" ödeme vadesi yaklaşıyor"),
    "TRIGGER:-P"+alarmDays+"D","END:VALARM","END:VEVENT");
  if(output.length>15000)throw new Error("Takvimde çok fazla kayıt var");
 }
 output.push("END:VCALENDAR");
 return output.join("\r\n")+"\r\n";
}
