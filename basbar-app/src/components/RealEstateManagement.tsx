
"use client";

import { useState } from "react";
import {
  Building2,
  Users,
  FileText,
  Receipt,
  Wallet,
  TrendingUp,
  ChartNoAxesCombined,
} from "lucide-react";

import PropertyManagement from "./PropertyManagement";
import PropertyOccupancyFamily from "./PropertyOccupancyFamily";
import CompanyPropertyDask from "./CompanyPropertyDask";
import ERPHouseholdProperties from "./ERPHouseholdProperties";
import TenantManagement from "./TenantManagement";
import LeaseManagement from "./LeaseManagement";
import RentAccrualManagement from "./RentAccrualManagement";
import RentCollectionManagement from "./RentCollectionManagement";
import RentIncreaseManagement from "./RentIncreaseManagement";

const tabs = [
  { name: "Taşınmaz Envanteri", icon: Building2 },
  { name: "Kiracılar", icon: Users },
  { name: "Kira Sözleşmeleri", icon: FileText },
  { name: "Kira Tahakkukları", icon: Receipt },
  { name: "Kira Tahsilatları", icon: Wallet },
  { name: "Kira Artışları", icon: TrendingUp },
  { name: "Kira Raporları", icon: ChartNoAxesCombined },
];

export default function RealEstateManagement({
  companyId,showFamily=false,
}: {
  companyId: string;showFamily?:boolean;
}) {
  const [activeTab, setActiveTab] = useState(
    "Taşınmaz Envanteri"
  );

  return (
    <div className="space-y-6">
      <div className="bg-[#111E31] rounded-xl p-5">
        <div className="flex flex-wrap gap-2">
          {tabs.map(({ name, icon: Icon }) => (
            <button
              key={name}
              onClick={() => setActiveTab(name)}
              className={`flex items-center gap-2 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${
                activeTab === name
                  ? "bg-[#B99755] text-[#0B1424]"
                  : "bg-[#0B1424] text-gray-300 hover:text-white"
              }`}
            >
              <Icon size={18} />
              {name}
            </button>
          ))}
        </div>
      </div>

      {activeTab === "Taşınmaz Envanteri" ? (
        <><PropertyManagement
          key={companyId}
          companyId={companyId}
        /><PropertyOccupancyFamily showFamily={showFamily} key={"usage-"+companyId} companyId={companyId}/><CompanyPropertyDask key={"dask-"+companyId} companyId={companyId}/>{showFamily&&<ERPHouseholdProperties/>}</>
      ) : activeTab === "Kiracılar" ? (
        <TenantManagement
          key={companyId}
          companyId={companyId}
        />
      ) : activeTab === "Kira Sözleşmeleri" ? (
        <LeaseManagement
          key={companyId}
          companyId={companyId}
        />
      ) : activeTab === "Kira Tahakkukları" ? (
        <RentAccrualManagement
          key={companyId}
          companyId={companyId}
        />
      ) : activeTab === "Kira Tahsilatları" ? (
        <RentCollectionManagement
          key={companyId}
          companyId={companyId}
        />
      ) : activeTab === "Kira Artışları" ? (
        <RentIncreaseManagement
          key={companyId}
          companyId={companyId}
        />
      ) : (
        <div className="bg-[#111E31] rounded-xl p-10 text-center">
          <h2 className="text-xl font-bold text-[#B99755]">
            {activeTab}
          </h2>
          <p className="text-gray-400 mt-3">
            Bu modül henüz geliştirme aşamasındadır.
          </p>
        </div>
      )}
    </div>
  );
}
