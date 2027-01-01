import { existsSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";
import types from "../../assets/tools/resource-id-explorer/types.json" with { type: "json" };

it("every resource the Resource ID Explorer links to has a page", () => {
  const linked = Object.values(types as Record<string, string[]>).flat();
  expect(linked.filter((name) => !existsSync(`data/azurerm/resources/${name}.json`))).toEqual([]);
});

it("every tool has its page, so a build never publishes the site without it", () => {
  const needed = ["layouts/tools/page.html", "content/tools/_index.md", ...readdirSync("assets/tools").map((id) => `content/tools/${id}/index.md`)];
  expect(needed.filter((path) => !existsSync(path))).toEqual([]);
});
