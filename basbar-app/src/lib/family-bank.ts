export const BANKS={
 garanti:"Garanti BBVA",yapi_kredi:"Yapı Kredi",ziraat:"Ziraat Bankası",
 enpara:"Enpara",isbank:"Türkiye İş Bankası",akbank:"Akbank",
 vakifbank:"VakıfBank",halkbank:"Halkbank",qnb:"QNB",denizbank:"DenizBank",
 teb:"TEB",kuveyt_turk:"Kuveyt Türk",other:"Diğer banka",
} as const;
export type BankCode=keyof typeof BANKS;
export function normalizeTurkishIban(s:string):string{
 const candidate=s.toUpperCase().replace(/\s/g,"");
 if(!/^TR\d{24}$/.test(candidate))throw Error("Türkiye IBAN'ı TR ile başlayan 26 karakter olmalı.");
 const shifted=candidate.slice(4)+candidate.slice(0,4);
 let mod=0;
 for(const char of shifted){
  const val=/[0-9]/.test(char)?char:String(char.charCodeAt(0)-55);
  for(const digit of val)mod=(mod*10+Number(digit))%97;
 }
 if(mod!==1)throw Error("IBAN kontrol basamakları geçersiz.");
 return candidate;
}
export function cardLastFour(pan:string):string{
 const digits=pan.replace(/[ -]/g,"");
 if(!/^\d{16}$/.test(digits))throw Error("Kart numarası 16 haneli olmalı.");
 let sum=0;
 for(let i=0;i<digits.length;i++){
  let d=Number(digits[digits.length-1-i]);
  if(i%2===1){d*=2;if(d>9)d-=9;}
  sum+=d;
 }
 if(sum%10!==0)throw Error("Kart numarası kontrol basamağı geçersiz.");
 return digits.slice(-4);
}
export function maskedIban(s:string|null){return s?"TR•• •••• •••• •••• •••• "+s.slice(-4):"—";}
export function maskedCard(last4:string|null){return last4?"•••• •••• •••• "+last4:"—";}

export function guessLegacyBank(institution:string):BankCode{
 const value=institution.toLocaleLowerCase("tr").replace(/[^a-zçğıöşü0-9]/g,"");
 const checks:readonly [string,BankCode][]=[
  ["garanti","garanti"],["yapıkredi","yapi_kredi"],["ziraat","ziraat"],
  ["enpara","enpara"],["işbank","isbank"],["işbankası","isbank"],
  ["akbank","akbank"],["vakıf","vakifbank"],["halk","halkbank"],
  ["qnb","qnb"],["deniz","denizbank"],["teb","teb"],["kuveyt","kuveyt_turk"]
 ];
 return checks.find(([token])=>value.includes(token))?.[1]??"other";
}
