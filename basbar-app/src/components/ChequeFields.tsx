"use client";
import type { Data,Fields } from "../lib/trade";
export function bankShort(name:string) {
  return name.replace(/ ANONİM ŞİRKETİ$| A\.Ş\.$/u,"").replace(/ BANKASI$/u,"");
}
export async function chequePhoto(file?:File) {
  if(!file)return "";
  if(!["image/png","image/jpeg"].includes(file.type)||file.size>1500000)throw Error("Her yüz için en fazla 1,5 MB PNG veya JPEG seçin.");
  return new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(Error("Görsel okunamadı"));reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.readAsDataURL(file)});
}
export default function ChequeFields({data,out,currency,values,change}:{data:Data;out:boolean;currency:string;values:Fields;change:(k:string,v:string)=>void}){
 const profile=data.bankProfiles?.find(p=>p.code===values.bankAccount);
 return <>{out?<><label>Banka hesabı<select required value={values.bankAccount||""} onChange={e=>change("bankAccount",e.target.value)}><option value="">Hesap seçin</option>{data.bankProfiles?.filter(p=>p.currency===currency).map(p=><option key={p.code} value={p.code}>{p.name} · {p.bank}</option>)}</select></label>
 {profile&&[["Banka","bank"],["Şube","branch"],["Şube kodu","branchCode"],["Hesap numarası","number"],["IBAN","iban"],["Hesap sahibi","holder"],["Ticari unvan","legalOwner"]].map(([label,k])=><label key={k}>{label}<input readOnly value={profile[k]||""}/></label>)}</>:<>
 <label>Banka<input list="cheque-bank-catalog" required value={values.bank||""} onChange={e=>change("bank",e.target.value)}/></label><datalist id="cheque-bank-catalog">{data.bankNames?.map(n=><option key={n} value={n}>{bankShort(n)}</option>)}</datalist>
 <label>Şube kodu<input required inputMode="numeric" pattern="[0-9]+" value={values.branch||""} onChange={e=>change("branch",e.target.value.replace(/\D/g,""))}/></label>
 <label>Hesap numarası<input required value={values.account_no||""} onChange={e=>change("account_no",e.target.value)}/></label>
 <label>Çekin asıl sahibi (keşideci)<input required value={values.holder||""} onChange={e=>change("holder",e.target.value)}/></label></>}
 {["front","back"].map((side,i)=><label key={side}>Çek {i?"arka":"ön"} yüzü<input type="file" accept="image/png,image/jpeg" onChange={async e=>{try{change(side,await chequePhoto(e.target.files?.[0]))}catch(ex){e.target.value="";change(side,"");alert(String(ex))}}}/></label>)}</>
}
