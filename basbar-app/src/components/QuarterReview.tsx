"use client";
import { useState, useEffect } from "react";
import { createClient } from "../lib/supabase/client";
import { parseFamilyStatementCsv } from "../lib/family-statement";
import type { FamilyCurrency } from "../lib/family-finance";
type Account = { id: string; label: string; kind: string; currency: string };
type Status = {
  month: string;
  requested: string;
  received: string | null;
  done: string | null;
};
type Line = {
  ref: string;
  day: string;
  amount: string;
  description: string;
  category: string;
  posted: string | null;
  matches: { id: string; label: string }[];
};
const css = "border p-2 rounded-lg bg-white";
const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(
    new Date(),
  );
export default function QuarterReview({
  accounts,
  person,
  owner,
}: {
  accounts: Account[];
  person: string;
  owner: boolean;
}) {
  const [year, setYear] = useState(today().slice(0, 4)),
    [q, setQ] = useState(Math.floor((Number(today().slice(5, 7)) - 1) / 3));
  const months = [1, 2, 3].map(
    (n) => year + "-" + String(q * 3 + n).padStart(2, "0") + "-01",
  );
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Üç aylık ekstre takibi</h3>
      <select
        className={css}
        value={year}
        onChange={(e) => setYear(e.target.value)}
      >
        {Array.from({ length: 10 }, (_, i) => (
          <option key={i}>{Number(today().slice(0, 4)) - i}</option>
        ))}
      </select>
      <select
        className={css}
        value={q}
        onChange={(e) => setQ(Number(e.target.value))}
      >
        {[
          "Ocak – Mart",
          "Nisan – Haziran",
          "Temmuz – Eylül",
          "Ekim – Aralık",
        ].map((name, i) => (
          <option key={i} value={i}>
            {name}
          </option>
        ))}
      </select>
      {accounts
        .filter((a) => a.kind === "bank" || a.kind === "credit_card")
        .map((a) => (
          <Review
            key={months[0] + a.id}
            person={person}
            account={a}
            months={months}
            owner={owner}
          />
        ))}
    </section>
  );
}
function Review({
  account,
  person,
  months,
  owner,
}: {
  account: Account;
  person: string;
  months: string[];
  owner: boolean;
}) {
  const [db] = useState(createClient);
  const [dates, set] = useState<Status[]>(),
    [msg, message] = useState(""),
    [busy, wait] = useState(false),
    [selected, select] = useState(""),
    [rows, show] = useState<Line[]>([]);
  const [version, reload] = useState(0);
  const first = months[0];
  useEffect(() => {
    let alive = true;
    db.rpc("personal_statements", {
      person_key: person,
      account_key: account.id,
      first_day_input: first,
      op: "quarter",
    }).then((r) => {
      if (alive) {
        if (r.error) message("Ekstre takvimi yüklenemedi.");
        else set(r.data);
      }
    });
    return () => {
      alive = false;
    };
  }, [db, person, account.id, first, version]);
  async function act(day: string, op: string, payload?: unknown) {
    if (busy) return;
    if (
      op === "request" &&
      !confirm(
        account.label +
          " · " +
          day.slice(0, 7) +
          " ekstrenizi Aile Alanım üzerinden yükleyin.\nBu talep sadece uygulama içinde gösterilecek. Onaylıyor musunuz?",
      )
    )
      return;
    if (
      ["post", "match", "card_payment"].includes(op) &&
      !confirm(
        op === "match"
          ? "Hareket tekrar eklenmeden bağlansın mı?"
          : "Bu satır aile defterine işlensin mi?",
      )
    )
      return;
    wait(true);
    message("");
    try {
      const call = (v: string, p?: unknown) =>
        db.rpc("personal_statements", {
          person_key: person,
          account_key: account.id,
          first_day_input: day,
          op: v,
          payload: p ?? {},
        });
      if (op !== "lines") {
        const r = await call(op, payload);
        if (r.error)
          throw Error(
            "İşlem tamamlanamadı. Dönemi, mükerrer hareketi ve yetkiyi kontrol edin.",
          );
        reload((n) => n + 1);
      }
      if (op === "request" || op === "complete") {
        select("");
        show([]);
        return;
      }
      const lines = await call("lines");
      if (lines.error) throw Error("Satırlar okunamadı.");
      select(day);
      show(lines.data);
    } catch (e) {
      message(e instanceof Error ? e.message : "İşlem tamamlanamadı.");
    } finally {
      wait(false);
    }
  }
  async function upload(file: File, day: string) {
    try {
      if (file.size > 1000000) throw Error("En fazla 1 MB.");
      const data = parseFamilyStatementCsv(
        await file.text(),
        account.currency as FamilyCurrency,
        today(),
      );
      if (data.some((l) => !l.date.startsWith(day.slice(0, 7))))
        throw Error("Yalnız bu ayın hareketlerini seçin.");
      if (
        !confirm(
          account.label +
            " · " +
            data.length +
            " satır incelemeye gönderilsin mi?",
        )
      )
        return;
      await act(
        day,
        "upload",
        data.map((l) => {
          const n = l.amountCents < 0 ? -l.amountCents : l.amountCents;
          return {
            id: l.id,
            day: l.date,
            amount:
              (l.amountCents < 0 ? "-" : "") +
              n / BigInt(100) +
              "." +
              (n % BigInt(100)).toString().padStart(2, "0"),
            description: l.description,
            category: l.category,
            currency: l.currency,
          };
        }),
      );
    } catch (e) {
      message(e instanceof Error ? e.message : "Belge okunamadı.");
    }
  }
  return (
    <fieldset disabled={busy} className="rounded-xl p-3 bg-white space-y-2">
      <strong>
        {account.label} · {account.currency}
      </strong>
      {msg && <p role="status">{msg}</p>}
      {dates &&
        months.map((day) => {
          const m = dates.find((r) => r.month === day);
          return (
            <div
              key={day}
              className="flex flex-wrap items-center gap-2 border-b py-2"
            >
              {day.slice(0, 7)} ·{" "}
              {m?.done
                ? "Tamamlandı"
                : m?.received
                  ? "İncelemede"
                  : m
                    ? "Ekstre bekleniyor"
                    : "Talep yok"}
              {!m && owner && (
                <button className={css} onClick={() => act(day, "request")}>
                  Ekstre talep et
                </button>
              )}
              {m && !m.received && day.slice(0, 7) < today().slice(0, 7) && (
                <label>
                  CSV yükle
                  <input
                    type="file"
                    accept=".csv"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) upload(f, day);
                    }}
                  />
                </label>
              )}
              {m?.received && (
                <button className={css} onClick={() => act(day, "lines")}>
                  Hareketleri incele
                </button>
              )}
            </div>
          );
        })}
      <p className="text-xs">
        Kapanmış aylar için CSV ·
        tarih;islem_no;aciklama;tutar;para_birimi;kategori. Kart harcaması
        pozitif, banka çıkışı negatif. Tam kart numarası veya güvenlik bilgisi
        eklemeyin.
      </p>
      {selected && (
        <div className="max-h-72 overflow-auto">
          {rows.map((l) => (
            <div key={l.ref} className="border-b p-2 space-x-2">
              {l.day} · {l.description} · {l.category} · {l.amount}{" "}
              {account.currency}
              {l.posted
                ? " · İşlendi"
                : owner && (
                    <>
                      {l.matches.map((v) => (
                        <button
                          key={v.id}
                          className={css}
                          onClick={() =>
                            act(selected, "match", { ref: l.ref, target: v.id })
                          }
                        >
                          Eşleştir · {v.label}
                        </button>
                      ))}
                      {!l.matches.length && (
                        <button
                          className={css}
                          onClick={() => act(selected, "post", { ref: l.ref })}
                        >
                          Yeni hareket
                        </button>
                      )}
                      {account.kind === "bank" && Number(l.amount) < 0 && (
                        <button
                          className={css}
                          onClick={() =>
                            act(selected, "card_payment", { ref: l.ref })
                          }
                        >
                          Kart borcu ödemesi
                        </button>
                      )}
                    </>
                  )}
            </div>
          ))}
          {owner &&
            rows.length > 0 &&
            rows.every((l) => l.posted) &&
            !dates?.find((m) => m.month === selected)?.done && (
              <button className={css} onClick={() => act(selected, "complete")}>
                Ayı tamamla
              </button>
            )}
        </div>
      )}
    </fieldset>
  );
}
