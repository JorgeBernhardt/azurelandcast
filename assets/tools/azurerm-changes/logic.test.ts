import { expect, it } from "vitest";
import { compare, resourcesIn, touched, wanted, type ChangeData } from "./logic";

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
});
it("says whether the changelog reports the change", () => {
  expect(compare(DATA, 1, 2).find((i) => i.resource === "flip")!.moves).toEqual([{ property: "mode", kind: "replace", from: "update", to: "replace", confirmed: false, version: 2 }]);
});
it("same version, no changes", () => expect(compare(DATA, 1, 1)).toEqual([]));
it("knows which versions change a resource", () => expect(DATA.resources.map((r) => touched(r).sort())).toEqual([[1, 2], [1, 2], [2], [], [2]]));
it("finds resources in code and state", () =>
  expect([...resourcesIn('resource "azurerm_subnet" "a" {}\nmodule.x.azurerm_key_vault.b[0]\nazurerm_subnet.c')]).toEqual(["subnet", "key_vault"]));
it("searches by name, or by the resources in the pasted code", () => {
  const match = (text: string) => ["storage_account", "storage_blob", "key_vault"].filter(wanted(text).test);
  expect(match("")).toHaveLength(3);
  expect(match("storage")).toEqual(["storage_account", "storage_blob"]);
  expect(match("azurerm_storage_acc")).toEqual(["storage_account"]);
  expect(match('resource "azurerm_key_vault" "a" {}')).toEqual(["key_vault"]);
  expect(wanted("azurerm_key_vault.a").code).toBe(true);
});
