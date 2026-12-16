export const headers = [
  "Hesap kodu",
  "Hesap adı",
  "Borç",
  "Alacak",
  "Borç bakiyesi",
  "Alacak bakiyesi",
];
export function csv(input: string) {
  const s = input
    .replace(/^\uFEFF/, "")
    .trim()
    .replace(/\r\n?/g, "\n");
  const sep = s.split("\n")[0].includes(";")
    ? ";"
    : s.split("\n")[0].includes("\t")
      ? "\t"
      : ",";
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  for (let i = 0; i <= s.length; i++) {
    const ch = s[i] ?? "\n";
    if (ch === '"') {
      if (quoted && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (ch === sep || ch === "\n")) {
      row.push(cell.trim());
      cell = "";
      if (ch === "\n") {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else cell += ch;
  }
  if (quoted || rows.some((r) => r.length !== rows[0].length))
    throw Error("CSV sütun sayısı veya tırnaklar hatalı.");
  return rows;
}
export function money(s: string) {
  let v = s.trim() || "0";
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(v)) v = v.replaceAll(".", "");
  if (!/^\d{1,12}([.,]\d{1,2})?$/.test(v))
    throw Error("Tutar biçimi geçersiz. Örnek 1.250,50");
  const [a, b = ""] = v.split(/[.,]/);
  return BigInt(a) * BigInt(100) + BigInt(b.padEnd(2, "0"));
}
export function preview(grid: string[][], map: number[]) {
  if (
    map.length !== 6 ||
    new Set(map).size !== 6 ||
    map.some((i) => !Number.isInteger(i) || i < 0 || i >= grid[0].length)
  )
    throw Error("Altı ayrı sütun seçin.");
  const seen = new Set<string>(),
    totals = [0, 0, 0, 0].map(BigInt);
  const rows = grid.slice(1).map((r, i) => {
    const [code, name, ...nums] = map.map((k) => (r[k] ?? "").trim());
    if (!code || !name || seen.has(code) || code.length > 128)
      throw Error("Eksik veya yinelenen hesap, satır " + (i + 2));
    seen.add(code);
    const values = nums.map(money);
    const [d, c, db, cb] = values;
    if (d - c !== db - cb || (db && cb))
      throw Error("Bakiye denkleşmiyor, satır " + (i + 2));
    values.forEach((n, k) => (totals[k] += n));
    return { code, name, values, balance: db - cb };
  });
  if (!rows.length || rows.length > 10000)
    throw Error("1–10.000 hesap satırı seçin.");
  return {
    rows,
    totals,
    balanced: totals[0] === totals[1] && totals[2] === totals[3],
  };
}
export function difference(balance: bigint, closing: string) {
  if (!/^-?\d{1,12}(\.\d{1,2})?$/.test(closing))
    throw Error("ERP kapanış bakiyesi okunamadı.");
  return (
    balance -
    (closing.startsWith("-") ? -money(closing.slice(1)) : money(closing))
  );
}
export function format(n: bigint) {
  const v = n < 0 ? -n : n;
  return (
    (n < 0 ? "−" : "") +
    (v / BigInt(100)).toLocaleString("tr-TR") +
    "," +
    (v % BigInt(100)).toString().padStart(2, "0") +
    " TL"
  );
}
