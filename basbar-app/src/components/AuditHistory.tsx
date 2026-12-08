
"use client";

import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";
import {
  History,
  PlusCircle,
  Pencil,
  Trash2,
  ShieldCheck,
  Search,
} from "lucide-react";

type AuditLog = {
  id: string;
  user_id: string | null;
  full_name: string;
  department_id: string | null;
  action: string;
  table_name: string;
  record_id: string | null;
  description: string | null;
  created_at: string;
};

const tableNames: Record<string, string> = {
  companies: "Şirket Künyesi",
  company_memberships: "Şirket Üyeliği",
  departments: "Departman",
  department_memberships: "Departman Üyeliği",
};

const actionNames: Record<string, string> = {
  INSERT: "Oluşturma",
  UPDATE: "Güncelleme",
  DELETE: "Silme",
};

const actionColors: Record<string, string> = {
  INSERT: "text-green-400",
  UPDATE: "text-blue-400",
  DELETE: "text-red-400",
};

export default function AuditHistory({
  companyId,
}: {
  companyId: string;
}) {
  const [supabase] = useState(() => createClient());
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("ALL");

  useEffect(() => {
    let cancelled = false;

    async function loadLogs() {
      setLoading(true);
      setError("");
      setLogs([]);

      const { data, error } = await supabase.rpc(
        "get_company_audit_logs",
        {
          p_company_id: companyId,
        }
      );

      if (cancelled) return;

      if (error) {
        setError("İşlem geçmişi yüklenemedi.");
      } else {
        setLogs(data ?? []);
      }

      setLoading(false);
    }

    loadLogs();

    return () => {
      cancelled = true;
    };
  }, [companyId, supabase]);

  const insertCount = logs.filter(
    (log) => log.action === "INSERT"
  ).length;

  const updateCount = logs.filter(
    (log) => log.action === "UPDATE"
  ).length;

  const deleteCount = logs.filter(
    (log) => log.action === "DELETE"
  ).length;

  const filteredLogs = logs.filter((log) => {
    const searchText = search.trim().toLocaleLowerCase("tr-TR");

    const matchesAction =
      actionFilter === "ALL" ||
      log.action === actionFilter;

    const matchesSearch = [
      log.full_name,
      tableNames[log.table_name] ?? log.table_name,
      actionNames[log.action] ?? log.action,
      log.description ?? "",
      log.record_id ?? "",
    ]
      .join(" ")
      .toLocaleLowerCase("tr-TR")
      .includes(searchText);

    return matchesAction && matchesSearch;
  });

  const stats = [
    {
      label: "Listelenen İşlem",
      value: logs.length,
      icon: History,
      color: "text-[#B99755]",
    },
    {
      label: "Oluşturulan Kayıt",
      value: insertCount,
      icon: PlusCircle,
      color: "text-green-400",
    },
    {
      label: "Güncellenen Kayıt",
      value: updateCount,
      icon: Pencil,
      color: "text-blue-400",
    },
    {
      label: "Silinen Kayıt",
      value: deleteCount,
      icon: Trash2,
      color: "text-red-400",
    },
  ];

  return (
    <div className="rounded-xl border border-slate-700 bg-[#111E31] p-6">

      <div className="flex items-center gap-3 mb-6">

        <History
          size={28}
          className="text-[#B99755]"
        />

        <div>
          <h2 className="text-xl font-semibold text-[#B99755]">
            İşlem Geçmişi
          </h2>

          <p className="text-sm text-slate-400">
            Kurumsal denetim ve kayıt takibi
          </p>
        </div>

      </div>

      {loading ? (
        <p className="text-slate-400">
          İşlem geçmişi yükleniyor...
        </p>
      ) : error ? (
        <p className="text-red-400">{error}</p>
      ) : (
        <>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-8">

            {stats.map(({ label, value, icon: Icon, color }) => (
              <div
                key={label}
                className="rounded-xl border border-slate-700 bg-[#0B1424] p-5"
              >

                <Icon
                  size={24}
                  className={`${color} mb-3`}
                />

                <p className="text-sm text-slate-400">
                  {label}
                </p>

                <p className={`text-3xl font-bold mt-2 ${color}`}>
                  {value}
                </p>

              </div>
            ))}

          </div>

          <div className="flex flex-col md:flex-row gap-3 mb-6">

            <div className="relative flex-1">

              <Search
                size={18}
                className="absolute left-3 top-3 text-slate-400"
              />

              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Kullanıcı veya işlem ara..."
                className="w-full rounded-lg border border-slate-700 bg-[#0B1424] pl-10 pr-4 py-2.5 text-sm text-white outline-none focus:border-[#B99755]"
              />

            </div>

            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#0B1424] px-4 py-2.5 text-sm text-white"
            >
              <option value="ALL">Tüm İşlemler</option>
              <option value="INSERT">Oluşturma</option>
              <option value="UPDATE">Güncelleme</option>
              <option value="DELETE">Silme</option>
            </select>

          </div>

          <div className="flex items-center justify-between mb-4">

            <h3 className="text-sm font-semibold text-[#B99755]">
              SON İŞLEMLER
            </h3>

            <span className="text-xs text-slate-400">
              {filteredLogs.length} kayıt
            </span>

          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-700">

            <table className="w-full text-sm text-left">

              <thead className="bg-[#0B1424] text-slate-400">

                <tr>
                  <th className="p-4">Tarih ve Saat</th>
                  <th className="p-4">Kullanıcı</th>
                  <th className="p-4">Kayıt Türü</th>
                  <th className="p-4">İşlem</th>
                </tr>

              </thead>

              <tbody>

                {filteredLogs.map((log) => (
                  <tr
                    key={log.id}
                    className="border-t border-slate-700 hover:bg-[#0B1424]"
                  >

                    <td className="p-4 text-slate-300 whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString(
                        "tr-TR",
                        {
                          timeZone: "Europe/Istanbul",
                        }
                      )}
                    </td>

                    <td className="p-4 text-white">
                      {log.full_name}
                    </td>

                    <td className="p-4 text-slate-300">
                      {tableNames[log.table_name] ??
                        log.table_name}
                    </td>

                    <td className="p-4">
                      <span
                        className={`font-semibold ${
                          actionColors[log.action] ??
                          "text-slate-300"
                        }`}
                      >
                        {actionNames[log.action] ??
                          log.action}
                      </span>
                    </td>

                  </tr>
                ))}

                {filteredLogs.length === 0 && (
                  <tr>
                    <td
                      colSpan={4}
                      className="p-8 text-center text-slate-400"
                    >
                      İşlem kaydı bulunamadı.
                    </td>
                  </tr>
                )}

              </tbody>

            </table>

          </div>

          <div className="mt-6 flex items-center gap-3 rounded-lg border border-slate-700 bg-[#0B1424] p-4">

            <ShieldCheck
              size={24}
              className="text-[#B99755] shrink-0"
            />

            <div>
              <p className="text-sm font-semibold text-[#B99755]">
                Güvenli Denetim Kaydı
              </p>

              <p className="text-xs text-slate-400 mt-1">
                İşlem geçmişi yalnızca yetkili şirket sahibi
                tarafından görüntülenebilir. Son 500 işlem
                listelenmektedir.
              </p>
            </div>

          </div>

        </>
      )}

    </div>
  );
}
