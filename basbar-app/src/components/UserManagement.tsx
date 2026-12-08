
"use client";

import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";
import { Users, UserCheck, UserX, ShieldCheck } from "lucide-react";

type CompanyUser = {
  membership_id: string;
  user_id: string;
  full_name: string;
  email: string;
  role: string;
  is_active: boolean;
  created_at: string;
};

const roleNames: Record<string, string> = {
  owner: "Şirket Sahibi",
  admin: "Yönetici",
  manager: "Departman Müdürü",
  staff: "Personel",
  viewer: "Görüntüleyici",
};

export default function UserManagement({
  companyId,
}: {
  companyId: string;
}) {
  const [supabase] = useState(() => createClient());
  const [users, setUsers] = useState<CompanyUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadUsers() {
      setLoading(true);
      setError("");
      setUsers([]);

      const { data, error } = await supabase.rpc(
        "get_company_users",
        {
          p_company_id: companyId,
        }
      );

      if (cancelled) return;

      if (error) {
        setError("Kullanıcı bilgileri yüklenemedi.");
      } else {
        setUsers(data ?? []);
      }

      setLoading(false);
    }

    loadUsers();

    return () => {
      cancelled = true;
    };
  }, [companyId, supabase]);

  const activeUsers = users.filter((u) => u.is_active).length;
  const inactiveUsers = users.length - activeUsers;

  return (
    <div className="rounded-xl border border-slate-700 bg-[#111E31] p-6">

      <div className="flex items-center gap-3 mb-6">
        <Users size={26} className="text-[#B99755]" />

        <div>
          <h2 className="text-xl font-semibold text-[#B99755]">
            Kullanıcı Yönetimi
          </h2>

          <p className="text-sm text-slate-400">
            Kurumsal kullanıcı ve üyelik yönetimi
          </p>
        </div>
      </div>

      {loading ? (
        <p className="text-slate-400">
          Kullanıcılar yükleniyor...
        </p>
      ) : error ? (
        <p className="text-red-400">{error}</p>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">

            <div className="rounded-xl border border-slate-700 bg-[#0B1424] p-5">
              <Users className="text-[#B99755] mb-3" size={24} />

              <p className="text-sm text-slate-400">
                Toplam Kullanıcı
              </p>

              <p className="text-3xl font-bold text-[#B99755] mt-2">
                {users.length}
              </p>
            </div>

            <div className="rounded-xl border border-slate-700 bg-[#0B1424] p-5">
              <UserCheck className="text-green-400 mb-3" size={24} />

              <p className="text-sm text-slate-400">
                Aktif Üyelik
              </p>

              <p className="text-3xl font-bold text-green-400 mt-2">
                {activeUsers}
              </p>
            </div>

            <div className="rounded-xl border border-slate-700 bg-[#0B1424] p-5">
              <UserX className="text-red-400 mb-3" size={24} />

              <p className="text-sm text-slate-400">
                Pasif Üyelik
              </p>

              <p className="text-3xl font-bold text-red-400 mt-2">
                {inactiveUsers}
              </p>
            </div>

          </div>

          <h3 className="text-sm font-semibold text-[#B99755] mb-4">
            ŞİRKET KULLANICILARI
          </h3>

          <div className="overflow-x-auto rounded-xl border border-slate-700">

            <table className="w-full text-sm text-left">

              <thead className="bg-[#0B1424] text-slate-400">
                <tr>
                  <th className="p-4">Kullanıcı</th>
                  <th className="p-4">Yetki</th>
                  <th className="p-4">Durum</th>
                  <th className="p-4">Üyelik Tarihi</th>
                </tr>
              </thead>

              <tbody>
                {users.map((user) => (
                  <tr
                    key={user.membership_id}
                    className="border-t border-slate-700"
                  >
                    <td className="p-4">
                      <div className="flex items-center gap-3">

                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#B99755] font-bold text-[#111E31]">
                          {(user.full_name || user.email || "?")
                            .split(" ")
                            .slice(0, 2)
                            .map((part) => part.charAt(0))
                            .join("")
                            .toLocaleUpperCase("tr-TR")}
                        </div>

                        <div>
                          <p className="font-semibold text-white">
                            {user.full_name}
                          </p>

                          <p className="text-xs text-slate-400">
                            {user.email}
                          </p>
                        </div>

                      </div>
                    </td>

                    <td className="p-4">
                      <div className="flex items-center gap-2 text-[#B99755]">
                        <ShieldCheck size={17} />

                        {roleNames[user.role] ?? user.role}
                      </div>
                    </td>

                    <td className="p-4">
                      <span
                        className={
                          user.is_active
                            ? "text-green-400"
                            : "text-red-400"
                        }
                      >
                        {user.is_active ? "● Aktif" : "● Pasif"}
                      </span>
                    </td>

                    <td className="p-4 text-slate-400">
                      {new Date(user.created_at).toLocaleDateString("tr-TR")}
                    </td>

                  </tr>
                ))}
              </tbody>

            </table>

            {users.length === 0 && (
              <p className="p-6 text-center text-slate-400">
                Bu şirkete bağlı kullanıcı bulunamadı.
              </p>
            )}

          </div>
        </>
      )}
    </div>
  );
}
