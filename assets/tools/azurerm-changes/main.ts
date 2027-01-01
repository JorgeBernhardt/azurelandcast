import { el, svg } from "../../lib/dom";
import { adviseResource, countOf, type Advice, type Group } from "./advice";
import { annotate } from "./code";
import { changeMap, compare, exists, MAP_ROWS, resourcesIn, type ChangeData, type Move, type ResourceData } from "./logic";
import { adviceGroups, barsView, codeView, GROUP, GROUPS, key, link, rangePicker, saveCode, savedCode, savedView, viewPicker, type View } from "./views";

const data = JSON.parse(document.getElementById("data")!.textContent!) as ChangeData;
const { versions } = data;
const last = versions.length - 1;
const PAGE = 20;
const ROW: Record<(typeof MAP_ROWS)[number], string> = { replace: "Replaces", conditional: "Sometimes", gone: "Removed", update: "In place" };
const KIND: Record<(typeof MAP_ROWS)[number], string> = { replace: "now replace", conditional: "now replace in some cases", gone: "removed", update: "no longer replace" };
const byName = new Map(data.resources.map((r) => [r[0], r]));

const views: View[] = ["advice", "code", "bars"];
let view = savedView(views);
const shown = new Set<Group>(["edit", "careful", "easier"]);
let code = savedCode();
let limit = PAGE;
const range = rangePicker(versions, () => { limit = PAGE; render(); });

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
  const parts = MAP_ROWS.filter((r) => counts[r][x]).map((r) => `${counts[r][x]} ${KIND[r]}`);
  return [el("b", {}, versions[x]!), ` ${parts.length ? parts.join(", ") : "no changes of this kind"}`];
};
const column = (e: PointerEvent) => { const b = map.getBoundingClientRect(); return Math.min(last, Math.max(0, Math.floor(((e.clientX - b.left) / b.width) * versions.length))); };
let anchor = -1;
map.addEventListener("pointerdown", (e) => { anchor = column(e); map.setPointerCapture(e.pointerId); });
map.addEventListener("pointermove", (e) => {
  const x = column(e);
  cursor.setAttribute("x", String(x));
  readout.replaceChildren(...describe(x));
  if (anchor >= 0 && x !== anchor) { range.set(anchor, x); }
});
map.addEventListener("pointerup", () => (anchor = -1));
map.addEventListener("pointercancel", () => (anchor = -1));
map.addEventListener("pointerleave", idle);
function idle(): void { cursor.setAttribute("x", "-5"); readout.replaceChildren("A stronger color means more changes. Drag across the map to choose a range."); }

const totals = el("div", { className: "totals" });
const heading = el("h2");
const whole = el("div");
const results = el("div", { className: "impacts" });
const more = el("button", { type: "button" });
more.onclick = () => { limit = Infinity; render(); };

const groupOf = (m: Move): Group => (m.kind === "new" ? "new" : m.kind === "gone" ? "edit" : m.kind === "replace" || m.from === "update" ? "careful" : "easier");
interface Found { resource: ResourceData; advice: Advice[]; gone: boolean }
const WEIGHT: Record<Group, number> = { edit: 100, careful: 30, easier: 1, new: 0 };
const weight = (f: Found) => f.advice.reduce((n, a) => n + WEIGHT[a.group] * (a.source === "docs" ? 0.1 : 1), 0);

function find(): Found[] {
  const mine = resourcesIn(code);
  return data.resources.filter(([name]) => !mine.size || mine.has(name))
    .map((resource) => ({ resource, advice: adviseResource(data, resource, range.from, range.to), gone: exists(resource[1], resource[2], range.from) && !exists(resource[1], resource[2], range.to) }))
    .filter((f) => f.advice.length).sort((a, b) => weight(b) - weight(a) || a.resource[0].localeCompare(b.resource[0]));
}

function removedView(found: Found[]): HTMLElement[] {
  if (!found.length) return [];
  const row = ({ resource, advice: [a] }: Found) => el("li", {}, link(resource[0]), ...(a!.use.length
    ? [el("span", { className: "arrow" }, "→"), ...a!.use.flatMap((u, i) => [...(i ? [" or "] : []), byName.has(u.replace("azurerm_", "")) ? link(u.replace("azurerm_", "")) : el("code", {}, u)])]
    : [el("span", { className: "arrow" }, " "), el("small", {}, "no replacement given")]));
  return [el("details", { className: "whole", open: found.length <= 8 }, el("summary", {}, key("gone"), `${found.length} ${found.length === 1 ? "resource" : "resources"} removed`), el("ul", {}, ...found.map(row)))];
}

function render(): void {
  selection.setAttribute("x", String(range.from + 1));
  selection.setAttribute("width", String(Math.max(0, range.to - range.from)));
  const all = find();
  totals.replaceChildren(...GROUPS.map((g) => {
    const n = all.reduce((sum, f) => sum + countOf(f.advice, g), 0);
    const b = el("button", { type: "button", className: g }, el("b", {}, String(n)), el("span", {}, GROUP[g].title));
    b.setAttribute("aria-pressed", String(shown.has(g)));
    b.onclick = () => { if (!shown.delete(g)) shown.add(g); limit = PAGE; render(); totals.querySelector<HTMLElement>(`.${g}`)!.focus(); };
    return b;
  }));
  const mine = resourcesIn(code);
  found.textContent = mine.size ? `Showing only your ${mine.size} resource ${mine.size === 1 ? "type" : "types"}.` : code.trim() ? "No azurerm resources found in this text." : "";
  more.hidden = true;
  whole.replaceChildren();
  if (view === "code") {
    const hasCode = /resource\s+"azurerm_/.test(code);
    heading.textContent = hasCode ? "Your code, with the lines that change" : "Paste your code to see the lines that change";
    if (!hasCode) box.open = true;
    const cache = new Map(all.map((f) => [f.resource[0], f.advice.filter((a) => shown.has(a.group))]));
    results.replaceChildren(...(hasCode ? [codeView(annotate(code, (name) => cache.get(name) ?? []), versions)] : []));
    return;
  }
  const visible = all.map((f) => ({ ...f, advice: f.advice.filter((a) => shown.has(a.group)) })).filter((f) => f.advice.length);
  const gone = visible.filter((f) => f.gone);
  const moved = visible.filter((f) => !f.gone);
  heading.textContent = `${visible.length} ${visible.length === 1 ? "resource" : "resources"} to review`;
  whole.replaceChildren(...removedView(gone));
  const cards = moved.slice(0, limit).map((f) => {
    const moves = view === "bars" ? (compare({ versions, resources: [f.resource] }, range.from, range.to)[0]?.moves ?? []).filter((m) => shown.has(groupOf(m))) : [];
    const body = view === "advice" ? adviceGroups(f.advice, versions) : moves.length ? [barsView(moves, range.from, range.to, versions)] : [el("p", {}, "Only new defaults or rules. See “What to do”.")];
    return el("article", { className: view }, el("h3", {}, link(f.resource[0])), el("div", {}, ...body));
  });
  results.replaceChildren(...cards);
  if (!visible.length) results.append(el("p", {}, range.from === range.to ? "Choose two different versions." : "Nothing to review with these filters."));
  more.hidden = moved.length <= limit;
  more.textContent = `Show all ${moved.length}`;
}

const paste = el("textarea", { id: "mine", rows: 6, spellcheck: false, value: code, placeholder: 'resource "azurerm_storage_account" "logs" { … }' });
const found = el("p", { className: "status" });
found.setAttribute("role", "status");
paste.oninput = () => { code = paste.value; saveCode(code); limit = PAGE; render(); };
const box = el("details", {}, el("summary", {}, "Show only what I use"), el("label", { htmlFor: "mine" }, "Paste your Terraform code, or the output of terraform state list. It never leaves your browser."), paste, found);
box.open = code.trim() !== "";

const search = el("input", { type: "search", id: "search", placeholder: "storage_account", autocomplete: "off", spellcheck: false });
search.setAttribute("list", "names");
const go = el("form", { className: "find" }, el("label", { htmlFor: "search" }, "Go to a resource"), search,
  el("datalist", { id: "names" }, ...data.resources.map(([name]) => el("option", { value: `azurerm_${name}` }))), el("button", { type: "submit" }, "Open"));
const missing = el("p", { className: "warning", hidden: true });
missing.setAttribute("role", "alert");
go.onsubmit = (e) => {
  e.preventDefault();
  const name = search.value.trim().replace(/^azurerm_/, "");
  if (data.resources.some(([n]) => n === name)) location.href = `/azurerm/${name}/${location.hash}`;
  else { missing.textContent = `There is no resource called azurerm_${name}.`; missing.hidden = false; }
};

idle();
document.getElementById("tool")!.replaceChildren(
  range.element,
  el("div", { className: "map" }, el("div", { className: "rows" }, ...MAP_ROWS.map((r) => el("span", {}, key(r), ROW[r]))), map as unknown as HTMLElement,
    el("div", { className: "ends" }, el("span", {}, versions[0]!), el("span", {}, versions[last]!))),
  readout, totals, viewPicker(views, view, (v) => { view = v; limit = PAGE; render(); }), box,
  heading, whole, results, more, go, missing,
);
render();
