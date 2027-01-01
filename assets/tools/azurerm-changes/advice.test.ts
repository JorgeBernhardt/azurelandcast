import { describe, expect, it } from "vitest";
import { adviseResource, headline, perRelease, readGuideLine, stopsOf, type Advice } from "./advice";
import { annotate, sampleCode } from "./code";
import type { ChangeData, ResourceData } from "./logic";

describe("readGuideLine", () => {
  it.each([
    ["The deprecated `pool.kubelet.max_line` property has been renamed to `pool.kubelet.max_files` to align with the API property name.", "edit", "pool.kubelet.max_line", ["pool.kubelet.max_files"]],
    ["The `storage` block's `resource_id` property has been renamed to `account_id` to align with other resource naming.", "edit", "storage.resource_id", ["storage.account_id"]],
    ["The deprecated `queue` block has been removed and superseded by the `azurerm_queue` resource.", "edit", "queue", ["azurerm_queue"]],
    ["This deprecated resource has been superseded by `azurerm_a` and `azurerm_b` and has been removed from the provider.", "edit", "azurerm_a", ["azurerm_a", "azurerm_b"]],
    ["The `profile` block is now required.", "edit", "profile", []],
    ["The `issuer` property now defaults to `true`.", "careful", "issuer", []],
    ["The property `tls` no longer accepts `TLS1_0` as a value.", "edit", "tls", []],
  ])("%s", (text, group, path, use) => expect(readGuideLine(text, 1)).toMatchObject({ group, path, use }));
});

const CLUSTER: ResourceData = ["cluster", -1, -1, [
  ["issuer", -1, -1, [[0, "update", false], [1, "conditional", true]]],
  ["plugin", -1, -1, [[0, "replace", false], [1, "conditional", false]]],
  ["kubelet.max_line", -1, 2, [[0, "update", false]]],
  ["kubelet.max_files", 1, -1, [[1, "update", false]]],
  ["queue", -1, 2, [[0, "update", false]]], ["queue.cors", -1, 2, [[0, "update", false]]], ["cors.age", -1, 2, [[0, "update", false]]],
  ["access_enabled", -1, 2, [[0, "update", false]]], ["access", 2, -1, [[2, "update", false]]],
  ["profile", 1, -1, [[1, "update", false]]], ["extra", 1, -1, [[1, "update", false]]], ["extra.size", 1, -1, [[1, "update", false]]],
], [[1, "changing `issuer` from `true` to `false` now forces resource recreation", 7, 0]], [
  [2, "The deprecated `pool.kubelet.max_line` property has been renamed to `pool.kubelet.max_files`."],
  [2, "The deprecated `queue` block has been removed and superseded by the `azurerm_queue` resource."],
  [2, "The `profile` block is now required."],
]];
const DATA: ChangeData = { versions: ["1.0.0", "1.1.0", "2.0.0"], resources: [CLUSTER] };

it("groups the changes by what to do, without repeating a removed block", () => {
  const advice = adviseResource(DATA, CLUSTER, 0, 2);
  expect(advice.map((a) => [a.group, a.path, a.source, ...a.use])).toEqual([
    ["edit", "pool.kubelet.max_line", "guide", "pool.kubelet.max_files"],
    ["edit", "profile", "guide"],
    ["edit", "queue", "guide", "azurerm_queue"],
    ["careful", "issuer", "changelog"],
    ["edit", "access_enabled", "docs", "access"],
    ["new", "extra", "docs"],
    ["easier", "plugin", "docs"],
  ]);
  expect(headline(advice)).toBe("Check 4 things in your code and be careful with 1 more.");
  expect(adviseResource(DATA, CLUSTER, 1, 1)).toEqual([]);
});

it("does not call a change risky when the changelog only allows more", () => {
  const policy: ResourceData = ["net", -1, -1, [["policy", -1, -1, [[0, "update", false], [1, "conditional", true]]]], [[1, "`policy` now supports updating to `b`", 9, 0]], []];
  expect(adviseResource({ ...DATA, resources: [policy] }, policy, 0, 1)).toMatchObject([{ group: "easier", path: "policy", to: "conditional", issue: 9 }]);
});

describe("annotate", () => {
  const advice = adviseResource(DATA, CLUSTER, 0, 2);
  const CODE = 'resource "azurerm_cluster" "a" {\n  issuer = true # issuer = {\n  tags = {\n    queue = "x"\n  }\n  pool {\n    kubelet {\n      max_line = 5\n    }\n  }\n  note = <<EOT\n  queue {\n  EOT\n}\nresource "azurerm_other" "b" {\n  issuer = true\n}';
  const lines = annotate(CODE, (r) => (r === "cluster" ? advice : []));
  it("marks the affected lines and suggests the new name", () => {
    expect(lines.filter((l) => l.notes.length || l.state !== "same").map((l) => [l.text.trim(), l.state, l.notes.map((n) => n.path)])).toEqual([
      ['resource "azurerm_cluster" "a" {', "same", ["profile"]], // required, and missing
      ["issuer = true # issuer = {", "same", ["issuer"]],
      ["max_line = 5", "old", []],
      ["max_files = 5", "new", ["pool.kubelet.max_line"]],
    ]);
  });
  it("writes an example that it can read back", () => {
    const marked = annotate(sampleCode("cluster", advice), () => advice).flatMap((l) => l.notes.map((n) => n.path));
    expect(marked.sort()).toEqual(["access_enabled", "issuer", "plugin", "pool.kubelet.max_line", "profile", "queue"]);
  });
});

describe("stopsOf", () => {
  const note = (version: number, group: Advice["group"], path: string): Advice => ({ version, group, path, use: [], text: "", source: "docs" });
  it("stops once per version, in order, with the work first", () => {
    const stops = stopsOf([note(5, "new", "a"), note(1, "new", "b"), note(1, "careful", "c"), note(1, "edit", "d")]);
    expect(stops.map((s) => [s.version, s.advice.map((a) => a.path)])).toEqual([[1, ["d", "c", "b"]], [5, ["a"]]]);
  });
  it("has no stops when nothing changes", () => expect(stopsOf([])).toEqual([]));
});

it("counts what each release changes, against the one before it", () => {
  const data: ChangeData = { versions: ["1.0.0", "1.1.0", "2.0.0"], resources: [CLUSTER] };
  const sum = perRelease(data);
  for (const v of [1, 2]) {
    const advice = adviseResource(data, CLUSTER, v - 1, v);
    expect(sum.edit[v]).toBe(new Set(advice.filter((a) => a.group === "edit").map((a) => a.path)).size);
  }
  expect(sum.careful[1]).toBe(1);
  expect(sum.edit[2]).toBeGreaterThan(0);
  expect(Object.values(sum).map((row) => row[0])).toEqual([0, 0, 0, 0]);
});
