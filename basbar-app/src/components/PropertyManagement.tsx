
"use client";

import LandCatalog,{type Land} from "./LandCatalog";
import LeaseCards from "./LeaseCards";
import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";
import PropertyFinancials from "./PropertyFinancials";
import PropertyStatus from "./PropertyStatus";
import CompanyPropertyGeographyFields from "./CompanyPropertyGeographyFields";
import {
  Building2,
  House,
  Store,
  Ruler,
  Plus,
  Search,
  Pencil,
  Save,
  X,
  Calculator,
  TrendingUp,
} from "lucide-react";

type Property = {
  id: string;
  company_id: string;
  verified_at?: string | null;
  property_code: string;
  name: string;
  project_name: string | null;
  property_type: string;
  province: string | null;
  district: string | null;
  neighborhood: string | null;
  block_number: string | null;
  parcel_number: string | null;
  building_block: string | null;
  floor_number: string | null;
  independent_unit_number: string | null;
  address: string | null;
  gross_area: number | null;
  net_area: number | null;
  room_count: string | null;
  acquisition_date: string | null;
  acquisition_cost: number | null;
  book_value: number | null;
  market_value: number | null;
  valuation_date: string | null;
  expected_monthly_rent: number | null;
  currency: string;
  status: string;
  notes: string | null;
  source_reference: string | null;
  is_active: boolean;
};

const propertyTypes: Record<string, string> = {
  residential: "Konut",
  commercial: "Ticari Gayrimenkul",
  land: "Arsa",
  office: "Ofis",
  warehouse: "Depo",
  other: "Diğer",
};

const statusNames: Record<string, string> = {
  unknown: "Belirlenmedi",
  vacant: "Boş",
  rented: "Kirada",
  company_use: "Şirket Kullanımında",
  under_construction: "İnşaat Halinde",
  sold: "Satıldı",
};

const fields = [
  { key: "property_code", label: "Taşınmaz Kodu", type: "text" },
  { key: "name", label: "Taşınmaz Adı", type: "text" },
  { key: "project_name", label: "Proje Adı", type: "text" },
  { key: "province", label: "İl", type: "text" },
  { key: "district", label: "İlçe", type: "text" },
  { key: "neighborhood", label: "Mahalle", type: "text" },
  { key: "block_number", label: "Ada", type: "text" },
  { key: "parcel_number", label: "Parsel", type: "text" },
  { key: "building_block", label: "Blok", type: "text" },
  { key: "floor_number", label: "Kat", type: "text" },
  {
    key: "independent_unit_number",
    label: "Bağımsız Bölüm No",
    type: "text",
  },
  { key: "gross_area", label: "Brüt Alan (m²)", type: "number" },
  { key: "net_area", label: "Net Alan (m²)", type: "number" },
  { key: "room_count", label: "Oda Sayısı", type: "text" },
  {
    key: "acquisition_date",
    label: "Edinim Tarihi",
    type: "date",
  },
  {
    key: "source_reference",
    label: "Bilginin Kaynağı",
    type: "text",
  },
];

const inputClass =
  "w-full rounded-lg border border-slate-700 bg-[#0B1424] px-3 py-2.5 text-sm text-white outline-none focus:border-[#B99755]";

const numberFormat = new Intl.NumberFormat("tr-TR", {
  maximumFractionDigits: 2,
});

function formatMoney(
  value: number | null,
  currency: string
) {
  if (value === null) return "Belirlenmedi";

  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(value);
}

export default function PropertyManagement({
  companyId,
}: {
  companyId: string;
}) {
  const [supabase] = useState(() => createClient());

  const [properties, setProperties] = useState<Property[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [canManageFinancials, setCanManageFinancials] = useState(false);
  const [canManageStatus, setCanManageStatus] = useState(false);
const [isOwner, setIsOwner] = useState(false);
const [selectedStatusProperty, setSelectedStatusProperty] =
  useState<Property | null>(null);
const [selectedFinancialProperty, setSelectedFinancialProperty] = useState<Property | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [message, setMessage] = useState("");

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [projectFilter, setProjectFilter] = useState("ALL");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function loadProperties() {
      setLoading(true);
      setError("");
      setProperties([]);
      setCanManage(false);
      setCanManageFinancials(false);
      setCanManageStatus(false);
setIsOwner(false);
setSelectedStatusProperty(null);
setSelectedFinancialProperty(null);

      try {
        
const [
  propertyResult,
  permissionResult,
  financialPermissionResult,
  statusResult,
  ownerResult
] = await Promise.all([
  supabase
    .from("properties")
    .select("*")
    .eq("company_id", companyId)
    .order("property_code"),

  supabase.rpc("can_manage_properties", {
    p_company_id: companyId,
  }),

  supabase.rpc("can_manage_property_financials", {
    p_company_id: companyId,
  }),

  supabase.rpc("can_manage_property_status", {
    p_company_id: companyId,
  }),

  supabase
    .from("company_memberships")
    .select("role")
    .eq("company_id", companyId)
    .eq("is_active", true)
    .maybeSingle(),
]);

if (cancelled) return;

if (
  propertyResult.error ||
  permissionResult.error ||
  financialPermissionResult.error
) {
  setError("Taşınmaz bilgileri veya yetkiler yüklenemedi.");
  return;
}

setProperties(propertyResult.data ?? []);
setCanManage(permissionResult.data === true);
setCanManageFinancials(financialPermissionResult.data === true);
setCanManageStatus(
  !statusResult.error && statusResult.data === true
);

setIsOwner(
  !ownerResult.error && ownerResult.data?.role === "owner"
);


      } catch {
        if (!cancelled) {
          setError("Bağlantı sırasında hata oluştu.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadProperties();

    return () => {
      cancelled = true;
    };
  }, [companyId, supabase, reload]);

  const [catalog,setCatalog]=useState<Land[]>([]);
  const [catalogRevision,refreshCatalog]=useState(0);
  const [catalogError,catalogNotice]=useState(false);
  useEffect(()=>{
    let live=true;
    async function load(){
      const rows:Land[]=[];
      for(let start=0;start<50000;start+=500){
        const r=await supabase.from("land_catalog").select("company_id,province,district,neighborhood,block_number,parcel_number,building_block,independent_unit_number,verified_at",{count:"exact"}).eq("company_id",companyId).order("id").range(start,start+499);
        if(!live)return;
        if(r.error||r.count===null||r.count>50000)break;
        rows.push(...r.data);
        if(rows.length===r.count){setCatalog(rows);catalogNotice(false);return}
        if(!r.data.length)break;
      }
      setCatalog([]);catalogNotice(true);
    }
    void load();return()=>{live=false};
  },[companyId,catalogRevision,supabase]);

  const activeProperties = properties.filter(
    (p) => p.is_active && p.status !== "sold"
  );

  const path = ["province","district","neighborhood","block_number","parcel_number","building_block","independent_unit_number"] as const;
  function addressChange(field:string, value:string){
    setForm(prev=>{
      const next={...prev,[field]:value};
      if(prev[field]!==value)for(const key of path.slice(path.findIndex(x=>x===field)+1))next[key]="";
      return next;
    });
  }
  function options(field:string){
    const i=path.findIndex(x=>x===field);
    if(i<3||!form.neighborhood)return [];
    return [...new Set([...catalog,...activeProperties].filter(row=>row.company_id===companyId && row.verified_at &&
      path.slice(0,i).every(k=>(row[k]??"").trim() === (form[k]??"").trim()))
      .map(row=>row[path[i]]?.trim()).filter((v):v is string=>!!v))]
      .sort((a,b)=>a.localeCompare(b,"tr",{numeric:true}));
  }

  const residentialCount = activeProperties.filter(
    (p) => p.property_type === "residential"
  ).length;

  const commercialCount = activeProperties.filter(
    (p) => p.property_type === "commercial"
  ).length;

  const grossArea = activeProperties.reduce(
    (total, p) => total + Number(p.gross_area ?? 0),
    0
  );

  const knownAreaCount = activeProperties.filter(
    (p) => p.gross_area !== null
  ).length;

  function moneySummary(
    key: "book_value" | "market_value"
  ) {
    const known = activeProperties.filter(
      (p) => p[key] !== null
    );

    if (known.length === 0) {
      return {
        value: "—",
        detail: "Değer bilgisi girilmedi",
      };
    }

    const totals: Record<string, number> = {};

    known.forEach((p) => {
      totals[p.currency] =
        (totals[p.currency] ?? 0) + Number(p[key]);
    });

    return {
      value: Object.entries(totals)
        .map(([currency, total]) =>
          formatMoney(total, currency)
        )
        .join(" / "),
      detail:
        `${known.length}/${activeProperties.length} taşınmazın değeri biliniyor`,
    };
  }

  const bookSummary = moneySummary("book_value");
  const marketSummary = moneySummary("market_value");

  const projects = Array.from(
    new Set(
      properties
        .map((p) => p.project_name)
        .filter((name): name is string => Boolean(name))
    )
  ).sort();

  const filteredProperties = properties.filter((p) => {
    const text = [
      p.name,
      p.property_code,
      p.project_name,
      p.district,
      p.neighborhood,
      p.block_number,
      p.parcel_number,
      p.independent_unit_number,
    ]
      .join(" ")
      .toLocaleLowerCase("tr-TR");

    return (
      text.includes(
        search.trim().toLocaleLowerCase("tr-TR")
      ) &&
      (
        typeFilter === "ALL" ||
        p.property_type === typeFilter
      ) &&
      (
        projectFilter === "ALL" ||
        p.project_name === projectFilter
      )
    );
  });

  function openNewProperty() {
    if (!canManage) return;

    setEditingId(null);
    setForm({
      property_type: "residential",
    });
    setFormError("");
    setMessage("");
    setShowForm(true);
  }

  function openEditProperty(property: Property) {
    if (!canManage) return;

    const values: Record<string, string> = {};

    fields.forEach(({ key }) => {
      const value = property[key as keyof Property];
      values[key] = value == null ? "" : String(value);
    });

    values.property_type = property.property_type;
    values.address = property.address ?? "";
    values.notes = property.notes ?? "";

    setEditingId(property.id);
    setForm(values);
    setFormError("");
    setMessage("");
    setShowForm(true);
  }

  async function saveProperty() {
    if (!canManage || saving || loading) return;

    setFormError("");

    if (
      !form.property_code?.trim() ||
      !form.name?.trim()
    ) {
      setFormError(
        "Taşınmaz kodu ve adı zorunludur."
      );
      return;
    }

    if (!propertyTypes[form.property_type]) {
      setFormError("Geçerli bir taşınmaz türü seçiniz.");
      return;
    }

    if(!editingId && (!form.province?.trim()||!form.district?.trim()||!form.neighborhood?.trim()||
      !form.block_number?.trim()||!form.parcel_number?.trim()||
      (form.property_type==="residential"&&(!form.independent_unit_number?.trim()||
       !["1+1","2+1","3+1","4+1","5+1"].includes(form.room_count??""))))){
      setFormError("Yeni taşınmazda il-ilçe-mahalle, ada/parsel ve daire için bağımsız bölüm ile daire tipi zorunludur.");
      return;
    }

    const gross = form.gross_area?.trim()
      ? Number(form.gross_area)
      : null;

    const net = form.net_area?.trim()
      ? Number(form.net_area)
      : null;

    if (
      (gross !== null &&
        (!Number.isFinite(gross) || gross <= 0)) ||
      (net !== null &&
        (!Number.isFinite(net) || net <= 0))
    ) {
      setFormError("Alan bilgileri sıfırdan büyük olmalıdır.");
      return;
    }

    if (
      gross !== null &&
      net !== null &&
      net > gross
    ) {
      setFormError("Net alan brüt alandan büyük olamaz.");
      return;
    }

    const payload: Record<string, string | number | null> = {};

    fields.forEach(({ key }) => {
      if (key === "gross_area") {
        payload[key] = gross;
      } else if (key === "net_area") {
        payload[key] = net;
      } else {
        payload[key] = form[key]?.trim() || null;
      }
    });

    payload.property_type = form.property_type;
    payload.address = form.address?.trim() || null;
    payload.notes = form.notes?.trim() || null;

    setSaving(true);

    try {
      const result = editingId
        ? await supabase
            .from("properties")
            .update(payload)
            .eq("id", editingId)
            .eq("company_id", companyId)
            .select("id")
            .single()
        : await supabase
            .from("properties")
            .insert({
              ...payload,
              company_id: companyId,
            })
            .select("id")
            .single();

      if (result.error) {
        if (result.error.code === "23505") {
          setFormError(
            "Bu taşınmaz kodu zaten kullanılıyor."
          );
        } else {
          setFormError(
            "Kayıt yapılamadı. Bilgileri ve yetkinizi kontrol ediniz."
          );
        }

        return;
      }

      setMessage(
        editingId
          ? "Taşınmaz başarıyla güncellendi."
          : "Yeni taşınmaz başarıyla oluşturuldu."
      );

      setShowForm(false);
      setEditingId(null);
      setForm({});
      setReload((value) => value + 1);

    } catch {
      setFormError("Bağlantı sırasında hata oluştu.");
    } finally {
      setSaving(false);
    }
  }

  const stats = [
    {
      label: "Aktif Portföy",
      value: String(activeProperties.length),
      detail: "Satılmamış aktif kayıtlar",
      icon: Building2,
    },
    {
      label: "Konut",
      value: String(residentialCount),
      detail: "Aktif konut kayıtları",
      icon: House,
    },
    {
      label: "Ticari Gayrimenkul",
      value: String(commercialCount),
      detail: "Aktif ticari kayıtlar",
      icon: Store,
    },
    {
      label: "Bilinen Brüt Alan",
      value: knownAreaCount
        ? `${numberFormat.format(grossArea)} m²`
        : "—",
      detail:
        `${knownAreaCount}/${activeProperties.length} kayıt`,
      icon: Ruler,
    },
    {
      label: "Bilinen Defter Değeri",
      value: bookSummary.value,
      detail: bookSummary.detail,
      icon: Calculator,
    },
    {
      label: "Bilinen Piyasa Değeri",
      value: marketSummary.value,
      detail: marketSummary.detail,
      icon: TrendingUp,
    },
  ];

  return (
    <div className="rounded-xl border border-slate-700 bg-[#111E31] p-6">

      <div className="flex items-center justify-between gap-4 flex-wrap mb-6">

        <div className="flex items-center gap-3">

          <Building2
            size={30}
            className="text-[#B99755]"
          />

          <div>
            <h2 className="text-xl font-semibold text-[#B99755]">
              Taşınmaz Envanteri
            </h2>

            <p className="text-sm text-slate-400">
              Gayrimenkul Portföy Yönetimi
            </p>
          </div>

        </div>

        {canManage && !loading && !error && (
          <button
            onClick={openNewProperty}
            disabled={saving}
            className="flex items-center gap-2 rounded-lg bg-[#B99755] px-4 py-2.5 text-sm font-semibold text-[#0B1424] disabled:opacity-50"
          >
            <Plus size={18} />
            Yeni Taşınmaz
          </button>
        )}

      </div>

      {canManage&&<LandCatalog company={companyId} refresh={()=>refreshCatalog(n=>n+1)}/>}
      {catalogError&&<p className="text-amber-200">Ada ve parsel kataloğu tam yüklenemedi.</p>}
      {loading ? (
        <p className="text-slate-400">
          Taşınmazlar yükleniyor...
        </p>
      ) : error ? (
        <p className="text-red-400">{error}</p>
      ) : (
        <>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 mb-8">

            {stats.map(({ label, value, detail, icon: Icon }) => (
              <div
                key={label}
                className="rounded-xl border border-slate-700 bg-[#0B1424] p-5"
              >

                <Icon
                  size={24}
                  className="text-[#B99755] mb-3"
                />

                <p className="text-sm text-slate-400">
                  {label}
                </p>

                <p className="text-2xl font-bold text-[#B99755] mt-2 break-words">
                  {value}
                </p>

                <p className="text-xs text-slate-500 mt-2">
                  {detail}
                </p>

              </div>
            ))}

          </div>

          {message && (
            <p className="text-green-400 text-sm mb-5">
              {message}
            </p>
          )}

{selectedStatusProperty && (
  <PropertyStatus
    key={selectedStatusProperty.id}
    companyId={companyId}
    property={selectedStatusProperty}
    canManage={
      canManageStatus &&
      selectedStatusProperty.is_active
    }
    isOwner={isOwner}
    onClose={() => setSelectedStatusProperty(null)}
    onSaved={() => {
      setSelectedStatusProperty(null);
      setMessage("Taşınmaz durumu başarıyla güncellendi.");
      setReload((previous) => previous + 1);
    }}
  />
)}
{selectedFinancialProperty && (
  <PropertyFinancials
    key={selectedFinancialProperty.id}
    companyId={companyId}
    property={selectedFinancialProperty}
    canManage={
      canManageFinancials &&
      selectedFinancialProperty.is_active &&
      selectedFinancialProperty.status !== "sold"
    }
    onClose={() => setSelectedFinancialProperty(null)}
    onSaved={() => {
      setSelectedFinancialProperty(null);
      setMessage("Mali bilgiler başarıyla güncellendi.");
      setReload((previous) => previous + 1);
    }}
  />
)}

          {showForm && canManage && (

            <div className="rounded-xl border border-[#B99755] bg-[#0B1424] p-5 mb-8">

              <div className="flex items-center justify-between mb-5">

                <h3 className="font-semibold text-[#B99755]">
                  {editingId
                    ? "Taşınmazı Düzenle"
                    : "Yeni Taşınmaz Kaydı"}
                </h3>

                <button
                  disabled={saving}
                  onClick={() => setShowForm(false)}
                  className="text-slate-400"
                >
                  <X size={22} />
                </button>

              </div>

              <fieldset
                disabled={saving}
                className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
              >

                <label className="block">

                  <span className="text-xs text-slate-400">
                    Taşınmaz Türü
                  </span>

                  <select
                    className={inputClass}
                    value={form.property_type ?? "residential"}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        property_type: e.target.value,
                      })
                    }
                  >

                    {Object.entries(propertyTypes).map(
                      ([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      )
                    )}

                  </select>

                </label>

                <CompanyPropertyGeographyFields
                  province={form.province??""} district={form.district??""}
                  neighborhood={form.neighborhood??""}
                  onChange={addressChange}/>
                <p className="md:col-span-2 text-xs text-slate-300">Ada, parsel, blok ve bölüm önerileri şirket kataloğu ve doğrulanmış taşınmazlardan gelir. Listede yoksa tapudaki bilgiyi girin.</p>

                {fields.filter(({key})=>!["province","district","neighborhood"].includes(key)).map(({ key, label, type }) => (
                  <label key={key} className="block">

                    <span className="text-xs text-slate-400">
                      {label}
                      {key === "name" ||
                      key === "property_code"
                        ? " *"
                        : ""}
                    </span>

                    {key==="room_count"&&form.property_type==="residential"?
                      <select className={inputClass} value={form[key]??""}
                       onChange={e=>setForm(prev=>({...prev,[key]:e.target.value}))}
                       required={!editingId}>
                        <option value="">Daire tipi seçin</option>
                        {["1+1","2+1","3+1","4+1","5+1"].map(type=><option key={type} value={type}>{type}</option>)}
                      </select>:
                      <>
                      <input list={"parcel-"+key}
                       type={type}
                       step={type === "number" ? "0.01" : undefined}
                       value={form[key] ?? ""}
                       onChange={(e) =>path.some(k=>k===key)?addressChange(key,e.target.value):setForm(prev=>({...prev,[key]:e.target.value}))}
                       className={inputClass}
                       required={!editingId&&["block_number","parcel_number","independent_unit_number"].includes(key)&&
                        (key!=="independent_unit_number"||form.property_type==="residential")}
                      />
                      <datalist id={"parcel-"+key}>{options(key).map(v=><option key={v} value={v}/>)}</datalist>
                      </>}
                  </label>
                ))}

                {["address", "notes"].map((key) => (
                  <label
                    key={key}
                    className="block md:col-span-2"
                  >

                    <span className="text-xs text-slate-400">
                      {key === "address"
                        ? "Açık Adres"
                        : "Açıklamalar"}
                    </span>

                    <textarea
                      rows={3}
                      className={inputClass}
                      value={form[key] ?? ""}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          [key]: e.target.value,
                        })
                      }
                    />

                  </label>
                ))}

              </fieldset>

              {formError && (
                <p className="text-red-400 text-sm mt-4">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-3 mt-6">

                <button
                  disabled={saving}
                  onClick={() => setShowForm(false)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300"
                >
                  İptal
                </button>

                <button
                  disabled={saving}
                  onClick={saveProperty}
                  className="flex items-center gap-2 rounded-lg bg-[#B99755] px-4 py-2 text-sm font-semibold text-[#0B1424] disabled:opacity-50"
                >
                  <Save size={18} />
                  {saving ? "Kaydediliyor..." : "Kaydet"}
                </button>

              </div>

            </div>

          )}

          <div className="flex flex-col md:flex-row gap-3 mb-6">

            <div className="relative flex-1">

              <Search
                size={18}
                className="absolute left-3 top-3 text-slate-400"
              />

              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Taşınmaz, proje, ada veya parsel ara..."
                className={`${inputClass} pl-10`}
              />

            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className={`${inputClass} md:w-52`}
            >

              <option value="ALL">Tüm Taşınmaz Türleri</option>

              {Object.entries(propertyTypes).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                )
              )}

            </select>

            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className={`${inputClass} md:w-52`}
            >

              <option value="ALL">Tüm Projeler</option>

              {projects.map((project) => (
                <option key={project} value={project}>
                  {project}
                </option>
              ))}

            </select>

          </div>

          <div className="flex justify-between mb-4">

            <h3 className="text-sm font-semibold text-[#B99755]">
              TAŞINMAZ LİSTESİ
            </h3>

            <span className="text-xs text-slate-400">
              {filteredProperties.length} kayıt
            </span>

          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-700">

            <table className="w-full text-sm text-left">

              <thead className="bg-[#0B1424] text-slate-400">

                <tr>
                  <th className="p-4">Taşınmaz</th>
                  <th className="p-4">Tür</th>
                  <th className="p-4">Ada / Parsel</th>
                  <th className="p-4">BB No</th>
                  <th className="p-4">Brüt m²</th>
                  <th className="p-4">Defter Değeri</th>
                  <th className="p-4">Durum</th>
                  <th className="p-4">İşlem</th>
                </tr>

              </thead>

              <tbody>

                {filteredProperties.map((p) => (
                  <tr
                    key={p.id}
                    className="border-t border-slate-700 hover:bg-[#0B1424]"
                  >

                    <td className="p-4">

                      <p className="font-semibold text-white">
                        {p.name}
                      </p>

                      <p className="text-xs text-slate-400 mt-1">
                        {p.property_code}
                      </p>

                      <p className="text-xs text-[#B99755] mt-1">
                        {p.project_name}
                      </p>
                      <LeaseCards companyId={companyId} propertyId={p.id}/>

                    </td>

                    <td className="p-4 text-slate-300">
                      {propertyTypes[p.property_type] ??
                        p.property_type}
                    </td>

                    <td className="p-4 text-slate-300">
                      {p.block_number ?? "—"} / {p.parcel_number ?? "—"}
                    </td>

                    <td className="p-4 text-slate-300">
                      {p.independent_unit_number ?? "—"}
                    </td>

                    <td className="p-4 text-slate-300">
                      {p.gross_area !== null
                        ? numberFormat.format(p.gross_area)
                        : "—"}
                    </td>

                    <td className="p-4 text-slate-300 whitespace-nowrap">
                      {formatMoney(p.book_value, p.currency)}
                    </td>

                    <td className="p-4">
<button
  type="button"
  disabled={
    !canManageStatus ||
    !p.is_active ||
    (p.status === "sold" && !isOwner)
  }
  onClick={() => setSelectedStatusProperty(p)}
  className="text-[#B99755] hover:underline disabled:text-gray-400 disabled:no-underline disabled:cursor-default"
>
  {!p.is_active ? "Pasif" : statusNames[p.status]}
</button>

                    </td>

                    
<td className="p-4">
  <div className="flex items-center gap-3">

    {canManage && (
      <button
        disabled={saving}
        onClick={() => openEditProperty(p)}
        className="text-[#B99755] hover:text-white"
        title="Taşınmazı Düzenle"
      >
        <Pencil size={18} />
      </button>
    )}

    <button
      type="button"
      disabled={saving}
      onClick={() => setSelectedFinancialProperty(p)}
      className="text-[#B99755] hover:text-white"
      title="Mali Bilgiler"
    >
      <Calculator size={18} />
    </button>

  </div>
</td>


                  </tr>
                ))}

                {filteredProperties.length === 0 && (
                  <tr>
                    <td
                      colSpan={8}
                      className="p-10 text-center text-slate-400"
                    >
                      Taşınmaz kaydı bulunamadı.
                    </td>
                  </tr>
                )}

              </tbody>

            </table>

          </div>

          <p className="mt-5 text-xs text-slate-500">
            Mali değerler yalnızca yetkili kullanıcılar tarafından düzenlenebilir. Taşınmaz durumları henüz düzenlenemez. Bilinmeyen değerler sıfır olarak kabul edilmez. bu ekranda
            değiştirilemez. Bilinmeyen değerler sıfır olarak
            kabul edilmez.
          </p>

        </>
      )}

    </div>
  );
}
