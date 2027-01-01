import { el, svg } from "../../lib/dom";
import { changeMap, compare, MAP_ROWS, resourcesIn, tally, type ChangeData, type Effect, type Impact, type Kind, type Move } from "./logic";

const data = JSON.parse(document.getElementById("data")!.textContent!) as ChangeData;
const { versions } = data;
const last = versions.length - 1;
const PAGE = 30;
const EFFECT: Record<Effect, string> = { replace: "Replaces", conditional: "Sometimes replaces", update: "In place" };
const KIND: Record<Kind, string> = { replace: "Now replaces", conditional: "Now replaces in some cases", gone: "Removed", update: "No longer replaces", new: "New" };
const ROW: Record<(typeof MAP_ROWS)[number], string> = { replace: "Replaces", conditional: "Sometimes", gone: "Removed", update: "In place" };

let from = versions.findLastIndex((v) => v.startsWith("4."));
let to = last;
const shown = new Set<Kind>(["replace", "conditional", "gone", "update"]);
let mine = new Set<string>();
let limit = PAGE;

const fromHash = new URLSearchParams(location.hash.slice(1));
const pick = (key: string, other: number) => { const i = versions.indexOf(fromHash.get(key) ?? ""); return i < 0 ? other : i; };
[from, to] = [pick("from", from), pick("to", to)].sort((a, b) => a - b) as [number, number];

const key = (kind: string) => el("i", { className: `key ${kind}` });
const versionSelect = (id: string) => el("select", { id }, ...versions.toReversed().map((v) => el("option", { value: String(versions.indexOf(v)) }, v)));
const fromSelect = versionSelect("from");
const toSelect = versionSelect("to");

// The map: one column per version, one row per kind of change. Drag across it to choose the range.
const counts = changeMap(data);
const H = 30;
const level = (n: number) => (n > 29 ? 4 : n > 9 ? 3 : n > 2 ? 2 : 1);
const selection = svg("rect", { class: "selection", y: 0, height: MAP_ROWS.length * H });
const cursor = svg("rect", { class: "cursor", y: 0, width: 1, height: MAP_ROWS.length * H });
const map = svg("svg", { viewBox: `0 0 ${versions.length} ${MAP_ROWS.length * H}`, preserveAspectRatio: "none", role: "img", "aria-label": "Changes in each provider version. Use the From and To menus to choose the range." }, selection);
MAP_ROWS.forEach((row, y) => counts[row].forEach((n, x) => {
  map.append(svg("rect", { class: n ? `cell ${row} l${level(n)}` : "cell", x: x + 0.1, y: y * H + 2, width: 0.8, height: H - 4 }));
}));
versions.forEach((v, x) => { if (x && v.endsWith(".0.0")) map.append(svg("rect", { class: "major", x: x - 0.06, y: 0, width: 0.12, height: MAP_ROWS.length * H })); });
map.append(cursor);
const readout = el("p", { className: "readout" });
const describe = (x: number) => {
  const parts = MAP_ROWS.filter((r) => counts[r][x]).map((r) => `${counts[r][x]} ${KIND[r].toLowerCase()}`);
  return [el("b", {}, versions[x]!), ` ${parts.length ? parts.join(", ") : "no changes of this kind"}`];
};
const column = (e: PointerEvent) => { const b = map.getBoundingClientRect(); return Math.min(last, Math.max(0, Math.floor(((e.clientX - b.left) / b.width) * versions.length))); };
let anchor = -1;
map.addEventListener("pointerdown", (e) => { anchor = column(e); map.setPointerCapture(e.pointerId); });
map.addEventListener("pointermove", (e) => {
  const x = column(e);
  cursor.setAttribute("x", String(x));
  readout.replaceChildren(...describe(x));
  if (anchor >= 0 && x !== anchor) { [from, to] = x < anchor ? [x, anchor] : [anchor, x]; changed(); }
});
map.addEventListener("pointerup", () => (anchor = -1));
map.addEventListener("pointercancel", () => (anchor = -1));
map.addEventListener("pointerleave", idle);
function idle(): void { cursor.setAttribute("x", "-5"); readout.replaceChildren("A stronger color means more changes. Drag across the map to choose a range."); }

const totals = el("div", { className: "totals" });
const whole = el("div");
const results = el("div", { className: "impacts" });
const heading = el("h2");
const more = el("button", { type: "button" });
more.onclick = () => { limit = Infinity; render(); };

/** The property across the chosen versions: the same bars as on the resource pages. */
function lane(m: Move): SVGSVGElement {
  const span = to - from + 1;
  const node = svg("svg", { viewBox: `0 0 ${span} 10`, preserveAspectRatio: "none", "aria-hidden": "true" }, svg("rect", { class: "track", y: 4.6, width: span, height: 0.8 }));
  for (const b of m.bars) {
    const half = b.effect === "conditional";
    const title = svg("title");
    title.textContent = `${EFFECT[b.effect]}, ${versions[b.start]} to ${versions[b.end - 1]}`;
    node.append(svg("rect", { class: b.effect, x: b.start - from, y: half ? 5 : 0, width: b.end - b.start, height: half ? 5 : 10 }, title));
  }
  return node;
}
function moveView(m: Move): HTMLElement {
  const step = el("span", { className: "step" });
  if (m.from) step.append(key(m.from), EFFECT[m.from], el("span", { className: "arrow" }, "→"));
  if (m.kind === "gone") step.append(key("gone"), "Removed"); else step.append(key(m.to!), EFFECT[m.to!]);
  if (!m.confirmed) step.append(" ", el("small", { title: "The provider changelog does not mention it: it may only be a correction of the docs." }, "docs only"));
  return el("li", { className: m.kind }, el("code", {}, m.property), lane(m), step);
}
const link = (name: string) => el("a", { href: `/azurerm/${name}/` }, `azurerm_${name}`);
const impactView = (i: Impact) => el("article", {}, el("h3", {}, link(i.resource)), el("ul", {}, ...i.moves.map(moveView)));
/** Whole resources that come or go: only the names matter. */
function wholeView(kind: "gone" | "new", impacts: Impact[]): HTMLElement[] {
  const names = impacts.filter((i) => i.kind === kind).map((i) => el("li", {}, link(i.resource)));
  if (!names.length) return [];
  return [el("details", { className: `whole ${kind}`, open: names.length <= 40 }, el("summary", {}, key(kind), `${names.length} ${names.length === 1 ? "resource" : "resources"} ${kind === "gone" ? "removed" : "added"}`), el("ul", {}, ...names))];
}

function render(): void {
  fromSelect.value = String(from);
  toSelect.value = String(to);
  selection.setAttribute("x", String(from + 1));
  selection.setAttribute("width", String(Math.max(0, to - from)));
  const all = compare(data, from, to).filter((i) => !mine.size || mine.has(i.resource));
  const n = tally(all);
  totals.replaceChildren(...(["replace", "conditional", "gone", "update", "new"] as const).map((kind) => {
    const b = el("button", { type: "button", className: kind }, el("b", {}, String(n[kind])), el("span", {}, key(kind), KIND[kind]));
    b.setAttribute("aria-pressed", String(shown.has(kind)));
    b.onclick = () => { if (!shown.delete(kind)) shown.add(kind); limit = PAGE; render(); totals.querySelector<HTMLElement>(`.${kind}`)!.focus(); };
    return b;
  }));
  const visible = all.map((i) => ({ ...i, moves: i.moves.filter((m) => shown.has(m.kind)) })).filter((i) => (i.kind ? shown.has(i.kind) : i.moves.length));
  const moved = visible.filter((i) => !i.kind);
  heading.textContent = `${visible.length} ${visible.length === 1 ? "resource" : "resources"} to review`;
  whole.replaceChildren(...wholeView("gone", visible), ...wholeView("new", visible));
  results.replaceChildren(...moved.slice(0, limit).map(impactView));
  if (!visible.length) results.append(el("p", {}, from === to ? "Choose two different versions." : "Nothing to review with these filters."));
  more.hidden = moved.length <= limit;
  more.textContent = `Show all ${moved.length}`;
}
function changed(): void {
  limit = PAGE;
  history.replaceState(null, "", `#from=${versions[from]}&to=${versions[to]}`);
  render();
}
const choose = () => { [from, to] = [Number(fromSelect.value), Number(toSelect.value)].sort((a, b) => a - b) as [number, number]; changed(); };
fromSelect.onchange = choose;
toSelect.onchange = choose;

const paste = el("textarea", { id: "mine", rows: 4, spellcheck: false, placeholder: 'resource "azurerm_storage_account" "logs" { … }' });
const found = el("p", { className: "status" });
found.setAttribute("role", "status");
paste.oninput = () => {
  mine = resourcesIn(paste.value);
  found.textContent = mine.size ? `Showing only your ${mine.size} resource types.` : paste.value.trim() ? "No azurerm resources found in this text." : "";
  limit = PAGE;
  render();
};
const search = el("input", { type: "search", id: "search", placeholder: "storage_account", autocomplete: "off", spellcheck: false });
search.setAttribute("list", "names");
const go = el("form", { className: "find" }, el("label", { htmlFor: "search" }, "Go to a resource"), search,
  el("datalist", { id: "names" }, ...data.resources.map(([name]) => el("option", { value: `azurerm_${name}` }))), el("button", { type: "submit" }, "Open"));
const missing = el("p", { className: "warning", hidden: true });
missing.setAttribute("role", "alert");
go.onsubmit = (e) => {
  e.preventDefault();
  const name = search.value.trim().replace(/^azurerm_/, "");
  if (data.resources.some(([n]) => n === name)) location.href = `/azurerm/${name}/`;
  else { missing.textContent = `There is no resource called azurerm_${name}.`; missing.hidden = false; }
};

idle();
document.getElementById("tool")!.replaceChildren(
  el("div", { className: "range" }, el("label", { htmlFor: "from" }, "I am on"), fromSelect, el("label", { htmlFor: "to" }, "I am going to"), toSelect),
  el("div", { className: "map" }, el("div", { className: "rows" }, ...MAP_ROWS.map((r) => el("span", {}, key(r), ROW[r]))), map as unknown as HTMLElement,
    el("div", { className: "ends" }, el("span", {}, versions[0]!), el("span", {}, versions[last]!))),
  readout, totals,
  el("details", {}, el("summary", {}, "Show only the resources I use"), el("label", { htmlFor: "mine" }, "Paste your Terraform code or the output of terraform state list"), paste, found),
  heading, whole, results, more, go, missing,
);
render();
