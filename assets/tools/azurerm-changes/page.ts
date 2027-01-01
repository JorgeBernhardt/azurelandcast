/** The page of one resource. */
import { el } from "../../lib/dom";
import { importView } from "./import";
import type { ChangeData } from "./logic";
import { rangePicker, resourceView, saveCode, savedCode, savedView, viewPicker, type View } from "./views";

// The destinations: one at a time. Without JavaScript they are all on the page.
const start = new URLSearchParams(location.hash.slice(1));
const gates = [...document.querySelectorAll<HTMLElement>(".gate")];
const links = [...document.querySelectorAll<HTMLAnchorElement>(".gates a")];
function go(id: string): void {
  gates.forEach((g) => (g.hidden = g.id !== id));
  links.forEach((a) => (a.hash === `#${id}` ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
}
const fromHash = () => gates.find((g) => location.hash === `#${g.id}`)?.id;
links.forEach((a) => (a.onclick = (e) => { e.preventDefault(); history.replaceState(null, "", a.hash); go(a.hash.slice(1)); }));
addEventListener("hashchange", () => { const id = fromHash(); if (id) go(id); });
go(fromHash() ?? (start.has("id") ? "import" : "upgrade"));

const importer = document.getElementById("importer");
if (importer) importer.replaceChildren(importView(document.querySelector("h1")!.textContent!.trim(), importer.dataset.example!, start.get("id") ?? ""));

const data = JSON.parse(document.getElementById("data")!.textContent!) as ChangeData;
const resource = data.resources[0]!;
const views: View[] = ["advice", "code", "versions", "bars", "route"];
let view = savedView(views);
let code = savedCode();
const output = el("div", { className: "output" });
const paste = el("textarea", { id: "code", rows: 6, spellcheck: false, value: code });
paste.oninput = () => { code = paste.value; saveCode(code); draw(); };
const box = el("details", {}, el("summary", {}, "Paste my Terraform code"), el("label", { htmlFor: "code" }, "It is read in your browser and never sent"), paste);
const range = rangePicker(data.versions, draw, `azurerm_${resource[0]}`);
function draw(): void {
  box.hidden = view !== "code";
  output.replaceChildren(...resourceView(view, resource, { data, from: range.from, to: range.to, code }));
}
document.getElementById("tool")!.replaceChildren(range.element, viewPicker(views, view, (v) => { view = v; draw(); }), box, output);
draw();
