/**
 * Updates data/azurerm with the provider versions we do not have yet.
 *   node scripts/azurerm/update.ts            every pending version
 *   node scripts/azurerm/update.ts --force    also when the checks fail
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { applyChangelog, applyVersion, compareVersions, parseGuide, parseVersion, problems, readDates, renderSummary, type Resource, type Summary } from "./history.ts";
import { parseDoc, type ParsedDoc } from "./parse.ts";

const REPO = process.env.AZURERM_REPO ?? "https://github.com/hashicorp/terraform-provider-azurerm.git";
const FIRST = "4.0.0";
const CACHE = ".cache/azurerm";
const DATA = "data/azurerm";
const DOCS = "website/docs/r/";
const force = process.argv.includes("--force");

const guideOf = (v: string) => `website/docs/guides/${parseVersion(v)[0]}.0-upgrade-guide.html.markdown`;
const git = (args: string[], input?: string) =>
  execFileSync("git", ["-C", CACHE, ...args], { input, maxBuffer: 1 << 30, stdio: ["pipe", "pipe", "inherit"] });
const text = (args: string[], input?: string) => git(args, input).toString().trim();
const save = (path: string, value: unknown) => writeFileSync(path, JSON.stringify(value, null, 1) + "\n");

// 1. Which versions are missing?
mkdirSync(CACHE, { recursive: true });
if (!existsSync(join(CACHE, "HEAD"))) git(["init", "-q", "--bare", "--object-format=sha1"]);
git(["config", "remote.origin.url", REPO]);
git(["config", "remote.origin.promisor", "true"]);
const index: { versions: string[]; dates?: Record<string, string> } = existsSync(`${DATA}/index.json`) ? JSON.parse(readFileSync(`${DATA}/index.json`, "utf8")) : { versions: [] };
const last = index.versions.at(-1);
const published = text(["ls-remote", "--tags", "--refs", "origin", "v*"]).split("\n")
  .map((l) => l.split("refs/tags/v")[1] ?? "").filter((v) => /^\d+\.\d+\.\d+$/.test(v) && compareVersions(v, FIRST) >= 0).sort(compareVersions);
const pending = published.filter((v) => !last || compareVersions(v, last) > 0);
const late = last ? published.filter((v) => compareVersions(v, last) < 0 && !index.versions.includes(v)) : [];
if (late.length) console.warn(`Skipped, older than ${last}: ${late.join(", ")}`);
if (!pending.length) { console.log(`Up to date (${last}).`); process.exit(0); }
console.log(`Pending: ${pending.join(", ")}`);

// 2. Download only the docs and the changelog of those versions.
git(["fetch", "-q", "--filter=blob:none", "--depth=1", "--no-tags", "--stdin", "origin"], pending.map((v) => `+refs/tags/v${v}:refs/tags/v${v}`).join("\n"));
interface Blob { oid: string; path: string }
const tree = new Map<string, Blob[]>();
for (const v of pending)
  tree.set(v, text(["ls-tree", `v${v}`, DOCS, "CHANGELOG.md", guideOf(v)]).split("\n").map((l) => { const [meta, path] = l.split("\t"); return { oid: meta!.split(" ")[2]!, path: path! }; }));
const oids = [...new Set([...tree.values()].flat().map((b) => b.oid))];
git(["-c", "fetch.negotiationAlgorithm=noop", "fetch", "-q", "--no-tags", "--no-write-fetch-head", "--filter=blob:none", "--stdin", "origin"], oids.join("\n"));

const blobs = new Map<string, string>();
const batch = git(["cat-file", "--batch"], oids.join("\n") + "\n");
for (let at = 0; at < batch.length;) {
  const eol = batch.indexOf(10, at);
  const [oid, , size] = batch.subarray(at, eol).toString().split(" ");
  blobs.set(oid!, batch.subarray(eol + 1, eol + 1 + Number(size)).toString());
  at = eol + 2 + Number(size);
}

// 3. Apply the versions in order.
const state = new Map<string, Resource>();
if (existsSync(`${DATA}/resources`))
  for (const f of readdirSync(`${DATA}/resources`)) { const r = JSON.parse(readFileSync(`${DATA}/resources/${f}`, "utf8")) as Resource; state.set(r.name, r); }
const parsed = new Map<string, ParsedDoc | undefined>();
const summaries: Summary[] = [];
const guides = new Map<string, Record<string, string[]>>();
const changelogs = new Map<number, string>();
for (const v of pending) {
  const files = tree.get(v)!.filter((b) => b.path.startsWith(DOCS));
  const docs = files.map((b) => { const key = b.path + b.oid; if (!parsed.has(key)) parsed.set(key, parseDoc(blobs.get(b.oid)!, b.path)); return parsed.get(key); }).filter((d) => d !== undefined);
  const wrong = problems(state, docs, files.length, parseVersion(v)[1] === 0 && parseVersion(v)[2] === 0);
  if (wrong.length) {
    console.error(`azurerm ${v} looks wrong:\n- ${wrong.join("\n- ")}`);
    if (!force) process.exit(1);
  }
  summaries.push(applyVersion(state, docs, v, !last && v === pending[0]));
  const log = tree.get(v)!.find((b) => b.path === "CHANGELOG.md");
  if (log) changelogs.set(parseVersion(v)[0], blobs.get(log.oid)!); // the newest of each major
  const guide = tree.get(v)!.find((b) => b.path === guideOf(v));
  // The guide of the first version is about coming from an older major: not ours.
  if (guide && parseVersion(v)[0] > parseVersion(FIRST)[0]) guides.set(`${parseVersion(v)[0]}.0.0`, parseGuide(blobs.get(guide.oid)!));
  index.versions.push(v);
}

for (const markdown of changelogs.values()) {
  applyChangelog(state, markdown);
  const dates = readDates(markdown);
  index.dates = { ...index.dates, ...Object.fromEntries(index.versions.filter((v) => dates[v]).map((v) => [v, dates[v]!])) };
}

// 4. Write everything at the end: a failed run leaves the data untouched.
rmSync(`${DATA}/resources`, { recursive: true, force: true });
mkdirSync(`${DATA}/resources`, { recursive: true });
mkdirSync(`${DATA}/versions`, { recursive: true });
for (const r of state.values()) save(`${DATA}/resources/${r.name}.json`, { ...r, properties: Object.fromEntries(Object.entries(r.properties).sort(([a], [b]) => (a < b ? -1 : 1))) });
const summary = summaries.toReversed().map((s) => renderSummary(s, state)).join("\n"); // also marks what is confirmed
for (const s of summaries) save(`${DATA}/versions/${s.version}.json`, s);
mkdirSync(`${DATA}/guides`, { recursive: true });
for (const [v, guide] of guides) save(`${DATA}/guides/${v}.json`, guide);
save(`${DATA}/index.json`, index);
writeFileSync("summary.md", summary);
console.log(`Done: ${state.size} resources, ${index.versions.length} versions.`);
