import { Suspense } from "react";
import FamilyFinanceDashboard from "../../components/FamilyFinanceDashboard";

export default function FamilyPage() {
  return <Suspense fallback={<p className="p-8 text-sm">Aile finansı yükleniyor…</p>}>
    <FamilyFinanceDashboard />
  </Suspense>;
}
