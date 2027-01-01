/** Turns one parsed snapshot per provider version into a history per resource. */
import type { Effect, ParsedDoc } from "./parse.ts";

/** confirmed: the provider changelog reports it. Otherwise it may just be a correction of the docs. */
export interface Change { version: string; from: Effect; to: Effect; confirmed: boolean }
export interface Property { effect: Effect; since?: string; removed?: string; changes?: Change[]; /** Versions whose changelog talks about replacement while the docs stayed the same. */ changelog?: string[] }
export interface Resource { name: string; since?: string; removed?: string; properties: Record<string, Property> }
export interface Entry { resource: string; property: string; from?: Effect; to?: Effect; confirmed?: boolean }
export interface Summary { version: string; newResources: string[]; removedResources: string[]; added: Entry[]; removed: Entry[]; changed: Entry[] }

export const parseVersion = (v: string) => v.replace(/^v/, "").split(".").map(Number) as [number, number, number];
export function compareVersions(a: string, b: string): number {
  const [x, y] = [parseVersion(a), parseVersion(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** The lines of one version in CHANGELOG.md, grouped by the resource they mention. */
export function changelogOf(markdown: string, version: string): Map<string, string> {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`## ${version} `) || l.trim() === `## ${version}`);
  const byResource = new Map<string, string>();
  if (start < 0) return byResource;
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith("## ")) break;
    for (const [, name] of line.matchAll(/`(azurerm_[a-z0-9_]+)`/g)) byResource.set(name!, `${byResource.get(name!) ?? ""}\n${line}`);
  }
  return byResource;
}

const REPLACES = /forcenew|force new|forces? (?:a|the) new|forces? (?:re-?creation|replacement)|re-?creat/i;
const IN_PLACE = /updat|in-place|no longer|without re-?creat|remov\w+ (?:the )?`?forcenew/i;

/** Does a changelog line about this property report a change to this effect? */
function reported(changelog: Map<string, string>, resource: string, property: string, to?: Effect): boolean {
  const leaf = property.split(".").at(-1)!;
  const mentions = new RegExp("(?:`|\\.)" + leaf + "`");
  return (changelog.get(resource) ?? "").split("\n").some((l) => mentions.test(l) &&
    (to === undefined ? REPLACES.test(l) : to === "replace" ? REPLACES.test(l) : to === "update" ? IN_PLACE.test(l) : REPLACES.test(l) || IN_PLACE.test(l)));
}

/** Applies one version on top of the state. `baseline`: first version, nothing counts as new. */
export function applyVersion(state: Map<string, Resource>, docs: ParsedDoc[], version: string, changelog: Map<string, string>, baseline: boolean): Summary {
  const out: Summary = { version, newResources: [], removedResources: [], added: [], removed: [], changed: [] };
  const seen = new Set(docs.map((d) => d.name));
  for (const doc of docs) {
    let r = state.get(doc.name);
    if (!r || r.removed) {
      r = { name: doc.name, ...(baseline ? {} : { since: version }), properties: {} };
      for (const [k, effect] of Object.entries(doc.properties)) r.properties[k] = { effect };
      state.set(doc.name, r);
      if (!baseline) out.newResources.push(doc.name);
      continue;
    }
    for (const [k, effect] of Object.entries(doc.properties)) {
      const p = r.properties[k];
      if (!p || p.removed) {
        r.properties[k] = { ...(p?.changes ? { changes: p.changes } : {}), effect, since: version };
        out.added.push({ resource: r.name, property: k, to: effect });
      } else if (p.effect !== effect) {
        const confirmed = reported(changelog, r.name, k, effect);
        (p.changes ??= []).push({ version, from: p.effect, to: effect, confirmed });
        out.changed.push({ resource: r.name, property: k, from: p.effect, to: effect, confirmed });
        p.effect = effect;
      } else if (reported(changelog, r.name, k)) (p.changelog ??= []).push(version);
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

export function renderSummary(s: Summary): string {
  const name = (e: Entry) => `\`${e.resource}\` \`${e.property}\`${e.confirmed ? " (in changelog)" : ""}`;
  const to = (effect: Effect) => s.changed.filter((e) => e.to === effect).sort((a, b) => Number(b.confirmed) - Number(a.confirmed)).map(name);
  return `## azurerm ${s.version}\n` +
    list("Now replaces the resource", to("replace")) + list("Now replaces in some cases", to("conditional")) + list("No longer replaces", to("update")) +
    list("New resources", s.newResources.map((n) => `\`${n}\``)) + list("Removed resources", s.removedResources.map((n) => `\`${n}\``)) +
    `\nNew properties: ${s.added.length}. Removed properties: ${s.removed.length}.\n`;
}
