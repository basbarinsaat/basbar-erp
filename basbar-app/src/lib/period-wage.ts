import {wage2026} from "./wage-2026.ts";
export function periodWage(monthly:number,payDays:number,insuredDays:number,extras:number,previous:number,exemptionBase:number,eligible:boolean,support:boolean,advances:number,deductions:number,paid:number){
 if(!Number.isSafeInteger(monthly)||monthly<=0||monthly>100000000000||!Number.isFinite(payDays)||payDays<0||payDays>30||Math.round(payDays*100)/100!==payDays||!Number.isInteger(insuredDays)||insuredDays<0||insuredDays>30)throw Error("Sözleşme ve günleri kontrol edin.");
 if(![extras,previous,exemptionBase,advances,deductions,paid].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=100000000000))throw Error("Tutarları kontrol edin.");
 const earned=Math.round(monthly*Math.round(payDays*100)/3000),gross=earned+extras;
 if(!insuredDays&&gross)throw Error("Kazanç varsa onaylı prim gününü girin.");
 const result=insuredDays?wage2026(gross,previous,exemptionBase,eligible,insuredDays,support):{insured:0,pension:0,unemployment:0,base:0,tax:0,exempt:0,stamp:0,net:0};
 return {...result,monthly,payDays,insuredDays,extras,earned,gross,previous,exemptionBase,eligible,support,advances,deductions,paid,remaining:result.net-advances-deductions-paid};
}