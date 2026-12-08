
"use client";

import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";
import {
  Building2,
  Bot,
  Calculator,
  Users,
  Receipt,
  Landmark,
  Wallet,
  House,
  HardHat,
  UserRound,
  Scale,
  ChartNoAxesCombined,
  Settings,
  Network,
} from "lucide-react";

type Department = {
  id: string;
  name: string;
  code: string;
  is_active: boolean;
};

const departmentIcons = {
  GM: Bot,
  FIN: Calculator,
  CARI: Users,
  FAT: Receipt,
  BNK: Landmark,
  CEK: Wallet,
  GYM: House,
  PRJ: HardHat,
  STE: Building2,
  IK: UserRound,
  HUK: Scale,
  RPR: ChartNoAxesCombined,
  BT: Settings,
};

export default function OrganizationStructure({
  companyId,
}: {
  companyId: string;
}) {
  const [supabase] = useState(() => createClient());
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadDepartments() {
      setLoading(true);
      setError("");
      setDepartments([]);

      const { data, error } = await supabase
        .from("departments")
        .select("id, name, code, is_active")
        .eq("company_id", companyId)
        .order("name");

      if (cancelled) return;

      if (error) {
        setError("Departman bilgileri yüklenemedi.");
      } else {
        setDepartments(data ?? []);
      }

      setLoading(false);
    }

    loadDepartments();

    return () => {
      cancelled = true;
    };
  }, [companyId, supabase]);

  const generalManagement = departments.find(
    (department) => department.code === "GM"
  );

  const operationalDepartments = departments.filter(
    (department) => department.code !== "GM"
  );

  return (
    <div className="rounded-xl border border-slate-700 bg-[#111E31] p-6">

      <div className="flex items-center gap-3 mb-6">
        <Network className="text-[#B99755]" size={24} />
        <div>
          <h2 className="text-xl font-semibold text-[#B99755]">
            Organizasyon Yapısı
          </h2>
          <p className="text-sm text-slate-400">
            Kurumsal yönetim ve departman yapılanması
          </p>
        </div>
      </div>

      {loading ? (
        <p className="text-slate-400">
          Organizasyon yapısı yükleniyor...
        </p>
      ) : error ? (
        <p className="text-red-400">{error}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 mb-8">
            <div className="rounded-lg bg-[#0B1424] border border-slate-700 p-5">
              <p className="text-sm text-slate-400">
                Erişilebilir Departman
              </p>
              <p className="text-3xl font-bold text-[#B99755] mt-2">
                {departments.length}
              </p>
            </div>

            <div className="rounded-lg bg-[#0B1424] border border-slate-700 p-5">
              <p className="text-sm text-slate-400">
                Aktif Departman
              </p>
              <p className="text-3xl font-bold text-green-400 mt-2">
                {departments.filter((d) => d.is_active).length}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-center mb-8">
            <div className="w-full max-w-sm rounded-xl border border-[#B99755] bg-[#0B1424] p-6 text-center">
              <Building2 className="mx-auto mb-3 text-[#B99755]" size={32} />
              <h3 className="text-lg font-bold text-[#B99755]">
                YUSUF AKYÜZ
              </h3>
              <p className="text-sm text-slate-400 mt-1">
                Nihai Karar Makamı
              </p>
            </div>

            {generalManagement && (
              <>
                <div className="h-8 w-px bg-[#B99755]" />

                <div className="w-full max-w-sm rounded-xl border border-[#B99755] bg-[#0B1424] p-6 text-center">
                  <Bot className="mx-auto mb-3 text-[#B99755]" size={36} />
                  <h3 className="text-xl font-bold text-[#B99755]">
                    ABİDİN
                  </h3>
                  <p className="text-sm text-slate-400 mt-1">
                    Dijital Genel Müdürlük
                  </p>
                </div>

                <div className="h-8 w-px bg-[#B99755]" />
              </>
            )}
          </div>

          <h3 className="text-sm font-semibold text-[#B99755] mb-4">
            KURUMSAL DEPARTMANLAR
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {operationalDepartments.map((department) => {
              const Icon =
                departmentIcons[
                  department.code as keyof typeof departmentIcons
                ] ?? Building2;

              return (
                <div
                  key={department.id}
                  className="rounded-xl border border-slate-700 bg-[#0B1424] p-5"
                >
                  <div className="flex items-center justify-between mb-4">
                    <Icon size={28} className="text-[#B99755]" />

                    <span className="text-xs text-slate-400">
                      {department.code}
                    </span>
                  </div>

                  <h4 className="font-semibold text-white">
                    {department.name}
                  </h4>

                  <p className="mt-2 text-xs text-slate-400">
                    Bağlı Birim: Genel Müdürlük
                  </p>

                  <div className="mt-4 border-t border-slate-700 pt-3">
                    <span
                      className={`text-xs ${
                        department.is_active
                          ? "text-green-400"
                          : "text-red-400"
                      }`}
                    >
                      {department.is_active ? "● Aktif" : "● Pasif"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
