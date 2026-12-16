type Alias = {
  supplier: string;
  original: string;
  kind: string;
  unit: string;
  item_id: string | null;
  service_name: string | null;
};
const norm = (s: string) =>
  s.trim().toLocaleLowerCase("tr-TR").replaceAll("ı", "i");
export function propose(
  rows: Alias[],
  input: Pick<Alias, "supplier" | "original" | "unit" | "kind">,
) {
  const candidates = rows.filter(
    (r) =>
      r.kind === input.kind &&
      r.unit === input.unit &&
      norm(r.supplier) === norm(input.supplier),
  );
  const current = candidates.find(
    (r) => norm(r.original) === norm(input.original),
  );
  const charging =
    /(şarj|sarj)/.test(norm(input.original)) ||
    /araç enerji bedeli/.test(norm(input.original));
  const terms = norm(input.original)
    .split(/\s+/)
    .filter((s) => s.length > 3);
  const related = candidates
    .map((r) => ({
      r,
      n: terms.filter((t) => norm(r.original).split(/\s+/).includes(t)).length,
    }))
    .sort((a, b) => b.n - a.n)[0];
  return {
    current,
    suggestion: related?.n >= 2 ? related.r : null,
    service:
      charging && input.kind !== "mal" ? "Elektrikli Araç Şarj Giderleri" : "",
  };
}
