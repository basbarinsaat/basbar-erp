"use client";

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
import AbidinOperations from "../components/AbidinOperations";
import ProjectCostWorkspace from "../components/ProjectCostWorkspace";
import LiveExecutiveFinance from "../components/LiveExecutiveFinance";
import FinanceAnalyticsReadOnly from "../components/FinanceAnalyticsReadOnly";
import SystemReadiness from "../components/SystemReadiness";
import PersonnelDirectory from "../components/PersonnelDirectory";
import StockManagement from "../components/StockManagement";
import ContractRegistry from "../components/ContractRegistry";
import SiteOperations from "../components/SiteOperations";
import RealEstateManagement from "../components/RealEstateManagement";
import CompanyVehicleManagement from "../components/CompanyVehicleManagement";
import {
  LayoutDashboard, Building2, Users, Receipt,
  Landmark, Wallet, House, HardHat, Package,
  UserRound, ChartNoAxesCombined, Bot, Settings,
  LogOut, Calculator, Scale, Building
} from "lucide-react";

 const menus = [
  { name: "Yönetim Paneli", icon: LayoutDashboard, code: null },
  { name: "Şirket Yönetimi", icon: Building2, code: "GM" },
  { name: "Finans ve Muhasebe", icon: Calculator, code: "FIN" },
  { name: "Cari Hesaplar", icon: Users, code: "CARI" },
  { name: "Fatura ve Tahsilat", icon: Receipt, code: "FAT" },
  { name: "Banka ve Kasa", icon: Landmark, code: "BNK" },
  { name: "Çek ve Senet", icon: Wallet, code: "CEK" },
  { name: "Gayrimenkul ve Kira", icon: House, code: "GYM" },
  { name: "Araçlar", icon: Wallet, code: "GYM" },
  { name: "Proje ve İnşaat", icon: HardHat, code: "PRJ" },
  { name: "Site Yönetimi", icon: Building, code: "STE" },
  { name: "Personel Yönetimi", icon: UserRound, code: "IK" },
  { name: "Stok Yönetimi", icon: Package, code: "STK" },
  { name: "Hukuk ve Sözleşmeler", icon: Scale, code: "HUK" },
  { name: "Analiz ve Raporlar", icon: ChartNoAxesCombined, code: "RPR" },
  { name: "ABİDİN", icon: Bot, code: "GM" },
  { name: "Sistem Ayarları", icon: Settings, code: "BT" }
];

type Company = {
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
  const [companyId, setCompanyId] = useState("");
  const [active, setActive] = useState("Yönetim Paneli");
  const [userName, setUserName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [departmentError, setDepartmentError] = useState("");
  const [departmentLoading, setDepartmentLoading] = useState(true);
  const [logoutError, setLogoutError] = useState("");

  const company = companies.find(c => c.id === companyId);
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
            .select("id, name")
            .order("name");

        if (companyError) throw companyError;

        const { data: membershipData, error: membershipError } =
          await supabase
            .from("company_memberships")
            .select("company_id, role")
            .eq("user_id", user.id);

        if (membershipError) throw membershipError;

        if (cancelled) return;

        setUserName(
          user.user_metadata?.full_name ||
          user.user_metadata?.name ||
          user.email ||
          "Kullanıcı"
        );

        setCompanies(companyData || []);
        setMemberships(membershipData || []);

        if (companyData?.length) {
          setCompanyId(companyData[0].id);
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
            BAŞBAR ERP
          </h1>
          <p className="mt-4">Sistem yükleniyor...</p>
        </div>
      </div>
    );
  }

  if (error || companies.length === 0) {
    return (
      <div className="min-h-screen bg-[#f4f5f7] flex items-center justify-center">
        <div className="bg-white border rounded-xl p-8 text-center">
          <h1 className="text-xl font-bold">Erişim Kontrolü</h1>
          <p className="mt-4">
            {error || "Yetkili olduğunuz aktif şirket bulunamadı."}
          </p>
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

  return (
    <div className="min-h-screen bg-[#f4f5f7] text-[#17212e] flex">
      <aside className="w-64 bg-[#141b25] text-white p-5 shrink-0">
        <div className="text-2xl font-bold text-[#c9a66b]">
          BAŞBAR ERP
        </div>
        <p className="text-xs text-gray-400 mt-2">
          Dijital Genel Müdürlük
        </p>

        <div className="mt-10 mb-3 text-xs text-gray-400">
          GENEL MÜDÜRLÜK
        </div>

        
{menus.filter(menu =>
  menu.code === null ||
  (!departmentLoading &&
    !departmentError &&
    (
      departments.some(d => d.code === menu.code) ||
      (menu.name === "Stok Yönetimi" && memberships.some(m =>
        m.company_id === companyId && ["owner", "admin"].includes(m.role))) ||
      (menu.name === "Hukuk ve Sözleşmeler" && memberships.some(m =>
        m.company_id === companyId && ["owner", "admin"].includes(m.role))) ||
      (menu.name === "Site Yönetimi" && memberships.some(m =>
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
).map(({ name, icon: Icon }) => (

          <button
            key={name}
            onClick={() => setActive(name)}
            className={`flex items-center gap-3 w-full p-3 rounded-lg text-sm mb-1 text-left ${
              active === name
                ? "bg-[#c9a66b] text-black"
                : "hover:bg-white/10"
            }`}
          >
            <Icon size={18} />
            {name}
          </button>
        ))}

        <Link
          href="/family"
          className="mt-4 mb-3 flex items-center gap-3 w-full rounded-lg border border-[#c9a66b]/50 px-3 py-3 text-left text-sm text-[#e5c78c] hover:bg-white/10"
        >
          <House size={18} />
          Aile ve Kişisel Finans
        </Link>
        <div className="border-t border-white/10 mt-6 pt-5">
          <p className="text-sm font-semibold">{userName}</p>
          <p className="text-xs text-[#c9a66b] mt-1">{role}</p>

          <button
            onClick={logout}
            className="flex items-center gap-3 mt-5 text-sm text-gray-300 hover:text-white"
          >
            <LogOut size={18} />
            Güvenli Çıkış
          </button>

          {logoutError && (
            <p className="mt-3 text-xs text-red-300">{logoutError}</p>
          )}
        </div>
      </aside>

      <main className="flex-1 p-8">
        <header className="flex flex-wrap justify-between items-center gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold">{active}</h1>
            <p className="text-gray-500 text-sm mt-1">
              Kurumsal Kaynak Planlama Sistemi
            </p>
          </div>

          <div className="flex gap-3">
            <select
              value={companyId}
              onChange={(e) => {
                setDepartments([]);
                setDepartmentLoading(true);
                setDepartmentError("");
                setCompanyId(e.target.value);
                setActive("Yönetim Paneli");
              }}
              className="bg-white border rounded-lg p-3"
            >
              {companies.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <div className="bg-[#141b25] text-white rounded-lg p-3">
              2027
            </div>
          </div>
        </header>

        {active === "Şirket Yönetimi" && companyId ? (
  <CompanyManagement
  key={companyId}
  companyId={companyId}
  role={memberships.find(
    (m) => m.company_id === companyId
  )?.role ?? ""}
  departmentCodes={departments.map(d => d.code)}
/>
) : active === "Site Yönetimi" && companyId ? (
  <SiteOperations key={companyId} companyId={companyId} />
) : active === "Hukuk ve Sözleşmeler" && companyId ? (
  <ContractRegistry key={companyId} companyId={companyId} />
) : active === "Stok Yönetimi" && companyId ? (
  <StockManagement key={companyId} companyId={companyId} />
) : active === "Personel Yönetimi" && companyId ? (
  <PersonnelDirectory key={companyId} companyId={companyId} />
) : active === "Sistem Ayarları" && companyId ? (
  <SystemReadiness key={companyId} companyId={companyId} />
) : active === "ABİDİN" && companyId ? (
  <AbidinOperations key={companyId} companyId={companyId} />
) : active === "Analiz ve Raporlar" && companyId ? (
  <FinanceAnalyticsReadOnly key={companyId} companyId={companyId} />
) : active === "Proje ve İnşaat" && companyId ? (
  <ProjectCostWorkspace key={companyId} companyId={companyId} />
) : active === "Çek ve Senet" && companyId ? (
  <div className="space-y-6">
  <ChequePortfolioReadOnly key={companyId} companyId={companyId} />
  <ReceivedInstrumentCustody key={"received-"+companyId} companyId={companyId} />
  <ChequeReviewWorkspace key={"review-"+companyId} companyId={companyId} />
  </div>
) : active === "Banka ve Kasa" && companyId ? (
  <BankCashReadOnly key={companyId} companyId={companyId} />
) : active === "Fatura ve Tahsilat" && companyId ? (
  <InvoiceCollectionsReadOnly key={companyId} companyId={companyId} />
) : active === "Cari Hesaplar" && companyId ? (
  <CariHesaplarReadOnly key={companyId} companyId={companyId} />
) : active === "Finans ve Muhasebe" && companyId ? (
  <div className="space-y-6">
    <FinanceJournalReadOnly key={companyId} companyId={companyId} />
    <FinanceTrialBalanceReadOnly key={"mizan-" + companyId} companyId={companyId} />
  </div>
) : active === "Araçlar" && companyId ? (
  <CompanyVehicleManagement key={companyId} companyId={companyId}/>
) : active === "Gayrimenkul ve Kira" && companyId ? (
  <RealEstateManagement
    key={companyId}
    companyId={companyId}
  />
) : active === "Yönetim Paneli" ? (
          <>
            <div className="bg-[#141b25] text-white rounded-xl p-8 mb-6">
              <p className="text-[#c9a66b] text-sm">
                BAŞBAR DİJİTAL GENEL MÜDÜRLÜĞÜ
              </p>

              <h2 className="text-3xl font-bold mt-3">
                Hoş Geldiniz, {userName}
              </h2>

              <p className="text-gray-400 mt-3">
                Aktif şirket: {company?.name}
              </p>

              <p className="text-[#c9a66b] text-sm mt-2">
                Yetki: {role}
              </p>
            </div>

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
          © 2027 BAŞBAR · Lüksümüz Ayrıntıda...
        </footer>
      </main>
    </div>
  );
}
