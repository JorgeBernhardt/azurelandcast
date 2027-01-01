/** Prepares data/azurerm for the website: the comparison data and one entry per resource page. */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseResourceId } from "../../assets/tools/resource-id-explorer/logic.ts";
import type { ChangeData, Property, ResourceData, Step } from "../../assets/tools/azurerm-changes/logic.ts";
import type { Resource, Summary } from "./history.ts";

const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const { versions, dates } = read("data/azurerm/index.json") as { versions: string[]; dates: Record<string, string> };
const { replace: corrected } = read("scripts/azurerm/corrections.json") as { replace: string[] };
const resources = readdirSync("data/azurerm/resources").sort().map((f) => read(`data/azurerm/resources/${f}`) as Resource);
const at = (v?: string) => (v ? versions.indexOf(v) : -1);

const guides = readdirSync("data/azurerm/guides").map((f) => [versions.indexOf(f.replace(".json", "")), read(`data/azurerm/guides/${f}`) as Record<string, string[]>] as const);
const data: ChangeData = { versions, resources: [] };
const pages = resources.map((r) => {
  const all: Property[] = [];
  interface Name { name: string; was?: string; until?: string }
  const groups: Record<string, Name[]> = { replace: [], conditional: [], update: [] };
  const from = Math.max(at(r.since), 0);
  for (const [name, p] of Object.entries(r.properties)) {
    const steps: Step[] = [[Math.max(at(p.since), from), p.changes?.[0]?.from ?? p.effect, false], ...(p.changes ?? []).map((c): Step => [at(c.version), c.to, c.confirmed])];
    all.push([name, at(p.since), at(p.removed), steps]);
    const change = p.changes?.at(-1);
    if (!p.removed) groups[p.effect]!.push({ name, ...(change ? { was: change.from, until: change.version } : {}) });
  }
  const log = (r.log ?? []).map((l): ResourceData[4][number] => [at(l.version), l.text, l.issue ?? 0, l.fix ? 1 : 0]);
  const guide = guides.flatMap(([v, lines]) => (lines[r.name] ?? []).map((text): ResourceData[5][number] => [v, text]));
  const entry = (properties: Property[]): ResourceData => [r.name.slice(8), at(r.since), at(r.removed), properties, log, guide];
  // The comparison only needs what changes; the page of a resource shows everything.
  data.resources.push(entry(all.filter(([, since, removed, steps]) => since >= 0 || removed >= 0 || steps.length > 1)));
  const total = Object.values(groups).reduce((n, g) => n + g.length, 0);
  // What behaves differently now goes first: it is what people remember wrongly.
  for (const g of Object.values(groups)) g.sort((a, b) => Number(!a.until) - Number(!b.until));
  let x = 0;
  return {
    name: r.name, slug: r.name.slice(8), since: r.since, removed: r.removed, importId: r.importId, total,
    docs: `https://registry.terraform.io/providers/hashicorp/azurerm/${r.removed ? versions[at(r.removed) - 1] : versions.at(-1)}/docs/resources/${r.name.slice(8)}`,
    data: JSON.stringify({ versions, resources: [entry(all)] } satisfies ChangeData),
    groups: (["replace", "conditional", "update"] as const).map((effect) => { const w = groups[effect]!.length; const g = { effect, names: groups[effect], count: w, x }; x += w; return g; }),
    corrected: corrected.filter((c) => c.startsWith(`${r.name}.`)).map((c) => c.slice(r.name.length + 1)).filter((c) => r.properties[c]?.effect === "update"),
  };
});
/** One line per resource for the search: name, Azure type and the version that removed it. */
// IDs like "scope|name" have no Azure type of their own.
const typeOf = (id = "") => { if (id.includes("|")) return ""; try { return parseResourceId(id).type; } catch { return ""; } };
const search = JSON.stringify(resources.map((r) => [r.name.slice(8), typeOf(r.importId), r.removed ?? ""].join(" ")));
/** The last releases, for the arrivals board of the home page. */
const arrivals = versions.slice(-5).toReversed().map((version) => {
  const s = read(`data/azurerm/versions/${version}.json`) as Summary;
  return { version, previous: versions[at(version) - 1], date: dates[version], resources: s.newResources.length, changes: s.added.length + s.removed.length + s.changed.length };
});
mkdirSync("assets/azurerm", { recursive: true });
writeFileSync("assets/azurerm/changes.json", JSON.stringify(data));
/** For the state reader: the same comparison, and what replaces each resource today. */
const rules = pages.map((p) => [p.slug, p.importId ? 1 : 0, ...p.groups.slice(0, 2).map((g) => g.names!.map((n) => n.name))]);
writeFileSync("assets/azurerm/state.json", JSON.stringify({ ...data, rules }));
writeFileSync("assets/azurerm/pages.json", JSON.stringify({ latest: versions.at(-1), arrivals, search, pages }));
console.log(`Site data: ${pages.length} resource pages.`);
