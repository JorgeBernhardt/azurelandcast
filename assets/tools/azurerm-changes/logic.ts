export type Effect = "replace" | "conditional" | "update";
/** From this version index, the property has this effect; was it reported in the changelog? */
export type Step = [index: number, effect: Effect, confirmed: boolean];
export type Property = [name: string, since: number, removed: number, steps: Step[]];
/** Only what changes: resources and properties that never changed have nothing to compare. -1 = never. */
export type Line = [version: number, text: string, issue: number, fix: 0 | 1];
export type ResourceData = [name: string, since: number, removed: number, properties: Property[], log: Line[], guide: [version: number, text: string][]];
export interface ChangeData { versions: string[]; resources: ResourceData[] }

export type Kind = "replace" | "conditional" | "gone" | "update" | "new";
/** A stretch of versions with the same effect, as [start, end). */
export interface Bar { start: number; end: number; effect: Effect }
export interface Move { property: string; kind: Kind; from?: Effect; to?: Effect; confirmed: boolean; bars: Bar[]; version: number }
export interface Impact { resource: string; kind?: "gone" | "new"; moves: Move[] }

export const exists = (since: number, removed: number, v: number) => since <= v && (removed < 0 || v < removed);
export const effectAt = (steps: Step[], v: number) => steps.findLast(([i]) => i <= v)?.[1] ?? steps[0]![1];
/** The life of a property between two versions, both included. */
function barsOf(since: number, removed: number, steps: Step[], from: number, to: number): Bar[] {
  const stop = removed < 0 ? to + 1 : Math.min(removed, to + 1);
  return steps.map(([i, effect], n) => ({ start: Math.max(i, since, from), end: Math.min(steps[n + 1]?.[0] ?? stop, stop), effect })).filter((b) => b.end > b.start);
}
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
      const bars = barsOf(s, r, steps, from, to);
      const was = exists(s, r, from);
      const is = exists(s, r, to);
      if (was && !is) moves.push({ property, kind: "gone", from: effectAt(steps, from), confirmed: true, bars, version: r });
      else if (!was && is) moves.push({ property, kind: "new", to: effectAt(steps, to), confirmed: true, bars, version: s });
      else if (was && is) {
        const [a, b] = [effectAt(steps, from), effectAt(steps, to)];
        if (a !== b) moves.push({ property, kind: b, from: a, to: b, confirmed: steps.some(([i, e, c]) => i > from && i <= to && e === b && c), bars, version: steps.findLast(([i]) => i <= to)![0] });
      }
    }
    if (moves.length) out.push({ resource, moves: moves.sort((a, b) => WEIGHT[b.kind] - WEIGHT[a.kind]) });
  }
  const risk = (i: Impact) => (i.kind === "gone" ? 1e6 : Math.max(0, ...i.moves.map((m) => WEIGHT[m.kind])) * 1e3 + i.moves.length);
  return out.sort((a, b) => risk(b) - risk(a) || a.resource.localeCompare(b.resource));
}

export function tally(impacts: Impact[]): Record<Kind, number> {
  const n: Record<Kind, number> = { replace: 0, conditional: 0, gone: 0, update: 0, new: 0 };
  for (const i of impacts) { if (i.kind) n[i.kind]++; for (const m of i.moves) n[m.kind]++; }
  return n;
}

export const MAP_ROWS = ["replace", "conditional", "gone", "update"] as const;
/** Number of changes per version, one row per kind. */
export function changeMap(data: ChangeData): Record<(typeof MAP_ROWS)[number], number[]> {
  const row = () => data.versions.map(() => 0);
  const map = { replace: row(), conditional: row(), gone: row(), update: row() };
  for (const [, , removed, properties] of data.resources) {
    if (removed >= 0) map.gone[removed]!++;
    for (const [, , gone, steps] of properties) {
      if (gone >= 0) map.gone[gone]!++;
      for (const [i, effect] of steps.slice(1)) map[effect][i]!++;
    }
  }
  return map;
}

/** Finds azurerm resource types in Terraform code, a state list or a plan. */
export const resourcesIn = (text: string) => new Set([...text.matchAll(/\bazurerm_([a-z0-9_]+)/g)].map((m) => m[1]!));
