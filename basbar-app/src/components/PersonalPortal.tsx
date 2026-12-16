"use client";
import QuarterReview from "./QuarterReview";
import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "../lib/supabase/client";
type Person = { id: string; display_name: string; relationship: string };
type Card = {
  first: string | null;
  last: string | null;
  phone: string | null;
  born: string | null;
  email: string | null;
  mask: string | null;
  linked: boolean;
  pending: boolean;
};
type Account = { id: string; label: string; kind: string; currency: string };
type Activity = {
  accounts: Account[];
  transactions: {
    occurred_on: string;
    category: string;
    description: string;
    amount: string;
    currency: string;
    label: string;
    kind: string;
  }[];
};
type Invite = { key: string; label: string; accepted: boolean };
const field = "border rounded-md p-2 bg-white min-w-0 text-slate-900";
const button =
  "bg-slate-900 text-white rounded-lg px-4 py-2 disabled:opacity-40";
const roles: Record<string, string> = {
  self: "Kendim",
  parent: "Anne / baba",
  spouse: "Eş",
  child: "Çocuk",
  sibling: "Kardeş",
  other: "Diğer",
};
async function call<T>(op: string, key?: string, payload?: object): Promise<T> {
  const { data, error } = await createClient().rpc("personal_portal", {
    op,
    person_id_input: key ?? null,
    payload: payload ?? {},
  });
  if (error)
    throw Error(
      error.code === "23505"
        ? "Bu bağlantı veya işlem zaten kayıtlı."
        : "İşlem tamamlanamadı. Hesap yetkisini ve bilgileri kontrol edin.",
    );
  return data as T;
}
export function PersonalHome() {
  const [rows, setRows] = useState<Invite[]>([]),
    [status, setStatus] = useState("Erişim kontrol ediliyor…");
  useEffect(() => {
    let alive = true;
    call<Invite[]>("list")
      .then((r) => {
        if (alive) {
          setRows(r);
          setStatus(
            r.length
              ? ""
              : "Bu hesaba bağlı kişisel kart veya geçerli davet yok.",
          );
        }
      })
      .catch(() => {
        if (alive) setStatus("Kişisel erişim doğrulanamadı.");
      });
    return () => {
      alive = false;
    };
  }, []);
  return (
    <main className="mx-auto max-w-5xl w-full p-4 space-y-4">
      <header className="bg-slate-900 text-white rounded-xl p-5 flex items-center justify-between">
        <div>
          <p className="text-amber-200 text-xs tracking-widest">
            BAŞBAR DİJİTAL YAZILIM
          </p>
          <h1 className="text-2xl font-semibold">Aile Alanım</h1>
        </div>
        <button
          onClick={async () => {
            const { error } = await createClient().auth.signOut();
            if (!error) window.location.replace("/login");
            else setStatus("Çıkış yapılamadı.");
          }}
        >
          Çıkış
        </button>
      </header>
      <p role="status">{status}</p>
      {rows.map((r) => (
        <section key={r.key}>
          <h2 className="font-semibold mb-2">{r.label}</h2>
          {r.accepted ? (
            <Profile person={r.key} />
          ) : (
            <button
              className={button}
              onClick={async () => {
                try {
                  await call("accept", r.key);
                  window.location.reload();
                } catch {
                  setStatus(
                    "Davet doğrulanamadı. Hane erişiminiz varsa ayrı bir kişisel hesap kullanın.",
                  );
                }
              }}
            >
              Kişisel daveti kabul et
            </button>
          )}
        </section>
      ))}
    </main>
  );
}
export function MemberCards({ people }: { people: Person[] }) {
  const [id, select] = useState("");
  const p = people.find((v) => v.id === id);
  return (
    <details className="rounded-xl border p-4 bg-white text-sm">
      <summary className="cursor-pointer font-semibold">
        Kişisel üye kartları ve giriş davetleri
      </summary>
      <p className="my-3">
        Önce aile üyesini oluşturun. Kişisel davet yalnızca seçilen kişinin
        kartına erişim verir. Hane erişimi olan hesapları burada kullanmayın.
      </p>
      <select
        className={field}
        aria-label="Üye kartı"
        value={id}
        onChange={(e) => select(e.target.value)}
      >
        <option value="">Üye seçin</option>
        {people.map((v) => (
          <option key={v.id} value={v.id}>
            {v.display_name} · {roles[v.relationship] ?? v.relationship}
          </option>
        ))}
      </select>
      {p && <Profile key={p.id} person={p.id} owner />}
    </details>
  );
}
function Profile({
  person,
  owner = false,
}: {
  person: string;
  owner?: boolean;
}) {
  const [card, setCard] = useState<Card>(),
    [activity, setActivity] = useState<Activity>(),
    [notice, msg] = useState(""),
    [identity, reveal] = useState("");
  const [busy, setBusy] = useState(false),
    [version, refresh] = useState(0),
    [preview, show] = useState(false);
  const [req, setReq] = useState("");
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Istanbul",
  }).format(new Date());
  useEffect(() => {
    let alive = true;
    Promise.all([
      call<Card>("card", person),
      call<Activity>("activity", person),
    ])
      .then(([c, a]) => {
        if (alive) {
          setCard(c);
          setActivity(a);
        }
      })
      .catch(() => {
        if (alive) {
          setCard(undefined);
          setActivity(undefined);
          msg("Bu kart açılamadı.");
        }
      });
    return () => {
      alive = false;
    };
  }, [person, version]);
  useEffect(() => {
    if (!identity) return;
    const timer = setTimeout(() => reveal(""), 15000);
    return () => clearTimeout(timer);
  }, [identity]);
  async function perform(op: string, payload?: object) {
    if (busy) return;
    setBusy(true);
    msg("");
    reveal("");
    try {
      const r = await call<{ value?: string }>(op, person, payload);
      if (op === "reveal") reveal(r.value ?? "");
      else {
        refresh((n) => n + 1);
        show(false);
        msg(
          op === "invite"
            ? "Davet 7 gün süreyle etkin. E-posta otomatik gönderilmedi."
            : op === "revoke"
              ? "Erişim kaldırıldı."
              : "Kaydedildi.",
        );
      }
      return true;
    } catch (e) {
      msg(e instanceof Error ? e.message : "İşlem başarısız.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>, op: string) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (op === "expense") {
      const request = req || crypto.randomUUID();
      setReq(request);
      data.request = request;
      data.amount = String(data.amount).replace(",", ".");
    }
    if (await perform(op, data)) {
      form.reset();
      setReq("");
    }
  }
  return (
    <fieldset
      disabled={busy}
      className="min-w-0 p-4 mt-3 rounded-xl bg-slate-50 space-y-4 text-sm"
    >
      {notice && (
        <p role="status" className="bg-amber-50 border rounded p-2">
          {notice}
        </p>
      )}
      {card && (
        <>
          <form
            key={version}
            onSubmit={(e) => submit(e, "save")}
            className="grid md:grid-cols-3 gap-3"
          >
            {(
              [
                ["first", "Ad", "text"],
                ["last", "Soyad", "text"],
                ["born", "Doğum tarihi", "date"],
                ["phone", "Telefon", "tel"],
                ["email", "E-posta", "email"],
              ] as const
            ).map(([k, label, type]) => (
              <label key={k} className="grid gap-1">
                {label}
                <input
                  readOnly={
                    !owner || (k === "email" && (card.pending || card.linked))
                  }
                  className={field}
                  max={k === "born" ? today : undefined}
                  name={k}
                  type={type}
                  defaultValue={card[k] ?? ""}
                  required={k === "first" || k === "last"}
                />
              </label>
            ))}
            {owner && (
              <label className="grid gap-1">
                Yeni T.C. kimlik numarası
                <input
                  className={field}
                  name="identity"
                  autoComplete="off"
                  type="password"
                  inputMode="numeric"
                  pattern="[1-9][0-9]{10}"
                  maxLength={11}
                  placeholder="Boş bırakırsanız korunur"
                />
              </label>
            )}
            {owner && <button className={button}>Kartı kaydet</button>}
          </form>
          {card.mask && (
            <p>
              T.C. kimlik numarası · {identity || card.mask}{" "}
              <button
                className="underline"
                onClick={() => (identity ? reveal("") : perform("reveal"))}
              >
                {identity ? "Gizle" : "15 saniye göster"}
              </button>
            </p>
          )}
          {owner && card.email && (
            <div className="space-y-2">
              {card.linked || card.pending ? (
                <button
                  className={button}
                  onClick={() => {
                    if (
                      confirm(
                        "Kişisel giriş yetkisi ve açık davet kaldırılsın mı?",
                      )
                    )
                      perform("revoke");
                  }}
                >
                  {card.linked ? "Kişisel erişimi kaldır" : "Daveti iptal et"}
                </button>
              ) : (
                <button className={button} onClick={() => show(true)}>
                  Giriş daveti önizle
                </button>
              )}
              {(preview || card.pending) && (
                <div className="p-4 border rounded-lg">
                  <p>
                    {card.email} · {card.first}, doğrulanmış hesabınla giriş
                    yapıp Aile Alanım davetini kabul edebilirsin.
                  </p>
                  <p className="my-2">{window.location.origin}/login</p>
                  {preview && !card.pending && (
                    <button
                      className={button}
                      onClick={() => perform("invite")}
                    >
                      Davet oluştur · 7 gün
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
      {activity && (
        <>
          <h3 className="font-semibold">Hesaplar ve kartlar</h3>
          {activity.accounts.map((a) => (
            <p key={a.id}>
              {a.label} · {a.currency}
            </p>
          ))}
          {!activity.accounts.length && <p>Bu kişiye bağlı aktif hesap yok.</p>}
          {!owner && (
            <form
              onSubmit={(e) => submit(e, "expense")}
              className="grid gap-2 sm:grid-cols-2"
            >
              <input
                className={field}
                name="day"
                aria-label="Tarih"
                type="date"
                max={today}
                defaultValue={today}
                required
              />
              <select className={field} name="account" required>
                <option value="">Ödeme aracı</option>
                {activity.accounts
                  .filter((a) =>
                    ["bank", "credit_card", "cash"].includes(a.kind),
                  )
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label} · {a.currency}
                    </option>
                  ))}
              </select>
              <input
                className={field}
                name="amount"
                inputMode="decimal"
                placeholder="Tutar"
                required
              />
              <input
                className={field}
                name="category"
                placeholder="Kategori"
                minLength={2}
                maxLength={100}
                required
              />
              <input
                className={field}
                name="description"
                placeholder="Açıklama"
                maxLength={500}
              />
              <button className={button}>Harcama ekle</button>
            </form>
          )}
          <QuarterReview person={person} accounts={activity.accounts} owner={owner}/>
          <h3 className="font-semibold">Son 100 hareket</h3>
          {activity.transactions.map((t, i) => (
            <div key={i} className="flex flex-wrap gap-2 border-b py-1">
              <span>
                {t.occurred_on} · {t.label} · {t.category} · {t.description}
              </span>
              <b className="ml-auto">
                {["income", "transfer_in"].includes(t.kind) ? "+" : "−"}
                {Number(t.amount).toLocaleString("tr-TR", {
                  minimumFractionDigits: 2,
                })}{" "}
                {t.currency}
              </b>
            </div>
          ))}
        </>
      )}
    </fieldset>
  );
}
