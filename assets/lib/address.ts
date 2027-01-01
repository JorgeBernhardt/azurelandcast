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
export const keep = (choices: Record<string, string | undefined>) => history.replaceState(null, "", withChoices(location.hash, choices) || location.pathname);
