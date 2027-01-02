/** Everything starts here: choose an azurerm resource by name, Azure type or ID. */
import { carried } from "./lib/address";
import { el } from "./lib/dom";
import { search, type Entry } from "./lib/search";
import { parseResourceId } from "./tools/resource-id-explorer/logic";

const MAX = 7;
const entries = (JSON.parse(document.getElementById("resources")!.textContent!) as string[]).map((line) => line.split(" ") as Entry);
const form = document.querySelector<HTMLFormElement>("#chooser")!;
const input = form.querySelector("input")!;
const list = form.querySelector<HTMLUListElement>(".matches")!;
const status = form.querySelector<HTMLElement>(".status")!;
const typeOf = (id: string) => { try { return parseResourceId(id).type; } catch { return ""; } };

function address(slug: string): string {
  const text = input.value.trim();
  // The part after # never leaves the browser.
  if (/^(\/|https?:)/i.test(text)) return `/azurerm/${slug}/#id=${encodeURIComponent(parseResourceId(text).id)}`;
  return `/azurerm/${slug}/${carried(location.hash)}`;
}
function draw(): Entry[] {
  const found = search(entries, input.value, typeOf);
  list.replaceChildren(...found.slice(0, MAX).map(([slug, type, removed]) =>
    el("li", {}, el("a", { href: address(slug) }, el("b", {}, `azurerm_${slug}`), el("small", {}, removed ? `Removed in ${removed}` : type)))));
  list.hidden = !found.length;
  const text = input.value.trim();
  status.textContent = !text ? "" : !found.length ? (/^(\/|https?:)/i.test(text) ? "No azurerm resource found for this ID." : "No azurerm resource matches.") : found.length > MAX ? `${found.length} resources match. Keep typing to narrow them down.` : "";
  return found;
}
input.oninput = draw;
form.onsubmit = (e) => {
  e.preventDefault();
  const [first] = draw();
  if (first) location.href = address(first[0]); else { if (!input.value.trim()) status.textContent = "Type the name of a resource, or paste its ID."; input.focus(); }
};
// Arrows move through the results, like in any list of suggestions.
form.onkeydown = (e) => {
  if (e.key === "Escape") { input.focus(); list.hidden = true; return; }
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const stops = [input, ...list.querySelectorAll("a")] as HTMLElement[];
  const next = stops[stops.indexOf(document.activeElement as HTMLElement) + (e.key === "ArrowDown" ? 1 : -1)];
  if (next) { e.preventDefault(); next.focus(); }
};
document.addEventListener("click", (e) => { if (!form.contains(e.target as Node)) list.hidden = true; });
input.onfocus = () => { if (input.value.trim()) draw(); };
// The examples open with the versions the reader already chose, like the search.
for (const a of document.querySelectorAll<HTMLAnchorElement>(".examples a[href^='/azurerm/']")) a.onclick = () => { a.hash = carried(location.hash); };
form.hidden = false;
if (input.value) draw(); // the browser may bring the text back
