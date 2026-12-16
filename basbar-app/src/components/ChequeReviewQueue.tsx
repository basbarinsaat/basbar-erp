"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
import { readPostgrestMoney } from "../lib/postgrest-money";
import { formatCents, parseTryCents } from "../lib/tcmb-fx";

type Currency = "TRY" | "USD" | "EUR";
type Cheque = {
  id: string;
  reference: string;
  kind: "bank" | "cash" | "cheque";
  issue_date: string;
  cleared_date: string | null;
  currency: string;
  amount: string;
};
type BankRow = {
  id: string;
  bank_account_code: string;
  bank_transaction_id: string;
  transaction_date: string;
  currency: string;
  signed_amount: string;
  description: string;
};
type Review = {
  id: string;
  cheque_payment_id: string;
  bank_statement_row_id: string;
  bank_account_code: string;
  status: "pending" | "reviewed_unverified" | "rejected";
  proposal_note: string;
  review_note: string | null;
  proposed_at: string;
};
const field = "rounded-lg border border-slate-300 px-3 py-2 text-sm";
const button = "rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50";
const status: Record<Review["status"], string> = {
  pending: "İkinci kişinin incelemesi bekleniyor",
  reviewed_unverified: "İki kişi inceledi · bankadan henüz doğrulanmadı",
  rejected: "Eşleşme reddedildi",
};

export default function ChequeReviewQueue({
  companyId,
  projectId,
  currency,
  payments,
}: {
  companyId: string;
  projectId: string;
  currency: Currency;
  payments: Cheque[];
}) {
  const [db] = useState(() => createClient());
  const [bankRows, setBankRows] = useState<BankRow[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [writeAccess, setWriteAccess] = useState(false);
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [chequeId, setChequeId] = useState("");
  const [bankId, setBankId] = useState("");
  const [proposalNote, setProposalNote] = useState("");
  const [reviewId, setReviewId] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const [rows, existing, bankAccess, projectAccess] = await Promise.all([
          db.from("finance_bank_statement_rows")
            .select("id,bank_account_code,bank_transaction_id,transaction_date,currency,signed_amount::text,description")
            .eq("company_id",companyId).eq("currency",currency)
            .lt("signed_amount",0)
            .order("transaction_date",{ascending:false}).limit(200),
          db.from("project_cheque_match_reviews")
            .select("id,cheque_payment_id,bank_statement_row_id,bank_account_code,status,proposal_note,review_note,proposed_at")
            .eq("company_id",companyId).eq("project_id",projectId)
            .order("proposed_at",{ascending:false}).limit(200),
          db.rpc("can_access_bank_statement",{p_company_id:companyId,p_write:true}),
          db.rpc("can_access_project_cost",{p_company_id:companyId,p_write:true}),
        ]);
        if (!live) return;
        if (rows.error || existing.error) {
          setAvailable(false);
          setBankRows([]);
          setReviews([]);
          return;
        }
        const exactBankRows = ((rows.data ?? []) as BankRow[]).map((row) => ({
          ...row, signed_amount: readPostgrestMoney(row.signed_amount),
        }));
        setBankRows(exactBankRows);
        setReviews((existing.data ?? []) as Review[]);
        setWriteAccess(
          !bankAccess.error && bankAccess.data === true &&
          !projectAccess.error && projectAccess.data === true,
        );
        setAvailable(true);
      } catch {
        if (live) {
          setAvailable(false);
          setError("Mutabakat inceleme kayıtlarına ulaşılamadı.");
        }
      } finally {
        if (live) setLoading(false);
      }
    }
    void load();
    return () => { live=false; };
  },[db,companyId,projectId,currency,revision]);

  const openCheques = payments.filter((pay) =>
    pay.kind==="cheque" && !pay.cleared_date && pay.currency===currency);
  const selectedCheque = openCheques.find((pay) => pay.id===chequeId);
  const matches = !selectedCheque ? [] : bankRows.filter((row) => {
    const chequeAmount = parseTryCents(selectedCheque.amount);
    const bankAmount = parseTryCents(row.signed_amount);
    return chequeAmount !== null && bankAmount === -chequeAmount &&
      row.transaction_date>=selectedCheque.issue_date &&
      !reviews.some((review) => review.bank_statement_row_id===row.id &&
        review.status!=="rejected" && review.cheque_payment_id!==chequeId);
  });

  async function propose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!writeAccess || !selectedCheque || !bankId || busy ||
      !matches.some((row) => row.id===bankId) ||
      proposalNote.trim().length<10) return;
    setBusy(true);setError("");setMessage("");
    try {
      const result=await db.rpc("propose_project_cheque_bank_match",{
        p_company_id:companyId,
        p_project_id:projectId,
        p_cheque_payment_id:chequeId,
        p_bank_statement_row_id:bankId,
        p_note:proposalNote.trim(),
      });
      if(result.error) {
        setError(result.error.code==="23505"
          ? "Bu çek veya banka hareketi başka bir açık öneride kullanılmış."
          : result.error.code==="42501"
            ? "Bu şirkette banka ve proje mutabakatı açma yetkiniz yok."
            : "Mutabakat önerisi kaydedilemedi; banka ve çek tutarlarını kontrol edin.");
      } else {
        setRevision((n)=>n+1);
        setProposalNote("");setBankId("");setChequeId("");
        setMessage("Öneri kaydedildi. İkinci bir yetkili inceleyecek; çek hâlâ ödenmemiştir.");
      }
    } catch {
      setError("Mutabakat önerisi kaydedilemedi.");
    } finally {setBusy(false);}
  }

  async function review(decision:"reviewed_unverified"|"rejected") {
    if (!writeAccess || !reviewId || busy || reviewNote.trim().length<10) return;
    setBusy(true);setError("");setMessage("");
    try {
      const result=await db.rpc("review_project_cheque_bank_match",{
        p_company_id:companyId,
        p_match_id:reviewId,
        p_decision:decision,
        p_note:reviewNote.trim(),
      });
      if(result.error) {
        setError(result.error.code==="42501"
          ? "Öneriyi oluşturan kişi ikinci incelemeyi yapamaz veya yetkiniz yok."
          : "Öneri incelenemedi. Durum değişmiş veya önceden karara bağlanmış olabilir.");
      } else {
        setRevision((n)=>n+1);
        setReviewId("");setReviewNote("");
        setMessage(decision==="rejected"
          ? "Eşleşme reddedildi. Banka/çek kayıtları değiştirilmedi."
          : "İkinci inceleme tamamlandı, ancak BANKA TEYİDİ YOK. Çek kapanmadı.");
      }
    } catch {setError("Mutabakat incelemesi kaydedilemedi.");}
    finally {setBusy(false);}
  }

  if(loading) return <p className="text-sm text-slate-600">Banka/çek mutabakat yetkileri kontrol ediliyor…</p>;

  if(!available) return (
    <section className="rounded-lg border p-4 text-sm text-slate-600">
      <h3 className="font-semibold">Çek ve banka mutabakat inceleme kuyruğu</h3>
      Kalıcı inceleme modülü bu ortamda henüz etkin değil veya banka kayıtlarına
      erişim yetkiniz yok. Güvenlik için çeklerin kapatılması ve inceleme yazılması
      devre dışı tutuluyor.
    </section>
  );

  return (
    <section className="space-y-4 rounded-xl border bg-white p-5 text-slate-900">
      <div>
        <h3 className="text-lg font-semibold">Çek ve banka mutabakat inceleme kuyruğu</h3>
        <p className="text-sm text-slate-600">
          Şirketin banka arşivindeki para çıkışlarını proje çekleriyle
          karşılaştırır. <strong>Banka arşivi doğrulanmamış kaynaktır.</strong>
          Öneri ve ikinci kişi incelemesi <strong>çeki kapatmaz, finansal fiş
          veya ikinci proje gideri oluşturmaz.</strong>
        </p>
      </div>
      {writeAccess && (
        <form onSubmit={(e)=>{void propose(e);}} className="grid gap-3 rounded-lg border p-4">
          <h4 className="font-semibold">1. Banka hareketiyle çek eşleştirme öner</h4>
          <label className="grid gap-1 text-sm">Ödenmemiş çek
            <select className={field} value={chequeId}
              onChange={(e)=>{setChequeId(e.target.value);setBankId("");}}>
              <option value="">Çek seçin</option>
              {openCheques.map((pay)=>(
                <option key={pay.id} value={pay.id}>
                  {pay.reference} · {formatCents(parseTryCents(pay.amount) ?? BigInt(0),currency)}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">Arşivdeki banka çıkışı
            <select className={field} value={bankId}
              onChange={(e)=>setBankId(e.target.value)} disabled={!chequeId}>
              <option value="">Hareket seçin</option>
              {matches.map((row)=>(
                <option key={row.id} value={row.id}>
                  {row.transaction_date} · {row.bank_account_code} · {row.bank_transaction_id}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">İnceleme gerekçesi
            <textarea className={field} value={proposalNote}
              onChange={(e)=>setProposalNote(e.target.value)}
              maxLength={500} rows={2}
              placeholder="Çek ve ekstredeki ilişkiyi açıklayın (en az 10 karakter)."/>
          </label>
          <button type="submit" className={button}
            disabled={!bankId || !chequeId || proposalNote.trim().length<10 || busy}>
            İncelemeye gönder · Çek kapanmaz
          </button>
          {!openCheques.length && <p className="text-sm text-slate-600">
            Bu para biriminde ödenmemiş çek bulunmuyor.
          </p>}
          {chequeId && !matches.length && <p className="text-sm text-slate-600">
            Tutar ve tarih koşullarını karşılayan, başka çeke ayrılmamış banka çıkışı yok.
          </p>}
        </form>
      )}
      {!writeAccess && <p className="text-sm">
        Bu kayıtları görüntüleyebilirsiniz; mutabakat yazma yetkiniz bulunmuyor.
      </p>}
      <div className="space-y-3">
        <h4 className="font-semibold">Kayıtlı eşleştirme incelemeleri</h4>
        {!reviews.length && <p className="text-sm text-slate-600">
          Henüz inceleme önerisi bulunmuyor.
        </p>}
        {reviews.map((review)=>(
          <div key={review.id} className="rounded-lg border p-3 text-sm">
            <p className="font-semibold">
              {payments.find((p)=>p.id===review.cheque_payment_id)?.reference ?? "Çek kaydı"} ·
              {" "}{review.bank_account_code} /
              {" "}{bankRows.find((r)=>r.id===review.bank_statement_row_id)?.bank_transaction_id ?? "Banka hareketi"}
            </p>
            <p className="text-slate-600">{status[review.status]}</p>
            <p>{review.proposal_note}</p>
            {review.review_note && <p className="text-slate-600">
              İkinci inceleme: {review.review_note}
            </p>}
            {writeAccess && review.status==="pending" && (
              <button className="mt-2 rounded border px-3 py-1" type="button"
                onClick={()=>{setReviewId(review.id);setReviewNote("");}}>
                İkinci incelemeyi aç
              </button>
            )}
          </div>
        ))}
      </div>
      {writeAccess && reviewId && (
        <div className="space-y-3 rounded-lg border p-4">
          <h4 className="font-semibold">2. Bağımsız ikinci inceleme</h4>
          <p className="text-sm text-slate-600">
            Öneriyi oluşturan kullanıcı bu kararı veremez. “İncelendi” kararı
            banka tarafından doğrulandı anlamına gelmez ve çeki kapatmaz.
          </p>
          <textarea className={field+" w-full"} rows={2}
            maxLength={500} value={reviewNote}
            onChange={(e)=>setReviewNote(e.target.value)}
            placeholder="İkinci inceleme sonucu ve gerekçesi (en az 10 karakter)."/>
          <div className="flex flex-wrap gap-2">
            <button className={button} type="button"
              disabled={reviewNote.trim().length<10 || busy}
              onClick={()=>{void review("reviewed_unverified");}}>
              İncelendi · Banka teyidi yok
            </button>
            <button className="rounded-lg border px-4 py-2 text-sm" type="button"
              disabled={reviewNote.trim().length<10 || busy}
              onClick={()=>{void review("rejected");}}>
              Eşleşmeyi reddet
            </button>
            <button className="rounded-lg border px-4 py-2 text-sm" type="button"
              onClick={()=>setReviewId("")}>Vazgeç</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="text-sm text-slate-700">{message}</p>}
      <p className="text-xs text-slate-600">
        Son 200 banka hareketi ve 200 inceleme kaydı görüntülenir.
        Büyük dönemlerde bu sınır tam mutabakat yerine geçmez. Banka hesabının
        gerçek sahipliği, dosya kaynağı ve çekin bankada ödendiği henüz
        bağımsız doğrulanmadığından hiçbir çek kapatılmaz.
      </p>
    </section>
  );
}
