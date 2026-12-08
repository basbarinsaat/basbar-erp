
"use client";

import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";
import {
  ShieldCheck,
  Shield,
  Users,
  Network,
  LockKeyhole,
} from "lucide-react";

type Permission = {
  membership_id: string;
  user_id: string;
  full_name: string;
  email: string;
  company_role: string;
  company_active: boolean;
  department_id: string | null;
  department_name: string | null;
  department_code: string | null;
  department_role: string | null;
  department_active: boolean | null;
};

const roleNames: Record<string, string> = {
  owner: "Şirket Sahibi",
  admin: "Yönetici",
  manager: "Departman Müdürü",
  staff: "Personel",
  viewer: "Görüntüleyici",
};

export default function PermissionManagement({
  companyId,
}: {
  companyId: string;
}) {
  const [supabase] = useState(() => createClient());
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadPermissions() {
      setLoading(true);
      setError("");
      setPermissions([]);

      const { data, error } = await supabase.rpc(
        "get_company_permissions",
        {
          p_company_id: companyId,
        }
      );

      if (cancelled) return;

      if (error) {
        setError("Yetki bilgileri yüklenemedi.");
      } else {
        setPermissions(data ?? []);
      }

      setLoading(false);
    }

    loadPermissions();

    return () => {
      cancelled = true;
    };
  }, [companyId, supabase]);

  const groupedUsers = Array.from(
    new Set(permissions.map((p) => p.user_id))
  ).map((userId) => {
    const records = permissions.filter(
      (p) => p.user_id === userId
    );

    return {
      user: records[0],
      departments: records.filter(
        (p) => p.department_id !== null
      ),
    };
  });

  const activeOwners = groupedUsers.filter(
    ({ user }) =>
      user.company_role === "owner" &&
      user.company_active
  ).length;

  const activeAdmins = groupedUsers.filter(
    ({ user }) =>
      user.company_role === "admin" &&
      user.company_active
  ).length;

  const activeAssignments = permissions.filter(
    (p) => p.department_id && p.department_active
  ).length;

  return (
    <div className="rounded-xl border border-slate-700 bg-[#111E31] p-6">

      <div className="flex items-center gap-3 mb-6">
        <ShieldCheck
          size={28}
          className="text-[#B99755]"
        />

        <div>
          <h2 className="text-xl font-semibold text-[#B99755]">
            Yetki Yönetimi
          </h2>

          <p className="text-sm text-slate-400">
            Şirket ve departman bazlı erişim kontrolü
          </p>
        </div>
      </div>

      {loading ? (
        <p className="text-slate-400">
          Yetkiler yükleniyor...
        </p>
      ) : error ? (
        <p className="text-red-400">{error}</p>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">

            <div className="rounded-xl border border-slate-700 bg-[#0B1424] p-5">
              <ShieldCheck
                className="text-[#B99755] mb-3"
                size={24}
              />

              <p className="text-sm text-slate-400">
                Aktif Şirket Sahibi
              </p>

              <p className="text-3xl font-bold text-[#B99755] mt-2">
                {activeOwners}
              </p>
            </div>

            <div className="rounded-xl border border-slate-700 bg-[#0B1424] p-5">
              <Users
                className="text-[#B99755] mb-3"
                size={24}
              />

              <p className="text-sm text-slate-400">
                Aktif Yönetici
              </p>

              <p className="text-3xl font-bold text-[#B99755] mt-2">
                {activeAdmins}
              </p>
            </div>

            <div className="rounded-xl border border-slate-700 bg-[#0B1424] p-5">
              <Network
                className="text-green-400 mb-3"
                size={24}
              />

              <p className="text-sm text-slate-400">
                Aktif Departman Ataması
              </p>

              <p className="text-3xl font-bold text-green-400 mt-2">
                {activeAssignments}
              </p>
            </div>

          </div>

          <h3 className="text-sm font-semibold text-[#B99755] mb-4">
            KULLANICI YETKİLERİ
          </h3>

          <div className="space-y-4">

            {groupedUsers.map(({ user, departments }) => {

              const hasGeneralAccess =
                user.company_active &&
                (
                  user.company_role === "owner" ||
                  user.company_role === "admin"
                );

              return (
                <div
                  key={user.membership_id}
                  className="rounded-xl border border-slate-700 bg-[#0B1424] p-5"
                >

                  <div className="flex items-center justify-between gap-4 flex-wrap">

                    <div className="flex items-center gap-3">

                      <Shield
                        size={30}
                        className="text-[#B99755]"
                      />

                      <div>
                        <h4 className="font-semibold text-white">
                          {user.full_name}
                        </h4>

                        <p className="text-xs text-slate-400">
                          {user.email}
                        </p>
                      </div>

                    </div>

                    <div className="text-right">

                      <p className="text-sm font-semibold text-[#B99755]">
                        {roleNames[user.company_role] ??
                          user.company_role}
                      </p>

                      <p
                        className={`text-xs mt-1 ${
                          user.company_active
                            ? "text-green-400"
                            : "text-red-400"
                        }`}
                      >
                        {user.company_active
                          ? "● Aktif Üyelik"
                          : "● Pasif Üyelik"}
                      </p>

                    </div>

                  </div>

                  <div className="mt-5 border-t border-slate-700 pt-4">

                    {!user.company_active ? (
                      <p className="text-sm text-red-400">
                        Şirket erişimi pasif.
                      </p>
                    ) : hasGeneralAccess ? (
                      <div className="flex items-center gap-2 text-green-400 text-sm">
                        <ShieldCheck size={18} />

                        Tüm aktif departmanlara genel erişim
                      </div>
                    ) : departments.length === 0 ? (
                      <p className="text-sm text-slate-400">
                        Departman ataması bulunmuyor.
                      </p>
                    ) : null}

                    {departments.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 mt-4">

                        {departments.map((department) => (
                          <div
                            key={department.department_id}
                            className="rounded-lg border border-slate-700 p-3"
                          >

                            <p className="text-sm text-white">
                              {department.department_name}
                            </p>

                            <p className="text-xs text-[#B99755] mt-1">
                              {roleNames[
                                department.department_role ?? ""
                              ] ?? department.department_role}
                            </p>

                            <p
                              className={`text-xs mt-2 ${
                                department.department_active
                                  ? "text-green-400"
                                  : "text-red-400"
                              }`}
                            >
                              {department.department_active
                                ? "● Aktif"
                                : "● Pasif"}
                            </p>

                          </div>
                        ))}

                      </div>
                    )}

                  </div>

                </div>
              );
            })}

            {groupedUsers.length === 0 && (
              <p className="text-sm text-slate-400">
                Kullanıcı yetkisi bulunamadı.
              </p>
            )}

          </div>

          <div className="mt-6 flex items-center gap-3 rounded-lg border border-slate-700 bg-[#0B1424] p-4">

            <LockKeyhole
              size={20}
              className="text-[#B99755]"
            />

            <p className="text-xs text-slate-400">
              Yetki kayıtları şirket bazlı güvenlik
              kuralları kapsamında görüntülenmektedir.
            </p>

          </div>

        </>
      )}
    </div>
  );
}
