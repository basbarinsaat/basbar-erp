import { useEffect, useRef, useState, type ReactNode } from "react";
export type Row = {
  id: string;
  cells: (string | number)[];
  tone?: string;
  excluded?: boolean;
  day?: string;
  project?: string;
  group?: string;
};
export const money = (v: number) =>
  (v / 100).toLocaleString("tr-TR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export const dateTR = (d?: string) => d?.split("-").reverse().join(".") || "";
export const lower = (s: string) => s.toLocaleLowerCase("tr-TR");
export function download(name: string, blob: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function excel(
  rows: Row[],
  cols: string[],
  title: string,
  footer: string,
) {
  const xml = (s: string) =>
    s
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  const sheet = [[title], cols, ...rows.map((r) => r.cells), [footer]]
    .map(
      (line) =>
        "<Row>" +
        line
          .map((v) =>
            typeof v === "number"
              ? '<Cell><Data ss:Type="Number">' + v / 100 + "</Data></Cell>"
              : '<Cell><Data ss:Type="String">' +
                xml(v ?? "") +
                "</Data></Cell>",
          )
          .join("") +
        "</Row>",
    )
    .join("");
  download(
    "Basbar.xml",
    new Blob(
      [
        '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="BAŞBAR"><Table>' +
          sheet +
          "</Table></Worksheet></Workbook>",
      ],
      { type: "application/vnd.ms-excel" },
    ),
  );
}
export default function Grid({
  cols,
  rows,
  select,
  id,
  open,
  actions,
  title,
  totals,
  children,
  dates = false,
  ledger = false,
  focusId,
  clearFocus,
}: {
  cols: string[];
  rows: Row[];
  id: string;
  select: (id: string) => void;
  open: (id: string) => void;
  actions: (id: string) => ReactNode;
  title: string;
  totals: number[];
  children?: ReactNode;
  dates?: boolean;
  ledger?: boolean;
  focusId?: string;
  clearFocus?: () => void;
}) {
  const [q, search] = useState(""),
    [from, start] = useState(""),
    [to, end] = useState(""),
    [group, filter] = useState(""),
    [project, choose] = useState(""),
    [sort, order] = useState(-1),
    [dir, direction] = useState(1),
    [menu, show] = useState<number[]>([]);
  const [widths, size] = useState<Record<number, number>>({});
  const root = useRef<HTMLDivElement>(null);
  const opening = ledger
    ? rows
        .filter((r) => r.day! < from)
        .reduce((sum, r) => sum + Number(r.cells[4]) - Number(r.cells[5]), 0)
    : 0;
  const shown = rows.filter(
    (r) =>
      (!from || r.day! >= from) &&
      (!to || r.day! <= to) &&
      (!group || group === r.group) &&
      (!project || project === r.project) &&
      (!q || lower(r.cells.join(" ")).includes(lower(q))),
  );
  if (sort >= 0)
    shown.sort((a, b) => {
      const x = a.cells[sort],
        y = b.cells[sort];
      return (
        dir *
        (typeof x === "number" && typeof y === "number"
          ? x - y
          : sort === 0 && dates
            ? (a.day || "").localeCompare(b.day || "")
            : String(x).localeCompare(String(y), "tr", { numeric: true }))
      );
    });
  const selected = shown.some((r) => r.id === id) ? id : "";
  useEffect(() => {
    if (focusId) {
      const reset = setTimeout(() => {
        if (!selected) {
          search("");
          start("");
          end("");
          filter("");
          choose("");
        }
      }, 0);
      const timer = setTimeout(() => {
        root.current
          ?.querySelector("[aria-selected=true]")
          ?.scrollIntoView({ block: "nearest" });
        clearFocus?.();
      }, 60);
      return () => {
        clearTimeout(timer);
        clearTimeout(reset);
      };
    }
  }, [focusId, clearFocus, selected]);
  useEffect(() => {
    if (!menu.length) return;
    function hide() {
      show([]);
    }
    window.addEventListener("click", hide);
    window.addEventListener("scroll", hide, true);
    return () => {
      window.removeEventListener("click", hide);
      window.removeEventListener("scroll", hide, true);
    };
  }, [menu]);
  const sum = (i: number) =>
    shown.reduce((a, r) => a + (r.excluded ? 0 : Number(r.cells[i] || 0)), 0);
  const footer = [
    shown.length +
      " kayıt" +
      (shown.some((r) => r.excluded) ? " · İptaller hariç" : ""),
    ...totals.map((i) => cols[i] + " " + money(sum(i))),
    ...(ledger
      ? [
          "Devir " + money(opening),
          "Bakiye " + money(opening + sum(4) - sum(5)),
        ]
      : []),
  ].join("   ·   ");
  return (
    <div className="trade-grid" ref={root}>
      <div className="trade-tools">
        <input
          type="search"
          aria-label="Anlık ara"
          placeholder="Listede ara…"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        {dates && (
          <>
            <label>
              Başlangıç{" "}
              <input
                type="date"
                value={from}
                onChange={(e) => start(e.target.value)}
              />
            </label>
            <label>
              Bitiş{" "}
              <input
                type="date"
                value={to}
                onChange={(e) => end(e.target.value)}
              />
            </label>
          </>
        )}
        {(["group", "project"] as const).map((f) => {
          const opts = Array.from(
            new Set(rows.map((r) => r[f]).filter(Boolean)),
          );
          return (
            opts.length > 0 && (
              <select
                key={f}
                value={f === "group" ? group : project}
                onChange={(e) =>
                  (f === "group" ? filter : choose)(e.target.value)
                }
              >
                <option value="">
                  {f === "group" ? "Tüm türler" : "Tüm projeler"}
                </option>
                {opts.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            )
          );
        })}
        {children}
      </div>
      <div className="trade-title">
        {title}{" "}
        {ledger && (
          <span>
            {dateTR(from) || "İlk kayıt"} – {dateTR(to) || "Son kayıt"}
          </span>
        )}
      </div>
      <div
        className="trade-scroll"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" && selected) open(selected);
          if (e.key === "Escape") show([]);
          if (["ArrowDown", "ArrowUp"].includes(e.key)) {
            e.preventDefault();
            const i =
              shown.findIndex((r) => r.id === selected) +
              (e.key === "ArrowDown" ? 1 : -1);
            if (shown[i]) {
              select(shown[i].id);
              root.current
                ?.querySelectorAll("tbody tr")
                [i]?.scrollIntoView({ block: "nearest" });
            }
          }
        }}
      >
        <table>
          <colgroup>
            {cols.map((c, i) => (
              <col
                key={i}
                style={{
                  width:
                    widths[i] ||
                    (/Unvan|Açıklama|Durum|Cari |İşlem|Proje|Tür|Sahibi/.test(c)
                      ? 182
                      : 111),
                }}
              />
            ))}
          </colgroup>
          <thead>
            <tr>
              {cols.map((c, i) => (
                <th
                  key={i}
                  onClick={() => {
                    if (!ledger) {
                      order(i);
                      direction(sort === i ? -dir : 1);
                    }
                  }}
                >
                  {c}
                  {sort === i ? (dir === 1 ? " ↑" : " ↓") : ""}
                  <i
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => {
                      const w = e.currentTarget.parentElement!.offsetWidth,
                        x = e.clientX;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      e.currentTarget.onpointermove = (ev) => {
                        if (ev.buttons)
                          size((s) => ({
                            ...s,
                            [i]: Math.max(55, w + ev.clientX - x),
                          }));
                      };
                    }}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr
                key={r.id}
                data-tone={r.tone}
                aria-selected={selected === r.id}
                onClick={() => select(r.id)}
                onDoubleClick={() => open(r.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  select(r.id);
                  show([
                    Math.max(0, Math.min(innerWidth - 210, e.clientX)),
                    Math.max(0, Math.min(innerHeight - 340, e.clientY)),
                  ]);
                }}
              >
                {r.cells.map((v, i) => (
                  <td
                    key={i}
                    title={String(typeof v === "number" ? money(v) : (v ?? ""))}
                    className={typeof v === "number" ? "amount" : ""}
                  >
                    {typeof v === "number" ? money(v) : v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="p-5">Bu görünümde kayıt yok.</p>}
      </div>
      <div className="trade-sum">{footer}</div>
      <div className="trade-tools">
        {actions(selected)}
        <button onClick={() => window.print()}>Yazdır / PDF</button>
        <button onClick={() => excel(shown, cols, title, footer)}>Excel</button>
      </div>
      {!!menu.length && (
        <div className="trade-menu" style={{ left: menu[0], top: menu[1] }}>
          {actions(selected)}
          <button onClick={() => window.print()}>Yazdır</button>
        </div>
      )}
    </div>
  );
}
