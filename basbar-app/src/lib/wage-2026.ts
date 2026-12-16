// All inputs and results are integer kuruş. Standard full-month private-sector 4/a wages.
const minimum = 3303000;
function incomeTax(base: number) {
  let lower = 0, numerator = 0;
  for (const [upper, rate] of [[19000000,15],[40000000,20],[150000000,27],[530000000,35],[Infinity,40]]) {
    numerator += Math.max(0,Math.min(base,upper)-lower)*rate;
    if(base<=upper) break;
    lower=upper;
  }
  return Math.round(numerator/100);
}
export function wage2026(gross:number, previous:number, exemptionBase:number, eligible:boolean) {
  if(![gross,previous,exemptionBase].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000000)||gross<minimum) throw Error("Tam ay brüt ücretini ve önceki matrahları kontrol edin.");
  const insured=Math.min(gross,29727000);
  const pension=Math.round(insured*14/100), unemployment=Math.round(insured/100);
  const base=gross-pension-unemployment;
  const tax=incomeTax(previous+base)-incomeTax(previous);
  const exempt=eligible?Math.min(tax,incomeTax(exemptionBase+2807550)-incomeTax(exemptionBase)):0;
  const stamp=Math.round((gross-(eligible?minimum:0))*759/100000);
  return {insured,pension,unemployment,base,tax,exempt,stamp,net:gross-pension-unemployment-tax+exempt-stamp};
}