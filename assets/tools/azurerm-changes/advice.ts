/** Turns the differences between two versions into what the reader has to do about them. */
import { compare, touched, type ChangeData, type Effect, type Move, type ResourceData } from "./logic.ts";

export type Group = "edit" | "careful" | "easier" | "new";
/** From what needs work to what does not. */
export const GROUPS: readonly Group[] = ["edit", "careful", "easier", "new"];
export interface Advice {
  group: Group;
  /** The property or block, as a path. Empty when it is about the whole resource. */
  path: string;
  /** What to use instead. */
  use: string[];
  renamed?: boolean;
  /** Only matters when the code does not set the property: a new default or a new obligation. */
  whenMissing?: "default" | "required";
  text: string;
  version: number;
  source: "guide" | "changelog" | "docs";
  issue?: number;
  from?: Effect;
  to?: Effect;
}

const REPLACES = /forcenew|force new|forces? (?:a|the) new|forces? (?:resource )?(?:re-?creation|replacement)|re-?creat/i;
const IN_PLACE = /updat|in-place|no longer|migrat|prevent replacement/i;
const leaf = (path: string) => path.split(".").at(-1)!;
const ticks = (text: string) => [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]!.replace(/\.0\./g, "."));
const isPath = (s: string) => /^[a-z][a-z0-9_.]*$/.test(s);
const plain = (name: string) => name.replace(/^enable_|_enabled$/g, "").replace(/s$/, "");

/** Do two paths name the same property? The docs only give the last block: `a.b.c` and `b.c` match. */
export function samePath(a: string, b: string): boolean {
  const [x, y] = [a.split(".").slice(-2), b.split(".").slice(-2)];
  return x.join(".") === y.join(".");
}

/** Reads one line of the official upgrade guide. */
export function readGuideLine(text: string, version: number): Advice {
  const block = /`([a-z0-9_.]+)` blocks?'s? `([a-z0-9_]+)`/.exec(text);
  const names = ticks(text).filter(isPath);
  const path = block ? `${block[1]}.${block[2]}` : names[0] ?? "";
  const base = { path, use: [], text, version, source: "guide" as const };
  const target = /(renamed to|in favou?r of|superseded by|replaced (?:by|with))\b(.*)$/i.exec(text);
  if (/\b(?:removed|renamed|superseded|replaced|retired)\b/i.test(text)) {
    const parent = path.includes(".") ? path.slice(0, path.lastIndexOf(".") + 1) : "";
    // "to align it with…" comes after the target and may hold other names.
    const use = target ? ticks(target[2]!.split(/ to (?:align|make)| as | which | and has /)[0]!).filter(isPath) : [];
    return { ...base, group: "edit", renamed: /renamed to/i.test(text), use: use.map((u) => (parent && !u.includes(".") && /renamed/i.test(text) ? parent + u : u)) };
  }
  if (/\bnow required\b/i.test(text)) return { ...base, group: "edit", whenMissing: "required" };
  if (/\bdefaults? to\b|\bdefault value\b/i.test(text)) return { ...base, group: "careful", whenMissing: "default" };
  if (/no longer|can only|must|now requires?|validat|type has been changed|read-only|maximum|minimum/i.test(text)) return { ...base, group: "edit" };
  return { ...base, group: "careful" };
}

export function adviseResource(data: ChangeData, resource: ResourceData, from: number, to: number): Advice[] {
  const [name, , removed, , log, guide] = resource;
  const impact = compare({ versions: data.versions, resources: [resource] }, from, to)[0];
  const official = guide.filter(([v]) => v > from && v <= to).map(([v, text]) => readGuideLine(text, v));
  if (impact?.kind === "new") return [];
  if (impact?.kind === "gone") {
    const said = official[0];
    return [{ group: "edit", path: "", use: said?.use ?? [], text: said?.text ?? "This resource is no longer in the provider docs.", version: removed, source: said ? "guide" : "docs" }];
  }
  const moves = impact?.moves ?? [];
  const lines = log.filter(([v]) => v > from && v <= to);
  const out: Advice[] = [...official];

  // Removed blocks: one piece of advice for the block, not one per property inside it.
  const gone = moves.filter((m) => m.kind === "gone");
  const blocks = new Set(official.filter((a) => a.group === "edit" && !a.whenMissing && /\bblock\b/.test(a.text)).map((a) => leaf(a.path)));
  const covered = new Set(gone.filter((m) => official.some((a) => a.group === "edit" && samePath(a.path, m.property))).map((m) => m.property));
  for (const p of covered) blocks.add(leaf(p));
  for (const m of gone) if (!covered.has(m.property)) blocks.add(leaf(m.property));
  const inside = (m: Move) => m.property.split(".").slice(0, -1).some((b) => blocks.has(b));
  const fresh = moves.filter((m) => m.kind === "new");
  for (const m of gone.filter((g) => !covered.has(g.property) && !inside(g))) {
    const near = (n: string) => n === leaf(m.property) || plain(n) === plain(leaf(m.property));
    const said = lines.find(([, text]) => /renamed|in favou?r of|superseded|replaced|removed/i.test(text) && ticks(text).some((t) => near(leaf(t))));
    const read = said && readGuideLine(said[1], said[0]);
    const twin = fresh.find((f) => f.version === m.version && f.property.split(".").slice(0, -1).join() === m.property.split(".").slice(0, -1).join() && near(leaf(f.property)));
    const use = read?.use.length ? read.use : twin ? [twin.property] : [];
    out.push({
      group: "edit", path: m.property, use, renamed: read?.renamed ?? false, version: said?.[0] ?? m.version, from: m.from,
      ...(said ? { text: said[1], source: "changelog" as const, issue: said[2] || undefined } : { text: twin ? `No longer in the docs. It looks like it is now \`${twin.property}\`.` : "No longer in the docs.", source: "docs" as const }),
    });
  }

  for (const m of moves) {
    if (m.kind === "gone" || m.kind === "new") continue;
    const risky = m.to === "replace" || (m.to === "conditional" && m.from === "update");
    const said = lines.findLast(([, text]) => ticks(text).some((t) => leaf(t.split(" ")[0]!) === leaf(m.property)) && (risky ? REPLACES.test(text) || IN_PLACE.test(text) : IN_PLACE.test(text)));
    // The changelog only says that more changes are allowed in place: the docs were late, not the risk higher.
    const late = risky && said !== undefined && !REPLACES.test(said[1]);
    out.push({
      group: risky && !late ? "careful" : "easier", path: m.property, use: [], ...(late ? {} : { from: m.from }), to: m.to, version: said?.[0] ?? m.version,
      ...(said ? { text: said[1], source: "changelog" as const, issue: said[2] || undefined }
        : { text: "Only the docs changed: the changelog does not report it, so it may be a correction.", source: "docs" as const }),
    });
  }

  const freshBlocks = new Set(fresh.map((m) => leaf(m.property)));
  const used = out.flatMap((a) => [a.path, ...a.use]).filter(Boolean);
  for (const m of fresh) {
    if (m.property.split(".").slice(0, -1).some((b) => freshBlocks.has(b)) || used.some((u) => samePath(u, m.property))) continue;
    out.push({ group: "new", path: m.property, use: [], text: "", version: m.version, source: "docs", to: m.to });
  }
  // What the provider itself says goes before what we only read in the docs.
  const trust = { guide: 0, changelog: 1, docs: 2 };
  return out.sort((a, b) => trust[a.source] - trust[b.source] || a.path.localeCompare(b.path)).map((a) => (a.path === `azurerm_${name}` ? { ...a, path: "" } : a));
}

/** How many properties need attention: several notes about one property count once. */
export const countOf = (advice: Advice[], group: Group) => new Set(advice.filter((a) => a.group === group).map((a) => a.path)).size;

/** The group that matters most in a list of advice. */
export const worst = (advice: Advice[]): Group => GROUPS.find((g) => advice.some((a) => a.group === g)) ?? "new";

/** How many properties each release changes, against the one before it. */
export function perRelease(data: ChangeData): Record<Group, number[]> {
  const row = () => data.versions.map(() => 0);
  const out = { edit: row(), careful: row(), easier: row(), new: row() };
  for (const r of data.resources) for (const v of touched(r)) {
    const advice = adviseResource(data, r, v - 1, v);
    for (const g of GROUPS) out[g][v]! += countOf(advice, g);
  }
  return out;
}

/** The versions where something changes, in order. What needs work goes first in each one. */
export function stopsOf(advice: Advice[]): { version: number; advice: Advice[] }[] {
  return [...new Set(advice.map((a) => a.version))].sort((a, b) => a - b)
    .map((version) => ({ version, advice: advice.filter((a) => a.version === version).sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group)) }));
}

export function headline(advice: Advice[]): string {
  const n = (g: Group) => countOf(advice, g);
  const things = (k: number) => `${k} ${k === 1 ? "thing" : "things"}`;
  const [edit, careful] = [n("edit"), n("careful")];
  if (edit && careful) return `Check ${things(edit)} in your code and be careful with ${careful} more.`;
  if (edit) return `Check ${things(edit)} in your code.`;
  if (careful) return `Your code stays the same, but be careful with ${things(careful)}.`;
  return "We found nothing that affects your code.";
}
