"use client";

import { useState } from "react";
import {
  LayoutDashboard, Building2, Users, Receipt,
  Landmark, Wallet, House, HardHat, Package,
  UserRound, ChartNoAxesCombined, Bot, Settings
} from "lucide-react";

const menus = [
  { name: "Yönetim Paneli", icon: LayoutDashboard },
  { name: "Şirket Yönetimi", icon: Building2 },
  { name: "Cari Hesaplar", icon: Users },
  { name: "Fatura Yönetimi", icon: Receipt },
  { name: "Banka ve Kasa", icon: Landmark },
  { name: "Çek ve Senet", icon: Wallet },
  { name: "Gayrimenkul ve Kira", icon: House },
  { name: "Proje Yönetimi", icon: HardHat },
  { name: "Stok Yönetimi", icon: Package },
  { name: "Personel Yönetimi", icon: UserRound },
  { name: "Analiz ve Raporlar", icon: ChartNoAxesCombined },
  { name: "ABİDİN", icon: Bot },
  { name: "Sistem Ayarları", icon: Settings }
];

export default function Home() {
  const [company, setCompany] = useState("BAŞBAR");
  const [active, setActive] = useState("Yönetim Paneli");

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

        {menus.map(({ name, icon: Icon }) => (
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
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              className="bg-white border rounded-lg p-3"
            >
              <option>BAŞBAR</option>
              <option>BAŞBAR YILMAZ</option>
            </select>

            <div className="bg-[#141b25] text-white rounded-lg p-3">
              2027
            </div>
          </div>
        </header>

        {active === "Yönetim Paneli" ? (
          <>
            <div className="bg-[#141b25] text-white rounded-xl p-8 mb-6">
              <p className="text-[#c9a66b] text-sm">
                BAŞBAR DİJİTAL GENEL MÜDÜRLÜĞÜ
              </p>
              <h2 className="text-3xl font-bold mt-3">
                Hoş Geldiniz, Yusuf Akyüz
              </h2>
              <p className="text-gray-400 mt-3">
                Aktif şirket: {company}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {[
                "Toplam Varlık",
                "Toplam Alacak",
                "Toplam Borç",
                "Aylık Kira Geliri",
                "Banka Bakiyesi",
                "Kasa Bakiyesi"
              ].map((item) => (
                <div key={item} className="bg-white border border-gray-200 rounded-xl p-6">
                  <p className="text-gray-500 text-sm">{item}</p>
                  <p className="text-3xl font-bold mt-4">—</p>
                  <p className="text-xs text-gray-400 mt-3">
                    Henüz veri bağlanmadı
                  </p>
                </div>
              ))}
            </div>

            <div className="grid md:grid-cols-2 gap-5 mt-6">
              <div className="bg-white rounded-xl border border-gray-200 p-6">
                <h3 className="font-bold mb-4">Entegrasyon Merkezi</h3>
                {["Paraşüt API", "Supabase", "Banka Entegrasyonu", "ABİDİN"].map((item) => (
                  <div key={item} className="flex justify-between border-b py-3 text-sm">
                    <span>{item}</span>
                    <span className="text-gray-500">Bekliyor</span>
                  </div>
                ))}
              </div>

              <div className="bg-white rounded-xl border border-gray-200 p-6">
                <h3 className="font-bold mb-4">Güvenlik Merkezi</h3>
                {["Kullanıcı Yetkilendirme", "Şirket Veri İzolasyonu", "Otomatik Yedekleme", "İşlem Kayıtları"].map((item) => (
                  <div key={item} className="flex justify-between border-b py-3 text-sm">
                    <span>{item}</span>
                    <span className="text-gray-500">Kurulacak</span>
                  </div>
                ))}
              </div>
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
