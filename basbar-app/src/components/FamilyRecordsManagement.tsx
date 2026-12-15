"use client";
import { useRef, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
import { sqlAmount } from "../lib/family-finance";

type Person={id:string;display_name:string;relationship:string};
type Asset={id:string;label:string;detail:string;estimated_value:string|null;owner_person_id:string|null;used_by_person_id:string|null;currency:string;category:string};
type Account={id:string;label:string;institution:string;credit_limit:string|null;statement_day:number|null;due_day:number|null;is_active:boolean;owner_person_id:string|null;currency:string;kind:string};
type Obligation={id:string;label:string;provider:string;reference_hint?:string;expected_amount:string|null;frequency:string;next_due_date:string;is_active:boolean;payer_person_id:string|null;asset_id:string|null;account_id:string|null;currency:string};
type FamilyRecords={people:Person[];assets:Asset[];accounts:Account[];obligations:Obligation[]};
type Table="family_people"|"family_assets"|"family_accounts"|"family_obligations";
const tableNames:Record<Table,string>={
  family_people:"Aile bireyi",family_assets:"Gayrimenkul / araç",
  family_accounts:"Hesap / kart",family_obligations:"Kurum ödemesi / abonelik",
};
const field="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
const option=<option value="">Belirtilmedi</option>;
const yesNo=[["true","Aktif"],["false","Pasif"]] as const;
const familyKinds={
  self:"Kendim",spouse:"Eş",child:"Çocuk",parent:"Ebeveyn",sibling:"Kardeş",other:"Diğer",
};
const frequencyNames={once:"Tek sefer",monthly:"Aylık",quarterly:"3 ayda bir",yearly:"Yıllık"};

export default function FamilyRecordsManagement({
  householdId,records,onRefresh,canWrite,
}: {householdId:string;records:FamilyRecords;onRefresh:()=>void;canWrite:boolean}) {
  const [db]=useState(createClient);
  const [table,setTable]=useState<Table>("family_obligations");
  const [selected,setSelected]=useState("");
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const busy=useRef(false);
  const entries=table==="family_people"?records.people:
    table==="family_assets"?records.assets:
    table==="family_accounts"?records.accounts:records.obligations;
  const selectedItem=entries.find((x)=>x.id===selected);
  function getName(item:{id:string;label?:string;display_name?:string}) {
    return item.label??item.display_name??item.id;
  }
  function lookupPerson(name:string,value:string|null) {
    return <select name={name} className={field} defaultValue={value??""}>{option}
      {records.people.map(x=><option key={x.id} value={x.id}>{x.display_name}</option>)}</select>;
  }
  async function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(!canWrite||!selectedItem||busy.current)return;
    busy.current=true;setError("");setMessage("");
    const f=new FormData(e.currentTarget);
    const get=(key:string)=>String(f.get(key)??"").trim();
    const optional=(key:string)=>get(key)||null;
    const values:Record<string,string|number|boolean|null>={label:get("label")};
    try {
      if(table==="family_people") {
        delete values.label;
        values.display_name=get("display_name");
        values.relationship=get("relationship");
      } else if(table==="family_assets") {
        values.detail=get("detail");
        values.estimated_value=get("estimated_value")?sqlAmount(get("estimated_value")):null;
        values.owner_person_id=optional("owner_person_id");
        values.used_by_person_id=optional("used_by_person_id");
      } else if(table==="family_accounts") {
        values.institution=get("institution");
        values.credit_limit=get("credit_limit")?sqlAmount(get("credit_limit")):null;
        values.statement_day=get("statement_day")?Number(get("statement_day")):null;
        values.due_day=get("due_day")?Number(get("due_day")):null;
        values.is_active=get("is_active")==="true";
        values.owner_person_id=optional("owner_person_id");
      } else {
        values.provider=get("provider");
        values.reference_hint=get("reference_hint");
        values.expected_amount=get("expected_amount")?sqlAmount(get("expected_amount")):null;
        values.frequency=get("frequency");
        values.next_due_date=get("next_due_date");
        values.is_active=get("is_active")==="true";
        values.payer_person_id=optional("payer_person_id");
        values.asset_id=optional("asset_id");
        values.account_id=optional("account_id");
      }
      const response=await db.from(table).update(values)
        .eq("household_id",householdId).eq("id",selected).select("id").single();
      if(response.error||!response.data)throw Error("Kayıt değiştirilmedi.");
      setMessage("Değişiklik kaydedildi ve önceki sürüm aile denetim geçmişinde saklandı.");
      onRefresh();
    }catch{setError("Güncelleme başarısız. Yetki, ilgili hesap ve para birimi uyumunu kontrol edin.");}
    finally{busy.current=false;}
  }
  return <section className="rounded-xl border bg-white p-5">
    <h2 className="text-xl font-semibold">Kayıt düzenleme ve pasifleştirme</h2>
    <p className="mt-2 text-xs text-slate-600">
      Finansal işlemler geriye dönük değiştirilmez veya silinmez.
      Ancak aile bireyi, mal, banka/kart açıklaması ve abonelik takvimi
      denetim izi tutularak güncellenebilir. Pasifleştirilen ödeme tekrar hatırlatma takvimine girmez.
    </p>
    {!canWrite&&<p className="mt-3 text-sm text-amber-800">Bu aile için düzenleme yetkiniz bulunmuyor.</p>}
    {canWrite&&<>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <label className="grid gap-1 text-sm">Kayıt türü
          <select className={field} value={table} onChange={e=>{setTable(e.target.value as Table);setSelected("");}}>
            {Object.entries(tableNames).map(([code,name])=><option key={code} value={code}>{name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">Düzenlenecek kayıt
          <select className={field} value={selected} onChange={e=>{setSelected(e.target.value);setError("");setMessage("");}}>
            <option value="">Kayıt seçin</option>{entries.map(item=><option key={item.id} value={item.id}>{getName(item)}</option>)}
          </select>
        </label>
      </div>
      {selectedItem&&<form key={table+selected} className="mt-4 grid gap-3 md:grid-cols-2"
        onSubmit={e=>{void save(e);}}>
        {table==="family_people"&&(()=>{
          const item=selectedItem as Person;
          return <>
            <label className="grid gap-1 text-sm">Ad
              <input name="display_name" className={field} defaultValue={item.display_name} required minLength={2} maxLength={120}/></label>
            <label className="grid gap-1 text-sm">Yakınlık
              <select name="relationship" className={field} defaultValue={item.relationship}>
                {Object.entries(familyKinds).map(([key,val])=><option key={key} value={key}>{val}</option>)}
              </select></label>
          </>;
        })()}
        {table==="family_assets"&&(()=>{
          const item=selectedItem as Asset;
          return <>
            <label className="grid gap-1 text-sm">Varlık adı<input name="label" required minLength={2} maxLength={160} defaultValue={item.label} className={field}/></label>
            <label className="grid gap-1 text-sm">Kayıtlı malik
              {lookupPerson("owner_person_id",item.owner_person_id)}</label>
            <label className="grid gap-1 text-sm">Kullanan / oturan
              {lookupPerson("used_by_person_id",item.used_by_person_id)}</label>
            <label className="grid gap-1 text-sm">Açıklama
              <input name="detail" className={field} maxLength={500} defaultValue={item.detail}/></label>
            <label className="grid gap-1 text-sm">Tahmini değer ({item.currency})
              <input name="estimated_value" className={field} inputMode="decimal" defaultValue={item.estimated_value??""}/></label>
          </>;
        })()}
        {table==="family_accounts"&&(()=>{
          const item=selectedItem as Account;
          return <>
            <label className="grid gap-1 text-sm">Hesap/kart adı
              <input name="label" required minLength={2} maxLength={160} className={field} defaultValue={item.label}/></label>
            <label className="grid gap-1 text-sm">Sorumlu
              {lookupPerson("owner_person_id",item.owner_person_id)}</label>
            <label className="grid gap-1 text-sm">Banka / kurum
              <input name="institution" className={field} maxLength={160} defaultValue={item.institution}/></label>
            <label className="grid gap-1 text-sm">Kart limiti ({item.currency})
              <input name="credit_limit" className={field} inputMode="decimal" defaultValue={item.credit_limit??""}/></label>
            <label className="grid gap-1 text-sm">Ekstre kesim günü
              <input type="number" name="statement_day" min={1} max={28} className={field} defaultValue={item.statement_day??""}/></label>
            <label className="grid gap-1 text-sm">Son ödeme günü
              <input type="number" name="due_day" min={1} max={28} className={field} defaultValue={item.due_day??""}/></label>
            <label className="grid gap-1 text-sm">Durum
              <select name="is_active" className={field} defaultValue={String(item.is_active)}>
                {yesNo.map(([v,label])=><option key={v} value={v}>{label}</option>)}
              </select></label>
          </>;
        })()}
        {table==="family_obligations"&&(()=>{
          const item=selectedItem as Obligation;
          return <>
            <label className="grid gap-1 text-sm">Abonelik / ödeme
              <input name="label" required minLength={2} maxLength={180} className={field} defaultValue={item.label}/></label>
            <label className="grid gap-1 text-sm">Sorumlu
              {lookupPerson("payer_person_id",item.payer_person_id)}</label>
            <label className="grid gap-1 text-sm">İlgili varlık
              <select name="asset_id" className={field} defaultValue={item.asset_id??""}>{option}
                {records.assets.map(a=><option key={a.id} value={a.id}>{a.label}</option>)}
              </select></label>
            <label className="grid gap-1 text-sm">Ödeme hesabı
              <select name="account_id" className={field} defaultValue={item.account_id??""}>{option}
                {records.accounts.filter(a=>a.currency===item.currency).map(a=><option key={a.id} value={a.id}>{a.label}</option>)}
              </select></label>
            <label className="grid gap-1 text-sm">Kurum
              <input name="provider" className={field} maxLength={160} defaultValue={item.provider}/></label>
            <label className="grid gap-1 text-sm">Kurum kısa kodu
              <input name="reference_hint" className={field} maxLength={120} defaultValue={item.reference_hint??""}/></label>
            <label className="grid gap-1 text-sm">Beklenen tutar ({item.currency})
              <input name="expected_amount" className={field} inputMode="decimal" defaultValue={item.expected_amount??""}/></label>
            <label className="grid gap-1 text-sm">Tekrar
              <select name="frequency" className={field} defaultValue={item.frequency}>
                {Object.entries(frequencyNames).map(([v,n])=><option value={v} key={v}>{n}</option>)}
              </select></label>
            <label className="grid gap-1 text-sm">Sonraki vade
              <input name="next_due_date" required type="date" className={field} defaultValue={item.next_due_date}/></label>
            <label className="grid gap-1 text-sm">Durum
              <select name="is_active" className={field} defaultValue={String(item.is_active)}>
                {yesNo.map(([v,n])=><option value={v} key={v}>{n}</option>)}
              </select></label>
          </>;
        })()}
        <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50">
          Kaydı denetimli güncelle
        </button>
      </form>}
    </>}
    {error&&<p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
    {message&&<p role="status" className="mt-3 text-sm text-green-800">{message}</p>}
  </section>;
}
