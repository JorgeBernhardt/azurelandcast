import { existsSync, readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { KNOWN_AS } from "../../assets/lib/search.ts";
import types from "../../assets/tools/resource-id-explorer/types.json" with { type: "json" };

it("every resource the Resource ID Explorer links to has a page", () => {
  const linked = Object.values(types as Record<string, string[]>).flat();
  expect(linked.filter((name) => !existsSync(`data/azurerm/resources/${name}.json`))).toEqual([]);
});

it("every other name of the search points to a resource", () => {
  expect(Object.values(KNOWN_AS).flat().filter((name) => !existsSync(`data/azurerm/resources/azurerm_${name}.json`))).toEqual([]);
});

it("every tool has its page, so a build never publishes the site without it", () => {
  const needed = ["layouts/tools/page.html", "content/tools/_index.md", ...readdirSync("assets/tools").map((id) => `content/tools/${id}/index.md`)];
  expect(needed.filter((path) => !existsSync(path))).toEqual([]);
});

it("every tool belongs to a stage, or the catalog would leave it out", () => {
  const stages = [...readFileSync("content/tools/_index.md", "utf8").matchAll(/^ {2}- id: (\w+)$/gm)].map((m) => m[1]);
  for (const id of readdirSync("assets/tools")) expect(stages).toContain(/^stage: (\w+)$/m.exec(readFileSync(`content/tools/${id}/index.md`, "utf8"))?.[1]);
});
