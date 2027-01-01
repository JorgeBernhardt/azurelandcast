/** Turns one parsed snapshot per provider version into a history per resource. */
import type { Effect, ParsedDoc } from "./parse.ts";

/** confirmed: the provider changelog reports it. Otherwise it may just be a correction of the docs. */
export interface Change { version: string; from: Effect; to: Effect; confirmed: boolean }
export interface Property { effect: Effect; since?: string; removed?: string; changes?: Change[] }
/** One changelog line about the resource. */
export interface Line { version: string; text: string; issue?: number; fix?: true }
export interface Resource { name: string; since?: string; removed?: string; importId?: string; properties: Record<string, Property>; log?: Line[] }
export interface Entry { resource: string; property: string; from?: Effect; to?: Effect; confirmed?: boolean }
export interface Summary { version: string; newResources: string[]; removedResources: string[]; added: Entry[]; removed: Entry[]; changed: Entry[] }

export const parseVersion = (v: string) => v.replace(/^v/, "").split(".").map(Number) as [number, number, number];
export function compareVersions(a: string, b: string): number {
  const [x, y] = [parseVersion(a), parseVersion(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** Every line of a changelog that talks about a resource (not about its data source), ready to read. */
export function readChangelog(markdown: string): { versions: Set<string>; lines: Map<string, Line[]> } {
  const versions = new Set<string>();
  const lines = new Map<string, Line[]>();
  let version = "";
  let fix = false;
  for (const line of markdown.split(/\r?\n/)) {
    const heading = /^## (\d+\.\d+\.\d+)\b/.exec(line);
    if (heading) { versions.add((version = heading[1]!)); fix = false; continue; }
    if (/^[A-Z][A-Z /]+:?\s*$/.test(line)) { fix = line.startsWith("BUG"); continue; }
    const m = /^\s*[*-]\s+((?:`azurerm_[a-z0-9_]+`(?:,? and |, )?)+)\s*[-–:]\s*(.+)$/.exec(line);
    if (!version || !m) continue;
    const issue = /\[#(\d+)\]/.exec(m[2]!)?.[1];
    const text = m[2]!.replace(/\s*\(?\[#\d+\]\([^)]*\)[,)\s]*/g, " ").replace(/\s+/g, " ").trim();
    for (const [, name] of m[1]!.matchAll(/`(azurerm_[a-z0-9_]+)`/g))
      lines.set(name!, [...(lines.get(name!) ?? []), { version, text, ...(issue ? { issue: Number(issue) } : {}), ...(fix ? { fix: true as const } : {}) }]);
  }
  return { versions, lines };
}

/** The release date of each version: "## 5.16.0 (December 3, 2026)" is 2026-12-03. */
export function readDates(markdown: string): Record<string, string> {
  const dates: Record<string, string> = {};
  for (const [, version, date] of markdown.matchAll(/^## (\d+\.\d+\.\d+) \(([A-Z][a-z]+ \d{1,2},? \d{4})\)/gm)) {
    const time = Date.parse(`${date} UTC`);
    if (!Number.isNaN(time)) dates[version!] = new Date(time).toISOString().slice(0, 10);
  }
  return dates;
}

/** HashiCorp completes the changelog after each release, so every run reads the newest one again. */
export function applyChangelog(state: Map<string, Resource>, markdown: string): void {
  const { versions, lines } = readChangelog(markdown);
  for (const r of state.values()) {
    const kept = (r.log ?? []).filter((l) => !versions.has(l.version));
    const log = [...kept, ...(lines.get(r.name) ?? [])].sort((a, b) => compareVersions(a.version, b.version));
    if (log.length) r.log = log; else delete r.log;
    for (const [name, p] of Object.entries(r.properties))
      for (const c of p.changes ?? []) if (versions.has(c.version)) c.confirmed = reported(log.filter((l) => l.version === c.version), name, c.to);
  }
}

/** The official upgrade guide of a major version: what it says about each resource. */
export function parseGuide(markdown: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  let section = "";
  let name = "";
  for (const line of markdown.replace(/^```[\s\S]*?^```/gm, "").split(/\r?\n/)) {
    if (/^## /.test(line)) { section = line; name = ""; continue; }
    const heading = /^###\s+`(azurerm_[a-z0-9_]+)`/.exec(line);
    if (/^###/.test(line)) { name = heading?.[1] ?? ""; continue; }
    const item = /^(?:[*-]\s+)?((?:The|This|Validation)\b.+|(?<=^[*-]\s+).+)$/.exec(line); // some resources use plain paragraphs
    if (name && item && /resource/i.test(section) && !/data source/i.test(section)) (out[name] ??= []).push(item[1]!.trim());
  }
  return out;
}

const REPLACES = /forcenew|force new|forces? (?:a|the) new|forces? (?:re-?creation|replacement)|re-?creat/i;
const IN_PLACE = /updat|in-place|no longer|without re-?creat|remov\w+ (?:the )?`?forcenew/i;

/** Does the changelog report that this property changed to this effect? */
function reported(log: Line[], property: string, to: Effect): boolean {
  const mentions = new RegExp("(?:`|\\.)" + property.split(".").at(-1)! + "`");
  return log.some((l) => mentions.test(l.text) &&
    (to === "replace" ? REPLACES.test(l.text) : to === "update" ? IN_PLACE.test(l.text) : REPLACES.test(l.text) || IN_PLACE.test(l.text)));
}

/** Applies one version on top of the state. `baseline`: first version, nothing counts as new. */
export function applyVersion(state: Map<string, Resource>, docs: ParsedDoc[], version: string, baseline: boolean): Summary {
  const out: Summary = { version, newResources: [], removedResources: [], added: [], removed: [], changed: [] };
  const seen = new Set(docs.map((d) => d.name));
  for (const doc of docs) {
    let r = state.get(doc.name);
    if (!r || r.removed) {
      r = { name: doc.name, ...(baseline ? {} : { since: version }), ...(doc.importId ? { importId: doc.importId } : {}), properties: {} };
      for (const [k, effect] of Object.entries(doc.properties)) r.properties[k] = { effect };
      state.set(doc.name, r);
      if (!baseline) out.newResources.push(doc.name);
      continue;
    }
    if (doc.importId) r.importId = doc.importId; // the newest docs win
    for (const [k, effect] of Object.entries(doc.properties)) {
      const p = r.properties[k];
      if (!p || p.removed) {
        r.properties[k] = { ...(p?.changes ? { changes: p.changes } : {}), effect, since: version };
        out.added.push({ resource: r.name, property: k, to: effect });
      } else if (p.effect !== effect) {
        (p.changes ??= []).push({ version, from: p.effect, to: effect, confirmed: false });
        out.changed.push({ resource: r.name, property: k, from: p.effect, to: effect });
        p.effect = effect;
      }
    }
    for (const [k, p] of Object.entries(r.properties))
      if (!p.removed && !(k in doc.properties)) { p.removed = version; out.removed.push({ resource: r.name, property: k, from: p.effect }); }
  }
  for (const r of state.values()) if (!r.removed && !seen.has(r.name)) { r.removed = version; out.removedResources.push(r.name); }
  return out;
}

/** Stops the update when the numbers suggest that we misread the docs. Returns the reasons. */
export function problems(before: Map<string, Resource>, docs: ParsedDoc[], files: number, major: boolean): string[] {
  const out: string[] = [];
  if (docs.length < files * 0.98) out.push(`Only ${docs.length} of ${files} pages could be read.`);
  const empty = docs.filter((d) => !Object.keys(d.properties).length).length;
  if (empty) out.push(`${empty} resources have no properties.`);
  if (new Set(docs.map((d) => d.name)).size !== docs.length) out.push("Two pages describe the same resource.");
  if (!before.size) return out;
  const live = [...before.values()].filter((r) => !r.removed);
  const count = (rs: { properties: Record<string, unknown> }[], f: (p: unknown) => boolean) => rs.reduce((n, r) => n + Object.values(r.properties).filter(f).length, 0);
  const old = { all: count(live, (p) => !(p as Property).removed), replace: count(live, (p) => !(p as Property).removed && (p as Property).effect === "replace") };
  const now = { all: count(docs, () => true), replace: count(docs, (p) => p === "replace") };
  const limit = major ? 0.2 : 0.04;
  for (const k of ["all", "replace"] as const)
    if (Math.abs(now[k] - old[k]) > old[k] * limit) out.push(`The number of ${k === "all" ? "properties" : "properties that replace"} went from ${old[k]} to ${now[k]}.`);
  return out;
}

const list = (title: string, items: string[], max = 60) =>
  items.length ? `\n**${title} (${items.length})**\n\n${items.slice(0, max).map((i) => `- ${i}`).join("\n")}${items.length > max ? `\n- and ${items.length - max} more` : ""}\n` : "";

export function renderSummary(s: Summary, state: Map<string, Resource>): string {
  for (const e of s.changed) e.confirmed = state.get(e.resource)?.properties[e.property]?.changes?.some((c) => c.version === s.version && c.confirmed) ?? false;
  const name = (e: Entry) => `\`${e.resource}\` \`${e.property}\`${e.confirmed ? " (in changelog)" : ""}`;
  const to = (effect: Effect) => s.changed.filter((e) => e.to === effect).sort((a, b) => Number(b.confirmed) - Number(a.confirmed)).map(name);
  return `## azurerm ${s.version}\n` +
    list("Now replaces the resource", to("replace")) + list("Now replaces in some cases", to("conditional")) + list("No longer replaces", to("update")) +
    list("New resources", s.newResources.map((n) => `\`${n}\``)) + list("Removed resources", s.removedResources.map((n) => `\`${n}\``)) +
    `\nNew properties: ${s.added.length}. Removed properties: ${s.removed.length}.\n`;
}
