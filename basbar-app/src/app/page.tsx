"use client";

import TradeDesk from "../components/TradeDesk";
import "./trade.css";
import AbidinBrief from "../components/AbidinBrief";
import Connections from "../components/Connections";
import { useState, useEffect } from "react";
import Link from "next/link";
import { createClient } from "../lib/supabase/client";
import CompanyManagement from "../components/CompanyManagement";
import FinanceJournalReadOnly from "../components/FinanceJournalReadOnly";
import FinanceTrialBalanceReadOnly from "../components/FinanceTrialBalanceReadOnly";
import CariHesaplarReadOnly from "../components/CariHesaplarReadOnly";
import InvoiceCollectionsReadOnly from "../components/InvoiceCollectionsReadOnly";
import BankCashReadOnly from "../components/BankCashReadOnly";
import ChequePortfolioReadOnly from "../components/ChequePortfolioReadOnly";
import ReceivedInstrumentCustody from "../components/ReceivedInstrumentCustody";
import ChequeReviewWorkspace from "../components/ChequeReviewWorkspace";
import ProjectCostWorkspace from "../components/ProjectCostWorkspace";
import LiveExecutiveFinance from "../components/LiveExecutiveFinance";
import FinanceAnalyticsReadOnly from "../components/FinanceAnalyticsReadOnly";
import SystemReadiness from "../components/SystemReadiness";
import PersonnelDirectory from "../components/PersonnelDirectory";
import StockManagement from "../components/StockManagement";
import ContractRegistry from "../components/ContractRegistry";
import MoneyDesk from "../components/MoneyDesk";
import FinanceFlow from "../components/FinanceFlow";
import OfficialReview from "../components/OfficialReview";
import RealEstateManagement from "../components/RealEstateManagement";
import CompanyVehicleManagement from "../components/CompanyVehicleManagement";
import { LogOut, ChartNoAxesCombined } from "lucide-react";

const menus = [
  { name: "Yönetim Paneli", tile: 0, code: null },
  { name: "Şirket Yönetimi", tile: 1, code: "GM" },
  { name: "Stok Yönetimi", tile: 2, code: "STK" },
  { name: "Cari Hesaplar", tile: 3, code: "CARI" },
  { name: "Fatura Yönetimi", tile: 4, code: "FAT" },
  { name: "Çek ve Senet", tile: 5, code: "CEK" },
  { name: "Banka ve Kasa", tile: 6, code: "BNK" },
  { name: "Gelir ve Gider Yönetimi", tile: 12, code: "FIN" },
  { name: "Personel Yönetimi", tile: 7, code: "IK" },
  { name: "Proje Yönetimi", tile: 8, code: "PRJ" },
  { name: "Gayrimenkul ve Kira", tile: 9, code: "GYM" },
  { name: "Araçlar", tile: 10, code: "GYM" },
  { name: "Aile", tile: 11, code: null },
  { name: "Hukuk ve Sözleşmeler", tile: 12, code: "HUK" },
  { name: "Genel Muhasebe", tile: 13, code: "FIN" },
  { name: "Analiz ve Raporlar", tile: -1, code: "RPR" },
  { name: "ABİDİN", tile: 14, code: "GM" },
  { name: "Sistem Ayarları", tile: 15, code: "BT" },
];

type Company = {
  code: string;
  id: string;
  name: string;
};

type Department = {
  id: string;
  name: string;
  code: string;
};

type Membership = {
  company_id: string;
  role: string;
};

const roleNames: Record<string, string> = {
  owner: "Şirket Sahibi",
  admin: "Genel Yönetici",
  manager: "Departman Müdürü",
  staff: "Personel",
  viewer: "Gözlemci"
};

export default function Home() {
  const [supabase] = useState(() => createClient());
  const [companies, setCompanies] = useState<Company[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [canOpenDemo, setCanOpenDemo] = useState(false);
  const [companyId, setCompanyId] = useState("");
  const [journalRevision,refreshJournal]=useState(0);
  const [active, setActive] = useState("Yönetim Paneli");
  const [userName, setUserName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [departmentError, setDepartmentError] = useState("");
  const [departmentLoading, setDepartmentLoading] = useState(true);
  const [logoutError, setLogoutError] = useState("");

  const desk=["Cari Hesaplar","Fatura Yönetimi","Çek ve Senet"].indexOf(active);
  const area=["Banka ve Kasa","Proje Yönetimi","Gelir ve Gider Yönetimi"].indexOf(active);
  const company = companies.find(c => c.id === companyId);
  const isDemo = company?.code === "B5D17";
  const membership = memberships.find(m => m.company_id === companyId);
  const role = membership ? roleNames[membership.role] || membership.role : "";

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      try {
        const { data: { user }, error: authError } =
          await supabase.auth.getUser();

        if (authError || !user) {
          window.location.replace("/login");
          return;
        }

        const { data: companyData, error: companyError } =
          await supabase
            .from("companies")
            .select("id, name, code")
            .in("code", ["BASBAR", "BASBAR_YILMAZ", "B5D17"])
            .eq("is_active", true)
            .order("name");

        if (companyError) throw companyError;

        const { data: membershipData, error: membershipError } =
          await supabase
            .from("company_memberships")
            .select("company_id, role")
            .eq("user_id", user.id)
            .eq("is_active", true);

        if (membershipError) throw membershipError;

        if (cancelled) return;

        setUserName(
          user.user_metadata?.full_name ||
          user.user_metadata?.name ||
          user.email ||
          "Kullanıcı"
        );

        const openDemo = new URLSearchParams(window.location.search).get("deneme") === "b5d17";
        const allowed = (companyData || []).filter(c => membershipData?.some(m => m.company_id === c.id));
        setCanOpenDemo(allowed.some(c => c.code === "B5D17"));
        const visibleCompanies = allowed.filter(c => (c.code === "B5D17") === openDemo);
        setCompanies(visibleCompanies);
        setMemberships(membershipData || []);

        if (visibleCompanies.length) {
          setCompanyId(visibleCompanies[0].id);
        }
      } catch {
        if (!cancelled) {
          setError("Veri tabanı bilgileri alınamadı.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadData();

    return () => {
      cancelled = true;
    };
  }, [supabase]);

  useEffect(() => {
    if (!companyId) return;

    let cancelled = false;

    async function loadDepartments() {
      setDepartments([]);
      setDepartmentError("");
      setDepartmentLoading(true);

      try {
        const { data, error } = await supabase
          .from("departments")
          .select("id, name, code")
          .eq("company_id", companyId)
          .order("name");

        if (error) throw error;

        if (!cancelled) setDepartments(data || []);
      } catch {
        if (!cancelled) {
          setDepartmentError("Departmanlar yüklenemedi.");
        }
      } finally {
        if (!cancelled) setDepartmentLoading(false);
      }
    }

    loadDepartments();

    return () => {
      cancelled = true;
    };
  }, [companyId, supabase]);

  async function logout() {
    setLogoutError("");
    const { error } = await supabase.auth.signOut();

    if (error) {
      setLogoutError("Çıkış işlemi başarısız oldu.");
      return;
    }

    window.location.replace("/login");
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#141b25] text-white flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-[#c9a66b]">
            BAŞBAR DİJİTAL YAZILIM
          </h1>
          <p className="mt-4">Sistem yükleniyor...</p>
        </div>
      </div>
    );
  }

  if (error || companies.length === 0) {
    return (
      <div data-desk={desk>=0||area>=0} className="min-h-screen bg-[#f4f5f7] flex items-center justify-center">
        <div className="bg-white border rounded-xl p-8 text-center">
          <h1 className="text-xl font-bold">Erişim Kontrolü</h1>
          <p className="mt-4">
            {error || "Yetkili olduğunuz aktif şirket bulunamadı."}
          </p>
          {!error&&<Link href="/family" className="block mt-4 underline">Aile Alanım</Link>}
          <button
            onClick={logout}
            className="mt-6 bg-[#141b25] text-white p-3 rounded-lg"
          >
            Güvenli Çıkış
          </button>
          {logoutError && <p className="mt-3 text-red-600">{logoutError}</p>}
        </div>
      </div>
    );
  }

  const visibleMenus = menus.filter(menu => isDemo
  ? ["Yönetim Paneli","Stok Yönetimi","Cari Hesaplar","Fatura Yönetimi","Çek ve Senet","Banka ve Kasa","Proje Yönetimi"].includes(menu.name)
  : menu.code === null ||
  (!departmentLoading &&
    !departmentError &&
    (
      departments.some(d => d.code === menu.code) ||
      (menu.name === "Stok Yönetimi" && memberships.some(m =>
        m.company_id === companyId && ["owner", "admin"].includes(m.role))) ||
      (menu.name === "Hukuk ve Sözleşmeler" && memberships.some(m =>
        m.company_id === companyId && ["owner", "admin"].includes(m.role))) ||
      (
        menu.name === "Şirket Yönetimi" &&
        departments.some(d => d.code === "FIN")
      ) ||
      (
        (menu.name === "Gayrimenkul ve Kira" || menu.name === "Araçlar") &&
        departments.some(d => d.code === "FIN")
      )
    ))
);

  return (
    <div data-desk={desk>=0||area>=0} className="erp-shell min-h-screen bg-slate-50 text-slate-900">
      <header className="erp-topbar flex items-center justify-between gap-3 bg-[#132537] px-4 py-2.5 text-white lg:px-6">
        <button onClick={()=>setActive("Yönetim Paneli")} aria-label="BAŞBAR DİJİTAL YAZILIM · Yönetim Paneli" className="flex shrink-0 items-center gap-3 text-left">
          <span className="font-serif text-2xl font-semibold leading-none tracking-wide text-[#efd7a8]">BAŞBAR</span>
          <span className="border-l border-white/30 pl-3 text-[10px] font-bold tracking-[.15em]">DİJİTAL YAZILIM</span>
        </button>
        <div className="flex min-w-0 items-center gap-3 text-xs">
          <span className="hidden truncate text-slate-200 sm:block">{userName} · {role}</span>
          <button title="Güvenli çıkış" aria-label="Güvenli çıkış" onClick={logout} className="inline-flex items-center gap-2 rounded-md border border-white/25 px-2.5 py-1.5 hover:bg-white/10"><LogOut size={15}/><span className="hidden sm:inline">Çıkış</span></button>
          {logoutError && <p role="alert">{logoutError}</p>}
        </div>
      </header>
      <nav aria-label="Modüller" className="erp-navigation">
        <div className="erp-menu-list">
          {visibleMenus.map(({name,tile})=><button type="button" key={name} aria-current={active===name?"page":undefined} onClick={()=>setActive(name)}>
            {tile<0?<ChartNoAxesCombined size={23} aria-hidden="true"/>:<span className="module-art" aria-hidden="true" style={{backgroundPosition:`${tile%4*100/3}% ${Math.floor(tile/4)*100/3}%`}}/>}
            {name}
          </button>)}
        </div>
        <label className="erp-mobile-menu">Modül<select value={active} onChange={e=>setActive(e.target.value)}>{visibleMenus.map(m=><option key={m.name}>{m.name}</option>)}</select></label>
      </nav>
      <main key={companyId} className="erp-main min-w-0 px-3 py-3 md:px-6 md:py-4">
        <header className="erp-context flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 mb-4">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{active}</h1>
          <label className="flex min-w-0 items-center gap-2 text-xs text-slate-600">Şirket
            <select
              aria-label="Aktif şirket" value={companyId}
              onChange={(e) => {
                setDepartments([]);
                setDepartmentLoading(true);
                setDepartmentError("");
                setCompanyId(e.target.value);
                setActive("Yönetim Paneli");
              }}
              className="max-w-full rounded-md border border-slate-300 bg-white py-1.5 pl-2 pr-1 text-sm font-semibold text-slate-800 focus-visible:outline-2 focus-visible:outline-amber-600"
            >
              {companies.map(c => (
                <option key={c.id} value={c.id}>
                  {c.code === "BASBAR_YILMAZ" ? "BAŞBAR Yılmaz" : c.name}
                </option>
              ))}
            </select>
          </label>
        </header>

        {companyId&&desk>=0&&<TradeDesk key={active+companyId} name={company?.name??""} company={companyId} module={desk} exit={()=>setActive("Yönetim Paneli")}>
          {desk===1&&!isDemo&&<Connections company={companyId}/>}
          <FinanceFlow section={active} company={companyId} changed={()=>refreshJournal(n=>n+1)}/>
          {desk===0?<CariHesaplarReadOnly key={journalRevision} companyId={companyId}/>:desk===1?<InvoiceCollectionsReadOnly key={journalRevision} companyId={companyId}/>:<>
          <ChequePortfolioReadOnly key={journalRevision} companyId={companyId}/>
          <ReceivedInstrumentCustody companyId={companyId}/>
          <ChequeReviewWorkspace companyId={companyId}/></>}
        </TradeDesk>}
        {companyId&&active==="Sistem Ayarları"&&<Connections company={companyId}/>}
        {companyId && ["Genel Muhasebe"].includes(active)&&
          <FinanceFlow key={companyId+active} section={active} company={companyId} changed={()=>refreshJournal(n=>n+1)}/>}
                {desk>=0?null:area>=0&&companyId?<MoneyDesk key={companyId+active} company={companyId} name={company?.name??""} area={area} exit={()=>setActive("Yönetim Paneli")}>{area!==2&&<>
          <FinanceFlow section={active} company={companyId} changed={()=>refreshJournal(n=>n+1)}/>
          {area===0?<BankCashReadOnly key={companyId+journalRevision} companyId={companyId}/>:<ProjectCostWorkspace companyId={companyId}/>}</>}</MoneyDesk>:active === "Şirket Yönetimi" && companyId ? (
  <CompanyManagement
  key={companyId}
  companyId={companyId}
  role={memberships.find(
    (m) => m.company_id === companyId
  )?.role ?? ""}
  departmentCodes={departments.map(d => d.code)}
/>
) : active === "Aile" ? (
  <section className="rounded-xl bg-white p-6">
    {company?.code === "BASBAR_YILMAZ" ? "Bu şirkete ait aile kaydı bulunmuyor." :
      <Link className="inline-block rounded-lg bg-slate-900 px-5 py-3 text-white" href="/family">Aile Alanım →</Link>}
  </section>
) : active === "ABİDİN" ? (
  <AbidinBrief key={companyId} company={companyId} open={setActive}/>
) : active === "Hukuk ve Sözleşmeler" && companyId ? (
  <ContractRegistry key={companyId} companyId={companyId} />
) : active === "Stok Yönetimi" && companyId ? (
  <StockManagement key={companyId} companyId={companyId} />
) : active === "Personel Yönetimi" && companyId ? (
  <PersonnelDirectory key={companyId} companyId={companyId} />
) : active === "Sistem Ayarları" && companyId ? (
  <SystemReadiness key={companyId} companyId={companyId} />
) : active === "Analiz ve Raporlar" && companyId ? (
  <FinanceAnalyticsReadOnly key={companyId} companyId={companyId} />
) : active === "Proje Yönetimi" && companyId ? (
  <ProjectCostWorkspace key={companyId} companyId={companyId} />
) : active === "Banka ve Kasa" && companyId ? (
  <BankCashReadOnly key={companyId+journalRevision} companyId={companyId} />
) : active === "Genel Muhasebe" && companyId ? (
  <div className="space-y-6">
    <OfficialReview key={"official-"+companyId} companyId={companyId} name={company?.name??""}/>
    <FinanceJournalReadOnly key={companyId+journalRevision} companyId={companyId} />
    <FinanceTrialBalanceReadOnly key={"mizan-" + companyId+journalRevision} companyId={companyId} />
  </div>
) : active === "Araçlar" && companyId ? (
  <CompanyVehicleManagement showFamily={company?.code==="BASBAR"} key={companyId} companyId={companyId}/>
) : active === "Gayrimenkul ve Kira" && companyId ? (
  <RealEstateManagement showFamily={company?.code==="BASBAR"}
    key={companyId}
    companyId={companyId}
  />
) : active === "Yönetim Paneli" ? (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-2" aria-label="Hızlı erişim">
              {visibleMenus.filter(m=>["Cari Hesaplar","Fatura Yönetimi","Banka ve Kasa","Proje Yönetimi"].includes(m.name)).map(m=><button key={m.name} onClick={()=>setActive(m.name)} className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:border-amber-600 focus-visible:outline-2 focus-visible:outline-amber-600">{m.name} <span aria-hidden="true">↗</span></button>)}
            </div>
            {canOpenDemo && <a href={isDemo ? "/" : "/deneme/b5d17"} className="mb-5 inline-flex rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800">
              {isDemo ? "Şirketlerime dön" : "Deneme kayıtlarını aç ve düzenle · B5D17"}
            </a>}
            {companyId && <LiveExecutiveFinance key={companyId} companyId={companyId} />}

            <div className="grid md:grid-cols-2 gap-5 mt-6">
              <div className="bg-white rounded-xl border border-gray-200 p-6">
                <h3 className="font-bold mb-4">
                  Entegrasyon Merkezi
                </h3>

                {["Paraşüt API", "Supabase", "Banka Entegrasyonu", "ABİDİN"].map(item => (
                  <div key={item} className="flex justify-between border-b py-3 text-sm">
                    <span>{item}</span>
                    <span className={item === "Supabase" ? "text-green-600" : "text-gray-500"}>
                      {item === "Supabase" ? "Bağlı" : "Bekliyor"}
                    </span>
                  </div>
                ))}
              </div>

              <div className="bg-white rounded-xl border border-gray-200 p-6">
                <h3 className="font-bold mb-4">
                  Güvenlik Merkezi
                </h3>

                {[
                  ["Kullanıcı Yetkilendirme", "Etkin"],
                  ["Şirket Veri İzolasyonu", "Temel altyapı hazır"],
                  ["Otomatik Yedekleme", "Kurulacak"],
                  ["İşlem Kayıtları", "Temel altyapı hazır"]
                ].map(([name, status]) => (
                  <div key={name} className="flex justify-between border-b py-3 text-sm">
                    <span>{name}</span>
                    <span className="text-gray-500">{status}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 p-6 mt-6">
              <h3 className="font-bold mb-4">
                Yetkili Departmanlar
              </h3>

              {departmentLoading ? (
                <p className="text-gray-500">Departmanlar yükleniyor...</p>
              ) : departmentError ? (
                <p className="text-red-600">{departmentError}</p>
              ) : (
                <>
                  <p className="text-sm text-gray-500 mb-5">
                    {company?.name} · {departments.length} departman
                  </p>

                  <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {departments.map(department => (
                      <div
                        key={department.id}
                        className="border rounded-lg p-4"
                      >
                        <p className="text-xs text-[#96723d] font-bold">
                          {department.code}
                        </p>
                        <p className="text-sm font-semibold mt-2">
                          {department.name}
                        </p>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </>
        ) : (
          <div className="bg-white border rounded-xl p-12 text-center">
            <h2 className="text-xl font-bold">{active}</h2>
            <p className="text-gray-500 mt-3">
              Bu modül geliştirme aşamasındadır.
            </p>
          </div>
        )}

        <footer className="mt-10 text-center text-xs text-gray-400">
          BAŞBAR DİJİTAL YAZILIM
        </footer>
      </main>
    </div>
  );
}
