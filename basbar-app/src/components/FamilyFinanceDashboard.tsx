"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
import Link from "next/link";
import FamilyFinanceOperations from "./FamilyFinanceOperations";
import FamilyPendingInvites from "./FamilyPendingInvites";
import FamilyRecordsManagement from "./FamilyRecordsManagement";
import FamilyStatementImportPanel from "./FamilyStatementImportPanel";
import FamilyBillCenter from "./FamilyBillCenter";
import FamilyProviderOnboarding from "./FamilyProviderOnboarding";
import {
  cents, currencies, formatMoney, nextFamilyDue, sqlAmount,
  summarizeFamily, type FamilyAccount, type FamilyObligation,
  type FamilyTransaction, type FamilyCurrency,
} from "../lib/family-finance";

type Household = { id: string; name: string; base_currency: string; owner_user_id: string };
type Person = { id: string; display_name: string; relationship: string };
type Asset = { id: string; label: string; category: "property" | "vehicle" | "other"; owner_person_id: string | null; used_by_person_id: string | null; detail: string; currency: FamilyCurrency; estimated_value: string | null };
type Account = FamilyAccount & { owner_person_id: string | null; institution: string; credit_limit: string | null; due_day: number | null; statement_day: number | null; is_active: boolean };
type Obligation = FamilyObligation & { payer_person_id: string | null; asset_id: string | null; account_id: string | null; category: string; provider: string };
type Transaction = FamilyTransaction & { category: string; description: string; person_id: string | null; asset_id: string | null; obligation_id: string | null };
type Data = { people: Person[]; assets: Asset[]; accounts: Account[]; obligations: Obligation[]; transactions: Transaction[] };
type Section = "overview" | "people" | "accounts" | "assets" | "obligations" | "transactions" | "budget" | "manage" | "providers";
const initialData: Data = { people: [], assets: [], accounts: [], obligations: [], transactions: [] };
const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const button = "rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(new Date());
const yyyymm = () => today().slice(0, 7);
const kinds = { cash:"Nakit", bank:"Banka", credit_card:"Kredi kartı", loan:"Kredi", other:"Diğer" } as const;
const assetKinds = { property:"Gayrimenkul", vehicle:"Araç", other:"Diğer varlık" } as const;
const relationshipLabels = { self:"Kendim", spouse:"Eş", child:"Çocuk", parent:"Ebeveyn", sibling:"Kardeş", other:"Diğer" } as const;
const obligationKinds = {
  electricity:"Elektrik", water:"Su", gas:"Doğalgaz", internet:"İnternet", telephone:"Telefon",
  dues:"Aidat", rent:"Kira", insurance:"Sigorta/Kasko", tax:"Vergi/MTV",
  vehicle:"Araç/Bakım", education:"Eğitim", subscription:"Abonelik", loan:"Kredi taksiti", other:"Diğer",
} as const;
const frequencies = { once:"Tek sefer", monthly:"Aylık", quarterly:"3 ayda bir", yearly:"Yıllık" } as const;
const expenseKinds = { income:"Gelir", expense:"Gider", transfer_in:"Transfer girişi", transfer_out:"Transfer çıkışı" } as const;

function CurrencySelect({ name = "currency" }: { name?: string }) {
  return <select name={name} className={input}>{currencies.map((c)=><option key={c}>{c}</option>)}</select>;
}
function OptionalPerson({ people, name = "owner_person_id" }: { people: Person[]; name?: string }) {
  return <select name={name} className={input}>
    <option value="">Belirtilmedi</option>{people.map((p)=><option key={p.id} value={p.id}>{p.display_name}</option>)}
  </select>;
}
function Caption({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-3 text-xl font-semibold text-slate-900">{children}</h2>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="grid gap-1 text-sm font-medium text-slate-700">{label}{children}</label>;
}
function SelectOptions({ values, name }: { values: Record<string,string>; name: string }) {
  return <select name={name} className={input}>{Object.entries(values).map(([key,value])=>
    <option value={key} key={key}>{value}</option>)}</select>;
}
function money(amount: string | null | undefined, currency: FamilyCurrency) {
  if (amount == null) return "Belirtilmedi";
  try { return formatMoney(cents(String(amount)),currency); } catch { return "Geçersiz tutar"; }
}

export default function FamilyFinanceDashboard() {
  const [db] = useState(createClient);
  const [userId, setUserId] = useState("");
  const [households, setHouseholds] = useState<Household[]>([]);
  const [householdId, setHouseholdId] = useState("");
  const [data, setData] = useState<Data>(initialData);
  const [section, setSection] = useState<Section>("overview");
  const [canWrite, setCanWrite] = useState(false);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [version, setVersion] = useState(0);
  const [month, setMonth] = useState(yyyymm);
  const [householdRefresh, setHouseholdRefresh] = useState(0);
  const [reverseId,setReverseId] = useState("");
  const [reverseReason,setReverseReason] = useState("");
  const [reverseApproved,setReverseApproved] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    let active = true;
    async function start() {
      const auth = await db.auth.getUser();
      if (!active) return;
      if (auth.error || !auth.data.user) {
        window.location.replace("/login");
        return;
      }
      setUserId(auth.data.user.id);
      const rows = await db.from("family_households")
        .select("id,name,base_currency,owner_user_id").order("created_at", { ascending: true });
      if (!active) return;
      if (rows.error) {
        setError("Aile finans veritabanı henüz kurulmadı veya erişim yetkiniz bulunmuyor.");
        setLoading(false);
        return;
      }
      const available = (rows.data ?? []) as Household[];
      setHouseholds(available);
      setHouseholdId((previous) => previous && available.some((h)=>h.id===previous) ? previous : available[0]?.id ?? "");
      setLoading(false);
    }
    void start();
    return () => { active = false; };
  }, [db,householdRefresh]);

  useEffect(() => {
    if (!householdId || !userId) return;
    let active = true;
    async function load() {
      setReady(false);
      setData(initialData);
      setError("");
      try {
        const [people, assets, accounts, obligations, transactions, access] = await Promise.all([
          db.from("family_people").select("id,display_name,relationship")
            .eq("household_id",householdId).order("display_name").limit(2000),
          db.from("family_assets").select("id,label,category,owner_person_id,used_by_person_id,detail,currency,estimated_value::text")
            .eq("household_id",householdId).order("label").limit(2000),
          db.from("family_accounts").select("id,label,kind,owner_person_id,institution,currency,opening_balance::text,credit_limit::text,due_day,statement_day,is_active")
            .eq("household_id",householdId).order("label").limit(2000),
          db.from("family_obligations").select("id,label,category,payer_person_id,asset_id,account_id,provider,currency,expected_amount::text,frequency,next_due_date,is_active")
            .eq("household_id",householdId).order("next_due_date").limit(2000),
          db.from("family_transactions").select("id,household_id,kind,person_id,account_id,obligation_id,asset_id,occurred_on,category,description,amount::text,currency,reverses_transaction_id")
            .eq("household_id",householdId).order("occurred_on",{ascending:false}).limit(5000),
          db.rpc("family_can_access",{p_household_id:householdId,p_write:true}),
        ]);
        if (!active) return;
        const responses = [people,assets,accounts,obligations,transactions];
        if (responses.some((r)=>r.error) || responses.slice(0,4).some((r)=>(r.data?.length ?? 0)>=2000) ||
          (transactions.data?.length ?? 0)>=5000) {
          setError("Aile kayıtları yüklenemedi veya güvenli raporlama sınırına ulaşıldı. Eksik finansal toplam gösterilmiyor.");
          return;
        }
        const next = {
          people:(people.data??[]) as Person[],
          assets:(assets.data??[]) as Asset[],
          accounts:(accounts.data??[]) as Account[],
          obligations:(obligations.data??[]) as Obligation[],
          transactions:(transactions.data??[]) as Transaction[],
        };
        // Validate all money fields before rendering household financial totals.
        for (const item of next.assets) if(item.estimated_value !== null) cents(String(item.estimated_value));
        for (const item of next.accounts) {
          cents(String(item.opening_balance));
          if(item.credit_limit!==null) cents(String(item.credit_limit));
        }
        for (const item of next.obligations) if(item.expected_amount!==null) cents(String(item.expected_amount));
        summarizeFamily(next.transactions,next.accounts,householdId,"2000-01-01",today());
        setData(next);
        setCanWrite(!access.error && access.data === true);
        setReady(true);
      } catch {
        if(active) setError("Veri bütünlüğü doğrulanamadı. Mali tutarlar gösterilmiyor.");
      }
    }
    void load();
    return () => { active = false; };
  }, [db,householdId,userId,version]);

  async function createHousehold(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy.current) return;
    busy.current=true;
    setError("");
    const form=event.currentTarget;
    const value=String(new FormData(form).get("name")??"").trim();
    try {
      const result=await db.rpc("create_family_household",{p_name:value});
      if(result.error||!result.data) throw Error("Aile oluşturulamadı.");
      const h={id:String(result.data),name:value,base_currency:"TRY",owner_user_id:userId};
      setHouseholds((old)=>[...old,h]);
      setHouseholdId(h.id);
      setMessage("Özel aile finans alanı oluşturuldu. Şirket kayıtlarından tamamen ayrıdır.");
      form.reset();
    } catch { setError("Aile alanı oluşturulamadı. Yetkinizi ve kurulumu kontrol edin."); }
    finally { busy.current=false; }
  }

  async function createRecord(event: FormEvent<HTMLFormElement>, table: "family_people"|"family_assets"|"family_accounts"|"family_obligations"|"family_transactions") {
    event.preventDefault();
    if(!canWrite||!userId||!householdId||busy.current) return;
    busy.current=true;
    setError("");
    setMessage("");
    const form=event.currentTarget;
    const f=new FormData(form);
    const get=(name:string)=>String(f.get(name)??"").trim();
    const optional=(name:string)=>get(name)||null;
    const row: Record<string,string|number|boolean|null>={household_id:householdId};
    try {
      if(table==="family_people") {
        row.display_name=get("display_name");row.relationship=get("relationship");
      } else if(table==="family_assets") {
        row.label=get("label");row.category=get("category");
        row.owner_person_id=optional("owner_person_id");row.used_by_person_id=optional("used_by_person_id");row.detail=get("detail");
        row.currency=get("currency");
        row.estimated_value=get("estimated_value") ? sqlAmount(get("estimated_value")) : null;
        row.acquisition_date=optional("acquisition_date");
      } else if(table==="family_accounts") {
        row.label=get("label");row.kind=get("kind");
        row.owner_person_id=optional("owner_person_id");
        row.institution=get("institution");row.currency=get("currency");
        row.opening_balance=sqlAmount(get("opening_balance")||"0");
        row.credit_limit=get("credit_limit")?sqlAmount(get("credit_limit")):null;
        row.statement_day=get("statement_day")?Number(get("statement_day")):null;
        row.due_day=get("due_day")?Number(get("due_day")):null;
      } else if(table==="family_obligations") {
        row.label=get("label");row.category=get("category");
        row.payer_person_id=optional("payer_person_id");
        row.asset_id=optional("asset_id");row.account_id=optional("account_id");
        row.provider=get("provider");row.reference_hint=get("reference_hint");
        row.currency=get("currency");row.expected_amount=get("expected_amount")?sqlAmount(get("expected_amount")):null;
        row.frequency=get("frequency");row.next_due_date=get("next_due_date");
      } else {
        row.occurred_on=get("occurred_on");row.kind=get("kind");
        row.category=get("category");row.description=get("description");
        row.amount=sqlAmount(get("amount"));row.currency=get("currency");
        row.person_id=optional("person_id");row.account_id=optional("account_id");
        row.obligation_id=optional("obligation_id");row.asset_id=optional("asset_id");
        row.external_ref=optional("external_ref");row.recorded_by=userId;
        if(cents(String(row.amount))<=BigInt(0)) throw Error("Pozitif tutar girin.");
      }
      const result=await db.from(table).insert(row);
      if(result.error) throw result.error;
      setMessage("Kayıt eklendi. Şirket finansına ve diğer ailelerin verilerine aktarılmadı.");
      setVersion((n)=>n+1);
      form.reset();
    } catch {
      setError("Kayıt eklenemedi. Tutar, para birimi, ilgili kişi/hesap ve tekrar referansını kontrol edin.");
    } finally {busy.current=false;}
  }

  async function reverseTransaction() {
    if(!canWrite||!householdId||!reverseId||!reverseApproved||
      reverseReason.trim().length<10||busy.current)return;
    busy.current=true;setError("");setMessage("");
    try {
      const result=await db.rpc("reverse_family_transaction",{
        p_household_id:householdId,
        p_transaction_id:reverseId,
        p_reason:reverseReason.trim(),
      });
      if(result.error||!result.data)throw Error("Düzeltme kaydedilemedi.");
      setReverseId("");setReverseReason("");setReverseApproved(false);
      setVersion(n=>n+1);
      setMessage("Hatalı işlem silinmedi; eşit tutarlı ters kayıt denetim iziyle oluşturuldu.");
    }catch{
      setError("Düzeltme yapılamadı. İşlem daha önce düzeltilmiş veya yetki değişmiş olabilir.");
    }finally{busy.current=false;}
  }

  const summary = useMemo(()=>{
    if(!ready) return null;
    try { return summarizeFamily(data.transactions,data.accounts,householdId,month+"-01",month+"-31"); }
    catch{return null;}
  },[ready,data.transactions,data.accounts,householdId,month]);
  const household=households.find((h)=>h.id===householdId);
  const upcoming=useMemo(()=>{
    if(!ready)return [];
    try {
      return data.obligations.filter((o)=>o.is_active)
        .map((o)=>({...o,next:nextFamilyDue(o,today())}))
        .sort((a,b)=>a.next.localeCompare(b.next)).slice(0,20);
    } catch { return []; }
  },[data.obligations,ready]);
  const names=new Map(data.people.map((p)=>[p.id,p.display_name]));
  const assetNames=new Map(data.assets.map((p)=>[p.id,p.label]));
  const accountNames=new Map(data.accounts.map((p)=>[p.id,p.label]));
  const obligationNames=new Map(data.obligations.map((p)=>[p.id,p.label]));
  const monthTx=data.transactions.filter((t)=>t.occurred_on.startsWith(month));
  const categories=new Map<string,Record<FamilyCurrency,bigint>>();
  for(const t of monthTx) {
    if(t.kind!=="expense")continue;
    const category=t.category.trim();
    if(!categories.has(category)) categories.set(category,{TRY:BigInt(0),USD:BigInt(0),EUR:BigInt(0)});
    const amounts=categories.get(category)!;
    amounts[t.currency]+=t.reverses_transaction_id?-cents(String(t.amount)):cents(String(t.amount));
  }
  const categoryRows=[...categories.entries()].sort(([a],[b])=>a.localeCompare(b,"tr-TR"));
  const wealth={TRY:BigInt(0),USD:BigInt(0),EUR:BigInt(0)};
  for(const asset of data.assets) {
    if(asset.estimated_value!==null) wealth[asset.currency]+=cents(String(asset.estimated_value));
  }
  if(summary)for(const account of data.accounts) {
    const balance=summary.balances.get(account.id)??BigInt(0);
    wealth[account.currency]+=(account.kind==="credit_card"||account.kind==="loan")?-balance:balance;
  }
  const sections: {code:Section;title:string}[]=[
    {code:"overview",title:"Genel durum"},{code:"people",title:"Aile bireyleri"},
    {code:"accounts",title:"Banka ve kartlar"},{code:"assets",title:"Araç ve taşınmazlar"},
    {code:"obligations",title:"Faturalar ve ödemeler"},{code:"transactions",title:"Gelir-gider"},
    {code:"budget",title:"Bütçe ve aile paylaşımı"},
    {code:"manage",title:"Kayıt düzenleme"},
    {code:"providers",title:"Banka ve kurum bağlantıları"},
  ];

  return <main className="mx-auto max-w-7xl space-y-5 p-4 text-slate-900 md:p-8">
    <header className="rounded-2xl bg-slate-900 p-6 text-white">
      <Link href="/" className="text-sm text-amber-200 underline">BAŞBAR ERP ana sayfa</Link>
      <h1 className="mt-3 text-3xl font-bold">Aile ve Kişisel Finans</h1>
      <p className="mt-2 text-sm text-slate-300">Özel aile kasası · Şirket muhasebesinden ve şirket yetkilerinden bağımsızdır.</p>
    </header>
    {loading && <p role="status">Aile alanı ve yetkiler yükleniyor…</p>}
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">{error}</p>}
    {message && <p role="status" className="rounded-lg border p-3 text-green-800">{message}</p>}
    {!loading && <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4">
      <Field label="Aile alanı">
        <select aria-label="Aile alanı" className={input} value={householdId} onChange={(e)=>{
          setHouseholdId(e.target.value);setData(initialData);setReady(false);setError("");setMessage("");
        }}>
          {!householdId && <option value="">Aile seçin</option>}
          {households.map((h)=><option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
      </Field>
      <form onSubmit={createHousehold} className="flex flex-wrap items-end gap-2">
        <Field label="Yeni özel aile alanı"><input required minLength={2} maxLength={120} name="name" className={input} placeholder="Ailem"/></Field>
        <button type="submit" className={button}>Aile oluştur</button>
      </form>
    </div>}
    {userId && <FamilyPendingInvites userId={userId} onAccepted={()=>setHouseholdRefresh(n=>n+1)}/>}
    {householdId && <div className="flex flex-wrap gap-2">
      {sections.map((s)=><button key={s.code} type="button"
        className={"rounded-lg border px-3 py-2 text-sm " + (section===s.code?"bg-slate-900 text-white":"bg-white")}
        onClick={()=>setSection(s.code)}>{s.title}</button>)}
    </div>}
    {householdId && !ready && <p role="status">Seçilen aileye ait kayıtlar doğrulanıyor…</p>}
    {ready && <>
      <p className="text-sm text-slate-600">{household?.name} · {canWrite?"Kayıt yetkisi var":"Salt okunur aile erişimi"} · TRY/USD/EUR ayrı hesaplanır.</p>
      {section==="overview" && <section className="space-y-4">
        <FamilyBillCenter key={householdId} householdId={householdId}
          userId={userId} obligations={data.obligations}
          transactions={data.transactions} canWrite={canWrite} />
        <div className="flex flex-wrap items-end gap-3"><Caption>Hane finans özeti</Caption>
          <Field label="Rapor ayı"><input className={input} type="month" value={month} onChange={(e)=>setMonth(e.target.value)} max={yyyymm()}/></Field>
        </div>
        {summary && <div className="grid gap-3 md:grid-cols-3">
          {currencies.map((currency)=><div className="rounded-xl border bg-white p-4" key={currency}>
            <strong>{currency}</strong>
            <p className="mt-2 text-sm text-slate-600">Gelir</p><p className="text-xl font-bold">{formatMoney(summary.income[currency],currency)}</p>
            <p className="mt-2 text-sm text-slate-600">Gider</p><p className="text-xl font-bold">{formatMoney(summary.expenses[currency],currency)}</p>
            <p className="mt-2 text-sm text-slate-600">Fark</p><p className="text-lg font-semibold">{formatMoney(summary.income[currency]-summary.expenses[currency],currency)}</p>
            <p className="mt-2 text-sm text-slate-600">Tahmini net varlık (kayıtlı hesaplar + beyan edilen varlıklar − borçlar)</p>
            <p className="text-lg font-semibold">{formatMoney(wealth[currency],currency)}</p>
          </div>)}
        </div>}
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="rounded-xl border bg-white p-4"><Caption>Hesap / kart kayıtları</Caption>
            {data.accounts.map((a)=><div key={a.id} className="flex justify-between gap-3 border-b py-2 text-sm">
              <span>{a.label}<span className="block text-xs text-slate-500">{kinds[a.kind]} · {a.institution}</span></span>
              <strong>{summary ? formatMoney(summary.balances.get(a.id) ?? BigInt(0),a.currency) : "—"}</strong>
            </div>)}
            {!data.accounts.length && <p className="text-sm">Henüz banka, nakit veya kart hesabı girilmedi.</p>}
            <p className="mt-3 text-xs text-slate-500">Kart/kredi için pozitif tutar kayıtlı borcu ifade eder. Bu rakamlar yalnız sisteme girilen işlemlerden oluşur; bankaca teyit edilmiş bakiye değildir.</p>
          </div>
          <div className="rounded-xl border bg-white p-4"><Caption>Yaklaşan kurum ve düzenli ödemeler</Caption>
            {upcoming.slice(0,8).map((o)=><div key={o.id} className="flex justify-between gap-3 border-b py-2 text-sm">
              <span>{o.label}<span className="block text-xs text-slate-500">{o.next} · {frequencies[o.frequency]}</span></span>
              <strong>{money(o.expected_amount,o.currency)}</strong>
            </div>)}
            {!upcoming.length && <p className="text-sm">Ödeme takvimi henüz girilmedi.</p>}
            <p className="mt-3 text-xs text-slate-500">Takvim beklenen vade bilgisidir; otomatik tahsilat, ödeme talimatı veya bankadan onay içermez.</p>
          </div>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <Caption>Bu ayın gider kategorileri</Caption>
          {categoryRows.map(([category,values])=><div key={category} className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm">
            <strong>{category}</strong>
            <span>{currencies.filter(c=>values[c]!==BigInt(0)).map(c=>formatMoney(values[c],c)).join(" · ")}</span>
          </div>)}
          {!categoryRows.length&&<p className="text-sm text-slate-600">Bu ay kayıtlı gider bulunmuyor.</p>}
          <p className="mt-3 text-xs text-slate-500">
            Tahmini net varlık, yalnız sisteme girilen değerleri kullanır. Gayrimenkul ve araç tahmini
            değerleri ekspertiz değildir. Dövizler güncel kurla birleştirilmez;
            banka, kart ve şirket kayıtlarına otomatik bağlanmaz.
          </p>
        </div>
      </section>}
      {section==="budget" && household && <FamilyFinanceOperations
        key={householdId+":"+month} householdId={householdId} householdName={household.name}
        userId={userId} ownerId={household.owner_user_id} canWrite={canWrite}
        month={month} records={data} onRefresh={()=>setVersion(n=>n+1)} />}
      {section==="manage" && <FamilyRecordsManagement
        householdId={householdId} records={data} onRefresh={()=>setVersion(n=>n+1)} canWrite={canWrite} />}
      {section==="obligations" && <FamilyBillCenter
        key={householdId} householdId={householdId} userId={userId}
        obligations={data.obligations} transactions={data.transactions} canWrite={canWrite}
      />}
      {section==="providers" && <FamilyProviderOnboarding key={householdId+":"+userId} householdId={householdId} userId={userId} />}
      {section==="people" && <section className="rounded-xl border bg-white p-5">
        <Caption>Aile bireyleri ve mali sorumlulukları</Caption>
        {canWrite && <form className="mb-4 grid gap-3 md:grid-cols-3" onSubmit={(e)=>{void createRecord(e,"family_people");}}>
          <Field label="Ad veya aile içi isim"><input className={input} name="display_name" required minLength={2} maxLength={120}/></Field>
          <Field label="Yakınlık"><SelectOptions values={relationshipLabels} name="relationship"/></Field>
          <button className={button} type="submit">Kişi ekle</button>
        </form>}
        {data.people.map((p)=><p key={p.id} className="border-t py-3 text-sm"><strong>{p.display_name}</strong> · {relationshipLabels[p.relationship as keyof typeof relationshipLabels]??p.relationship}</p>)}
        {!data.people.length && <p className="text-sm">İlk aile bireyini ekleyin.</p>}
      </section>}
      {section==="accounts" && <section className="rounded-xl border bg-white p-5">
        <Caption>Banka, nakit, kredi kartları ve krediler</Caption>
        {canWrite && <form className="mb-4 grid gap-3 md:grid-cols-3" onSubmit={(e)=>{void createRecord(e,"family_accounts");}}>
          <Field label="Hesap / kart adı (tam numara yazmayın)"><input name="label" required minLength={2} maxLength={160} className={input} placeholder="Ör. Kişisel kredi kartı"/></Field>
          <Field label="Hesap türü"><SelectOptions values={kinds} name="kind"/></Field>
          <Field label="Mali sorumlu"><OptionalPerson people={data.people}/></Field>
          <Field label="Banka / kurum"><input name="institution" maxLength={160} className={input}/></Field>
          <Field label="Para birimi"><CurrencySelect/></Field>
          <Field label="Açılış bakiyesi / kredi kartı borcu"><input name="opening_balance" defaultValue="0" className={input} inputMode="decimal" required/></Field>
          <Field label="Kart limiti (varsa)"><input name="credit_limit" className={input} inputMode="decimal"/></Field>
          <Field label="Ekstre kesim günü (1–28)"><input name="statement_day" type="number" min={1} max={28} className={input}/></Field>
          <Field label="Son ödeme günü (1–28)"><input name="due_day" type="number" min={1} max={28} className={input}/></Field>
          <button className={button} type="submit">Hesap / kart ekle</button>
        </form>}
        <div className="overflow-x-auto"><table className="w-full min-w-[40rem] text-left text-sm"><thead><tr>
          {["Hesap","Tür","Sorumlu","Kurum","Kayıtlı bakiye","Kart limiti / son gün"].map((x)=><th className="p-2" key={x}>{x}</th>)}
        </tr></thead><tbody>{data.accounts.map((a)=><tr key={a.id} className="border-t [&>td]:p-2">
          <td>{a.label}</td><td>{kinds[a.kind]}</td><td>{a.owner_person_id?names.get(a.owner_person_id):"—"}</td>
          <td>{a.institution||"—"}</td><td>{summary?formatMoney(summary.balances.get(a.id)??BigInt(0),a.currency):"—"}</td>
          <td>{a.credit_limit?money(a.credit_limit,a.currency):"—"} / {a.due_day??"—"}</td>
        </tr>)}</tbody></table></div>
        <p className="mt-3 text-xs text-slate-500">Güvenlik için banka şifresi, CVV, kartın tamamı veya giriş bilgileri kaydedilmez.</p>
      </section>}
      {section==="assets" && <section className="rounded-xl border bg-white p-5">
        <Caption>Gayrimenkuller, araçlar ve diğer varlıklar</Caption>
        {canWrite && <form className="mb-4 grid gap-3 md:grid-cols-3" onSubmit={(e)=>{void createRecord(e,"family_assets");}}>
          <Field label="Varlık adı"><input name="label" required minLength={2} maxLength={160} className={input} placeholder="Ör. Oturulan ev / aile aracı"/></Field>
          <Field label="Varlık türü"><SelectOptions values={assetKinds} name="category"/></Field>
          <Field label="Maliki"><OptionalPerson people={data.people}/></Field>
          <Field label="Kullanan / oturan"><OptionalPerson people={data.people} name="used_by_person_id"/></Field>
          <Field label="Açıklama (plaka/konum genel bilgisi)"><input name="detail" maxLength={500} className={input}/></Field>
          <Field label="Para birimi"><CurrencySelect/></Field>
          <Field label="Tahmini güncel değer (varsa)"><input name="estimated_value" inputMode="decimal" className={input}/></Field>
          <Field label="Edinme tarihi"><input name="acquisition_date" type="date" className={input} max={today()}/></Field>
          <button className={button} type="submit">Varlık ekle</button>
        </form>}
        <div className="grid gap-3 md:grid-cols-2">{data.assets.map((a)=><div className="rounded-lg border p-4" key={a.id}>
          <strong>{a.label}</strong><p className="text-sm text-slate-600">{assetKinds[a.category]} · Malik: {a.owner_person_id?names.get(a.owner_person_id):"Belirtilmedi"} · Kullanıcı: {a.used_by_person_id?names.get(a.used_by_person_id):"Belirtilmedi"}</p>
          <p className="mt-1 text-sm">{a.detail}</p><p className="mt-2 font-semibold">{money(a.estimated_value,a.currency)}</p>
        </div>)}</div>
        <p className="mt-4 text-xs text-slate-500">Mülkiyet, ödemeyi yapan kişi ve ilgili kurum faturası ayrı ilişkilendirilebilir. Tahmini değer banka ekspertizi veya tapu kaydı değildir.</p>
      </section>}
      {section==="obligations" && <section className="rounded-xl border bg-white p-5">
        <Caption>Elektrik, su, doğalgaz, internet, MTV, sigorta ve diğer ödemeler</Caption>
        {canWrite && <form className="mb-4 grid gap-3 md:grid-cols-3" onSubmit={(e)=>{void createRecord(e,"family_obligations");}}>
          <Field label="Ödeme / abonelik adı"><input name="label" required minLength={2} maxLength={180} className={input}/></Field>
          <Field label="Kategori"><SelectOptions values={obligationKinds} name="category"/></Field>
          <Field label="Ödemeyi yapan"><OptionalPerson name="payer_person_id" people={data.people}/></Field>
          <Field label="İlgili araç/taşınmaz"><select name="asset_id" className={input}><option value="">Yok</option>{data.assets.map((a)=><option key={a.id} value={a.id}>{a.label}</option>)}</select></Field>
          <Field label="Ödeme hesabı/kartı"><select name="account_id" className={input}><option value="">Belirtilmedi</option>{data.accounts.map((a)=><option key={a.id} value={a.id}>{a.label}</option>)}</select></Field>
          <Field label="Kurum / sağlayıcı"><input name="provider" className={input} maxLength={160}/></Field>
          <Field label="Abonelik kısa kodu (gizli bilgi değil)"><input name="reference_hint" className={input} maxLength={120}/></Field>
          <Field label="Beklenen ödeme tutarı"><input name="expected_amount" className={input} inputMode="decimal"/></Field>
          <Field label="Para birimi"><CurrencySelect/></Field>
          <Field label="Ödeme sıklığı"><SelectOptions values={frequencies} name="frequency"/></Field>
          <Field label="İlk / sonraki vade"><input name="next_due_date" type="date" required defaultValue={today()} className={input}/></Field>
          <button className={button} type="submit">Ödeme planı ekle</button>
        </form>}
        <div className="overflow-x-auto"><table className="w-full min-w-[42rem] text-left text-sm"><thead><tr>
          {["Ödeme","Kategori/Kurum","Sorumlu","İlgili varlık","Sonraki beklenen vade","Tutar"].map((x)=><th className="p-2" key={x}>{x}</th>)}
        </tr></thead><tbody>{upcoming.map((o)=><tr key={o.id} className="border-t [&>td]:p-2">
          <td>{o.label}</td><td>{obligationKinds[o.category as keyof typeof obligationKinds]??o.category} · {o.provider}</td>
          <td>{o.payer_person_id?names.get(o.payer_person_id):"—"}</td>
          <td>{o.asset_id?assetNames.get(o.asset_id):"—"}</td>
          <td>{o.next} · {frequencies[o.frequency]}</td><td>{money(o.expected_amount,o.currency)}</td>
        </tr>)}</tbody></table></div>
        <p className="mt-3 text-xs text-slate-500">Vade tarihleri kayıtlı şablona göre hesaplanır; fatura tutarı kurumdan otomatik çekilmez. Gerçek ödeme için Gelir-gider bölümünden ilişkili hareket kaydedin.</p>
      </section>}
      {section==="transactions" && <div className="space-y-4">
        <FamilyStatementImportPanel key={householdId} householdId={householdId} userId={userId}
          accounts={data.accounts} canWrite={canWrite} onRefresh={()=>setVersion(n=>n+1)}/>
        <section className="rounded-xl border bg-white p-5">
        <div className="flex items-end justify-between gap-3"><Caption>Gelir, gider ve hesaplar arası hareketler</Caption>
          <Field label="Rapor ayı"><input type="month" className={input} value={month} onChange={(e)=>setMonth(e.target.value)} max={yyyymm()}/></Field></div>
        {canWrite && <form className="mb-4 grid gap-3 md:grid-cols-3" onSubmit={(e)=>{void createRecord(e,"family_transactions");}}>
          <Field label="İşlem türü"><SelectOptions values={expenseKinds} name="kind"/></Field>
          <Field label="Tarih"><input name="occurred_on" type="date" required max={today()} defaultValue={today()} className={input}/></Field>
          <Field label="Kişi"><OptionalPerson name="person_id" people={data.people}/></Field>
          <Field label="Hesap/kart"><select name="account_id" className={input}><option value="">Hesapsız hareket</option>{data.accounts.map((a)=><option key={a.id} value={a.id}>{a.label} ({a.currency})</option>)}</select></Field>
          <Field label="Para birimi (seçilen hesapla aynı olmalı)"><CurrencySelect/></Field>
          <Field label="Tutar"><input name="amount" required inputMode="decimal" className={input} placeholder="1250.50"/></Field>
          <Field label="Kategori"><input name="category" required minLength={2} maxLength={100} className={input} placeholder="Market, kira geliri, eğitim…"/></Field>
          <Field label="İlgili kurum ödemesi"><select name="obligation_id" className={input}><option value="">Yok</option>{data.obligations.map((o)=><option key={o.id} value={o.id}>{o.label}</option>)}</select></Field>
          <Field label="İlgili varlık"><select name="asset_id" className={input}><option value="">Yok</option>{data.assets.map((a)=><option key={a.id} value={a.id}>{a.label}</option>)}</select></Field>
          <Field label="İşlem açıklaması"><input name="description" className={input} maxLength={500}/></Field>
          <Field label="Tekil dış referans (varsa)"><input name="external_ref" className={input} minLength={6} maxLength={120}/></Field>
          <button className={button} type="submit">Hareket kaydet</button>
        </form>}
        <p className="mb-4 text-xs text-slate-500">Transfer yaparken çıkış ve giriş ayrı kaydedilir; iki transfer gelir/gider toplamını artırmaz. Aynı para birimindeki hesabı seçin. Kart harcaması kartın kayıtlı borcunu artırır, karta transfer borcu azaltır.</p>
        <div className="overflow-x-auto"><table className="w-full min-w-[44rem] text-left text-sm"><thead><tr>{["Tarih","Tür","Kategori","Kişi/Hesap","İlgili ödeme/varlık","Tutar"].map((x)=><th className="p-2" key={x}>{x}</th>)}</tr></thead>
          <tbody>{monthTx.map((t)=><tr key={t.id} className="border-t [&>td]:p-2">
            <td>{t.occurred_on}</td><td>{expenseKinds[t.kind]}{t.reverses_transaction_id?" · Ters kayıt":data.transactions.some(row=>row.reverses_transaction_id===t.id)?" · Düzeltilmiş":""}</td><td>{t.category}<span className="block text-xs text-slate-500">{t.description}</span></td>
            <td>{t.person_id?names.get(t.person_id):"—"} / {t.account_id?accountNames.get(t.account_id):"—"}</td>
            <td>{t.obligation_id?obligationNames.get(t.obligation_id):t.asset_id?assetNames.get(t.asset_id):"—"}</td>
            <td>{money(String(t.amount),t.currency)}</td>
            <td>{canWrite&&!t.reverses_transaction_id&&!data.transactions.some(row=>row.reverses_transaction_id===t.id)&&
              <button type="button" className="rounded border px-2 py-1" onClick={()=>{setReverseId(t.id);setReverseReason("");setReverseApproved(false);}}>Düzelt</button>}</td>
          </tr>)}</tbody></table></div>
        {canWrite&&reverseId&&<div className="mt-4 space-y-2 rounded-lg border p-3">
          <h3 className="font-semibold">Finansal işlemi ters kayıtla düzelt</h3>
          <p className="text-sm">Orijinal işlem korunur. Aynı tutar, hesap ve para biriminde bir ters kayıt eklenir; gelir-gider ve hesap bakiyesi net hesaplanır.</p>
          <textarea className={input+" w-full"} maxLength={500} value={reverseReason} onChange={e=>setReverseReason(e.target.value)} placeholder="Düzeltme gerekçesi (en az 10 karakter)"/>
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={reverseApproved} onChange={e=>setReverseApproved(e.target.checked)}/> Bu işlemin ters kaydını oluşturmayı onaylıyorum.</label>
          <button type="button" className={button} disabled={!reverseApproved||reverseReason.trim().length<10} onClick={()=>{void reverseTransaction();}}>Gerekçeli ters kayıt ekle</button>
          <button type="button" className="ml-2 rounded border px-3 py-2 text-sm" onClick={()=>setReverseId("")}>Vazgeç</button>
        </div>}
      </section>
      </div>}
    </>}
    <footer className="text-xs text-slate-500">
      Aile kayıtları hiçbir şirket bilançosuna otomatik aktarılmaz. Banka hesabı, kart limiti, emlak değeri ve ödeme planı kullanıcı beyanıdır; dış kurum doğrulaması ayrıca gerekir.
    </footer>
  </main>;
}
