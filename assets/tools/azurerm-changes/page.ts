/** The page of one resource. */
import { carried, claim, isOurs, keep, readAddress } from "../../lib/address";
import { el } from "../../lib/dom";
import { adviseResource, headline } from "./advice";
import { annotate, sampleCode } from "./code";
import { importView } from "./import";
import type { ChangeData } from "./logic";
import { changelog, changes, codeView, line, rangePicker, saveCode, savedCode, savedView, viewPicker } from "./views";

// The destinations: one at a time. Without JavaScript they are all on the page.
const start = readAddress(location.hash);
const gates = [...document.querySelectorAll<HTMLElement>(".gate")];
const links = [...document.querySelectorAll<HTMLAnchorElement>(".gates a")];
function go(id: string): void {
  gates.forEach((g) => (g.hidden = g.id !== id));
  links.forEach((a) => (a.hash === `#${id}` ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
}
const fromHash = () => gates.find((g) => g.id === readAddress(location.hash).get("gate"))?.id;
links.forEach((a) => (a.onclick = (e) => { e.preventDefault(); const id = a.hash.slice(1); if (a.hasAttribute("aria-current")) return; keep({ gate: id }, true); go(id); }));
const first = start.has("id") ? "import" : "upgrade";
addEventListener("hashchange", () => go(fromHash() ?? first));
// Back and Forward move between destinations. The versions stay as they are on the page.
addEventListener("popstate", () => { if (!isOurs()) return; const gate = fromHash(); keep({ gate }); go(gate ?? first); });
claim();
go(fromHash() ?? first);

const importer = document.getElementById("importer");
if (importer) importer.replaceChildren(importView(document.querySelector("h1")!.textContent!.trim(), importer.dataset.example!, start.get("id") ?? ""));

// Write: the lists are already on the page; this only narrows them.
const effects = document.getElementById("effects");
if (effects) {
  const find = el("input", { id: "property", type: "search", placeholder: "name", autocomplete: "off", spellcheck: false });
  const none = el("p", { className: "status" });
  none.setAttribute("role", "status");
  find.oninput = () => {
    const q = find.value.trim().toLowerCase().replace(/\s+/g, "_");
    let total = 0;
    for (const section of effects.querySelectorAll("section")) {
      const items = [...section.querySelectorAll("li")];
      for (const li of items) li.hidden = !li.querySelector("code")!.textContent!.includes(q);
      const n = items.filter((li) => !li.hidden).length;
      total += n;
      section.querySelector("h3 span")!.textContent = q ? `${n} of ${items.length}` : String(items.length);
      const rest = section.querySelector("details");
      if (rest) { rest.open = q !== ""; rest.hidden = !rest.querySelector("li:not([hidden])"); }
    }
    none.textContent = total ? "" : "No property with that name.";
  };
  document.getElementById("find-property")!.replaceWith(el("div", { className: "find" }, el("label", { htmlFor: "property" }, "What happens if I change…"), find, none));
}

// Upgrade: the line of releases, and under it what changes or the code with its notes.
const data = JSON.parse(document.getElementById("data")!.textContent!) as ChangeData;
const { versions } = data;
const resource = data.resources[0]!;
const name = resource[0];
let view = savedView();
let code = savedCode();
let chosen: number | undefined;
const everyone = document.querySelector<HTMLAnchorElement>("#upgrade a[href='/tools/azurerm-changes/']")!;
const back = document.querySelector<HTMLAnchorElement>(".back a")!;
const title = el("h2");
const drawing = el("div", { className: "drawing" });
const output = el("div", { className: "output" });
const paste = el("textarea", { id: "code", rows: 6, spellcheck: false, value: code });
paste.oninput = () => { code = paste.value; saveCode(code); draw(); };
const box = el("details", { open: true }, el("summary", {}, "Paste my Terraform code"), el("label", { htmlFor: "code" }, "It is read in your browser and never sent"), paste);
const range = rangePicker(versions, () => { chosen = undefined; draw(); }, `azurerm_${name}`);
const picker = viewPicker(view, (v) => { view = v; draw(); });
const given = versions.indexOf(start.get("release") ?? "");
if (given > range.from && given <= range.to) chosen = given;
const advice = () => adviseResource(data, resource, range.from, range.to);
function choose(v: number): void {
  chosen = chosen === v ? undefined : v;
  keep({ release: chosen === undefined ? undefined : versions[chosen] });
  if (view === "code") (picker.firstElementChild as HTMLButtonElement).click(); else draw();
  drawing.querySelector<SVGElement>(`[data-version="${v}"]`)?.focus();
}
function drawLine(): void { drawing.replaceChildren(line(advice(), versions, { from: range.from, to: range.to, width: Math.max(280, drawing.clientWidth), chosen, choose })); }
function draw(): void {
  everyone.hash = back.hash = carried(location.hash);
  const all = advice();
  title.textContent = headline(all);
  drawLine();
  box.hidden = view !== "code";
  if (view === "code") {
    const own = code.includes(`"azurerm_${name}"`);
    const lines = annotate(own ? code : sampleCode(name, all), (n) => (n === name ? all : []));
    output.replaceChildren(el("p", {}, own ? "Your code, with the lines that change." : "An example with only the properties that change. Paste your code to see your own lines."), codeView(lines, versions));
    return;
  }
  const clear = el("button", { type: "button", className: "quiet" }, "Show every release");
  clear.onclick = () => choose(chosen!);
  const inside = (v: number) => (chosen === undefined ? v > range.from && v <= range.to : v === chosen);
  output.replaceChildren(...(chosen === undefined ? [] : [el("p", { className: "only" }, `Only ${versions[chosen]}. `, clear)]),
    ...changes(all.filter((a) => inside(a.version)), versions), ...changelog(resource[4].filter(([v]) => inside(v)), versions));
}
document.getElementById("tool")!.replaceChildren(range.element, title, drawing, picker, box, output);
// It also runs when the gate opens: until then there is no width to draw on.
let width = 0;
new ResizeObserver(() => { if (drawing.clientWidth !== width) { width = drawing.clientWidth; drawLine(); } }).observe(drawing);
draw();
