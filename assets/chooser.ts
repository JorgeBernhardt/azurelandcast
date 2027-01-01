/** Everything starts here: choose an azurerm resource by name, Azure type or ID. */
import { el } from "./lib/dom";
import { search, type Entry } from "./lib/search";
import { parseResourceId } from "./tools/resource-id-explorer/logic";

const MAX = 7;
const entries = (JSON.parse(document.getElementById("resources")!.textContent!) as string[]).map((line) => line.split(" ") as Entry);
const form = document.querySelector<HTMLFormElement>("#chooser")!;
const input = form.querySelector("input")!;
const list = form.querySelector<HTMLUListElement>(".matches")!;
const status = form.querySelector<HTMLElement>(".status")!;
const plane = document.querySelector<HTMLElement>(".flight img");
const typeOf = (id: string) => { try { return parseResourceId(id).type; } catch { return ""; } };

function address(slug: string): string {
  const text = input.value.trim();
  // The part after # never leaves the browser.
  if (/^(\/|https?:)/i.test(text)) return `/azurerm/${slug}/#id=${encodeURIComponent(parseResourceId(text).id)}`;
  return `/azurerm/${slug}/${/^#from=/.test(location.hash) ? location.hash : ""}`;
}
function open(url: string): void {
  if (!plane || matchMedia("(prefers-reduced-motion:reduce)").matches) { location.href = url; return; }
  // The plane takes off towards the page that is about to open.
  plane.animate([{}, { transform: "translateY(-130vh)" }], { duration: 400, easing: "cubic-bezier(.5,0,.9,.4)" }).onfinish = () => { location.href = url; };
}
function draw(): Entry[] {
  const found = search(entries, input.value, typeOf);
  list.replaceChildren(...found.slice(0, MAX).map(([slug, type, removed]) => {
    const a = el("a", { href: address(slug) }, el("b", {}, `azurerm_${slug}`), el("small", {}, removed ? `Removed in ${removed}` : type));
    a.onclick = (e) => { if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); open(a.href); };
    return el("li", {}, a);
  }));
  list.hidden = !found.length;
  const text = input.value.trim();
  status.textContent = !text ? "" : !found.length ? (/^(\/|https?:)/i.test(text) ? "No azurerm resource found for this ID." : "No azurerm resource matches.") : found.length > MAX ? `${found.length} resources match. Keep typing to narrow them down.` : "";
  return found;
}
input.oninput = draw;
form.onsubmit = (e) => {
  e.preventDefault();
  const [first] = draw();
  if (first) open(address(first[0])); else { if (!input.value.trim()) status.textContent = "Type the name of a resource, or paste its ID."; input.focus(); }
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
form.hidden = false;
if (input.value) draw(); // the browser may bring the text back
