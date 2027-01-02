import { el, svg } from "../../lib/dom";
import { adviseResource, countOf, GROUPS, perRelease, type Advice, type Group } from "./advice";
import { annotate } from "./code";
import { exists, wanted, type ChangeData, type ResourceData } from "./logic";
import { breaks, changes, codeView, GROUP, line, link, mark, rangePicker, saveCode, savedCode, savedView, viewPicker } from "./views";

const data = JSON.parse(document.getElementById("data")!.textContent!) as ChangeData;
const { versions } = data;
const last = versions.length - 1;
const PAGE = 15;
const byName = new Set(data.resources.map((r) => r[0]));
const counts = perRelease(data);

let view = savedView();
let text = savedCode();
let limit = PAGE;
const WORK: Group[] = ["edit", "careful"];
let shown = new Set<Group>(WORK);
let chosen = false; // Until the reader chooses, we show what needs work, or the rest when nothing does.
const open = new Set<string>();
const range = rangePicker(versions, () => { limit = PAGE; render(); });

// One column per release. Drag across them to choose the range.
const CAP = 60; // A major release has hundreds: its column is cut, and says how many.
const [TOP, HEIGHT, LEFT] = [26, 130, 28];
const drawing = el("div", { className: "drawing" });
const readout = el("p", { className: "readout" });
function say(i?: number): void {
  if (i === undefined) return readout.replaceChildren("Drag across the releases to choose a range.");
  const parts = GROUPS.filter((g) => counts[g][i]).map((g) => `${counts[g][i]} ${GROUP[g].title.toLowerCase()}`);
  readout.replaceChildren(el("b", {}, versions[i]!), ` ${parts.join(", ") || "nothing to do"}`);
}
function drawReleases(): void {
  const width = Math.max(280, drawing.clientWidth);
  const step = (width - LEFT) / versions.length;
  const base = TOP + HEIGHT;
  const at = (i: number) => LEFT + i * step;
  const node = svg("svg", { class: "releases", width, height: base + 26, viewBox: `0 0 ${width} ${base + 26}`, role: "img", "aria-label": "Changes in each azurerm release. Use the From and To menus to choose the range." });
  const label = (x: number, y: number, value: string, anchor = "middle", name = "") => { const t = svg("text", { x, y, class: name, "text-anchor": anchor }); t.textContent = value; node.append(t); };
  const selection = svg("rect", { class: "selection", x: at(range.from + 1), y: 0, width: (range.to - range.from) * step, height: base });
  node.append(selection);
  for (const n of [0, 20, 40]) {
    const y = base - (n / CAP) * HEIGHT;
    node.append(svg("line", { class: "grid", x1: LEFT, x2: width, y1: y, y2: y }));
    label(LEFT - 6, y + 4, String(n), "end");
  }
  versions.forEach((v, i) => {
    const parts = GROUPS.filter((g) => shown.has(g) && counts[g][i]).map((g) => [g, counts[g][i]!] as const);
    const total = parts.reduce((n, [, k]) => n + k, 0);
    let y = base;
    for (const [g, n] of parts) {
      const height = (n / Math.max(CAP, total)) * HEIGHT;
      y -= height;
      node.append(svg("rect", { class: `column ${g}`, x: at(i) + step * 0.12, y, width: step * 0.76, height: Math.max(1, height - (parts.length > 1 ? 1 : 0)) }));
    }
    const middle = at(i) + step / 2;
    if (total > CAP) { node.append(svg("path", { class: "cut", d: `M${at(i) - 2} ${TOP + 16}l${step + 4} -6v4l${-step - 4} 6z` })); label(middle, TOP - 8, String(total), "middle", "count"); }
    if (i === last) label(width, base + 18, v, "end");
    else if (v.endsWith(".0.0") && width - at(i) > 80) label(Math.max(middle, LEFT + 14), base + 18, v);
  });
  const cursor = svg("rect", { class: "cursor", x: -99, y: 0, width: step, height: base });
  node.append(cursor);
  const column = (e: PointerEvent) => Math.min(last, Math.max(0, Math.floor((e.clientX - node.getBoundingClientRect().left - LEFT) / step)));
  let anchor = -1;
  node.onpointerdown = (e) => { anchor = column(e); node.setPointerCapture(e.pointerId); };
  node.onpointermove = (e) => {
    const i = column(e);
    cursor.setAttribute("x", String(at(i)));
    say(i);
    if (anchor < 0 || i === anchor) return;
    selection.setAttribute("x", String(at(Math.min(anchor, i))));
    selection.setAttribute("width", String((Math.abs(i - anchor) + 1) * step));
  };
  // The first column chosen is a release to arrive at, so the range starts in the one before it.
  node.onpointerup = (e) => { const i = column(e); if (anchor >= 0 && i !== anchor) range.set(Math.max(0, Math.min(anchor, i) - 1), Math.max(anchor, i)); anchor = -1; };
  node.onpointercancel = () => drawReleases();
  node.onpointerleave = () => { cursor.setAttribute("x", "-99"); say(); };
  drawing.replaceChildren(node);
}

const totals = el("div", { className: "totals" });
const heading = el("h2");
const results = el("div");
const more = el("button", { type: "button" });
more.onclick = () => { limit = Infinity; render(); };

interface Found { resource: ResourceData; advice: Advice[]; gone: boolean }
const count = (f: Found, g: Group) => countOf(f.advice, g);

/** One line per resource. It opens the same list as its own page. */
function row(f: Found): HTMLElement {
  const name = f.resource[0];
  const details = el("details", { open: open.has(name) }, el("summary", {}, el("code", {}, ...breaks(name)), line(f.advice, versions, { from: range.from, to: range.to, width: 150, mini: true }),
    el("span", { className: "numbers" }, ...GROUPS.filter((g) => shown.has(g)).map((g) => el("span", { className: count(f, g) ? "" : "none" }, mark(g), el("span", { className: "sr" }, `${GROUP[g].title}: `), String(count(f, g)))))));
  const fill = () => {
    if (!details.open) { open.delete(name); return; }
    open.add(name);
    if (details.children.length < 2) details.append(el("div", { className: "inside" }, ...changes(f.advice, versions), el("p", {}, "Open ", link(name))));
  };
  details.ontoggle = fill;
  fill();
  return el("li", {}, details);
}
/** New resources have nothing to compare: only their names. */
function addedRow(names: string[]): HTMLElement[] {
  if (!names.length) return [];
  return [el("li", { className: "removed" }, el("details", { open: names.length <= 5 }, el("summary", {}, el("b", {}, `${names.length} new ${names.length === 1 ? "resource" : "resources"}`), el("small", {}, "in the provider")),
    el("ul", {}, ...names.map((name) => el("li", {}, link(name))))))];
}
/** Removed resources are a different kind of work: they go together. */
function removedRow(gone: Found[], unfolded: boolean): HTMLElement[] {
  if (!gone.length) return [];
  const use = (u: string) => (byName.has(u.replace("azurerm_", "")) ? link(u.replace("azurerm_", "")) : el("code", {}, ...breaks(u)));
  return [el("li", { className: "removed" }, el("details", { open: unfolded }, el("summary", {}, el("b", {}, `${gone.length} ${gone.length === 1 ? "resource" : "resources"} removed`), el("small", {}, "and what to use instead")),
    el("ul", {}, ...gone.map(({ resource, advice: [a] }) => el("li", {}, link(resource[0]), el("span", {}, ...(a!.use.length ? a!.use.flatMap((u, i) => [...(i ? [" or "] : []), use(u)]) : [el("small", {}, "no replacement given")])))))))];
}

function render(): void {
  const filter = wanted(text);
  const all: Found[] = data.resources.filter(([name]) => filter.test(name))
    .map((resource) => ({ resource, advice: adviseResource(data, resource, range.from, range.to), gone: exists(resource[1], resource[2], range.from) && !exists(resource[1], resource[2], range.to) }))
    .filter((f) => f.advice.length);
  const work = all.some((f) => WORK.some((g) => count(f, g)));
  const added = data.resources.filter(([name, since, removed]) => filter.test(name) && !exists(since, removed, range.from) && exists(since, removed, range.to)).map(([name]) => name);
  if (!chosen) shown = new Set<Group>(work || (!all.length && !added.length) ? WORK : ["easier", "new"]);
  totals.replaceChildren(...GROUPS.map((g) => {
    const b = el("button", { type: "button", className: g }, el("b", {}, String(all.reduce((n, f) => n + count(f, g), 0))), el("span", {}, mark(g), GROUP[g].title));
    b.setAttribute("aria-pressed", String(shown.has(g)));
    b.onclick = () => { chosen = true; if (!shown.delete(g)) shown.add(g); limit = PAGE; render(); totals.querySelector<HTMLElement>(`.${g}`)!.focus(); };
    return b;
  }));
  drawReleases();
  const unknown = !filter.code && /[^a-z0-9_ ]/i.test(text.trim());
  found.textContent = filter.code ? "Showing only the resources in your code." : unknown ? "No azurerm resources found in this text." : "";
  paste.rows = view === "code" || text.includes("\n") ? 6 : 1;
  const visible = all.map((f) => ({ ...f, advice: f.advice.filter((a) => shown.has(a.group)) })).filter((f) => f.advice.length)
    .sort((a, b) => count(b, "edit") - count(a, "edit") || count(b, "careful") - count(a, "careful") || count(b, "easier") - count(a, "easier") || a.resource[0].localeCompare(b.resource[0]));
  more.hidden = true;
  if (view === "code") {
    const own = /resource\s+"azurerm_/.test(text);
    heading.textContent = own ? "Your code, with the lines that change" : "Paste your code to see the lines that change";
    const notes = new Map(visible.map((f) => [f.resource[0], f.advice]));
    results.replaceChildren(...(own ? [codeView(annotate(text, (name) => notes.get(name) ?? []), versions)] : []));
    return;
  }
  const gone = visible.filter((f) => f.gone);
  const moved = visible.filter((f) => !f.gone);
  const fresh = shown.has("new") ? added : [];
  heading.textContent = !work && (all.length || added.length) ? "Nothing to change in your code"
    : `${moved.length} ${moved.length === 1 ? "resource" : "resources"} to review${gone.length ? `, and ${gone.length} removed` : ""}`;
  results.replaceChildren(visible.length || fresh.length ? el("ul", { className: "resources" }, ...removedRow(gone, gone.length <= 3), ...addedRow(fresh), ...moved.slice(0, limit).map(row))
    : el("p", {}, range.from === range.to ? "Choose two different versions." : "Nothing to review with these filters."));
  more.hidden = moved.length <= limit;
  more.textContent = `Show all ${moved.length}`;
}

const paste = el("textarea", { id: "mine", rows: 1, spellcheck: false, value: text, placeholder: "storage_account" });
const found = el("p", { className: "status" });
found.setAttribute("role", "status");
paste.oninput = () => { text = paste.value; saveCode(wanted(text).code ? text : ""); limit = PAGE; render(); };

say();
document.getElementById("tool")!.replaceChildren(
  range.element, totals, drawing, readout,
  el("label", { htmlFor: "mine" }, "Show only what I use"), paste,
  el("p", { className: "hint" }, "A name, your Terraform code or the output of ", el("code", {}, "terraform state list"), ". It never leaves your browser."), found,
  viewPicker(view, (v) => { view = v; limit = PAGE; render(); }), heading, results, more,
);
let width = 0;
new ResizeObserver(() => { if (drawing.clientWidth !== width) { width = drawing.clientWidth; drawReleases(); } }).observe(drawing);
render();
