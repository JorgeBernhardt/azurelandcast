/** Prepares data/azurerm for the website: the comparison data and one entry per resource page. */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { ChangeData, Step } from "../../assets/tools/azurerm-changes/logic.ts";
import type { Resource } from "./history.ts";

const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const versions: string[] = read("data/azurerm/index.json").versions;
const { replace: corrected } = read("scripts/azurerm/corrections.json") as { replace: string[] };
const resources = readdirSync("data/azurerm/resources").sort().map((f) => read(`data/azurerm/resources/${f}`) as Resource);
const at = (v?: string) => (v ? versions.indexOf(v) : -1);
const end = versions.length;

const data: ChangeData = { versions, resources: [] };
const pages = resources.map((r) => {
  const moved: ChangeData["resources"][number][3] = [];
  const lanes: unknown[] = [];
  const groups: Record<string, string[]> = { replace: [], conditional: [], update: [] };
  const from = Math.max(at(r.since), 0);
  const until = r.removed ? at(r.removed) : end;
  for (const [name, p] of Object.entries(r.properties)) {
    const steps: Step[] = [[Math.max(at(p.since), from), p.changes?.[0]?.from ?? p.effect, false], ...(p.changes ?? []).map((c): Step => [at(c.version), c.to, c.confirmed])];
    const stop = p.removed ? at(p.removed) : until;
    if (p.since || p.removed || p.changes) {
      moved.push([name, at(p.since), at(p.removed), steps]);
      lanes.push({
        name,
        added: p.since, removed: p.removed,
        bars: steps.map(([x, effect], i) => {
          const to = steps[i + 1]?.[0] ?? stop;
          return { x, w: to - x, effect, from: versions[x], to: versions[to - 1] };
        }).filter((b) => b.w > 0),
        changes: (p.changes ?? []).toReversed(),
      });
    }
    if (!p.removed) groups[p.effect]!.push(name);
  }
  data.resources.push([r.name.slice(8), at(r.since), at(r.removed), moved]);
  const order = (l: any) => (l.changes.length ? 0 : l.removed ? 1 : 2);
  const total = Object.values(groups).reduce((n, g) => n + g.length, 0);
  let x = 0;
  return {
    name: r.name, slug: r.name.slice(8), since: r.since, removed: r.removed, total, span: end,
    docs: `https://registry.terraform.io/providers/hashicorp/azurerm/${r.removed ? versions[at(r.removed) - 1] : versions.at(-1)}/docs/resources/${r.name.slice(8)}`,
    lanes: lanes.sort((a, b) => order(a) - order(b)),
    groups: (["replace", "conditional", "update"] as const).map((effect) => { const w = groups[effect]!.length; const g = { effect, names: groups[effect], count: w, x }; x += w; return g; }),
    corrected: corrected.filter((c) => c.startsWith(`${r.name}.`)).map((c) => c.slice(r.name.length + 1)).filter((c) => r.properties[c]?.effect === "update"),
  };
});
const ticks = versions.flatMap((v, i) => (i === 0 || /^\d+\.(0|20|40|60)\.0$/.test(v) || i === end - 1 ? [{ version: v, x: i }] : []));
mkdirSync("assets/azurerm", { recursive: true });
writeFileSync("assets/azurerm/changes.json", JSON.stringify(data));
writeFileSync("assets/azurerm/pages.json", JSON.stringify({ latest: versions.at(-1), ticks, span: end, pages }));
console.log(`Site data: ${pages.length} resource pages.`);
