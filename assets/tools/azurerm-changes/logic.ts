export type Effect = "replace" | "conditional" | "update";
/** From this version index, the property has this effect; was it reported in the changelog? */
export type Step = [index: number, effect: Effect, confirmed: boolean];
export type Property = [name: string, since: number, removed: number, steps: Step[]];
/** Only what changes: resources and properties that never changed have nothing to compare. -1 = never. */
export type Line = [version: number, text: string, issue: number, fix: 0 | 1];
export type ResourceData = [name: string, since: number, removed: number, properties: Property[], log: Line[], guide: [version: number, text: string][]];
export interface ChangeData { versions: string[]; resources: ResourceData[] }

export type Kind = "replace" | "conditional" | "gone" | "update" | "new";
export interface Move { property: string; kind: Kind; from?: Effect; to?: Effect; confirmed: boolean; version: number }
export interface Impact { resource: string; kind?: "gone" | "new"; moves: Move[] }

export const exists = (since: number, removed: number, v: number) => since <= v && (removed < 0 || v < removed);
export const effectAt = (steps: Step[], v: number) => steps.findLast(([i]) => i <= v)?.[1] ?? steps[0]![1];
const WEIGHT: Record<Kind, number> = { gone: 3, replace: 4, conditional: 2, update: 1, new: 0 };

/** What is different in version `to` for someone who is on version `from`. */
export function compare(data: ChangeData, from: number, to: number): Impact[] {
  const out: Impact[] = [];
  for (const [resource, since, removed, properties] of data.resources) {
    const before = exists(since, removed, from);
    const after = exists(since, removed, to);
    if (!before && !after) continue;
    if (before !== after) { out.push({ resource, kind: before ? "gone" : "new", moves: [] }); continue; }
    const moves: Move[] = [];
    for (const [property, s, r, steps] of properties) {
      const was = exists(s, r, from);
      const is = exists(s, r, to);
      if (was && !is) moves.push({ property, kind: "gone", from: effectAt(steps, from), confirmed: true, version: r });
      else if (!was && is) moves.push({ property, kind: "new", to: effectAt(steps, to), confirmed: true, version: s });
      else if (was && is) {
        const [a, b] = [effectAt(steps, from), effectAt(steps, to)];
        if (a !== b) moves.push({ property, kind: b, from: a, to: b, confirmed: steps.some(([i, e, c]) => i > from && i <= to && e === b && c), version: steps.findLast(([i]) => i <= to)![0] });
      }
    }
    if (moves.length) out.push({ resource, moves: moves.sort((a, b) => WEIGHT[b.kind] - WEIGHT[a.kind]) });
  }
  const risk = (i: Impact) => (i.kind === "gone" ? 1e6 : Math.max(0, ...i.moves.map((m) => WEIGHT[m.kind])) * 1e3 + i.moves.length);
  return out.sort((a, b) => risk(b) - risk(a) || a.resource.localeCompare(b.resource));
}

/** The versions that change a resource, without the first one: it has nothing to be compared with. */
export const touched = ([, , removed, properties, , guide]: ResourceData) =>
  [...new Set([removed, ...properties.flatMap(([, since, gone, steps]) => [since, gone, ...steps.slice(1).map(([i]) => i)]), ...guide.map(([v]) => v)])].filter((v) => v > 0);

/** Finds azurerm resource types in Terraform code, a state list or a plan. */
export const resourcesIn = (text: string) => new Set([...text.matchAll(/\bazurerm_([a-z0-9_]+)/g)].map((m) => m[1]!));

/** What the reader looks for: part of a name, or the resources of the code they pasted. Empty means everything. */
export function wanted(text: string): { code: boolean; test: (resource: string) => boolean } {
  const words = /^[a-z0-9_ ]*$/i.test(text.trim()) ? text.toLowerCase().trim().replace(/^azurerm_/, "").split(/[\s_]+/).filter(Boolean) : undefined;
  if (words) return { code: false, test: (resource) => words.every((w) => resource.includes(w)) };
  const mine = resourcesIn(text);
  return { code: mine.size > 0, test: (resource) => !mine.size || mine.has(resource) };
}
