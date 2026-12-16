"use client";
import ItemAliases from "./ItemAliases";

import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";

type StockItem = {
  id:string;company_id:string;sku:string;name:string;unit:string;
  quantity:string;minimum_quantity:string;is_active:boolean;
};
type Movement = {
  id:string;company_id:string;item_id:string;kind:"receipt"|"issue";
  quantity:string;reference:string;posted_on:string;note:string;
};
const unitLabels: Record<string,string> = {
  adet:"Adet",kg:"Kilogram",m:"Metre",m2:"Metrekare",m3:"Metreküp",lt:"Litre",paket:"Paket",
};
const PAGE=500,MAX=20000;
function parseQty(v:unknown):bigint {
  if(typeof v!=="string"|| !/^(0|[1-9]\d{0,14})(?:\.\d{1,3})?$/.test(v))
    throw Error("Stok miktarı geçersiz veya hassasiyet dışı.");
  const [whole,fraction=""]=v.split(".");
  return BigInt(whole)*BigInt(1000)+BigInt(fraction.padEnd(3,"0"));
}
function fmt(v:bigint) {
  const whole=(v/BigInt(1000)).toString().replace(/\B(?=(\d{3})+(?!\d))/g,".");
  const fraction=(v%BigInt(1000)).toString().padStart(3,"0").replace(/0+$/,"");
  return fraction?whole+","+fraction:whole;
}
function isoToday(){return new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());}
function validDay(v:string){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
  const d=new Date(v+"T00:00:00Z");
  return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===v;
}
export default function StockManagement({companyId}:{companyId:string}){
  const [db]=useState(()=>createClient());
  const [items,setItems]=useState<StockItem[]|null>(null);
  const [movements,setMovements]=useState<Movement[]>([]);
  const [canWrite,setCanWrite]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [reload,setReload]=useState(0);
  const [search,setSearch]=useState("");
  const [today]=useState(isoToday);
  const [showLow,setShowLow]=useState(false);
  useEffect(()=>{
    let active=true;
    async function load(){
      setItems(null);setMovements([]);setError("");setCanWrite(false);
      try{
        const [read,write]=await Promise.all([
          db.rpc("can_access_company_stock",{p_company_id:companyId,p_write:false}),
          db.rpc("can_access_company_stock",{p_company_id:companyId,p_write:true}),
        ]);
        if(!active)return;
        if(read.error||read.data!==true){
          setError("Bu şirketin stok kayıtları için yetki veya veritabanı altyapısı bulunmuyor.");
          return;
        }
        if(write.error)throw Error("Stok yazma yetkisi doğrulanamadı.");
        const rows:StockItem[]=[],seen=new Set<string>(),skus=new Set<string>();
        let total:number|null=null;
        for(let from=0;from<=MAX;from+=PAGE){
          const res=await db.from("company_stock_items")
            .select("id,company_id,sku,name,unit,quantity::text,minimum_quantity::text,is_active",{count:"exact"})
            .eq("company_id",companyId).order("id").range(from,from+PAGE-1);
          if(!active)return;
          if(res.error||!Array.isArray(res.data)||typeof res.count!=="number"||
            !Number.isSafeInteger(res.count)||res.count<0||res.count>MAX||res.data.length>PAGE)
            throw Error("Stok kartları güvenilir biçimde alınamadı.");
          if(total!==null&&res.count!==total)throw Error("Stok kartları okunurken kayıt sayısı değişti.");
          total=res.count;
          for(const row of res.data as unknown as StockItem[]){
            if(!row||row.company_id!==companyId||!row.id||seen.has(row.id)||
              typeof row.sku!=="string"||skus.has(row.sku)||!row.name?.trim()||
              !Object.prototype.hasOwnProperty.call(unitLabels,row.unit)||
              typeof row.is_active!=="boolean")
              throw Error("Stok kimliği veya şirket kapsamı geçersiz.");
            parseQty(row.quantity);parseQty(row.minimum_quantity);
            seen.add(row.id);skus.add(row.sku);rows.push(row);
          }
          if(res.data.length<PAGE){
            if(rows.length!==total)throw Error("Stok kartlarının tamamı alınamadı.");
            break;
          }
          if(from+PAGE>=MAX)throw Error("Stok kartı satır sınırı aşıldı.");
        }
        const res=await db.from("company_stock_movements")
          .select("id,company_id,item_id,kind,quantity::text,reference,posted_on,note",{count:"exact"})
          .eq("company_id",companyId)
          .order("posted_on",{ascending:false}).order("id",{ascending:false}).range(0,99);
        if(!active)return;
        if(res.error||!Array.isArray(res.data)||typeof res.count!=="number"||
          res.data.length>100||res.count<res.data.length)
          throw Error("Stok hareketleri güvenilir biçimde alınamadı.");
        const allIds=new Set(rows.map(x=>x.id)),moveSeen=new Set<string>();
        const moves=res.data as unknown as Movement[];
        for(const m of moves){
          if(!m||m.company_id!==companyId||!m.id||moveSeen.has(m.id)||
             !allIds.has(m.item_id)||!["receipt","issue"].includes(m.kind)||
             !validDay(m.posted_on)||typeof m.reference!=="string"||!m.reference.trim()){
            throw Error("Stok hareketlerinde yabancı şirket veya bozuk kayıt var.");
          }
          if(parseQty(m.quantity)<=BigInt(0))throw Error("Stok hareket miktarı geçersiz.");
          moveSeen.add(m.id);
        }
        setCanWrite(write.data===true);setItems(rows);setMovements(moves);
      }catch(cause){if(active)setError(cause instanceof Error?cause.message:"Stok kayıtları doğrulanamadı.");}
    }
    void load();return ()=>{active=false};
  },[db,companyId,reload]);

  async function addItem(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(!canWrite||busy||!items)return;
    const form=e.currentTarget,d=new FormData(form);
    const sku=String(d.get("sku")??"").trim().toUpperCase(),
      name=String(d.get("name")??"").trim(),unit=String(d.get("unit")??""),
      minimum=String(d.get("minimum")??"").trim().replace(",",".");
    try{
      if(!/^[A-Z0-9_-]{2,32}$/.test(sku)||name.length<2||name.length>160||
         !Object.prototype.hasOwnProperty.call(unitLabels,unit))throw Error("Kod, ürün adı veya ölçü birimi geçersiz.");
      parseQty(minimum);
      setBusy(true);setError("");setNotice("");
      const res=await db.rpc("create_company_stock_item",{
        p_company_id:companyId,p_sku:sku,p_name:name,p_unit:unit,p_minimum:minimum,
      });
      if(res.error||typeof res.data!=="string")throw Error(
        res.error?.code==="42501"?"Stok kartı oluşturma yetkiniz yok.":"Stok kartı oluşturulamadı; kodu kontrol edin.");
      setNotice("Stok kartı kaydedildi.");form.reset();setReload(n=>n+1);
    }catch(cause){setError(cause instanceof Error?cause.message:"Stok kaydı başarısız.");}
    finally{setBusy(false);}
  }
  async function postMove(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!canWrite||busy||!items)return;
    const form=e.currentTarget,d=new FormData(form);
    const id=String(d.get("item")??""),
      kind=String(d.get("kind")??""),
      qty=String(d.get("quantity")??"").trim().replace(",","."),
      reference=String(d.get("reference")??"").trim(),
      date=String(d.get("date")??""),
      note=String(d.get("note")??"").trim();
    try{
      const item=items.find(i=>i.id===id&&i.is_active);
      if(!item||!["receipt","issue"].includes(kind)||reference.length<1||reference.length>100||
        note.length>500||!validDay(date)||date>today)throw Error("Stok hareketi alanlarını kontrol edin.");
      const amount=parseQty(qty);
      if(amount<=BigInt(0)||kind==="issue"&&amount>parseQty(item.quantity))
        throw Error("Stok çıkışı mevcut miktarı aşamaz; giriş miktarı pozitif olmalıdır.");
      setBusy(true);setError("");setNotice("");
      const res=await db.rpc("post_company_stock_movement",{
        p_company_id:companyId,p_item_id:id,p_kind:kind,p_quantity:qty,
        p_reference:reference,p_posted_on:date,p_note:note,
      });
      if(res.error||typeof res.data!=="string")throw Error(
        res.error?.code==="42501"?"Stok hareketi yetkisi yok.":"Stok hareketi yazılamadı; miktar, referans ve güncel stoku kontrol edin.");
      setNotice("Stok hareketi kayıt altına alındı.");form.reset();setReload(n=>n+1);
    }catch(cause){setError(cause instanceof Error?cause.message:"Stok hareketi başarısız.");}
    finally{setBusy(false);}
  }
  const displayed=(items??[]).filter(i=>
    (!showLow||parseQty(i.quantity)<=parseQty(i.minimum_quantity))&&
    (i.name+" "+i.sku).toLocaleLowerCase("tr-TR").includes(search.toLocaleLowerCase("tr-TR").trim()));
  const low=(items??[]).filter(i=>i.is_active&&parseQty(i.quantity)<=parseQty(i.minimum_quantity)).length;
  return <section className="rounded-xl border bg-white p-6 space-y-5">
    <div><h2 className="text-xl font-bold">Stok Yönetimi · Malzeme Takibi</h2>
      <p className="mt-2 text-sm text-gray-600">
        Her şirketin malzeme kartları, giriş/çıkış hareketleri ve asgari stok uyarıları.
        Bu operasyonel miktar defteridir; maliyetleme, depo konumu ve satın alma faturası entegrasyonu henüz yoktur.
      </p></div>
    {error&&<p role="alert" className="text-red-700">{error}</p>}
    {notice&&<p role="status" className="text-green-800">{notice}</p>}
    {!items&&!error?<p>Stok kayıtları ve yetki kontrol ediliyor…</p>:items&&<>
      {canWrite&&<ItemAliases key={companyId} companyId={companyId} items={items} units={unitLabels}/>}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border p-3"><p className="text-sm">Malzeme kartı</p><strong>{items.length}</strong></div>
        <div className="rounded-lg border p-3"><p className="text-sm">Aktif kart</p><strong>{items.filter(i=>i.is_active).length}</strong></div>
        <div className="rounded-lg border p-3"><p className="text-sm">Asgari stok seviyesinde</p><strong>{low}</strong></div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">Malzeme ara
          <input className="rounded-lg border p-2" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Kod veya ad"/></label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showLow} onChange={e=>setShowLow(e.target.checked)}/> Asgari stoktakiler</label>
        <button className="rounded-lg border px-3 py-2" onClick={()=>setReload(n=>n+1)}>Yenile</button>
      </div>
      <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm">
        <thead><tr className="border-b">{["Kod","Malzeme","Birim","Mevcut","Asgari","Durum"].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>{displayed.slice(0,250).map(i=><tr key={i.id} className="border-b">
          <td className="p-2 font-medium">{i.sku}</td><td className="p-2">{i.name}</td>
          <td className="p-2">{unitLabels[i.unit]}</td>
          <td className="p-2">{fmt(parseQty(i.quantity))}</td>
          <td className="p-2">{fmt(parseQty(i.minimum_quantity))}</td>
          <td className="p-2">{!i.is_active?"Pasif":parseQty(i.quantity)<=parseQty(i.minimum_quantity)?"Asgari seviyede":"Normal"}</td>
        </tr>)}</tbody>
      </table></div>
      {displayed.length>250&&<p className="text-xs">İlk 250 kart gösteriliyor; arama tüm kartları kapsar.</p>}
      {canWrite&&<div className="grid gap-4 xl:grid-cols-2">
        <form className="space-y-3 rounded-lg border p-4" onSubmit={e=>{void addItem(e);}}>
          <h3 className="font-semibold">Yeni malzeme kartı</h3>
          <label className="grid gap-1 text-sm">Stok kodu
            <input name="sku" required maxLength={32} className="rounded-lg border p-2" placeholder="STK-001"/></label>
          <label className="grid gap-1 text-sm">Malzeme adı
            <input name="name" required maxLength={160} className="rounded-lg border p-2"/></label>
          <label className="grid gap-1 text-sm">Birim
            <select name="unit" className="rounded-lg border p-2">
              {Object.entries(unitLabels).map(([k,v])=><option value={k} key={k}>{v}</option>)}
            </select></label>
          <label className="grid gap-1 text-sm">Asgari miktar
            <input name="minimum" required defaultValue="0" inputMode="decimal" className="rounded-lg border p-2"/></label>
          <button disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50">
            Malzeme kartını kaydet</button>
        </form>
        <form className="space-y-3 rounded-lg border p-4" onSubmit={e=>{void postMove(e);}}>
          <h3 className="font-semibold">Stok giriş / çıkış işlemi</h3>
          <label className="grid gap-1 text-sm">Malzeme
            <select name="item" className="rounded-lg border p-2" required>
              <option value="">Seçin</option>{items.filter(i=>i.is_active).map(i=>
                <option key={i.id} value={i.id}>{i.sku} · {i.name} ({fmt(parseQty(i.quantity))} {i.unit})</option>)}
            </select></label>
          <label className="grid gap-1 text-sm">İşlem türü
            <select name="kind" className="rounded-lg border p-2"><option value="receipt">Stok girişi</option><option value="issue">Stok çıkışı</option></select></label>
          <label className="grid gap-1 text-sm">Miktar
            <input name="quantity" inputMode="decimal" required className="rounded-lg border p-2"/></label>
          <label className="grid gap-1 text-sm">İşlem tarihi
            <input name="date" type="date" max={today} defaultValue={today} required className="rounded-lg border p-2"/></label>
          <label className="grid gap-1 text-sm">Belge / işlem referansı
            <input name="reference" maxLength={100} required className="rounded-lg border p-2"/></label>
          <label className="grid gap-1 text-sm">Not
            <input name="note" maxLength={500} className="rounded-lg border p-2"/></label>
          <button disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50">Hareketi kaydet</button>
        </form>
      </div>}
      <div className="overflow-x-auto space-y-2"><h3 className="font-semibold">Son 100 stok hareketi</h3>
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead><tr className="border-b">{["Tarih","Malzeme","İşlem","Miktar","Referans","Not"].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead>
          <tbody>{movements.map(m=><tr className="border-b" key={m.id}>
            <td className="p-2">{m.posted_on}</td><td className="p-2">{items.find(i=>i.id===m.item_id)?.sku??"—"}</td>
            <td className="p-2">{m.kind==="receipt"?"Giriş":"Çıkış"}</td>
            <td className="p-2">{fmt(parseQty(m.quantity))}</td><td className="p-2">{m.reference}</td>
            <td className="p-2">{m.note}</td>
          </tr>)}</tbody>
        </table></div>
    </>}
    <p className="text-xs text-gray-500">Stok miktarları şirket bazlıdır, farklı ölçü birimleri toplu miktar olarak hesaplanmaz. Kayıtlar silinmez; hatalı hareket telafi hareketiyle düzeltilir. Finansal deftere otomatik maliyet fişi yazılmaz.</p>
  </section>;
}
