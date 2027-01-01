import { expect, it } from "vitest";
import { changeMap, compare, resourcesIn, tally, type ChangeData } from "./logic";

const DATA: ChangeData = {
  versions: ["1.0.0", "1.1.0", "2.0.0"],
  resources: [
    ["disk", -1, -1, [["size", -1, -1, [[0, "replace", false], [1, "update", true]]], ["old", -1, 2, [[0, "update", false]]], ["fresh", 2, -1, [[2, "replace", false]]]], [], []],
    ["flip", -1, -1, [["mode", -1, -1, [[0, "replace", false], [1, "update", true], [2, "replace", false]]]], [], []],
    ["gone", -1, 2, [], [], []], ["born", 2, -1, [], [], []], ["brief", 1, 2, [], [], []],
  ],
};
it("compares the two ends, not every step in between", () => {
  const r = compare(DATA, 0, 2);
  expect(r.map((i) => i.resource)).toEqual(["gone", "disk", "born"]);
  expect(r[1]!.moves.map((m) => [m.property, m.kind, m.confirmed])).toEqual([["old", "gone", true], ["size", "update", true], ["fresh", "new", true]]);
  expect(tally(r)).toEqual({ replace: 0, conditional: 0, gone: 2, update: 1, new: 2 });
});
it("says whether the changelog reports the change", () => {
  expect(compare(DATA, 1, 2).find((i) => i.resource === "flip")!.moves).toEqual([{ property: "mode", kind: "replace", from: "update", to: "replace", confirmed: false, bars: [{ start: 1, end: 2, effect: "update" }, { start: 2, end: 3, effect: "replace" }], version: 2 }]);
});
it("same version, no changes", () => expect(compare(DATA, 1, 1)).toEqual([]));
it("counts changes per version", () => expect(changeMap(DATA)).toEqual({ replace: [0, 0, 1], conditional: [0, 0, 0], gone: [0, 0, 3], update: [0, 2, 0] }));
it("finds resources in code and state", () =>
  expect([...resourcesIn('resource "azurerm_subnet" "a" {}\nmodule.x.azurerm_key_vault.b[0]\nazurerm_subnet.c')]).toEqual(["subnet", "key_vault"]));
