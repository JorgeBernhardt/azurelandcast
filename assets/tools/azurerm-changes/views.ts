/** The ways to look at the same changes. Each returns elements; none keeps state. */
import { el, svg } from "../../lib/dom";
import { adviseResource, countOf, headline, type Advice, type Group } from "./advice";
import { annotate, sampleCode, type CodeLine } from "./code";
import { compare, effectAt, exists, type ChangeData, type Effect, type Move, type ResourceData } from "./logic";

export const VIEWS = { advice: "What to do", code: "In my code", versions: "By version", bars: "Bars", map: "Map" } as const;
export type View = keyof typeof VIEWS;
export const EFFECT: Record<Effect, string> = { replace: "Replaces", conditional: "Sometimes replaces", update: "In place" };
export const GROUP: Record<Group, { title: string; hint: string }> = {
  edit: { title: "Change your code", hint: "Before you upgrade" },
  careful: { title: "Be careful", hint: "New defaults, or changes that can recreate the resource" },
  easier: { title: "Easier than before", hint: "Fewer changes recreate the resource" },
  new: { title: "New", hint: "Nothing to do" },
};
export const GROUPS = ["edit", "careful", "easier", "new"] as const;
const REPO = "https://github.com/hashicorp/terraform-provider-azurerm";

export const key = (kind: string) => el("i", { className: `key ${kind}` });
export const link = (name: string) => el("a", { href: `/azurerm/${name}/${location.hash}` }, `azurerm_${name}`);
/** `code` in backticks becomes <code>; the rest stays as text. */
const prose = (text: string) => text.split(/`([^`]+)`/).map((part, i, all) => (i % 2 ? el("code", {}, part) : i < all.length - 1 && /[a-z]$/i.test(part) ? `${part} ` : part));
const parentOf = (path: string) => path.slice(0, path.lastIndexOf(".") + 1);
const sentence = (text: string) => { const t = text.charAt(0).toUpperCase() + text.slice(1); return /[.!?]$/.test(t) ? t : `${t}.`; };

function source(a: Advice, versions: string[]): HTMLElement {
  const v = versions[a.version]!;
  const major = v.split(".")[0];
  if (a.source === "guide") return el("small", {}, `${v}, `, el("a", { href: `https://registry.terraform.io/providers/hashicorp/azurerm/latest/docs/guides/${major}.0-upgrade-guide` }, "upgrade guide"));
  if (a.source === "changelog") return el("small", {}, `${v}, `, a.issue ? el("a", { href: `${REPO}/issues/${a.issue}` }, `changelog #${a.issue}`) : "changelog");
  return el("small", {}, `${v}, docs only`);
}
/** A property with its blocks in a quieter tone, and its replacement without repeating them. */
function titleView(a: Advice): HTMLElement {
  const title = el("p", { className: "what" });
  const parent = parentOf(a.path);
  if (a.path) title.append(el("code", {}, el("span", { className: "blocks" }, parent), el("span", { className: a.use.length ? "was" : "" }, a.path.slice(parent.length))));
  if (a.use.length) title.append(el("span", { className: "arrow" }, a.path ? "→" : "Use "), ...a.use.flatMap((u, i) => [...(i ? [" or "] : []), el("code", {}, parent && u.startsWith(parent) ? u.slice(parent.length) : u)]));
  return title;
}
/** When the title already says "a → b", the long sentence of the guide adds nothing. */
function textOf(a: Advice): string {
  const oneSentence = !/\.\s+[A-Z]/.test(a.text);
  if (a.source === "guide" && a.use.length && oneSentence && /\b(?:removed|renamed|superseded)\b/i.test(a.text)) return a.renamed ? "Renamed" : a.path ? "Removed: use the new one" : "Removed";
  return a.text;
}
function notesOf(a: Advice, versions: string[]): HTMLElement[] {
  const step = a.to && a.group !== "new" ? [el("p", { className: "step" }, ...(a.from ? [key(a.from), EFFECT[a.from], el("span", { className: "arrow" }, "→")] : []), key(a.to), EFFECT[a.to])] : [];
  return [...step, el("p", {}, ...prose(sentence(textOf(a))), " ", source(a, versions))];
}
const adviceView = (a: Advice, versions: string[]) => el("li", {}, titleView(a), ...notesOf(a, versions));

/** What to do: grouped by action. `compact` leaves out the headings that a list of resources repeats. */
export function adviceGroups(advice: Advice[], versions: string[]): HTMLElement[] {
  return GROUPS.filter((g) => advice.some((a) => a.group === g)).map((g) => {
    const items = advice.filter((a) => a.group === g);
    // Everything about one property goes together.
    const byPath = new Map<string, Advice[]>();
    // Nobody explains these: one list says as much as one line each.
    const silent = items.filter((a) => a.group === "edit" && a.source === "docs" && !a.use.length && a.path);
    for (const item of items.filter((a) => !silent.includes(a))) byPath.set(item.path, [...(byPath.get(item.path) ?? []), item]);
    const body = g === "new"
      ? el("p", { className: "fresh" }, ...items.flatMap((a, i) => [...(i ? [", "] : []), el("code", { title: `Since ${versions[a.version]}` }, a.path)]))
      : el("ul", {}, ...[...byPath.values()].map((same) => el("li", {}, titleView(same[0]!), ...same.flatMap((a) => notesOf(a, versions)))),
        ...(silent.length ? [el("li", {}, el("p", {}, `No longer in the docs, without an explanation: `, ...silent.flatMap((a, i) => [...(i ? [", "] : []), el("code", { title: `Since ${versions[a.version]}` }, a.path)]), ". ", el("small", {}, "docs only")))] : []));
    return el("section", { className: `group ${g}` }, el("header", {}, el("b", {}, String(countOf(advice, g))), el("h3", {}, GROUP[g].title), el("p", {}, GROUP[g].hint)), body);
  });
}

function bar(steps: { start: number; end: number; effect: Effect }[], from: number, to: number, versions: string[]): SVGSVGElement {
  const span = to - from + 1;
  const node = svg("svg", { class: "bar", viewBox: `0 0 ${span} 10`, preserveAspectRatio: "none", "aria-hidden": "true" }, svg("rect", { class: "track", y: 4.6, width: span, height: 0.8 }));
  for (const b of steps) {
    const half = b.effect === "conditional";
    const title = svg("title");
    title.textContent = `${EFFECT[b.effect]}, ${versions[b.start]} to ${versions[b.end - 1]}`;
    node.append(svg("rect", { class: b.effect, x: b.start - from, y: half ? 5 : 0, width: b.end - b.start, height: half ? 5 : 10 }, title));
  }
  return node;
}
export function barsView(moves: Move[], from: number, to: number, versions: string[]): HTMLElement {
  return el("ul", { className: "bars" }, ...moves.map((m) => {
    const step = el("p", { className: "step" });
    if (m.from) step.append(key(m.from), EFFECT[m.from], el("span", { className: "arrow" }, "→"));
    if (m.kind === "gone") step.append(key("gone"), "Removed"); else step.append(...(m.from ? [] : ["New, "]), key(m.to!), EFFECT[m.to!]);
    step.append(` ${versions[m.version]}`);
    return el("li", {}, el("code", {}, m.property), bar(m.bars, from, to, versions), step);
  }));
}

/** Every version with something to say about the resource, in order. */
function versionsView(data: ChangeData, resource: ResourceData, advice: Advice[], from: number, to: number): HTMLElement {
  const log = resource[4].filter(([v]) => v > from && v <= to);
  const list = el("ol", { className: "stops" });
  const stop = (v: number, mark: string, ...body: HTMLElement[]) => list.append(el("li", { className: mark }, el("b", {}, data.versions[v]!), el("div", {}, ...body)));
  stop(from, "edge", el("p", {}, "You are here"));
  for (let v = from + 1; v <= to; v++) {
    const here = advice.filter((a) => a.version === v);
    const told = new Set(here.map((a) => a.text));
    const other = log.filter((l) => l[0] === v && !told.has(l[1]));
    if (!here.length && !other.some((l) => !l[3])) {
      if (!other.length && v !== to) continue;
      if (v !== to) { stop(v, "minor", fixes(other)); continue; }
    }
    const main = here.filter((a) => a.group !== "new");
    const fresh = here.filter((a) => a.group === "new");
    const body: HTMLElement[] = [];
    if (main.length) body.push(el("ul", {}, ...main.map((a) => adviceView(a, data.versions))));
    if (fresh.length) body.push(el("p", {}, "New: ", ...fresh.flatMap((a, i) => [...(i ? [", "] : []), el("code", {}, a.path)])));
    for (const [, text, issue] of other.filter((l) => !l[3])) body.push(el("p", {}, ...prose(sentence(text)), ...(issue ? [" ", el("small", {}, el("a", { href: `${REPO}/issues/${issue}` }, `#${issue}`))] : [])));
    const repairs = other.filter((l) => l[3]);
    if (repairs.length) body.push(fixes(repairs));
    if (v === to) body.push(el("p", {}, "You arrive"));
    stop(v, v === to && !here.length ? "edge" : GROUPS.find((g) => here.some((a) => a.group === g)) ?? "minor", ...body);
  }
  return list;
}
const fixes = (lines: ResourceData[4]) =>
  el("details", {}, el("summary", {}, `${lines.length} ${lines.length === 1 ? "fix" : "fixes"}`), el("ul", {}, ...lines.map(([, text]) => el("li", {}, ...prose(sentence(text))))));

/** One square per property in the destination version, by block. */
function mapView(data: ChangeData, resource: ResourceData, advice: Advice[], from: number, to: number): HTMLElement {
  const changed = new Set(compare({ versions: data.versions, resources: [resource] }, from, to)[0]?.moves.map((m) => m.property));
  const blocks = new Map<string, { name: string; effect: Effect; changed: boolean }[]>();
  for (const [name, since, removed, steps] of resource[3]) {
    if (!exists(since, removed, to)) continue;
    const at = name.lastIndexOf(".");
    const block = at < 0 ? "" : name.slice(0, at);
    const noted = advice.some((a) => a.group !== "new" && (a.path === name || (a.path.includes(".") && name.endsWith(a.path.split(".").slice(-2).join(".")))));
    blocks.set(block, [...(blocks.get(block) ?? []), { name, effect: effectAt(steps, to), changed: changed.has(name) || noted }]);
  }
  const order: Record<Effect, number> = { replace: 0, conditional: 1, update: 2 };
  const count = (b: { changed: boolean }[]) => b.filter((p) => p.changed).length;
  const sorted = [...blocks].sort(([, a], [, b]) => count(b) - count(a) || b.length - a.length);
  const plot = ([name, properties]: (typeof sorted)[number]) => {
    const squares = el("ul", {}, ...properties.sort((a, b) => Number(b.changed) - Number(a.changed) || order[a.effect] - order[b.effect]).map((p) => {
      const text = `${p.name}: ${EFFECT[p.effect].toLowerCase()}${p.changed ? ", changed" : ""}`;
      const square = el("li", { className: p.changed ? "changed" : "", title: text }, key(p.effect));
      square.setAttribute("aria-label", text);
      return square;
    }));
    const names = properties.filter((p) => p.changed).map((p) => p.name.split(".").at(-1)!);
    return el("section", {}, el("h3", {}, el("code", {}, name || "Top level"), el("span", {}, String(properties.length))), squares, ...(names.length ? [el("p", {}, names.join(", "))] : []));
  };
  const quiet = sorted.filter(([, p]) => !count(p));
  return el("div", { className: "plots" },
    el("p", { className: "legend" }, el("span", {}, key("replace"), "Replaces"), el("span", {}, key("conditional"), "Sometimes"), el("span", {}, key("update"), "In place"), el("span", { className: "ring" }, el("i", {}), "Changed or new")),
    el("div", {}, ...sorted.filter(([, p]) => count(p)).map(plot)),
    ...(quiet.length ? [el("details", {}, el("summary", {}, `${quiet.length} ${quiet.length === 1 ? "block" : "blocks"} without changes`), el("div", {}, ...quiet.map(plot)))] : []));
}

const MARK: Record<Group, string> = { edit: "edit", careful: "careful", easier: "easier", new: "minor" };
export function codeView(lines: CodeLine[], versions: string[]): HTMLElement {
  const body = el("div", { className: "marked" });
  for (const line of lines) {
    const row = el("div", { className: `line ${line.state}${line.notes.length ? ` ${MARK[line.notes[0]!.group]}` : ""}` },
      el("span", { className: "sign" }, line.state === "old" ? "−" : line.state === "new" ? "+" : ""), el("code", {}, line.text || " "));
    if (line.notes.length) row.append(el("div", { className: "notes" }, ...line.notes.map((a) => el("p", {}, el("b", {}, a.whenMissing === "required" ? `Add ${a.path}` : a.whenMissing === "default" ? `You do not set ${a.path}` : GROUP[a.group].title), el("br"), ...prose(sentence(a.use.length && textOf(a) !== a.text ? `${a.renamed ? "Renamed to" : "Removed: use"} ${a.use.map((u) => `\`${parentOf(a.path) && u.startsWith(parentOf(a.path)) ? u.slice(parentOf(a.path).length) : u}\``).join(" or ")}` : a.text)), " ", source(a, versions)))));
    body.append(row);
  }
  return body;
}

export interface Context { data: ChangeData; from: number; to: number; code: string }
/** One resource in the chosen view. */
export function resourceView(view: View, resource: ResourceData, { data, from, to, code }: Context): HTMLElement[] {
  const advice = adviseResource(data, resource, from, to);
  const title = el("h2", {}, headline(advice));
  if (view === "versions") return [title, versionsView(data, resource, advice, from, to)];
  if (view === "map") return [title, mapView(data, resource, advice, from, to)];
  if (view === "bars") {
    const moves = compare({ versions: data.versions, resources: [resource] }, from, to)[0]?.moves ?? [];
    return [title, moves.length ? barsView(moves, from, to, data.versions) : el("p", {}, "No property changes between these versions.")];
  }
  if (view === "code") {
    const own = code.includes(`"azurerm_${resource[0]}"`);
    const lines = annotate(own ? code : sampleCode(resource[0], advice), (name) => (name === resource[0] ? advice : []));
    return [title, el("p", {}, own ? "Your code, with the lines that change." : "An example with only the properties that change. Paste your code to see your own lines."), codeView(lines, data.versions)];
  }
  return [title, ...adviceGroups(advice, data.versions)];
}

/** The view buttons. The choice is remembered for every page of the explorer. */
export function viewPicker(views: View[], current: View, choose: (v: View) => void): HTMLElement {
  const group = el("div", { className: "views" });
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "View");
  for (const v of views) {
    const b = el("button", { type: "button" }, VIEWS[v]);
    b.setAttribute("aria-pressed", String(v === current));
    b.onclick = () => { for (const other of group.children) other.setAttribute("aria-pressed", String(other === b)); try { localStorage.setItem("azurerm-view", v); } catch { /* only for this page */ } choose(v); };
    group.append(b);
  }
  return group;
}
export function savedView(views: View[]): View {
  let v: string | null = new URLSearchParams(location.hash.slice(1)).get("view");
  try { v ??= localStorage.getItem("azurerm-view"); } catch { /* use the default */ }
  return views.includes(v as View) ? (v as View) : "advice";
}
/** Code is shared between pages of this tab only, and never leaves the browser. */
export const savedCode = () => { try { return sessionStorage.getItem("azurerm-code") ?? ""; } catch { return ""; } };
export const saveCode = (code: string) => { try { sessionStorage.setItem("azurerm-code", code); } catch { /* only for this page */ } };

/** From and To menus, kept in the address so a comparison can be shared. */
/** The two versions, as a boarding pass. */
export function rangePicker(versions: string[], changed: () => void, passenger = "azurerm") {
  const last = versions.length - 1;
  const params = new URLSearchParams(location.hash.slice(1));
  const pick = (name: string, other: number) => { const i = versions.indexOf(params.get(name) ?? ""); return i < 0 ? other : i; };
  const menu = (id: string) => el("select", { id }, ...versions.toReversed().map((v) => el("option", { value: String(versions.indexOf(v)) }, v)));
  const [a, b] = [menu("from"), menu("to")];
  const distance = el("b");
  const unit = el("span");
  const major = Number(versions[last]!.split(".")[0]);
  const range = { from: 0, to: 0, set, element: el("section", { className: "ticket" },
    el("header", {}, el("b", {}, "Boarding pass"), el("span", {}, passenger)),
    el("div", { className: "leg" }, el("div", {}, el("label", { htmlFor: "from" }, "From"), a), el("div", { className: "way" }), el("div", {}, el("label", { htmlFor: "to" }, "To"), b)),
    el("p", { className: "stub" }, distance, unit)) };
  function set(x: number, y: number, silent = false): void {
    [range.from, range.to] = x < y ? [x, y] : [y, x];
    a.value = String(range.from);
    b.value = String(range.to);
    distance.textContent = String(range.to - range.from);
    unit.textContent = range.to - range.from === 1 ? "release away" : "releases away";
    if (silent) return;
    history.replaceState(null, "", `#from=${versions[range.from]}&to=${versions[range.to]}`);
    changed();
  }
  a.onchange = b.onchange = () => set(Number(a.value), Number(b.value));
  set(pick("from", versions.findLastIndex((v) => Number(v.split(".")[0]) < major)), pick("to", last), true);
  return range;
}
