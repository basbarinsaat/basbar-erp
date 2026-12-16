"use client";
import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";
import { validateFinanceCashReport } from "../lib/live-cash-validation";
import { validateFinanceCounterpartyReport } from "../lib/live-cari-validation";

type Currency="TRY"|"USD"|"EUR";
type Values={receivable:bigint|null;payable:bigint|null;bank:bigint|null;cash:bigint|null};
type Result={state:"loading"|"ready"|"error";value?:{first:bigint|null;second:bigint|null};message?:string};
function readCents(value:string):bigint{
  if(typeof value!=="string"|| !/^-?(0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value))
    throw Error("Mali gösterge tutarı geçersiz.");
  const negative=value.startsWith("-");
  const [whole,fraction=""]=(negative?value.slice(1):value).split(".");
  const amount=BigInt(whole)*BigInt(100)+BigInt(fraction.padEnd(2,"0"));
  if(amount>BigInt("999999999999999999"))throw Error("Mali tutar güvenli sınırı aşıyor.");
  return negative?-amount:amount;
}
function money(c:bigint,currency:Currency){
  const neg=c<BigInt(0);const abs=neg?-c:c;
  return (neg?"-":"")+(abs/BigInt(100)).toString().replace(/\B(?=(\d{3})+(?!\d))/g,".")+
    ","+(abs%BigInt(100)).toString().padStart(2,"0")+" "+(currency==="TRY"?"₺":currency);
}
function cashPositions(raw:unknown){
  const report=validateFinanceCashReport(raw);
  let bank:bigint|null=null,cash:bigint|null=null;
  for(const a of report.accounts){
    const value=readCents(a.balance);
    if(a.kind==="bank")bank=(bank??BigInt(0))+value;
    else cash=(cash??BigInt(0))+value;
  }
  return {first:bank,second:cash};
}
function partyPositions(raw:unknown){
  const report=validateFinanceCounterpartyReport(raw);
  if(!report.parties.length)return {first:null,second:null};
  let receivable=BigInt(0),payable=BigInt(0);
  for(const party of report.parties){
    const value=readCents(party.balance);
    const companyValue=party.kind==="customer"?value:-value;
    if(companyValue>=BigInt(0))receivable+=companyValue;
    else payable-=companyValue;
  }
  return {first:receivable,second:payable};
}
export default function LiveExecutiveFinance({companyId}:{companyId:string}){
  const [db]=useState(()=>createClient());
  const [currency,setCurrency]=useState<Currency>("TRY");
  const [refresh,setRefresh]=useState(0);
  const [cash,setCash]=useState<Result>({state:"loading"});
  const [parties,setParties]=useState<Result>({state:"loading"});
  useEffect(()=>{
    let active=true;
    setCash({state:"loading"});setParties({state:"loading"});
    async function get(procedure:string,parse:(raw:unknown)=>{first:bigint|null;second:bigint|null},save:(value:Result)=>void){
      try{
        const r=await db.rpc(procedure,{p_company_id:companyId,p_currency:currency});
        if(!active)return;
        if(r.error){
          save({state:"error",message:r.error.code==="42501"?"Yetki bulunmuyor.":"Finansal kaynak hazır değil."});
        }else save({state:"ready",value:parse(r.data)});
      }catch{
        if(active)save({state:"error",message:"Mali veri doğrulanamadı."});
      }
    }
    void get("get_finance_cash_accounts",cashPositions,setCash);
    void get("get_finance_counterparties",partyPositions,setParties);
    return ()=>{active=false};
  },[companyId,currency,db,refresh]);
  const cards=[
    {label:"Cari alacak",source:parties,index:"first" as const},
    {label:"Cari borç",source:parties,index:"second" as const},
    {label:"Banka muhasebe bakiyesi",source:cash,index:"first" as const},
    {label:"Kasa muhasebe bakiyesi",source:cash,index:"second" as const},
  ];
  return <section className="space-y-4 rounded-xl border bg-white p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-bold">Şirket Mali Görünümü</h2>
        <p className="mt-1 text-xs text-gray-600">Seçili şirkette kayıtlı muhasebe fişleri · Bağımsız banka teyidi değildir.</p></div>
      <div className="flex gap-2">
        <select aria-label="Mali görünüm para birimi" className="rounded-lg border p-2"
          value={currency} onChange={e=>setCurrency(e.target.value as Currency)}>
          {(["TRY","USD","EUR"] as const).map(v=><option key={v}>{v}</option>)}
        </select>
        <button className="rounded-lg border px-3 py-2" onClick={()=>setRefresh(v=>v+1)}>Yenile</button>
      </div>
    </div>
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(card=>{
        const result=card.source;
        const amount=result.value?.[card.index];
        const label=result.state==="loading"?"Yükleniyor…":
          result.state==="error"?result.message??"Kaynak hatası":
          typeof amount==="bigint"?money(amount,currency):
          "Tanımlı hesap bulunamadı";
        return <div className="rounded-lg border p-4" key={card.label}>
          <dt className="text-sm text-gray-600">{card.label}</dt>
          <dd className={"mt-2 text-lg font-semibold "+(result.state==="error"?"text-red-700":"")}>{label}</dd>
        </div>;
      })}
    </dl>
    <p className="text-xs text-gray-500">Bu görünüm kayıtlı finansal hesap bakiyeleridir. Kira, taşınmaz, stok ve diğer varlıkların tamamını kapsayan konsolide mali tablo değildir. Farklı para birimleri toplanmaz.</p>
  </section>;
}
