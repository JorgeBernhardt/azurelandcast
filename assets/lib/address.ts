/** What the reader chose, in the part of the address after #: it can be shared, and it never leaves the browser. */
const CARRIED = ["from", "to", "view"];

/** `#write` is the plain link to a gate of a resource page; the rest is a list of choices. */
export function readAddress(hash: string): URLSearchParams {
  const text = hash.replace(/^#/, "");
  return /^[a-z]+$/.test(text) ? new URLSearchParams({ gate: text }) : new URLSearchParams(text);
}
/** The same address with some choices changed. `undefined` takes one out. */
export function withChoices(hash: string, choices: Record<string, string | undefined>): string {
  const params = readAddress(hash);
  for (const [name, value] of Object.entries(choices)) if (value === undefined) params.delete(name); else params.set(name, value);
  return params.size ? `#${params}` : "";
}
/** What still makes sense on the page of another resource: never an ID, which belongs to one. */
export function carried(hash: string): string {
  const params = readAddress(hash);
  for (const name of [...params.keys()]) if (!CARRIED.includes(name)) params.delete(name);
  return params.size ? `#${params}` : "";
}
/** What the page shows now. After going back, the address of that moment may be older than the other choices. */
let current: string | undefined;
// Each load has its own mark: what an earlier load left in the history has to be read again.
const mark = { load: Math.random() };
function write(hash: string, add: boolean): void {
  current = hash;
  history[add ? "pushState" : "replaceState"](mark, "", hash || location.pathname);
}
/** `step` adds an entry to the history, so the Back button returns to the choice before it. */
export const keep = (choices: Record<string, string | undefined>, step = false) => write(withChoices(current ?? location.hash, choices), step);
/** Marks the address the page opened with. An address without the mark was typed or pasted. */
export const claim = () => history.replaceState(mark, "");
export const isOurs = () => (history.state as { load?: number } | null)?.load === mark.load;
